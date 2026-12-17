// Organic enrollment of the start-work autopilot and the suggestion tier: each piece is reached through the
// host entry points users touch (the OpenCode 1 plugin hooks and the OpenCode 2 server setup), and the new
// modules ship in the package build. A port that passed its unit tests but fired on nothing fails here.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createBoundedAuthorityLifecycle } from "../src/bounded-authority.ts";
import { createLitOpenCodePlugin } from "../src/server.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { pinAsk } from "../test-support/ask-config-home.mjs";
import { createFakeV2Context, until } from "../test-support/opencode-v2-fake.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const planText = "# p\n\n## Todos\n\n- [ ] 1. a\n- [ ] 2. b\n\n## Done when\n\ncheck: `node check.mjs`\n";

async function withDir(fn) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-autopilot-enroll-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = pinAsk(path.join(dir, "xdg"));
  try {
    await fs.mkdir(path.join(dir, "plans"));
    await fs.writeFile(path.join(dir, "plans", "p.md"), planText);
    await fs.writeFile(path.join(dir, "check.mjs"), "process.exit(0);\n");
    await fn(dir);
  } finally {
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const tickAll = (dir) => fs.writeFile(path.join(dir, "plans", "p.md"), planText.replaceAll("- [ ]", "- [x]"));

test("OpenCode 1: typed start-work attaches the autopilot, bash is parked, lit approve x answers, and idle closes the run", async () => {
  await withDir(async (dir) => {
    const prompts = [];
    const toasts = [];
    const client = {
      session: {
        get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }),
        promptAsync: async (input) => { prompts.push(input); return { data: {} }; }
      },
      tui: { showToast: async (input) => { toasts.push(input.body); return { data: true }; } }
    };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    const send = async (text, id) => {
      const output = { message: { id, sessionID: "ses_owner", role: "user" }, parts: [{ id: `p_${id}`, sessionID: "ses_owner", messageID: id, type: "text", text }] };
      await hooks["chat.message"]({ sessionID: "ses_owner", messageID: id, agent: "build" }, output);
      return output.parts.slice(1).map((part) => part.text).join("\n");
    };
    try {
      assert.match(await send("start-work plans/p.md", "m1"), /Autopilot is on for this run/u);
      await assert.rejects(
        hooks["tool.execute.before"]({ tool: "bash", sessionID: "ses_owner", callID: "c1" }, { args: { command: "git pu" + "sh origin main" } }),
        /parked \[X\] `git pus[h] origin main`/u
      );
      assert.ok(toasts.some((toast) => /Parked \[X\]/u.test(toast.message)), "the park ping reaches the TUI");
      await hooks["tool.execute.before"]({ tool: "bash", sessionID: "ses_owner", callID: "c2" }, { args: { command: "cat plans/p.md" } });
      await hooks.event({ event: { type: "session.idle", properties: { sessionID: "ses_owner" } } });
      assert.match(prompts.at(-1).body.parts[0].text, /Continue the start-work run/u, "the driver continues the turn");
      assert.match(await send("lit approve x ", "m2"), /not the exact answer/u);
      await tickAll(dir);
      await hooks.event({ event: { type: "session.idle", properties: { sessionID: "ses_owner" } } });
      const inbox = prompts.at(-1);
      assert.equal(inbox.body.noReply, true, "the inbox is shown without asking the model for a reply");
      assert.match(inbox.body.parts[0].text, /^LitOpenCode start-work is waiting on you\n/u);
      assert.equal((await createBoundedAuthorityLifecycle(dir).read()).status, "active", "an outward parked step keeps the run open");
      assert.match(await send("lit deny", "m3"), /Dropped 1 parked step/u);
      await hooks.event({ event: { type: "session.idle", properties: { sessionID: "ses_owner" } } });
      assert.match(prompts.at(-1).body.parts[0].text, /^LitOpenCode start-work is done\n/u);
      assert.equal((await createBoundedAuthorityLifecycle(dir).read()).status, "completed");
      for (const sent of prompts) assert.doesNotMatch(sent.body.parts[0].text, /lit cancel/u);
    } finally {
      await hooks.dispose();
    }
  });
});

test("OpenCode 1: a plain prompt without lit gets the suggestion note as a synthetic part", async () => {
  await withDir(async (dir) => {
    // The rule's skill is a moved one: it is offered only when its extension copy is installed.
    const skillDir = path.join(dir, "xdg", "opencode", "skills", "lit-scientific-visualization");
    await fs.mkdir(skillDir, { recursive: true });
    await fs.writeFile(path.join(skillDir, ".litfamily-extension.json"), JSON.stringify({ id: "lit-scientific-visualization", variant: "litopencode" }));
    const client = { session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }) } };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    try {
      const output = { message: { id: "m1", sessionID: "ses_a", role: "user" }, parts: [{ id: "p1", sessionID: "ses_a", messageID: "m1", type: "text", text: "plot this csv" }] };
      await hooks["chat.message"]({ sessionID: "ses_a", messageID: "m1", agent: "build" }, output);
      const added = output.parts.slice(1);
      assert.equal(added.length, 1);
      assert.equal(added[0].synthetic, true);
      assert.match(added[0].text, /- lit-scientific-visualization: /u);
    } finally {
      await hooks.dispose();
    }
  });
});

test("M02: OpenCode 1: any compaction leaves a handoff note with the current row, and a fresh HANDOFF.md is named first", async () => {
  await withDir(async (dir) => {
    const client = {
      session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async () => ({ data: {} }) },
      tui: { showToast: async () => ({ data: true }) }
    };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    try {
      const plain = { context: [] };
      await hooks["experimental.session.compacting"]({ sessionID: "ses_owner" }, plain);
      const quiet = plain.context.find((line) => /handoff note/u.test(line));
      assert.match(quiet, /\.litopencode\/handoff\/precompact-ses_owner\.md/u, "a compaction with no run still leaves a note");
      assert.match(quiet, /the user's goal and any open decision/u);
      const output = { message: { id: "m1", sessionID: "ses_owner", role: "user" }, parts: [{ id: "p1", sessionID: "ses_owner", messageID: "m1", type: "text", text: "start-work plans/p.md" }] };
      await hooks["chat.message"]({ sessionID: "ses_owner", messageID: "m1", agent: "build" }, output);
      await fs.writeFile(path.join(dir, "plans", "p.md"), planText.replace("- [ ] 1. a", "- [x] 1. a"));
      const compacted = { context: [] };
      await hooks["experimental.session.compacting"]({ sessionID: "ses_owner" }, compacted);
      const line = compacted.context.find((entry) => /handoff note/u.test(entry));
      assert.match(line, /plans\/p\.md/u);
      assert.match(line, /1 of 2 rows done/u);
      assert.match(line, /current row "2\. b"/u);
      assert.doesNotMatch(line, /HANDOFF\.md/u, "no fresh HANDOFF.md, none named");
      const note = await fs.readFile(path.join(dir, ".litopencode", "handoff", "precompact-ses_owner.md"), "utf8");
      assert.match(note, /Current row: 2\. b/u);
      await fs.writeFile(path.join(dir, "HANDOFF.md"), "# Handoff\n");
      const again = { context: [] };
      await hooks["experimental.session.compacting"]({ sessionID: "ses_owner" }, again);
      assert.match(again.context.find((entry) => /handoff note/u.test(entry)), /^LitOpenCode saved a handoff note[^\n]*Read HANDOFF\.md first/u);
    } finally {
      await hooks.dispose();
    }
  });
});

test("M02: OpenCode 2: the compaction hook leaves the same handoff note", async () => {
  await withDir(async (dir) => {
    const fake = createFakeV2Context({ directory: dir, sessions: { ses_root: { id: "ses_root", agent: "build" } } });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    try {
      await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m1", prompt: { text: "start-work plans/p.md" }, delivery: "queue" });
      const event = { sessionID: "ses_root", agent: "build", system: [], options: {} };
      await fake.run("session", "compaction", event);
      const line = event.system.map((part) => part.text).find((entry) => /handoff note/u.test(entry));
      assert.match(line, /0 of 2 rows done/u);
      assert.match(line, /current row "1\. a"/u);
      assert.ok(existsSync(path.join(dir, ".litopencode", "handoff", "precompact-ses_root.md")));
    } finally {
      await cleanup();
    }
  });
});

test("S17: OpenCode 1: a typed lit check-back reaches the report and starts no lit route; OpenCode 2 too", async () => {
  await withDir(async (dir) => {
    const client = { session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async () => ({ data: {} }) }, tui: { showToast: async () => ({ data: true }) } };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    try {
      const output = { message: { id: "m1", sessionID: "ses_cb", role: "user" }, parts: [{ id: "p1", sessionID: "ses_cb", messageID: "m1", type: "text", text: "lit check-back" }] };
      await hooks["chat.message"]({ sessionID: "ses_cb", messageID: "m1", agent: "build" }, output);
      const added = output.parts.slice(1);
      assert.ok(added.some((part) => /check-back \(report only\)/u.test(part.text)), JSON.stringify(added.map((part) => part.text)));
      assert.equal(added.length, 1, "the report is the only part added: no lit route started");
      await assert.rejects(hooks["tool.execute.before"]({ tool: "write", sessionID: "ses_cb", callID: "w1" }, { args: { filePath: path.join(dir, "x.txt"), content: "x" } }), /report-only/u);
    } finally {
      await hooks.dispose();
    }
    const fake = createFakeV2Context({ directory: dir, sessions: { ses_v2: { id: "ses_v2", agent: "build" } } });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    try {
      await fake.run("session", "prompt", { sessionID: "ses_v2", messageID: "m2", prompt: { text: "lit check-back" }, delivery: "queue" });
      const event = { sessionID: "ses_v2", agent: "build", system: [], options: {} };
      await fake.run("session", "context", event);
      assert.ok(event.system.some((part) => /check-back \(report only\)/u.test(part.text)));
    } finally {
      await cleanup();
    }
  });
});

test("R04 / R05: OpenCode 1: a plain prompt no rule fits, or one only a core skill fits, gets nothing added", async () => {
  await withDir(async (dir) => {
    const client = { session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }) } };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    try {
      for (const [index, text] of ["tidy this paragraph", "give me some ideas for the release name"].entries()) {
        const output = { message: { id: `m${index}`, sessionID: "ses_a", role: "user" }, parts: [{ id: `p${index}`, sessionID: "ses_a", messageID: `m${index}`, type: "text", text }] };
        await hooks["chat.message"]({ sessionID: "ses_a", messageID: `m${index}`, agent: "build" }, output);
        assert.equal(output.parts.length, 1, text);
      }
    } finally {
      await hooks.dispose();
    }
  });
});

test("OpenCode 2: the shell tool is parked, the turn end drives the run, and the inbox is a synthetic message", async () => {
  await withDir(async (dir) => {
    const sessions = { ses_root: { id: "ses_root", agent: "build" } };
    const fake = createFakeV2Context({ directory: dir, sessions });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    try {
      await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m1", prompt: { text: "start-work plans/p.md" }, delivery: "queue" });
      await assert.rejects(fake.run("tool", "execute.before", { tool: "shell", sessionID: "ses_root", agent: "build", messageID: "m1", id: "c1", input: { command: "git pu" + "sh origin main" } }), /parked \[X\]/u);
      const noticesFile = path.join(dir, ".litopencode", "notices.jsonl");
      assert.match(readFileSync(noticesFile, "utf8"), /Parked \[X\]/u, "the park ping goes to the notices file the TUI shows");
      await tickAll(dir);
      fake.emit({ type: "session.execution.succeeded", data: { sessionID: "ses_root" } });
      await until(() => fake.notices.some((notice) => /^LitOpenCode start-work is waiting on you\n/u.test(notice.text)));
      const inbox = fake.notices.find((notice) => /^LitOpenCode start-work is waiting on you\n/u.test(notice.text));
      assert.equal(inbox.resume, false);
      assert.equal((await createBoundedAuthorityLifecycle(dir).read()).status, "active");
    } finally {
      await cleanup();
    }
  });
});

test("the new modules ship in the build and the shipped rule set matches the gate", () => {
  for (const name of ["autopilot", "autopilot-shell", "autopilot-plan", "autopilot-hooks", "suggestion-tier"]) {
    assert.ok(existsSync(path.join(repoRoot, "src", `${name}.ts`)), name);
    assert.ok(existsSync(path.join(repoRoot, "dist", `${name}.js`)), `dist/${name}.js is built`);
  }
  const server = readFileSync(path.join(repoRoot, "src", "server.ts"), "utf8");
  const v2 = readFileSync(path.join(repoRoot, "src", "v2", "server.ts"), "utf8");
  for (const source of [server, v2]) {
    assert.match(source, /createAutopilotRuntime\(/u);
    assert.match(source, /suggestion: suggestionNote/u);
    assert.match(source, /autopilotAnswer:/u);
  }
});

test("OpenCode 1: the driver and a progress fence continue a run on its own agent and model", async () => {
  await withDir(async (dir) => {
    const prompts = [];
    const client = {
      session: {
        get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }),
        message: async () => ({ data: { info: { role: "assistant" }, parts: [] } }),
        promptAsync: async (input) => { prompts.push(input); return { data: {} }; }
      },
      tui: { showToast: async () => ({ data: true }) }
    };
    const route = { agent: "lit-implement", model: { providerID: "openai", modelID: "gpt-test" } };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    try {
      await hooks["chat.message"](
        { sessionID: "ses_owner", messageID: "m1", agent: "lit-implement" },
        { message: { id: "m1", sessionID: "ses_owner", role: "user", ...route }, parts: [{ id: "p1", sessionID: "ses_owner", messageID: "m1", type: "text", text: "start-work plans/p.md" }] }
      );
      await hooks.event({ event: { type: "session.idle", properties: { sessionID: "ses_owner" } } });
      assert.match(prompts[0].body.parts[0].text, /Continue the start-work run/u);
      const state = await createBoundedAuthorityLifecycle(dir).read();
      const fence = ["```litopencode-progress", JSON.stringify({ schemaVersion: 3, workId: state.workId, revision: state.revision, progressId: "p-1", summary: "row 1 done" }), "```"].join("\n");
      await hooks.event({ event: { type: "message.part.updated", properties: { part: { id: "pt1", sessionID: "ses_owner", messageID: "a1", type: "text", text: fence } } } });
      assert.equal(prompts.length, 2, "the fence was continued");
      for (const sent of prompts) {
        assert.equal(sent.body.agent, "lit-implement");
        assert.deepEqual(sent.body.model, route.model);
      }
    } finally {
      await hooks.dispose();
    }
  });
});

test("OpenCode 1: a run the user approved in the planning-only agent continues in the default agent", async () => {
  await withDir(async (dir) => {
    const { proposeGoal } = await import("../src/goal-pipeline.ts");
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText, sessionID: "ses_owner", run: () => ({ status: 1, signal: null }) });
    const prompts = [];
    const client = {
      session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async (input) => { prompts.push(input); return { data: {} }; } },
      tui: { showToast: async () => ({ data: true }) }
    };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    try {
      await hooks["chat.message"](
        { sessionID: "ses_owner", messageID: "m1", agent: "lit-plan" },
        { message: { id: "m1", sessionID: "ses_owner", role: "user", agent: "lit-plan" }, parts: [{ id: "p1", sessionID: "ses_owner", messageID: "m1", type: "text", text: "yes" }] }
      );
      await hooks.event({ event: { type: "session.idle", properties: { sessionID: "ses_owner" } } });
      assert.match(prompts[0].body.parts[0].text, /Continue the start-work run/u);
      assert.equal(prompts[0].body.agent, undefined);
    } finally {
      await hooks.dispose();
    }
  });
});

test("Q01: OpenCode 1: a lit session that edits code gets the shadow warning; enforce continues the turn with the named check", async () => {
  await withDir(async (dir) => {
    await fs.writeFile(path.join(dir, "package.json"), JSON.stringify({ scripts: { test: "node --test" } }));
    const calls = [];
    const client = {
      session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async (request) => { calls.push({ kind: "prompt", text: request.body.parts[0].text }); return { data: {} }; }, status: async () => ({ data: {} }) },
      config: { providers: async () => ({ data: { providers: [] } }) },
      tui: { showToast: async (request) => { calls.push({ kind: "toast", text: request.body.message }); return { data: true }; } }
    };
    const run = async (config) => {
      calls.length = 0;
      await fs.mkdir(path.join(dir, ".litopencode"), { recursive: true });
      await fs.writeFile(path.join(dir, ".litopencode", "config.json"), JSON.stringify(config));
      const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
      try {
        const output = { message: { id: "m1", sessionID: "ses_q", role: "user" }, parts: [{ id: "p1", sessionID: "ses_q", messageID: "m1", type: "text", text: "lit fix the parser" }] };
        await hooks["chat.message"]({ sessionID: "ses_q", messageID: "m1", agent: "build" }, output);
        await hooks["tool.execute.after"]({ tool: "edit", sessionID: "ses_q", callID: "e1", args: { filePath: path.join(dir, "src", "a.ts") } }, { title: "", output: "ok", metadata: {} });
        await hooks.event({ event: { type: "session.idle", properties: { sessionID: "ses_q" } } });
      } finally {
        await hooks.dispose();
      }
    };
    await run({});
    assert.ok(calls.some((call) => call.kind === "toast" && /receipt gate: code changed after the last passing check\. Run `npm test`/u.test(call.text)), JSON.stringify(calls));
    await run({ receiptGate: "enforce" });
    assert.ok(calls.some((call) => call.kind === "prompt" && /Run `npm test`, fix what fails/u.test(call.text)), JSON.stringify(calls));
  });
});

test("Q01: OpenCode 2: enforce continues the turn after a code edit with no passing check", async () => {
  await withDir(async (dir) => {
    await fs.writeFile(path.join(dir, "package.json"), JSON.stringify({ scripts: { test: "node --test" } }));
    await fs.mkdir(path.join(dir, ".litopencode"), { recursive: true });
    await fs.writeFile(path.join(dir, ".litopencode", "config.json"), JSON.stringify({ receiptGate: "enforce" }));
    const fake = createFakeV2Context({ directory: dir, sessions: { ses_v2: { id: "ses_v2", agent: "build" } } });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    try {
      await fake.run("session", "prompt", { sessionID: "ses_v2", messageID: "m1", prompt: { text: "lit fix the parser" } });
      await fake.run("tool", "execute.after", { tool: "edit", sessionID: "ses_v2", agent: "build", messageID: "m1", id: "e1", input: { filePath: path.join(dir, "src", "a.ts") }, status: "completed", result: { content: "ok" } });
      fake.emit({ type: "session.execution.succeeded", data: { sessionID: "ses_v2" } });
      await until(() => fake.prompts.some((entry) => /receipt gate/u.test(entry.text)));
    } finally {
      await cleanup();
    }
  });
});

test("Q03: OpenCode 1 and 2: a lit turn that edits index.html with no probe is continued with the probe request", async () => {
  await withDir(async (dir) => {
    const calls = [];
    const client = {
      session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async (request) => { calls.push(request.body.parts[0].text); return { data: {} }; }, status: async () => ({ data: {} }) },
      config: { providers: async () => ({ data: { providers: [] } }) },
      tui: { showToast: async () => ({ data: true }) }
    };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    try {
      const output = { message: { id: "m1", sessionID: "ses_ui", role: "user" }, parts: [{ id: "p1", sessionID: "ses_ui", messageID: "m1", type: "text", text: "lit restyle the landing page" }] };
      await hooks["chat.message"]({ sessionID: "ses_ui", messageID: "m1", agent: "build" }, output);
      await hooks["tool.execute.after"]({ tool: "edit", sessionID: "ses_ui", callID: "e1", args: { filePath: path.join(dir, "index.html") } }, { title: "", output: "ok", metadata: {} });
      await hooks.event({ event: { type: "session.idle", properties: { sessionID: "ses_ui" } } });
      assert.ok(calls.some((text) => /Interface limitation: <why>/u.test(text)), JSON.stringify(calls));
    } finally {
      await hooks.dispose();
    }
    const fake = createFakeV2Context({ directory: dir, sessions: { ses_v2ui: { id: "ses_v2ui", agent: "build" } } });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    try {
      await fake.run("session", "prompt", { sessionID: "ses_v2ui", messageID: "m1", prompt: { text: "lit restyle the landing page" } });
      await fake.run("tool", "execute.after", { tool: "edit", sessionID: "ses_v2ui", agent: "build", messageID: "m1", id: "e1", input: { filePath: path.join(dir, "index.html") }, status: "completed", result: { content: "ok" } });
      fake.emit({ type: "session.execution.succeeded", data: { sessionID: "ses_v2ui" } });
      await until(() => fake.prompts.some((entry) => /Interface limitation: <why>/u.test(entry.text)));
    } finally {
      await cleanup();
    }
  });
});

test("Q05: OpenCode 1 and 2: an edit that adds a comment line carries the comment-checker hand-off on its result", async () => {
  await withDir(async (dir) => {
    const client = { session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async () => ({ data: {} }) }, tui: { showToast: async () => ({ data: true }) } };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    try {
      const result = { title: "", output: "Edit applied.", metadata: {} };
      await hooks["tool.execute.after"]({ tool: "edit", sessionID: "ses_c", callID: "e1", args: { filePath: path.join(dir, "a.js"), oldString: "f();", newString: "// calls f\nf();" } }, result);
      assert.match(result.output, /comment-checker[\s\S]*^- \/\/ calls f$/mu);
    } finally {
      await hooks.dispose();
    }
    const fake = createFakeV2Context({ directory: dir, sessions: { ses_c2: { id: "ses_c2", agent: "build" } } });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    try {
      const event = { tool: "edit", sessionID: "ses_c2", agent: "build", messageID: "m1", id: "e2", input: { filePath: path.join(dir, "b.py"), oldString: "x = 1", newString: "# why x\nx = 1" }, status: "completed", result: { content: "Edit applied." } };
      await fake.run("tool", "execute.after", event);
      const text = typeof event.result.content === "string" ? event.result.content : event.result.content.map((part) => part.text).join("\n");
      assert.match(text, /^- # why x$/mu);
    } finally {
      await cleanup();
    }
  });
});

test("Q08: OpenCode 1: a lit-plan reply with task rows is saved as a draft at the turn end and named in a toast", async () => {
  await withDir(async (dir) => {
    const toasts = [];
    const client = {
      session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async () => ({ data: {} }), status: async () => ({ data: {} }) },
      config: { providers: async () => ({ data: { providers: [] } }) },
      tui: { showToast: async (request) => { toasts.push(request.body.message); return { data: true }; } }
    };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    try {
      const output = { message: { id: "m1", sessionID: "ses_p", role: "user", agent: "lit-plan" }, parts: [{ id: "p1", sessionID: "ses_p", messageID: "m1", type: "text", text: "plan the parser cleanup" }] };
      await hooks["chat.message"]({ sessionID: "ses_p", messageID: "m1", agent: "lit-plan" }, output);
      await hooks["experimental.text.complete"]({ sessionID: "ses_p", messageID: "m2", partID: "t1" }, { text: "# Parser cleanup\n\n- [ ] 1. Split the lexer\n\nApprove?" });
      await hooks.event({ event: { type: "session.idle", properties: { sessionID: "ses_p" } } });
      assert.ok(toasts.some((text) => /saved this plan as a draft at \.litopencode\/plans\/drafts\/\d{4}-\d{2}-\d{2}-parser-cleanup\.md/u.test(text)), JSON.stringify(toasts));
    } finally {
      await hooks.dispose();
    }
  });
});

test("X23: OpenCode 1 and 2: the first turn's system text names the newest saved plan", async () => {
  await withDir(async (dir) => {
    const { persistApprovedPlan } = await import("../src/durable-plan.ts");
    await persistApprovedPlan(dir, { schemaVersion: 1, requestId: "req-x23", revision: 1, slug: "parser", approved: true, markdown: "# parser\n\n## TODOs\n- [ ] 1. one\n\nOrchestration: single lane\n" });
    const client = { session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async () => ({ data: {} }) }, tui: { showToast: async () => ({ data: true }) } };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    try {
      const output = { system: [] };
      await hooks["experimental.chat.system.transform"]({ sessionID: "ses_n", model: {} }, output);
      assert.ok(output.system.some((line) => /^Newest saved plan: \.litopencode\/plans\/parser\.md \(1 open row\)/u.test(line)), JSON.stringify(output.system));
    } finally {
      await hooks.dispose();
    }
    const fake = createFakeV2Context({ directory: dir, sessions: { ses_n2: { id: "ses_n2", agent: "build" } } });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    try {
      const event = { sessionID: "ses_n2", agent: "build", system: [], options: {} };
      await fake.run("session", "context", event);
      assert.ok(event.system.some((part) => /Newest saved plan/u.test(part.text)), JSON.stringify(event.system));
    } finally {
      await cleanup();
    }
  });
});

test("X08: OpenCode 1: an open litgoal criterion continues the turn by name; a pause word lets that turn end", async () => {
  await withDir(async (dir) => {
    const { createGoals } = await import("../src/ledger.ts");
    await createGoals(dir, { sessionId: "ses_g", objective: "o", criteria: ["the parser accepts tabs"] });
    const prompts = [];
    const client = {
      session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async (request) => { prompts.push(request.body.parts[0].text); return { data: {} }; }, status: async () => ({ data: {} }) },
      config: { providers: async () => ({ data: { providers: [] } }) },
      tui: { showToast: async () => ({ data: true }) }
    };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    try {
      const say = async (text, id) => {
        const output = { message: { id, sessionID: "ses_g", role: "user" }, parts: [{ id: `p${id}`, sessionID: "ses_g", messageID: id, type: "text", text }] };
        await hooks["chat.message"]({ sessionID: "ses_g", messageID: id, agent: "build" }, output);
        await hooks.event({ event: { type: "session.idle", properties: { sessionID: "ses_g" } } });
      };
      await say("work on the parser", "m1");
      assert.ok(prompts.some((text) => /^Litgoal autoloop 1\/8, 30 min left: C1 is still pending: the parser accepts tabs/u.test(text)), JSON.stringify(prompts));
      const before = prompts.length;
      await say("pause", "m2");
      assert.equal(prompts.filter((text) => text.startsWith("Litgoal autoloop")).length, prompts.slice(0, before).filter((text) => text.startsWith("Litgoal autoloop")).length);
    } finally {
      await hooks.dispose();
    }
  });
});
