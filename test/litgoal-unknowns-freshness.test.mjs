import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runCli } from "../src/cli.ts";
import { addUnknown, completeGoals, createGoals, readEvidenceLedgerStatus, recordEvidence, resolveUnknown } from "../src/ledger.ts";

async function withProject(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-unknowns-"));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 10 });
  }
}

async function passBoth(dir, inputs) {
  for (const criterionId of ["C1", "C2"]) {
    await recordEvidence(dir, { criterionId, kind: "green", ref: "npm test" });
    await recordEvidence(dir, { criterionId, kind: "scenario", ref: "real surface", status: "pass", ...(inputs === undefined ? {} : { inputs }) });
  }
}

test("X09: a KU/UK/UU unknown needs a probe, a critical open one blocks completion, and closing needs evidence", async () => {
  await withProject(async (dir) => {
    await createGoals(dir, { sessionId: "s1", objective: "o", criteria: ["a", "b"] });
    await passBoth(dir);
    await assert.rejects(addUnknown(dir, { kind: "KU", question: "does the host render it?", critical: true }), /probe/);
    await assert.rejects(addUnknown(dir, { kind: "XX", question: "q" }), /unknown kind/);
    const unknown = await addUnknown(dir, { kind: "KU", question: "does the host render it?", critical: true, probe: "npm run qa:tmux" });
    assert.equal(unknown.id, "U1");

    const refused = await completeGoals(dir);
    assert.equal(refused.completed, false);
    assert.ok(refused.reasons.some((reason) => reason.includes("U1") && reason.includes("does the host render it?")), refused.reasons.join("\n"));

    await assert.rejects(resolveUnknown(dir, { unknownId: "U1", evidence: " " }), /evidence/);
    await resolveUnknown(dir, { unknownId: "U1", evidence: "qa:tmux showed the row" });
    assert.equal((await completeGoals(dir)).completed, true);
  });
});

test("X09: when only user-answerable critical unknowns remain the goal moves to needs_user_decision", async () => {
  await withProject(async (dir) => {
    await createGoals(dir, { sessionId: "s1", objective: "o", criteria: ["a", "b"] });
    await passBoth(dir);
    await addUnknown(dir, { kind: "UU", question: "which licence do you want?", critical: true, askUser: true });
    const refused = await completeGoals(dir);
    assert.equal(refused.completed, false);
    const status = await readEvidenceLedgerStatus(dir);
    assert.equal(status.goals[0].status, "needs_user_decision");
  });
});

test("X10: --inputs binds SHA-256; an edited or missing input reopens the criterion as stale and refuses completion", async () => {
  await withProject(async (dir) => {
    await fs.writeFile(path.join(dir, "report.md"), "first\n");
    await fs.writeFile(path.join(dir, "other.md"), "keep\n");
    await createGoals(dir, { sessionId: "s1", objective: "o", criteria: ["a", "b"] });
    await recordEvidence(dir, { criterionId: "C1", kind: "green", ref: "npm test" });
    await recordEvidence(dir, { criterionId: "C1", kind: "scenario", ref: "r", status: "pass", inputs: ["report.md"] });
    await recordEvidence(dir, { criterionId: "C2", kind: "green", ref: "npm test" });
    await recordEvidence(dir, { criterionId: "C2", kind: "scenario", ref: "r", status: "pass", inputs: ["other.md"] });
    await assert.rejects(recordEvidence(dir, { criterionId: "C1", kind: "note", ref: "r", inputs: ["nope.md"] }), /nope\.md/);

    await fs.writeFile(path.join(dir, "report.md"), "edited\n");
    const refused = await completeGoals(dir);
    assert.equal(refused.completed, false);
    assert.ok(refused.reasons.some((reason) => reason.includes("C1") && reason.includes("report.md")), refused.reasons.join("\n"));
    const goal = (await readEvidenceLedgerStatus(dir)).goals[0];
    assert.equal(goal.criteria[0].status, "stale");
    assert.equal(goal.criteria[1].status, "pass");

    await fs.rm(path.join(dir, "other.md"));
    await completeGoals(dir);
    assert.equal((await readEvidenceLedgerStatus(dir)).goals[0].criteria[1].status, "stale");
  });
});

test("X09/X10: the CLI carries unknown add|resolve|list and record-evidence --inputs", async () => {
  await withProject(async (dir) => {
    const cli = (...argv) => runCli([...argv, "--project", dir]);
    await fs.writeFile(path.join(dir, "report.md"), "first\n");
    assert.equal((await cli("create-goals", "--session-id", "s1", "--objective", "o", "--criterion", "a")).exitCode, 0);
    assert.equal((await cli("record-evidence", "--criterion-id", "C1", "--kind", "green", "--ref", "r")).exitCode, 0);
    assert.equal((await cli("record-evidence", "--criterion-id", "C1", "--kind", "scenario", "--ref", "r", "--status", "pass", "--inputs", "report.md")).exitCode, 0);

    const noProbe = await cli("unknown", "add", "--kind", "KU", "--question", "q?", "--critical");
    assert.equal(noProbe.exitCode, 3);
    assert.match(noProbe.stderr, /probe/);
    assert.equal((await cli("unknown", "add", "--kind", "KU", "--question", "q?", "--critical", "--probe", "npm test")).exitCode, 0);
    const listed = await cli("unknown", "list");
    assert.equal(listed.exitCode, 0);
    assert.match(listed.stdout, /U1 \[open\] KU critical q\?/);
    assert.equal((await cli("complete-goals")).exitCode, 1);
    assert.equal((await cli("unknown", "resolve", "--unknown-id", "U1", "--ref", "npm test exit 0")).exitCode, 0);

    await fs.writeFile(path.join(dir, "report.md"), "edited\n");
    const stale = await cli("complete-goals");
    assert.equal(stale.exitCode, 1);
    assert.match(stale.stderr, /C1 .*stale.*report\.md/);
    const status = await cli("status");
    assert.match(status.stdout, /C1 \[stale\]/);
  });
});
