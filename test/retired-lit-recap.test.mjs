// lit-recap is gone: nothing ships under that name, and an install clears what an earlier release wrote for it while a
// file the user changed stays.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ensureCommandAliases } from "../src/cli/command-aliases.ts";
import { ensureNativeSkills } from "../src/cli/native-skill-install.ts";
import { litOpenCodeCommands } from "../src/commands.ts";
import { findLitOpenCodeFeature, findLitOpenCodeRuntimeSkill } from "../src/index.ts";

async function withTempDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-retired-test-"));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("no skill, feature or command is called lit-recap", async () => {
  assert.equal(findLitOpenCodeRuntimeSkill("lit-recap"), undefined);
  assert.equal(findLitOpenCodeFeature("lit-recap"), undefined);
  assert.equal(litOpenCodeCommands.some((command) => command.id === "lit-recap"), false);
  await assert.rejects(fs.access(path.resolve("skills/lit-recap")));
});

test("an install removes the lit-recap command file a release wrote", async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, "command", "lit-recap.md");
    await fs.mkdir(path.dirname(file), { recursive: true });
    // What 1.1.5 to the last release that had it wrote.
    await fs.copyFile(new URL("./fixtures/released-lit-recap-command.md", import.meta.url), file);
    await ensureCommandAliases(dir);
    await assert.rejects(fs.access(file), { code: "ENOENT" });
    await fs.access(path.join(dir, "command", "lit-now.md"));
  });
});

test("an install keeps a lit-recap command file the user changed or wrote", async () => {
  const released = await fs.readFile(new URL("./fixtures/released-lit-recap-command.md", import.meta.url), "utf8");
  for (const mine of [`${released}\nAlso list my open pull requests.\n`, "---\ndescription: my own recap\n---\n\nRecap my day.\n"]) {
    await withTempDir(async (dir) => {
      const file = path.join(dir, "command", "lit-recap.md");
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, mine);
      await ensureCommandAliases(dir);
      assert.equal(await fs.readFile(file, "utf8"), mine);
    });
  }
});

test("an install removes the lit-recap copy an earlier install wrote and keeps a user-owned one", async () => {
  const metadata = JSON.parse(await fs.readFile(path.resolve("package.json"), "utf8"));
  await withTempDir(async (dir) => {
    const old = path.join(dir, "skills", "lit-recap");
    await fs.mkdir(old, { recursive: true });
    await fs.writeFile(path.join(old, "SKILL.md"), "---\nname: lit-recap\ndescription: old\nlitopencodeGenerated: true\n---\n\n# Lit Recap\n");
    await ensureNativeSkills(dir, { name: metadata.name, version: metadata.version, packageRoot: path.resolve(".") });
    await assert.rejects(fs.access(old), "the managed copy is removed");
  });
});
