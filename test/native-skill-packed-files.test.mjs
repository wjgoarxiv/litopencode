import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { ensureNativeSkills } from "../src/cli/native-skills.ts";
import { litOpenCodeRuntimeSkills } from "../src/skills.ts";

// A file the package ships under skills/<id>/ is only useful if the installer puts it in the installed
// skill folder: SKILL.md bodies link their references/ trees by skill-root path. A skill missing from
// skills/managed-skill-manifest.json installs SKILL.md alone, so every such link leads nowhere.
const metadata = { name: "litopencode", version: JSON.parse(await fs.readFile("package.json", "utf8")).version, packageRoot: path.resolve(".") };
const packed = JSON.parse(await fs.readFile("skills.lock.json", "utf8")).pack;

test("every packed file of a runtime skill folder lands in the installed skill folder", async (t) => {
  await fs.mkdir("evidence", { recursive: true });
  const root = await fs.mkdtemp(path.resolve("evidence/skill-packed-files-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await ensureNativeSkills(root, metadata);

  const missing = [];
  let checked = 0;
  for (const { id } of litOpenCodeRuntimeSkills) {
    const prefix = `skills/${id}/`;
    for (const file of packed.filter((entry) => entry.startsWith(prefix))) {
      checked += 1;
      const relative = file.slice(prefix.length);
      try {
        await fs.access(path.join(root, "skills", id, relative));
      } catch {
        missing.push(`${id}/${relative}`);
      }
    }
  }
  assert.ok(checked > litOpenCodeRuntimeSkills.length, "the pack list must cover the runtime skill folders");
  assert.deepEqual(missing, [], "enroll the skill in skills/managed-skill-manifest.json so the installer copies its files");
});
