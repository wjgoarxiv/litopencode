import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createLitOpenCodePlugin } from "../src/server.ts";
import { insideInstallFolder, runtimeDirectoryName } from "../src/state.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { createFakeV2Context } from "../test-support/opencode-v2-fake.mjs";

// A session whose project root sits inside a folder LitOpenCode installed must not leave `.litopencode` there:
// the installer refuses a native skill folder that holds a foreign file, so the next install would stop.
async function withConfigHome(fn) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-install-folder-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
  try {
    await fn(dir, path.join(dir, "xdg", "opencode"));
  } finally {
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const updated = async () => ({ status: "skipped" });
const rootSession = { session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }) } };

async function runV1(directory) {
  const hooks = await createLitOpenCodePlugin(updated)({ directory, worktree: directory, client: rootSession });
  const output = {
    message: { id: "m1", sessionID: "s1", role: "user" },
    parts: [{ id: "p1", sessionID: "s1", messageID: "m1", type: "text", text: "start-work on the approved plan" }]
  };
  await hooks["chat.message"]?.({ sessionID: "s1", messageID: "m1", agent: "lit-loop" }, output);
}

async function runV2(directory) {
  const fake = createFakeV2Context({ directory, sessions: { ses_root: { id: "ses_root", agent: "lit-loop" } } });
  const cleanup = await setupLitOpenCodeServer(fake.context);
  try {
    await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "msg_1", prompt: { text: "start-work plans/p.md" }, delivery: "queue" });
  } finally {
    await cleanup();
  }
}

test("insideInstallFolder names the managed skill folders and the package folder, nothing else", async () => {
  await withConfigHome(async (dir, configRoot) => {
    const inside = [
      path.join(configRoot, "skills", "lit-plan"),
      path.join(configRoot, "skills", "start-work", "references"),
      path.join(dir, "cache", "node_modules", "@litfamily", "litopencode"),
      path.join(dir, "cache", "node_modules", "@litfamily", "litopencode", "dist")
    ];
    const outside = [
      configRoot,
      path.join(configRoot, "skills"),
      path.join(configRoot, "skills", "my-own-skill"),
      path.join(configRoot, "skills", "lit-plan-extra"),
      path.join(dir, "project"),
      path.join(dir, "cache", "node_modules", "@litfamily", "litopencode-other")
    ];
    for (const candidate of inside) assert.equal(insideInstallFolder(candidate), true, candidate);
    for (const candidate of outside) assert.equal(insideInstallFolder(candidate), false, candidate);
  });
});

for (const [label, run] of [["OpenCode 1", runV1], ["OpenCode 2", runV2]]) {
  test(`${label} started in an ordinary project keeps its state there`, async () => {
    await withConfigHome(async (dir) => {
      const project = path.join(dir, "project");
      await fs.mkdir(project, { recursive: true });
      await run(project);
      await fs.stat(path.join(project, runtimeDirectoryName));
    });
  });

  test(`${label} started inside a managed skill folder writes no state there`, async () => {
    await withConfigHome(async (dir, configRoot) => {
      const skillDir = path.join(configRoot, "skills", "start-work");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "x");
      await run(skillDir);
      assert.deepEqual(await fs.readdir(skillDir), ["SKILL.md"]);
    });
  });

  test(`${label} started inside the package folder writes no state there`, async () => {
    await withConfigHome(async (dir) => {
      const packageDir = path.join(dir, "cache", "node_modules", "@litfamily", "litopencode");
      await fs.mkdir(packageDir, { recursive: true });
      await run(packageDir);
      assert.deepEqual(await fs.readdir(packageDir), []);
    });
  });
}
