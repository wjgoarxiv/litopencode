import { createAutopilot, endWindowsTree, replayShell } from "../src/autopilot.ts";
import { applyTrustedStartWorkDirective } from "../src/bounded-authority-hooks.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { commandPlan, execCommand, npmPlan, quoteForCmd } from "../src/cli/command-plan.ts";
import { findCommandOnPath } from "../src/cli/host-detect.ts";
import { readUpdateCache, writeUpdateCacheAtomically } from "../src/cli/update-notifier.ts";
import { sameDevice } from "../src/stable-identity.ts";

// Windows is simulated by injecting the platform, PATH and file checks into each helper. Real Windows
// behaviour (the CVE-2024-27980 refusal itself) is not exercised here.
const PATHEXT = ".COM;.EXE;.BAT;.CMD";
const tmp = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

test("a .cmd shim is started through a shell with every argument quoted, a .exe directly", () => {
  const cmd = commandPlan("opencode", ["plugin", "@litfamily/litopencode@1.1.28", "--global", "--force"], { platform: "win32", find: () => "C:\\Program Files\\nodejs\\opencode.cmd" });
  assert.equal(cmd.shell, true);
  assert.equal(cmd.command, '"C:\\Program Files\\nodejs\\opencode.cmd"');
  assert.deepEqual(cmd.args, ['"plugin"', '"@litfamily/litopencode@1.1.28"', '"--global"', '"--force"']);
  const exe = commandPlan("opencode", ["--version"], { platform: "win32", find: () => "C:\\bin\\opencode.exe" });
  assert.deepEqual(exe, { command: "C:\\bin\\opencode.exe", args: ["--version"], shell: false });
  assert.deepEqual(commandPlan("opencode", ["--version"], { platform: "win32", find: () => undefined }), { command: "opencode", args: ["--version"], shell: false });
  assert.deepEqual(commandPlan("npm", ["ci"], { platform: "linux" }), { command: "npm", args: ["ci"], shell: false });
});

test("a shell argument that quotes cannot protect is refused, and a trailing backslash cannot escape the closing quote", () => {
  assert.equal(quoteForCmd("C:\\Users\\me\\"), '"C:\\Users\\me\\\\"');
  for (const bad of ['a"b', "%PATH%", "a\nb"]) assert.throws(() => quoteForCmd(bad), /may not contain/u);
  assert.throws(() => commandPlan("npm", ["ci", "--prefix", "C:\\a%b"], { platform: "win32", find: () => "C:\\n\\npm.cmd" }), /may not contain/u);
});

test("npm on Windows runs through node and npm-cli.js, never through a bare .cmd spawn", () => {
  const exists = (known) => (file) => known.includes(file);
  const viaExecpath = npmPlan(["ci"], { platform: "win32", env: { npm_execpath: "C:\\n\\node_modules\\npm\\bin\\npm-cli.js" }, execPath: "C:\\n\\node.exe", versions: {} });
  assert.deepEqual(viaExecpath, { command: "C:\\n\\node.exe", args: ["C:\\n\\node_modules\\npm\\bin\\npm-cli.js", "ci"], shell: false });
  // The OpenCode plugin host is Bun: execPath is the host binary, so npm is found beside its shim instead.
  const inBun = npmPlan(["ci"], {
    platform: "win32", env: { npm_execpath: "C:\\n\\npm-cli.js" }, execPath: "C:\\opencode\\opencode.exe", versions: { bun: "1.2.0" },
    find: (name) => (name === "npm" ? "C:\\n\\npm.cmd" : undefined),
    exists: exists(["C:\\n\\node_modules\\npm\\bin\\npm-cli.js", "C:\\n\\node.exe"])
  });
  assert.deepEqual(inBun, { command: "C:\\n\\node.exe", args: ["C:\\n\\node_modules\\npm\\bin\\npm-cli.js", "ci"], shell: false });
  const shimOnly = npmPlan(["ci", "--prefix", "C:\\tmp\\x"], { platform: "win32", env: {}, execPath: "C:\\opencode\\opencode.exe", versions: { bun: "1" }, find: () => "C:\\n\\npm.cmd", exists: () => false });
  assert.equal(shimOnly.shell, true);
  assert.equal(shimOnly.command, '"C:\\n\\npm.cmd"');
  assert.deepEqual(shimOnly.args, ['"ci"', '"--prefix"', '"C:\\tmp\\x"']);
  assert.deepEqual(npmPlan(["ci"], { platform: "darwin" }), { command: "npm", args: ["ci"], shell: false });
});

test("a failed child keeps its stderr and exit code in the error", async () => {
  await assert.rejects(execCommand(process.execPath, ["-e", "process.stderr.write('boom from child'); process.exit(3)"]), (error) => {
    assert.equal(error.code, 3);
    assert.match(error.stderr, /boom from child/u);
    return true;
  });
});

test("PATHEXT finds a .cmd or .exe, and the extensionless sh shim npm leaves beside it never matches", () => {
  const dir = tmp("lit-win-path-");
  try {
    fs.writeFileSync(path.join(dir, "opencode"), "#!/bin/sh\n", { mode: 0o755 });
    assert.equal(findCommandOnPath("opencode", { PATH: dir, PATHEXT }, "win32"), undefined);
    fs.writeFileSync(path.join(dir, "opencode.cmd"), "@echo off\r\n");
    assert.equal(findCommandOnPath("opencode", { PATH: dir, PATHEXT }, "win32"), path.join(dir, "opencode.cmd"));
    assert.equal(findCommandOnPath("opencode.cmd", { PATH: dir, PATHEXT }, "win32"), path.join(dir, "opencode.cmd"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// Windows names the variable `Path`. `process.env` reads it case-insensitively, but a copy such as
// `{ ...process.env, X: "1" }` is a plain object holding only `Path`, so `env.PATH` is undefined there.
test("a copied Windows env with Path and PathExt (no PATH key) still finds opencode.cmd", () => {
  const dir = tmp("lit-win-pathcase-");
  try {
    fs.writeFileSync(path.join(dir, "opencode.cmd"), "@echo off\r\n");
    const copied = { Path: dir, PathExt: ".CMD", LITOPENCODE_NO_AUTO_UPDATE: "1" };
    assert.equal(findCommandOnPath("opencode", copied, "win32"), path.join(dir, "opencode.cmd"));
    const plan = commandPlan("opencode", ["plugin", "x", "--global", "--force"], { platform: "win32", env: copied });
    assert.equal(plan.shell, true);
    assert.equal(plan.command, quoteForCmd(path.join(dir, "opencode.cmd")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("POSIX keeps PATH case-sensitive: a lone Path key is not a search path there", () => {
  const dir = tmp("lit-posix-pathcase-");
  try {
    fs.writeFileSync(path.join(dir, "opencode"), "#!/bin/sh\n", { mode: 0o755 });
    assert.equal(findCommandOnPath("opencode", { Path: dir }, "linux"), undefined);
    assert.equal(findCommandOnPath("opencode", { PATH: dir }, "linux"), path.join(dir, "opencode"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("on Windows an approved step runs in the sh of Git, never in cmd.exe or the Linux subsystem's bash", () => {
  const has = (...files) => (file) => files.includes(file);
  const path = "C:\\Windows\\System32;C:\\Program Files\\Git\\cmd";
  const windows = (exists, more = {}) => replayShell({ platform: "win32", path, exists, ...more });
  assert.equal(windows(has("C:\\Program Files\\Git\\cmd\\git.exe", "C:\\Program Files\\Git\\bin\\sh.exe", "C:\\Windows\\System32\\bash.exe")), "C:\\Program Files\\Git\\bin\\sh.exe");
  assert.equal(windows(has("D:\\msys\\sh.exe"), { path: "D:\\msys" }), "D:\\msys\\sh.exe");
  // With no such shell nothing runs, and a folder named from the project's own place is not searched.
  assert.equal(windows(has("C:\\Windows\\System32\\bash.exe", "C:\\Windows\\System32\\cmd.exe")), undefined);
  assert.equal(windows(() => true, { path: ".;tools" }), undefined);
  assert.equal(replayShell({ platform: "linux" }), "/bin/sh");
});

test("one file stays one file when Windows names no device for its path", () => {
  assert.equal(sameDevice(0, 1012667481, "win32"), true);
  assert.equal(sameDevice(1012667481n, 0n, "win32"), true);
  assert.equal(sameDevice(5, 6, "win32"), false);
  assert.equal(sameDevice(0, 1012667481, "linux"), false);
});

test("the update record is read when `lstat` gives device 0 and `fstat` the real one, as Node 22.15 does on Windows", async (t) => {
  const dir = tmp("litopencode-device-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "update.json");
  await writeUpdateCacheAtomically(file, { schemaVersion: 1, packageName: "@litfamily/litopencode", checkedAt: Date.now(), latestVersion: "9.9.9" });
  const real = fs.promises.lstat;
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  fs.promises.lstat = async (...args) => Object.assign(await real(...args), { dev: 0 });
  try {
    assert.equal(await readUpdateCache(file), undefined, "elsewhere the device still counts");
    Object.defineProperty(process, "platform", { ...platform, value: "win32" });
    assert.equal((await readUpdateCache(file))?.latestVersion, "9.9.9");
  } finally {
    Object.defineProperty(process, "platform", platform);
    fs.promises.lstat = real;
  }
});

/** Stands in for taskkill and Git's sh; `lists` is what the sh finds, round by round. */
function endTreeWith(shell, lists) {
  const calls = [];
  endWindowsTree(41, "one-id", shell, (command, args) => {
    calls.push(command === "taskkill" ? args.join(" ") : `${command} lists ${args.at(-1)}`);
    return { stdout: command === "taskkill" ? null : lists.shift() };
  });
  return calls;
}

test("at its limit on Windows a tree is ended until Git's sh finds nothing more of it, three lists at most", () => {
  const list = "sh.exe lists LITOPENCODE_STARTED_BY=one-id";
  const kill = (...pids) => [...pids.flatMap((pid) => ["/pid", pid]), "/t", "/f"].join(" ");
  assert.deepEqual(endTreeWith("sh.exe", [""]), [kill(41), list]);
  assert.deepEqual(endTreeWith("sh.exe", ["52\n53\n", "64\n", ""]), [kill(41), list, kill(52, 53), list, kill(64), list]);
  assert.deepEqual(endTreeWith("sh.exe", ["1", "2", "3", "4"]), [kill(41), list, kill(1), list, kill(2), list, kill(3)]);
  assert.deepEqual(endTreeWith("sh.exe", [null]), [kill(41), list], "a list that failed ends it");
  assert.deepEqual(endTreeWith(undefined, []), [kill(41)], "without Git for Windows");
});

const late = "import fs from 'node:fs'; fs.writeFileSync('began.txt', process.env.LITOPENCODE_STARTED_BY ?? 'no id'); setTimeout(() => fs.writeFileSync('late.txt', 'x'), 4000);\n";

/** A run in a project whose `npm test` writes began.txt at once and late.txt after 4 s; the limit is 3 s on Windows, where npm starts slowly. */
async function timedRun(t, { row = "- [x] 1. done", check }) {
  const root = fs.realpathSync(tmp("litopencode-limit-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  fs.writeFileSync(path.join(root, "late.mjs"), late);
  fs.writeFileSync(path.join(root, "late.sh"), "npm test\n");
  fs.writeFileSync(path.join(root, "nest.mjs"), "import { spawnSync } from 'node:child_process'; spawnSync('bash', ['-c', 'npm test'], { stdio: 'ignore' });\n");
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "t", version: "1.0.0", scripts: { test: "node late.mjs" } }));
  fs.writeFileSync(path.join(root, "PLAN.md"), ["# Plan", "", "## Todos", row, "", ...(check === undefined ? [] : ["## Done when", "", `check: \`${check}\``, ""])].join("\n"));
  await applyTrustedStartWorkDirective(root, "ses_limit", {
    action: "init",
    payload: { schemaVersion: 3, requestId: "init-1", expectedRevision: 0, planPath: "PLAN.md", worktree: null, authorized: true, authority: [{ action: "read", root: "." }] }
  });
  const has = async (name, wait = 0) => {
    await new Promise((resolve) => setTimeout(resolve, wait));
    return fs.existsSync(path.join(root, name));
  };
  const limit = process.platform === "win32" ? 3000 : 1000;
  return { root, has, autopilot: createAutopilot(root, { checkTimeoutMs: limit, replayBudgetMs: limit, nodeBinary: process.execPath }) };
}

test("on Windows a check starts with an id of its own and is ended with taskkill at its limit", { skip: process.platform === "win32" }, async (t) => {
  const run = await timedRun(t, { check: "node late.mjs" });
  const bin = path.join(run.root, "bin");
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "taskkill"), '#!/bin/sh\necho "$@" > killed.txt\nkill -9 "$2"\n', { mode: 0o755 });
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  const cwd = process.cwd();
  const searched = process.env.PATH;
  try {
    Object.defineProperty(process, "platform", { ...platform, value: "win32" });
    process.env.PATH = `${bin}:${searched}`;
    process.chdir(run.root);
    assert.match((await run.autopilot.turnEnd({ sessionID: "ses_limit" })).text, /timed out/u);
  } finally {
    Object.defineProperty(process, "platform", platform);
    process.env.PATH = searched;
    process.chdir(cwd);
  }
  assert.match(fs.readFileSync(path.join(run.root, "killed.txt"), "utf8"), /^\/pid \d+ \/t \/f\n$/u);
  assert.match(fs.readFileSync(path.join(run.root, "began.txt"), "utf8"), /^[\da-f-]{36}$/u);
  assert.equal(process.env.LITOPENCODE_STARTED_BY, undefined);
  assert.equal(await run.has("late.txt", 4000), false);
});

const onlyWindows = { skip: process.platform === "win32" && replayShell() !== undefined ? false : "needs Windows with Git for Windows" };

for (const check of ["npm test", "node nest.mjs"]) {
  test(`on Windows a check over its limit leaves nothing running: ${check}`, onlyWindows, async (t) => {
    const run = await timedRun(t, { check });
    // Git's own programs first, so that `bash` is not the Linux subsystem's.
    const searched = process.env.PATH;
    process.env.PATH = `${path.join(path.dirname(replayShell()), "..", "usr", "bin")};${searched}`;
    try {
      assert.match((await run.autopilot.turnEnd({ sessionID: "ses_limit" })).text, /timed out/u);
    } finally {
      process.env.PATH = searched;
    }
    assert.equal(await run.has("began.txt"), true);
    assert.equal(await run.has("late.txt", 5000), false, "a program went on after the limit");
  });
}

/** Parks `command`, approves the list it is on and gives the answer. */
async function approved(run, command) {
  await run.autopilot.guardShell({ sessionID: "ses_limit", command });
  const list = await run.autopilot.turnEnd({ sessionID: "ses_limit" });
  return (await run.autopilot.answerPrompt({ sessionID: "ses_limit", text: /^\d+\. \[B\]/mu.test(list.text) ? "lit approve" : "lit approve x", typed: true })).reply;
}
const waits = "- [ ] 1. waits\n  BLOCKED: user";

for (const command of ["touch a.txt && npm test", "npm test & npm test & wait", "touch a.txt && bash late.sh", "touch a.txt && node late.mjs"]) {
  test(`on Windows an approved step over its limit leaves nothing running: ${command}`, onlyWindows, async (t) => {
    const run = await timedRun(t, { row: waits });
    assert.match(await approved(run, command), /timed out and killed, it stays parked/u);
    assert.equal(await run.has("began.txt"), true);
    assert.equal(await run.has("late.txt", 5000), false, "a program went on after the limit");
  });
}

test("on Windows an approved step that ends in time keeps what it left running", onlyWindows, async (t) => {
  const run = await timedRun(t, { row: waits });
  assert.doesNotMatch(await approved(run, "touch a.txt; node late.mjs & sleep 1"), /timed out/u);
  assert.equal(await run.has("late.txt", 5000), true);
});
