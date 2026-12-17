import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { existsSync, readFileSync } from "node:fs";
import { createFakeV2Context, settle, until } from "../test-support/opencode-v2-fake.mjs";

// OpenCode 2 runs `execute.before` with a mutable `input`; a throw there fails only that call with a
// tool error. `execute.after` gets a mutable `result` (or an `error`) and must never throw, because
// the host treats a throw there as a crash.
async function withHooks(fn) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-v2-hooks-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
  const fake = createFakeV2Context({ directory: dir, sessions: { ses_root: { id: "ses_root" }, ses_child: { id: "ses_child", parentID: "ses_root" } } });
  const cleanup = await setupLitOpenCodeServer(fake.context);
  try {
    await fn(dir, fake);
  } finally {
    await cleanup();
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const call = (tool, input, sessionID = "ses_root") => ({ tool, sessionID, agent: "lit-loop", messageID: "msg_1", id: "call_1", input });

test("execute.before blocks templated reader-facing text in a write and lets plain text through", async () => {
  await withHooks(async (_dir, fake) => {
    await assert.rejects(
      fake.run("tool", "execute.before", call("write", { path: "deliverable.md", content: "Source: unrequested report\n" })),
      /LIT_HUMANIZER_BLOCKED/u
    );
    const plain = call("write", { path: "notes.md", content: "The build passed on the second run.\n" });
    await fake.run("tool", "execute.before", plain);
    assert.deepEqual(plain.input, { path: "notes.md", content: "The build passed on the second run.\n" });
  });
});

test("execute.before keeps subagents to the root session", async () => {
  await withHooks(async (_dir, fake) => {
    await assert.rejects(fake.run("tool", "execute.before", call("subagent", { agent: "lit-explore", description: "look", prompt: "x" }, "ses_child")), /recursion guard/u);
    await fake.run("tool", "execute.before", call("subagent", { agent: "lit-explore", description: "look", prompt: "x" }, "ses_root"));
  });
});

test("execute.after appends post-edit routes for interface files and leaves source-only edits alone", async () => {
  await withHooks(async (_dir, fake) => {
    // Source-only edits no longer fire post-edit skill nudges (prompt-audit trim).
    const sourceEvent = { ...call("edit", { path: "src/app.ts", oldString: "a", newString: "b" }), status: "completed", result: { content: "Edited src/app.ts", metadata: { lines: 1 } } };
    await fake.run("tool", "execute.after", sourceEvent);
    assert.equal(sourceEvent.result.content, "Edited src/app.ts");
    assert.equal(sourceEvent.result.metadata.lines, 1);
    // QUIET-NO-LIT S2: before `lit` fired in the session an interface edit stays quiet too.
    const cssEdit = () => ({ ...call("edit", { path: "src/app.css", oldString: "a", newString: "b" }), status: "completed", result: { content: "Edited src/app.css", metadata: { lines: 1 } } });
    const quietEvent = cssEdit();
    await fake.run("tool", "execute.after", quietEvent);
    assert.equal(quietEvent.result.content, "Edited src/app.css");
    assert.equal(quietEvent.result.metadata.litopencodePostEditSkills, undefined);
    // After a `lit` prompt, interface edits fire.
    await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "msg_lit", prompt: { text: "lit fix the header colour" }, delivery: "queue" });
    const cssEvent = cssEdit();
    await fake.run("tool", "execute.after", cssEvent);
    assert.match(cssEvent.result.content, /^Edited src\/app\.css\n\nSkill\(/u);
    assert.ok(Array.isArray(cssEvent.result.metadata.litopencodePostEditSkills));
  });
});

test("execute.after leaves an error result alone and never throws", async () => {
  await withHooks(async (_dir, fake) => {
    const error = new Error("tool failed");
    const event = { ...call("edit", { path: "src/app.ts", oldString: "a", newString: "b" }), status: "error", error };
    await fake.run("tool", "execute.after", event);
    assert.equal(event.error, error);
    assert.equal(event.result, undefined);
    const odd = { ...call("write", { path: "x.md", content: "y" }), status: "completed", result: { content: [{ type: "file", uri: "file:///x", mime: "text/plain" }] } };
    await fake.run("tool", "execute.after", odd);
  });
});

// A3 with B5, v2: execute.after records skill loads, experimental.idle sends one nudge for the rest.
const deckPrompt = "lit make slides and a report with a chart of the experiment results";
const pointer = "---\nname: lit-docx\n---\n```yaml\nmoved_to: \"wjgoarxiv-skills plugins/documents/skills/lit-docx/\"\n```\n";

async function installReceipts(dir) {
  for (const id of ["lit-pptx", "lit-docx", "lit-scientific-visualization"]) {
    const folder = path.join(dir, "xdg", "opencode", "skills", id);
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, ".litfamily-extension.json"), JSON.stringify({ id, variant: "litopencode", source: "x", installed_at: "now" }));
  }
}

const skillLoad = (id, content) => ({ ...call("skill", { id }), id: `call_${id}`, status: "completed", result: { content } });
const nudgesOf = (fake) => fake.prompts.filter((sent) => sent.text.startsWith("<litopencode-skill-plan-check>"));

test("v2: execute.after records skill loads and experimental.idle sends one nudge naming the rest", async () => {
  await withHooks(async (dir, fake) => {
    await installReceipts(dir);
    await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m1", prompt: { text: deckPrompt }, delivery: "queue" });
    await fake.run("tool", "execute.after", skillLoad("lit-pptx", "# Lit PowerPoint\nthe full skill"));
    await fake.run("tool", "execute.after", skillLoad("lit-docx", pointer));
    fake.emit({ type: "session.text.ended", data: { sessionID: "ses_root", assistantMessageID: "a1", text: "SKIP lit-crucible: small\nThe deck is ready." } });
    await settle(20);
    await fake.run("session", "experimental.idle", { sessionID: "ses_root" });
    assert.equal(nudgesOf(fake).length, 1);
    const text = nudgesOf(fake)[0].text;
    assert.match(text, /lit-docx/u);
    assert.match(text, /lit-scientific-visualization/u);
    assert.doesNotMatch(text, /lit-pptx|lit-crucible/u);
    const echoed = await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m2", prompt: { text }, delivery: "queue" });
    assert.equal(echoed.metadata?.litopencode, undefined, "the nudge starts no route");
    await fake.run("session", "experimental.idle", { sessionID: "ses_root" });
    assert.equal(nudgesOf(fake).length, 1, "once per plan");
  });
});

test("R2 v2: no nudge after the user interrupts the turn (session.execution.interrupted, then experimental.idle)", async () => {
  await withHooks(async (dir, fake) => {
    await installReceipts(dir);
    await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m1", prompt: { text: deckPrompt }, delivery: "queue" });
    fake.emit({ type: "session.text.ended", data: { sessionID: "ses_root", assistantMessageID: "a1", text: "Working on the deck." } });
    fake.emit({ type: "session.execution.interrupted", data: { sessionID: "ses_root" } });
    // The stream's idle writes liveness and the handoff before it calls onIdle, so wait on the file, not on turns.
    const { livenessFile } = await import("../src/session-liveness.ts");
    const file = livenessFile(dir, "ses_root");
    await until(() => existsSync(file) && readFileSync(file, "utf8").includes("\"idle\""));
    await new Promise((resolve) => setTimeout(resolve, 100));
    await fake.run("session", "experimental.idle", { sessionID: "ses_root" });
    assert.equal(nudgesOf(fake).length, 0);
  });
});

test("v2: no nudge after a turn that ended in a provider error (session.execution.failed, then experimental.idle)", async () => {
  await withHooks(async (dir, fake) => {
    await installReceipts(dir);
    await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m1", prompt: { text: deckPrompt }, delivery: "queue" });
    fake.emit({ type: "session.text.ended", data: { sessionID: "ses_root", assistantMessageID: "a1", text: "Working on the deck." } });
    fake.emit({ type: "session.execution.failed", data: { sessionID: "ses_root" } });
    const { livenessFile } = await import("../src/session-liveness.ts");
    const file = livenessFile(dir, "ses_root");
    await until(() => existsSync(file) && readFileSync(file, "utf8").includes("\"idle\""));
    await new Promise((resolve) => setTimeout(resolve, 100));
    await fake.run("session", "experimental.idle", { sessionID: "ses_root" });
    assert.equal(nudgesOf(fake).length, 0, "the reminder would be one more failing call");
  });
});

test("R3 v2: no nudge while the plan approval question is open, though the reply ends on its answer list", async () => {
  await withHooks(async (dir, fake) => {
    await installReceipts(dir);
    await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m1", prompt: { text: deckPrompt }, delivery: "queue" });
    const { proposeGoal } = await import("../src/goal-pipeline.ts");
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: "# p\n\n## TODOs\n\n- [ ] 1. a\n", sessionID: "ses_root" });
    fake.emit({ type: "session.text.ended", data: { sessionID: "ses_root", assistantMessageID: "a1", text: "Approve plan and start work? (yes / yes goal / no)\nType the words alone." } });
    await settle(20);
    await fake.run("session", "experimental.idle", { sessionID: "ses_root" });
    assert.equal(nudgesOf(fake).length, 0);
  });
});

test("R8 v2: a yes that starts a one-row run which closes on the stream's idle sends no stale reminder at experimental.idle", async () => {
  await withHooks(async (dir, fake) => {
    await installReceipts(dir);
    await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m1", prompt: { text: deckPrompt }, delivery: "queue" });
    await fs.mkdir(path.join(dir, "plans"));
    const planText = "# p\n\n## Todos\n\n- [ ] 1. write the report\n\n## Done when\n\ncheck: `node check.mjs`\n";
    await fs.writeFile(path.join(dir, "plans", "p.md"), planText);
    await fs.writeFile(path.join(dir, "check.mjs"), "process.exit(0);\n");
    const { proposeGoal } = await import("../src/goal-pipeline.ts");
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText, sessionID: "ses_root", run: () => ({ status: 1, signal: null }) });
    fake.emit({ type: "session.text.ended", data: { sessionID: "ses_root", assistantMessageID: "a1", text: "Approve plan and start work? (yes / yes goal / no)\nType the word alone." } });
    await settle(20);
    await fake.run("session", "experimental.idle", { sessionID: "ses_root" });
    assert.equal(nudgesOf(fake).length, 0, "the question waits; the plan carries over");
    await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m2", prompt: { text: "yes" }, delivery: "queue" });
    await fs.writeFile(path.join(dir, "plans", "p.md"), planText.replace("- [ ] 1.", "- [x] 1."));
    fake.emit({ type: "session.text.ended", data: { sessionID: "ses_root", assistantMessageID: "a2", text: "The report is written." } });
    fake.emit({ type: "session.execution.succeeded", data: { sessionID: "ses_root" } });
    // The worst order: the stream's idle closes the run before the host calls experimental.idle.
    await until(() => fake.notices.some((notice) => /complete/u.test(JSON.stringify(notice))));
    await fake.run("session", "experimental.idle", { sessionID: "ses_root" });
    assert.equal(nudgesOf(fake).length, 0, "the run took over the request, so the earlier skill plan is gone");
  });
});

test("v2: no nudge once every planned skill is loaded or skipped", async () => {
  await withHooks(async (dir, fake) => {
    await installReceipts(dir);
    await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m1", prompt: { text: deckPrompt }, delivery: "queue" });
    for (const id of ["lit-pptx", "lit-docx", "lit-scientific-visualization"]) await fake.run("tool", "execute.after", skillLoad(id, `# ${id}\nthe full skill`));
    fake.emit({ type: "session.text.ended", data: { sessionID: "ses_root", assistantMessageID: "a1", text: "SKIP lit-crucible: small" } });
    await settle(20);
    await fake.run("session", "experimental.idle", { sessionID: "ses_root" });
    assert.equal(nudgesOf(fake).length, 0);
  });
});
