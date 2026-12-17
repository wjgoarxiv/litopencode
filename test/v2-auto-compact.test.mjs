import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { applyTrustedStartWorkDirective } from "../src/bounded-authority-hooks.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { createFakeV2Context, settle, until } from "../test-support/opencode-v2-fake.mjs";

// OpenCode 2 starts the compaction itself after a verified handoff: the same state machine as OpenCode 1, with
// `session.compact` standing in for `session.summarize`. These tests drive it through the server plugin with the
// fake host's recorded calls, the way a real turn's events arrive (no `session.idle`, `session.execution.*` instead).
const reminder = "Handoff saved. Run /compact now.";
const compacting = "Handoff saved. Compacting the conversation now.";

async function withHost(fakeOptions, fn) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-v2-compact-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
  await fs.mkdir(path.join(dir, ".litopencode"), { recursive: true });
  await fs.writeFile(path.join(dir, ".litopencode", "config.json"), JSON.stringify({ autoHandoff: { enabled: true, percent: 50 } }));
  const fake = createFakeV2Context({
    directory: dir,
    sessions: { ses_root: { id: "ses_root", agent: "lit-loop" } },
    models: [{ id: "openai/gpt-test", modelID: "gpt-test", providerID: "openai", name: "test", limit: { context: 1000 } }],
    ...fakeOptions
  });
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

const tokens = (input) => ({ input, output: 100, reasoning: 0, cache: { read: 0, write: 0 } });
const event = (type, data) => ({ id: `evt_${type}`, created: Date.now(), type, data });
const context = () => ({ sessionID: "ses_root", agent: "lit-loop", system: [], messages: [], options: {}, tools: {} });

// One turn as OpenCode 2.2.5 publishes it: execution started, a step with its usage, execution succeeded.
function emitTurn(fake, input, messageID) {
  fake.emit(event("session.execution.started", { sessionID: "ses_root" }));
  fake.emit(event("session.step.started", { sessionID: "ses_root", assistantMessageID: messageID, agent: "lit-loop", model: { providerID: "openai", id: "gpt-test" }, started: Date.now() }));
  fake.emit(event("session.step.ended", { sessionID: "ses_root", assistantMessageID: messageID, finish: "stop", cost: 0, tokens: tokens(input) }));
  fake.emit(event("session.execution.succeeded", { sessionID: "ses_root" }));
}

async function noticeMessages(dir) {
  const text = await fs.readFile(path.join(dir, ".litopencode", "notices.jsonl"), "utf8").catch(() => "");
  return text.split("\n").filter(Boolean).map((line) => JSON.parse(line).message);
}

// Notices are appended to a file as the handoff proceeds, so a test waits for the one it expects.
async function untilNotice(dir, expected) {
  const deadline = Date.now() + 5000;
  for (;;) {
    const messages = await noticeMessages(dir);
    if (messages.some(expected)) return messages;
    if (Date.now() >= deadline) throw new Error(`timed out waiting for a notice; saw ${JSON.stringify(messages)}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

// The crossing turn, the plugin's handoff request, and the model's reply that writes the handoff with its marker.
async function crossAndSaveHandoff(dir, fake, body = "Next step: row 3.") {
  emitTurn(fake, 500, "msg_a1");
  await until(() => fake.prompts.length > 0);
  const marker = /Auto-handoff marker: (\S+ \S+)/u.exec(fake.prompts.at(-1).text)?.[1];
  assert.ok(marker, "the handoff request carries a marker");
  await fs.writeFile(path.join(dir, "HANDOFF.md"), `# Handoff\nAuto-handoff marker: ${marker}\n${body}\n`);
  return marker;
}

const digestIn = async (fake) => (await fake.run("session", "context", context())).system.map((part) => part.text).filter((text) => text.includes("<auto-handoff-digest"));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The digest is armed by an event the plugin handles asynchronously, so a test polls for it (bounded) and, to claim
// there is none, keeps looking for a while instead of a few ticks.
async function untilDigest(fake) {
  const deadline = Date.now() + 5000;
  for (;;) {
    const found = await digestIn(fake);
    if (found.length > 0) return found;
    if (Date.now() >= deadline) throw new Error("timed out waiting for the handoff digest");
    await sleep(5);
  }
}

async function noDigestFor(fake, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(10)) assert.deepEqual(await digestIn(fake), []);
}

test("a marked handoff at the next idle makes the plugin call session.compact once, then the saved handoff reloads once", async () => {
  await withHost({}, async (dir, fake) => {
    await crossAndSaveHandoff(dir, fake);
    assert.equal(fake.compactions.length, 0, "nothing is compacted before the handoff reply");
    emitTurn(fake, 500, "msg_a2");
    await until(() => fake.compactions.length > 0);
    assert.deepEqual(fake.compactions, [{ sessionID: "ses_root" }], "one compact call, for the session that crossed the percent");
    await untilNotice(dir, (message) => message === compacting);
    await settle();
    assert.equal(fake.prompts.length, 1, "one handoff request and no loop");
    assert.deepEqual((await noticeMessages(dir)).filter((message) => message.startsWith("Handoff saved")), [compacting], "the toast says it is compacting and does not ask for /compact");
    const digests = await untilDigest(fake);
    assert.equal(digests.length, 1);
    assert.match(digests[0], /Next step: row 3\./u);
    fake.emit(event("session.compaction.ended", { sessionID: "ses_root" }));
    await noDigestFor(fake, 300);
  });
});

test("a refused session.compact shows the /compact reminder once, and the handoff reloads after the user's own compaction ends", async () => {
  await withHost({ failCompact: true }, async (dir, fake) => {
    await crossAndSaveHandoff(dir, fake);
    emitTurn(fake, 500, "msg_a2");
    await until(() => fake.compactions.length > 0);
    await untilNotice(dir, (message) => message === reminder);
    assert.equal(fake.compactions.length, 1, "the call was made once and not retried");
    const handoffNotices = (await noticeMessages(dir)).filter((message) => message.startsWith("Handoff saved"));
    assert.deepEqual(handoffNotices, [compacting, reminder], "the reminder appears once, after the failed call");
    await noDigestFor(fake, 200);
    emitTurn(fake, 500, "msg_a3");
    await sleep(300);
    assert.equal(fake.compactions.length, 1, "later idles do not call it again");
    assert.equal((await noticeMessages(dir)).filter((message) => message === reminder).length, 1, "the reminder is not repeated");
    fake.emit(event("session.compaction.ended", { sessionID: "ses_root" }));
    const digests = await untilDigest(fake);
    assert.equal(digests.length, 1, "the host's own compaction brings the handoff back");
    assert.match(digests[0], /Next step: row 3\./u);
  });
});

test("without a handoff that carries this session's marker nothing is compacted and the user is told", async () => {
  await withHost({}, async (dir, fake) => {
    emitTurn(fake, 500, "msg_a1");
    await until(() => fake.prompts.length > 0);
    await fs.writeFile(path.join(dir, "HANDOFF.md"), "# Handoff\nAuto-handoff marker: ses_other 2026-01-01T00:00:00.000Z\nnot this session\n");
    emitTurn(fake, 500, "msg_a2");
    const messages = await untilNotice(dir, (message) => message.startsWith("No handoff carrying this session's marker"));
    assert.equal(fake.compactions.length, 0);
    assert.ok(!messages.includes(compacting) && !messages.includes(reminder));
  });
});

test("a compaction that ends before the request cancels the pending crossing: no handoff request, no compact call", async () => {
  await withHost({}, async (_dir, fake) => {
    fake.emit(event("session.execution.started", { sessionID: "ses_root" }));
    fake.emit(event("session.step.started", { sessionID: "ses_root", assistantMessageID: "msg_a1", agent: "lit-loop", model: { providerID: "openai", id: "gpt-test" }, started: Date.now() }));
    fake.emit(event("session.step.ended", { sessionID: "ses_root", assistantMessageID: "msg_a1", finish: "stop", cost: 0, tokens: tokens(500) }));
    fake.emit(event("session.compaction.ended", { sessionID: "ses_root" }));
    fake.emit(event("session.execution.succeeded", { sessionID: "ses_root" }));
    // The request this guards against takes a polled wait to show up (the first test waits for it the same way), so
    // "no request" is claimed only after a bounded wait much longer than that: a request would end the wait early.
    await assert.rejects(until(() => fake.prompts.length > 0, 1500), /timed out/u, "no handoff request follows the compaction");
    assert.equal(fake.compactions.length, 0);
  });
});

// B-STALL on OpenCode 2: with a live start-work run the handoff owns the turn ends until its one resume prompt has
// started, and the start-work driver takes over again after that.
test("B-STALL: during a start-work run the handoff, the compaction and one resume run without a keystroke", async () => {
  await withHost({}, async (dir, fake) => {
    await fs.writeFile(path.join(dir, "PLAN.md"), "# Plan\n\n## Todos\n- [ ] 1. first row\n- [ ] 2. second row\n");
    await applyTrustedStartWorkDirective(dir, "ses_root", {
      action: "init",
      payload: { schemaVersion: 3, requestId: "init-1", expectedRevision: 0, planPath: "PLAN.md", worktree: null, authorized: true, authority: [{ action: "read", root: "." }] }
    });
    await crossAndSaveHandoff(dir, fake);
    await sleep(300);
    assert.equal(fake.prompts.length, 1, "the crossing turn end sends the handoff request and no driver continuation");
    assert.match(fake.prompts[0].text, /continues the start-work run from this handoff/u);
    emitTurn(fake, 500, "msg_a2");
    await until(() => fake.prompts.length >= 2);
    assert.deepEqual(fake.compactions, [{ sessionID: "ses_root" }]);
    assert.equal(fake.prompts[1].text, "Automatic handoff: the conversation was compacted. Read HANDOFF.md and continue the current row of the start-work run.");
    fake.emit(event("session.compaction.ended", { sessionID: "ses_root" }));
    await sleep(300);
    assert.equal(fake.prompts.length, 2, "the compaction's own end adds no second resume");
    emitTurn(fake, 100, "msg_a3");
    await until(() => fake.prompts.length >= 3);
    assert.match(fake.prompts[2].text, /^<litopencode-autopilot /u, "after the resume turn the start-work driver continues as before");
  });
});

test("B-STALL: without a run OpenCode 2 compacts and sends no resume prompt", async () => {
  await withHost({}, async (dir, fake) => {
    await crossAndSaveHandoff(dir, fake);
    emitTurn(fake, 500, "msg_a2");
    await until(() => fake.compactions.length > 0);
    fake.emit(event("session.compaction.ended", { sessionID: "ses_root" }));
    await sleep(300);
    assert.equal(fake.prompts.length, 1, "only the handoff request");
  });
});
