// Start-work guard fixes: a folder named by `git add` under a Run charter, and where a BLOCKED:/IMPOSSIBLE: note
// under a plan row counts as a marker.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { parsePlanRows } from "../src/autopilot-plan.ts";
import { classifyShellCommand } from "../src/autopilot-shell.ts";

function git(cwd, ...args) {
  const result = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function chartered() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-folder-add-")));
  git(root, "init", "-q", "-b", "feat/qa");
  fs.mkdirSync(path.join(root, "src"));
  fs.writeFileSync(path.join(root, "src", "a.mjs"), "export const a = 1;\n");
  git(root, "add", "src/a.mjs");
  git(root, "commit", "-q", "-m", "init");
  fs.writeFileSync(path.join(root, "src", "a.mjs"), "export const a = 2;\n");
  fs.writeFileSync(path.join(root, "src", "b.mjs"), "export const b = 1;\n");
  const ctx = { cwd: root, projectRoot: root, grants: [{ action: "read", root }, { action: "write", root }], charter: { branch: "feat/qa", repo: "." } };
  return { root, ctx, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test("D3: git add <folder> on the charter branch runs when every file git would stage passes", () => {
  const r = chartered();
  try {
    assert.equal(classifyShellCommand("git add src", r.ctx).kind, "allow");
    assert.equal(classifyShellCommand("git add src && git commit -m \"feat: src\"", r.ctx).kind, "allow");
    assert.notEqual(classifyShellCommand("git add src", { ...r.ctx, charter: { branch: "main", repo: "." } }).kind, "allow", "another branch");
    assert.notEqual(classifyShellCommand("git add .", r.ctx).kind, "allow", "`.` is not widened");
  } finally {
    r.cleanup();
  }
});

test("D3: a folder holding a secret or credential file is refused whole", () => {
  for (const name of [".npmrc", "server.key", "credentials.json", ".env", "id_ed25519"]) {
    const r = chartered();
    try {
      fs.writeFileSync(path.join(r.root, "src", name), "secret\n");
      assert.equal(classifyShellCommand("git add src", r.ctx).kind, "refuse", name);
    } finally {
      r.cleanup();
    }
  }
});

test("D3: an ignored secret is not listed, since git add would not stage it", () => {
  const r = chartered();
  try {
    fs.writeFileSync(path.join(r.root, ".gitignore"), "src/.env\n");
    fs.writeFileSync(path.join(r.root, "src", ".env"), "TOKEN=x\n");
    assert.equal(classifyShellCommand("git add src", r.ctx).kind, "allow");
  } finally {
    r.cleanup();
  }
});

test("D3: listing the folder runs no clean filter the repository config names", () => {
  const r = chartered();
  try {
    const marker = path.join(r.root, "..", `${path.basename(r.root)}-filter-ran`);
    git(r.root, "config", "filter.f.clean", `touch ${marker}`);
    fs.writeFileSync(path.join(r.root, ".gitattributes"), "* filter=f\n");
    classifyShellCommand("git add src", r.ctx);
    assert.equal(fs.existsSync(marker), false, "the guard ran a filter");
    fs.rmSync(marker, { force: true });
  } finally {
    r.cleanup();
  }
});

const rowOf = (body) => parsePlanRows(`# Plan\n\n## Todos\n- [ ] 1. row\n${body}\n`)[0];

test("D4: a body line marks the row at its start or after a finished sentence", () => {
  assert.equal(rowOf("  Committed 4e2775b. BLOCKED: x").blocked, "x");
  assert.equal(rowOf("  - BLOCKED: x").blocked, "x");
  assert.equal(rowOf("  * IMPOSSIBLE: y").impossible, "y");
  assert.equal(rowOf("  Tried twice; IMPOSSIBLE: no host").impossible, "no host");
  assert.equal(rowOf("  Done (see log.) BLOCKED: key").blocked, "key");
  assert.equal(rowOf("  BLOCKED: plain").blocked, "plain");
});

test("D4: a mention of the marker is not a marker", () => {
  for (const line of [
    "  If it fails, write BLOCKED: reason",
    "  Failure branch: BLOCKED: reason",
    "  Write `BLOCKED: reason` when stuck.",
    "  Mark it, e.g. BLOCKED: reason",
    "  Mark it, i.e. BLOCKED: reason",
    "  Notes etc. BLOCKED: reason",
    "  See cf. BLOCKED: reason",
    "  This vs. BLOCKED: reason",
    "  (notes) IMPOSSIBLE: reason"
  ]) {
    const row = rowOf(line);
    assert.equal(row.blocked, undefined, line);
    assert.equal(row.impossible, undefined, line);
  }
});
