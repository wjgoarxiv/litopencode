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

function stalePinFixture(t, plugin, name = "opencode.json") {
  const file = path.join(t.dir, name);
  fs.writeFileSync(file, JSON.stringify({ plugin, theme: "x" }, null, 2) + "\n");
  return file;
}

test("update: the CLI is current but the config pins an older version, so the update path moves the pin and says so", async () => {
  const t = tempRoot();
  try {
    const file = stalePinFixture(t, ["other@1.0.0", "@litfamily/litopencode@7.3.0"]);
    const calls = [];
    const res = await runUpdateCommand(["--root", t.dir], {
      currentVersion: "7.4.0",
      fetchLatestVersion: async () => "7.4.0",
      runUpdate: async (options) => {
        calls.push({ currentVersion: options.currentVersion, configRoot: options.configRoot, target: await options.fetchLatestVersion() });
        return { status: "updated" };
      }
    });
    assert.equal(res.exitCode, 0, res.stderr);
    assert.deepEqual(calls, [{ currentVersion: "7.3.0", configRoot: t.dir, target: "7.4.0" }]);
    assert.doesNotMatch(res.stdout ?? "", /UP_TO_DATE/u);
    assert.match(res.stdout ?? "", /UPDATED: @litfamily\/litopencode 7\.3\.0 -> 7\.4\.0/u);
    assert.match(res.stdout ?? "", /opencode\.json pinned 7\.3\.0/u);
    assert.match(fs.readFileSync(file, "utf8"), /7\.3\.0/u, "only the update path writes the config; the stub did not");
  } finally {
    t.cleanup();
  }
});

test("update says in one plain sentence why it kept no copy, and how to update anyway", async () => {
  const t = tempRoot();
  try {
    stalePinFixture(t, ["@litfamily/litopencode@7.3.0"]);
    const res = await runUpdateCommand(["--root", t.dir], {
      currentVersion: "7.4.0",
      fetchLatestVersion: async () => "7.4.0",
      runUpdate: async () => ({ status: "skipped", reason: "backup-unavailable", detail: "/x/opencode.json is a symbolic link" })
    });
    assert.equal(res.exitCode, 1);
    assert.match(res.stderr ?? "", /\/x\/opencode\.json is a symbolic link\. Nothing was changed\./u);
    assert.match(res.stderr ?? "", /npx @litfamily\/litopencode@latest install/u);
    assert.doesNotMatch(res.stderr ?? "", /backup-unavailable|\n\s+at /u);
  } finally {
    t.cleanup();
  }
});

test("update names what to put right for a refused link, and the folder that holds what a rollback replaced", async () => {
  const t = tempRoot();
  try {
    stalePinFixture(t, ["@litfamily/litopencode@7.3.0"]);
    const messageFor = async (result) => (await runUpdateCommand(["--root", t.dir], {
      currentVersion: "7.4.0", fetchLatestVersion: async () => "7.4.0", runUpdate: async () => result
    })).stderr ?? "";
    const refused = await messageFor({ status: "skipped", reason: "refused-link", detail: "/x/opencode is a symbolic link" });
    assert.match(refused, /because \/x\/opencode is a symbolic link\. Nothing was changed\. Put that right first/u);
    assert.doesNotMatch(refused, /npx|refused-link/u);
    assert.match(await messageFor({ status: "rolled-back", backupPath: "/b", replacedPath: "/b/before-restore" }), /files from before are back\. .* \/b\/before-restore\./u);
    const failed = await messageFor({ status: "failed", backupPath: "/b", replacedPath: "/b/before-restore" });
    assert.match(failed, /taken out of the config folder are in \/b\/before-restore\./u);
    assert.doesNotMatch(failed, /are back/u);
    assert.doesNotMatch(await messageFor({ status: "rolled-back" }), /are back|before-restore/u);
  } finally {
    t.cleanup();
  }
});

test("update --dry-run shows the stale pin plan and changes nothing; a jsonc config counts too", async () => {
  const t = tempRoot();
  try {
    const file = stalePinFixture(t, [["@litfamily/litopencode@7.3.0", { a: 1 }]], "opencode.jsonc");
    const before = fs.readFileSync(file);
    let ran = false;
    const res = await runUpdateCommand(["--root", t.dir, "--dry-run"], {
      currentVersion: "7.4.0",
      fetchLatestVersion: async () => "7.4.0",
      runUpdate: async () => {
        ran = true;
        return { status: "updated" };
      }
    });
    assert.equal(res.exitCode, 0, res.stderr);
    assert.match(res.stdout ?? "", /UPDATE_PLAN: @litfamily\/litopencode 7\.3\.0 -> 7\.4\.0/u);
    assert.match(res.stdout ?? "", /opencode\.jsonc pinned 7\.3\.0/u);
    assert.match(res.stdout ?? "", /dry run/iu);
    assert.equal(ran, false);
    assert.deepEqual(fs.readFileSync(file), before);
  } finally {
    t.cleanup();
  }
});

test("update leaves an unpinned, local-path, current or newer entry alone and still says up to date", async () => {
  for (const plugin of [["@litfamily/litopencode"], ["@litfamily/litopencode@latest"], ["/work/litopencode"], ["file:///work/litopencode"], ["@litfamily/litopencode@7.4.0"], ["@litfamily/litopencode@7.5.0"], ["other@0.0.1"]]) {
    const t = tempRoot();
    try {
      stalePinFixture(t, plugin);
      let ran = false;
      const res = await runUpdateCommand(["--root", t.dir], {
        currentVersion: "7.4.0",
        fetchLatestVersion: async () => "7.4.0",
        runUpdate: async () => {
          ran = true;
          return { status: "updated" };
        }
      });
      assert.equal(res.exitCode, 0, `${plugin}: ${res.stderr}`);
      assert.match(res.stdout ?? "", /UP_TO_DATE/u, String(plugin));
      assert.equal(ran, false, String(plugin));
    } finally {
      t.cleanup();
    }
  }
});

test("update with an unreadable config reports it instead of calling the install up to date", async () => {
  const t = tempRoot();
  try {
    fs.writeFileSync(path.join(t.dir, "opencode.json"), "{ not json");
    const res = await runUpdateCommand(["--root", t.dir], { currentVersion: "7.4.0", fetchLatestVersion: async () => "7.4.0" });
    assert.notEqual(res.exitCode, 0);
    assert.doesNotMatch(res.stdout ?? "", /UP_TO_DATE/u);
    assert.match(res.stderr ?? "", /opencode\.json/u);
    assert.match(res.stderr ?? "", /could not read|cannot be read|unreadable/iu);
  } finally {
    t.cleanup();
  }
});

test("update accepts --yes, asks nothing and never treats it as consent to the extension pack", async () => {
  const t = tempRoot();
  try {
    let asked = 0;
    const extensionsIo = { interactive: true, ask: async () => { asked += 1; return true; } };
    const same = await runUpdateCommand(["--root", t.dir, "--yes"], { currentVersion: "7.4.0", fetchLatestVersion: async () => "7.4.0" });
    assert.equal(same.exitCode, 0, same.stderr);
    assert.match(same.stdout ?? "", /UP_TO_DATE/u);
    stalePinFixture(t, ["@litfamily/litopencode@7.3.0"]);
    const res = await runUpdateCommand(["--yes", "--root", t.dir], { currentVersion: "7.4.0", fetchLatestVersion: async () => "7.4.0", runUpdate: async () => ({ status: "updated" }), extensionsIo });
    assert.equal(res.exitCode, 0, res.stderr);
    assert.match(res.stdout ?? "", /UPDATED/u);
    assert.equal(asked, 0, "--yes never waits for an answer");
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
