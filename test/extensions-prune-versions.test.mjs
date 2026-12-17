// C09: `litopencode extensions prune-versions [--yes] [--dry-run] [--root <dir>]`
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runCli } from "../src/cli.ts";
import { extensionReceiptName } from "../src/cli/extensions.ts";

function tempRoot() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-extver-")));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

function seedCachedVersions(root, id, versions, currentVersion) {
  const skillDir = path.join(root, "skills", id);
  fs.mkdirSync(skillDir, { recursive: true });
  fs.writeFileSync(
    path.join(skillDir, extensionReceiptName),
    JSON.stringify({ id, source: "/tmp/src", variant: "litopencode", installed_at: new Date().toISOString(), version: currentVersion })
  );
  const cacheBase = path.join(root, "extension-versions", id);
  for (const v of versions) {
    const dir = path.join(cacheBase, v);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "SKILL.md"), `# ${id} ${v}\n`);
  }
  return cacheBase;
}

test("C09 cases 1 & 2 (must never): prune-versions lists old versions without --yes, removes only old with --yes, keeps current intact", async () => {
  const t = tempRoot();
  try {
    const cacheBase = seedCachedVersions(t.dir, "lit-docx", ["9.8.0", "9.8.1", "9.9.0"], "9.9.0");

    const preview = await runCli(["extensions", "prune-versions", "--root", t.dir]);
    assert.equal(preview.exitCode, 0, preview.stderr);
    assert.match(preview.stdout ?? "", /9\.8\.0/u);
    assert.match(preview.stdout ?? "", /9\.8\.1/u);
    assert.ok(fs.existsSync(path.join(cacheBase, "9.8.0")), "dry preview must not delete");
    assert.ok(fs.existsSync(path.join(cacheBase, "9.8.1")), "dry preview must not delete");

    const apply = await runCli(["extensions", "prune-versions", "--yes", "--root", t.dir]);
    assert.equal(apply.exitCode, 0, apply.stderr);
    assert.equal(fs.existsSync(path.join(cacheBase, "9.8.0")), false);
    assert.equal(fs.existsSync(path.join(cacheBase, "9.8.1")), false);
    assert.ok(fs.existsSync(path.join(cacheBase, "9.9.0")), "current version must remain intact");
    assert.ok(fs.existsSync(path.join(t.dir, "skills", "lit-docx", extensionReceiptName)), "installed skill must remain intact");
  } finally {
    t.cleanup();
  }
});

test("C09 case 3: no old versions prints nothing to prune and exits 0", async () => {
  const t = tempRoot();
  try {
    const res = await runCli(["extensions", "prune-versions", "--root", t.dir]);
    assert.equal(res.exitCode, 0, res.stderr);
    assert.match(res.stdout ?? "", /nothing to prune/iu);
  } finally {
    t.cleanup();
  }
});

test("C09 case 4: prune-versions --dry-run --yes lists and removes nothing", async () => {
  const t = tempRoot();
  try {
    const cacheBase = seedCachedVersions(t.dir, "lit-docx", ["9.8.0", "9.9.0"], "9.9.0");
    const res = await runCli(["extensions", "prune-versions", "--dry-run", "--yes", "--root", t.dir]);
    assert.equal(res.exitCode, 0, res.stderr);
    assert.match(res.stdout ?? "", /9\.8\.0/u);
    assert.ok(fs.existsSync(path.join(cacheBase, "9.8.0")), "--dry-run must override --yes");
  } finally {
    t.cleanup();
  }
});

test("C09 case 5: symlinked cached version folder is skipped and named, never followed or deleted", async () => {
  const t = tempRoot();
  try {
    const cacheBase = seedCachedVersions(t.dir, "lit-docx", ["9.9.0"], "9.9.0");
    const outside = path.join(t.dir, "outside-target");
    fs.mkdirSync(outside, { recursive: true });
    fs.writeFileSync(path.join(outside, "keep.txt"), "safe");
    fs.symlinkSync(outside, path.join(cacheBase, "0.9.0-link"));

    const res = await runCli(["extensions", "prune-versions", "--yes", "--root", t.dir]);
    assert.equal(res.exitCode, 0, res.stderr);
    assert.match(res.stdout ?? "", /0\.9\.0-link.*symlink/iu);
    assert.ok(fs.existsSync(path.join(outside, "keep.txt")), "symlink target must never be deleted");
  } finally {
    t.cleanup();
  }
});
