// Part 2 screen cells: H01, H03, H04, H06, H08, X28, X29, X31, X33, X34.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runCli } from "../src/cli.ts";
import { runWorkflowCheckCommand } from "../src/cli/workflow-commands.ts";
import { evidenceReport } from "../src/cli/evidence-command.ts";
import { runUpdateCommand } from "../src/cli/update-uninstall.ts";
import { buildMissionView } from "../src/tui/mission-model.ts";
import { readWorkState } from "../src/tui/mission-model.ts";
import { waitingOnYou } from "../src/tui/mission-looks.ts";
import { createWorkReader, readCardInput } from "../src/tui/mission-source.ts";
import { statusCard } from "../src/tui/mission-band.ts";
import { missionCard } from "../src/tui/mission-card.ts";
import { paletteFromTheme } from "../src/tui/mission-text.ts";
import { idleMotion, sampleMotion } from "../src/tui/mission-motion.ts";
import {
  addTurnUsage,
  appLookPlan,
  clipPrompt,
  colorDepth,
  emptyTurn,
  finishNotice,
  formatEvidence,
  formatRunsOut,
  formatStatusLine,
  formatTurnWeight,
  handoffStatusMark,
  motionRuns,
  oneToast,
  paintStatus,
  parkNoticeText,
  readHandoffMark,
  runHold,
  runsOutMs,
  screenChanges,
  spinnerCaption,
  takeParkNotice,
  workStageText
} from "../src/tui/screen-status.ts";

const hour = 3_600_000;
const palette = paletteFromTheme(undefined);
const plain = (lines) => lines.map((line) => line.map((segment) => segment.text).join("")).join("\n");

function tempDir() {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-screen-")));
}

test("H01 case 1: model, 1m window at 40%, 5h 20%, weekly 60% and branch are all shown", () => {
  const line = formatStatusLine({
    model: "gpt-6",
    contextPercent: 40,
    windowTokens: 1_000_000,
    limits: [
      { label: "5h", percent: 20 },
      { label: "1w", percent: 60 }
    ],
    branch: "main"
  });
  assert.match(line, /gpt-6/u);
  assert.match(line, /ctx 40% 1m/u);
  assert.match(line, /5h 20%/u);
  assert.match(line, /1w 60%/u);
  assert.match(line, /main/u);
});

test("H01 case 2: a payload without limit fields draws no 5h or weekly segment", () => {
  const line = formatStatusLine({ model: "gpt-6", contextPercent: 40, windowTokens: 200_000, branch: "main" });
  assert.match(line, /ctx 40% 200k/u);
  assert.doesNotMatch(line, /5h|1w/u);
  assert.equal((line.match(/%/gu) ?? []).length, 1);
});

test("H01 case 3: 5h at 80% after 1 hour of a 5-hour window warns with a rough run-out", () => {
  const out = runsOutMs({ percent: 80, elapsedMs: hour, windowMs: 5 * hour });
  assert.ok(out !== null && out < hour);
  const line = formatStatusLine({
    limits: [{ label: "5h", percent: 80, elapsedMs: hour, windowMs: 5 * hour }]
  });
  assert.match(line, /5h 80%/u);
  assert.match(line, new RegExp(`out ${formatRunsOut(out)}`, "u"));
});

test("H01 case 4: 5h at 10% after 4 hours lasts to its reset, so there is no run-out warning", () => {
  assert.equal(runsOutMs({ percent: 10, elapsedMs: 4 * hour, windowMs: 5 * hour }), null);
  const line = formatStatusLine({
    limits: [{ label: "5h", percent: 10, elapsedMs: 4 * hour, windowMs: 5 * hour }]
  });
  assert.match(line, /5h 10%/u);
  assert.doesNotMatch(line, /out /u);
});

test("H01 case 5: a 300-character prompt is clipped and control characters become spaces", () => {
  const raw = `hello\u0007${"x".repeat(294)}`;
  assert.equal(raw.length, 300);
  const clipped = clipPrompt(raw);
  assert.ok(clipped.length < raw.length);
  assert.match(clipped, /\.\.\.$/u);
  assert.equal(clipped.includes("\u0007"), false);
  const line = formatStatusLine({ model: "gpt-6", prompt: raw });
  assert.match(line, /hello /u);
  assert.equal(line.includes("\u0007"), false);
});

test("H03 case 1: two requests sum to turn +1.7k and cache 91%", () => {
  let weight = emptyTurn();
  weight = addTurnUsage(weight, { input: 1000, created: 200, read: 8000 });
  weight = addTurnUsage(weight, { input: 500, created: 0, read: 9000 });
  assert.equal(formatTurnWeight(weight), "turn +1.7k · cache 91%");
});

test("H03 case 2: no usage this turn hides the segment", () => {
  assert.equal(formatTurnWeight(emptyTurn()), undefined);
  assert.equal(formatTurnWeight(undefined), undefined);
});

test("H03 case 3: usage without a cache field shows turn weight only", () => {
  const weight = addTurnUsage(emptyTurn(), { input: 950 });
  assert.equal(formatTurnWeight(weight), "turn +950");
  assert.doesNotMatch(formatTurnWeight(weight), /cache/u);
});

test("H03 case 4: a negative or text count counts as 0 and does not throw", () => {
  const weight = addTurnUsage(emptyTurn(), { input: 10, created: "nope", read: -3 });
  assert.equal(formatTurnWeight(weight), "turn +10 · cache 0%");
});

test("H03 case 5: a new turn starts from empty figures", () => {
  const used = addTurnUsage(emptyTurn(), { input: 1000, created: 0, read: 1000 });
  assert.equal(formatTurnWeight(emptyTurn()), undefined);
  assert.match(formatTurnWeight(used), /turn \+1\.0k/u);
});

test("H04 X34 case 1: NO_COLOR paints no escape bytes", () => {
  const depth = colorDepth({ NO_COLOR: "1", COLORTERM: "truecolor", TERM: "xterm-256color" });
  assert.equal(depth, "plain");
  const painted = paintStatus("ctx 40%", depth);
  assert.equal(painted, "ctx 40%");
  assert.equal(painted.includes("\u001b"), false);
});

test("H04 X34 case 2: TERM=xterm-256color with no COLORTERM is 256-colour", () => {
  assert.equal(colorDepth({ TERM: "xterm-256color", LANG: "en_US.UTF-8" }), "256");
  assert.match(paintStatus("ctx", "256"), /\u001b\[38;5;/u);
});

test("H04 X34 case 3: LITOPENCODE_HUD_COLOR_DEPTH=16 forces 16 colours on a truecolor terminal", () => {
  assert.equal(colorDepth({ TERM: "xterm-256color", COLORTERM: "truecolor", LITOPENCODE_HUD_COLOR_DEPTH: "16", LANG: "C.UTF-8" }), "16");
});

test("H04 case 5: config motion off stays off across a dry-run update and the card does not run", async () => {
  const dir = tempDir();
  try {
    const set = await runCli(["config", "motion", "off", "--root", dir]);
    assert.equal(set.exitCode, 0, set.stderr);
    const file = path.join(dir, "litopencode.json");
    const before = fs.readFileSync(file);
    const update = await runUpdateCommand(["--dry-run", "--root", dir], {
      currentVersion: "9.8.0",
      fetchLatestVersion: async () => "9.9.0"
    });
    assert.equal(update.exitCode, 0, update.stderr);
    assert.match(update.stdout ?? "", /dry run/u);
    assert.deepEqual(fs.readFileSync(file), before);
    const stored = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(stored.motion, "off");
    assert.equal(motionRuns("off", true), false);
    assert.equal(motionRuns("full", false), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("H04: accent and appearance are settings, and the HUD env wins", async () => {
  const dir = tempDir();
  try {
    const accent = await runCli(["config", "accent", "lime", "--root", dir]);
    assert.equal(accent.exitCode, 0, accent.stderr);
    const appearance = await runCli(["config", "appearance", "light", "--root", dir]);
    assert.equal(appearance.exitCode, 0, appearance.stderr);
    const list = await runCli(["config", "--root", dir]);
    assert.match(list.stdout ?? "", /accent\s+lime/u);
    assert.match(list.stdout ?? "", /appearance\s+light/u);
    const { accentHex, appearanceMode } = await import("../src/tui/screen-status.ts");
    assert.equal(accentHex("lime"), "#9ece6a");
    assert.equal(appearanceMode({ LITOPENCODE_HUD_APPEARANCE: "dark" }, "light"), "dark");
    assert.equal(appearanceMode({}, "light"), "light");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("H06 case 1: notify finish and a 4-minute turn produce one notice with the duration", () => {
  assert.equal(finishNotice({ notify: "finish", elapsedMs: 4 * 60_000, title: "lit-loop" }), "LIT turn finished · lit-loop · 4m");
});

test("H06 case 2: notify off sends no finish notice", () => {
  assert.equal(finishNotice({ notify: "off", elapsedMs: 4 * 60_000, title: "lit-loop" }), undefined);
});

test("H06 case 3: a parked step is named once with lit approve and is not approved", () => {
  const seen = new Set();
  const command = ["npm", "publish"].join(" ");
  const step = { id: "step-1", command };
  const text = takeParkNotice(seen, step);
  assert.equal(text.includes(command), true);
  assert.match(text, /lit approve/u);
  assert.equal(seen.has("step-1"), true);
  assert.equal(parkNoticeText(step).startsWith("Parked"), true);
});

test("H06 case 4: the same parked step does not ping a second time", () => {
  const seen = new Set();
  const step = { id: "step-1", command: ["npm", "publish"].join(" ") };
  takeParkNotice(seen, step);
  assert.equal(takeParkNotice(seen, step), undefined);
});

test("H06 case 5: an escape byte in the parked command is a space", () => {
  const text = parkNoticeText({ id: "step-1", command: "echo\u001bhello" });
  assert.equal(text.includes("\u001b"), false);
  assert.match(text, /echo hello/u);
});

test("H08 case 1: parked steps with an open task stay a count and are not YOUR TURN", () => {
  assert.equal(runHold({ parked: 2, open: 1, blocked: 0, runnable: 0 }), undefined);
  assert.equal(workStageText({ parked: 2, hold: undefined }), "2 parked");
  const view = { active: true, warnings: [], hold: undefined };
  assert.equal(waitingOnYou(view, false, { asked: false, userSpokeLast: false, blockedReply: false, boundary: false, waitingReply: false }), false);
});

test("H08 case 2: every open task blocked and one runnable parked step needs approval", () => {
  assert.equal(runHold({ parked: 1, open: 2, blocked: 2, runnable: 1 }), "approval");
  assert.equal(workStageText({ parked: 1, hold: "approval" }), "paused · approval needed");
});

test("H08 case 3: every open task blocked and nothing runnable waits on you", () => {
  assert.equal(runHold({ parked: 0, open: 2, blocked: 2, runnable: 0 }), "user");
  assert.equal(workStageText({ parked: 0, hold: "user" }), "paused · waiting on you");
  const view = { active: true, warnings: [], hold: "user" };
  assert.equal(waitingOnYou(view, false, { asked: false, userSpokeLast: false, blockedReply: false, boundary: false, waitingReply: false }), true);
});

test("H08 case 4: a reply that opens with WAITING-ON-USER is YOUR TURN until the user types", () => {
  const state = {
    path: {},
    provider: [],
    vcs: {},
    session: {
      messages: () => [{ id: "a1", role: "assistant" }],
      todo: () => [],
      status: () => ({ type: "idle" }),
      permission: () => [],
      question: () => []
    },
    part: () => [{ type: "text", text: "WAITING-ON-USER: need the branch name" }]
  };
  const card = readCardInput(state, "ses");
  assert.equal(card.waitingReply, true);
  const waiting = waitingOnYou({ active: true, warnings: [] }, false, {
    asked: false,
    userSpokeLast: false,
    blockedReply: false,
    boundary: false,
    waitingReply: card.waitingReply === true
  });
  assert.equal(waiting, true);
  assert.equal(waitingOnYou({ active: true, warnings: [] }, false, {
    asked: false,
    userSpokeLast: true,
    blockedReply: false,
    boundary: false,
    waitingReply: true
  }), false);
});

test("H08 case 5: approving the step returns the card to the running stage", () => {
  const blockedPlan = "- [ ] 1. first\n  BLOCKED: need a key\n- [ ] 2. second\n  BLOCKED: need a file\n";
  const paused = readWorkState({
    schemaVersion: 3,
    sessionID: "ses",
    status: "active",
    history: [],
    plan: { path: "plans/p.md" },
    parkedBoundaries: [{ id: "b1", action: "execute", root: "/tmp" }]
  }, "ses", blockedPlan);
  assert.equal(paused.hold, "approval");
  const openPlan = "- [x] 1. done\n- [ ] 2. next\n";
  const running = readWorkState({
    schemaVersion: 3,
    sessionID: "ses",
    status: "active",
    history: [],
    plan: { path: "plans/p.md" },
    parkedBoundaries: []
  }, "ses", openPlan);
  assert.equal(running.hold, undefined);
  assert.equal(running.parked, undefined);
  const view = buildMissionView({ marks: [{ at: Date.now() - 1000, mode: "start-work" }], todos: [], now: Date.now(), work: { status: "active", iterations: 1, parked: running.parked } });
  assert.equal(view.hold, undefined);
  assert.notEqual(view.phase, "done");
});

test("X28: evidence prints criteria, a quiet lane and a warned gate, and writes nothing", () => {
  const text = formatEvidence({
    criteria: [
      { id: "C1", status: "pass", evidence: "npm test" },
      { id: "C2", status: "pass", evidence: "node check" },
      { id: "C3", status: "open" }
    ],
    lanes: [
      { name: "helper", state: "working", quiet: true },
      { name: "busy", state: "working", quiet: false }
    ],
    gates: [{ name: "receipt", outcome: "warned" }]
  });
  assert.match(text, /C1 pass · npm test/u);
  assert.match(text, /C2 pass/u);
  assert.match(text, /C3 open/u);
  assert.match(text, /helper working quiet/u);
  assert.match(text, /busy working/u);
  assert.match(text, /receipt warned/u);
});

test("X28 case 4 and 5: the evidence command is read-only, and an empty project says each section is empty", async () => {
  const dir = tempDir();
  const goals = path.join(dir, ".litopencode", "litgoal", "lit-loop");
  fs.mkdirSync(goals, { recursive: true });
  const goalsFile = path.join(goals, "goals.json");
  fs.writeFileSync(goalsFile, "{}\n");
  const before = fs.statSync(goalsFile).mtimeMs;
  try {
    const empty = await runCli(["evidence", "--project", dir]);
    assert.equal(empty.exitCode, 0, empty.stderr);
    assert.match(empty.stdout ?? "", /criteria: empty/u);
    assert.match(empty.stdout ?? "", /lanes: empty/u);
    assert.match(empty.stdout ?? "", /gates: empty/u);
    assert.equal(fs.statSync(goalsFile).mtimeMs, before);
    assert.equal(fs.readFileSync(goalsFile, "utf8"), "{}\n");
    const help = await runCli(["help"]);
    assert.match(help.stdout ?? "", /litopencode evidence/u);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("X29 case 1 and 2: a discipline start and a stage change each raise one toast", () => {
  assert.equal(oneToast(screenChanges(undefined, { discipline: "lit-loop" })), undefined);
  assert.equal(oneToast(screenChanges({}, { discipline: "lit-loop" })), "lit-loop");
  assert.equal(oneToast(screenChanges({ stage: "RED" }, { stage: "GREEN" })), "GREEN");
});

test("X29 case 3: three changes in one gap collapse to one toast and +2 more", () => {
  const changes = screenChanges(
    { discipline: "lit", stage: "RED", goal: "" },
    { discipline: "lit-loop", stage: "GREEN", goal: "set" }
  );
  assert.equal(changes.length, 3);
  assert.equal(oneToast(changes), "lit-loop · +2 more");
});

test("X29 case 4: the same status on the next read raises no toast", () => {
  const snap = { discipline: "lit-loop", stage: "GREEN" };
  assert.deepEqual(screenChanges(snap, snap), []);
  assert.equal(oneToast(screenChanges(snap, snap)), undefined);
});

test("X29 case 5: the spinner names the workflow and its count", () => {
  const view = buildMissionView({
    marks: [{ at: Date.now() - 1000, mode: "lit-loop" }],
    todos: [{ content: "one", status: "completed" }, { content: "two", status: "pending" }, { content: "three", status: "pending" }],
    now: Date.now()
  });
  assert.equal(spinnerCaption(view), "lit-loop 1/3");
});

test("X31: handoff@60% while on, and handoff warning when the percent does not add up", () => {
  assert.equal(handoffStatusMark({ enabled: true, percent: 60 }), "handoff@60%");
  assert.equal(handoffStatusMark({ enabled: true, percent: 150 }), "handoff ⚠");
  assert.equal(handoffStatusMark({ enabled: false, percent: 60 }), undefined);
  const dir = tempDir();
  try {
    const file = path.join(dir, "auto-handoff.json");
    fs.writeFileSync(file, JSON.stringify({ enabled: true, percent: 150 }));
    assert.equal(readHandoffMark(file), "handoff ⚠");
    fs.writeFileSync(file, JSON.stringify({ enabled: true, percent: 65 }));
    assert.equal(readHandoffMark(file), "handoff@65%");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("X33: look off and a terminal session make no theme call and no motion", () => {
  assert.deepEqual(appLookPlan({ surface: "app", look: "off", stage: "lit-loop" }), { theme: false, motion: false });
  assert.deepEqual(appLookPlan({ surface: "terminal", look: "on", stage: "lit-loop" }), { theme: false, motion: false });
  assert.deepEqual(appLookPlan({ surface: "app", look: "still", stage: "lit-loop" }), { theme: true, motion: false });
  const moving = appLookPlan({ surface: "app", look: "on", stage: "lit-loop" });
  assert.equal(moving.theme, true);
  assert.equal(moving.motion, true);
});

test("H01: the wide card bottom keeps model, window and branch when those figures are passed", () => {
  const now = Date.now();
  const view = buildMissionView({ marks: [{ at: now - 1000, mode: "lit-loop" }], todos: [], now });
  const frame = sampleMotion(idleMotion, now);
  const lines = statusCard({
    view,
    frame,
    chips: [],
    figures: {
      contextPercent: 40,
      inLane: false,
      branch: "main",
      model: "gpt-6",
      windowTokens: 1_000_000,
      handoff: "handoff@65%"
    }
  }, palette, 120);
  const bottom = plain(lines);
  assert.match(bottom, /gpt-6/u);
  assert.match(bottom, /1m/u);
  assert.match(bottom, /handoff@65%/u);
  assert.match(bottom, /main/u);
});

test("H01: a control byte in a model label is clipped before the line is drawn", () => {
  const line = formatStatusLine({ model: `gpt${String.fromCharCode(7)}6`, contextPercent: 40, limits: [{ label: `5h${String.fromCharCode(7)}`, percent: 20 }] });
  assert.equal(line.includes(String.fromCharCode(7)), false);
  assert.match(line, /gpt 6/u);
  assert.match(line, /5h/u);
});

test("H08: the work reader uses the plan file and the parked steps schema 3 writes", () => {
  const dir = tempDir();
  try {
    const planFile = path.join(dir, "plan.md");
    fs.writeFileSync(planFile, "- [ ] 1. first\n  BLOCKED: need a key\n");
    const stateDir = path.join(dir, ".litopencode", "litgoal", "lit-loop");
    fs.mkdirSync(stateDir, { recursive: true });
    fs.writeFileSync(path.join(stateDir, "work-schema-3.json"), JSON.stringify({
      schemaVersion: 3,
      sessionID: "ses",
      status: "active",
      history: [],
      plan: { path: planFile },
      parkedBoundaries: [{ id: "b1", action: "execute", root: dir }]
    }));
    const work = createWorkReader()(dir, "ses");
    assert.equal(work.hold, "approval");
    assert.equal(work.parked, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("X28: workflow-check writes the gates evidence reads", async () => {
  const dir = tempDir();
  try {
    const checked = await runWorkflowCheckCommand(["--root", dir], {});
    assert.equal(checked.exitCode === 0 || checked.exitCode === 1, true);
    const report = evidenceReport(dir);
    assert.match(report, /config_readable/u);
    assert.equal(fs.existsSync(path.join(dir, ".litopencode", "gates.json")), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("H01: the card reads the model and window from the session the host sent", () => {
  const state = {
    path: {},
    provider: [{ id: "openai", models: { "gpt-6": { limit: { context: 1_000_000 } } } }],
    vcs: { branch: "main" },
    session: {
      messages: () => [{ id: "a1", role: "assistant", providerID: "openai", modelID: "gpt-6", tokens: { input: 1000, output: 10, cache: { read: 0, write: 0 } } }],
      todo: () => [],
      status: () => ({ type: "idle" }),
      permission: () => [],
      question: () => []
    },
    part: () => []
  };
  const card = readCardInput(state, "ses");
  assert.equal(card.model, "gpt-6");
  assert.equal(card.windowTokens, 1_000_000);
  assert.match(card.turn, /turn \+/u);
  const now = Date.now();
  const view = buildMissionView({ marks: [{ at: now - 1000, mode: "lit-loop" }], todos: [], now });
  const bottom = plain(statusCard({
    view,
    frame: sampleMotion(idleMotion, now),
    chips: [],
    figures: { contextPercent: card.contextPercent, inLane: false, model: card.model, windowTokens: card.windowTokens, turn: card.turn, branch: card.branch }
  }, palette, 120));
  assert.match(bottom, /gpt-6/u);
  assert.match(bottom, /1m/u);
  assert.match(bottom, /turn \+/u);
});

test("H01: the compact one-line card carries the status tail when it fits", () => {
  const now = Date.now();
  const view = buildMissionView({ marks: [{ at: now - 1000, mode: "lit-loop" }], todos: [], now });
  const input = {
    view,
    frame: sampleMotion(idleMotion, now),
    chips: [],
    figures: { contextPercent: 40, inLane: false, model: "gpt-6" }
  };
  const wide = plain(missionCard(input, palette, 39));
  assert.match(wide, /gpt-6/u);
  assert.match(wide, /ctx 40%/u);
  assert.equal(wide.trim().split("\n").length, 1);
  const narrow = plain(missionCard(input, palette, 24));
  assert.equal(narrow.trim().split("\n").length, 1);
  assert.doesNotMatch(narrow, /gpt-6/u);
});
