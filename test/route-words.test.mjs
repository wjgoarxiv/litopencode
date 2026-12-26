// Which words of a prompt pick a route: a route word counts as a word of its own, never as part of a path, a file name or
// another word, and reading a very long prompt stays quick.
import assert from "node:assert/strict";
import { test } from "node:test";
import { detectChatActivationMode } from "../src/index.ts";

// 9.200: a route word counts only as a word of its own; inside a path, file name, URL or a joined name it never picks a route.
test("route words inside paths, file names, URLs and joined names pick no route", () => {
  assert.equal(detectChatActivationMode("lit continue /x/2026-12-19-refactor-readme/RESUME.md"), "lit-loop");
  assert.equal(detectChatActivationMode("lit continue HANDOFF.md"), "lit-loop");
  assert.equal(detectChatActivationMode("refactor-oc2닫아줘"), undefined);
  assert.equal(detectChatActivationMode("lit fix docs/review-notes.md"), "lit-loop");
  for (const name of ["lit fix review-work.md", "lit fix docs/review-work.md", "lit fix docs/comprehend.md", "lit fix src/refactor.ts", "lit continue comprehend.md"]) {
    assert.equal(detectChatActivationMode(name), "lit-loop", name);
  }
  for (const inert of ["see /x/refactor-readme/a.md", "https://example.com/refactor/foo", "open refactor.md", "see refactor_notes"]) {
    assert.equal(detectChatActivationMode(inert), undefined, inert);
  }
  assert.equal(detectChatActivationMode("lit fix src/start-work.ts"), "lit-loop", "a file name is not the start-work word");
});

// 9.200 addition: ordinary compound words and slash-joined alternatives keep the route they had at HEAD (the last release); only names lose it.
test("compound words and slash alternatives keep their route; names never route", () => {
  const sameAsBefore = [
    ["lit code-review this PR", "lit-loop"], ["lit self-review my diff", "lit-loop"], ["lit re-plan this", "lit-loop"], ["lit 코드-리뷰 해줘", "lit-loop"],
    ["lit plan/review this", "lit-plan"], ["lit 리뷰/수정해줘", "lit-loop"], ["lit 계획/리뷰 해줘", "lit-loop"], ["lit research/review this", "lit-research"],
    ["lit review/plan this", "review-work"], ["lit review-work", "review-work"], ["lit review-plan x.md", "review-work"], ["lit plan.", "lit-plan"],
    ["lit plan: the thing", "lit-plan"], ["lit review해줘", "review-work"], ["lit goal, set it", "litgoal"], ["lit research the topic", "lit-research"],
    ["review-work plans/x.md", "review-work"], ["lit review my_review_notes", "review-work"], ["lit review https://x.y/review", "review-work"],
    ["lit fix docs/review", "lit-loop"], ["lit fix src/plan/index.ts", "lit-loop"], ["lit docs/review 해줘", "lit-loop"], ["lit fix plan-b.md", "lit-loop"],
    ["lit fix my_review_notes", "lit-loop"], ["lit fix https://x.y/review", "lit-loop"], ["plan-b.md", undefined]
  ];
  for (const [prompt, route] of sameAsBefore) assert.equal(detectChatActivationMode(prompt), route, prompt);
  // At HEAD these named files and paths picked a route; they are names now.
  const nowNames = ["lit plan-b.md fix", "lit plan/index.ts fix", "lit review-notes.md 고쳐줘", "lit plan/", "lit review/plan.md", "refactor-oc2"];
  const was = ["lit-plan", "lit-plan", "review-work", "lit-plan", "review-work", "refactor"];
  nowNames.forEach((prompt, index) => {
    assert.notEqual(detectChatActivationMode(prompt), was[index], prompt);
    assert.ok(["lit-loop", undefined].includes(detectChatActivationMode(prompt)), prompt);
  });
});

// One slash rule: in the token right after `lit`, a first part that is a route word stands when the token has no extension,
// no `://`, no backslash and no empty part. HEAD (last release) routes of the same prompts are the baseline.
test("a route word that opens the token after lit keeps its route through a slash list; extensions, URLs and empty parts do not", () => {
  const kept = [
    ["lit review/fix this", "review-work"], ["lit review/tidy this", "review-work"], ["lit plan/design this", "lit-plan"],
    ["lit research/notes this", "lit-research"], ["lit goal/setup now", "litgoal"]
  ];
  for (const [prompt, route] of kept) assert.equal(detectChatActivationMode(prompt), route, prompt);
  // These picked a route at HEAD (review-work, lit-plan) and name a path, a URL or an empty part now.
  for (const prompt of ["lit review/notes.md", "lit plan/x.md", "lit review/ this", "lit review//x this", "lit review\\fix this", "lit review://x"]) {
    assert.equal(detectChatActivationMode(prompt), "lit-loop", prompt);
  }
  // Elsewhere in the prompt the earlier rule stays.
  for (const prompt of ["lit fix docs/review", "lit fix src/plan/index.ts"]) assert.equal(detectChatActivationMode(prompt), "lit-loop", prompt);
});

// After review: a token of letters, digits and hyphens is an ordinary compound and keeps its HEAD (last release) route; a name is
// an extension, a slash, an underscore or a URL. The dot joins a name only before an ASCII letter, digit, `_` or `-`.
test("hyphen compounds, dots, parentheses and marked forms keep their HEAD route; only names lose it", () => {
  const head = [
    ["lit plan-only, no code: auth module", "lit-plan"], ["lit plan-first approach", "lit-plan"], ["lit plan-and-build this", "lit-plan"], ["lit plan-review this", "lit-plan"],
    ["lit review-only: no edits", "review-work"], ["lit review-and-fix this", "review-work"], ["lit research-heavy topic", "lit-research"],
    ["lit research-backed answer", "lit-research"], ["lit goal-driven fix", "litgoal"], ["lit plan-b", "lit-plan"], ["lit q3-plan", "lit-loop"],
    ["lit post-merge-review", "lit-loop"],
    ["lit review.고쳐줘", "review-work"], ["lit plan.고쳐줘", "lit-plan"], ["lit review.", "review-work"], ["lit... fix this", "lit-loop"],
    ["lit review(src/a.ts)", "review-work"], ["lit review:src/a.ts", "review-work"], ["lit plan(x)", "lit-plan"], ["lit plan:x", "lit-plan"],
    ["$lit review this", "review-work"], ["lit: review this", "review-work"], ["lit, review this", "review-work"], ["$lit plan-only", "lit-plan"],
    ["lit: plan-only", "lit-plan"], ["lit, plan-only", "lit-plan"], ["lit src/a.ts리뷰해줘", "lit-loop"], ["lit API/DB계획 세워줘", "lit-loop"],
    ["refactor.해줘", "refactor"], ["lit.고쳐줘", "lit-loop"]
  ];
  for (const [prompt, route] of head) assert.equal(detectChatActivationMode(prompt), route, prompt);
  // These named a file, a URL or an underscore name; they picked a route at HEAD and none now.
  const named = ["lit plan-b.md", "lit review_notes", "lit review-and-fix_x", "lit review.md", "lit review.fix", "lit plan.b", "$lit review.md", "lit fix docs/lit-plan", "lit fix https://x.y/lit-plan"];
  for (const prompt of named) assert.ok(["lit-loop", undefined].includes(detectChatActivationMode(prompt)), prompt);
  for (const prompt of ["lit fix docs/lit-plan", "lit fix https://x.y/lit-plan", "lit fix src/lit-review.ts"]) assert.equal(detectChatActivationMode(prompt), "lit-loop", prompt);
  for (const prompt of ["refactor.md", "a.refactor", "refactor-oc2", "lit refactor-oc2"]) assert.notEqual(detectChatActivationMode(prompt), "refactor", prompt);
});

// O3: one long token with many route words must not cost time quadratic in its length.
test("a very long token with many route words is read in a bounded time", () => {
  const paths = Array.from({ length: 4000 }, (_, index) => `lit/src/refactor/file${index}.ts`).join(",");
  const shapes = [paths, "refactor/".repeat(20000), "lit review/".repeat(1) + "lit-review/".repeat(8000), "lit-plan-".repeat(12000), `lit ${"review-".repeat(15000)}x`];
  for (const prompt of shapes) {
    const started = process.hrtime.bigint();
    detectChatActivationMode(prompt);
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    assert.ok(ms < 1500, `${prompt.slice(0, 30)}... took ${ms.toFixed(0)} ms`);
  }
});

// Another product's review found these; they already hold here (HEAD routes are the baseline), so the test only pins them.
test("long punctuation runs and bracketed route words behave as at HEAD", () => {
  for (const [prompt, route] of [["lit review,src/a.ts", "review-work"], ["lit [review](src/a.ts)", "review-work"], ["lit [plan](x)", "lit-plan"], ["lit (review) this", "review-work"], ["lit <review> x", "review-work"], ["lit review;x", "review-work"], ["lit review!x", "review-work"], ["lit review=x", "review-work"]]) {
    assert.equal(detectChatActivationMode(prompt), route, prompt);
  }
  for (const prompt of [".".repeat(20000), `lit ${".".repeat(20000)}`, `lit review${".".repeat(20000)}`, `lit ${",".repeat(20000)}`, `lit ${".,;:!?".repeat(4000)}`, `lit ${"[review](x)".repeat(2000)}`, `lit.${"lit.".repeat(5000)}`, `refactor${".".repeat(20000)}`, `lit now ${".".repeat(20000)}`, `lit adhd ${"!".repeat(60000)}x`]) {
    const started = process.hrtime.bigint();
    detectChatActivationMode(prompt);
    assert.ok(Number(process.hrtime.bigint() - started) / 1e6 < 500, `${prompt.slice(0, 20)}...`);
  }
});
