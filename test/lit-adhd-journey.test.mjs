// The lit adhd recap as a journey map (`lit adhd recap`, Mockup A of 2026-12-19): finished plans as
// stations on one route in date order, what runs now, what waits on the user (unpushed commits of the
// worktrees HANDOFF names, parked steps, HANDOFF "Ask" items, cancelled runs), the distance to the
// north star read from a plan's own north-star table, and one heavy-framed next step. Every number is
// read from a fixture record; a gauge appears only when both of its numbers are recorded.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { buildStore } from "../test-support/rewind-store.mjs";
import { collect as collectRewind, journeyOutput } from "../skills/lit-adhd/scripts/rewind.mjs";
import { displayWidth, parseHandoffJourney, renderJourney, renderJourneyMarkdown } from "../skills/lit-adhd/scripts/journey.mjs";

// A suite run inside a herdr pane must not count the real panes as lanes.
delete process.env.HERDR_ENV;

const engine = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "lit-adhd", "scripts", "rewind.mjs");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const cleanups = [];
afterEach(() => {
  while (cleanups.length) rmSync(cleanups.pop(), { recursive: true, force: true });
});

const at = (ms) => new Date(ms);
const mmdd = (ms) => `${String(at(ms).getMonth() + 1).padStart(2, "0")}-${String(at(ms).getDate()).padStart(2, "0")}`;
const hhmm = (ms) => `${String(at(ms).getHours()).padStart(2, "0")}:${String(at(ms).getMinutes()).padStart(2, "0")}`;
const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@example.test", ...args], { stdio: "ignore" });

const plan = (title, rows, extra = "") => `# ${title}\n\n${extra}## TL;DR (For humans)\n\n**What you'll get:** something.\n\n## Todos\n\n${rows.join("\n")}\n`;

// A workspace with three finished plans (one with only IMPOSSIBLE rows left), a north-star plan, a start-work
// run (`run: "active"` with a parked step, or `"cancelled"` on the plan the next station shows), two background
// lanes with their reports, and a worktree named by HANDOFF that holds two commits not pushed yet.
const workspace = ({ now = Date.now(), northStar = "known", reports = "all", lanes = true, dropped = false, run = "cancelled" } = {}) => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "adhd-journey-")));
  cleanups.push(home);
  const repo = join(home, "repo");
  const plans = join(repo, "plans");
  mkdirSync(plans, { recursive: true });
  const put = (name, text, ageMs) => {
    const path = join(plans, name);
    writeFileSync(path, text);
    utimesSync(path, at(now - ageMs), at(now - ageMs));
  };
  put("2026-12-10-alpha.md", plan("2026-12-10-alpha — Work Plan", ["- [x] 1. One", "- [x] 2. Two", "- [x] 3. Three"], "Summary-ko: 알파 작업을 끝냄\n\n"), 5 * DAY);
  put("2026-12-12-beta.md", plan("Beta release", ["- [x] 1. One", "- [x] 2. Two"]), 3 * DAY);
  put("2026-12-13-gamma.md", plan("Gamma port", ["- [x] 1. One", "- [x] 2. Two", "- [ ] 3. Cowork tab\n  IMPOSSIBLE: the app has no Cowork tab"]), 2 * DAY);
  const measures = northStar === "unknown"
    ? "| Score | not below vanilla | row 2 |\n| Cost | ≤ 1.10x | the bench, someday |\n"
    : "| Score | not below vanilla | the bench (row 2) |\n| Cost | ≤ 1.10x | row 2 |\n| Human touches | 0 | row 1 tmux QA |\n";
  put(
    "2026-12-14-north.md",
    `# North work\n\n## New north star\n\n| Measure | Bar | How it is measured |\n|---|---|---|\n${measures}\n## Todos\n\n- [x] 1. Zero-touch QA\n  PASS (0 touches)\n- [ ] 2. The cost check\n  Run 1: costRatio 1.41 (FAIL).\n  Final build 2026-12-16 (abc): bar NOT MET (see evidence).\n- [ ] 3. Docs\n`,
    4 * DAY,
  );
  if (northStar === "none") rmSync(join(plans, "2026-12-14-north.md"));
  put("2026-12-15-delta.md", plan("Delta HUD version", ["- [ ] 1. Show `v<version>` in the HUD", "- [ ] 2. Two", "- [ ] 3. Three", "- [x] 4. Four"]), HOUR);
  if (dropped) put("2026-12-11-zeta.md", plan("Zeta gold mode", ["- [x] 1. One", "- [ ] 2. Two", "- [ ] 3. Three"], "**Status:** dropped (maintainer, 2026-12-15)\n\n"), 4 * DAY);
  put("2026-12-16-epsilon.md", plan("Epsilon run", ["- [x] 1. One", "- [ ] 2. Two"]), 2 * HOUR);
  const loop = join(repo, ".litopencode", "litgoal", "lit-loop");
  mkdirSync(loop, { recursive: true });
  const record = run === "active"
    ? { status: "active", plan: join(plans, "2026-12-16-epsilon.md"), updatedAt: at(now - 5 * 60_000).toISOString(), parkedBoundaries: [{ id: "p1", action: "bash", root: repo, hits: 1 }] }
    : { status: "cancelled", plan: join(plans, "2026-12-15-delta.md"), updatedAt: at(now - 30 * 60_000).toISOString(), parkedBoundaries: [] };
  writeFileSync(join(loop, "work-schema-3.json"), JSON.stringify({ schemaVersion: 3, workId: "w1", sessionID: "ses_other", status: record.status, plan: { path: record.plan }, pendingBoundary: null, parkedBoundaries: record.parkedBoundaries, updatedAt: record.updatedAt }));
  const reportDir = join(home, "scratch", "reports");
  mkdirSync(join(reportDir, "b"), { recursive: true });
  writeFileSync(join(reportDir, "a.md"), "done\n");
  if (reports === "all") writeFileSync(join(reportDir, "b", "report.md"), "done\n");
  // The lane's worktree is a real repository with a remote, two commits ahead of it.
  const lane = join(repo, ".worktrees", "lane-x");
  const remote = join(home, "remote.git");
  mkdirSync(lane, { recursive: true });
  execFileSync("git", ["init", "-q", "--bare", remote], { stdio: "ignore" });
  git(lane, "init", "-q", "-b", "main");
  git(lane, "commit", "-q", "--allow-empty", "-m", "first");
  git(lane, "remote", "add", "origin", remote);
  git(lane, "push", "-q", "-u", "origin", "main");
  git(lane, "commit", "-q", "--allow-empty", "-m", "second");
  git(lane, "commit", "-q", "--allow-empty", "-m", "third");
  const table = lanes
    ? `  | Lane | Work | Worktree | Report |\n  |---|---|---|---|\n  | A | Fix the deps | \`.worktrees/lane-x\` | \`${join(reportDir, "a.md")}\` |\n  | B | Fix the update | \`.worktrees/lane-y\` | \`.../reports/b/report.md\` |\n`
    : "";
  writeFileSync(join(repo, "HANDOFF.md"), `# HANDOFF: 2026-12-19 — two lanes running; alpha shipped\n\n## Current State\n- Two lanes run.\n\n${table}\n## Next Steps\n1. Wait for the lanes, or check that each \`report.md\` exists.\n2. Re-run each lane's key gate yourself.\n   - sub item\n3. Ask the user about the release zip.\n`);
  return { home, repo, now };
};

const collect = (ws, extra = {}) => collectRewind({ root: ws.repo, db: join(ws.home, "none.db"), storage: join(ws.home, "none"), now: ws.now, journey: true, ...extra });
const journeyOf = async (ws, extra) => (await collect(ws, extra)).journey;
const widest = (text) => Math.max(...text.split("\n").map((line) => displayWidth(line)));
const strip = (text) => text.replace(/\x1b\[[0-9;]*m/gu, "");
const tty = (columns = 100) => ({ isTTY: true, columns });

describe("lit adhd recap: the journey map", () => {
  it("puts finished plans on one route in date order, then what runs now, then the next plan, then the star", async () => {
    const ws = workspace({ run: "active" });
    const journey = await journeyOf(ws);
    assert.deepEqual(journey.stations.map(({ mark, kind, plan: name }) => `${mark}:${kind}:${name ?? "-"}`), [
      "done:plan:plans/2026-12-10-alpha.md",
      "done:plan:plans/2026-12-12-beta.md",
      "impossible:plan:plans/2026-12-13-gamma.md",
      "now:run:plans/2026-12-16-epsilon.md",
      "now:lanes:-",
      "next:plan:plans/2026-12-15-delta.md",
    ]);
    // A row that only shows `<version>` in inline code is not a scaffold placeholder: the plan counts.
    assert.deepEqual([journey.stations[5].done, journey.stations[5].total], [1, 4]);
    assert.equal(journey.stations[2].impossible, "the app has no Cowork tab");
    const text = renderJourney(journey, { lang: "ko", width: 100 });
    const route = text.split("\n").find((line) => line.includes("★"));
    assert.match(route, /^│ ✓━+✓━+◐━+●━+●┄+○┄+★ +│$/u);
    const list = text.split("\n").filter((line) => /^│ \d [✓◐●○] /u.test(line)).map((line) => line.slice(2, 5));
    assert.deepEqual(list, ["1 ✓", "2 ✓", "3 ◐", "4 ●", "5 ●", "6 ○"]);
    assert.match(text, new RegExp(`1 ✓ ${mmdd(ws.now - 5 * DAY)}  알파 작업을 끝냄 +3/3  ██████████`, "u"));
    assert.match(text, /3 ◐ .*Gamma port +2\/3  ██████░░░░/u);
    assert.match(text, /5 ● .*레인 2개 +보고서 2\/2 있음 · 게이지 없음/u);
    assert.match(text, /◐ = 남은 줄은 모두 "할 수 없음" 기록: the app has no Cowork tab/u);
  });

  it("lists what waits on the user: unpushed commits, parked steps and HANDOFF asks, and a cancelled run to start again", async () => {
    const active = await journeyOf(workspace({ run: "active" }));
    assert.deepEqual(active.waiting.pushes, [{ name: "lane-x", ahead: 2 }]);
    assert.deepEqual(active.waiting.parked.map(({ plan: name, count }) => [name, count]), [["plans/2026-12-16-epsilon.md", 1]]);
    assert.deepEqual(active.waiting.asks, ["Ask the user about the release zip."]);
    assert.deepEqual(active.waiting.restarts, []);
    assert.equal(active.summary.waiting, 3);
    const ws = workspace();
    const journey = await journeyOf(ws);
    assert.deepEqual(journey.waiting.restarts.map(({ plan: name }) => name), ["plans/2026-12-15-delta.md"]);
    assert.equal(journey.summary.waiting, 3);
    const text = renderJourney(journey, { lang: "ko", width: 100 });
    assert.match(text, /⏳ push 허락 1건 \(하나씩 따로 yes\)/u);
    assert.match(text, /lane-x 2 커밋/u);
    assert.match(text, /⏳ Ask the user about the release zip\./u);
    assert.match(text, /⏳ 취소된 실행을 다시 시작할지: Delta HUD/u);
    assert.match(text, new RegExp(`✕ ${mmdd(ws.now - 30 * 60_000)} ${hhmm(ws.now - 30 * 60_000)} 실행 취소: Delta HUD version`, "u"));
    assert.match(renderJourney(active, { lang: "ko", width: 100 }), /⏳ 멈춘 단계 1개: Epsilon run/u);
    // A cancel whose plan is finished asks nothing.
    const done = workspace();
    writeFileSync(join(done.repo, "plans", "2026-12-15-delta.md"), plan("Delta HUD version", ["- [x] 1. One", "- [x] 2. Two"]));
    assert.deepEqual((await journeyOf(done)).waiting.restarts, []);
  });

  it("names this session, its discipline stage, other working sessions and sessions that wait, from the session store", async () => {
    const ws = workspace();
    const now = ws.now;
    mkdirSync(join(ws.repo, ".litopencode", "workflow-stack"), { recursive: true });
    writeFileSync(join(ws.repo, ".litopencode", "workflow-stack", "ses_self.json"), JSON.stringify({ schema: "litopencode.workflow-stack/v1", sessionID: "ses_self", updatedAt: now, frames: [{ skill: "lit-loop", status: "active", at: now, phase: "work", done: 2, total: 5 }] }));
    const db = join(ws.home, "opencode.db");
    const text = (value, role = "assistant") => ({ type: "text", text: value, role });
    buildStore(db, {
      sessions: [
        { id: "ses_self", directory: ws.repo, title: "Port the recap", created: now - 40 * 60_000, updated: now - 10_000, messages: [{ role: "user", parts: [text("port it", "user")] }] },
        { id: "ses_peer", directory: ws.repo, title: "Fix the HUD", created: now - 30 * 60_000, updated: now - 20_000, messages: [{ role: "user", parts: [text("fix", "user")] }] },
        { id: "ses_wait", directory: ws.repo, title: "Migrate billing", created: now - 90 * 60_000, updated: now - 20 * 60_000, messages: [{ role: "assistant", parts: [{ type: "tool", tool: "question", state: { status: "running", input: { question: "which schema" } } }] }] },
      ],
    });
    const journey = await journeyOf(ws, { db, session: "ses_self" });
    assert.deepEqual(journey.running.self, { title: "Port the recap", skill: "lit-loop", stage: "work 2/5" });
    assert.deepEqual(journey.running.sessions, ["Fix the HUD"]);
    assert.deepEqual(journey.waiting.sessions.map((entry) => entry.title), ["Migrate billing"]);
    const out = renderJourney(journey, { lang: "ko", width: 100 });
    assert.match(out, /● 이 세션: Port the recap/u);
    assert.match(out, /단계: lit-loop · work 2\/5/u);
    assert.match(out, /● 다른 세션: Fix the HUD/u);
    assert.match(out, /⏳ 세션이 답을 기다려요: Migrate billing/u);
    assert.doesNotMatch(out, /못 읽음: 세션 저장소/u, "a store that opened is not listed as unread");
  });

  it("derives the north-star gauge from the plan's own table and measuring rows", async () => {
    const journey = await journeyOf(workspace());
    const star = journey.northStar;
    assert.equal(star.plan, "plans/2026-12-14-north.md");
    assert.deepEqual(star.measures.map(({ name, row, met }) => [name, row, met]), [["Score", "2", false], ["Cost", "2", false], ["Human touches", "1", true]]);
    assert.deepEqual([star.met, star.total, star.known], [1, 3, true]);
    assert.deepEqual(star.notes, [{ row: "2", date: "2026-12-16", text: "bar NOT MET" }]);
    assert.deepEqual(journey.roadmap, { done: 5, total: 12 });
    const text = renderJourney(journey, { lang: "ko", width: 100 });
    assert.match(text, /기준 통과 기록 +█+░+ +1\/3 +← 측정 줄이 체크된 기준/u);
    assert.match(text, /로드맵 줄 +█+░+ +5\/12 \(41%\)/u);
    assert.match(text, /✓ Human touches +1번 줄 체크됨/u);
    assert.match(text, /○ Score +2번 줄 열림/u);
    assert.match(text, /2번 줄 마지막 메모 \(12-16\): "bar NOT MET"/u);
    assert.match(text, /3일 넘게 손 안 댄 열린 계획 1개: north 1\/3/u);
  });

  it("an unmeasured bar keeps the gauge unknown, and no north-star table says so", async () => {
    const unknown = await journeyOf(workspace({ northStar: "unknown" }));
    assert.equal(unknown.northStar.known, false);
    assert.equal(unknown.northStar.measures[1].met, null);
    const text = renderJourney(unknown, { lang: "ko", width: 100 });
    assert.match(text, /기준 통과 기록 +모름 — 측정 줄이 적히지 않은 기준 1개/u);
    assert.doesNotMatch(text, /기준 통과 기록 +█/u);
    const none = await journeyOf(workspace({ northStar: "none" }));
    assert.equal(none.northStar, null);
    assert.match(renderJourney(none, { lang: "en", width: 100 }), /No north star on record/u);
  });

  it("a north-star: pointer in HANDOFF picks the plan, even one older than the window", async () => {
    const ws = workspace();
    writeFileSync(join(ws.repo, "plans", "2026-12-17-other.md"), plan("Other", ["- [ ] 1. One"], "## North star\n\n| Measure | Bar | How |\n|---|---|---|\n| Speed | fast | row 1 |\n\n"));
    assert.equal((await journeyOf(ws)).northStar.plan, "plans/2026-12-17-other.md", "the newest plan with a section wins");
    writeFileSync(join(ws.repo, "HANDOFF.md"), "# HANDOFF: x\n\nnorth-star: plans/2026-12-14-north.md\n");
    assert.equal((await journeyOf(ws)).northStar.plan, "plans/2026-12-14-north.md");
    const old = join(ws.repo, "plans", "2026-11-01-old.md");
    writeFileSync(old, plan("Old star", ["- [x] 1. One"], "## North star\n\n| Measure | Bar | How |\n|---|---|---|\n| Speed | fast | row 1 |\n\n"));
    utimesSync(old, at(ws.now - 40 * DAY), at(ws.now - 40 * DAY));
    writeFileSync(join(ws.repo, "HANDOFF.md"), "# HANDOFF: x\n\nnorth-star: plans/2026-11-01-old.md\n");
    const journey = await journeyOf(ws);
    assert.equal(journey.northStar.plan, "plans/2026-11-01-old.md");
    assert.deepEqual([journey.northStar.met, journey.northStar.total], [1, 1]);
  });

  it("the next step skips a HANDOFF item its records already meet, and keeps it when a report is missing", async () => {
    const journey = await journeyOf(workspace());
    assert.equal(journey.next.text, "Re-run each lane's key gate yourself.");
    assert.deepEqual(journey.next.skipped, { step: 1, reports: 2 });
    const text = renderJourney(journey, { lang: "ko", width: 100 });
    assert.match(text, /┃ ▶ Re-run each lane's key gate yourself\. +┃/u);
    assert.match(text, /HANDOFF 다음 1번은 이미 충족: 보고서 파일 2개 있음 → 2번부터/u);
    assert.match(text, /저절로 실행되지 않아요\./u);
    const missing = (await journeyOf(workspace({ reports: "one" }))).next;
    assert.equal(missing.text, "Wait for the lanes, or check that each `report.md` exists.");
    assert.equal(missing.skipped, null);
  });

  it("the card's own action is the next step when a run is going: the sentence follows --lang and names what to type", async () => {
    const ws = workspace({ run: "active" });
    const journey = await journeyOf(ws);
    assert.equal(journey.next.source, "ladder");
    assert.equal(journey.next.text.ko, "다른 세션의 start-work(Epsilon run) 따라가기");
    assert.equal(journey.next.text.en, "follow the start-work on Epsilon run in its own session");
    assert.match(renderJourney(journey, { lang: "ko", width: 100 }), /▶ 다른 세션의 start-work\(Epsilon run\) 따라가기/u);
    assert.match(renderJourney(journey, { lang: "en", width: 100 }), /▶ follow the start-work on Epsilon run in its own session/u);
    assert.match(renderJourney(journey, { lang: "ko", width: 100 }), /저절로 실행되지 않아요\./u, "an action with nothing to type says nothing runs on its own");
  });

  it("a HANDOFF step that ends in a colon carries its sub-items", () => {
    const parsed = parseHandoffJourney("# HANDOFF: 2026-12-19 — x\n\n## Next Steps\n1. For each report:\n   - re-run its gate;\n   - check no push happened.\n2. Then the docs.\n   - not folded\n");
    assert.deepEqual(parsed.steps.map(({ n, text }) => [n, text]), [[1, "For each report: re-run its gate; check no push happened."], [2, "Then the docs."]]);
  });

  it("fits 100 columns, degrades to a vertical route at 60, and never draws past the width", async () => {
    const journey = await journeyOf(workspace());
    const wide = renderJourney(journey, { lang: "ko", width: 100 });
    assert.equal(widest(wide), 100);
    for (const line of wide.split("\n").filter((row) => /^[╭│╰┏┃┗]/u.test(row))) assert.equal(displayWidth(line), 100, line);
    const narrow = renderJourney(journey, { lang: "ko", width: 60 });
    assert.ok(widest(narrow) <= 60, `widest ${widest(narrow)}`);
    assert.match(narrow, /^ 출발$/mu);
    assert.match(narrow, /^ {2}✓ \d\d-\d\d {2}알파 작업을 끝냄 +3\/3 ████████$/mu);
    assert.match(narrow, /^ {2}★ 북극성 {2}기준 통과 기록 1\/3 · 로드맵 5\/12$/mu);
    assert.doesNotMatch(narrow, /3일 넘게/u, "the stale-plan list stays in the wide view");
    for (const width of [40, 72, 99]) assert.ok(widest(renderJourney(journey, { lang: "ko", width })) <= width, `width ${width}`);
    assert.ok(widest(renderJourney(journey, { lang: "ko", width: 160 })) <= 100, "a wide terminal still gets the 100-column map");
  });

  it("labels follow --lang: English labels and plan titles, Korean labels and Summary-ko lines", async () => {
    const journey = await journeyOf(workspace());
    const en = renderJourney(journey, { lang: "en", width: 100 });
    for (const label of ["① The road so far", "② Running now", "③ Waiting on you", "④ To the north star", "⑤ One next step"]) assert.match(en, new RegExp(label, "u"));
    assert.match(en, /1 ✓ \d\d-\d\d {2}alpha +3\/3/u, "English shows the plan's own title, without the scaffold suffix and date");
    assert.doesNotMatch(en, /[가-힣]/u, "no Korean label in the English view");
    const ko = renderJourney(journey, { lang: "ko", width: 100 });
    for (const label of ["① 지나온 길", "② 지금 돌아가는 것", "③ 나를 기다리는 것", "④ 북극성까지", "⑤ 다음 한 걸음"]) assert.match(ko, new RegExp(label, "u"));
    assert.match(ko, /한 줄 요약 {2}two lanes running; alpha shipped/u, "the HANDOFF title stays as recorded");
  });

  it("prints plain text for a pipe or NO_COLOR and colour only on a terminal; --json carries the journey", async () => {
    const ws = workspace();
    const journey = await journeyOf(ws, { lang: "ko" });
    const print = (stdout, env) => journeyOutput(journey, { lang: "ko" }, { env, stdout });
    const colour = print(tty(), { TERM: "xterm-256color" });
    assert.match(colour, /\x1b\[/u, "a colour terminal gets accents");
    const plain = print(tty(), { TERM: "xterm-256color", NO_COLOR: "1" });
    assert.doesNotMatch(plain, /\x1b\[/u);
    assert.match(plain, /① 지나온 길/u);
    assert.doesNotMatch(print({ isTTY: false, columns: 100 }, { TERM: "xterm-256color" }), /\x1b\[/u, "a pipe gets plain text");
    assert.doesNotMatch(print(tty(), { TERM: "dumb" }), /\x1b\[/u, "TERM=dumb gets plain text");
    assert.equal(strip(colour), plain, "colour only adds accents, never text");
    const base = [engine, "--root", ws.repo, "--db", join(ws.home, "none.db"), "--storage", join(ws.home, "none")];
    const json = JSON.parse(execFileSync(process.execPath, [...base, "--json"], { encoding: "utf8" }));
    assert.equal(json.journey.stations.length, 5);
    assert.equal(json.journey.northStar.total, 3);
    const piped = execFileSync(process.execPath, [...base, "--brief", "--recap", "--lang", "ko"], { encoding: "utf8", env: { ...process.env, COLUMNS: "100" } });
    assert.doesNotMatch(piped, /\x1b\[/u);
    assert.equal(widest(piped), 100);
    assert.match(piped, /^╭─ 🔥 LIT · lit adhd · 어디까지 왔나 /u);
  });

  it("a workspace with no HANDOFF lanes and no records still reads, and says what it could not read", async () => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), "adhd-journey-empty-")));
    cleanups.push(home);
    const data = await collectRewind({ root: home, db: join(home, "none.db"), storage: join(home, "none"), now: Date.now(), journey: true });
    assert.deepEqual(data.journey.stations, []);
    const text = renderJourney(data.journey, { lang: "ko", width: 100 });
    assert.match(text, /이 기간에 끝나거나 진행 중인 계획이 없어요/u);
    assert.match(text, /못 읽음: .*git/u);
    assert.match(text, /기다리는 것 없음/u);
  });

  it("paints the look on a colour terminal: a 🔥 LIT pill, a gradient route, section frames, bold counts, orange waits and red cancels", async () => {
    const journey = await journeyOf(workspace());
    const plain = renderJourney(journey, { lang: "ko", width: 100 });
    const tc = renderJourney(journey, { lang: "ko", width: 100, color: true, depth: "truecolor" });
    assert.equal(strip(tc), plain, "colour never changes the text");
    assert.match(plain.split("\n")[0], /^╭─ 🔥 LIT · lit adhd · 어디까지 왔나 /u);
    assert.match(tc, /\x1b\[[0-9;]*48;2;255;99;55[0-9;]*m/u, "the pill starts on the flame stop of the mark");
    assert.match(tc, /\x1b\[[0-9;]*1;38;2;255;215;95m●/u, "the station running now is bold and bright");
    assert.match(tc, /38;2;224;175;104m★/u, "the star is amber");
    assert.match(tc, /38;2;255;158;100m⏳/u, "waiting items are orange");
    assert.match(tc, /38;2;247;118;142m✕/u, "a cancel is red");
    assert.match(tc, /\x1b\[1[;0-9]*m3\/3/u, "counts are bold");
    const route = tc.split("\n").find((line) => strip(line).includes("★"));
    const greens = new Set([...route.matchAll(/38;2;(\d+;\d+;\d+)m[✓◐━]/gu)].map((match) => match[1]));
    assert.ok(greens.size >= 3, `the finished part of the route is a gradient (${greens.size} colours)`);
    const fills = new Set([...tc.matchAll(/38;2;(\d+;\d+;\d+)m█/gu)].map((match) => match[1]));
    assert.ok(fills.size >= 3, "gauge fills are a gradient");
    const c256 = renderJourney(journey, { lang: "ko", width: 100, color: true, depth: "256" });
    assert.match(c256, /38;5;\d+m/u);
    assert.doesNotMatch(c256, /38;2;/u, "a 256-colour terminal gets palette codes only");
    assert.equal(strip(c256), plain);
    for (const width of [60, 100]) {
      for (const line of strip(renderJourney(journey, { lang: "ko", width, color: true, depth: "truecolor" })).split("\n")) assert.ok(displayWidth(line) <= width, line);
    }
  });

  it("picks truecolor from COLORTERM and 256 colours from TERM on a terminal", async () => {
    const journey = await journeyOf(workspace());
    const run = (env) => journeyOutput(journey, { lang: "ko" }, { env, stdout: tty() });
    assert.match(run({ COLORTERM: "truecolor", TERM: "xterm" }), /38;2;/u);
    const fallback = run({ TERM: "xterm-256color" });
    assert.match(fallback, /38;5;/u);
    assert.doesNotMatch(fallback, /38;2;/u);
    assert.match(run({ TERM: "xterm-256color", LITOPENCODE_HUD_COLOR_DEPTH: "truecolor" }), /38;2;/u, "the HUD's own override is honoured");
  });

  it("--format md renders the same five sections as GitHub markdown for a chat reply", async () => {
    const ws = workspace({ run: "active" });
    const journey = await journeyOf(ws);
    const md = renderJourneyMarkdown(journey, { lang: "ko" });
    assert.match(md, /^## 🔥 LIT · lit adhd — 어디까지 왔나$/mu);
    assert.match(md, /^> \*\*한 줄 요약\*\* two lanes running; alpha shipped/mu);
    assert.match(md, /^```text\n✓━+✓━+◐━+●━+●┄+○┄+★/mu, "the route stays a fenced text block");
    for (const heading of ["### ① 지나온 길", "### ② 지금 돌아가는 것", "### ③ 나를 기다리는 것", "### ④ 북극성까지", "### ⑤ 다음 한 걸음"]) assert.match(md, new RegExp(`^${heading}`, "mu"));
    assert.match(md, /^\| # \| \| 날짜 \| 계획 \| 진행 \|$/mu);
    assert.match(md, /^\| 1 \| ✅ \| \d\d-\d\d \| 알파 작업을 끝냄 \| `██████████` \*\*3\/3\*\* \|$/mu);
    assert.match(md, /^\| 3 \| 🟡 \| .*Gamma port/mu);
    assert.match(md, /^\| 4 \| 🔵 \| /mu);
    assert.match(md, /^\| 6 \| ⚪ \| 다음 \| /mu);
    assert.match(md, /⭐/u);
    assert.match(md, /^\| Human touches \| 0 \| 1번 줄 \| ✅ 체크됨 \|$/mu);
    assert.match(md, /\*\*기준 통과 기록\*\* `█+░+` \*\*1\/3\*\*/u);
    assert.match(md, /^- ⏳ \*\*push 허락 1건\*\*/mu);
    assert.match(md, /^- ⏳ \*\*멈춘 단계 1개\*\*: Epsilon run/mu);
    assert.match(md, /^> \*\*▶ 다른 세션의 start-work/mu);
    assert.doesNotMatch(md, /\x1b\[/u);
    const cancelled = renderJourneyMarkdown(await journeyOf(workspace()), { lang: "ko" });
    assert.match(cancelled, /^- ❌ /mu);
    const unknown = renderJourneyMarkdown(await journeyOf(workspace({ northStar: "unknown" })), { lang: "en" });
    assert.match(unknown, /\*\*Bars with a pass\*\* unknown — 1 bar names no measuring row/u);
    assert.match(unknown, /^## 🔥 LIT · lit adhd — where you are$/mu);
    // Record text cannot break the table or open markup.
    const hostile = renderJourneyMarkdown({ ...journey, stations: [{ ...journey.stations[0], summaryKo: "a | b <script> **x**" }] }, { lang: "ko" });
    assert.match(hostile, /a \\\| b ‹script› \\\*\\\*x\\\*\\\*/u);
    // On a terminal the markdown still carries no escapes.
    const out = journeyOutput(journey, { lang: "ko", format: "md" }, { env: { COLORTERM: "truecolor", TERM: "xterm" }, stdout: tty() });
    assert.match(out, /^## 🔥 LIT/u);
    assert.doesNotMatch(out, /\x1b\[/u);
  });

  it("counts emoji-presentation glyphs such as ⏳ ✅ ⭐ as two columns, as terminals draw them", async () => {
    const { cellWidth } = await import("../skills/lit-adhd/scripts/rewind.mjs");
    for (const measure of [displayWidth, cellWidth]) {
      for (const glyph of ["⏳", "✅", "❌", "⭐", "⚪", "🔵", "🟡", "🔥"]) assert.equal(measure(glyph), 2, glyph);
      for (const glyph of ["✓", "●", "○", "◐", "★", "━", "█"]) assert.equal(measure(glyph), 1, glyph);
      assert.equal(measure("한글"), 4);
    }
  });

  it("draws an ASCII map with --glyphs ascii or a non-UTF-8 locale, at the same widths", async () => {
    const journey = await journeyOf(workspace({ run: "active" }));
    const ascii = renderJourney(journey, { lang: "en", width: 100, glyphs: "ascii" });
    assert.match(ascii, /^\| v=+v=+~=+\*=+\*\.+o\.+\* +\|$/mu);
    assert.doesNotMatch(ascii, /[^\x20-\x7e\n]/u, "English ASCII output holds only ASCII");
    const unicode = renderJourney(journey, { lang: "en", width: 100 });
    assert.deepEqual(ascii.split("\n").map(displayWidth), unicode.split("\n").map(displayWidth));
    const plain = { isTTY: false, columns: 60 };
    assert.doesNotMatch(journeyOutput(journey, { lang: "en" }, { env: { LANG: "C" }, stdout: plain }), /[^\x20-\x7e\n]/u, "a C locale gets ASCII");
    assert.match(journeyOutput(journey, { lang: "en" }, { env: { LANG: "en_US.UTF-8" }, stdout: plain }), /★/u);
    assert.doesNotMatch(journeyOutput(journey, { lang: "en", glyphs: "ascii" }, { env: { LANG: "en_US.UTF-8" }, stdout: plain }), /[^\x20-\x7e\n]/u, "--glyphs ascii wins over a UTF-8 locale");
    assert.doesNotMatch(journeyOutput(journey, { lang: "en", ascii: true }, { env: {}, stdout: plain }), /[^\x20-\x7e\n]/u, "the older --ascii flag draws ASCII too");
  });

  it("takes the width from --width, then the terminal, then COLUMNS", async () => {
    const journey = await journeyOf(workspace());
    const wide = (options, env, stdout) => widest(journeyOutput(journey, { lang: "ko", ...options }, { env, stdout }));
    assert.ok(wide({ width: 60 }, {}, { isTTY: false, columns: 120 }) <= 60);
    assert.ok(wide({}, { COLUMNS: "120" }, { isTTY: false, columns: 72 }) <= 72, "the terminal's columns beat COLUMNS");
    assert.ok(wide({}, { COLUMNS: "72" }, { isTTY: false }) <= 72);
    assert.equal(wide({}, {}, { isTTY: false }), 100, "nothing known means the 100-column map");
  });

  it("a plan whose Status line says dropped is not open work: no station, no roadmap rows, no stale reminder, no board row", async () => {
    const ws = workspace({ dropped: true });
    const data = await collect(ws);
    assert.equal(data.groups.flatMap((group) => group.plans).some((item) => item.path === "plans/2026-12-11-zeta.md"), false);
    assert.equal(data.board.milestones.some((item) => /Zeta/u.test(item.title)), false);
    assert.deepEqual(data.journey.roadmap, { done: 5, total: 12 });
    assert.deepEqual(data.journey.stalePlans.map(({ name }) => name), ["north"]);
    assert.deepEqual(data.journey.dropped, [{ plan: "plans/2026-12-11-zeta.md", title: "Zeta gold mode", status: "dropped" }]);
    assert.match(renderJourney(data.journey, { lang: "ko", width: 100 }), /그만둔 계획 1개: Zeta gold mode/u);
  });

  it("a closed plan supplies no north star, whether it is the newest or the one HANDOFF points at", async () => {
    const ws = workspace();
    const path = join(ws.repo, "plans", "2026-12-14-north.md");
    writeFileSync(path, readFileSync(path, "utf8").replace("# North work\n", "# North work\n\nStatus: superseded by plans/other.md\n"));
    utimesSync(path, at(ws.now - 4 * DAY), at(ws.now - 4 * DAY));
    assert.equal((await journeyOf(ws)).northStar, null);
    writeFileSync(join(ws.repo, "HANDOFF.md"), "# HANDOFF: x\n\nnorth-star: plans/2026-12-14-north.md\n");
    const journey = await journeyOf(ws);
    assert.equal(journey.northStar, null);
    assert.match(renderJourney(journey, { lang: "ko", width: 100 }), /북극성 기록 없음/u);
  });

  it("a finished litgoal is not an open roadmap row; an open one still is", async () => {
    const ws = workspace();
    const before = (await journeyOf(ws)).roadmap;
    const dir = join(ws.repo, ".litopencode", "litgoal", "lit-loop");
    const goal = (status) => writeFileSync(join(dir, "goals.json"), JSON.stringify({ status, objective: "Old goal", criteria: [{ id: "c1", scenario: "Evidence", status: "pending" }] }));
    goal("complete");
    assert.deepEqual((await journeyOf(ws)).roadmap, before);
    goal("completed");
    assert.deepEqual((await journeyOf(ws)).roadmap, before);
    goal("active");
    assert.deepEqual((await journeyOf(ws)).roadmap, { done: before.done, total: before.total + 1 });
  });

  it("② names every herdr agent that the wait step counts, and never this pane, an idle agent or one lane twice", async () => {
    const ws = workspace();
    const agent = (pane, name, status, title, session) => ({ pane_id: pane, agent: name, agent_status: status, cwd: ws.repo, terminal_title_stripped: title, ...(session ? { agent_session: { value: session } } : {}) });
    const agents = [agent("w1:p1", "opencode", "working", "me"), agent("w1:p2", "muse", "working", "fix the port"), agent("w1:p3", "codex", "idle", "resting"), agent("w1:p4", "opencode", "working", "same lane", "ses_peer")];
    const bin = join(ws.home, "herdr-bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "agents.json"), JSON.stringify({ result: { agents } }));
    writeFileSync(join(bin, "herdr"), `#!/bin/sh\ncat '${join(bin, "agents.json")}'\n`, { mode: 0o755 });
    const now = ws.now;
    const db = join(ws.home, "opencode.db");
    buildStore(db, { sessions: [{ id: "ses_peer", directory: ws.repo, title: "Fix the HUD", created: now - 30 * 60_000, updated: now - 20_000, messages: [{ role: "user", parts: [{ type: "text", text: "fix", role: "user" }] }] }] });
    const env = { ...process.env, HERDR_ENV: "1", HERDR_PANE_ID: "w1:p1", PATH: `${bin}:${process.env.PATH}` };
    const data = await collect(ws, { db, env, session: "ses_self" });
    assert.equal(data.recommended.lanes, 2, "the count is unchanged: the working session and one other agent");
    assert.deepEqual(data.journey.running.sessions, ["Fix the HUD", "muse · fix the port"]);
    for (const text of [renderJourney(data.journey, { lang: "ko", width: 100 }), renderJourneyMarkdown(data.journey, { lang: "ko" })]) {
      assert.match(text, /다른 세션\**: Fix the HUD/u);
      assert.match(text, /다른 세션\**: muse · fix the port/u);
      assert.doesNotMatch(text, /resting|same lane/u);
    }
    assert.doesNotMatch(renderJourney(data.journey, { lang: "ko", width: 60 }), /resting|same lane/u, "the compact map shows the first session only");
  });

  it("the footer lists herdr as unread only when HERDR_ENV=1 and herdr fails", async () => {
    const ws = workspace();
    const bin = join(ws.home, "herdr-broken");
    mkdirSync(bin);
    writeFileSync(join(bin, "herdr"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
    delete env.HERDR_ENV;
    assert.equal((await journeyOf(ws, { env })).unread.includes("herdr"), false, "no herdr pane: nothing to read");
    assert.equal((await journeyOf(ws, { env: { ...env, HERDR_ENV: "1" } })).unread.includes("herdr"), true, "inside herdr and it fails: unread");
  });

  it("a long plans folder shows its newest plans, not the first alphabetical ones", async () => {
    const ws = workspace();
    for (let n = 0; n < 70; n += 1) {
      const old = join(ws.repo, "plans", `2025-01-${String(n).padStart(2, "0")}-old.md`);
      writeFileSync(old, plan(`Old ${n}`, ["- [x] 1. One"]));
      utimesSync(old, at(ws.now - 300 * DAY), at(ws.now - 300 * DAY));
    }
    const journey = await journeyOf(ws);
    assert.ok(journey.stations.some((station) => station.plan === "plans/2026-12-10-alpha.md"), "this week's plans are still read");
  });

  it("the other recap view stays: --recap <session> prints that session's card, --moved still opens with the note", async () => {
    const ws = workspace();
    const base = [engine, "--brief", "--root", ws.repo, "--db", join(ws.home, "none.db"), "--storage", join(ws.home, "none"), "--recap"];
    const run = (...extra) => execFileSync(process.execPath, [...base, ...extra], { encoding: "utf8", env: { ...process.env, COLUMNS: "100" } });
    assert.match(run("ses_none"), /No session matching ses\\_none in this worktree family\./u);
    assert.equal(run("--moved").split("\n")[0], "lit-recap moved into lit-adhd (lit adhd recap).");
    assert.match(run("--moved").split("\n")[1], /^╭─ 🔥 LIT/u);
  });
});
