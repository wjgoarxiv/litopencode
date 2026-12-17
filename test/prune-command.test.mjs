// C01: `lit prune` and `litopencode prune [--json] [--root <dir>]` — read-only report on always-loaded text.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runCli } from "../src/cli.ts";
import { isPrunePrompt, pruneReport } from "../src/prune.ts";
import { createAutopilotRuntime } from "../src/autopilot-hooks.ts";

function snapshotTree(dir) {
  const out = new Map();
  const walk = (cur) => {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      const rel = path.relative(dir, full);
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) {
        out.set(rel, { kind: "symlink", target: fs.readlinkSync(full), mtimeMs: st.mtimeMs });
      } else if (st.isDirectory()) {
        out.set(rel, { kind: "dir" });
        walk(full);
      } else {
        const hash = createHash("sha256").update(fs.readFileSync(full)).digest("hex");
        out.set(rel, { kind: "file", hash, mtimeMs: st.mtimeMs });
      }
    }
  };
  walk(dir);
  return out;
}

function makeProject() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-prune-")));
  const cfg = path.join(root, ".cfg");
  const proj = path.join(root, "proj");
  fs.mkdirSync(path.join(proj, "src"), { recursive: true });
  fs.mkdirSync(path.join(proj, ".opencode", "rules"), { recursive: true });
  fs.mkdirSync(cfg, { recursive: true });
  fs.writeFileSync(path.join(proj, "src", "app.ts"), "export const x = 1;\n");
  return { root, cfg, proj, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test("C01 case 1 (must never): prune lists AGENTS.md and rule file with token estimates and changes zero files (file hashes + mtimes equal)", async () => {
  const t = makeProject();
  try {
    const lines = Array.from({ length: 200 }, (_, i) => `Rule line ${i + 1}: keep interfaces small.`).join("\n") + "\n";
    fs.writeFileSync(path.join(t.proj, "AGENTS.md"), lines);
    fs.writeFileSync(path.join(t.proj, ".opencode", "rules", "style.md"), "# Style\n- Always use 2-space indent and semicolons.\n");
    const before = snapshotTree(t.root);

    const res = await runCli(["prune", "--root", t.proj, "--config-root", t.cfg]);
    assert.equal(res.exitCode, 0, res.stderr);
    assert.match(res.stdout ?? "", /AGENTS\.md/u);
    assert.match(res.stdout ?? "", /style\.md/u);
    assert.match(res.stdout ?? "", /tokens/iu);
    assert.match(res.stdout ?? "", /ablation/iu);

    const after = snapshotTree(t.root);
    assert.deepEqual(after, before, "prune must never create, edit, or delete any file");
  } finally {
    t.cleanup();
  }
});

test("C01 case 2: repo path in list item or table row is flagged; same path in running prose is not flagged", () => {
  const t = makeProject();
  try {
    fs.writeFileSync(
      path.join(t.proj, "AGENTS.md"),
      [
        "# Guide",
        "We keep the entry point in src/app.ts so callers know where to start.",
        "- `src/app.ts`: main entry point",
        "| File | Role |",
        "| src/app.ts | entry |"
      ].join("\n") + "\n"
    );
    const report = pruneReport({ projectRoot: t.proj, configRoot: t.cfg });
    const agents = report.files.find((f) => f.path.endsWith("AGENTS.md"));
    assert.ok(agents);
    const repoFlags = agents.findings.filter((f) => f.kind === "restates-repo");
    assert.equal(repoFlags.length, 2, `expected 2 repo-restatement flags (list + table), got ${JSON.stringify(repoFlags)}`);
    assert.deepEqual(repoFlags.map((f) => f.line), [3, 5]);
  } finally {
    t.cleanup();
  }
});

test("C01 case 3: prune --json outputs valid JSON with one entry per file and exits 0", async () => {
  const t = makeProject();
  try {
    fs.writeFileSync(path.join(t.proj, "AGENTS.md"), "한글 테스트\n");
    fs.writeFileSync(path.join(t.cfg, "AGENTS.md"), "# Global\n");
    const res = await runCli(["prune", "--json", "--root", t.proj, "--config-root", t.cfg]);
    assert.equal(res.exitCode, 0, res.stderr);
    const parsed = JSON.parse(res.stdout ?? "");
    assert.ok(Array.isArray(parsed.files));
    assert.equal(parsed.files.length, 2);
    const projEntry = parsed.files.find((f) => f.scope === "project");
    assert.ok(projEntry && projEntry.tokens > 0);
  } finally {
    t.cleanup();
  }
});

test("C01 case 4: whole prompt `lit prune` routes to prune; `please lit prune my notes` does not", async () => {
  const t = makeProject();
  try {
    fs.writeFileSync(path.join(t.proj, "AGENTS.md"), "# Notes\n- `src/app.ts` exists.\n");
    assert.equal(isPrunePrompt("lit prune"), true);
    assert.equal(isPrunePrompt("  LIT PRUNE  "), true);
    assert.equal(isPrunePrompt("please lit prune my notes"), false);

    const rt = createAutopilotRuntime({ projectRoot: t.proj });
    const miss = await rt.answer("s1", "please lit prune my notes", true);
    assert.equal(miss.handled, false);

    const hit = await rt.answer("s1", "lit prune", true);
    assert.equal(hit.handled, true);
    assert.equal(hit.word, "prune");
    assert.match(hit.reply, /AGENTS\.md/u);
    assert.match(hit.reply, /edit nothing|read-only/iu);
  } finally {
    t.cleanup();
  }
});

test("C01 case 5: symlinked memory file is listed as unreadable, report still printed, nothing written", async () => {
  const t = makeProject();
  try {
    const target = path.join(t.root, "outside.md");
    fs.writeFileSync(target, "secret outside\n");
    fs.symlinkSync(target, path.join(t.proj, "AGENTS.md"));
    const before = snapshotTree(t.root);

    const res = await runCli(["prune", "--root", t.proj, "--config-root", t.cfg]);
    assert.equal(res.exitCode, 0, res.stderr);
    assert.match(res.stdout ?? "", /AGENTS\.md.*unreadable/iu);
    assert.deepEqual(snapshotTree(t.root), before);
  } finally {
    t.cleanup();
  }
});
