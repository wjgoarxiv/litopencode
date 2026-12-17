import assert from "node:assert/strict";
import { test } from "node:test";
import { runCli } from "../src/cli.ts";
import { nativeWorker } from "../src/cli/native-worker.ts";

function loopArgs(extra) {
  return { projectRoot: "/tmp/project", json: false, force: false, needsUserDecision: false, criteria: [], inputs: [], critical: false, askUser: false, execute: false, ...extra };
}

function recordingSpawn(exitCode = 0) {
  const calls = [];
  return {
    calls,
    spawn: async (command, args, options) => {
      calls.push({ command, args, options });
      return { exitCode };
    }
  };
}

test("X11: without --execute native-worker prints the exact host command and starts nothing", async () => {
  const fake = recordingSpawn();
  const result = await nativeWorker(loopArgs({ condition: "tests pass" }), fake.spawn);
  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /^DRY_RUN: would launch native goal worker \(print\)\./);
  assert.match(result.stdout, /opencode run --dir \/tmp\/project "lit loop tests pass"/);
  assert.equal(fake.calls.length, 0);

  const viaCli = await runCli(["native-worker", "--condition", "tests pass", "--project", "/tmp/project"]);
  assert.equal(viaCli.exitCode, 0);
  assert.match(viaCli.stdout, /DRY_RUN/);
});

test("X11: --execute launches the worker with stdin closed and reports the exit code", async () => {
  const fake = recordingSpawn();
  const result = await nativeWorker(loopArgs({ condition: "tests pass", execute: true }), fake.spawn);
  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /^Native goal worker launched \(print\)\./);
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0].command, "opencode");
  assert.deepEqual(fake.calls[0].args, ["run", "--dir", "/tmp/project", "lit loop tests pass"]);
  assert.equal(fake.calls[0].options.detached, false);

  const failed = await nativeWorker(loopArgs({ condition: "tests pass", execute: true }), recordingSpawn(7).spawn);
  assert.equal(failed.exitCode, 7);
  assert.match(failed.stderr, /Native goal worker failed \(print\)\. exit 7/);

  const bg = recordingSpawn();
  const started = await nativeWorker(loopArgs({ condition: "tests pass", execute: true, workerMode: "bg", workerName: "w1" }), bg.spawn);
  assert.equal(started.exitCode, 0);
  assert.deepEqual(bg.calls[0].args, ["run", "--dir", "/tmp/project", "--title", "w1", "lit loop tests pass"]);
  assert.equal(bg.calls[0].options.detached, true);
});

test("X11: secret-like text, a slash command, several lines, or bg without --name are refused with exit 64", async () => {
  const fake = recordingSpawn();
  for (const extra of [
    { condition: "api_key=abc123def456ghi789 do x", execute: true },
    { condition: "/clear then go", execute: true },
    { condition: "one\ntwo", execute: true },
    { condition: "   ", execute: true },
    { condition: "tests pass", workerMode: "bg", execute: true },
    { condition: "tests pass", workerMode: "later", execute: true }
  ]) {
    const result = await nativeWorker(loopArgs(extra), fake.spawn);
    assert.equal(result.exitCode, 64, JSON.stringify(extra));
  }
  const noName = await nativeWorker(loopArgs({ condition: "tests pass", workerMode: "bg" }), fake.spawn);
  assert.match(noName.stderr, /--name is required/);
  assert.equal(fake.calls.length, 0);
});
