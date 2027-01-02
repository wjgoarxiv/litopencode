import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runInGroup } from "../src/cli/command-group.ts";

const options = { cwd: os.tmpdir(), env: process.env, timeout: 20_000, maxBuffer: 1024 };

test("at the time limit everything a command of the update started has ended", { skip: process.platform === "win32" }, async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-command-group-"));
  try {
    const late = path.join(folder, "late.txt");
    const grandchild = `setTimeout(() => require("node:fs").writeFileSync(${JSON.stringify(late)}, "late"), 1500)`;
    const child = `require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(grandchild)}], { stdio: "inherit" }); setInterval(() => {}, 1000)`;
    const started = Date.now();
    await assert.rejects(
      runInGroup(process.execPath, ["-e", child], { ...options, timeout: 600 }),
      (error) => error.killed === true && error.ended === true && /exceeded 600ms/u.test(error.message)
    );
    assert.ok(Date.now() - started < 1400);
    await new Promise((resolve) => setTimeout(resolve, 1800));
    await assert.rejects(fs.access(late), { code: "ENOENT" }, "nothing writes after the limit");
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
});

test("a command hands back its output, and a failure keeps the words and the exit code", async () => {
  assert.deepEqual(await runInGroup(process.execPath, ["-e", "console.log('out'); console.error('err')"], options), { stdout: "out\n", stderr: "err\n" });
  await assert.rejects(runInGroup(process.execPath, ["-e", "console.error('why'); process.exit(3)"], options), (error) => error.code === 3 && error.stderr === "why\n");
  await assert.rejects(runInGroup("litopencode-no-such-program", [], options), { code: "ENOENT" });
  await assert.rejects(runInGroup(process.execPath, ["-e", "process.stdout.write('x'.repeat(5000)); setInterval(() => {}, 1000)"], options), (error) => error.killed === undefined && error.ended === true && /more than 1024 bytes/u.test(error.message));
});

test("Ctrl+C ends the command too, and this process as before", { skip: process.platform === "win32" }, async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-command-group-"));
  try {
    const late = path.join(folder, "late.txt");
    const child = `setTimeout(() => require("node:fs").writeFileSync(${JSON.stringify(late)}, "late"), 1500)`;
    const script = `import { runInGroup } from ${JSON.stringify(new URL("../src/cli/command-group.ts", import.meta.url).href)};
      setTimeout(() => process.kill(process.pid, "SIGINT"), 300);
      await runInGroup(process.execPath, ["-e", ${JSON.stringify(child)}], { cwd: ${JSON.stringify(folder)}, env: process.env, timeout: 20000, maxBuffer: 1024 });`;
    await assert.rejects(runInGroup(process.execPath, ["--input-type=module", "-e", script], options), (error) => error.signal === "SIGINT");
    await new Promise((resolve) => setTimeout(resolve, 1800));
    await assert.rejects(fs.access(late), { code: "ENOENT" });
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
});

test("a command that fails leaves nothing behind that still works", { skip: process.platform === "win32" }, async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-command-group-"));
  try {
    const late = path.join(folder, "late.txt");
    const grandchild = `setTimeout(() => require("node:fs").writeFileSync(${JSON.stringify(late)}, "late"), 1000)`;
    const child = `require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(grandchild)}], { stdio: "ignore" }); setTimeout(() => process.exit(1), 200)`;
    await assert.rejects(runInGroup(process.execPath, ["-e", child], options), (error) => error.code === 1 && error.ended === true);
    await new Promise((resolve) => setTimeout(resolve, 1300));
    await assert.rejects(fs.access(late), { code: "ENOENT" });
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
});

test("a program that ends itself while a command runs ends that command too", { skip: process.platform === "win32" }, async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-command-group-"));
  try {
    const late = path.join(folder, "late.txt");
    const child = `setTimeout(() => require("node:fs").writeFileSync(${JSON.stringify(late)}, "late"), 1200)`;
    const script = `import { runInGroup } from ${JSON.stringify(new URL("../src/cli/command-group.ts", import.meta.url).href)};
      setTimeout(() => process.exit(0), 300);
      await runInGroup(process.execPath, ["-e", ${JSON.stringify(child)}], { cwd: ${JSON.stringify(folder)}, env: process.env, timeout: 20000, maxBuffer: 1024 });`;
    await runInGroup(process.execPath, ["--input-type=module", "-e", script], options);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await assert.rejects(fs.access(late), { code: "ENOENT" });
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
});
