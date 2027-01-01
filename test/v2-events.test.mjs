import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { promptForChatActivationMode } from "../src/activation-routing.ts";
import { createBoundedAuthorityLifecycle } from "../src/bounded-authority.ts";
import { readLivenessSync } from "../src/session-liveness.ts";
import { createV2Events } from "../src/v2/events.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { createFakeV2Context, settle, until } from "../test-support/opencode-v2-fake.mjs";

// OpenCode 2 has no plugin `event` hook; the plugin reads the event stream itself and stops reading when
// its instance is cleaned up. Event names changed: a deleted session, step usage, status, idle and the
// end of a compaction drive the same state machines the OpenCode 1 events did.
async function withEvents(projectConfig, fn) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-v2-events-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
  if (projectConfig !== undefined) {
    await fs.mkdir(path.join(dir, ".litopencode"), { recursive: true });
    await fs.writeFile(path.join(dir, ".litopencode", "config.json"), JSON.stringify(projectConfig));
  }
  const fake = createFakeV2Context({
    directory: dir,
    sessions: { ses_root: { id: "ses_root", agent: "lit-loop" } },
    models: [{ id: "openai/gpt-test", modelID: "gpt-test", providerID: "openai", name: "test", limit: { context: 1000 } }]
  });
  const cleanup = await setupLitOpenCodeServer(fake.context);
  let cleaned = false;
  try {
    await fn(dir, fake, async () => {
      cleaned = true;
      await cleanup();
    });
  } finally {
    if (!cleaned) await cleanup();
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const event = (type, data) => ({ id: `evt_${type}`, created: Date.now(), type, data });
const context = () => ({ sessionID: "ses_root", agent: "lit-loop", system: [], messages: [], options: {}, tools: {} });

test("the plugin subscribes once and stops reading the stream on cleanup", async () => {
  await withEvents(undefined, async (_dir, fake, cleanup) => {
    assert.equal(fake.subscriptions(), 1);
    await cleanup();
    assert.equal(fake.aborted(), 1);
  });
});

test("a deleted session drops its activation", async () => {
  await withEvents(undefined, async (_dir, fake) => {
    await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "msg_1", prompt: { text: "lit fix it" }, delivery: "queue" });
    const activation = promptForChatActivationMode("lit-loop", "lit fix it");
    assert.ok((await fake.run("session", "context", context())).system.some((part) => part.text.startsWith(activation)));
    fake.emit(event("session.deleted", { sessionID: "ses_root" }));
    await settle();
    assert.ok(!(await fake.run("session", "context", context())).system.some((part) => part.text.startsWith(activation)));
  });
});

test("crossing the handoff percent asks for a handoff when the turn goes idle", async () => {
  await withEvents({ autoHandoff: { enabled: true, percent: 50 } }, async (_dir, fake) => {
    fake.emit(event("session.step.started", { sessionID: "ses_root", assistantMessageID: "msg_a1", agent: "lit-loop", model: { providerID: "openai", id: "gpt-test" }, started: Date.now() }));
    fake.emit(event("session.step.ended", { sessionID: "ses_root", assistantMessageID: "msg_a1", finish: "stop", cost: 0, tokens: { input: 500, output: 100, reasoning: 0, cache: { read: 0, write: 0 } } }));
    fake.emit(event("session.status", { sessionID: "ses_root", status: { type: "idle" } }));
    // The handlers read the handoff state from disk, so the wait is for the request, not for a count of turns.
    await until(() => fake.prompts.length > 0).catch(() => undefined);
    const sent = fake.prompts.at(-1);
    assert.ok(sent, "a handoff request was sent");
    assert.equal(sent.sessionID, "ses_root");
    assert.match(sent.text, /Auto-handoff marker: ses_root/u);
  });
});

test("reasoning tokens count toward the handoff percent on OpenCode 2, which reports them beside output", async () => {
  await withEvents({ autoHandoff: { enabled: true, percent: 70 } }, async (_dir, fake) => {
    fake.emit(event("session.step.started", { sessionID: "ses_root", assistantMessageID: "msg_a1", agent: "lit-loop", model: { providerID: "openai", id: "gpt-test" }, started: Date.now() }));
    fake.emit(event("session.step.ended", { sessionID: "ses_root", assistantMessageID: "msg_a1", finish: "stop", cost: 0, tokens: { input: 600, output: 20, reasoning: 100, cache: { read: 0, write: 0 } } }));
    fake.emit(event("session.execution.succeeded", { sessionID: "ses_root" }));
    await until(() => fake.prompts.length > 0).catch(() => undefined);
    assert.match(fake.prompts.at(-1)?.text ?? "", /about 72% of the context window/u);
  });
});

test("an assistant progress fence is read from the finished text without throwing", async () => {
  await withEvents(undefined, async (_dir, fake) => {
    fake.emit(event("session.text.ended", { sessionID: "ses_root", assistantMessageID: "msg_a2", ordinal: 0, text: "```bounded-progress\n{}\n```" }));
    fake.emit(event("session.text.ended", { sessionID: "ses_root", assistantMessageID: "msg_a3", ordinal: 0, text: "plain text" }));
    await settle();
    assert.equal(fake.prompts.length, 0);
  });
});

async function withLifecycle(fn) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-v2-continuation-")));
  try {
    await fs.mkdir(path.join(dir, "src"));
    await fs.writeFile(path.join(dir, "PLAN.md"), "# Plan\n");
    const initialized = await createBoundedAuthorityLifecycle(dir).init({
      schemaVersion: 3,
      requestId: "init-v2",
      sessionID: "ses_root",
      trustedUser: true,
      expectedRevision: 0,
      planPath: "PLAN.md",
      worktree: null,
      authorized: true,
      authority: [{ action: "write", root: "src" }]
    });
    const prompts = [];
    const events = createV2Events({
      projectRoot: dir,
      paths: { autoHandoffFile: path.join(dir, "auto-handoff.json") },
      autoHandoffConfig: { enabled: false, percent: null },
      boundedAuthority: {},
      getSession: async (id) => ({ id, agent: "lit-loop" }),
      session: { prompt: async (input) => { prompts.push(input); }, compact: async () => undefined },
      model: { list: async () => [] },
      onSessionDeleted: () => undefined
    });
    await fn(events, initialized.state, prompts, dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const progressFence = (state, progressId) => ["```litopencode-progress", JSON.stringify({ schemaVersion: 3, workId: state.workId, revision: state.revision, progressId, summary: "step done" }), "```"].join("\n");

test("review M3: a bounded-authority continuation carries its message id, so a replayed text end cannot send it twice", async () => {
  await withLifecycle(async (events, state, prompts) => {
    await events.handle(event("session.text.ended", { sessionID: "ses_root", assistantMessageID: "msg_a1", ordinal: 0, text: progressFence(state, "progress-1") }));
    await events.handle(event("session.step.ended", { sessionID: "ses_root", assistantMessageID: "msg_a1" }));
    assert.equal(prompts.length, 1);
    assert.match(prompts[0].id ?? "", /^msg_litopencode_continue_[0-9a-f]{32}$/u);
  });
});

// The real host ends a cut reply's text just before `session.execution.interrupted`, with no `session.step.ended`.
test("a progress fence in a reply the user stopped sends no continuation, then or after the next turn", async () => {
  await withLifecycle(async (events, state, prompts) => {
    const fence = (id, progressId) => event("session.text.ended", { sessionID: "ses_root", assistantMessageID: id, ordinal: 0, text: progressFence(state, progressId) });
    await events.handle(fence("msg_a1", "progress-1"));
    await events.handle(event("session.execution.interrupted", { sessionID: "ses_root" }));
    assert.equal(prompts.length, 0);
    await events.handle(event("session.execution.started", { sessionID: "ses_root" }));
    await events.handle(event("session.execution.succeeded", { sessionID: "ses_root" }));
    assert.equal(prompts.length, 0, "the stopped reply is forgotten");
    await events.handle(fence("msg_a2", "progress-2"));
    await events.handle(event("session.execution.succeeded", { sessionID: "ses_root" }));
    assert.equal(prompts.length, 1, "a finished reply goes on as before");
  });
});

test("the v2 stream records idle and ended liveness for the session", async () => {
  await withLifecycle(async (events, _state, _prompts, dir) => {
    await events.handle(event("session.idle", { sessionID: "ses_root" }));
    assert.equal(readLivenessSync(dir, "ses_root")?.state, "idle");
    await events.handle(event("session.deleted", { sessionID: "ses_root" }));
    assert.equal(readLivenessSync(dir, "ses_root")?.state, "ended");
  });
});

test("review L6: a step that never ends is forgotten when its session is deleted", async () => {
  await withLifecycle(async (events) => {
    await events.handle(event("session.step.started", { sessionID: "ses_root", assistantMessageID: "msg_open", agent: "lit-loop", model: { providerID: "openai", id: "gpt-test" }, started: Date.now() }));
    assert.equal(events.pendingSteps(), 1);
    await events.handle(event("session.deleted", { sessionID: "ses_root" }));
    assert.equal(events.pendingSteps(), 0);
  });
});

// Event envelopes as OpenCode 2.2.5 publishes them on a real turn (captured from the real host with a mock
// model): the stream has no `session.status` and no `session.idle`; the end of a turn is
// `session.execution.succeeded` (or `.failed` / `.interrupted`), its start is `session.execution.started`.
const realTurn = (sessionID, tokens, end = "session.execution.succeeded") => [
  { id: "evt_19bc92e60001qEsHAJQ54MvmY2", created: 1793615015520, type: "session.execution.started", durable: { aggregateID: sessionID, seq: 2, version: 1 }, data: { sessionID } },
  { id: "evt_19bc92ed8001IhSoXjrZQ65tXg", created: 1793615015640, type: "session.step.started", durable: { aggregateID: sessionID, seq: 7, version: 1 }, location: { directory: "/proj" }, data: { sessionID, assistantMessageID: "msg_19bc92e77001uUp1aq3bXthA7z", agent: "lit-loop", model: { id: "gpt-test", providerID: "openai", variant: "default" }, snapshot: "aa1731625c66d20a520dc7c83bd8899a0a8e4ccc", started: Date.now() } },
  { id: "evt_19bc94e3b001HgJCMkFPpr2XZS", created: 1793615023675, type: "session.step.ended", durable: { aggregateID: sessionID, seq: 13, version: 1 }, location: { directory: "/proj" }, data: { sessionID, assistantMessageID: "msg_19bc92e77001uUp1aq3bXthA7z", finish: "stop", rawFinish: "stop", cost: 0, tokens, snapshot: "aa1731625c66d20a520dc7c83bd8899a0a8e4ccc", files: [] } },
  { id: "evt_19bc92e81001n3joIW3FEmto7r", created: 1793615023676, type: "session.usage.updated", data: { sessionID, cost: 0, tokens } },
  { id: "evt_19bc94e7c001k1h9UsAJOxLN8H", created: 1793615023740, type: end, durable: { aggregateID: sessionID, seq: 26, version: 1 }, data: { sessionID } }
];

test("real host: a turn that crossed the handoff percent asks for a handoff when the execution succeeds", async () => {
  await withEvents({ autoHandoff: { enabled: true, percent: 50 } }, async (_dir, fake) => {
    for (const e of realTurn("ses_root", { input: 500, output: 100, reasoning: 0, cache: { read: 0, write: 0 } })) fake.emit(e);
    await until(() => fake.prompts.length > 0).catch(() => undefined);
    const sent = fake.prompts.at(-1);
    assert.ok(sent, "a handoff request was sent");
    assert.equal(sent.sessionID, "ses_root");
    assert.match(sent.text, /Auto-handoff marker: ses_root/u);
  });
});

test("the handoff request OpenCode 2 receives is marked as LitOpenCode's own text", async () => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-v2-own-text-")));
  try {
    const prompts = [];
    const own = [];
    const events = createV2Events({
      projectRoot: dir,
      paths: { autoHandoffFile: path.join(dir, "auto-handoff.json") },
      autoHandoffConfig: { enabled: true, percent: 50 },
      boundedAuthority: {},
      getSession: async (id) => ({ id, agent: "lit-loop" }),
      session: { prompt: async (input) => { prompts.push(input); }, compact: async () => undefined },
      model: { list: async () => [{ id: "openai/gpt-test", modelID: "gpt-test", providerID: "openai", name: "test", limit: { context: 1000 } }] },
      onSessionDeleted: () => undefined,
      onOwnText: (text) => own.push(text)
    });
    for (const e of realTurn("ses_root", { input: 500, output: 100, reasoning: 0, cache: { read: 0, write: 0 } })) await events.handle(e);
    await until(() => prompts.length > 0).catch(() => undefined);
    assert.equal(prompts.length, 1);
    assert.ok(own.includes(prompts[0].text), "the whole sent prompt is marked");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("real host: a turn below the handoff percent sends nothing", async () => {
  await withEvents({ autoHandoff: { enabled: true, percent: 50 } }, async (_dir, fake) => {
    for (const e of realTurn("ses_root", { input: 100, output: 50, reasoning: 0, cache: { read: 0, write: 0 } })) fake.emit(e);
    await settle();
    assert.equal(fake.prompts.length, 0);
  });
});

test("real host: session.execution.failed also ends the turn that crossed the percent", async () => {
  await withEvents({ autoHandoff: { enabled: true, percent: 50 } }, async (_dir, fake) => {
    for (const e of realTurn("ses_root", { input: 500, output: 100, reasoning: 0, cache: { read: 0, write: 0 } }, "session.execution.failed")) fake.emit(e);
    await until(() => fake.prompts.length > 0).catch(() => undefined);
    assert.ok(fake.prompts.at(-1), "a handoff request was sent");
  });
});

test("real host: a turn the user stopped above the percent asks for no handoff until the next turn ends", async () => {
  await withEvents({ autoHandoff: { enabled: true, percent: 50 } }, async (_dir, fake) => {
    const tokens = { input: 500, output: 100, reasoning: 0, cache: { read: 0, write: 0 } };
    for (const e of realTurn("ses_root", tokens, "session.execution.interrupted")) fake.emit(e);
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(fake.prompts.length, 0, "the stop is not answered with a handoff turn");
    for (const e of realTurn("ses_root", tokens)) fake.emit(e);
    await until(() => fake.prompts.length > 0).catch(() => undefined);
    assert.match(fake.prompts.at(-1)?.text ?? "", /Auto-handoff marker: ses_root/u);
  });
});

test("real host: the end of an execution records idle liveness for the session", async () => {
  await withLifecycle(async (events, _state, _prompts, dir) => {
    for (const e of realTurn("ses_root", { input: 10, output: 1, reasoning: 0, cache: { read: 0, write: 0 } })) await events.handle(e);
    assert.equal(readLivenessSync(dir, "ses_root")?.state, "idle");
  });
});
