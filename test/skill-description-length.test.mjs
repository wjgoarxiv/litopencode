// T02: the host reads every skill's discovery description in every session, so each one stays short and opens
// with its trigger (or, for a moved skill, with where it went).
import assert from "node:assert/strict";
import { test } from "node:test";
import { managedSkillDiscoveryDescription } from "../src/cli/managed-skill-assets.ts";
import { litOpenCodeRuntimeSkills } from "../src/skills.ts";

const limit = 400;

for (const skill of litOpenCodeRuntimeSkills) {
  test(`T02: ${skill.id} has a trigger-first description of at most ${limit} characters`, () => {
    const description = managedSkillDiscoveryDescription(skill.id);
    assert.match(description, /^(?:Trigger|Moved to)\b/u);
    assert.ok(description.length <= limit, `${skill.id} is ${description.length} characters`);
  });
}
