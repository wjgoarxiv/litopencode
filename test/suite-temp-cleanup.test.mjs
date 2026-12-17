// 9.160: a suite run must leave the system temp dir as it found it. `npm test` preloads
// test-support/suite-tmpdir.mjs, which points TMPDIR at one suite folder and removes it on exit.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const preload = path.join(repoRoot, "test-support", "suite-tmpdir.mjs");
const outer = realpathSync(mkdtempSync(path.join(tmpdir(), "litopencode-temp-cleanup-")));
after(() => rmSync(outer, { recursive: true, force: true }));

// A test process as `npm test` starts it, with a temp dir of its own so only its folders are counted.
function child(body, extraEnv = {}) {
  return spawnSync(process.execPath, ["--import", preload, "--input-type=module", "-e", body], {
    cwd: outer,
    encoding: "utf8",
    env: { PATH: process.env.PATH, HOME: path.join(outer, "home"), TMPDIR: outer, TEMP: outer, TMP: outer, ...extraEnv }
  });
}

const makeFixture = `import { mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import path from "node:path";
  const dir = mkdtempSync(path.join(tmpdir(), "litopencode-fixture-")); writeFileSync(path.join(dir, "f"), "x");
  console.log(tmpdir());`;

test("npm test preloads the suite temp folder", () => {
  const pkg = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  assert.match(pkg.scripts.test, /^node --test --import \.\/test-support\/suite-tmpdir\.mjs /u);
});

test("a test process works in one suite folder and removes it, with what a fixture left there, on exit", () => {
  const run = child(makeFixture);
  assert.equal(run.status, 0, run.stderr);
  const suiteTmp = run.stdout.trim();
  assert.ok(suiteTmp.startsWith(path.join(outer, "litopencode-suite-")), suiteTmp);
  assert.equal(existsSync(suiteTmp), false, "the suite folder is gone after exit");
  assert.deepEqual(readdirSync(outer), [], "nothing is left in the system temp dir");
});

test("a test file process reuses the runner's suite folder instead of making its own", () => {
  const shared = mkdtempSync(path.join(outer, "runner-"));
  const run = child(makeFixture, { TMPDIR: shared, LITOPENCODE_TEST_TMPDIR: shared });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.trim(), shared);
  assert.equal(existsSync(shared), true, "the runner, not the test file, removes the shared folder");
  assert.equal(readdirSync(shared).filter((name) => name.startsWith("litopencode-suite-")).length, 0);
  rmSync(shared, { recursive: true, force: true });
});
