import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Message } from "@opencode/ai";
import { detectChatActivationMode, promptForChatActivationMode } from "../src/activation-routing.ts";
import { createBoundedAuthorityLifecycle } from "../src/bounded-authority.ts";
import { captureKnowledgeEvent, reviewKnowledgeRecord } from "../src/knowledge.ts";
import { createLitGoalOperations } from "../src/ledger.ts";
import { readerFacingCommunicationContract } from "../src/reader-facing-output.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { pinAsk } from "../test-support/ask-config-home.mjs";
import { createFakeV2Context, until } from "../test-support/opencode-v2-fake.mjs";

// OpenCode 2 has no message parts to append to. A lit prompt is marked in the user message metadata at
// admission (`prompt` hook), and the activation instructions reach the model through the `context` hook
// as one system part per request.
async function withSession(fn, before = async () => undefined) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-v2-session-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = pinAsk(path.join(dir, "xdg"));
  const sessions = { ses_root: { id: "ses_root", agent: "lit-loop" }, ses_child: { id: "ses_child", parentID: "ses_root" }, ...(await before(dir)) };
  const fake = createFakeV2Context({ directory: dir, sessions });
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

const prompt = (text, sessionID = "ses_root", messageID = "msg_1") => ({ sessionID, messageID, prompt: { text }, delivery: "queue" });
const context = (sessionID = "ses_root", agent = "lit-loop") => ({
  sessionID,
  agent,
  model: { providerID: "openai", id: "gpt-test" },
  system: [],
  messages: [],
  options: {},
  tools: {}
});

test("a lit prompt is marked at admission and its activation reaches every request exactly once", async () => {
  await withSession(async (_dir, fake) => {
    const text = "lit fix the failing test";
    const mode = detectChatActivationMode(text, "lit-loop");
    const admitted = await fake.run("session", "prompt", prompt(text));
    assert.deepEqual(admitted.metadata?.litopencode, { mode, trigger: "lit", source: "prompt" });
    assert.equal(admitted.prompt.text, text);
    const activation = promptForChatActivationMode(mode, text);
    for (let request = 0; request < 2; request += 1) {
      const event = await fake.run("session", "context", context());
      assert.equal(event.system.filter((part) => part.text === activation).length, 1, `request ${request}`);
      for (const part of event.system) assert.equal(part.type, "text");
    }
  });
});

test("a plain prompt gets no mark and no activation, but the static rules and the reader contract still arrive", async () => {
  await withSession(async (_dir, fake) => {
    const admitted = await fake.run("session", "prompt", prompt("what does this function return?"));
    assert.equal(admitted.metadata, undefined);
    const event = await fake.run("session", "context", context());
    assert.ok(event.system.length >= 1);
    assert.equal(event.system.at(-1).text, readerFacingCommunicationContract);
    assert.ok(!event.system.some((part) => /LIT IGNITED|lit-task/u.test(part.text) && part.text !== readerFacingCommunicationContract));
  });
});

test("the reader contract is not added again when the agent prompt already carries it", async () => {
  await withSession(async (_dir, fake) => {
    const agentPrompt = `You are Lit Loop.\n${readerFacingCommunicationContract}\nMore agent text.`;
    const event = await fake.run("session", "context", { ...context(), system: [{ type: "text", text: agentPrompt }] });
    const copies = event.system.reduce((sum, part) => sum + part.text.split(readerFacingCommunicationContract).length - 1, 0);
    assert.equal(copies, 1);
    assert.equal(event.system[0].text, agentPrompt);
  });
});

test("a delegated child session never re-enters a lit workflow", async () => {
  await withSession(async (_dir, fake) => {
    const admitted = await fake.run("session", "prompt", prompt("lit fix it", "ses_child"));
    assert.equal(admitted.metadata, undefined);
    const event = await fake.run("session", "context", context("ses_child", "lit-explore"));
    assert.ok(!event.system.some((part) => part.text === promptForChatActivationMode("lit-task", "lit fix it")));
  });
});

test("compaction keeps rule-derived constraints and re-arms rule delivery", async () => {
  await withSession(async (_dir, fake) => {
    const event = await fake.run("session", "compaction", context());
    assert.ok(event.system.some((part) => /repository rules will be re-delivered after this compaction/u.test(part.text)));
  });
});

test("agent request settings that OpenCode 2 does not send yet ride the context hook", async () => {
  await withSession(async (_dir, fake) => {
    const event = await fake.run("session", "context", context("ses_root", "lit-loop"));
    assert.equal(typeof event.options.reasoningEffort, "string");
    const preset = await fake.run("session", "context", { ...context("ses_root", "lit-loop"), options: { reasoningEffort: "low" } });
    assert.equal(preset.options.reasoningEffort, "low");
  });
});

// D-OC6: OpenCode 1 leaves a synthetic part marked typed:"suggestion"; OpenCode 2 has no parts, so a fired rule
// leaves the same mark on the prompt's metadata and one ledger line a test or a QA script can read.
test("a prompt that fires a suggestion rule leaves a mark and one suggestion.offered ledger line, a catalog-only prompt leaves none", async () => {
  // The rule's skill is a moved one, so its extension copy is installed here; without it nothing is offered.
  const installExtension = async (dir) => {
    const skillDir = path.join(dir, "xdg", "opencode", "skills", "lit-scientific-visualization");
    await fs.mkdir(skillDir, { recursive: true });
    await fs.writeFile(path.join(skillDir, ".litfamily-extension.json"), JSON.stringify({ id: "lit-scientific-visualization", variant: "litopencode" }));
    return {};
  };
  await withSession(async (dir, fake) => {
    const admitted = await fake.run("session", "prompt", prompt("plot the numbers in results.csv as a line chart"));
    assert.equal(admitted.metadata?.litopencode?.typed, "suggestion");
    const event = await fake.run("session", "context", context());
    assert.ok(event.system.some((part) => /may fit this request[\s\S]*lit-scientific-visualization/u.test(part.text)), "the note still reaches the model");
    const events = await createLitGoalOperations(dir).read();
    const offered = events.filter((entry) => entry.type === "suggestion.offered");
    assert.equal(offered.length, 1);
    assert.deepEqual(offered[0].rules, ["lit-scientific-visualization"]);
    assert.equal(offered[0].sessionID, "ses_root");
    assert.equal(JSON.stringify(offered[0]).includes("results.csv"), false, "the user's text is not stored");
    const plain = await fake.run("session", "prompt", prompt("what does this function return?", "ses_root", "msg_2"));
    assert.equal(plain.metadata, undefined);
    assert.equal((await createLitGoalOperations(dir).read()).filter((entry) => entry.type === "suggestion.offered").length, 1);
  }, installExtension);
});

test("QUIET-NO-LIT S1/S3: without lit, a missing extra is not offered and the bundled humanizer rule waits for the first lit prompt", async () => {
  // A session id no earlier test in this process has used: which sessions saw `lit` is per process.
  const quietSession = "ses_quiet_no_lit";
  await withSession(async (dir, fake) => {
    const admitted = await fake.run("session", "prompt", prompt("plot the numbers in results.csv as a line chart", quietSession));
    assert.equal(admitted.metadata, undefined, "a rule that fired only for a missing extra leaves no mark");
    const quiet = await fake.run("session", "context", context(quietSession));
    assert.ok(!quiet.system.some((part) => /may fit this request|not installed|extensions install/u.test(part.text)));
    assert.ok(!quiet.system.some((part) => /lit-humanizer\.md/u.test(part.text)), "no humanizer rule before lit");
    assert.equal((await createLitGoalOperations(dir).read()).filter((entry) => entry.type === "suggestion.offered").length, 0);

    await fake.run("session", "prompt", prompt("lit tidy the release notes", quietSession, "msg_2"));
    for (let request = 0; request < 2; request += 1) {
      const event = await fake.run("session", "context", context(quietSession));
      assert.ok(event.system.some((part) => /lit-humanizer\.md/u.test(part.text)), `humanizer rule after lit, request ${request}`);
    }
  }, async () => ({ [quietSession]: { id: quietSession, agent: "lit-loop" } }));
});

test("a prompt sent with `opencode2 run \"lit …\"` is unwrapped from the quotes run adds, while quoted text inside a prompt stays inactive", async () => {
  await withSession(async (_dir, fake) => {
    const wrapped = await fake.run("session", "prompt", prompt('"lit loop add a greeting line to README"'));
    assert.equal(wrapped.metadata?.litopencode?.mode, "lit-loop");
    assert.equal(wrapped.prompt.text, '"lit loop add a greeting line to README"');
    const escaped = await fake.run("session", "prompt", prompt('"lit fix the \\"login\\" test"', "ses_root", "msg_2"));
    assert.equal(escaped.metadata?.litopencode?.mode, "lit-loop", "a bare lit prompt runs lit-loop");
    const inner = await fake.run("session", "prompt", prompt('please do not "lit fix it" yet', "ses_root", "msg_3"));
    assert.equal(inner.metadata?.litopencode, undefined);
  });
});

// Text that comes from the project or from a lifecycle file, not from LitOpenCode's own instructions,
// rides the user channel as on OpenCode 1, where it was a part of the user message. OpenCode 2's system
// parts are operator instructions, so only the activation text, the rules and the reader contract go there.
const userTurn = (text) => ({ ...context(), messages: [Message.user("earlier"), Message.system("host note"), Message.user(text)] });
const lastUserText = (event) => event.messages.findLast((message) => message.role === "user").content.map((part) => part.text);

test("local knowledge records reach the model in the user message, not as system text", async () => {
  await withSession(async (_dir, fake) => {
    const text = "where is the knowledge authority file kept?";
    await fake.run("session", "prompt", prompt(text));
    const event = await fake.run("session", "context", userTurn(text));
    const parts = lastUserText(event);
    assert.equal(parts[0], text);
    assert.ok(parts.slice(1).some((part) => part.includes("claims.jsonl")), "knowledge appended to the user message");
    assert.equal(event.messages.at(-1).constructor, Message.user("earlier").constructor, "the host's own message class is kept");
    assert.ok(!event.system.some((part) => part.text.includes("claims.jsonl")), "no knowledge in system parts");
    assert.deepEqual(event.messages[0].content.map((part) => part.text), ["earlier"], "older messages untouched");
  }, async (dir) => {
    const captured = await captureKnowledgeEvent(dir, { kind: "decision", text: "Use claims.jsonl as the only knowledge authority file.", evidenceRef: "docs/architecture.md:42", source: "wikify-tool" }, { surface: "tool.wikify" });
    await reviewKnowledgeRecord(dir, { id: captured.record.id, state: "accepted", surface: "tool.wikify.save" });
    return {};
  });
});

test("the auto-handoff setting reply reaches the model in the user message, not as system text", async () => {
  await withSession(async (_dir, fake) => {
    await fake.run("session", "prompt", prompt("lit-handoff auto status"));
    const event = await fake.run("session", "context", userTurn("lit-handoff auto status"));
    assert.ok(lastUserText(event).some((part) => part.includes("<lit-handoff-auto-setting>")));
    assert.ok(!event.system.some((part) => part.text.includes("<lit-handoff-auto-setting>")));
  });
});

test("a chat start-work resume puts the lifecycle receipt in the user message and keeps the start-work instructions in system", async () => {
  let resume;
  await withSession(async (_dir, fake) => {
    const text = `start-work resume ${JSON.stringify(resume)}`;
    await fake.run("session", "prompt", prompt(text, "session-hook"));
    const event = await fake.run("session", "context", { ...userTurn(text), sessionID: "session-hook", agent: "lit-implement" });
    assert.ok(lastUserText(event).some((part) => part.includes("<bounded-authority-lifecycle>")), "receipt in the user message");
    assert.ok(!event.system.some((part) => part.text.includes("<bounded-authority-lifecycle>")), "no receipt in system parts");
    assert.ok(event.system.some((part) => part.text.includes("<start-work-mode>")), "start-work instructions stay in system");
  }, async (dir) => {
    await fs.mkdir(path.join(dir, "src"));
    await fs.writeFile(path.join(dir, "PLAN.md"), "# Plan\n");
    const lifecycle = createBoundedAuthorityLifecycle(dir);
    const { state } = await lifecycle.init({ schemaVersion: 3, requestId: "init-v2", sessionID: "session-hook", trustedUser: true, expectedRevision: 0, planPath: "PLAN.md", worktree: null, authorized: true, authority: [{ action: "write", root: "src" }] });
    const paused = await lifecycle.pause({ schemaVersion: 3, requestId: "pause-v2", workId: state.workId, sessionID: state.sessionID, expectedRevision: state.revision, boundary: { action: "execute", root: dir } });
    resume = { schemaVersion: 3, requestId: "resume-v2", workId: state.workId, expectedRevision: paused.state.revision, grant: { action: "execute", root: dir } };
    return { "session-hook": { id: "session-hook", agent: "lit-implement" } };
  });
});

test("the prompt hook stays fail-open when typed start, re-entry or a typed word cannot read its state", async () => {
  await withSession(async (dir, fake) => {
    // A regular file where the runtime directory belongs makes every state read and write fail.
    await fs.rm(path.join(dir, ".litopencode"), { recursive: true, force: true });
    await fs.writeFile(path.join(dir, ".litopencode"), "not a directory", "utf8");
    for (const text of ["lit approve", "lit deny", "go", "start-work plans/demo.md", "lit continue", "lit fix the failing test"]) {
      await assert.doesNotReject(fake.run("session", "prompt", prompt(text)), text);
    }
  });
});

// B2 and N-OC1: the driver's continuation and inbox come back through the prompt hook; echoed row text starts no route.
const routedRow = "lit plan the refactor, then run review-work on it";

async function withRun(fn) {
  await withSession(fn, async (dir) => {
    await fs.mkdir(path.join(dir, "plans"));
    await fs.writeFile(path.join(dir, "plans", "p.md"), `# p\n\n## Todos\n\n- [ ] 1. ${routedRow}\n\n## Done when\n\ncheck: \`node check.mjs\`\n`);
    await fs.writeFile(path.join(dir, "check.mjs"), "process.exit(0);\n");
    return { ses_root: { id: "ses_root", agent: "build" } };
  });
}

/** The own text adds no mark and no new system text (activation, skill plan or suggestion) beyond the run's own. */
async function assertNoRoute(fake, text, messageID) {
  const before = new Set((await fake.run("session", "context", context("ses_root", "build"))).system.map((part) => part.text));
  const admitted = await fake.run("session", "prompt", prompt(text, "ses_root", messageID));
  assert.equal(admitted.metadata?.litopencode, undefined, JSON.stringify(admitted.metadata));
  const after = (await fake.run("session", "context", context("ses_root", "build"))).system.map((part) => part.text);
  assert.deepEqual(after.filter((part) => !before.has(part)), []);
}

test("v2 B2: a continuation that echoes a row naming refactor, review-work and lit plan starts no route", async () => {
  await withRun(async (_dir, fake) => {
    await fake.run("session", "prompt", prompt("start-work plans/p.md", "ses_root", "m1"));
    fake.emit({ type: "session.execution.succeeded", data: { sessionID: "ses_root" } });
    await until(() => fake.prompts.some((sent) => /Continue the start-work run/u.test(sent.text)));
    const continuation = fake.prompts.find((sent) => /Continue the start-work run/u.test(sent.text)).text;
    assert.ok(continuation.includes(routedRow), "the continuation echoes the row");
    await assertNoRoute(fake, continuation, "m2");
  });
});

test("v2 B2: the inbox the driver sent starts no route when it comes back", async () => {
  await withRun(async (dir, fake) => {
    await fake.run("session", "prompt", prompt("start-work plans/p.md", "ses_root", "m1"));
    await assert.rejects(fake.run("tool", "execute.before", { tool: "shell", sessionID: "ses_root", agent: "build", messageID: "m1", id: "c1", input: { command: "git pu" + "sh origin main" } }), /parked \[X\]/u);
    const plan = path.join(dir, "plans", "p.md");
    await fs.writeFile(plan, (await fs.readFile(plan, "utf8")).replace("- [ ]", "- [x]"));
    fake.emit({ type: "session.execution.succeeded", data: { sessionID: "ses_root" } });
    await until(() => fake.notices.some((notice) => /^LitOpenCode start-work is waiting on you\n/u.test(notice.text)));
    const inbox = fake.notices.find((notice) => /^LitOpenCode start-work is waiting on you\n/u.test(notice.text)).text;
    await assertNoRoute(fake, `${inbox}\n${routedRow}`, "m2");
  });
});

test("v2 A3: a build without experimental.idle starts, still asks for load or skip, and never nudges", async () => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-v2-no-idle-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
  const fake = createFakeV2Context({ directory: dir, sessions: { ses_root: { id: "ses_root", agent: "build" } } });
  const register = fake.context.session.hook;
  fake.context.session.hook = async (name, callback) => {
    if (name === "experimental.idle") throw new Error("unknown hook experimental.idle");
    return register(name, callback);
  };
  const cleanup = await setupLitOpenCodeServer(fake.context);
  try {
    await fake.run("session", "prompt", prompt("lit make slides and a report with a chart of the experiment results"));
    const event = await fake.run("session", "context", context("ses_root", "build"));
    assert.ok(event.system.some((part) => /`Skills: <id> skip: <reason>`/u.test(part.text)), "the plan block still asks for load or skip");
    fake.emit({ type: "session.execution.succeeded", data: { sessionID: "ses_root" } });
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(fake.prompts.filter((sent) => sent.text.startsWith("<litopencode-skill-plan-check>")).length, 0);
  } finally {
    await cleanup();
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("v2 B2: a user prompt with the same words still routes", async () => {
  await withRun(async (_dir, fake) => {
    const admitted = await fake.run("session", "prompt", prompt(routedRow, "ses_root", "m1"));
    assert.equal(admitted.metadata?.litopencode?.trigger, "lit");
  });
});

test("v2: a bounded bare lit writes no ledger event, as on OpenCode 1, and an explicit lit loop writes one", async () => {
  await withSession(async (dir, fake) => {
    const activated = async () => (await createLitGoalOperations(dir).read()).filter((entry) => entry.type === "prompt.activated").map((entry) => entry.mode);
    await fake.run("session", "prompt", prompt("lit fix the typo in README.md"));
    assert.deepEqual(await activated(), []);
    await fake.run("session", "prompt", prompt("lit loop the migration", "ses_root", "msg_2"));
    assert.deepEqual(await activated(), ["lit-loop"]);
  });
});

test("v2: a typed start-work that starts the run does not also say BLOCKED", async () => {
  await withRun(async (_dir, fake) => {
    await fake.run("session", "prompt", prompt("start-work plans/p.md"));
    const started = await fake.run("session", "context", { ...userTurn("start-work plans/p.md"), agent: "build" });
    assert.ok(lastUserText(started).some((part) => /start-work began from plans\/p\.md/u.test(part)));
    const mode = started.system.find((part) => part.text.includes("<start-work-mode>"));
    assert.ok(mode !== undefined);
    assert.doesNotMatch(mode.text, /BLOCKED: Natural-language start-work activation/u);
  });
});
