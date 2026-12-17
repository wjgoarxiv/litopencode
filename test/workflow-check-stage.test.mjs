// C12: `litopencode workflow-check [--json]` and `litopencode workflow-stage <family> <stage> [...]`
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runCli } from "../src/cli.ts";
import { readStackSync } from "../src/workflow-stack.ts";
import { runWorkflowCheckCommand } from "../src/cli/workflow-commands.ts";

function tempDir(prefix) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("C12 case 1 (must never): workflow-check passes when gates are on and changes no host settings files", async () => {
  const t = tempDir("litopencode-wfcheck-");
  try {
    const ocFile = path.join(t.dir, "opencode.json");
    const litFile = path.join(t.dir, "litopencode.json");
    fs.writeFileSync(ocFile, JSON.stringify({ plugin: ["@litfamily/litopencode@9.9.0"] }, null, 2) + "\n");
    fs.writeFileSync(litFile, JSON.stringify({ enabled: true }, null, 2) + "\n");
    const ocBefore = fs.readFileSync(ocFile);
    const litBefore = fs.readFileSync(litFile);

    const res = await runCli(["workflow-check", "--root", t.dir]);
    assert.equal(res.exitCode, 0, res.stderr);
    assert.match(res.stdout ?? "", /^WORKFLOW_CHECK_PASS$/mu);
    assert.match(res.stdout ?? "", /workflow_enabled=pass/u);
    assert.match(res.stdout ?? "", /goal_support=pass/u);
    assert.match(res.stdout ?? "", /subagent_support=pass/u);
    assert.deepEqual(fs.readFileSync(ocFile), ocBefore, "workflow-check must not modify opencode.json");
    assert.deepEqual(fs.readFileSync(litFile), litBefore, "workflow-check must not modify litopencode.json");

    const jsonRes = await runCli(["workflow-check", "--json", "--root", t.dir]);
    assert.equal(jsonRes.exitCode, 0);
    const parsed = JSON.parse(jsonRes.stdout ?? "");
    assert.equal(parsed.ok, true);
    assert.deepEqual(parsed.missing, []);
  } finally {
    t.cleanup();
  }
});

test("C12 case 2: workflow-check fails and names missing gate when disabled by host flag or config", async () => {
  const t = tempDir("litopencode-wfcheck-fail-");
  try {
    fs.writeFileSync(path.join(t.dir, "opencode.json"), JSON.stringify({ plugin: ["@litfamily/litopencode@9.9.0"] }));
    const res = await runWorkflowCheckCommand(["--root", t.dir], { LITOPENCODE_DISABLE_WORKFLOWS: "1" });
    assert.equal(res.exitCode, 1);
    assert.match(res.stdout ?? "", /^WORKFLOW_CHECK_FAIL$/mu);
    assert.match(res.stdout ?? "", /workflow_enabled=fail/u);
    assert.match(res.stdout ?? "", /missing=.*workflow_enabled/u);
  } finally {
    t.cleanup();
  }
});

test("C12 cases 3, 4 & 5 (must never): workflow-stage writes card stack, rejects unknown stage, stores no paths or prompts", async () => {
  const t = tempDir("litopencode-wfstage-");
  try {
    const res = await runCli([
      "workflow-stage",
      "loop",
      "RED",
      "--n",
      "2",
      "--total",
      "5",
      "--unit",
      "tasks",
      "--verdict",
      "tests=pass",
      "--session",
      "ses-42",
      "--project",
      t.dir
    ]);
    assert.equal(res.exitCode, 0, res.stderr);
    const stack = readStackSync(t.dir, "ses-42");
    assert.ok(stack, "workflow stack file must be written for the session");
    assert.equal(stack.frames.at(-1)?.skill, "lit-loop");
    assert.equal(stack.frames.at(-1)?.phase, "RED");
    assert.equal(stack.frames.at(-1)?.done, 2);
    assert.equal(stack.frames.at(-1)?.total, 5);

    const raw = fs.readFileSync(path.join(t.dir, ".litopencode", "workflow-stack", "ses-42.json"), "utf8");
    assert.doesNotMatch(raw, /\/Users\/|\/tmp\/|prompt|command/iu, "stage record must never store a path, command, or prompt");

    const bad = await runCli(["workflow-stage", "loop", "NOPE", "--session", "ses-42", "--project", t.dir]);
    assert.notEqual(bad.exitCode, 0);
    assert.match(bad.stderr ?? "", /RED/u);
    assert.match(bad.stderr ?? "", /GREEN/u);

    const pathUnit = await runCli(["workflow-stage", "loop", "GREEN", "--unit", "/etc/passwd", "--session", "ses-42", "--project", t.dir]);
    assert.notEqual(pathUnit.exitCode, 0, "a path-like --unit must be refused");
  } finally {
    t.cleanup();
  }
});
