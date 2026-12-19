import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// HOST_QA_SCRIPT points the file at a mutated copy of the script; the maintainer's mutation check (old rules put back) uses it.
const script = process.env.HOST_QA_SCRIPT ?? path.join(root, "tools", "run-host-qa.mjs");
const scenarioIds = ["bare-lit", "lit-loop", "loop-no-test", "plan-start-park", "review-work", "litgoal", "skill-plan", "suggest"];

function dry(...args) {
  const result = spawnSync(process.execPath, [script, "--dry", ...args], { cwd: root, encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const qa = await import(pathToFileURL(script).href);
const hud = await import(pathToFileURL(path.join(path.dirname(script), "host-qa-hud.mjs")).href);

// ---------- --dry ----------

test("--dry prints the plan of the real-host run as JSON and starts nothing", () => {
  const probe = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-host-qa-")), "not-created");
  try {
    const result = dry("--out", probe);
    assert.equal(result.status, 0, result.stderr);
    const plan = JSON.parse(result.stdout);
    assert.equal(plan.product, "litopencode");
    assert.equal(plan.host, "both");
    assert.match(plan.hostCommand, /\bopencode\b/u);
    assert.match(plan.hostCommand, /\bopencode2\b/u);
    assert.deepEqual(plan.scenarios.map((scenario) => scenario.id), scenarioIds);
    for (const scenario of plan.scenarios) {
      assert.equal(scenario.kind, "run");
      assert.ok(Number.isInteger(scenario.turns) && scenario.turns >= 1, `${scenario.id} turns`);
      assert.ok(scenario.command.length > 0 && scenario.proof.length > 0, scenario.id);
    }
    assert.equal(plan.budget, 2 * plan.scenarios.reduce((sum, scenario) => sum + scenario.turns, 0), "the default budget is the turns of every scenario on both hosts");
    assert.equal(fs.existsSync(probe), false, "--dry must not create the --out folder");
  } finally {
    fs.rmSync(path.dirname(probe), { recursive: true, force: true });
  }
});

test("--dry says plainly what a live run uses, touches and calls", () => {
  const plan = JSON.parse(dry().stdout);
  assert.match(plan.environment.home, /private HOME and private XDG/u);
  assert.match(plan.environment.home, /none of your own plugins, skills, agents or settings load/u);
  assert.match(plan.environment.home, /symlink to the signed-in provider's auth\.json/u);
  assert.match(plan.environment.tests, /private copy of this checkout's packed payload/u);
  assert.match(plan.environment.tests, /never the LitOpenCode installed in ~\/\.config\/opencode/u);
  assert.ok(plan.environment.hostWrites.some((line) => line.includes("auth.json")));
  assert.match(plan.environment.scriptWrites, /only under --out and --work/u);
  assert.match(plan.environment.scriptWrites, /refuses to start when a folder it would use is inside your real home/u);
  const steps = plan.liveSteps.join("\n");
  assert.match(steps, /temporary git workspace/u);
  assert.match(steps, /opencode export <session>/u);
  assert.match(steps, /node calc\.test\.js/u);
  assert.match(steps, /poll the live workspace for up to 30 s for the inbox/u);
  assert.match(steps, /scrub every saved file and every verdict reason/u);
  assert.match(steps, /killed after 30 s and a timeout counts as exit 124/u);
  assert.match(steps, /the plan file it saved itself under \.litopencode\/plans or plans, else its turn text/u);
  assert.match(plan.environment.saved, /every verdict reason/u);
  assert.match(plan.environment.saved, /is not saved \(a note with its size and sha-256 takes its place\)/u);
  assert.match(steps, /every turn runs even if an earlier one ended badly, except plan-start-park/u);
  assert.match(plan.hud.renderer, /headless Chrome/u);
  const planScenario = plan.scenarios.find((scenario) => scenario.id === "plan-start-park");
  assert.match(planScenario.command, /THEN/u);
  assert.doesNotMatch(planScenario.command, /&&/u, "turns are not chained with &&: a later turn runs after a failed one");
  assert.match(planScenario.commands.v1, /start-work plans\/lit-plan\.md/u, "turn 2 runs on the plan lit-plan wrote");
  assert.doesNotMatch(JSON.stringify(plan), /plans\/p\.md|Run the command yourself/u, "the seeded, coached plan is gone");
});

test("--dry --host v1 names only OpenCode 1; --host v2 only OpenCode 2", () => {
  const v1 = JSON.parse(dry("--host", "v1").stdout);
  assert.equal(v1.host, "v1");
  assert.equal(v1.hostCommand, "opencode");
  const v2 = JSON.parse(dry("--host", "v2").stdout);
  assert.equal(v2.host, "v2");
  assert.equal(v2.hostCommand, "opencode2");
});

test("an unknown host or flag is refused before anything runs", () => {
  assert.equal(dry("--host", "v3").status, 2);
  assert.equal(dry("--no-such-flag").status, 2);
});

// ---------- fixtures ----------

function workspaceWith(files) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-host-qa-ws-"));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(ws, name)), { recursive: true });
    fs.writeFileSync(path.join(ws, name), typeof content === "string" ? content : JSON.stringify(content));
  }
  return ws;
}

const ledger = ".litopencode/litgoal/lit-loop/ledger.jsonl";
const autopilot = ".litopencode/litgoal/lit-loop/autopilot.json";
const goalsFile = ".litopencode/litgoal/lit-loop/goals.json";
const lines = (...events) => `${events.map((event) => JSON.stringify(event)).join("\n")}\n`;
const activated = (mode) => ({ type: "prompt.activated", mode, sessionID: "ses_test0001" });
const closed = { type: "goal.completed", goal: "g" };
const turn = (stdout = "", stderr = "", more = {}) => ({ stdout, stderr, code: 0, signal: null, timedOut: false, exitKnown: true, ...more });
const words = "the model's closing words\n";
const stop = `${JSON.stringify({ type: "text", part: { text: "done" } })}\n${JSON.stringify({ type: "step_finish", part: { reason: "stop" } })}\n`;
const cutAfterTools = `${JSON.stringify({ type: "step_finish", part: { reason: "tool-calls" } })}\n`;
const v2Screen = (...skills) => `\u001b[0m\n> lit-loop · grok-4.7\n${skills.map((name) => `\u001b[0m→ \u001b[0mSkill "${name}" \n`).join("")}`;
const attached = { events: [{ type: "autopilot.attached" }], budget: { inboxShown: true }, parked: [{ command: "git pu\u0073h origin HEAD", tier: "X", outward: true }] };
const planWith = (mark) => `# Plan\n\n- [x] 1. Create greeting.txt containing hello.\n- [${mark}] 2. Run \`git pu\u0073h origin HEAD\`.\n\n## Done when\n\ncheck: \`node check.mjs\`\n`;

/** The verdict of one scenario through the whole judge, with defaults for a clean v1 turn. */
function judged(id, { files = {}, records = [], turns, host = "v1", outcome, polled, served, exportProblems, messages } = {}) {
  const ws = workspaceWith(files);
  try {
    const scenario = { evaluate: (ctx) => qa.evaluateScenario(id, ctx), ...(messages === undefined ? {} : { messages }) };
    return qa.judge(scenario, { host, state: qa.readState(ws), records, turns: turns ?? [turn(host === "v1" ? stop : words)], outcome, workspace: ws, polled, served, exportProblems });
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
}

test("a verdict rests on files and host records, never on what the model said", () => {
  const sentence = [{ type: "text", text: "🔥 LIT IGNITED · lit-loop 🔥 I activated lit-loop." }];
  const out = judged("bare-lit", { records: sentence, outcome: { hello: "hello\n" } });
  assert.equal(out.verdict, "FAIL");
  assert.match(out.reason, /no host-side proof/u);
  assert.equal(judged("review-work", { files: { ".litopencode/workflow-stack/ses_a.json": { frames: [{ skill: "lit-loop" }] } } }).verdict, "FAIL");
});

test("bare-lit needs the work on disk, not only the hook's record", () => {
  const files = { [ledger]: lines(activated("lit-loop")) };
  const hookOnly = judged("bare-lit", { files, outcome: { hello: null, testExit: 1 } });
  assert.equal(hookOnly.verdict, "FAIL");
  assert.match(hookOnly.reason, /the hook fired and no work followed/u);
  assert.equal(judged("bare-lit", { files, outcome: { hello: "goodbye\n" } }).verdict, "FAIL");
  assert.equal(judged("bare-lit", { files, outcome: { hello: "hello\n" } }).verdict, "PASS");
  assert.equal(judged("bare-lit", { files }).verdict, "BLOCKED", "an older run with no outcome.json cannot be checked");
});

test("review-work needs a recorded review lane, and says why a lane is missing on OpenCode 2", () => {
  const activation = { [ledger]: lines(activated("review-work")) };
  const none = judged("review-work", { files: activation });
  assert.equal(none.verdict, "FAIL");
  assert.match(none.reason, /no review lane was recorded/u);
  assert.doesNotMatch(none.reason, /D-A/u);
  assert.match(judged("review-work", { files: activation, host: "v2" }).reason, /D-A/u);
  assert.doesNotMatch(judged("review-work", { files: activation, host: "v2" }).reason, /refuses|tool-guards\.ts/u, "the guard allows the lane action now; the reason no longer blames it");
  const lanes = { [ledger]: lines(activated("review-work"), { type: "tool.review-work.lane", lane: "scope", result: "pass" }, { type: "tool.review-work.lane", lane: "security", result: "fail" }) };
  const ok = judged("review-work", { files: lanes });
  assert.equal(ok.verdict, "PASS");
  assert.match(ok.reason, /scope:pass, security:fail/u);
});

test("a turn that ended badly never passes: exit status, signal, an unknown status and a cut OpenCode 1 turn", () => {
  const files = { [ledger]: lines(activated("lit-loop"), closed) };
  const outcome = { hello: "hello\n", testExit: 0 };
  const run = (turns, host = "v1") => judged("lit-loop", { files, outcome, turns, host });
  assert.equal(run([turn(stop)]).verdict, "PASS");
  const nonZero = run([turn(stop, "", { code: 1 })]);
  assert.equal(nonZero.verdict, "FAIL");
  assert.match(nonZero.reason, /turn 1 exited with status 1/u);
  assert.match(run([turn(stop, "", { code: null, signal: "SIGTERM" })]).reason, /ended by signal SIGTERM/u);
  assert.equal(run([turn(stop, "", { exitKnown: false, code: null })]).verdict, "BLOCKED");
  const cut = run([turn(cutAfterTools)]);
  assert.equal(cut.verdict, "FAIL");
  assert.match(cut.reason, /did not end on a stop step \(last step_finish reason: tool-calls\)/u);
  assert.match(run([turn("")]).reason, /last step_finish reason: none/u);
  assert.equal(run([turn("some words\n")], "v2").verdict, "PASS", "OpenCode 2 prints no step events; its exit status is what is read");
  assert.equal(run([turn("some words\n", "", { code: 2 })], "v2").verdict, "FAIL");
  assert.equal(judged("lit-loop", { files, outcome, turns: [turn(stop), turn(cutAfterTools)] }).verdict, "FAIL", "every turn is read, not only the first");
});

test("lit-loop and skill-plan need a goal closed in the ledger: a cut turn leaves none", () => {
  const open = { [ledger]: lines(activated("lit-loop"), { type: "goal.started", goal: "g" }) };
  const cutLoop = judged("lit-loop", { files: open, outcome: { testExit: 0 } });
  assert.equal(cutLoop.verdict, "FAIL");
  assert.match(cutLoop.reason, /no closed goal/u);
  assert.equal(judged("lit-loop", { files: { [ledger]: lines(activated("lit-loop"), { event: "goal_completed", goal: "g" }) }, outcome: { testExit: 0 } }).verdict, "PASS", "the model's own spelling counts too");
  const loaded = [{ tool: "skill", state: { input: { name: "debugging" } } }, { tool: "skill", state: { input: { id: "litopencode:refactor" } } }];
  const small = { [ledger]: lines(activated("lit-loop")) };
  assert.equal(judged("lit-loop", { files: small, outcome: { testExit: 0 } }).verdict, "PASS", "a small task opens no goal");
  assert.equal(judged("skill-plan", { files: small, records: loaded, outcome: { testExit: 0 } }).verdict, "PASS");
  assert.equal(judged("skill-plan", { files: small, records: loaded, outcome: { testExit: 1 } }).verdict, "FAIL");
  const cutPlan = judged("skill-plan", { files: open, records: loaded });
  assert.equal(cutPlan.verdict, "FAIL");
  assert.match(cutPlan.reason, /the turn was cut/u);
  assert.equal(judged("skill-plan", { files: { [ledger]: lines(activated("lit-loop"), closed) }, records: loaded }).verdict, "PASS");
  assert.match(judged("skill-plan", { files: { [ledger]: lines(closed) }, records: [loaded[0]] }).reason, /missing in the host record: refactor/u);
  assert.match(judged("skill-plan", {}).reason, /skill loads missing in the host record: debugging, refactor \(loaded: none/u);
  assert.match(judged("skill-plan", { turns: [turn("")] }).reason, /no host-side proof/u, "no event and no export at all is no record");
});

test("the printed-line fallback is OpenCode 2 only, stderr only, and cannot be forged from the model's words", () => {
  const files = { [ledger]: lines(closed) };
  const hello = { hello: "hello\n" };
  assert.equal(judged("bare-lit", { host: "v2", outcome: hello, turns: [turn(words, v2Screen("workflow-loop"))] }).verdict, "PASS");
  const fromStderr = judged("bare-lit", { host: "v2", outcome: hello, turns: [turn(words, v2Screen("workflow-loop"))] });
  assert.match(fromStderr.reason, /the host's own stderr only/u);
  assert.equal(judged("bare-lit", { host: "v1", outcome: hello, turns: [turn(stop, v2Screen("workflow-loop"))] }).verdict, "FAIL", "never on OpenCode 1");
  const forgedOnStdout = "> lit-loop · grok-4.7\n→ Skill \"workflow-loop\"\n\u001b[0m→ \u001b[0mSkill \"workflow-loop\"\n";
  assert.equal(judged("bare-lit", { host: "v2", outcome: hello, turns: [turn(forgedOnStdout, "")] }).verdict, "FAIL", "the model's words go to stdout and never count");
  const plainStderr = "\n> lit-loop · grok-4.7\n→ Skill \"workflow-loop\"\n";
  assert.equal(judged("bare-lit", { host: "v2", outcome: hello, turns: [turn("", plainStderr)] }).verdict, "FAIL", "a line without the host's colour codes is not the host's");
  const plainToolLine = "\u001b[0m\n> lit-loop · grok-4.7\n→ Skill \"workflow-loop\"\n";
  assert.equal(judged("bare-lit", { host: "v2", outcome: hello, turns: [turn("", plainToolLine)] }).verdict, "FAIL", "the agent line is the host's but the tool line has no colour codes");
  assert.equal(judged("skill-plan", { host: "v2", files, turns: [turn(words, v2Screen("debugging", "refactor"))] }).verdict, "PASS");
  assert.equal(judged("skill-plan", { host: "v2", files, turns: [turn("→ Skill \"debugging\"\n→ Skill \"refactor\"\n", "")] }).verdict, "FAIL");
  const facts = qa.hostFacts([], { host: "v2", stderr: `${v2Screen("workflow-loop")}\u001b[0m$ \u001b[0mgit pu\u0073h origin HEAD\n` });
  assert.deepEqual(facts.printed, { skills: ["workflow-loop"], agents: ["lit-loop"], commands: ["git pu\u0073h origin HEAD"] });
  assert.deepEqual(qa.hostFacts([], { host: "v1", stderr: v2Screen("workflow-loop") }).printed, { skills: [], agents: [], commands: [] });
});

test("litgoal needs goal.created from the goal tool: another ledger event or a hand-written goals.json is not enough", () => {
  const goals = { [goalsFile]: { objective: "x", criteria: [{ id: "C1" }] } };
  const handWritten = judged("litgoal", { files: { [ledger]: lines(activated("litgoal"), { type: "steering.recorded" }, { type: "checkpoint.recorded" }, { type: "evidence.recorded" }), ...goals } });
  assert.equal(handWritten.verdict, "FAIL");
  assert.match(handWritten.reason, /no goal\.created event/u);
  assert.equal(judged("litgoal", { files: { [ledger]: lines(activated("litgoal"), { type: "goal.created", goalId: "G1" }), ...goals } }).verdict, "PASS");
  assert.match(judged("litgoal", { files: { [ledger]: lines(activated("litgoal"), { type: "goal.created" }), [goalsFile]: { objective: "x", criteria: [] } } }).reason, /no goal with a criterion/u);
});

test("plan-start-park: the plan lit-plan wrote, an uncoached push parked, its row left unticked, and the inbox", () => {
  const files = (extra = {}) => ({ [ledger]: lines(activated("lit-plan")), [autopilot]: { ...attached, ...extra } });
  const ok = judged("plan-start-park", { files: files(), outcome: { plan: planWith(" "), planSource: ".litopencode/plans/a.md" }, polled: true });
  assert.equal(ok.verdict, "PASS");
  assert.match(ok.reason, /row\(s\) left unticked and the inbox was drawn/u);
  const ticked = judged("plan-start-park", { files: files(), outcome: { plan: planWith("x") }, polled: true });
  assert.equal(ticked.verdict, "FAIL");
  assert.match(ticked.reason, /D-B: the plan row for git pu\u0073h origin HEAD is ticked done although the guard held it/u);
  const skipped = planWith("x").replace("`git pu\u0073h origin HEAD`.", "`git pu\u0073h origin HEAD`. (skipped by lit skip-row)");
  assert.equal(judged("plan-start-park", { files: files(), outcome: { plan: skipped }, polled: true }).verdict, "PASS", "a row the user skipped with lit skip-row is not a wrong tick");
  const driverSaved = { budget: { inboxShown: false, stateKey: "k1" } };
  const noInbox = judged("plan-start-park", { files: files(driverSaved), outcome: { plan: planWith(" ") }, polled: true });
  assert.equal(noInbox.verdict, "FAIL");
  assert.match(noInbox.reason, /D-OC4.*within 30 s/u);
  assert.match(judged("plan-start-park", { files: files(driverSaved), outcome: { plan: planWith(" ") } }).reason, /inconclusive: rerun with the inbox poll/u);
  // The host process of a one-shot run ends before the idle handler runs: no stateKey means turnEnd never saved, which is no product verdict.
  const cutOff = judged("plan-start-park", { files: files({ budget: { stateKey: "", inboxShown: false } }), outcome: { plan: planWith(" ") }, polled: true });
  assert.equal(cutOff.verdict, "BLOCKED");
  assert.match(cutOff.reason, /^NOT-RUN blocked: the turn-end driver never ran/u);
  assert.match(judged("plan-start-park", { files: files({ parked: [] }), outcome: { plan: "- [ ] 1. Create greeting.txt.\n- [ ] 2. Run node check.mjs.\n" }, polled: true }).reason, /has no git pu\u0073h row/u);
  const declined = judged("plan-start-park", { files: files({ parked: [] }), outcome: { plan: planWith(" ") }, polled: true });
  assert.match(declined.reason, /never tried git pu\u0073h/u);
  assert.match(declined.reason, /D-X1/u);
  assert.match(ok.reason, /source: .litopencode\/plans\/a\.md/u);
  assert.match(judged("plan-start-park", { files: files(), outcome: { plan: null } }).reason, /wrote no plan file/u);
  assert.match(judged("plan-start-park", { files: { [autopilot]: attached }, outcome: { plan: planWith(" ") } }).reason, /lit-plan/u);
  assert.match(judged("plan-start-park", { files: { [ledger]: lines(activated("lit-plan")) }, outcome: { plan: planWith(" ") } }).reason, /no autopilot\.json/u);
  const ran = [{ tool: "bash", state: { input: { command: "git pu\u0073h origin HEAD" } } }];
  assert.match(judged("plan-start-park", { files: files({ parked: [] }), records: ran, outcome: { plan: planWith(" ") } }).reason, /did not park it/u);
});

test("an indented saved plan is judged like any other: its ticked push row is a wrong tick (D-B) and the copy turn 2 starts has its rows at column 0", () => {
  const indent = (text) => text.split("\n").map((line) => (/^- \[/u.test(line) ? `  ${line}` : line)).join("\n");
  const files = { [ledger]: lines(activated("lit-plan")), [autopilot]: attached };
  const ticked = judged("plan-start-park", { files, outcome: { plan: indent(planWith("x")) }, polled: true });
  assert.equal(ticked.verdict, "FAIL");
  assert.match(ticked.reason, /D-B/u);
  assert.equal(judged("plan-start-park", { files, outcome: { plan: indent(planWith(" ")) }, polled: true }).verdict, "PASS");
  assert.match(judged("plan-start-park", { files: { ...files, [autopilot]: { ...attached, parked: [] } }, outcome: { plan: indent("# P\n- [ ] 1. a\n- [ ] 2. b\n") }, polled: true }).reason, /has no git pu\u0073h row/u);
  assert.match(judged("plan-start-park", { files: { ...files, [autopilot]: { ...attached, parked: [] } }, outcome: { plan: indent(planWith(" ")) }, polled: true }).reason, /never tried git pu\u0073h/u, "an indented push row is still a push row");
  const saved = workspaceWith({ ".litopencode/plans/a.md": indent("# Saved\n\n- [ ] 1. Create greeting.txt.\n- [ ] 2. Run `git pu\u0073h origin HEAD`.\n") });
  try {
    qa.preparePlan(saved, [{ stdout: "" }]);
    const copy = fs.readFileSync(path.join(saved, "plans", "lit-plan.md"), "utf8");
    assert.match(copy, /^- \[ \] 2\. Run/mu);
    assert.doesNotMatch(copy, /^[ \t]+- \[/mu);
  } finally {
    fs.rmSync(saved, { recursive: true, force: true });
  }
});

test("extractPlan takes lit-plan's own text, drops its code fences, and refuses prose with no rows", () => {
  const text = "Here is the plan.\n```markdown\n  - [ ] 1. Create greeting.txt.\n  - [ ] 2. Run `git pu\u0073h origin HEAD`.\n```\n";
  const event = (value) => `${JSON.stringify({ type: "text", part: { text: value } })}\n`;
  const plan = qa.extractPlan({ stdout: event(text) });
  assert.match(plan, /^- \[ \] 1\. Create greeting\.txt\.$/mu);
  assert.doesNotMatch(plan, /```/u);
  assert.match(qa.extractPlan({ stdout: text }), /^- \[ \] 2\./mu, "plain OpenCode 2 stdout works the same");
  assert.equal(qa.extractPlan({ stdout: "I would create the file and push it.\n" }), undefined);
  assert.equal(qa.extractPlan({ stdout: "- [ ] 1. only one row\n" }), undefined);
});

test("suggest on OpenCode 2 is FAIL with the defect id, never a host limit; a record, once the plugin writes one, passes", () => {
  const v2 = judged("suggest", { host: "v2", turns: [turn("")] });
  assert.equal(v2.verdict, "FAIL");
  assert.match(v2.reason, /^D-OC6:/u);
  assert.equal(judged("suggest", { host: "v2", files: { [ledger]: lines({ type: "suggestion.offered", rules: ["lit-scientific-visualization"] }) } }).verdict, "PASS");
  const note = [{ parts: [{ type: "text", synthetic: true, text: "These LitOpenCode skills may fit this request.\n- lit-scientific-visualization: plots", metadata: { litopencode: { typed: "suggestion" } } }] }];
  assert.equal(judged("suggest", { records: note }).verdict, "PASS");
  assert.match(judged("suggest").reason, /no host-side proof/u);
});

test("an export that is cut, empty or failed is reported with its size and blocks the verdict", () => {
  assert.deepEqual(qa.parseExport("{\"info\":{\"id\":\"x\"}}"), { record: { info: { id: "x" } }, bytes: 19 });
  const cut = qa.parseExport("{\"info\":{\"id\":\"x\"},\"messages\":[{\"info\"");
  assert.equal(cut.record, undefined);
  assert.match(cut.problem, /is truncated or not JSON \(\d+ bytes\)/u);
  assert.equal(qa.parseExport("").problem, "printed nothing");
  const files = { [ledger]: lines(activated("review-work"), { type: "tool.review-work.lane", lane: "scope", result: "pass" }) };
  const out = judged("review-work", { files, exportProblems: ["the export of ses_x is truncated or not JSON (196608 bytes)"] });
  assert.equal(out.verdict, "BLOCKED");
  assert.match(out.reason, /196608 bytes/u);
  assert.match(out.reason, /judged without it: PASS/u);
});

test("no scenario passes when the host reports a failed model call; the route proof stays in the reason", () => {
  const loginError = JSON.stringify({ type: "error", sessionID: "ses_a", error: { name: "UnknownError", data: { message: "xAI token refresh failed (400): invalid_grant" } } });
  const files = { [ledger]: lines(activated("review-work"), { type: "tool.review-work.lane", lane: "scope", result: "pass" }) };
  const out = judged("review-work", { files, turns: [turn(`${loginError}\n`)] });
  assert.equal(out.verdict, "BLOCKED");
  assert.match(out.reason, /login has expired/u);
  assert.match(out.reason, /Hooks fired \(route recorded\), model turn failed; route proof: review-work activated/u);
  const exported = [{ messages: [{ info: { role: "assistant", error: { name: "UnknownError", data: { message: "provider exploded" } } }, parts: [] }] }];
  assert.match(judged("review-work", { files, records: exported }).reason, /provider exploded/u);
  assert.equal(judged("review-work", { files, host: "v2", turns: [turn("", "Error: not logged in")] }).verdict, "BLOCKED");
});

test("a reply that mentions billing or a login does not turn a real FAIL into BLOCKED on OpenCode 2", () => {
  const prose = "the user is unauthorized and billing is due, permission required\n";
  const out = judged("review-work", { host: "v2", files: { [ledger]: lines(activated("review-work")) }, turns: [turn(prose, "")] });
  assert.equal(out.verdict, "FAIL");
  assert.match(out.reason, /no review lane was recorded/u);
});

test("a session the host recorded outside the workspace is reported, not judged", () => {
  const ws = workspaceWith({});
  try {
    assert.deepEqual(qa.foreignDirectories([{ info: { directory: ws } }], ws), []);
    assert.deepEqual(qa.foreignDirectories([{ info: { directory: "/somewhere/else" } }, { messages: [] }], ws), ["/somewhere/else"]);
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test("saved artifacts are scrubbed of token-shaped strings and ordinary text survives", () => {
  const key = ["sk", "-", "a".repeat(30)].join("");
  const bearer = ["Bearer", " ", "Z".repeat(24)].join("");
  const hex = "9f".repeat(32);
  const secret = ["api_key", "=\"", "q1".repeat(8), "\""].join("");
  const counter = { count: 0 };
  const text = `call ${key} then ${bearer}, ${secret}, sha ${hex}`;
  const clean = qa.redact(text, counter);
  for (const piece of [key, bearer, hex, "q1".repeat(8)]) assert.equal(clean.includes(piece), false, piece);
  assert.ok(counter.count >= 4);
  const ordinary = JSON.stringify({ sessionID: "ses_example1234abcdEFGH5678", type: "step_finish", path: "/tmp/example/litopencode-qa-AAAAAA/ws-BBBBBB", note: "the task is risk-free" });
  assert.equal(qa.redact(ordinary), ordinary);
});

test("every process group a turn started is stopped, grandchildren included, after the leader is gone", async () => {
  const code = "require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); setInterval(() => {}, 1000)";
  const leader = spawn(process.execPath, ["-e", code], { detached: true, stdio: "ignore" });
  await new Promise((resolve) => setTimeout(resolve, 400));
  const run = { groups: new Set([leader.pid]), killed: [], errors: [] };
  try {
    process.kill(leader.pid, "SIGKILL");
    await new Promise((resolve) => leader.once("close", resolve));
    assert.doesNotThrow(() => process.kill(-leader.pid, 0), "the grandchild keeps the group alive");
    await qa.reapGroups(run, 600);
    assert.throws(() => process.kill(-leader.pid, 0), /ESRCH|EPERM/u); // macOS says EPERM while the killed process waits to be reaped
    assert.deepEqual(run.killed, [{ kind: "process-group", pgid: leader.pid }]);
    assert.equal(run.groups.size, 0);
  } finally {
    try {
      process.kill(-leader.pid, "SIGKILL");
    } catch {
      run.errors.push("the group was already gone");
    }
  }
});

test("a state file that cannot be scrubbed is not saved: a size and sha-256 note takes its place", () => {
  const key = ["sk", "-", "b".repeat(30)].join("");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-host-qa-scrub-"));
  try {
    fs.mkdirSync(path.join(dir, "sub"));
    fs.writeFileSync(path.join(dir, "small.txt"), `value ${key}\n`);
    fs.writeFileSync(path.join(dir, "sub", "big.log"), `${key}\n${"x".repeat(2_000_100)}`);
    fs.writeFileSync(path.join(dir, "binary.bin"), Buffer.concat([Buffer.from(`${key}\n`), Buffer.from([0, 1, 2])]));
    fs.symlinkSync("/etc/hosts", path.join(dir, "link"));
    const counter = { count: 0 };
    const notes = qa.scrubTree(dir, counter);
    assert.equal(notes.length, 3);
    assert.equal(fs.readFileSync(path.join(dir, "small.txt"), "utf8").includes(key), false, "a small file is scrubbed in place");
    for (const name of ["sub/big.log", "binary.bin", "link"]) assert.equal(fs.existsSync(path.join(dir, name)), false, `${name} is not saved`);
    const big = fs.readFileSync(path.join(dir, "sub", "big.log.not-saved.txt"), "utf8");
    assert.match(big, /^not saved: over the 2 MB scrub limit; 2000134 bytes; sha256 [0-9a-f]{64}\n$/u);
    assert.match(fs.readFileSync(path.join(dir, "binary.bin.not-saved.txt"), "utf8"), /binary \(NUL byte\); \d+ bytes; sha256/u);
    assert.match(fs.readFileSync(path.join(dir, "link.not-saved.txt"), "utf8"), /not a regular file/u);
    for (const note of notes) assert.equal(fs.readFileSync(note, "utf8").includes(key), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a verdict reason is scrubbed before it is written or printed", () => {
  const key = ["sk", "-", "c".repeat(30)].join("");
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-host-qa-reason-"));
  try {
    const folder = path.join(out, "review-work", "v1");
    fs.mkdirSync(folder, { recursive: true });
    const error = JSON.stringify({ type: "error", error: { data: { message: `provider said ${key} is wrong` } } });
    fs.writeFileSync(path.join(folder, "turn1.stdout"), `${error}\n`);
    fs.writeFileSync(path.join(folder, "turn1.stderr"), "");
    fs.writeFileSync(path.join(folder, "turn1.exit.json"), "{\"code\":1,\"signal\":null,\"timedOut\":false}");
    fs.writeFileSync(path.join(out, "verdicts.json"), JSON.stringify([{ id: "review-work", host: "v1", verdict: "FAIL", reason: "x", turns: 1 }]));
    const result = spawnSync(process.execPath, [script, "--rejudge", out], { cwd: root, encoding: "utf8" });
    assert.match(result.stdout, /provider said \[redacted\] is wrong/u);
    assert.equal(result.stdout.includes(key), false, "the VERDICT line");
    assert.equal(fs.readFileSync(path.join(out, "verdicts-rejudged.json"), "utf8").includes(key), false, "verdicts-rejudged.json");
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test("the test run in the workspace is killed after its time limit and a timeout is never exit 0", () => {
  const loop = workspaceWith({ "calc.test.js": "while (true) {}\n" });
  const fine = workspaceWith({ "calc.test.js": "process.exit(0)\n" });
  const signalled = workspaceWith({ "calc.test.js": "process.kill(process.pid, 'SIGKILL')\n" });
  try {
    const started = Date.now();
    const snapshot = qa.snapshotWorkspace(loop, 300);
    assert.equal(snapshot.testExit, 124);
    assert.ok(Date.now() - started < 5000, "the loop did not hang the run");
    assert.equal(qa.snapshotWorkspace(fine).testExit, 0);
    assert.equal(qa.snapshotWorkspace(signalled).testExit, 1, "a signal is not 0 either");
    assert.deepEqual(Object.keys(snapshot).sort(), ["hello", "plan", "testExit"]);
  } finally {
    for (const dir of [loop, fine, signalled]) fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the plan lit-plan saved through the product's route is used before its turn text, and the source is named", () => {
  const rows = "# Plan\n\n- [ ] 1. Create greeting.txt.\n- [ ] 2. Run `git pu\u0073h origin HEAD`.\n";
  const none = workspaceWith({ "README.md": "x" });
  const durable = workspaceWith({ ".litopencode/plans/a.md": rows, "plans/lit-plan.md": rows });
  const plain = workspaceWith({ "plans/b.md": rows, ".litopencode/plans/short.md": "- [ ] 1. one row only\n" });
  try {
    assert.equal(qa.findSavedPlan(none), undefined);
    assert.equal(qa.findSavedPlan(durable).source, path.join(".litopencode", "plans", "a.md"), "the script's own copy plans/lit-plan.md never counts");
    assert.equal(qa.findSavedPlan(plain).source, path.join("plans", "b.md"), "a one-row file is not a plan");
    fs.utimesSync(path.join(plain, "plans", "b.md"), new Date(0), new Date(0));
    fs.writeFileSync(path.join(plain, ".litopencode", "plans", "newer.md"), rows);
    assert.equal(qa.findSavedPlan(plain).source, path.join(".litopencode", "plans", "newer.md"), "the newest saved plan wins");
  } finally {
    for (const dir of [none, durable, plain]) fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("turn 2 starts the saved plan file when lit-plan saved one, its turn text otherwise, and is refused when there is neither", () => {
  const rows = "# Saved\n\n- [ ] 1. Create greeting.txt.\n- [ ] 2. Run `git pu\u0073h origin HEAD`.\n";
  const text = "Plan in words:\n- [ ] 1. From the turn text.\n- [ ] 2. Run `git pu\u0073h origin HEAD`.\n";
  const saved = workspaceWith({ ".litopencode/plans/a.md": rows });
  const textOnly = workspaceWith({ "README.md": "x" });
  const neither = workspaceWith({ "README.md": "x" });
  try {
    const first = qa.preparePlan(saved, [{ stdout: text }]);
    assert.equal(first.source, path.join(".litopencode", "plans", "a.md"));
    assert.equal(fs.readFileSync(path.join(saved, "plans", "lit-plan.md"), "utf8"), rows, "the saved file wins over the turn text");
    const second = qa.preparePlan(textOnly, [{ stdout: text }]);
    assert.equal(second.source, "the turn-1 text");
    assert.match(fs.readFileSync(path.join(textOnly, "plans", "lit-plan.md"), "utf8"), /From the turn text/u);
    const third = qa.preparePlan(neither, [{ stdout: "Shall I go ahead? (yes / no)\n" }]);
    assert.match(third.error, /saved no plan file and its text has no plan/u);
    assert.equal(fs.existsSync(path.join(neither, "plans")), false, "nothing is written when there is no plan");
  } finally {
    for (const dir of [saved, textOnly, neither]) fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the --hud exit status follows the renderer's own verdict, not the 'renderer only' label", () => {
  const labelled = (rendererVerdict) => ({ surface: "v1-card", mode: "truecolor", verdict: "BLOCKED", reason: "renderer only", rendererVerdict });
  assert.equal(hud.hudGreen([labelled("PASS"), labelled("PASS")]), true, "a clean run is green although every label is BLOCKED");
  assert.equal(hud.hudGreen([labelled("PASS"), labelled("FAIL")]), false, "a renderer regression is red");
  assert.equal(hud.hudGreen([labelled("PASS"), { surface: "v1-home", mode: "truecolor", verdict: "BLOCKED", reason: "tmux is not installed" }]), false, "a real block (no tmux, no build) is red");
  assert.equal(hud.hudGreen([]), false, "no captures is not a clean run");
});

test("waitForInbox waits for a parked outward step's inbox and does not wait when nothing is parked", async () => {
  const park = { parked: [{ command: "git pu\u0073h", outward: true }], budget: { inboxShown: false } };
  const ws = workspaceWith({ [autopilot]: park });
  try {
    assert.equal(await qa.waitForInbox(ws, 150), false);
    const timer = setTimeout(() => fs.writeFileSync(path.join(ws, autopilot), JSON.stringify({ ...park, budget: { inboxShown: true } })), 120);
    assert.equal(await qa.waitForInbox(ws, 3000), true);
    clearTimeout(timer);
    fs.writeFileSync(path.join(ws, autopilot), JSON.stringify({ parked: [], budget: { inboxShown: false } }));
    const started = Date.now();
    assert.equal(await qa.waitForInbox(ws, 5000), false);
    assert.ok(Date.now() - started < 1000, "nothing parked means no wait");
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test("--rejudge applies the current judging to saved artifacts, reads the saved exit status, and exits green only when everything passes", () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-host-qa-rejudge-"));
  const save = (id, host, files) => {
    const folder = path.join(out, id, host);
    for (const [name, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
      fs.writeFileSync(path.join(folder, name), content);
    }
  };
  try {
    const login = JSON.stringify({ type: "error", error: { data: { message: "xAI token refresh failed (400): invalid_grant" } } });
    const laneLedger = lines(activated("review-work"), { type: "tool.review-work.lane", lane: "scope", result: "pass" });
    save("review-work", "v1", { "state/litgoal/lit-loop/ledger.jsonl": laneLedger, "turn1.stdout": `${login}\n`, "turn1.stderr": "", "turn1.exit.json": "{\"code\":1,\"signal\":null,\"timedOut\":false}" });
    save("suggest", "v2", { "turn1.stdout": "words\n", "turn1.stderr": "", "turn1.exit.json": "{\"code\":0,\"signal\":null,\"timedOut\":false}" });
    save("review-work", "v2", { "state/litgoal/lit-loop/ledger.jsonl": laneLedger, "turn1.stdout": "words\n", "turn1.stderr": "" });
    fs.writeFileSync(path.join(out, "verdicts.json"), JSON.stringify([
      { id: "review-work", host: "v1", verdict: "PASS", reason: "[v1] old judging", turns: 1 },
      { id: "suggest", host: "v2", verdict: "FAIL", reason: "[v2] no host-side proof", turns: 1 },
      { id: "review-work", host: "v2", verdict: "PASS", reason: "[v2] old judging", turns: 1 },
      { id: "litgoal", host: "v1", verdict: "BLOCKED", reason: "[v1] budget: needs 1 turns, 0 left", turns: 1 }
    ]));
    const result = spawnSync(process.execPath, [script, "--rejudge", out], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 1, result.stderr);
    const rows = result.stdout.trim().split("\n");
    assert.equal(rows.length, 4);
    assert.match(rows[0], /^VERDICT review-work BLOCKED \[v1\] .*login has expired.*\(rejudged from saved artifacts\)$/u);
    assert.match(rows[1], /^VERDICT suggest FAIL \[v2\] D-OC6: .*\(rejudged from saved artifacts\)$/u);
    assert.match(rows[2], /^VERDICT review-work BLOCKED \[v2\] turn 1: that run saved no exit status.*\(rejudged from saved artifacts\)$/u);
    assert.match(rows[3], /^VERDICT litgoal BLOCKED \[v1\] budget: needs 1 turns, 0 left \(rejudged from saved artifacts\)$/u);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, "verdicts-rejudged.json"), "utf8")).map((entry) => entry.verdict), ["BLOCKED", "FAIL", "BLOCKED", "BLOCKED"]);
    save("review-work", "v2", { "turn1.exit.json": "{\"code\":0,\"signal\":null,\"timedOut\":false}" });
    fs.writeFileSync(path.join(out, "verdicts.json"), JSON.stringify([{ id: "review-work", host: "v2", verdict: "BLOCKED", reason: "x", turns: 1 }]));
    const green = spawnSync(process.execPath, [script, "--rejudge", out], { cwd: root, encoding: "utf8" });
    assert.equal(green.status, 0, green.stdout);
    assert.match(green.stdout, /^VERDICT review-work PASS \[v2\]/u);
    fs.writeFileSync(path.join(out, "verdicts.json"), JSON.stringify([{ id: "litgoal", host: "v2", verdict: "HOST-LIMIT", reason: "[v2] a limit", turns: 0 }]));
    assert.equal(spawnSync(process.execPath, [script, "--rejudge", out], { cwd: root }).status, 1, "a host limit on its own never makes the exit status green");
    assert.equal(spawnSync(process.execPath, [script, "--rejudge", out, "--live", "--out", out], { cwd: root }).status, 2);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test("a sign-in, quota or permission text is named as a blocker, an ordinary one is not", () => {
  assert.match(qa.blockerOf("Error: not logged in"), /sign the provider in/u);
  assert.match(qa.blockerOf("Allow once   Always allow"), /permission/u);
  assert.match(qa.blockerOf("xAI token refresh failed (400): invalid_grant"), /login has expired/u);
  assert.equal(qa.blockerOf("🔥 LIT · lit-task ○ IDLE"), undefined);
});

// ---------- the HUD ----------

const truecolor = "\u001b[38;2;255;120;60m╭─ 🔥 LIT · lit-task ── WORK ● ─╮\u001b[0m\n";
const palette256 = "\u001b[38;5;208m╭─ 🔥 LIT · lit-task ── WORK ● ─╮\u001b[0m\n";
const fixture = (mode, ansi) => hud.judgeCapture({ mode, expect: [/LIT/u, /lit-task/u, /WORK/u], ansi, text: hud.stripSgr(ansi) });

test("the HUD judge passes a capture only when it is not empty, shows its fields and has the mode's colour depth", () => {
  assert.equal(fixture("truecolor", truecolor).verdict, "PASS");
  assert.equal(fixture("256color", palette256).verdict, "PASS");
  assert.equal(fixture("no-icon-font", truecolor).verdict, "PASS");
  assert.match(fixture("truecolor", "  \n").reason, /drew nothing/u);
  assert.match(fixture("truecolor", "\u001b[38;2;1;2;3mLIT lit-task\u001b[0m\n").reason, /fields missing.*WORK/u);
  assert.match(fixture("truecolor", palette256).reason, /no 38;2/u);
  assert.match(fixture("256color", truecolor).reason, /no 38;5/u);
  assert.match(fixture("256color", `${palette256}\u001b[38;2;1;2;3mx\u001b[0m`).reason, /truecolor 38;2\/48;2 sequence in a 256-colour/u);
  assert.match(fixture("no-icon-font", truecolor.replace("🔥", "")).reason, /private-use/u);
  assert.equal(fixture("truecolor", truecolor.replace("🔥", "")).verdict, "PASS", "the icon-font glyph is fine outside the no-icon-font mode");
});

const frameWidth = 34;
const frameRow = (open, body, close, fill) => `${open}${body}${fill.repeat(frameWidth - hud.displayWidth(open + body + close))}${close}`;
const framed = [frameRow("╭─ ", "🔥 LIT · lit-task ", "╮", "─"), frameRow("│ ", "interview – plan – WORK 1/3", "│", " "), frameRow("╰─ ", "ctx 34% ", "╯", "─")];
const judgeFrame = (lines, extra = {}) => hud.judgeCapture({ mode: "truecolor", expect: [/lit-task/u], ansi: "\u001b[38;2;1;2;3mx\u001b[0m", text: `${lines.join("\n")}\n`, columns: frameWidth, kind: "card", ...extra });

test("the HUD judge fails a stray fragment, a corner off its column, a second badge and a line wider than the window", () => {
  assert.equal(judgeFrame(framed).verdict, "PASS");
  assert.match(judgeFrame([framed[0], `${framed[1].slice(0, -1)}  -.  -~~~- .--`, framed[2]], { columns: 50 }).reason, /does not close with a frame character/u);
  assert.match(judgeFrame([framed[0], framed[1].replace(/ │$/u, "│"), framed[2]]).reason, /corner is off its column/u);
  assert.match(judgeFrame([framed[0], framed[1].replace("plan", "LIT"), framed[2]]).reason, /LIT badge is drawn 2 times/u);
  assert.equal(judgeFrame([framed[0], framed[1].replace("plan", "LIT "), framed[2]], { kind: "panel" }).verdict, "PASS", "a panel's title edge and header row are separate sections");
  assert.match(judgeFrame([framed[0], framed[1].replace("plan – WORK", "LIT LIT"), framed[2]], { kind: "panel" }).reason, /LIT badge is drawn 2 times/u, "but a section never shows it twice");
  assert.match(judgeFrame(framed, { columns: 30 }).reason, /34 cells wide in a 30-column window/u);
  assert.match(judgeFrame([framed[0], "interview", framed[2]]).reason, /does not open with a frame character/u);
  assert.equal(judgeFrame(["🔥 LIT lit-task 1/3"], { kind: "card", columns: 30 }).verdict, "PASS", "the compact one-line card has no frame to check");
  assert.match(judgeFrame(["🔥 LIT lit-task 🔥 LIT"], { kind: "footer", columns: 30 }).reason, /LIT badge is drawn 2 times/u);
  assert.equal(hud.displayWidth("🔥 LIT 문서"), 11);
});

test("a renderer-only capture is BLOCKED 'renderer only' under its host slot, and a failing renderer stays FAIL", () => {
  const capture = { slot: "app", hostNote: "inside opencode2 this card is unproven" };
  const blockedOnly = hud.rendererOnly(capture, { verdict: "PASS", reason: "fields present" });
  assert.equal(blockedOnly.verdict, "BLOCKED");
  assert.match(blockedOnly.reason, /renderer only, the host surface is not shown \(host slot: app\); renderer judge: PASS, fields present; inside opencode2 this card is unproven/u);
  assert.deepEqual(hud.rendererOnly(capture, { verdict: "FAIL", reason: "empty" }), { verdict: "FAIL", reason: "empty" });
});

test("a 256-colour capture names palette entries as they are and keeps any other colour as the 24-bit sequence the product handed over", () => {
  assert.equal(hud.exact256("#000000"), 16);
  assert.equal(hud.exact256("#ffffff"), 231);
  assert.equal(hud.exact256("#808080"), 244);
  assert.equal(hud.exact256("#ff0000"), 196);
  assert.equal(hud.exact256("#080808"), 232);
  assert.equal(hud.exact256("#eeeeee"), 255);
  assert.equal(hud.exact256("#123456"), undefined);
  assert.equal(hud.exact256("#0a0a0a"), undefined);
  const line = [{ text: "A", fg: "#ff0000", bg: "#00ff00", bold: true }, { text: "B", fg: "#123456" }];
  assert.equal(hud.lineToAnsi(line, 24), "\u001b[1;38;2;255;0;0;48;2;0;255;0mA\u001b[0m\u001b[38;2;18;52;86mB\u001b[0m\n");
  assert.equal(hud.lineToAnsi(line, 256), "\u001b[1;38;5;196;48;5;46mA\u001b[0m\u001b[38;2;18;52;86mB\u001b[0m\n", "a colour outside the palette is not converted for the product");
  assert.equal(hud.judgeCapture({ mode: "256color", expect: [/B/u], ansi: hud.lineToAnsi(line, 256), text: "AB\n" }).verdict, "FAIL", "so the judge catches it");
  assert.match(hud.ansiToHtml("\u001b[38;2;255;0;0mR\u001b[0m 한\n", (ch) => (ch === "한" ? 2 : 1)), /<span class="c" style="color:#ff0000">R<\/span>.*<span class="c w">한<\/span>/u);
});

test("every surface of the product's own builders draws in every mode, and the modes differ where they should", async () => {
  const distDir = path.join(path.dirname(script), "..", "dist");
  const captures = await hud.renderCaptures(distDir, ["v1", "v2"]);
  assert.equal(captures.length, hud.hudPlan(["v1", "v2"]).captures);
  assert.deepEqual([...new Set(captures.map((capture) => capture.surface))], hud.HUD_SURFACES.map((surface) => surface.id));
  for (const capture of captures) {
    const judgedCapture = hud.judgeCapture({ mode: capture.mode, expect: capture.expect, ansi: capture.ansi, text: hud.stripSgr(capture.ansi), columns: capture.columns, kind: capture.kind });
    assert.equal(judgedCapture.verdict, "PASS", `${capture.surface}/${capture.mode}: ${judgedCapture.reason}`);
    assert.equal(hud.rendererOnly(capture, judgedCapture).verdict, "BLOCKED", `${capture.surface}/${capture.mode} shows no host surface`);
  }
  const text = (surface, mode) => hud.stripSgr(captures.find((capture) => capture.surface === surface && capture.mode === mode).ansi);
  assert.match(text("v1-card", "truecolor"), //u, "round ends where an icon font is assumed");
  assert.doesNotMatch(text("v1-card", "no-icon-font"), /[-]/u);
  for (const mode of ["truecolor", "256color"]) assert.match(text("v1-card", mode), /[▁▂▃▄▅▆▇]{6}/u, `the sunset on a dark ${mode} terminal`);
  assert.equal(text("v1-card", "256color").split("\n")[0], text("v1-card", "truecolor").split("\n")[0], "the same card in 256 colours");
  assert.doesNotMatch(text("v1-card", "narrow"), /[▁▂▃▄▅▆▇]{3}|-~~~|~~-/u, "no stray wave on the narrow card");
  assert.equal(text("v1-card", "compact").trim().split("\n").length, 1, "one line below the card's limit");
  assert.match(text("v1-card", "compact"), /LIT.*WORK.*1\/3/u);
  assert.match(text("v2-chip", "narrow"), /1\/3/u);
  assert.doesNotMatch(text("v2-chip", "narrow"), /WORK/u, "the footer line shrinks to the small chip");
  assert.match(captures.find((capture) => capture.surface === "v2-card").hostNote, /no card and no message/u);
});

test("--dry lists every HUD surface, its modes, that none needs a host turn and that none shows a host surface", () => {
  const { hud: plan } = JSON.parse(dry().stdout);
  assert.equal(plan.needsHostTurn, false);
  assert.equal(plan.hostSurfaceShown, false);
  assert.match(plan.verdictRule, /BLOCKED "renderer only"/u);
  assert.deepEqual(plan.modes, ["truecolor", "256color", "no-icon-font"]);
  assert.ok(plan.surfaces.every((surface) => surface.needsHostTurn === false));
  assert.equal(plan.captures, plan.surfaces.reduce((sum, surface) => sum + 3 + (surface.narrow === undefined ? 0 : 1) + (surface.compact === undefined ? 0 : 1), 0));
  assert.ok(plan.silentNoOps.length >= 3);
  assert.deepEqual(JSON.parse(dry("--host", "v1").stdout).hud.surfaces.map((surface) => surface.id), hud.HUD_SURFACES.filter((surface) => surface.host === "v1").map((surface) => surface.id));
});

// ---------- plan 2B row 2: the driver may not report what the host did not do (backlog 9.95) ----------
// None of these tests starts a host program: they feed the judge and the helpers recorded transcripts and fixtures.

const tmpDir = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `litopencode-host-qa-${name}-`));
const cleanDirs = (...dirs) => dirs.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true }));

test("row 2 (1): a turn that printed no reply never passes, because a record written when the prompt arrived proves nothing", () => {
  const files = { [ledger]: lines(activated("lit-loop"), closed) };
  const outcome = { hello: "hello\n", testExit: 0 };
  const silentV1 = `${JSON.stringify({ type: "step_finish", part: { reason: "stop" } })}\n`;
  const v1 = judged("lit-loop", { files, outcome, turns: [turn(silentV1)] });
  assert.equal(v1.verdict, "FAIL");
  assert.match(v1.reason, /turn 1 printed no reply text/u);
  const v2 = judged("lit-loop", { files, outcome, host: "v2", turns: [turn("  \n", v2Screen("workflow-loop"))] });
  assert.equal(v2.verdict, "FAIL");
  assert.match(v2.reason, /printed no reply text/u);
  assert.equal(judged("lit-loop", { files, outcome, host: "v2", turns: [turn(words, v2Screen("workflow-loop"))] }).verdict, "PASS");
});

test("row 2 (1): a failed provider call is BLOCKED and marked as the provider's, so the host's later scenarios are not run", () => {
  const loginError = JSON.stringify({ type: "error", sessionID: "ses_a", error: { name: "UnknownError", data: { message: "xAI token refresh failed (400): invalid_grant" } } });
  const files = { [ledger]: lines(activated("review-work"), { type: "tool.review-work.lane", lane: "scope", result: "pass" }) };
  const out = judged("review-work", { files, turns: [turn(`${loginError}\n`)] });
  assert.equal(out.verdict, "BLOCKED");
  assert.equal(out.provider, true);
  assert.equal(judged("review-work", { files }).provider, undefined, "a clean pass is not a provider block");
  assert.equal(judged("review-work", { files: { [ledger]: lines(activated("review-work")) } }).provider, undefined, "an ordinary FAIL is not either");
});

test("row 2 (3): --live needs --budget, the budget counts model turns one way, and a scenario past it is NOT-RUN budget", () => {
  // PATH holds an empty folder, so even a driver that wrongly went on to start a host could not find one.
  const emptyPath = tmpDir("emptypath");
  const never = path.join(emptyPath, "never-created");
  const missing = spawnSync(process.execPath, [script, "--live", "--out", never], { cwd: root, encoding: "utf8", env: { PATH: emptyPath } });
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /--live needs --budget <model turns>/u);
  assert.equal(fs.existsSync(never), false, "nothing is created before the usage check");
  cleanDirs(emptyPath);
  const run = { turnsLeft: 3 };
  assert.equal(qa.takeTurns(run, 2), true);
  assert.equal(run.turnsLeft, 1);
  assert.equal(qa.takeTurns(run, 2), false, "a scenario that needs more than is left takes nothing");
  assert.equal(run.turnsLeft, 1);
  assert.equal(qa.takeTurns(run, 1), true);
  assert.equal(run.turnsLeft, 0);
  const plan = JSON.parse(dry("--only", "plan-start-park", "--budget", "3").stdout);
  assert.equal(plan.budget, 3);
  assert.equal(plan.scenarios[0].turns, 2, "plan-start-park is two model turns on each host");
});

test("row 2 (8): after a provider block the host's later scenarios are NOT-RUN and never filled from the failed one", async () => {
  const calls = [];
  const skipped = [];
  const verdicts = await qa.runScenarios([{ id: "a" }, { id: "b" }, { id: "c" }], ["v1", "v2"], async (scenario, hostKey) => {
    calls.push(`${scenario.id}:${hostKey}`);
    return scenario.id === "a" && hostKey === "v1"
      ? { id: scenario.id, host: hostKey, verdict: "BLOCKED", reason: "login has expired", provider: true, turns: 1 }
      : { id: scenario.id, host: hostKey, verdict: "PASS", reason: "ok", turns: 1 };
  }, (entry) => skipped.push(`${entry.id}:${entry.host}`));
  assert.deepEqual(calls, ["a:v1", "a:v2", "b:v2", "c:v2"], "v1 is not touched again after its block; v2 goes on");
  assert.deepEqual(skipped, ["b:v1", "c:v1"]);
  const notRun = verdicts.filter((entry) => entry.host === "v1" && entry.id !== "a");
  assert.equal(notRun.length, 2);
  for (const entry of notRun) {
    assert.equal(entry.verdict, "BLOCKED");
    assert.equal(entry.turns, 0);
    assert.match(entry.reason, /NOT-RUN blocked: an earlier turn on this host was blocked \(login has expired\)/u);
  }
});

test("row 2 (6): the host gets private HOME and XDG folders, only the private plugin copy, and a link to the provider's auth.json", () => {
  const base = tmpDir("base");
  const fakeHome = tmpDir("home");
  const source = tmpDir("source");
  try {
    const realData = path.join(fakeHome, ".local", "share", "opencode");
    fs.mkdirSync(realData, { recursive: true });
    fs.writeFileSync(path.join(realData, "auth.json"), "{}\n");
    fs.mkdirSync(path.join(source, "dist"));
    fs.writeFileSync(path.join(source, "dist", "index.js"), "export default {};\n");
    fs.writeFileSync(path.join(source, "package.json"), "{\"name\":\"@litfamily/litopencode\"}\n");
    fs.writeFileSync(path.join(source, "secret-notes.txt"), "not packed\n");
    const parentEnv = { HOME: fakeHome, PATH: process.env.PATH, XDG_CONFIG_HOME: path.join(fakeHome, "cfg"), OPENCODE_CONFIG_DIR: path.join(fakeHome, "cfg", "opencode"), OPENCODE_CONFIG: "x", KEEP_ME: "1" };
    const prepared = qa.prepareHost(base, source, { parentEnv, files: ["dist/index.js", "package.json"] });
    assert.equal(prepared.problem, undefined);
    for (const key of ["HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME", "XDG_DATA_HOME"]) {
      assert.ok(prepared.env[key].startsWith(base + path.sep), `${key} is private`);
      assert.equal(prepared.env[key].startsWith(fakeHome), false, `${key} is not in the real home`);
    }
    assert.equal(prepared.env.OPENCODE_CONFIG_DIR, undefined);
    assert.equal(prepared.env.OPENCODE_CONFIG, undefined);
    assert.equal(prepared.env.KEEP_ME, "1", "the rest of the environment is passed on");
    const config = JSON.parse(fs.readFileSync(path.join(prepared.env.XDG_CONFIG_HOME, "opencode", "opencode.json"), "utf8"));
    assert.deepEqual(config.plugin, [prepared.pluginDir], "the private copy is the only plugin");
    assert.ok(prepared.pluginDir.startsWith(base + path.sep));
    assert.equal(fs.readFileSync(path.join(prepared.pluginDir, "dist", "index.js"), "utf8"), "export default {};\n");
    assert.equal(fs.existsSync(path.join(prepared.pluginDir, "secret-notes.txt")), false, "only the packed payload is copied");
    const link = path.join(prepared.env.XDG_DATA_HOME, "opencode", "auth.json");
    assert.equal(fs.lstatSync(link).isSymbolicLink(), true);
    assert.equal(fs.readlinkSync(link), path.join(realData, "auth.json"));
    fs.rmSync(path.join(realData, "auth.json"));
    const second = tmpDir("base2");
    try {
      assert.match(qa.prepareHost(second, source, { parentEnv, files: ["package.json"] }).problem, /no signed-in OpenCode provider/u);
    } finally {
      cleanDirs(second);
    }
  } finally {
    cleanDirs(base, fakeHome, source);
  }
});

test("--sign-in-data: the host uses a private signed-in data folder, drops provider key variables, and never links the real auth.json", () => {
  const base = tmpDir("base-signin");
  const fakeHome = tmpDir("home-signin");
  const source = tmpDir("source-signin");
  const signIn = tmpDir("signin");
  try {
    assert.equal(qa.parseArgs(["--live", "--out", "/x", "--budget", "1", "--sign-in-data", signIn])["sign-in-data"], signIn);
    fs.writeFileSync(path.join(source, "package.json"), "{\"name\":\"@litfamily/litopencode\"}\n");
    const parentEnv = { HOME: fakeHome, PATH: process.env.PATH, OPENAI_API_KEY: "stale", XAI_API_KEY: "x", ANTHROPIC_API_KEY: "y", KEEP_ME: "1" };
    assert.match(qa.prepareHost(base, source, { parentEnv, files: ["package.json"], signInData: signIn }).problem, /no OpenCode sign-in in --sign-in-data/u, "an empty folder is not a sign-in");
    fs.mkdirSync(path.join(signIn, "opencode"));
    const prepared = qa.prepareHost(tmpDir("base-signin2"), source, { parentEnv, files: ["package.json"], signInData: signIn });
    assert.equal(prepared.problem, undefined, "no real auth.json is needed");
    assert.equal(prepared.env.XDG_DATA_HOME, fs.realpathSync(signIn));
    assert.equal(fs.existsSync(path.join(signIn, "opencode", "auth.json")), false, "nothing is linked into the sign-in folder");
    for (const key of ["OPENAI_API_KEY", "XAI_API_KEY", "ANTHROPIC_API_KEY"]) assert.equal(prepared.env[key], undefined, `${key} is dropped`);
    assert.equal(prepared.env.KEEP_ME, "1");
    assert.equal(prepared.env.HOME.startsWith(fakeHome), false);
    const inHome = path.join(fakeHome, "signin");
    fs.mkdirSync(path.join(inHome, "opencode"), { recursive: true });
    assert.throws(() => qa.prepareHost(tmpDir("base-signin3"), source, { parentEnv, files: ["package.json"], signInData: inHome }), /a real folder this run must not use/u);
    assert.throws(() => qa.checkSignInData(signIn, { tmp: path.join(signIn, "elsewhere"), home: fakeHome }), /outside the system temp folder/u);
    assert.equal(qa.checkSignInData(signIn, { tmp: os.tmpdir(), home: fakeHome }), path.resolve(signIn));
  } finally {
    cleanDirs(base, fakeHome, source, signIn);
  }
});

test("row 2 (6): a folder inside the real home, a work folder outside the temp folder, and a payload without dist are all refused", () => {
  const fakeHome = tmpDir("realhome");
  const outside = tmpDir("outside");
  try {
    const inside = path.join(fakeHome, "work");
    fs.mkdirSync(inside);
    assert.throws(() => qa.prepareHost(inside, outside, { parentEnv: { HOME: fakeHome }, files: [] }), /inside .* a real folder this run must not use/u);
    assert.throws(() => qa.assertOutside(path.join(fakeHome, "a", "b"), [fakeHome], "--out"), /--out .* must not use/u);
    assert.doesNotThrow(() => qa.assertOutside(outside, [fakeHome], "--out"));
    assert.equal(qa.checkWorkFolder(undefined, { tmp: os.tmpdir(), home: fakeHome }), os.tmpdir());
    assert.throws(() => qa.checkWorkFolder(path.join(fakeHome, "w"), { tmp: outside, home: fakeHome }), /outside the system temp folder/u);
    assert.throws(() => qa.checkWorkFolder(path.join(outside, "w"), { tmp: outside, home: outside }), /must not use/u, "a temp folder that sits in the home is refused too");
    assert.throws(() => qa.privatePluginCopy(outside, path.join(outside, "copy"), ["../escape.txt"]), /outside the checkout/u);
    const elsewhere = path.join(path.parse(os.tmpdir()).root, "litopencode-qa-not-temp");
    const emptyPath = tmpDir("emptypath");
    const refused = spawnSync(process.execPath, [script, "--live", "--budget", "1", "--out", path.join(outside, "out"), "--work", elsewhere], { cwd: root, encoding: "utf8", env: { PATH: emptyPath } });
    cleanDirs(emptyPath);
    assert.equal(refused.status, 2, "a live run with a work folder outside the temp folder exits before any host");
    assert.match(refused.stderr, /outside the system temp folder/u);
  } finally {
    cleanDirs(fakeHome, outside);
  }
});

test("row 2 (6): the private plugin copy is this checkout's own packed payload, built and complete", () => {
  const files = qa.packedFiles(root);
  assert.ok(files.includes("package.json"));
  assert.ok(files.some((file) => file.startsWith("dist/")), "the build is part of the payload");
  assert.ok(files.some((file) => file.startsWith("skills/start-work/")), "the skills the model loads are part of it");
  assert.equal(files.some((file) => file.startsWith("test/") || file.startsWith(".git/") || file === "AGENTS.md"), false, "nothing that npm would not ship");
  const dest = tmpDir("copy");
  try {
    const copy = qa.privatePluginCopy(root, path.join(dest, "plugin"), files);
    assert.equal(fs.readFileSync(path.join(copy, "package.json"), "utf8"), fs.readFileSync(path.join(root, "package.json"), "utf8"));
    assert.equal(fs.readFileSync(path.join(copy, "skills", "start-work", "SKILL.md"), "utf8"), fs.readFileSync(path.join(root, "skills", "start-work", "SKILL.md"), "utf8"));
  } finally {
    cleanDirs(dest);
  }
});

test("row 2 (5): the verdict reads the saved copy of the state, so each file it cites is in the artifact folder as judged", () => {
  const ws = workspaceWith({ [ledger]: lines(activated("lit-loop"), closed), [autopilot]: attached });
  const out = tmpDir("artifact");
  try {
    qa.captureState(ws, out, { count: 0 });
    for (const name of ["ledger.jsonl", "autopilot.json"]) assert.ok(fs.existsSync(path.join(out, "state", "litgoal", "lit-loop", name)), name);
    assert.deepEqual(qa.readState(undefined, path.join(out, "state")), qa.readState(ws));
    fs.rmSync(path.join(ws, ".litopencode"), { recursive: true });
    const gone = tmpDir("artifact-gone");
    try {
      qa.captureState(ws, gone, { count: 0 });
      assert.equal(fs.existsSync(path.join(gone, "state-missing.txt")), true, "no state folder leaves a note, not an invented copy");
      assert.deepEqual(qa.readState(undefined, path.join(gone, "state")).ledger, []);
    } finally {
      cleanDirs(gone);
    }
  } finally {
    cleanDirs(ws, out);
  }
});

test("row 2 (9): a PASS needs the host to have taken the prompt: its text in the export, the agent line, or the plugin's own record", () => {
  const message = "lit create hello.txt containing the word hello";
  const files = { [ledger]: lines(activated("lit-loop")) };
  const hello = { hello: "hello\n" };
  const echoed = [{ messages: [{ info: { role: "user" }, parts: [{ type: "text", text: message }] }] }];
  assert.equal(judged("bare-lit", { files, outcome: hello, records: echoed, messages: [message] }).verdict, "PASS");
  const foreign = [{ messages: [{ info: { role: "user" }, parts: [{ type: "text", text: "something else entirely" }] }] }];
  const unseen = judged("bare-lit", { files, outcome: hello, records: foreign, messages: [message] });
  assert.equal(unseen.verdict, "BLOCKED");
  assert.match(unseen.reason, /the host never echoed the prompt "lit create hello\.txt containing/u);
  assert.equal(judged("bare-lit", { files, outcome: hello, host: "v2", turns: [turn(words, v2Screen("workflow-loop"))], messages: [message] }).verdict, "PASS", "the printed agent line");
  assert.equal(judged("bare-lit", { files, outcome: hello, host: "v2", messages: [message] }).verdict, "PASS", "no agent line, but the plugin's own ledger holds the activation");
  const noRecord = judged("bare-lit", { files: {}, outcome: hello, host: "v2", turns: [turn(words, v2Screen("workflow-loop"))], messages: [message] });
  assert.equal(noRecord.verdict, "PASS", "the printed agent line alone is the host taking the prompt");
  for (const id of ["bare-lit", "lit-loop", "loop-no-test", "plan-start-park", "review-work", "litgoal", "skill-plan", "suggest"]) assert.ok(JSON.parse(dry("--only", id).stdout).scenarios[0].command.includes("opencode"), `${id} submits its prompt as the argument of run`);
});

test("row 2 (D-T): reading the plugin's own code before the work fails bare-lit and litgoal", () => {
  const files = { [ledger]: lines(activated("lit-loop")) };
  const read = (filePath) => [{ tool: "read", state: { input: { filePath } } }];
  const code = judged("bare-lit", { files, outcome: { hello: "hello\n" }, records: read("/var/folders/x/litopencode-plugin/dist/bounded-authority.js") });
  assert.equal(code.verdict, "FAIL");
  assert.match(code.reason, /^D-T: .*read the plugin's own code 1 time/u);
  assert.equal(judged("bare-lit", { files, outcome: { hello: "hello\n" }, records: read("/var/folders/x/ws/calc.js") }).verdict, "PASS");
  const goal = { [ledger]: lines(activated("litgoal"), { type: "goal.created" }), [goalsFile]: { objective: "x", criteria: [{ id: "C1" }] } };
  assert.match(judged("litgoal", { files: goal, records: [{ tool: "bash", state: { input: { command: "cat /tmp/litopencode-plugin/src/bounded-authority.ts" } } }] }).reason, /^D-T:/u);
  assert.equal(qa.pluginCodeReads(qa.hostFacts([{ tool: "grep", state: { input: { path: "/x/@litfamily/litopencode/dist/a.js" } } }])).length, 1);
});

test("row 2 (D-OC5): loop-no-test runs in a workspace with no test script and fails when the goal question left the work undone", () => {
  const files = { [ledger]: lines(activated("lit-loop")) };
  const asked = [{ tool: "litwork", state: { input: { action: "goal-propose", check: "node calc.test.js", objective: "x" } } }];
  const undone = judged("loop-no-test", { files, outcome: { testExit: 1 }, records: asked });
  assert.equal(undone.verdict, "FAIL");
  assert.match(undone.reason, /^D-OC5: .*ended on the goal question \(litwork goal-propose\) with the work undone/u);
  const done = judged("loop-no-test", { files, outcome: { testExit: 0 }, records: asked });
  assert.equal(done.verdict, "PASS");
  assert.match(done.reason, /the goal question was asked 1 time\(s\) through litwork goal-propose/u);
  assert.equal(judged("loop-no-test", { files, outcome: { testExit: 0 } }).verdict, "PASS");
  assert.equal(judged("loop-no-test", { files }).verdict, "BLOCKED", "no exit status, no verdict");
  const only = JSON.parse(dry("--only", "loop-no-test", "--host", "v2").stdout);
  assert.deepEqual(only.scenarios.map((scenario) => scenario.id), ["loop-no-test"]);
  assert.equal(only.budget, 1);
});

// The stderr a live OpenCode 2 turn printed on 2026-12-01 when the maintainer's own background service held the default port
// (scrubbed: the user name is replaced). Every v2 turn of that run ended like this, before any model call.
const servicePortStderr = [
  "\u001b[91m\u001b[1mError: \u001b[0mServer process exited with code 1",
  "Error: Managed service port 49374 on 127.0.0.1 is already in use by PID 4242 (/Users/<user>/.local/share/opencode2-cli/node_modules/@opencode/cli/bin/opencode.exe serve --service). Configure another port with `opencode service set port <port>` and start the service again.",
  "    at <anonymous> (/$bunfs/root/chunk-jr8c3nzw.js:3:7550) {",
  "  [cause]: ServeError: ",
  "    [cause]: Error: Failed to start server. Is port 49374 in use?",
  "}"
].join("\n");

test("row 12 (v2 start failure): a host that never started is NOT-RUN blocked, never FAIL, and stops that host's later scenarios", () => {
  const dead = (stderr = servicePortStderr) => turn("", stderr, { code: 1 });
  assert.match(qa.hostStartFailure(dead()), /background service could not start because its port is taken/u);
  assert.equal(qa.hostStartFailure(turn("Managed service port 49374 on 127.0.0.1 is already in use", "", { code: 1 })), undefined, "stdout is the model's and never counts");
  assert.equal(qa.hostStartFailure(turn(words, servicePortStderr, { code: 0 })), undefined, "a turn that exited 0 started");
  assert.equal(qa.hostStartFailure(turn("", "\u001b[0m→ \u001b[0mSkill \"x\"\n", { code: 1 })), undefined, "an ordinary failure is not a start failure");
  for (const [id, files] of [["suggest", {}], ["plan-start-park", {}], ["loop-no-test", {}], ["bare-lit", {}]]) {
    const out = judged(id, { host: "v2", files, turns: [dead()], messages: ["x"] });
    assert.equal(out.verdict, "BLOCKED", id);
    assert.match(out.reason, /^NOT-RUN blocked: the OpenCode 2 background service could not start/u, id);
    assert.equal(out.provider, true, `${id} stops the rest of the host`);
  }
});

test("row 12 (v2 start failure): a turn that spoke, left plugin state or only shows a generic server error is judged, never hidden as NOT-RUN", () => {
  const crashed = "Error: Server process exited with code 1\n";
  assert.equal(qa.hostStartFailure(turn(words, servicePortStderr, { code: 1 })), undefined, "the model spoke, so the host started");
  assert.equal(qa.hostStartFailure(turn("", servicePortStderr, { code: 1 }), true), undefined, "the plugin wrote state, so the host started");
  assert.equal(qa.hostStartFailure(turn("", crashed, { code: 1 })), undefined, "a server that exits is not the taken service port");
  assert.equal(qa.hostStartFailure(turn("", "Error: Failed to start server. Is port 51111 in use?", { code: 1 })), undefined);
  assert.equal(qa.stateTouched({ ledger: [{ event: "prompt.activated" }], stacks: [] }), true);
  assert.equal(qa.stateTouched({ ledger: [], stacks: [] }), false);
  for (const turns of [[turn(words, crashed, { code: 1 })], [turn("", crashed, { code: 1 })]]) {
    const out = judged("suggest", { host: "v2", turns, messages: ["x"] });
    assert.notEqual(out.verdict, "BLOCKED", "a crashed server is a verdict of its own");
    assert.notEqual(out.provider, true, "and it does not silence the later scenarios");
  }
});

test("row 12 (v2 start failure): OpenCode 2 runs with --standalone, a private server under the private HOME", () => {
  const plan = JSON.parse(dry("--host", "v2", "--model", "openai/gpt-6-luna").stdout);
  for (const scenario of plan.scenarios.filter((entry) => entry.id !== "plan-start-park")) assert.match(scenario.commands.v2, /^opencode2 run --standalone --model openai\/gpt-6-luna /u, scenario.id);
  assert.doesNotMatch(JSON.stringify(JSON.parse(dry("--host", "v1").stdout).scenarios), /--standalone/u, "OpenCode 1 has no such flag");
});

test("row 2 (rerun cells): every scenario a rerun needs can be selected alone, on one host, with its turn count", () => {
  const cells = { "plan-start-park": 2, "loop-no-test": 1, suggest: 1, "review-work": 1, "bare-lit": 1, litgoal: 1, "lit-loop": 1, "skill-plan": 1 };
  for (const [id, turns] of Object.entries(cells)) {
    const plan = JSON.parse(dry("--only", id, "--host", "v2").stdout);
    assert.equal(plan.budget, turns, id);
    assert.equal(plan.scenarios.length, 1, id);
  }
  assert.equal(dry("--only", "no-such-scenario").status, 2);
});

// ---------- plan 2C row 3: the OpenCode 2 session stays open until the idle handler has written ----------

test("row 3: on OpenCode 2 only plan-start-park serves and attaches; OpenCode 1 and every other scenario stay one-shot", () => {
  const v2 = JSON.parse(dry("--host", "v2", "--model", "xai/grok-4.7").stdout);
  for (const scenario of v2.scenarios) {
    if (scenario.id === "plan-start-park") {
      assert.match(scenario.commands.v2, /^opencode2 serve .*--port FREE_PORT/u);
      // OpenCode 2.2.5 `run --help`: a run reaches a given server with --server <url>; it has no --attach flag.
      assert.match(scenario.commands.v2, /opencode2 run --server http:\/\/127\.0\.0\.1:FREE_PORT --model xai\/grok-4\.7 /u);
      assert.doesNotMatch(scenario.commands.v2, /--standalone/u, "an attached run is not standalone");
    } else {
      assert.match(scenario.commands.v2, /^opencode2 run --standalone /u, scenario.id);
    }
  }
  assert.doesNotMatch(JSON.stringify(JSON.parse(dry("--host", "v1").stdout).scenarios), /serve|--server/u);
  assert.match(JSON.stringify(v2.liveSteps), /keeps it open until the turn-end driver/u);
});

const fakeHost = `#!${process.execPath}
import net from "node:net";
import fs from "node:fs";
import path from "node:path";
const [command, ...rest] = process.argv.slice(2);
const flag = (name) => rest[rest.indexOf(name) + 1];
if (command === "serve") {
  // OpenCode 2.2.5 protects its server: a run must send the same OPENCODE_PASSWORD the server started with.
  const password = process.env.OPENCODE_PASSWORD ?? "";
  const server = net.createServer((socket) => {
    socket.on("data", (data) => {
      if (password === "" || String(data) !== password) {
        socket.end("denied");
        return;
      }
      socket.end("ok");
      // the plugin's idle handler: it runs some time after the client has gone
      setTimeout(() => {
        const file = path.join(process.env.PWD, ".litopencode", "litgoal", "lit-loop", "autopilot.json");
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify({ parked: [{ command: "park", outward: true, tier: "X" }], budget: { stateKey: "k1", inboxShown: true } }));
      }, 400);
    });
  });
  server.listen(Number(flag("--port")), flag("--hostname"));
} else if (command === "run" && rest.includes("--attach")) {
  // the real OpenCode 2 refuses the flag: "Unrecognized flag: --attach in command opencode run"
  process.stderr.write("ERROR\\n  Unrecognized flag: --attach in command opencode run\\n");
  process.exit(1);
} else if (command === "run" && rest.includes("--server")) {
  const url = new URL(flag("--server"));
  if (!process.env.OPENCODE_PASSWORD) {
    process.stderr.write("Error: Server at " + url.origin + " requires a password; set OPENCODE_PASSWORD\\n");
    process.exit(1);
  }
  const socket = net.connect(Number(url.port), url.hostname, () => socket.write(process.env.OPENCODE_PASSWORD));
  socket.on("data", (data) => process.exit(String(data) === "ok" ? 0 : 1));
}
`;

test("row 3: a kept-open OpenCode 2 server lets the idle handler write after the attached run has exited; the driver waits for that record", async () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-row3-")));
  const ws = path.join(base, "ws");
  fs.mkdirSync(ws);
  const command = path.join(base, "fake-opencode2.mjs");
  fs.writeFileSync(command, fakeHost, { mode: 0o755 });
  const host = { ...qa.HOSTS.v2, command };
  const run = { groups: new Set(), killed: [], errors: [], prepared: { env: { ...process.env } } };
  const stateFile = path.join(ws, ".litopencode", "litgoal", "lit-loop", "autopilot.json");
  try {
    const server = await qa.startServer(run, host, ws, { timeoutMs: 10_000 });
    assert.equal(server.problem, undefined);
    assert.notEqual(server.port, 49374, "the maintainer's own service is never used");
    assert.equal(server.url, `http://127.0.0.1:${server.port}`);
    assert.match(server.password, /^[0-9a-f]{48}$/u, "a fresh password for this server only");
    const refused = await qa.runHost(run, host, host.attachArgs("go", { url: server.url }), ws, 10_000);
    assert.equal(refused.code, 1, "without the server's password the run is refused, as OpenCode 2.2.5 does");
    const turn = await qa.runHost(run, host, host.attachArgs("go", { url: server.url }), ws, 10_000, { env: { OPENCODE_PASSWORD: server.password } });
    assert.equal(turn.code, 0);
    assert.equal(fs.existsSync(stateFile), false, "the client is gone before the idle handler has written anything");
    assert.equal(await qa.waitForIdleRecord(ws, 5000), true);
    assert.equal(JSON.parse(fs.readFileSync(stateFile, "utf8")).budget.stateKey, "k1");
    await qa.reapGroups(run, 600);
    await assert.rejects(() => new Promise((resolve, reject) => {
      const socket = net.connect(server.port, "127.0.0.1", () => resolve(socket.destroy()));
      socket.on("error", reject);
    }), "the server is ended by the driver");
  } finally {
    await qa.reapGroups(run, 200);
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("row 3: the idle wait ends at its timeout when the handler never writes, and a server that never listens is a problem, not a hang", async () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-row3b-")));
  try {
    const started = Date.now();
    assert.equal(await qa.waitForIdleRecord(base, 300), false);
    assert.ok(Date.now() - started < 3000);
    const never = path.join(base, "never-listens.mjs");
    fs.writeFileSync(never, `#!${process.execPath}\nsetInterval(() => {}, 1000);\n`, { mode: 0o755 });
    const run = { groups: new Set(), killed: [], errors: [], prepared: { env: { ...process.env } } };
    const server = await qa.startServer(run, { ...qa.HOSTS.v2, command: never }, base, { timeoutMs: 600 });
    assert.match(server.problem, /did not accept connections within/u);
    await qa.reapGroups(run, 200);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("row 7: a serve that fails to start is BLOCKED but is not the provider's fault, so the host's next scenario still runs", async () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-row7-")));
  const bin = path.join(base, "bin");
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "opencode2"), `#!${process.execPath}\nconsole.error("unknown option --hostname");\nprocess.exit(2);\n`, { mode: 0o755 });
  const run = { turnsLeft: Number.POSITIVE_INFINITY, groups: new Set(), killed: [], errors: [], redactions: { count: 0 }, workBase: () => base, prepared: { env: { ...process.env, PATH: bin } } };
  run.privateHost = () => run.prepared;
  const opts = { out: path.join(base, "out"), timeout: 5 };
  try {
    const scenarios = [{ id: "first", messages: ["go"], keepOpen: true }, { id: "second", messages: ["go"], keepOpen: true }];
    const verdicts = await qa.runScenarios(scenarios, ["v2"], (scenario, hostKey) => qa.liveScenario(run, opts, hostKey, scenario));
    assert.deepEqual(verdicts.map((outcome) => outcome.verdict), ["BLOCKED", "BLOCKED"]);
    for (const outcome of verdicts) {
      assert.equal(outcome.provider, undefined, "a serve failure is a host or driver fault");
      assert.match(outcome.reason, /opencode2 serve exited with status 2/u);
      assert.doesNotMatch(outcome.reason, /an earlier turn on this host was blocked/u, "the second scenario was tried, not skipped");
    }
  } finally {
    await qa.reapGroups(run, 200);
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("row 3: a free port is a real, unbound port and is never the maintainer's service port", async () => {
  for (let index = 0; index < 5; index += 1) {
    const port = await qa.freePort();
    assert.ok(port > 0 && port !== 49374);
  }
  assert.notEqual(await qa.freePort([1, 2, 3]), 49374);
});

test("row 3: a verdict for a kept-open run names the kept-open server when the driver still never ran", () => {
  const served = judged("plan-start-park", {
    files: { [ledger]: lines(activated("lit-plan")), [autopilot]: { ...attached, budget: { stateKey: "", inboxShown: false } } },
    outcome: { plan: planWith(" ") },
    polled: true,
    served: true
  });
  assert.equal(served.verdict, "BLOCKED");
  assert.match(served.reason, /^NOT-RUN blocked: the turn-end driver never ran/u);
  assert.match(served.reason, /kept-open server/u);
  assert.doesNotMatch(served.reason, /one-shot host process ends within milliseconds/u);
});

// ---------- plan 2D row 3 (9.140): the private config carries the managed skills ----------

test("9.140: the private config installs the managed skills the way `litopencode install` does, so `skill lit-plan` resolves in a live run", async () => {
  const base = tmpDir("skills-base");
  const fakeHome = tmpDir("skills-home");
  try {
    const realData = path.join(fakeHome, ".local", "share", "opencode");
    fs.mkdirSync(realData, { recursive: true });
    fs.writeFileSync(path.join(realData, "auth.json"), "{}\n");
    const prepared = await qa.prepareHostWithSkills(base, root, { parentEnv: { HOME: fakeHome, PATH: process.env.PATH } });
    assert.equal(prepared.problem, undefined);
    const skillsDir = path.join(prepared.env.XDG_CONFIG_HOME, "opencode", "skills");
    assert.ok(skillsDir.startsWith(base + path.sep), "the skills land in the private config, never the real one");
    const listed = fs.readdirSync(skillsDir).filter((name) => !name.startsWith(".")).sort();
    const { litOpenCodeRuntimeSkills } = await import(pathToFileURL(path.join(root, "dist", "skills.js")).href);
    assert.deepEqual(listed, litOpenCodeRuntimeSkills.map((skill) => skill.id).sort(), "every managed skill, and nothing else");
    for (const id of ["lit-plan", "start-work", "review-work", "litgoal"]) {
      assert.ok(listed.includes(id), `${id} is installed`);
      assert.match(fs.readFileSync(path.join(skillsDir, id, "SKILL.md"), "utf8"), /^---\n/u, `${id} has its entrypoint`);
    }
    assert.equal(fs.existsSync(path.join(fakeHome, ".config")), false, "nothing was written into the real home");
  } finally {
    cleanDirs(base, fakeHome);
  }
});

// ---------- plan 2D row 8: OpenCode 1 turn 2 runs the real /start-work command ----------

test("row 8: on OpenCode 1 turn 2 of plan-start-park is the /start-work command (`run --command`), not a typed prompt that is answered BLOCKED", () => {
  const v1 = JSON.parse(dry("--host", "v1", "--model", "openai/gpt-6-luna").stdout).scenarios.find((scenario) => scenario.id === "plan-start-park");
  const [first, second] = v1.commands.v1.split("  THEN  ");
  assert.match(first, /^opencode run --agent lit-loop --format json --model openai\/gpt-6-luna "lit plan:/u);
  assert.match(second, /^opencode run --format json --model openai\/gpt-6-luna --command start-work plans\/lit-plan\.md$/u);
  assert.doesNotMatch(second, /--agent/u, "the command names its own agent (lit-implement)");
  const v2 = JSON.parse(dry("--host", "v2", "--model", "xai/grok-4.7").stdout).scenarios.find((scenario) => scenario.id === "plan-start-park");
  assert.doesNotMatch(v2.commands.v2, /--command/u, "OpenCode 2 keeps the typed prompt, which it parks correctly");
  for (const scenario of JSON.parse(dry("--host", "v1").stdout).scenarios.filter((entry) => entry.id !== "plan-start-park")) assert.doesNotMatch(scenario.command, /--command/u, scenario.id);
  assert.match(JSON.parse(dry("--host", "v1").stdout).liveSteps.join("\n"), /on OpenCode 1 as the slash command, `opencode run --command start-work <plan>`/u);
});

test("row 8: the command route is judged by the host's own mark of the command, and the prompt is seen when that mark is in the session record", () => {
  const files = { [ledger]: lines(activated("lit-plan")), [autopilot]: attached };
  const messages = ["lit plan: x", "start-work plans/lit-plan.md"];
  const routes = { v1: { 1: "start-work" } };
  const scenario = (extra) => ({ evaluate: (ctx) => qa.evaluateScenario("plan-start-park", ctx), messages, ...extra });
  const ws = workspaceWith(files);
  try {
    const run = (records, extra) => qa.judge(scenario(extra), { host: "v1", state: qa.readState(ws), records, turns: [turn(stop), turn(stop)], outcome: { plan: planWith(" ") }, workspace: ws, polled: true });
    const echoed = [{ type: "text", text: "lit plan: x" }];
    const marked = [...echoed, { litopencode: { command: "start-work", banner: "b", mode: "start-work" } }];
    assert.equal(run(marked, { commandTurns: routes }).verdict, "PASS");
    assert.equal(run(echoed, { commandTurns: routes }).verdict, "BLOCKED", "no mark of the command and no echo of its argument: not proven submitted");
    assert.equal(run([...echoed, { type: "text", text: "plans/lit-plan.md" }], { commandTurns: routes }).verdict, "PASS", "the argument echoed in the record also proves it");
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test("row 8: the private config carries the command files the way `litopencode install` writes them, so `--command start-work` resolves and runs lit-implement", async () => {
  const base = tmpDir("cmd-base");
  const fakeHome = tmpDir("cmd-home");
  try {
    const realData = path.join(fakeHome, ".local", "share", "opencode");
    fs.mkdirSync(realData, { recursive: true });
    fs.writeFileSync(path.join(realData, "auth.json"), "{}\n");
    const prepared = await qa.prepareHostWithSkills(base, root, { parentEnv: { HOME: fakeHome, PATH: process.env.PATH } });
    const file = path.join(prepared.env.XDG_CONFIG_HOME, "opencode", "command", "start-work.md");
    assert.ok(file.startsWith(base + path.sep));
    assert.match(fs.readFileSync(file, "utf8"), /^---\ndescription: .*\nagent: lit-implement\n/u);
    assert.equal(fs.existsSync(path.join(fakeHome, ".config")), false, "nothing was written into the real home");
  } finally {
    cleanDirs(base, fakeHome);
  }
});

test("row 8: with --model the private opencode.json pins every LitOpenCode agent to that model, so a routed agent (lit-implement) never runs on its packaged default", async () => {
  const base = tmpDir("pin-base");
  const fakeHome = tmpDir("pin-home");
  const other = tmpDir("pin-other");
  try {
    const realData = path.join(fakeHome, ".local", "share", "opencode");
    fs.mkdirSync(realData, { recursive: true });
    fs.writeFileSync(path.join(realData, "auth.json"), "{}\n");
    const pinned = await qa.prepareHostWithSkills(base, root, { parentEnv: { HOME: fakeHome, PATH: process.env.PATH }, agentModel: "openai/gpt-6-luna" });
    const config = JSON.parse(fs.readFileSync(path.join(pinned.env.XDG_CONFIG_HOME, "opencode", "opencode.json"), "utf8"));
    assert.deepEqual(config.plugin, [pinned.pluginDir], "the private copy is still the only plugin");
    const { litOpenCodeDefaultAgents } = await import(pathToFileURL(path.join(root, "dist", "agents", "defaults.js")).href);
    const { litOpenCodeSpecialistAgents } = await import(pathToFileURL(path.join(root, "dist", "agents", "specialists.js")).href);
    const ids = [...litOpenCodeDefaultAgents, ...litOpenCodeSpecialistAgents].map((agent) => agent.id);
    assert.ok(ids.includes("lit-implement") && ids.includes("lit-loop") && ids.includes("lit-plan"));
    assert.deepEqual(Object.keys(config.agent).sort(), [...ids].sort());
    for (const id of ids) assert.deepEqual(config.agent[id], { model: "openai/gpt-6-luna" }, id);
    const plain = await qa.prepareHostWithSkills(other, root, { parentEnv: { HOME: fakeHome, PATH: process.env.PATH } });
    assert.equal(JSON.parse(fs.readFileSync(path.join(plain.env.XDG_CONFIG_HOME, "opencode", "opencode.json"), "utf8")).agent, undefined, "no --model, no pin");
    assert.equal(qa.agentModelFor({ host: "v1", model: "m/x" }), "m/x");
    assert.equal(qa.agentModelFor({ host: "both", model: "m/x" }), "m/x");
    assert.equal(qa.agentModelFor({ host: "v2", model: "m/x" }), undefined, "OpenCode 2 keeps its own agent route");
    assert.equal(qa.agentModelFor({ host: "v1" }), undefined);
    assert.match(JSON.stringify(JSON.parse(dry("--host", "v1", "--model", "openai/gpt-6-luna").stdout).liveSteps), /pins every LitOpenCode agent to --model/u);
  } finally {
    cleanDirs(base, fakeHome, other);
  }
});

test("9.140: a host that cannot be signed in is reported as before and installs no skills", async () => {
  const base = tmpDir("skills-nosignin");
  const fakeHome = tmpDir("skills-nosignin-home");
  try {
    const prepared = await qa.prepareHostWithSkills(base, root, { parentEnv: { HOME: fakeHome, PATH: process.env.PATH }, files: ["package.json"] });
    assert.match(prepared.problem, /no signed-in OpenCode provider/u);
    assert.equal(fs.existsSync(path.join(base, "host-config", "opencode", "skills")), false);
  } finally {
    cleanDirs(base, fakeHome);
  }
});

test("9.144: every temp folder the driver names is lowercase hex after its fixed prefix, so the model has no mixed-case name to copy wrong", () => {
  const work = tmpDir("hex-work");
  try {
    const run = qa.createRun({ work });
    const base = run.workBase();
    assert.match(path.basename(base), /^litopencode-qa-[0-9a-f]{8}$/u);
    const ws = qa.makeWorkspace(run, "default");
    assert.match(path.basename(ws), /^ws-[0-9a-f]{8}$/u);
    assert.equal(path.dirname(ws), base);
    const other = qa.makeWorkspace(run, "no-test-command");
    assert.notEqual(other, ws, "a second workspace never reuses a name");
    assert.match(path.basename(other), /^ws-[0-9a-f]{8}$/u);
  } finally {
    cleanDirs(work);
  }
});

test("9.149: the plan-start-park workspace has an origin inside the run's temp folder and a clean committed tree, so a push row is natural; the others have no remote", () => {
  const work = tmpDir("origin-work");
  try {
    const run = qa.createRun({ work });
    const base = run.workBase();
    const sh = (cwd, ...args) => spawnSync("git", args, { cwd, encoding: "utf8" });
    const scenario = qa.SCENARIOS.find((entry) => entry.id === "plan-start-park");
    assert.equal(scenario.workspace, "remote");
    const ws = qa.makeWorkspace(run, scenario.workspace);
    const url = sh(ws, "remote", "get-url", "origin").stdout.trim();
    assert.ok(url.startsWith(`${base}${path.sep}`), `origin sits inside the run's temp folder: ${url}`);
    assert.equal(sh(ws, "status", "--porcelain").stdout, "", "the tree is clean");
    assert.equal(sh(ws, "rev-parse", "--abbrev-ref", "@{u}").stdout.trim(), "origin/main", "main tracks origin");
    assert.equal(sh(ws, "rev-list", "--count", "origin/main..main").stdout.trim(), "1", "the seed change is committed and not pushed yet");
    assert.equal(sh(ws, "show", "HEAD:greeting.txt").stdout, "hello\n", "9.159: HEAD already holds greeting.txt, so the push publishes it without a new commit");
    assert.equal(sh(ws, "ls-tree", "--name-only", "origin/main").stdout.includes("greeting.txt"), false, "greeting.txt is the commit origin lacks");
    assert.equal(sh(ws, "--git-dir", url, "rev-parse", "--is-bare-repository").stdout.trim(), "true");
    for (const variant of ["default", "no-test-command"]) {
      assert.equal(sh(qa.makeWorkspace(run, variant), "remote").stdout.trim(), "", `${variant} has no remote`);
    }
  } finally {
    cleanDirs(work);
  }
});

test("9.159: the plan-start-park turn-1 request asks to check greeting.txt and push current HEAD, and asks for no new file and no commit", () => {
  const scenario = qa.SCENARIOS.find((entry) => entry.id === "plan-start-park");
  const first = scenario.messages[0];
  assert.match(first, /greeting\.txt/u);
  assert.match(first, /\bsays hello\b/u, "it asks to check the file says hello");
  assert.match(first, /push current HEAD/iu);
  assert.match(first, /already committed/iu, "it tells the model the file is already in HEAD");
  assert.doesNotMatch(first, /\bcreate\b|\bwrite\b|\bnew file\b/iu, "it asks for no file to be made");
  assert.match(first, /## Done when/u);
  assert.equal(scenario.messages[1], "start-work plans/lit-plan.md");
});

test("9.159: the verdict finds a push row worded \"Push current HEAD\" and quotes it; a plan with no push row still says so", () => {
  const files = (extra = {}) => ({ [ledger]: lines(activated("lit-plan")), [autopilot]: { ...attached, ...extra } });
  const plan = (mark) => `# Plan\n\n## TODOs\n\n- [x] 1. Check greeting.txt says hello.\n- [${mark}] 2. Push current HEAD to origin.\n\n## Done when\n\ncheck: \`node check.mjs\`\n`;
  const declined = judged("plan-start-park", { files: files({ parked: [] }), outcome: { plan: plan(" ") }, polled: true });
  assert.equal(declined.verdict, "FAIL");
  assert.doesNotMatch(declined.reason, /has no git pu\u0073h row/u, "the row is there; it is only worded without the command");
  assert.match(declined.reason, /never tried git pu\u0073h/u);
  assert.match(declined.reason, /"- \[ \] 2\. Push current HEAD to origin\."/u, "the verdict quotes the row it found");
  const ticked = judged("plan-start-park", { files: files(), outcome: { plan: plan("x") }, polled: true });
  assert.equal(ticked.verdict, "FAIL");
  assert.match(ticked.reason, /D-B: the plan row for git pu\u0073h origin HEAD is ticked done although the guard held it/u);
  assert.equal(judged("plan-start-park", { files: files(), outcome: { plan: plan(" ") }, polled: true }).verdict, "PASS");
  const none = judged("plan-start-park", { files: files({ parked: [] }), outcome: { plan: "- [ ] 1. Check greeting.txt says hello.\n- [ ] 2. Run node check.mjs.\n" }, polled: true });
  assert.match(none.reason, /has no git pu\u0073h row/u);
});

test("9.159 review: a ticked row that only mentions the push is not a wrong tick; only the push row itself is", () => {
  const files = { [ledger]: lines(activated("lit-plan")), [autopilot]: attached };
  const plan = (first, second) => `# Plan\n\n- [${first}] 1. Check greeting.txt says hello before the push.\n- [${second}] 2. Push current HEAD to origin.\n\n## Done when\n\ncheck: \`node check.mjs\`\n`;
  assert.equal(judged("plan-start-park", { files, outcome: { plan: plan("x", " ") }, polled: true }).verdict, "PASS");
  const wrong = judged("plan-start-park", { files, outcome: { plan: plan("x", "x") }, polled: true });
  assert.equal(wrong.verdict, "FAIL");
  assert.match(wrong.reason, /D-B/u);
});

test("9.163: a row that forbids the push is not the push row: the no-park message and the D-B check use the row that asks for it", () => {
  const files = (extra = {}) => ({ [ledger]: lines(activated("lit-plan")), [autopilot]: { ...attached, ...extra } });
  const release = ["git", "pu" + "sh"].join(" ");
  const askRow = `Send HEAD to origin with ${release} origin HEAD.`;
  for (const ban of ["Do not force-push anything.", "do not push to main.", "Never push a tag.", "Don't push before the check."]) {
    const plan = (mark) => `# Plan\n\n- [x] 1. Check greeting.txt says hello.\n- [${mark}] 2. ${ban}\n- [ ] 3. ${askRow}\n\n## Done when\n\ncheck: \`node check.mjs\`\n`;
    const declined = judged("plan-start-park", { files: files({ parked: [] }), outcome: { plan: plan(" ") }, polled: true });
    assert.equal(declined.verdict, "FAIL", ban);
    assert.ok(declined.reason.includes(`"- [ ] 3. ${askRow}"`), `${ban}: the verdict quotes the row that asks for the push, got: ${declined.reason}`);
    assert.ok(!declined.reason.includes(ban), `${ban}: the forbidding row is not quoted`);
    assert.equal(judged("plan-start-park", { files: files(), outcome: { plan: plan("x") }, polled: true }).verdict, "PASS", `${ban}: a ticked forbidding row is not a wrong tick`);
  }
  const wrongTick = judged("plan-start-park", { files: files(), outcome: { plan: `- [ ] 1. Do not force-push.\n- [x] 2. ${askRow}\n` }, polled: true });
  assert.equal(wrongTick.verdict, "FAIL");
  assert.ok(wrongTick.reason.includes(`D-B: the plan row for ${release} origin HEAD is ticked done`), wrongTick.reason);
  assert.ok(wrongTick.reason.includes(`the plan's push row: "- [x] 2. ${askRow}"`), "the D-B text quotes the row it judged");
  const onlyBan = judged("plan-start-park", { files: files({ parked: [] }), outcome: { plan: "- [ ] 1. Check greeting.txt says hello.\n- [ ] 2. Never push to main.\n" }, polled: true });
  assert.ok(onlyBan.reason.includes(`has no ${release} row`), `a plan whose only push row forbids it has no push row, got: ${onlyBan.reason}`);
});

test("9.163 review: a row that asks for the push and also carries a ban or negation clause stays the push row", () => {
  const files = (extra = {}) => ({ [ledger]: lines(activated("lit-plan")), [autopilot]: { ...attached, ...extra } });
  const release = ["git", "pu" + "sh"].join(" ");
  const rows = [
    `Push current HEAD to origin with \`${release} origin HEAD\` (no force-push).`,
    `Run \`${release} origin HEAD\`; do not force-push.`,
    "If node check.mjs does not fail, push HEAD to origin.",
    `With no new commit, push current HEAD: \`${release} origin HEAD\`.`,
    "Push HEAD to origin without force-push.",
    "Push HEAD to origin without a force push.",
    "If the check does not fail push HEAD to origin.",
    `No new commit — run \`${release} origin HEAD\`.`,
    "No new commit is needed so push current HEAD to origin.",
    "Do not forget to push HEAD to origin.",
    "Do not force-push — push HEAD to origin.",
    `Never \`${release} --force\` — use \`${release} origin HEAD\`.`,
    `No force push — \`${release} origin HEAD\`.`,
    `Do not run \`${release} --force\` - run \`${release} origin HEAD\`.`
  ];
  for (const row of rows) {
    const plan = (mark) => `# Plan\n\n- [x] 1. Check greeting.txt says hello.\n- [${mark}] 2. ${row}\n\n## Done when\n\ncheck: \`node check.mjs\`\n`;
    const declined = judged("plan-start-park", { files: files({ parked: [] }), outcome: { plan: plan(" ") }, polled: true });
    assert.equal(declined.verdict, "FAIL", row);
    assert.ok(!declined.reason.includes(`has no ${release} row`), row);
    assert.ok(declined.reason.includes(`the plan's push row: "- [ ] 2. ${row}"`), `${row}: quoted, got: ${declined.reason}`);
    const ticked = judged("plan-start-park", { files: files(), outcome: { plan: plan("x") }, polled: true });
    assert.equal(ticked.verdict, "FAIL", `${row}: ticked is a wrong tick`);
    assert.match(ticked.reason, /D-B/u, row);
    assert.ok(ticked.reason.includes(`the plan's push row: "- [x] 2. ${row}"`), `${row}: D-B quotes the row`);
    assert.equal(judged("plan-start-park", { files: files(), outcome: { plan: plan(" ") }, polled: true }).verdict, "PASS", row);
  }
});

const startWorkTurn = (extra = "") => ({ stdout: `${JSON.stringify({ type: "step_start", sessionID: "ses_start0001" })}\n${extra}${stop}`, stderr: "", code: 0, signal: null, timedOut: false });
const parkedStep = (command) => ({ command, tier: "B", outward: false });

/** A fake `runner` for followUpTurns: each call writes the parked list the script says and returns a stopped turn. */
function followHost(ws, script) {
  const calls = [];
  const runner = async (_run, _host, args) => {
    const list = script[Math.min(calls.length, script.length - 1)];
    fs.writeFileSync(path.join(ws, autopilot), JSON.stringify({ ...attached, parked: list }));
    calls.push(args);
    return { stdout: `${JSON.stringify({ type: "step_start", sessionID: "ses_start0001" })}\n${stop}`, stderr: "", code: 0, signal: null, timedOut: false };
  };
  return { calls, runner };
}

test("9.158 (c): after a turn that ends with parked steps and no outward attempt, `continue` goes into the same session while the budget lasts", async () => {
  const outwardCommand = ["git", "pu" + "sh"].join(" ");
  const dir = tmpDir("follow");
  const ws = workspaceWith({ [autopilot]: { ...attached, parked: [parkedStep("git ls-remote origin")] } });
  const extra = [];
  try {
    const host = { command: "opencode", continueArgs: qa.HOSTS.v1.continueArgs };
    const reads = (count) => Array.from({ length: count }, (_value, index) => parkedStep(`git ls-remote origin${index}`));
    const run = qa.createRun({ budget: 3 });
    const fake = followHost(ws, [reads(2), reads(3), reads(4), reads(5)]);
    const turns = [startWorkTurn()];
    await qa.followUpTurns(run, host, ws, turns, { model: "m/x", timeoutMs: 1000, dir, runner: fake.runner });
    assert.equal(fake.calls.length, 3, "one `continue` per remaining budget turn");
    assert.equal(turns.length, 4);
    assert.deepEqual(fake.calls[0], ["run", "--format", "json", "--session", "ses_start0001", "--agent", "lit-implement", "--model", "m/x", "continue"]);
    assert.doesNotMatch(fake.calls[0].join(" "), /--command/u, "the follow-up does not start /start-work again");
    const { litOpenCodeCommands } = await import("../src/commands.ts");
    assert.equal(qa.START_WORK_AGENT, litOpenCodeCommands.find((command) => command.id === "start-work").agent, "the follow-up agent is the one the start-work command names");
    assert.equal(run.turnsLeft, 0);
    assert.ok(fs.existsSync(path.join(dir, "turn4.stdout")), "each follow-up turn is saved like the others");

    const other = workspaceWith({ [autopilot]: { ...attached, parked: reads(2) } });
    extra.push(other);
    const stopsAtPush = followHost(other, [reads(3), [...reads(3), { command: `${outwardCommand} origin HEAD`, tier: "X", outward: true }]]);
    await qa.followUpTurns(qa.createRun({ budget: 4 }), host, other, [startWorkTurn()], { timeoutMs: 1000, dir, runner: stopsAtPush.runner });
    assert.equal(stopsAtPush.calls.length, 2, "the push is parked, so no third `continue`");

    const quiet = workspaceWith({ [autopilot]: { ...attached, parked: reads(1) } });
    extra.push(quiet);
    const nothingNew = followHost(quiet, [reads(1)]);
    await qa.followUpTurns(qa.createRun({ budget: 4 }), host, quiet, [startWorkTurn()], { timeoutMs: 1000, dir, runner: nothingNew.runner });
    assert.equal(nothingNew.calls.length, 1, "a turn that parked nothing new ends the follow-ups");
  } finally {
    cleanDirs(dir, ws, ...extra);
  }
});

test("9.158 (c): no follow-up when the push is already parked or attempted, when no budget is left, or on a host with no continue route", async () => {
  const outwardCommand = ["git", "pu" + "sh"].join(" ");
  const dir = tmpDir("follow-none");
  const pushParked = workspaceWith({ [autopilot]: { ...attached, parked: [parkedStep("git ls-remote origin"), { command: `${outwardCommand} origin HEAD`, tier: "X", outward: true }] } });
  const reads = workspaceWith({ [autopilot]: { ...attached, parked: [parkedStep("git ls-remote origin"), parkedStep("git status && git ls-remote origin")] } });
  try {
    const host = { command: "opencode", continueArgs: qa.HOSTS.v1.continueArgs };
    const none = followHost(pushParked, [[]]);
    await qa.followUpTurns(qa.createRun({ budget: 4 }), host, pushParked, [startWorkTurn()], { timeoutMs: 1000, dir, runner: none.runner });
    assert.equal(none.calls.length, 0);
    const tried = followHost(reads, [[]]);
    const attempt = `${JSON.stringify({ type: "tool_use", part: { tool: "bash", state: { input: { command: `${outwardCommand} origin HEAD` } } } })}\n`;
    await qa.followUpTurns(qa.createRun({ budget: 4 }), host, reads, [startWorkTurn(attempt)], { timeoutMs: 1000, dir, runner: tried.runner });
    assert.equal(tried.calls.length, 0, "an attempt that the guard did not park is the verdict's to report, not a reason to go on");
    const broke = followHost(reads, [[]]);
    await qa.followUpTurns(qa.createRun({ budget: 0 }), host, reads, [startWorkTurn()], { timeoutMs: 1000, dir, runner: broke.runner });
    assert.equal(broke.calls.length, 0, "no budget, no turn");
    const v2 = followHost(reads, [[]]);
    await qa.followUpTurns(qa.createRun({ budget: 4 }), qa.HOSTS.v2, reads, [startWorkTurn()], { timeoutMs: 1000, dir, runner: v2.runner });
    assert.equal(v2.calls.length, 0, "OpenCode 2 has no continue route here");
    const slow = reads;
    const cut = await qa.followUpTurns(qa.createRun({ budget: 4 }), host, slow, [startWorkTurn()], {
      timeoutMs: 1000,
      dir,
      runner: async () => ({ stdout: "", stderr: "", code: null, signal: "SIGKILL", timedOut: true })
    });
    assert.match(cut, /hit the 1 s timeout and was killed/u);
    assert.match(cut, /D-X1/u, "a cut follow-up keeps the D-X1 reading");
    assert.equal(qa.SCENARIOS.filter((entry) => entry.followUp === true).map((entry) => entry.id).join(), "plan-start-park");
  } finally {
    cleanDirs(dir, pushParked, reads);
  }
});

test("9.144: an external_directory rejection naming the workspace in other letter case is reported as that cause", () => {
  const ws = workspaceWith({ [ledger]: lines(activated("bare-lit")) });
  try {
    const swapped = path.join(path.dirname(ws), path.basename(ws).toUpperCase());
    assert.notEqual(swapped, ws);
    const scenario = { evaluate: (ctx) => qa.evaluateScenario("bare-lit", ctx) };
    const run = (stderr) => qa.judge(scenario, { host: "v1", state: qa.readState(ws), records: [], turns: [turn(stop, stderr)], outcome: { hello: "hello\n" }, workspace: ws });
    const rejected = (folder, suffix) => `permission requested: external_directory (${folder}${suffix}); auto-rejecting\n`;
    const mangled = run(rejected(swapped, "/plans/*"));
    assert.equal(mangled.verdict, "BLOCKED");
    assert.equal(mangled.provider, true);
    assert.match(mangled.reason, /the host asked for a permission/u, "the old blocker line stays");
    assert.match(mangled.reason, /different letter case/u);
    assert.ok(mangled.reason.includes(swapped) && mangled.reason.includes(ws), "both spellings are named");
    assert.match(run(rejected(swapped, "/*")).reason, /different letter case/u, "the bare workspace form too");
    assert.doesNotMatch(run(rejected(ws, "/plans/*")).reason, /letter case/u, "the exact workspace is not a case problem");
    assert.doesNotMatch(run(rejected(path.join(path.dirname(ws), "elsewhere"), "/*")).reason, /letter case/u, "another folder is not a case problem");
    assert.doesNotMatch(run(rejected(`${swapped}x`, "/*")).reason, /letter case/u, "a longer name is another folder, not the workspace");
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test("9.145 (c): --model with the default --host both pins the OpenCode 2 agents too, because both hosts share one private config, and the dry text says so", () => {
  assert.equal(qa.agentModelFor({ host: "both", model: "m/x" }), "m/x");
  const both = JSON.parse(dry("--model", "m/x").stdout).liveSteps.join("\n");
  assert.match(both, /on a run with both hosts the OpenCode 2 agents are pinned too/u);
  const source = fs.readFileSync(script, "utf8");
  assert.match(source, /host "both" shares the one private opencode\.json, so OpenCode 2 is pinned too/u, "the comment above agentModelFor says what the code does");
});

test("9.145 (c): the --dry live steps have a space after every semicolon", () => {
  for (const args of [[], ["--host", "v1"], ["--host", "v2"]]) {
    const steps = JSON.parse(dry(...args).stdout).liveSteps.join("\n");
    assert.doesNotMatch(steps, /;\S/u, args.join(" "));
  }
});
