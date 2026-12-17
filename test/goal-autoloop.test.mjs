import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { autoloopFile, autoloopMaxBlocks, createGoalAutoloop, readAutoloopFigure } from "../src/goal-autoloop.ts";
import { addUnknown, completeGoals, createGoals, recordEvidence } from "../src/ledger.ts";

async function withProject(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-autoloop-"));
  try {
    await fn(dir);
  } finally {
    await fs.chmod(path.join(dir, ".litopencode", "litgoal", "lit-loop", "autoloop"), 0o755).catch(() => undefined);
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 10 });
  }
}

function harness(dir, start = Date.parse("2026-12-16T10:00:00.000Z")) {
  const sent = [];
  const notes = [];
  let clock = start;
  const loop = createGoalAutoloop({
    projectRoot: dir,
    now: () => clock,
    send: async (sessionID, text) => {
      sent.push({ sessionID, text });
      return true;
    },
    notify: (sessionID, text) => notes.push({ sessionID, text })
  });
  return { loop, sent, notes, advance: (ms) => (clock += ms), at: () => clock };
}

test("X08: an open criterion blocks the stop and names the next criterion; the counter is written first", async () => {
  await withProject(async (dir) => {
    await createGoals(dir, { sessionId: "ses_a", objective: "o", criteria: ["first thing", "second thing"] });
    const { loop, sent } = harness(dir);
    assert.equal(await loop.turnEnd("ses_a"), "blocked");
    assert.equal(sent.length, 1);
    assert.match(sent[0].text, /1\/8/);
    assert.match(sent[0].text, /30 min left/);
    assert.match(sent[0].text, /C1 .*first thing/);
    const record = JSON.parse(await fs.readFile(autoloopFile(dir, "ses_a"), "utf8"));
    assert.equal(record.n, 1);

    assert.equal(await loop.turnEnd("ses_other"), "none");
    const figure = readAutoloopFigure(dir, "ses_a", Date.parse("2026-12-16T10:05:00.000Z"));
    assert.deepEqual(figure, { n: 1, max: 8, leftMs: 25 * 60_000 });
  });
});

test("X08: the ninth stop is allowed with a cap note, and 31 minutes after the first block the stop is allowed", async () => {
  await withProject(async (dir) => {
    await createGoals(dir, { sessionId: "ses_a", objective: "o", criteria: ["first thing"] });
    const { loop, sent, notes } = harness(dir);
    for (let index = 0; index < autoloopMaxBlocks; index += 1) assert.equal(await loop.turnEnd("ses_a"), "blocked");
    assert.equal(await loop.turnEnd("ses_a"), "cap");
    assert.equal(sent.length, 8);
    assert.match(notes.at(-1).text, /cap/i);
  });
  await withProject(async (dir) => {
    await createGoals(dir, { sessionId: "ses_a", objective: "o", criteria: ["first thing"] });
    const { loop, advance } = harness(dir);
    assert.equal(await loop.turnEnd("ses_a"), "blocked");
    advance(31 * 60_000);
    assert.equal(await loop.turnEnd("ses_a"), "cap");
  });
});

test("X08: a counter that cannot be written lets the stop through without a block", async () => {
  await withProject(async (dir) => {
    await createGoals(dir, { sessionId: "ses_a", objective: "o", criteria: ["first thing"] });
    const { loop, sent } = harness(dir);
    assert.equal(await loop.turnEnd("ses_a"), "blocked");
    const folder = path.dirname(autoloopFile(dir, "ses_a"));
    await fs.rm(autoloopFile(dir, "ses_a"));
    await fs.chmod(folder, 0o555);
    assert.equal(await loop.turnEnd("ses_a"), "write-failed");
    assert.equal(sent.length, 1);
  });
});

test("X08: a pause word ends that turn; the next stop blocks again; a new goal resets the count", async () => {
  await withProject(async (dir) => {
    await createGoals(dir, { sessionId: "ses_a", objective: "o", criteria: ["first thing"] });
    const { loop, sent } = harness(dir);
    assert.equal(await loop.turnEnd("ses_a"), "blocked");
    loop.userPrompt("ses_a", "멈춰");
    assert.equal(await loop.turnEnd("ses_a"), "paused");
    loop.userPrompt("ses_a", "ok carry on");
    assert.equal(await loop.turnEnd("ses_a"), "blocked");
    assert.match(sent.at(-1).text, /2\/8/);

    await createGoals(dir, { sessionId: "ses_a", objective: "o2", criteria: ["other"], force: true });
    const { loop: fresh, sent: freshSent } = harness(dir);
    assert.equal(await fresh.turnEnd("ses_a"), "blocked");
    assert.match(freshSent[0].text, /1\/8/);
  });
});

test("X08: a finished goal, a goal waiting on the user, and a stale input are handled before any block", async () => {
  await withProject(async (dir) => {
    await fs.writeFile(path.join(dir, "report.md"), "one\n");
    await createGoals(dir, { sessionId: "ses_a", objective: "o", criteria: ["only"] });
    await recordEvidence(dir, { criterionId: "C1", kind: "green", ref: "t" });
    await recordEvidence(dir, { criterionId: "C1", kind: "scenario", ref: "t", status: "pass", inputs: ["report.md"] });
    const { loop, sent } = harness(dir);
    assert.equal(await loop.turnEnd("ses_a"), "none");

    await fs.writeFile(path.join(dir, "report.md"), "two\n");
    assert.equal(await loop.turnEnd("ses_a"), "blocked");
    assert.match(sent.at(-1).text, /C1 .*stale.*report\.md/);

    await recordEvidence(dir, { criterionId: "C1", kind: "scenario", ref: "t", status: "pass", inputs: ["report.md"] });
    await addUnknown(dir, { kind: "UU", question: "which licence?", critical: true, askUser: true });
    await completeGoals(dir);
    assert.equal(await loop.turnEnd("ses_a"), "none");
  });
});
