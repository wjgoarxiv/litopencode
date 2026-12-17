// Q01 receipt gate (off, shadow, enforce) and Q02 verifyNudge.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createReceiptGate } from "../src/receipt-gate.ts";
import { runCli } from "../src/cli.ts";

function project(scripts = { test: "node --test" }) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-receipt-")));
  if (scripts !== null) fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ scripts }));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

const edit = (gate, dir, file = "src/a.ts") => gate.afterTool("ses", "edit", { filePath: path.join(dir, file) }, {});
const check = (gate, exit, command = "npm test") => gate.afterTool("ses", "bash", { command }, { exit });

test("Q01 shadow: a disciplined session that edits code without a passing check gets one warning naming the check", async () => {
  const p = project();
  try {
    const gate = createReceiptGate({ projectRoot: p.dir, settings: async () => ({ receiptGate: "shadow", verifyNudge: "off" }), disciplined: () => true });
    edit(gate, p.dir);
    const end = await gate.turnEnd("ses");
    assert.equal(end.kind, "warn");
    assert.match(end.text, /code changed after the last passing check/u);
    assert.match(end.text, /`npm test`/u);
    const log = fs.readFileSync(path.join(p.dir, ".litopencode", "receipt-gate", "ses.jsonl"), "utf8");
    assert.match(log, /"mode":"shadow"/u);
    check(gate, 0);
    assert.equal((await gate.turnEnd("ses")).kind, "none", "a passing check after the edit is a receipt");
  } finally {
    p.cleanup();
  }
});

test("Q01 enforce: the turn is held until the check passes", async () => {
  const p = project();
  try {
    const gate = createReceiptGate({ projectRoot: p.dir, settings: async () => ({ receiptGate: "enforce", verifyNudge: "off" }), disciplined: () => true });
    gate.userPrompt("ses");
    edit(gate, p.dir);
    const held = await gate.turnEnd("ses");
    assert.equal(held.kind, "hold");
    assert.match(held.text, /Run `npm test`/u);
    check(gate, 0);
    assert.equal((await gate.turnEnd("ses")).kind, "none");
  } finally {
    p.cleanup();
  }
});

test("Q01 must never: enforce holds at most twice for one prompt, then stops with a reason; never a third hold", async () => {
  const p = project();
  try {
    const gate = createReceiptGate({ projectRoot: p.dir, settings: async () => ({ receiptGate: "enforce", verifyNudge: "off" }), disciplined: () => true });
    gate.userPrompt("ses");
    edit(gate, p.dir);
    assert.equal((await gate.turnEnd("ses")).kind, "hold");
    check(gate, 1);
    assert.equal((await gate.turnEnd("ses")).kind, "hold");
    check(gate, 1);
    const stop = await gate.turnEnd("ses");
    assert.equal(stop.kind, "stop");
    assert.match(stop.text, /held twice/u);
    assert.equal((await gate.turnEnd("ses")).kind, "none", "said once, then quiet until the next prompt");
    gate.userPrompt("ses");
    assert.equal((await gate.turnEnd("ses")).kind, "hold", "a new prompt earns new holds");
  } finally {
    p.cleanup();
  }
});

test("Q01 must never: unreadable settings let the turn end", async () => {
  const p = project();
  try {
    const gate = createReceiptGate({ projectRoot: p.dir, settings: async () => { throw new Error("bad config"); }, disciplined: () => true });
    edit(gate, p.dir);
    assert.equal((await gate.turnEnd("ses")).kind, "none");
  } finally {
    p.cleanup();
  }
});

test("Q01: a README-only change, a project with no check, an undisciplined session and off are all silent", async () => {
  const p = project();
  const bare = project(null);
  try {
    const enforce = async () => ({ receiptGate: "enforce", verifyNudge: "off" });
    const docs = createReceiptGate({ projectRoot: p.dir, settings: enforce, disciplined: () => true });
    edit(docs, p.dir, "README.md");
    assert.equal((await docs.turnEnd("ses")).kind, "none");
    const noCheck = createReceiptGate({ projectRoot: bare.dir, settings: enforce, disciplined: () => true });
    edit(noCheck, bare.dir);
    assert.equal((await noCheck.turnEnd("ses")).kind, "none");
    const plain = createReceiptGate({ projectRoot: p.dir, settings: enforce, disciplined: () => false });
    edit(plain, p.dir);
    assert.equal((await plain.turnEnd("ses")).kind, "none");
    const off = createReceiptGate({ projectRoot: p.dir, settings: async () => ({ receiptGate: "off", verifyNudge: "off" }), disciplined: () => true });
    edit(off, p.dir);
    assert.equal((await off.turnEnd("ses")).kind, "none");
  } finally {
    p.cleanup();
    bare.cleanup();
  }
});

test("Q02 verifyNudge on: any session, held once per edit; a failing check counts; a later edit earns one more", async () => {
  const p = project();
  try {
    const gate = createReceiptGate({ projectRoot: p.dir, settings: async () => ({ receiptGate: "off", verifyNudge: "on" }), disciplined: () => false });
    edit(gate, p.dir);
    const nudge = await gate.turnEnd("ses");
    assert.equal(nudge.kind, "hold");
    assert.match(nudge.text, /no check has run since/u);
    assert.equal((await gate.turnEnd("ses")).kind, "none", "the same edit is never nudged twice");
    edit(gate, p.dir, "src/b.ts");
    assert.equal((await gate.turnEnd("ses")).kind, "hold");
    edit(gate, p.dir, "src/c.ts");
    check(gate, 1);
    assert.equal((await gate.turnEnd("ses")).kind, "none", "a failing check is still a check that ran");
  } finally {
    p.cleanup();
  }
});

test("Q01/Q02: litopencode config lists and sets receiptGate and verifyNudge; a wrong value exits 64 and writes nothing", async () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-config-")));
  try {
    const list = await runCli(["config", "--root", root]);
    assert.equal(list.exitCode, 0, list.stderr);
    assert.match(list.stdout, /^receiptGate\s+shadow\s+\(off, shadow, enforce\)$/mu);
    assert.match(list.stdout, /^verifyNudge\s+off\s+\(on, off\)$/mu);
    assert.match(list.stdout, /^autonomy\s/mu);
    assert.deepEqual(fs.readdirSync(root), [], "a bare config writes nothing");
    const set = await runCli(["config", "receiptGate", "enforce", "--root", root]);
    assert.equal(set.stdout, "RECEIPTGATE: enforce");
    const nudge = await runCli(["config", "verifyNudge", "on", "--root", root]);
    assert.equal(nudge.stdout, "VERIFYNUDGE: on");
    const file = path.join(root, "litopencode.json");
    const before = fs.readFileSync(file, "utf8");
    const bad = await runCli(["config", "receiptGate", "maybe", "--root", root]);
    assert.equal(bad.exitCode, 64);
    assert.match(bad.stderr, /off, shadow, enforce/u);
    const unknown = await runCli(["config", "frobnicate", "on", "--root", root]);
    assert.equal(unknown.exitCode, 64);
    assert.match(unknown.stderr, /autonomy, receiptGate, verifyNudge/u);
    assert.equal(fs.readFileSync(file, "utf8"), before);
    assert.match((await runCli(["config", "--root", root])).stdout, /^receiptGate\s+enforce/mu);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
