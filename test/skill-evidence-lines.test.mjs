import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const skillsDir = path.resolve("skills");

test("D-K: no skill's Evidence references line sends a reviewer to this package's own litwork test", () => {
  const offenders = [];
  for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = path.join(skillsDir, entry.name, "SKILL.md");
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      if (line.startsWith("- Evidence references:") && line.includes("test/litwork.test.mjs")) offenders.push(entry.name);
    }
  }
  assert.deepEqual(offenders, []);
});

test("D-K: review-work asks for the project's own tests as evidence", () => {
  const text = fs.readFileSync(path.join(skillsDir, "review-work", "SKILL.md"), "utf8");
  assert.match(text, /^- Evidence references: the project's own tests/mu);
});
