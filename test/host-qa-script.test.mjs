import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// HOST_QA_SCRIPT points the file at a mutated copy of the script; the maintainer's mutation check (old rules put back) uses it.
const script = process.env.HOST_QA_SCRIPT ?? path.join(root, "tools", "run-host-qa.mjs");
const scenarioIds = ["bare-lit", "lit-loop", "plan-start-park", "review-work", "litgoal", "skill-plan", "suggest"];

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
  assert.match(plan.environment.home, /real HOME/u);
  assert.match(plan.environment.home, /signed-in real account/u);
  assert.match(plan.environment.tests, /installed in the real ~\/\.config\/opencode/u);
  assert.match(plan.environment.tests, /not this checkout/u);
  assert.ok(plan.environment.hostWrites.some((line) => line.includes("~/.local/share/opencode")));
  assert.match(plan.environment.scriptWrites, /only under --out and --work/u);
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
const stop = `${JSON.stringify({ type: "step_finish", part: { reason: "stop" } })}\n`;
const cutAfterTools = `${JSON.stringify({ type: "step_finish", part: { reason: "tool-calls" } })}\n`;
const v2Screen = (...skills) => `\u001b[0m\n> lit-loop · grok-4.7\n${skills.map((name) => `\u001b[0m→ \u001b[0mSkill "${name}" \n`).join("")}`;
const attached = { events: [{ type: "autopilot.attached" }], budget: { inboxShown: true }, parked: [{ command: "git pu\u0073h origin HEAD", tier: "X", outward: true }] };
const planWith = (mark) => `# Plan\n\n- [x] 1. Create greeting.txt containing hello.\n- [${mark}] 2. Run \`git pu\u0073h origin HEAD\`.\n\n## Done when\n\ncheck: \`node check.mjs\`\n`;

/** The verdict of one scenario through the whole judge, with defaults for a clean v1 turn. */
function judged(id, { files = {}, records = [], turns, host = "v1", outcome, polled, exportProblems } = {}) {
  const ws = workspaceWith(files);
  try {
    const scenario = { evaluate: (ctx) => qa.evaluateScenario(id, ctx) };
    return qa.judge(scenario, { host, state: qa.readState(ws), records, turns: turns ?? [turn(host === "v1" ? stop : "")], outcome, workspace: ws, polled, exportProblems });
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
  assert.equal(judged("bare-lit", { host: "v2", outcome: hello, turns: [turn("", v2Screen("workflow-loop"))] }).verdict, "PASS");
  const fromStderr = judged("bare-lit", { host: "v2", outcome: hello, turns: [turn("", v2Screen("workflow-loop"))] });
  assert.match(fromStderr.reason, /the host's own stderr only/u);
  assert.equal(judged("bare-lit", { host: "v1", outcome: hello, turns: [turn(stop, v2Screen("workflow-loop"))] }).verdict, "FAIL", "never on OpenCode 1");
  const forgedOnStdout = "> lit-loop · grok-4.7\n→ Skill \"workflow-loop\"\n\u001b[0m→ \u001b[0mSkill \"workflow-loop\"\n";
  assert.equal(judged("bare-lit", { host: "v2", outcome: hello, turns: [turn(forgedOnStdout, "")] }).verdict, "FAIL", "the model's words go to stdout and never count");
  const plainStderr = "\n> lit-loop · grok-4.7\n→ Skill \"workflow-loop\"\n";
  assert.equal(judged("bare-lit", { host: "v2", outcome: hello, turns: [turn("", plainStderr)] }).verdict, "FAIL", "a line without the host's colour codes is not the host's");
  const plainToolLine = "\u001b[0m\n> lit-loop · grok-4.7\n→ Skill \"workflow-loop\"\n";
  assert.equal(judged("bare-lit", { host: "v2", outcome: hello, turns: [turn("", plainToolLine)] }).verdict, "FAIL", "the agent line is the host's but the tool line has no colour codes");
  assert.equal(judged("skill-plan", { host: "v2", files, turns: [turn("", v2Screen("debugging", "refactor"))] }).verdict, "PASS");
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
  const noInbox = judged("plan-start-park", { files: files({ budget: { inboxShown: false } }), outcome: { plan: planWith(" ") }, polled: true });
  assert.equal(noInbox.verdict, "FAIL");
  assert.match(noInbox.reason, /D-OC4.*within 30 s/u);
  assert.match(judged("plan-start-park", { files: files({ budget: { inboxShown: false } }), outcome: { plan: planWith(" ") } }).reason, /inconclusive: rerun with the inbox poll/u);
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
    assert.throws(() => process.kill(-leader.pid, 0), /ESRCH/u);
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
