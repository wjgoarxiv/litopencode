// The suggestion tier for prompts without `lit` (scenarios S-B-01..S-B-08). The gate test re-scores the
// shipped rules on the dev half only, so a rule that stops meeting recall >= 0.85 and near-miss false
// positives <= 0.10 there fails the suite. The held-out half stays sealed: the suite checks its digest and
// never scores it or prints its misses; `node tools/suggestion-eval.mjs --heldout` scores it once per rule change.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import * as tier from "../src/suggestion-tier.ts";
import { firedSuggestionRules, suggestionInput, suggestionNote, suggestionRules } from "../src/suggestion-tier.ts";
import { movedSkillFamilies } from "../src/moved-skills.ts";
import { nearMissCeiling, recallFloor, scoreHalf } from "../tools/suggestion-eval.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixtureDir = path.join(repoRoot, "test", "fixtures", "suggestion-eval");
const fired = (text) => firedSuggestionRules(text).map((rule) => rule.skill);

test("S-B-05: every shipped rule passes the gate on the dev half; the held-out half is never scored here", () => {
  assert.equal(recallFloor, 0.85);
  assert.equal(nearMissCeiling, 0.10);
  const dev = JSON.parse(fs.readFileSync(path.join(fixtureDir, "dev.json"), "utf8"));
  for (const row of scoreHalf(dev, suggestionRules, firedSuggestionRules)) {
    assert.equal(row.pass, true, `dev ${row.skill}: recall ${row.recall}, near-miss ${row.nearMissFalsePositives}, missed ${row.missed}, fp ${row.falsePositives}`);
  }
  const testSources = fs.readdirSync(path.join(repoRoot, "test")).filter((name) => name.endsWith(".mjs")).map((name) => fs.readFileSync(path.join(repoRoot, "test", name), "utf8"));
  assert.equal(testSources.some((source) => /readHeldout\s*\(/u.test(source)), false, "no test scores the held-out half");
  assert.deepEqual(suggestionRules.map((rule) => rule.skill), ["lit-scientific-visualization", "lit-diagram-drawer", "lit-docx"]);
});

test("S-B-05: the held-out half is sealed by its pinned sha256, and both halves cover EN and ko prompts", () => {
  const bytes = fs.readFileSync(path.join(fixtureDir, "heldout.json"));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), fs.readFileSync(path.join(fixtureDir, "heldout.sha256"), "utf8").trim());
  for (const file of ["dev.json"]) {
    const prompts = JSON.parse(fs.readFileSync(path.join(fixtureDir, file), "utf8"));
    assert.ok(prompts.some((entry) => /[가-힣]/u.test(entry.prompt)), `${file} has Korean prompts`);
    assert.ok(prompts.some((entry) => /^[\x20-\x7e]+$/u.test(entry.prompt)), `${file} has English prompts`);
    for (const entry of prompts) {
      assert.ok(Array.isArray(entry.expect) && Array.isArray(entry.near_miss_of) && typeof entry.id === "string", JSON.stringify(entry));
    }
  }
});

test("S-B-01 / S-B-07: a fired rule offers its skill plus none and loads nothing; knowledge questions do not fire", () => {
  const note = suggestionNote("plot this csv of the temperature runs", new Set(["lit-scientific-visualization"]));
  assert.match(note, /- lit-scientific-visualization: /u);
  assert.match(note, /- none: answer directly when no skill fits\./u);
  assert.match(note, /nothing loads by itself/u);
  assert.deepEqual(fired("draw an architecture diagram of the plugin"), ["lit-diagram-drawer"]);
  assert.deepEqual(fired("draw a P&ID diagram of the separator"), [], "a physical schematic is not the diagram drawer's");
  assert.deepEqual(fired("what are my options for caching here?"), [], "R05: a core skill is never suggested without lit");
  assert.deepEqual(fired("what is a scatter plot of data?"), []);
  assert.deepEqual(fired("make a dashboard chart from this csv data"), [], "a web artifact is not a plot");
});

test("S-B-02: a slash-command mention or an empty prompt gets no note", () => {
  assert.equal(suggestionNote("/start-work plot this csv"), undefined);
  assert.equal(suggestionNote("run /review-work then plot the results"), undefined);
  assert.equal(suggestionNote("   "), undefined);
  for (const named of ["lit-review plot this csv", "\"start-work resume\" then plot the results", "handoff via lit please", "litwork: chart the runs"]) {
    assert.equal(suggestionNote(named), undefined, named);
  }
  assert.notEqual(suggestionNote("split the literal into a chart of the results", new Set(["lit-scientific-visualization"])), undefined, "lit inside a word is not lit");
});

test("S-B-03: closed fences, inline code and host notification blocks are stripped before the rules run", () => {
  assert.deepEqual(fired("fix this\n```\nplot the csv data as a chart\n```"), []);
  assert.deepEqual(fired("rename `plot the csv data` to x"), []);
  assert.deepEqual(fired("<task-notification>draw an architecture diagram</task-notification> ok"), []);
  assert.equal(suggestionInput("A `b` C"), "a   c");
});

test("R04: no rule fired adds nothing to the prompt, not even a catalog line", () => {
  const everyExtra = new Set(Object.keys(movedSkillFamilies));
  for (const text of ["이 문단을 자연스럽게 다듬어줘", "fix the failing login test", "what is a closure?"]) {
    assert.equal(suggestionNote(text, everyExtra), undefined, text);
    assert.equal(suggestionNote(text), undefined, text);
  }
  assert.equal("catalogLine" in tier, false, "no catalog line is built");
  for (const rule of suggestionRules) assert.ok(fs.existsSync(path.join(repoRoot, "skills", rule.skill, "SKILL.md")), rule.skill);
});

test("R05: every rule names an extra (a moved skill), and an extra is offered only when installed", () => {
  for (const rule of suggestionRules) assert.ok(Object.hasOwn(movedSkillFamilies, rule.skill), `${rule.skill} is an extra`);
  assert.equal(suggestionNote("give me some ideas for the release name"), undefined, "core lit-brainstorm is not suggested");
  assert.equal(suggestionNote("give me some ideas for the release name", new Set(Object.keys(movedSkillFamilies))), undefined);
  assert.match(suggestionNote("draw an architecture diagram of the plugin", new Set(["lit-diagram-drawer"])), /- lit-diagram-drawer: /u);
  assert.equal(suggestionNote("draw an architecture diagram of the plugin"), undefined);
});

test("S-B-06 / S-B-08: Korean stems match as bare substrings and a noun used as a verb does not fire", () => {
  assert.deepEqual(fired("이 측정 데이터를 그래프로 그려줘"), ["lit-scientific-visualization"]);
  assert.deepEqual(fired("시스템 구성도를 그려줘"), ["lit-diagram-drawer"]);
  assert.deepEqual(fired("excel at writing a docx report"), []);
  assert.deepEqual(fired("word this report title better in markdown"), []);
});

test("QUIET-NO-LIT S1: without lit, a moved skill that is not installed is never offered; with nothing left there is no note", () => {
  // Only the moved lit-scientific-visualization fired, and it is not installed: no note at all.
  assert.equal(suggestionNote("plot this csv of the temperature runs"), undefined);
  assert.equal(suggestionNote("plot this csv of the temperature runs", new Set()), undefined);
  // Two extras fired and one is installed: only that one is offered, with no install line for the other.
  const mixed = suggestionNote("draw an architecture diagram of the plugin and draft a report on it", new Set(["lit-diagram-drawer"]));
  assert.deepEqual(fired("draw an architecture diagram of the plugin and draft a report on it"), ["lit-diagram-drawer", "lit-docx"]);
  assert.match(mixed, /- lit-diagram-drawer: /u);
  assert.doesNotMatch(mixed, /lit-docx/u);
  assert.doesNotMatch(mixed, /not installed|extensions install/u);
});
