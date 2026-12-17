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

// These skills are about LitOpenCode itself, so its own tests are the right evidence there.
const productSkills = new Set(["tool-guards", "doctor-installer", "release-guardrails", "search-workflow-ideas", "reference-benchmark-claims"]);
const userSkills = fs.readdirSync(skillsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !productSkills.has(entry.name) && fs.existsSync(path.join(skillsDir, entry.name, "SKILL.md")))
  .map((entry) => [entry.name, fs.readFileSync(path.join(skillsDir, entry.name, "SKILL.md"), "utf8")]);

test("a skill used on the user's project never asks for this package's own tests as evidence", () => {
  const offenders = userSkills.filter(([, text]) => /^- Evidence references:.*node --test test\//mu.test(text)).map(([id]) => id);
  assert.deepEqual(offenders, []);
});

test("a Verification section that lists this package's tests says they exist only in its repository", () => {
  const offenders = userSkills
    .filter(([, text]) => {
      const section = /^## Verification\n([\s\S]*?)(?=^## )/mu.exec(`${text}\n## `)?.[1] ?? "";
      return /node --test test\//u.test(section) && !/exist only in the LitOpenCode repository/u.test(section);
    })
    .map(([id]) => id);
  assert.deepEqual(offenders, []);
});

test("start-work, lit-plan, review-work and refactor do not give this repository's gates and conventions as the user's", () => {
  const texts = Object.fromEntries(userSkills);
  for (const id of ["start-work", "lit-plan", "review-work", "refactor", "debugging", "workflow-loop"]) {
    assert.doesNotMatch(texts[id], /\b[Ii]n this repository,? (?:`npm test`|`node:test`|source imports|a compile|top-level)/u, id);
  }
  assert.match(texts["start-work"], /Run the project's own full gate from its scripts, CI file or AGENTS\.md/u);
  assert.doesNotMatch(texts["start-work"], /the content should teach concrete LitOpenCode operations/u);
  assert.doesNotMatch(texts["lit-plan"], /tie each step to a proof point: `node --test test\/docs/u);
});

test("start-work says a typed plan starts the run, and BLOCKED stands only when nothing started", () => {
  const text = fs.readFileSync(path.join(skillsDir, "start-work", "SKILL.md"), "utf8");
  assert.match(text, /A typed plan, or the only open one, starts\s+the run in the current agent/u);
  assert.doesNotMatch(text, /so this route injects a `BLOCKED:` line first/u);
});
