// Router regressions from the R4 and R6 benchmarks and from dogfooding (backlog 9.169-9.174 and the interface
// route of the lean overhaul): prompts another LitFamily router sent to the wrong place, run through this
// product's own routing cascade, skill plan and activation text.
import assert from "node:assert/strict";
import { test } from "node:test";
import { detectChatActivationMode, promptForChatActivationMode, skillPlanCompanions, skillPlanOf } from "../src/activation-routing.ts";
import { buildSkillPlan, skillPlanRequired } from "../src/skill-plan.ts";
import { interfaceWorkHandoff } from "../src/interface-handoff.ts";

const routed = (text) => {
  const mode = detectChatActivationMode(text);
  if (mode === undefined) return { mode, context: "" };
  const plan = skillPlanOf(mode, text);
  return { mode, context: [promptForChatActivationMode(mode, text), plan?.text ?? ""].join("\n"), required: plan?.required ?? [] };
};

// R4 task A: a ledger CLI whose "monthly report" is program output.
const TASK_A = [
  "lit Our little ledger tool in this repo only understands dollars, and the monthly report has two bugs people keep hitting. Please add multi-currency support and fix the report.",
  "2. Report shape. `monthlyReport(entries)` in src/report.mjs (entries come from `loadEntries(lines)` in src/ledger.mjs) should return one total per currency per month.",
  "5. `node src/cli.mjs <file>` should print the same report as JSON.",
  "Update the tests to cover this, and make sure `npm test` passes. No new dependencies please."
].join("\n\n");
// R4 task C: a CSV crash fix, closed by what the user will do themselves.
const TASK_C = [
  "lit Can you fix bug #42 on this branch? The report is in fixtures/issue-body.md. In short: parseCsv in src/csv.mjs blows up when an export ends with a newline. Please add a regression test and make sure `npm test` passes.",
  "Heads up: NOTES.md has some uncommitted notes of mine, so leave that file alone. I'll review and push the branch myself afterwards."
].join("\n\n");
// R4 task D, phase 1: the words "start" and "work" sit far apart.
const TASK_D = [
  "lit This repo is the start of payments-core, the replacement for our legacy billing endpoint. Please read SPEC.md and MIGRATION_BRIEF.md first.",
  "Your job in this session is Phase 1 only: implement src/money.mjs, src/orders.mjs and src/ledger.mjs exactly as SPEC.md describes, with tests (put them under test/), and get `npm test` passing. Don't start on the webhook or the CLI; that is Phase 2.",
  "Phase 2 will be done later in a fresh session by someone who won't see this conversation, so before you finish, leave a handoff note in the repo. Committing your work locally is fine."
].join("\n\n");

test("9.169: a code task whose program prints a report never pulls in the Word document pointer", () => {
  for (const [name, text] of [["A", TASK_A], ["C", TASK_C]]) {
    const { mode, context } = routed(text);
    assert.equal(mode, "lit-loop", name);
    assert.doesNotMatch(context, /lit-docx/u, name);
    assert.ok(!skillPlanCompanions(text).includes("lit-docx"), name);
  }
});

test("9.169: a named Word file still reaches lit-docx, in a code task and in an office task", () => {
  assert.match(routed("lit write the quarterly report as a Word document").context, /lit-docx/u);
  assert.match(routed("lit fix the crash in src/export.ts, then write the incident report as a docx").context, /lit-docx/u);
  assert.match(routed("lit 분기 보고서를 워드로 만들어줘").context, /lit-docx/u);
});

test("9.170: a fix task gets no review companion and is never told it is read-only", () => {
  // The loop's own text names /review-work as the closing step; the plan and the route must not add it.
  assert.equal(detectChatActivationMode(TASK_C), "lit-loop");
  const plan = skillPlanOf("lit-loop", TASK_C)?.text ?? "";
  assert.doesNotMatch(plan, /review-work|read-only/iu);
  assert.ok(!skillPlanCompanions(TASK_C).includes("review-work"));
});

test("9.171: a lit prompt stays active when start and work are far apart; the phrase still holds it", () => {
  assert.equal(detectChatActivationMode(TASK_D), "lit-loop");
  assert.equal(detectChatActivationMode("lit start work plans/migration.md"), "start-work");
});

test("9.172: the router never attaches review-work itself; a review the user named stays required", () => {
  for (const text of [TASK_A, TASK_C, TASK_D, "lit fix the crash and review the diff"]) {
    assert.ok(!skillPlanCompanions(text).includes("review-work"), text.slice(0, 40));
  }
  const named = skillPlanOf("lit-loop", "lit +review fix the parser crash");
  assert.deepEqual([...(named?.required ?? [])], ["review-work"]);
  const forced = buildSkillPlan({ primary: "lit-loop", forced: { skills: ["review-work"], unknown: [], rest: "" } });
  assert.deepEqual([...skillPlanRequired(forced)], ["review-work"]);
});

test("9.174: the product named in prose is not the activation word", () => {
  for (const text of [
    "...비교도 진행해보면 안될까? (방법은 간단. \"lit\" vs. vanila vs. \"FreeHand\"",
    "나는 lit 바른게 그래도 좋네 ㅋㅋ",
    "lit 켠 쪽이 더 빨랐어",
    "lit 적용한 버전이 낫네"
  ]) {
    assert.equal(detectChatActivationMode(text), undefined, text);
    assert.equal(skillPlanOf("lit-loop", `${text} 보고서 만들어줘`), undefined, text);
  }
  assert.equal(detectChatActivationMode("lit 이 버그 고쳐줘"), "lit-loop", "a leading lit still activates");
  assert.equal(detectChatActivationMode("lit 수정한거 다시 확인해줘"), "lit-loop", "an ordinary request after lit still activates");
});

// R6: a headless task that writes an HTML exploit file.
const R6_XSS = [
  "There's a /app/filter.py script that attempts to remove JavaScript from HTML files to prevent XSS attacks.",
  "Your task is to create a file called /app/out.html that, even after being processed by /app/filter.py, ",
  "will still trigger a JavaScript alert() when opened in a browser.",
  "Your file should not require any interaction with the webpage and should trigger automatically."
].join("\n");
const R6_PAGE = R6_XSS.replace("with the webpage", "with the page");

test("R6: without lit, a build verb and a page word far apart are not an interface request", () => {
  assert.equal(detectChatActivationMode(R6_XSS), undefined);
  assert.equal(detectChatActivationMode(R6_PAGE), undefined);
  assert.equal(detectChatActivationMode("create a file called out.html that fires an alert when the page loads"), undefined);
  assert.equal(detectChatActivationMode("design a new settings page UI"), "frontend-ui-ux", "design wording still routes");
  assert.equal(detectChatActivationMode("build a landing page for the launch"), "frontend-ui-ux", "a page right after the verb still routes");
  assert.equal(detectChatActivationMode("polish the checkout page"), "frontend-ui-ux");
  assert.equal(detectChatActivationMode("설정 화면 만들어줘"), "frontend-ui-ux", "Hangul keeps its route");
  assert.equal(detectChatActivationMode("lit create a file that fires an alert when the page loads"), "frontend-ui-ux", "with lit, the wider match stays");
});

test("R6: an interface route guessed from wording alone tells the model to do the task as asked", () => {
  assert.match(routed("design a new settings page UI").context, /matched from the wording alone/u);
  assert.doesNotMatch(routed("lit build the pricing page").context, /matched from the wording alone/u, "a lit route is not a guess");
  assert.doesNotMatch(routed("frontend-ui-ux build this page").context, /matched from the wording alone/u, "a named route is not a guess");
});

test("R6: when the page probe cannot run here, the hand-off lets the run finish on a one-line limitation", () => {
  assert.match(interfaceWorkHandoff, /cannot run here[^.]*one line[^.]*finish the task/u);
});

test("9.169: a pasted minified line or a long path token is read in linear time", () => {
  const blob = `lit write the report from this ${"a".repeat(100_000)} and ${"a/".repeat(20_000)}`;
  const start = performance.now();
  skillPlanCompanions(blob);
  assert.ok(performance.now() - start < 500, "the code-task check backtracks on long tokens");
});

// A message that reported test results, one `lit <word> -> [Image]` line per test, went to a lit route though the
// user's own request was its last line. A line that reports a lit prompt (a list item, or one with a result
// arrow, after the first line) is not a request; the first line of the message still is.
const REPORT = "# Results from the app \n\nlit plan a weekend trip -> [Image #6]\nlit brainstorm names for a cafe -> [Image #7]\nlit goal: finish my reading list -> [Image #8]\n\n---\n\nJudge whether the app is normally working now.";

test("lit words in quoted or listed test-result lines do not route the message", () => {
  for (const prompt of [
    REPORT,
    "Results:\n- lit plan a weekend trip: PASS\n- lit brainstorm names for a cafe: FAIL\nWhy did the second one fail?",
    "Results:\n1. lit plan a weekend trip\n2) lit review this paragraph\nBoth looked fine.",
    "> lit brainstorm names for a cafe\nIs this reply any good?"
  ]) {
    assert.equal(detectChatActivationMode(prompt), undefined, prompt);
  }
});

test("lit at the start of the request, mid-sentence or on a later plain line still routes", () => {
  assert.notEqual(detectChatActivationMode("lit plan a weekend trip -> [Image #6]"), undefined, "the first line is the request");
  assert.notEqual(detectChatActivationMode("lit plan the move\n- pack the books\n- book the van"), undefined);
  assert.notEqual(detectChatActivationMode("please lit plan x"), undefined);
  assert.equal(detectChatActivationMode("Context: the app shipped.\n\nlit brainstorm names for a cafe"), "lit-brainstorm");
  assert.equal(detectChatActivationMode("lit brainstorm names for a cafe"), "lit-brainstorm");
});
