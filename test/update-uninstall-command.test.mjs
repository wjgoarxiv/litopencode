// C13: `litopencode update`, one-command `litopencode uninstall` that restores, and `autoUpdate` off switch.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runCli } from "../src/cli.ts";
import { isAutoUpdateDisabled } from "../src/cli/auto-update.ts";
import { runUpdateCommand } from "../src/cli/update-uninstall.ts";
import { agentFileBody, applyAgentFile, globalAgentFilePath } from "../src/cli/agent-file.ts";

function tempRoot() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-c13-")));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("C13 case 3: config autoUpdate off disables automatic update at session start", async () => {
  const t = tempRoot();
  try {
    assert.equal(isAutoUpdateDisabled({}, [], t.dir), false);
    const off = await runCli(["config", "autoUpdate", "off", "--root", t.dir]);
    assert.equal(off.exitCode, 0, off.stderr);
    assert.equal(isAutoUpdateDisabled({}, [], t.dir), true);

    const on = await runCli(["config", "autoUpdate", "on", "--root", t.dir]);
    assert.equal(on.exitCode, 0, on.stderr);
    assert.equal(isAutoUpdateDisabled({}, [], t.dir), false);
  } finally {
    t.cleanup();
  }
});

test("C13 case 4: update with unreachable registry returns clear error and changes nothing", async () => {
  const t = tempRoot();
  try {
    const ocFile = path.join(t.dir, "opencode.json");
    fs.writeFileSync(ocFile, JSON.stringify({ plugin: ["@litfamily/litopencode@9.9.0"] }, null, 2) + "\n");
    const before = fs.readFileSync(ocFile);

    const res = await runUpdateCommand(["--root", t.dir], {
      fetchLatestVersion: async () => {
        throw new Error("ENOTFOUND registry.npmjs.org");
      }
    });
    assert.notEqual(res.exitCode, 0);
    assert.match(res.stderr ?? "", /registry|ENOTFOUND|could not reach/iu);
    assert.deepEqual(fs.readFileSync(ocFile), before, "failed update must change nothing");
  } finally {
    t.cleanup();
  }
});

test("C13 update: reports up-to-date when latest matches installed, and plans update on --dry-run when newer", async () => {
  const t = tempRoot();
  try {
    const same = await runUpdateCommand(["--root", t.dir], {
      currentVersion: "9.9.0",
      fetchLatestVersion: async () => "9.9.0"
    });
    assert.equal(same.exitCode, 0, same.stderr);
    assert.match(same.stdout ?? "", /up to date|9\.9\.0/iu);

    const newer = await runUpdateCommand(["--root", t.dir, "--dry-run"], {
      currentVersion: "9.9.0",
      fetchLatestVersion: async () => "9.10.0"
    });
    assert.equal(newer.exitCode, 0, newer.stderr);
    assert.match(newer.stdout ?? "", /9\.10\.0/u);
    assert.match(newer.stdout ?? "", /dry run/iu);
  } finally {
    t.cleanup();
  }
});

test("C13 case 5 (must never): uninstall removes only LitOpenCode entries and restores user plugins, AGENTS.md, user skills, and config", async () => {
  const t = tempRoot();
  try {
    // Seed user-owned opencode.json, tui.json, AGENTS.md, user skill, and user config setting
    const ocPath = path.join(t.dir, "opencode.json");
    fs.writeFileSync(
      ocPath,
      JSON.stringify({ plugin: ["other-user-plugin@2.0.0", "@litfamily/litopencode@9.9.0"] }, null, 2) + "\n"
    );
    const tuiPath = path.join(t.dir, "tui.json");
    fs.writeFileSync(
      tuiPath,
      JSON.stringify({ plugin: ["user-status-line@1.0.0", "@litfamily/litopencode@9.9.0"] }, null, 2) + "\n"
    );
    const agentsPath = globalAgentFilePath(t.dir);
    fs.writeFileSync(agentsPath, "# My personal notes\nKeep this untouched.\n");
    applyAgentFile({ path: agentsPath, version: "9.9.0", body: agentFileBody("global"), action: "install", backup: false });

    const userSkill = path.join(t.dir, "skills", "my-custom-skill");
    fs.mkdirSync(userSkill, { recursive: true });
    fs.writeFileSync(path.join(userSkill, "SKILL.md"), "# Mine\n");

    await runCli(["config", "notify", "finish", "--root", t.dir]);

    // Dry run must change nothing
    const ocBefore = fs.readFileSync(ocPath);
    const tuiBefore = fs.readFileSync(tuiPath);
    const dry = await runCli(["uninstall", "--dry-run", "--root", t.dir]);
    assert.equal(dry.exitCode, 0, dry.stderr);
    assert.deepEqual(fs.readFileSync(ocPath), ocBefore);
    assert.deepEqual(fs.readFileSync(tuiPath), tuiBefore);

    // Real uninstall
    const real = await runCli(["uninstall", "--root", t.dir]);
    assert.equal(real.exitCode, 0, real.stderr);
    assert.match(real.stdout ?? "", /UNINSTALL/u);

    const ocAfter = JSON.parse(fs.readFileSync(ocPath, "utf8"));
    assert.deepEqual(ocAfter.plugin, ["other-user-plugin@2.0.0"], "user plugin must be preserved");
    const tuiAfter = JSON.parse(fs.readFileSync(tuiPath, "utf8"));
    assert.deepEqual(tuiAfter.plugin, ["user-status-line@1.0.0"], "user TUI status line must be restored/preserved");
    assert.equal(fs.readFileSync(agentsPath, "utf8"), "# My personal notes\nKeep this untouched.\n");
    assert.ok(fs.existsSync(path.join(userSkill, "SKILL.md")), "user skill must never be removed");

    // C15 case 4: user's config value survives uninstall
    const cfgAfter = await runCli(["config", "--root", t.dir]);
    assert.match(cfgAfter.stdout ?? "", /notify\s+finish/u);
  } finally {
    t.cleanup();
  }
});
