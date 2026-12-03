import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

// The skill scripts the model runs write `.litopencode` state under the folder they start in. When that folder
// is one LitOpenCode installed, the next install stops on the foreign file, so the scripts refuse before the
// first write and say where to run them instead.
const root = path.resolve(import.meta.dirname, "..");
const scripts = {
  team: path.join(root, "skills", "lit-team", "scripts", "team.mjs"),
  scaffold: path.join(root, "skills", "lit-plan", "scripts", "scaffold-plan.mjs"),
  rewind: path.join(root, "skills", "lit-adhd", "scripts", "rewind.mjs")
};

async function withHome(fn) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-script-guard-")));
  try {
    await fn(dir, path.join(dir, "xdg", "opencode"));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

function run(dir, script, args, cwd) {
  const env = { PATH: process.env.PATH, HOME: dir, XDG_CONFIG_HOME: path.join(dir, "xdg"), XDG_DATA_HOME: path.join(dir, "data") };
  return spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: "utf8" });
}

const invocations = [
  ["lit-team init", scripts.team, () => ["init", "alpha", "--goal", "g", "--distribution", "subagents"], ".litopencode"],
  ["lit-plan scaffold-plan", scripts.scaffold, () => ["alpha", "--draft-only"], ".litopencode"],
  ["lit-adhd rewind --write-cursor", scripts.rewind, (dir) => ["--brief", "--write-cursor", "--db", path.join(dir, "none.db"), "--storage", path.join(dir, "none")], ".litopencode"]
];

async function installFolders(dir, configRoot) {
  const skillDir = path.join(configRoot, "skills", "lit-plan");
  await fs.mkdir(skillDir, { recursive: true });
  await fs.writeFile(path.join(skillDir, "SKILL.md"), "x");
  const packageDir = path.join(dir, "cache", "node_modules", "@litfamily", "litopencode");
  await fs.mkdir(packageDir, { recursive: true });
  return [skillDir, packageDir];
}

for (const [label, script, args, stateName] of invocations) {
  test(`${label} refuses inside a managed skill folder and the package folder, and leaves nothing behind`, async () => {
    await withHome(async (dir, configRoot) => {
      for (const folder of await installFolders(dir, configRoot)) {
        const before = await fs.readdir(folder);
        const result = run(dir, script, args(dir), folder);
        assert.notEqual(result.status, 0, `${folder}: ${result.stdout}`);
        assert.match(result.stderr, /install folder/u, result.stderr);
        assert.match(result.stderr, /project folder/u, result.stderr);
        assert.deepEqual(await fs.readdir(folder), before, folder);
        await assert.rejects(fs.stat(path.join(folder, stateName)));
      }
    });
  });

  test(`${label} in an ordinary project still writes its state there`, async () => {
    await withHome(async (dir) => {
      const project = path.join(dir, "project");
      await fs.mkdir(project, { recursive: true });
      const result = run(dir, script, args(dir), project);
      assert.equal(result.status, 0, result.stderr);
      await fs.stat(path.join(project, stateName));
    });
  });
}

test("lit-team member and archive refuse inside an install folder too", async () => {
  await withHome(async (dir, configRoot) => {
    const project = path.join(dir, "project");
    await fs.mkdir(project, { recursive: true });
    assert.equal(run(dir, scripts.team, ["init", "alpha", "--goal", "g", "--distribution", "subagents"], project).status, 0);
    const [skillDir] = await installFolders(dir, configRoot);
    await fs.cp(path.join(project, ".litopencode"), path.join(skillDir, ".litopencode"), { recursive: true });
    const before = JSON.stringify(await fs.readdir(path.join(skillDir, ".litopencode", "team", "alpha")));
    for (const args of [["member", "alpha", "m1", "--task", "t", "--deliverable", "d", "--scope", "s", "--verify", "v"], ["archive", "alpha"]]) {
      const result = run(dir, scripts.team, args, skillDir);
      assert.notEqual(result.status, 0, args[0]);
      assert.match(result.stderr, /install folder/u, args[0]);
    }
    assert.equal(JSON.stringify(await fs.readdir(path.join(skillDir, ".litopencode", "team", "alpha"))), before);
  });
});

test("lit-adhd writeNext refuses inside an install folder and writes in an ordinary project", async () => {
  const { writeNext } = await import(pathToFileURL(scripts.rewind).href);
  await withHome(async (dir, configRoot) => {
    const previous = { xdg: process.env.XDG_CONFIG_HOME };
    process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
    try {
      const [skillDir] = await installFolders(dir, configRoot);
      const record = { kind: "plan", target: "plans/p.md", at: 1, sessionID: "s1" };
      assert.throws(() => writeNext(skillDir, record), /install folder/u);
      await assert.rejects(fs.stat(path.join(skillDir, ".litopencode")));
      const project = path.join(dir, "project");
      await fs.mkdir(project, { recursive: true });
      assert.equal(writeNext(project, record), true);
      await fs.stat(path.join(project, ".litopencode", "adhd", "next-s1.json"));
    } finally {
      if (previous.xdg === undefined) delete process.env.XDG_CONFIG_HOME;
      else process.env.XDG_CONFIG_HOME = previous.xdg;
    }
  });
});
