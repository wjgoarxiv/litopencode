import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { adhdNextTtlMs, consumeNext, nextFile, writeNext } from "../src/adhd-next.ts";

// The lit-adhd next-step record is a one-shot: the `go` that finds it takes it, and no second `go` may. On macOS a
// claim decided by deleting a file is not exclusive (two callers can both succeed), and a claim decided by reading
// before deleting is not either, so the record is taken by renaming it to a name only the taker has.
const child = fileURLToPath(new URL("../test-support/adhd-claim-child.mjs", import.meta.url));
const contenders = 3;
const rounds = 60;
const spacingMs = 25;

function contender(root, start) {
  return new Promise((resolve, reject) => {
    const run = spawn(process.execPath, [child, root, String(rounds), String(start), String(spacingMs)], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    run.stdout.on("data", (chunk) => { out += chunk; });
    run.stderr.on("data", (chunk) => { err += chunk; });
    run.on("error", reject);
    run.on("close", (code) => (code === 0 ? resolve(JSON.parse(out)) : reject(new Error(`contender exited ${code}: ${err}`))));
  });
}

test("several processes taking the same next-step record at once: exactly one gets it, every round", async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-claim-race-")));
  try {
    for (let round = 0; round < rounds; round += 1) await writeNext(root, { kind: "continue", target: "lit-loop", at: Date.now(), sessionID: `ses_${round}` });
    const start = Date.now() + 3000;
    const results = await Promise.all(Array.from({ length: contenders }, () => contender(root, start)));
    const winners = Array.from({ length: rounds }, (_, round) => results.filter((wins) => wins.includes(round)).length);
    const bad = winners.map((count, round) => [round, count]).filter(([, count]) => count !== 1);
    assert.deepEqual(bad, [], "each round has exactly one winner (round, winners)");
    for (let round = 0; round < rounds; round += 1) await assert.rejects(fs.lstat(nextFile(root, `ses_${round}`)), "the record is gone once taken");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("a taken record leaves nothing behind, and an unreadable one is still removed and ignored", async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-claim-leftovers-")));
  try {
    const now = Date.now();
    await writeNext(root, { kind: "continue", target: "lit-loop", at: now, sessionID: "ses_a" });
    assert.equal((await consumeNext(root, "ses_a", now))?.kind, "continue");
    assert.equal(await consumeNext(root, "ses_a", now), undefined);
    await writeNext(root, { kind: "continue", target: "lit-loop", at: now - adhdNextTtlMs - 1000, sessionID: "ses_b" });
    assert.equal(await consumeNext(root, "ses_b", now), undefined, "an expired record is not returned");
    await fs.writeFile(nextFile(root, "ses_c"), "{not json");
    assert.equal(await consumeNext(root, "ses_c", now), undefined, "a malformed record is not returned");
    await fs.writeFile(nextFile(root, "ses_d"), "x".repeat(8192));
    assert.equal(await consumeNext(root, "ses_d", now), undefined, "an oversized record is not returned");
    assert.deepEqual((await fs.readdir(path.dirname(nextFile(root, "ses_a")))).sort(), [], "no record and no claim file is left");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
