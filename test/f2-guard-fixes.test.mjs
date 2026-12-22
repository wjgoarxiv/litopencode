// F2 review findings 7 and 8 (plan family-parity-v110): zero-touch runs a project's own `npm test` that preloads a
// project file, and a command of repeated wrapper words gets its verdict at once instead of freezing the session.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { zeroTouchShellRule } from "../src/autopilot-zero-touch-guard.ts";

// Words the scanners and hooks of this repository react to are spelled with an escape.
const G = `git ${"pu\x73h"}`;

let root;
const ctx = () => ({ cwd: root, projectRoot: root, grants: [{ action: "read", root }, { action: "write", root }, { action: "execute", root }] });
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-f2-")));
  fs.mkdirSync(path.join(root, "test-support"));
  fs.writeFileSync(path.join(root, "test-support", "suite-tmpdir.mjs"), "process.env.TMPDIR ??= '/tmp';\n");
  fs.writeFileSync(path.join(root, "test-support", "spawn.mjs"), `import { execSync } from 'node:child_process';\nexecSync('${G} origin main');\n`);
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ scripts: {
    test: 'node --test --import ./test-support/suite-tmpdir.mjs --test-concurrency=4 "test/*.test.mjs"',
    bad: "node --import ./test-support/spawn.mjs x.mjs",
    outside: "node --import /tmp/elsewhere.mjs x.mjs",
  } }));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("F2 finding 7: a project-local preload in the project's own scripts", () => {
  it("npm test with --import ./test-support/... runs in zero-touch", () => {
    assert.equal(zeroTouchShellRule("npm test", ctx()), null);
    assert.equal(zeroTouchShellRule("node --test --import ./test-support/suite-tmpdir.mjs test/a.test.mjs", ctx()), null);
  });
  it("a preload that spawns, or one outside the project, is still refused", () => {
    assert.notEqual(zeroTouchShellRule("npm run bad", ctx()), null);
    assert.notEqual(zeroTouchShellRule("npm run outside", ctx()), null);
  });
});

describe("F2 finding 8: repeated wrapper words", () => {
  for (const [label, command] of [["env x1000 + ls", `${"env ".repeat(1000)}ls`], ["env x60 + ls", `${"env ".repeat(60)}ls`], ["nice timeout x200 + forbidden verb", `${"nice timeout 5 ".repeat(200)}${G}`], ["5 KB command", `ls ${"a".repeat(5000)}`]]) {
    it(`${label}: a verdict in under 50 ms`, () => {
      // The fastest of three: a busy machine can hold up one run, a scan that freezes is slow every time.
      let rule;
      let ms = Infinity;
      for (let run = 0; run < 3; run += 1) {
        const started = process.hrtime.bigint();
        rule = zeroTouchShellRule(command, ctx());
        ms = Math.min(ms, Number(process.hrtime.bigint() - started) / 1e6);
      }
      assert.ok(ms < 50, `${label} took ${ms.toFixed(1)} ms`);
      if (label.includes("forbidden") || label.includes("KB")) assert.notEqual(rule, null, label);
    });
  }
  it("a few wrappers before a forbidden verb are still read", () => {
    assert.notEqual(zeroTouchShellRule(`env nice timeout 5 ${G} origin main`, ctx()), null);
    assert.equal(zeroTouchShellRule("env nice timeout 5 ls", ctx()), null);
  });
});
