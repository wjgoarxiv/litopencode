// R12: `litopencode why "<prompt>"` over the same router the chat.message hook calls.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runCli } from "../src/cli.ts";

test("R12: why names the route, the rule and a runner-up for a lit prompt", async () => {
  const result = await runCli(["why", "lit fix the flaky test and plot the results csv"]);
  assert.equal(result.exitCode, 0, result.stderr);
  assert.match(result.stdout, /^prompt: lit fix the flaky test/mu);
  assert.match(result.stdout, /^route: lit-loop$/mu);
  assert.match(result.stdout, /^rule: bare `lit <task>`/mu);
  assert.match(result.stdout, /^runner-up: \S+/mu);
  assert.match(result.stdout, /^plan: /mu);
});

test("R12: a Korean 'not slides, a report' prompt does not route to the slides skill", async () => {
  const result = await runCli(["why", "PPT 말고 보고서로 정리해줘"]);
  assert.equal(result.exitCode, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /pptx|slides/u);
  assert.match(result.stdout, /^route: none$/mu);
  assert.match(result.stdout, /^rule: no `lit` word/mu);
});

test("R12: only 80 characters of a long prompt are shown, control characters blanked", async () => {
  const result = await runCli(["why", `lit ${"a".repeat(296)}`]);
  const line = result.stdout.split("\n")[0];
  assert.equal([...line.slice("prompt: ".length)].length, 81, "80 characters and one ellipsis");
  const control = await runCli(["why", "lit a\u001b[31mred"]);
  assert.doesNotMatch(control.stdout, /\u001b/u);
});

test("R12 must never: why writes no state (the folder is unchanged)", async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-why-")));
  const before = process.cwd();
  try {
    fs.mkdirSync(path.join(dir, ".litopencode"));
    fs.writeFileSync(path.join(dir, ".litopencode", "marker"), "x");
    const stamp = fs.statSync(path.join(dir, ".litopencode")).mtimeMs;
    process.chdir(dir);
    await runCli(["why", "lit plan the release"]);
    assert.deepEqual(fs.readdirSync(dir), [".litopencode"]);
    assert.deepEqual(fs.readdirSync(path.join(dir, ".litopencode")), ["marker"]);
    assert.equal(fs.statSync(path.join(dir, ".litopencode")).mtimeMs, stamp);
  } finally {
    process.chdir(before);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("R12: why with an empty prompt is a usage error", async () => {
  const empty = await runCli(["why", ""]);
  assert.equal(empty.exitCode, 2);
  assert.match(empty.stderr, /usage: litopencode why "<prompt>"/u);
  assert.equal((await runCli(["why"])).exitCode, 2);
});

test("R12: help lists the why verb", async () => {
  assert.match((await runCli(["help"])).stdout, /litopencode why "<prompt>"/u);
});

test("X12: lit, lit-loop, litwork and lit-hijack at the end of a prompt route like at the start", async () => {
  const { detectChatActivationMode } = await import("../src/activation-routing.ts");
  for (const word of ["lit", "lit-loop", "litwork"]) {
    assert.equal(detectChatActivationMode(`fix the flaky parser test ${word}`), detectChatActivationMode(`${word} fix the flaky parser test`), word);
  }
  assert.equal(detectChatActivationMode("port this thread into my skill lit-hijack"), "lit-hijack");
  assert.equal(detectChatActivationMode("lit hijack port this thread into my skill"), "lit-hijack");
});

test("X18: lit workflow / lit ultracode propose lit-team's subagent workflow and start nothing before a yes", async () => {
  const { detectChatActivationMode, promptForChatActivationMode } = await import("../src/activation-routing.ts");
  for (const prompt of ["lit workflow refactor the parser", "lit ultracode refactor the parser"]) {
    assert.equal(detectChatActivationMode(prompt), "lit-team", prompt);
    const text = promptForChatActivationMode("lit-team", prompt);
    assert.match(text, /Workflow opt-in: propose the split/u);
    assert.match(text, /start no subagent until the user says yes/u);
  }
  assert.notEqual(detectChatActivationMode("the CI workflow is broken, lit fix it"), "lit-team", "must never: a workflow noun is not a workflow request");
  assert.doesNotMatch(promptForChatActivationMode("lit-team", "lit team refactor the parser"), /Workflow opt-in/u);
});
