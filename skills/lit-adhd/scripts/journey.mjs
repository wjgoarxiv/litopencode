// The lit adhd recap as a journey map (`lit adhd recap`): finished plans become stations on one route
// in date order, the route turns dotted at what runs now and ends at the north star. Under it: what
// runs now, what waits on the user, the distance to the north star and one next step in a heavy frame.
// rewind.mjs reads the records and hands them over as plain data; this file parses the plan and
// HANDOFF text it is given, builds the journey record and draws it (terminal text, colour, ASCII or
// markdown for a chat reply), so the model only prints it. Every count comes from a record; a gauge
// appears only when both of its numbers are recorded, and anything not on record reads as unknown.
// Plan titles and HANDOFF lines stay as recorded: a plan's `Summary-ko:` line is its Korean summary,
// and nothing is translated here. Zero dependencies and no imports, like the other skill scripts.

const DAY_MS = 86_400_000;
const STALE_DAYS = 3;
const STATIONS_DONE_MAX = 8;
const WIDE = 100;

const known = (value) => Number.isInteger(value) && value >= 0;
const CONTROL = /[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/gu;
const flat = (text) => String(text ?? "").replace(CONTROL, " ").replace(/\s+/gu, " ").trim();

// ---------------------------------------------------------------------------------------------
// Display width: Hangul, kana, CJK and emoji-presentation glyphs (⏳ ✅ ⭐ 🔥) take two columns.

const isWide = (code) =>
  (code >= 0x1100 && code <= 0x115f) || (code >= 0x2e80 && code <= 0x303e) || (code >= 0x3041 && code <= 0x33ff) ||
  (code >= 0x3400 && code <= 0x4dbf) || (code >= 0x4e00 && code <= 0x9fff) || (code >= 0xa000 && code <= 0xa4cf) ||
  (code >= 0xac00 && code <= 0xd7a3) || (code >= 0xf900 && code <= 0xfaff) || (code >= 0xfe30 && code <= 0xfe4f) ||
  (code >= 0xff00 && code <= 0xff60) || (code >= 0xffe0 && code <= 0xffe6) || (code >= 0x1f300 && code <= 0x1f64f) ||
  (code >= 0x1f900 && code <= 0x1f9ff) || (code >= 0x20000 && code <= 0x3fffd);
const isZeroWidth = (code) => (code >= 0x0300 && code <= 0x036f) || code === 0x200d || (code >= 0xfe00 && code <= 0xfe0f) || (code >= 0x1160 && code <= 0x11ff);
const EMOJI_WIDE = /\p{Emoji_Presentation}/u;

export const displayWidth = (value) => {
  let width = 0;
  for (const ch of String(value)) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x20 || isZeroWidth(code)) continue;
    width += isWide(code) || EMOJI_WIDE.test(ch) ? 2 : 1;
  }
  return width;
};

export const clipToWidth = (value, max) => {
  const text = String(value);
  if (displayWidth(text) <= max) return text;
  let out = "";
  let width = 0;
  for (const ch of text) {
    const next = displayWidth(ch);
    if (width + next > max - 1) break;
    out += ch;
    width += next;
  }
  return `${out}…`;
};

// A record string as one safe markdown run: no raw markup, no line breaks.
const plain = (text) => flat(text).replace(/[<>`]/gu, (ch) => ({ "<": "‹", ">": "›", "`": "'" })[ch]).replace(/[*_|[\]\\]/gu, (ch) => `\\${ch}`);

// ---------------------------------------------------------------------------------------------
// Readers (pure: text in, records out)
// ---------------------------------------------------------------------------------------------

const outsideFences = (text) => {
  const out = [];
  let fence = null;
  for (const [index, line] of text.split(/\r?\n/u).entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})/u.exec(line)?.[1];
    if (marker && !fence) fence = marker[0];
    else if (marker && fence === marker[0]) fence = null;
    else if (!fence) out.push({ line, index });
  }
  return out;
};

/** `dropped` (abandoned, superseded, cancelled) when a plan's first 40 lines hold such a `Status:` line, else null. */
export const droppedStatusOf = (text) => {
  for (const { line, index } of outsideFences(text)) {
    if (index >= 40) break;
    const match = /^\s*(?:[-*>]\s+)?(?:\*\*)?Status:?(?:\*\*)?:?\s*(?:\*\*)?(dropped|abandoned|superseded|cancell?ed)\b/iu.exec(line);
    if (match) return match[1].toLowerCase().replace("canceled", "cancelled");
  }
  return null;
};

/** A plan's `Summary-ko: …` line within its first 40 lines, or null. */
export const summaryKoOf = (text) => {
  for (const { line, index } of outsideFences(text)) {
    if (index >= 40) break;
    const match = /^\s*(?:[-*]\s+)?(?:\*\*)?Summary-ko:(?:\*\*)?\s*(.+?)\s*$/u.exec(line);
    if (match) return flat(match[1]);
  }
  return null;
};

const cellsOf = (line) => line.trim().replace(/^\|/u, "").replace(/\|$/u, "").split("|").map((cell) => cell.trim());
const isRule = (cells) => cells.every((cell) => /^:?-{2,}:?$/u.test(cell));
const unquote = (cell) => /`([^`]+)`/u.exec(cell)?.[1] ?? cell;

// The words around a NOT MET / BLOCKED / PASS marker: one plain word before it, the clause after.
const MARKER = /NOT MET|BLOCKED|PASS/u;
const excerpt = (line) => {
  const at = line.search(MARKER);
  const before = /([A-Za-z]+)\s+$/u.exec(line.slice(0, at))?.[1];
  const rest = line.slice(at);
  const end = rest.search(/\s\(|\.\s|\.$|;/u);
  return flat(`${before ? `${before} ` : ""}${end > 0 ? rest.slice(0, end) : rest}`);
};

/**
 * A plan's north-star section (a heading naming "north star" or "북극성") read from its first table:
 * each measure, its bar, the plan row that measures it (`row N`) and whether that row is ticked
 * (`met`: true, false, or null when no row is named or found), plus the last NOT MET / BLOCKED / PASS
 * line under each open measuring row. `rows` are `{ text, done, line }` as planChecklist reads them.
 * Null without such a table.
 */
export const parseNorthStar = (text, rows = []) => {
  const lines = outsideFences(text);
  const start = lines.findIndex(({ line }) => /^#{1,6}\s+.*(?:north[\s-]?star|북극성)/iu.test(line));
  if (start < 0) return null;
  const level = /^(#+)/u.exec(lines[start].line)[1].length;
  const table = [];
  for (const { line } of lines.slice(start + 1)) {
    const heading = /^(#+)\s/u.exec(line);
    if (heading && heading[1].length <= level) break;
    if (line.trim().startsWith("|")) table.push(cellsOf(line));
    else if (table.length) break;
  }
  if (table.length < 2) return null;
  const [head, ...body] = table;
  const barCol = head.findIndex((cell, index) => index > 0 && /\bbar\b|기준|target/iu.test(cell));
  const howCol = head.findIndex((cell, index) => index > 0 && /how|measured|측정/iu.test(cell));
  const rowOf = (ref) => rows.find((row) => new RegExp(`^(?:\\*\\*)?${ref}[.)]\\s`, "u").test(row.text)) ?? null;
  const measures = body.filter((cells) => !isRule(cells) && cells[0]).map((cells) => {
    const how = howCol >= 0 ? cells[howCol] ?? "" : cells.slice(1).join(" ");
    const ref = /\brows?\s+(\d+[a-z]?)\b/iu.exec(how)?.[1] ?? null;
    const row = ref ? rowOf(ref) : null;
    return { name: flat(cells[0]), bar: flat(barCol >= 0 ? cells[barCol] ?? "" : ""), row: ref, met: row ? row.done : null };
  });
  if (!measures.length) return null;
  const all = text.split(/\r?\n/u);
  const notes = [];
  for (const ref of [...new Set(measures.map((measure) => measure.row).filter(Boolean))]) {
    const row = rowOf(ref);
    if (!row || row.done || !Number.isInteger(row.line)) continue;
    let last = null;
    for (let index = row.line + 1; index < all.length && /^(?:[ \t]+\S|$)/u.test(all[index]); index += 1) {
      if (MARKER.test(all[index])) last = all[index];
    }
    if (last) notes.push({ row: ref, date: /\b(\d{4}-\d{2}-\d{2})\b/u.exec(last)?.[1] ?? null, text: excerpt(last) });
  }
  return { heading: flat(lines[start].line.replace(/^#+\s+/u, "")), measures, notes };
};

// An item already marked done (✅, ✓, [x], struck through, DONE, SHIPPED) is history, not a step.
const DONE_ITEM = /✅|✓|^\[[xX]\]|^~~|\b(?:DONE|SHIPPED)\b/u;

/**
 * What the journey reads from a HANDOFF.md: its title line (date stripped), the lanes table under
 * `## Current State` (a table with a Report column; a `.../` report path borrows the prefix of an
 * earlier full path in the same table), the top-level `## Next Steps` items, and a
 * `north-star: plans/<file>.md` pointer. A lane's `report` is the path as recorded; the caller checks
 * that the file exists.
 */
export const parseHandoffJourney = (text) => {
  const lines = outsideFences(text).map(({ line }) => line);
  const titleLine = lines.find((line) => /^#\s+/u.test(line)) ?? null;
  const title = titleLine
    ? flat(titleLine.replace(/^#\s+/u, "").replace(/^HANDOFF:?\s*/iu, "").replace(/^\d{4}-\d{2}-\d{2}\s*(?:[—–:-]\s*)?/u, "")) || null
    : null;
  const section = (pattern) => {
    const begin = lines.findIndex((line) => pattern.test(line.trim()));
    if (begin < 0) return [];
    const end = lines.findIndex((line, index) => index > begin && /^#{1,2}\s/u.test(line));
    return lines.slice(begin + 1, end < 0 ? undefined : end);
  };
  const lanes = [];
  const table = section(/^#{2,3}\s+Current State\b/iu).filter((line) => line.trim().startsWith("|")).map(cellsOf);
  const reportCol = table[0]?.findIndex((cell) => /report|보고서/iu.test(cell)) ?? -1;
  if (reportCol >= 0) {
    const head = table[0];
    const laneCol = Math.max(0, head.findIndex((cell) => /lane|레인/iu.test(cell)));
    const workCol = head.findIndex((cell) => /work|task|작업/iu.test(cell));
    const full = [];
    for (const cells of table.slice(1).filter((row) => !isRule(row))) {
      let report = unquote(cells[reportCol] ?? "").trim() || null;
      if (report && /^(?:\/|~\/)/u.test(report)) full.push(report);
      else if (report && /^(?:\.\.\.|…)\//u.test(report)) {
        const rest = report.replace(/^(?:\.\.\.|…)\//u, "");
        const segment = `/${rest.split("/")[0]}/`;
        const base = full.find((path) => path.includes(segment));
        report = base ? `${base.slice(0, base.indexOf(segment))}/${rest}` : null;
      }
      lanes.push({ id: flat(cells[laneCol]), work: flat(workCol >= 0 ? cells[workCol] : ""), report });
    }
  }
  const steps = [];
  for (const line of section(/^#{2,3}\s+Next(?:\s+Steps)?\s*$/iu)) {
    const item = /^(?:(\d+)[.)]|[-*+])\s+(.*)$/u.exec(line);
    const sub = /^\s+(?:[-*+]|\d+[.)])\s+(.*)$/u.exec(line);
    if (item) steps.push({ n: item[1] ? Number(item[1]) : steps.length + 1, text: flat(item[2]) });
    // An item that ends in a colon carries its sub-items: "For each report: re-run …; check …".
    else if (sub && steps.length && /[:;]$/u.test(steps.at(-1).text)) steps.at(-1).text = flat(`${steps.at(-1).text} ${sub[1].replace(/[.;]+$/u, "")};`);
    else if (!sub && steps.length && /^\s+\S/u.test(line)) steps.at(-1).text = flat(`${steps.at(-1).text} ${line}`);
  }
  const pointer = /^\s*(?:[-*]\s+)?north-star:\s*`?(plans\/[A-Za-z0-9._-]+\.md)`?/imu.exec(lines.join("\n"))?.[1] ?? null;
  return {
    title,
    lanes,
    steps: steps.map((step) => ({ ...step, text: step.text.replace(/;$/u, "."), done: DONE_ITEM.test(step.text.replace(/^\*\*/u, "")) })),
    northStarPointer: pointer,
  };
};

// ---------------------------------------------------------------------------------------------
// The journey record (what --json carries under `journey`)
// ---------------------------------------------------------------------------------------------

const stemOf = (path) => String(path ?? "").split("/").at(-1).replace(/\.md$/u, "");
// The plan's own `# ` title without the scaffold's ` — Work Plan` suffix and a leading date, else its file name.
const titleOf = (plan) => {
  const title = String(plan?.title ?? "").replace(/\s+[—–-]+\s+Work Plan\s*$/iu, "").trim() || stemOf(plan?.path);
  return title.replace(/^\d{4}-\d{2}-\d{2}-(?=\S)/u, "");
};

/**
 * The journey from the facts rewind.mjs read. `data`: `generatedAt`, `folder`, `since`, `sinceMs`,
 * `plans` (`{id, path, title, summaryKo, changedMs, done, total, complete, impossibleOnly, impossible}`,
 * the open and finished plans of the window), `dropped`, `runs` (running or paused start-work runs:
 * `{plan, parked, done, total}`), `cancelled` (`{plan, title, atMs}`), `self`, `sessions`,
 * `waitingSessions`, `roadmap`, `handoff`, `handoffChangedMs`, `northStar`, `pushes`, `action` (the
 * verdict card's one action: `{text: {ko, en}, type, wait}`) and `unread`.
 */
export const buildJourney = (data) => {
  const now = Date.parse(data.generatedAt);
  const sinceMs = data.sinceMs ?? 7 * DAY_MS;
  const plans = data.plans ?? [];
  const named = (plan) => ({ plan: plan.id, title: titleOf(plan), summaryKo: plan.summaryKo ?? null });
  const byId = (id) => plans.find((plan) => plan.id === id) ?? null;
  const counted = (progress) => ({ done: known(progress?.done) ? progress.done : null, total: known(progress?.total) && progress.total > 0 ? progress.total : null });

  // Stations: finished plans (✓) and plans with only IMPOSSIBLE rows left (◐), oldest first.
  const finished = plans
    .filter((plan) => (plan.complete || plan.impossibleOnly) && Number.isFinite(plan.changedMs))
    .sort((a, b) => a.changedMs - b.changedMs)
    .map((plan) => ({ mark: plan.complete ? "done" : "impossible", kind: "plan", ...named(plan), atMs: plan.changedMs, ...counted(plan), ...(plan.impossible ? { impossible: plan.impossible } : {}) }));
  const shownDone = finished.slice(-STATIONS_DONE_MAX);
  const runs = data.runs ?? [];
  const runPlans = new Set(runs.map((run) => run.plan));
  const runStations = runs.map((run) => {
    const plan = byId(run.plan);
    return { mark: "now", kind: "run", plan: run.plan, title: plan ? titleOf(plan) : stemOf(run.plan), summaryKo: plan?.summaryKo ?? null, atMs: now, ...counted(run) };
  });
  const lanes = data.handoff?.lanes ?? [];
  const reports = lanes.filter((lane) => lane.report === true).length;
  const nowStations = [...runStations];
  if (lanes.length) nowStations.push({ mark: "now", kind: "lanes", plan: null, title: null, atMs: data.handoffChangedMs ?? null, lanes: lanes.length, reports, done: null, total: null });
  // A cancelled run whose plan is still open is a question for the user: start it again or drop it.
  const restartable = [];
  for (const run of [...(data.cancelled ?? [])].sort((a, b) => b.atMs - a.atMs)) {
    const plan = byId(run.plan);
    if (restartable.some((item) => item.plan === run.plan) || runPlans.has(run.plan) || plan?.complete || plan?.impossibleOnly) continue;
    restartable.push({ plan: run.plan, title: plan ? titleOf(plan) : flat(run.title) || stemOf(run.plan), atMs: run.atMs });
  }
  // The next plan: the open plan changed most recently that is not running and not finished.
  const nextPlan = plans
    .filter((plan) => !plan.complete && !plan.impossibleOnly && !runPlans.has(plan.id) && Number.isFinite(plan.changedMs))
    .sort((a, b) => b.changedMs - a.changedMs)[0];
  const cancelledNext = nextPlan ? restartable.find((run) => run.plan === nextPlan.id) : undefined;
  const next = nextPlan ? [{ mark: "next", kind: "plan", ...named(nextPlan), atMs: nextPlan.changedMs, ...counted(nextPlan), ...(cancelledNext ? { cancelledAtMs: cancelledNext.atMs } : {}) }] : [];
  const stations = [...shownDone, ...nowStations, ...next];

  // What runs now.
  const running = {
    self: data.self ? { title: flat(data.self.title || "unknown"), skill: data.self.skill ?? null, stage: data.self.stage ?? null } : null,
    sessions: (data.sessions ?? []).slice(0, 3).map(flat),
    runs: runStations.map(({ plan, title, summaryKo, done, total }) => ({ plan, title, summaryKo, done, total })),
    lanes: lanes.length ? { total: lanes.length, reports, unknown: lanes.filter((lane) => lane.report === null).length, names: lanes.map((lane) => lane.work || lane.id) } : null,
    cancelled: restartable,
  };

  // What waits on the user: only facts a record holds, and irreversible steps only as questions.
  const waiting = {
    sessions: (data.waitingSessions ?? []).map((session) => ({ title: flat(session.title || "unknown"), question: session.question ? flat(session.question) : null })),
    parked: runs.filter((run) => run.parked > 0).map((run) => ({ plan: run.plan, title: byId(run.plan) ? titleOf(byId(run.plan)) : stemOf(run.plan), count: run.parked })),
    pushes: data.pushes ?? [],
    asks: (data.handoff?.steps ?? []).filter((step) => !step.done && /^(?:\*\*)?(?:ask\b|물어)/iu.test(step.text)).map((step) => step.text),
    restarts: restartable,
  };
  const waitingCount = waiting.sessions.length + waiting.parked.length + waiting.pushes.length + waiting.asks.length + waiting.restarts.length;

  // The north star: a measure counts as met only when its measuring row is ticked.
  const star = data.northStar
    ? {
      plan: data.northStar.id,
      title: titleOf(data.northStar),
      heading: data.northStar.heading,
      measures: data.northStar.measures,
      met: data.northStar.measures.filter((measure) => measure.met === true).length,
      total: data.northStar.measures.length,
      known: data.northStar.measures.every((measure) => measure.met !== null),
      notes: data.northStar.notes,
    }
    : null;

  // The one next step: the card's own action first, then this folder's HANDOFF Next Steps. A first item
  // that only asks for the lane reports is met when every report file exists, and is skipped.
  let step;
  if (data.action && data.action.kind !== "handoff") {
    step = { source: "ladder", text: data.action.text, say: data.action.type ?? null, wait: data.action.wait === true, skipped: null };
  } else {
    const open = (data.handoff?.steps ?? []).filter((item) => !item.done);
    let first = open[0] ?? null;
    let skipped = null;
    if (first && /report/iu.test(first.text) && lanes.length && reports === lanes.length) {
      skipped = { step: first.n, reports };
      first = open[1] ?? null;
    }
    if (first) step = { source: "handoff", step: first.n, text: first.text, skipped };
    else if (data.action) step = { source: "ladder", text: data.action.text, say: data.action.type ?? null, wait: false, skipped: null };
    else step = { source: "none", text: null, skipped };
  }

  return {
    version: 1,
    folder: data.folder,
    generatedAt: new Date(now).toISOString(),
    since: data.since ?? "7d",
    summary: { title: data.handoff?.title ?? null, finished: finished.filter((station) => station.mark === "done").length, nearly: finished.filter((station) => station.mark === "impossible").length, waiting: waitingCount },
    stations,
    stationsOmitted: finished.length - shownDone.length,
    running,
    waiting,
    northStar: star,
    roadmap: { done: known(data.roadmap?.done) ? data.roadmap.done : null, total: known(data.roadmap?.total) && data.roadmap.total > 0 ? data.roadmap.total : null },
    stalePlans: plans
      .filter((plan) => !plan.complete && Number.isFinite(plan.changedMs) && now - plan.changedMs >= STALE_DAYS * DAY_MS && now - plan.changedMs <= sinceMs)
      .map((plan) => ({ name: stemOf(plan.path).replace(/^\d{4}-\d{2}-\d{2}-/u, ""), ...counted(plan), days: Math.floor((now - plan.changedMs) / DAY_MS) })),
    next: step,
    dropped: (data.dropped ?? []).map((plan) => ({ plan: plan.id, title: titleOf(plan), status: plan.status })),
    unread: data.unread ?? [],
  };
};

// ---------------------------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------------------------

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const sinceKo = (since) => String(since).replace(/^(\d+)d$/u, "$1일").replace(/^(\d+)h$/u, "$1시간").replace(/^(\d+)m$/u, "$1분");

const WORDS = {
  ko: {
    where: "어디까지 왔나",
    whereShort: "어디까지",
    oneLine: "한 줄 요약",
    counts: ({ since, finished, nearly, waiting }) => `최근 ${sinceKo(since)}: 끝난 계획 ${finished}개 · 거의 끝(◐) ${nearly}개 · 나를 기다리는 것 ${waiting}건`,
    countsShort: ({ finished, nearly, waiting }) => `끝난 계획 ${finished}개 · ◐ ${nearly}개 · 기다리는 것 ${waiting}건`,
    road: "① 지나온 길 · 끝난 계획을 날짜순으로",
    next: "다음",
    star: "북극성",
    start: "출발",
    lanes: (n) => `레인 ${n}개`,
    reports: (k, n) => `보고서 ${k}/${n} 있음`,
    reportsShort: (k, n) => `보고서 ${k}/${n}`,
    noGauge: "게이지 없음",
    nowTag: "(지금)",
    cancelledShort: (when) => `(실행 ${when} 취소됨)`,
    omitted: (n) => `…앞서 끝난 계획 ${n}개 더`,
    impossible: (reason) => `◐ = 남은 줄은 모두 "할 수 없음" 기록: ${reason}`,
    noStations: "이 기간에 끝나거나 진행 중인 계획이 없어요",
    running: "② 지금 돌아가는 것 ●",
    waiting: "③ 나를 기다리는 것 ⏳",
    nowBox: "지금",
    self: (title) => `● 이 세션: ${title}`,
    stage: (text) => `  단계: ${text}`,
    other: (title) => `● 다른 세션: ${title}`,
    run: (title, count) => `● 실행 중: ${title}${count}`,
    lanesRun: (n, k) => `● 레인 ${n}개 → 보고서 ${k}/${n} 있음`,
    lanesShort: (n, k) => `● 레인 ${n}개: 보고서 ${k}/${n}`,
    cancelled: (title, when) => `✕ ${when} 실행 취소: ${title}`,
    nothingRunning: "돌아가는 것 없음",
    push: (n) => `⏳ push 허락 ${n}건 (하나씩 따로 yes)`,
    pushShort: (n) => `push 허락 ${n}건`,
    commits: "커밋",
    session: (title) => `⏳ 세션이 답을 기다려요: ${title}`,
    parked: (n, title) => `⏳ 멈춘 단계 ${n}개: ${title} (lit approve / lit deny)`,
    parkedShort: (n) => `멈춘 단계 ${n}개`,
    restart: (title) => `⏳ 취소된 실행을 다시 시작할지: ${title}`,
    restartShort: (n) => `취소된 실행 ${n}개`,
    asksShort: (n) => `HANDOFF 질문 ${n}개`,
    sessionShort: (n) => `답을 기다리는 세션 ${n}개`,
    cannot: "(push·출시는 내가 대신 못 하는 일)",
    nothingWaiting: "기다리는 것 없음",
    starTitle: "④ 북극성까지",
    starShort: "북극성까지",
    starLine: "북극성",
    met: "기준 통과 기록",
    metShort: "기준",
    metHint: "← 측정 줄이 체크된 기준",
    metUnknown: (n) => `모름 — 측정 줄이 적히지 않은 기준 ${n}개`,
    road2: "로드맵 줄",
    road2Short: "줄",
    roadHint: "← 열린 계획 체크 줄 합",
    unknownTotal: "모름 — 총량 기록 없음",
    ticked: (row) => `${row}번 줄 체크됨`,
    open: (row) => `${row}번 줄 열림`,
    noRow: "측정 줄 없음",
    note: (row, date, text) => `${row}번 줄 마지막 메모${date ? ` (${date})` : ""}: "${text}"`,
    stale: (n, list) => `${STALE_DAYS}일 넘게 손 안 댄 열린 계획 ${n}개: ${list}`,
    dropped: (n, list) => `그만둔 계획 ${n}개: ${list}`,
    noStar: '북극성 기록 없음 — 계획에 "north star" 절도, HANDOFF에 north-star: 줄도 없어요',
    noStarShort: "북극성 기록 없음",
    remaining: (names) => `남은 기준: ${names}`,
    routeStar: (met, road) => [met, road].filter(Boolean).join(" · "),
    roadStar: (k, n) => `로드맵 ${k}/${n}`,
    metStar: (k, n) => `기준 통과 기록 ${k}/${n}`,
    nextTitle: "⑤ 다음 한 걸음",
    nextShort: "다음 한 걸음",
    skipped: (s, n, to) => `(HANDOFF 다음 ${s}번은 이미 충족: 보고서 파일 ${n}개 있음 → ${to}번부터)`,
    noAuto: "저절로 실행되지 않아요.",
    type: (say) => `"${say}"라고 입력하면 이어가요.`,
    noNext: "기록된 다음 단계가 없어요",
    unread: (list) => `못 읽음: ${list}`,
    allRead: "모든 기록 읽음",
    window: (since) => `기간: 최근 ${sinceKo(since)}`,
    sources: { store: "세션 저장소", plans: "계획 파일", herdr: "herdr 상태", git: "git" },
  },
  en: {
    where: "where you are",
    whereShort: "where",
    oneLine: "In one line",
    counts: ({ since, finished, nearly, waiting }) => `Last ${since}: ${plural(finished, "plan", "plans")} finished · ${nearly} nearly (◐) · ${waiting} waiting on you`,
    countsShort: ({ finished, nearly, waiting }) => `${finished} finished · ◐ ${nearly} · ${waiting} waiting`,
    road: "① The road so far · finished plans by date",
    next: "next",
    star: "north star",
    start: "start",
    lanes: (n) => plural(n, "lane", "lanes"),
    reports: (k, n) => `reports ${k}/${n} present`,
    reportsShort: (k, n) => `reports ${k}/${n}`,
    noGauge: "no gauge",
    nowTag: "(now)",
    cancelledShort: (when) => `(run cancelled ${when})`,
    omitted: (n) => `…${plural(n, "earlier finished plan", "earlier finished plans")} not shown`,
    impossible: (reason) => `◐ = every row left is marked IMPOSSIBLE: ${reason}`,
    noStations: "No plan finished or running in this window",
    running: "② Running now ●",
    waiting: "③ Waiting on you ⏳",
    nowBox: "Now",
    self: (title) => `● This session: ${title}`,
    stage: (text) => `  step: ${text}`,
    other: (title) => `● Another session: ${title}`,
    run: (title, count) => `● Running: ${title}${count}`,
    lanesRun: (n, k) => `● ${plural(n, "lane", "lanes")} → reports ${k}/${n} present`,
    lanesShort: (n, k) => `● ${plural(n, "lane", "lanes")}: reports ${k}/${n}`,
    cancelled: (title, when) => `✕ run cancelled ${when}: ${title}`,
    nothingRunning: "Nothing running",
    push: (n) => `⏳ ${plural(n, "push", "pushes")} to allow (one yes each)`,
    pushShort: (n) => plural(n, "push", "pushes"),
    commits: "commits",
    session: (title) => `⏳ A session waits for your answer: ${title}`,
    parked: (n, title) => `⏳ ${plural(n, "parked step", "parked steps")}: ${title} (lit approve / lit deny)`,
    parkedShort: (n) => plural(n, "parked step", "parked steps"),
    restart: (title) => `⏳ Start the cancelled run again? ${title}`,
    restartShort: (n) => plural(n, "cancelled run", "cancelled runs"),
    asksShort: (n) => plural(n, "HANDOFF ask", "HANDOFF asks"),
    sessionShort: (n) => `${plural(n, "session asks", "sessions ask")} you`,
    cannot: "(pushes and releases are yours to run)",
    nothingWaiting: "Nothing waits on you",
    starTitle: "④ To the north star",
    starShort: "To the north star",
    starLine: "North star",
    met: "Bars with a pass",
    metShort: "bars",
    metHint: "← measuring row ticked",
    metUnknown: (n) => `unknown — ${plural(n, "bar names", "bars name")} no measuring row`,
    road2: "Roadmap rows",
    road2Short: "rows",
    roadHint: "← ticked rows of the open plans",
    unknownTotal: "unknown — no total on record",
    ticked: (row) => `row ${row} ticked`,
    open: (row) => `row ${row} open`,
    noRow: "no measuring row",
    note: (row, date, text) => `Last note on row ${row}${date ? ` (${date})` : ""}: "${text}"`,
    stale: (n, list) => `${plural(n, "open plan", "open plans")} untouched for ${STALE_DAYS}+ days: ${list}`,
    dropped: (n, list) => `${plural(n, "dropped plan", "dropped plans")}: ${list}`,
    noStar: 'No north star on record — no plan has a "north star" section and HANDOFF has no north-star: line',
    noStarShort: "No north star on record",
    remaining: (names) => `bars left: ${names}`,
    routeStar: (met, road) => [met, road].filter(Boolean).join(" · "),
    roadStar: (k, n) => `roadmap ${k}/${n}`,
    metStar: (k, n) => `bars passed ${k}/${n}`,
    nextTitle: "⑤ One next step",
    nextShort: "One next step",
    skipped: (s, n, to) => `(HANDOFF next ${s} is already met: ${plural(n, "report file exists", "report files exist")} → from ${to})`,
    noAuto: "Nothing runs on its own.",
    type: (say) => `Type "${say}" to continue.`,
    noNext: "No next step on record",
    unread: (list) => `Not read: ${list}`,
    allRead: "Every record read",
    window: (since) => `window: last ${since}`,
    sources: { store: "session store", plans: "plan files", herdr: "herdr state", git: "git" },
  },
};

const two = (n) => String(n).padStart(2, "0");
const day = (ms) => (Number.isFinite(ms) ? `${two(new Date(ms).getMonth() + 1)}-${two(new Date(ms).getDate())}` : "  ·  ");
const clock = (ms) => (Number.isFinite(ms) ? `${two(new Date(ms).getHours())}:${two(new Date(ms).getMinutes())}` : "");
const padTo = (text, width) => `${text}${" ".repeat(Math.max(0, width - displayWidth(text)))}`;
const padLeft = (text, width) => `${" ".repeat(Math.max(0, width - displayWidth(text)))}${text}`;
const fit = (text, width) => padTo(clipToWidth(text, Math.max(1, width)), width);

// `█████░░░░░`: `cells` cells, floored, one cell for any progress and never full before the end.
const bar = (done, total, cells) => {
  if (!known(done) || !known(total) || total === 0) return null;
  const k = Math.min(done, total);
  let filled = Math.floor((k * cells) / total);
  if (k > 0 && filled === 0) filled = 1;
  if (k < total && filled === cells) filled = cells - 1;
  return `${"█".repeat(filled)}${"░".repeat(cells - filled)}`;
};
const count = (done, total) => (known(done) && known(total) && total > 0 ? `${done}/${total}` : null);

// Word wrap by display width; a word longer than a line is clipped. At most `max` lines.
const wrap = (text, width, max = 3) => {
  const out = [];
  let current = "";
  for (const word of flat(text).split(" ").filter(Boolean)) {
    const joined = current ? `${current} ${word}` : word;
    if (displayWidth(joined) <= width) current = joined;
    else {
      if (current) out.push(current);
      current = clipToWidth(word, width);
    }
  }
  if (current) out.push(current);
  if (out.length > max) {
    const kept = out.slice(0, max);
    kept[max - 1] = clipToWidth(`${kept[max - 1]} ${out.slice(max).join(" ")}`, width);
    return kept;
  }
  return out.length ? out : [""];
};

// Whole items joined with " · ", as many per line as fit; the rest counted on the last line.
const pack = (items, width, max) => {
  const lines = [];
  for (const [index, item] of items.entries()) {
    const joined = lines.length ? `${lines.at(-1)} · ${item}` : null;
    if (joined && displayWidth(joined) <= width) lines[lines.length - 1] = joined;
    else if (lines.length < max) lines.push(clipToWidth(item, width));
    else {
      lines[max - 1] = clipToWidth(`${lines[max - 1]} …(+${items.length - index})`, width);
      break;
    }
  }
  return lines;
};

const boxTop = (title, right, width, heavy = false) => {
  const [h, l, r] = heavy ? ["━", "┏", "┓"] : ["─", "╭", "╮"];
  let head = `${l}${h} ${title} `;
  let tail = right ? ` ${right} ${h}${r}` : r;
  if (displayWidth(head) + displayWidth(tail) + 1 > width) tail = r;
  if (displayWidth(head) + displayWidth(tail) + 1 > width) head = `${l}${h} ${clipToWidth(title, Math.max(1, width - 6))} `;
  return `${head}${h.repeat(Math.max(0, width - displayWidth(head) - displayWidth(tail)))}${tail}`;
};
const boxBottom = (width, heavy = false) => (heavy ? `┗${"━".repeat(width - 2)}┛` : `╰${"─".repeat(width - 2)}╯`);
const boxLine = (text, width, heavy = false) => {
  const side = heavy ? "┃" : "│";
  return `${side} ${fit(text, width - 4)} ${side}`;
};
const box = (title, right, body, width, heavy = false) => [boxTop(title, right, width, heavy), ...body.map((line) => boxLine(line, width, heavy)), boxBottom(width, heavy)];

const glyph = { done: "✓", impossible: "◐", now: "●", next: "○" };
const nameIn = (item, lang) => (lang === "ko" && item?.summaryKo ? item.summaryKo : item?.title ?? "unknown");

const stationTitle = (station, w, lang) => (station.kind === "lanes" ? w.lanes(station.lanes) : nameIn(station, lang));

// The step in the heavy frame and what to type, from the journey's `next`.
const stepLines = (next, w, lang) => {
  if (next.source === "ladder") return { text: next.text[lang] ?? next.text.en, tail: next.say ? w.type(next.say) : w.noAuto };
  if (next.source === "handoff") return { text: next.text, tail: w.noAuto, skipped: next.skipped ? w.skipped(next.skipped.step, next.skipped.reports, next.step) : null };
  return { text: w.noNext, tail: w.noAuto };
};

const header = (journey, w, width, short) => {
  const at = Date.parse(journey.generatedAt);
  const right = short ? `${day(at)} ${clock(at)}` : `${journey.folder} · ${day(at)} ${clock(at)}`;
  const inner = width - 4;
  const counts = (short ? w.countsShort : w.counts)({ since: journey.since, ...journey.summary });
  const body = [];
  if (short) {
    if (journey.summary.title) body.push(...wrap(journey.summary.title, inner, 2));
    body.push(...wrap(counts, inner, 2));
  } else {
    const label = `${w.oneLine}  `;
    const indent = " ".repeat(displayWidth(label));
    const lines = [...(journey.summary.title ? wrap(journey.summary.title, inner - displayWidth(label), 2) : []), ...wrap(counts, inner - displayWidth(label), 2)];
    lines.forEach((line, index) => body.push(`${index ? indent : label}${line}`));
  }
  return box(`🔥 LIT · lit adhd · ${short ? w.whereShort : w.where}`, right, body, width);
};

const sourceName = (w, key) => w.sources[key] ?? key;
const footer = (journey, w, width) => {
  const parts = [journey.unread.length ? w.unread(journey.unread.map((key) => sourceName(w, key)).join(", ")) : w.allRead, w.window(journey.since)];
  return [clipToWidth(`  ${parts.join(" · ")}`, width)];
};

// ---- 100 columns ------------------------------------------------------------------------------

const routeLines = (stations, w, inner) => {
  const n = stations.length;
  const seg = Math.max(2, Math.min(10, Math.floor((inner - 2) / n)));
  let route = "";
  for (const [index, station] of stations.entries()) {
    const following = stations[index + 1];
    const solid = following && following.mark !== "next" && station.mark !== "next" && !(station.mark === "now" && following.mark !== "now");
    route += glyph[station.mark] + (solid ? "━" : "┄").repeat(seg - 1);
  }
  route += "★";
  const place = (labels) => {
    let out = "";
    for (const [index, label] of labels.entries()) {
      const at = index * seg;
      if (!label || displayWidth(out) > at || (index < labels.length - 1 && displayWidth(label) >= seg)) continue;
      out = `${padTo(out, at)}${label}`;
    }
    return out;
  };
  const numbers = place([...stations.map((_, index) => String(index + 1)), ""]);
  const dates = place([...stations.map((station) => (station.mark === "next" ? w.next : day(station.atMs))), w.star]);
  return [route, numbers, ...(seg >= 7 ? [dates] : [])];
};

const roadBox = (journey, w, lang, width) => {
  const inner = width - 4;
  const stations = journey.stations;
  if (!stations.length) return box(w.road, null, [w.noStations], width);
  const body = [...routeLines(stations, w, inner), ""];
  const indexWidth = String(stations.length).length;
  const right = (station) => {
    if (station.kind === "lanes") return `${w.reports(station.reports, station.lanes)} · ${w.noGauge}`;
    const k = count(station.done, station.total);
    return k ? `${padLeft(k, 7)}  ${bar(station.done, station.total, 10)}` : `${padLeft("·", 7)}  ${w.noGauge}`;
  };
  const rightWidth = Math.max(19, ...stations.map((station) => displayWidth(right(station))));
  for (const [index, station] of stations.entries()) {
    const left = `${padLeft(String(index + 1), indexWidth)} ${glyph[station.mark]} ${padTo(station.mark === "next" ? w.next : day(station.atMs), 5)}  `;
    const titleWidth = inner - displayWidth(left) - rightWidth - 2;
    body.push(`${left}${fit(stationTitle(station, w, lang), titleWidth)}  ${right(station)}`);
  }
  if (journey.stationsOmitted) body.push(w.omitted(journey.stationsOmitted));
  const impossible = stations.find((station) => station.impossible);
  if (impossible) body.push("", ...wrap(w.impossible(impossible.impossible), inner, 2));
  return box(w.road, null, body, width);
};

const runningLines = (journey, w, lang, inner) => {
  const out = [];
  const { running } = journey;
  if (running.self) {
    out.push(clipToWidth(w.self(running.self.title), inner));
    const stage = [running.self.skill, running.self.stage].filter(Boolean).join(" · ");
    if (stage) out.push(w.stage(stage));
  }
  for (const title of running.sessions) out.push(clipToWidth(w.other(title), inner));
  for (const run of running.runs) {
    const k = count(run.done, run.total);
    out.push(clipToWidth(w.run(nameIn(run, lang), k ? ` ${k}` : ""), inner));
  }
  if (running.lanes) {
    out.push(w.lanesRun(running.lanes.total, running.lanes.reports));
    out.push(...pack(running.lanes.names.map((name) => clipToWidth(flat(name), 26)), inner - 2, 3).map((line) => `  ${line}`));
  }
  for (const run of running.cancelled) out.push(...wrap(w.cancelled(run.title, `${day(run.atMs)} ${clock(run.atMs)}`), inner - 2, 2).map((line, index) => (index ? `  ${line}` : line)));
  return out.length ? out : [w.nothingRunning];
};

const waitingLines = (journey, w, inner) => {
  const out = [];
  const { waiting } = journey;
  if (waiting.pushes.length) {
    out.push(w.push(waiting.pushes.length));
    out.push(...wrap(`${waiting.pushes.map((item) => `${item.name} ${item.ahead}`).join(" · ")} ${w.commits}`, inner - 3, 3).map((line) => `   ${line}`));
  }
  for (const session of waiting.sessions) {
    out.push(clipToWidth(w.session(session.title), inner));
    if (session.question) out.push(clipToWidth(`   “${session.question}”`, inner));
  }
  for (const item of waiting.parked) out.push(...wrap(w.parked(item.count, item.title), inner - 3, 2).map((line, index) => (index ? `   ${line}` : line)));
  for (const ask of waiting.asks) out.push(...wrap(`⏳ ${ask}`, inner - 3, 2).map((line, index) => (index ? `   ${line}` : line)));
  for (const run of waiting.restarts) out.push(...wrap(w.restart(run.title), inner - 3, 2).map((line, index) => (index ? `   ${line}` : line)));
  if (!out.length) return [w.nothingWaiting];
  if (waiting.pushes.length) out.push("", w.cannot);
  return out;
};

const twoPanels = (leftTitle, left, rightTitle, right, width) => {
  const leftInner = Math.floor((width - 7) / 2);
  const rightInner = width - 7 - leftInner;
  const top = (title, inner, corner) => {
    const head = `─ ${clipToWidth(title, inner - 2)} `;
    return `${head}${"─".repeat(Math.max(0, inner + 2 - displayWidth(head)))}${corner}`;
  };
  const rows = Math.max(left.length, right.length);
  const lines = [`╭${top(leftTitle, leftInner, "┬")}${top(rightTitle, rightInner, "╮")}`];
  for (let index = 0; index < rows; index += 1) lines.push(`│ ${fit(left[index] ?? "", leftInner)} │ ${fit(right[index] ?? "", rightInner)} │`);
  lines.push(`╰${"─".repeat(leftInner + 2)}┴${"─".repeat(rightInner + 2)}╯`);
  return lines;
};

const labelWidth = (w) => Math.max(displayWidth(w.met), displayWidth(w.road2));
const metGaugeLine = (star, w, cells, short) => {
  const label = short ? padTo(w.metShort, 5) : padTo(w.met, labelWidth(w));
  if (!star.known) return `${label} ${short ? "" : " "}${w.metUnknown(star.measures.filter((measure) => measure.met === null).length)}`;
  return `${label} ${short ? "" : " "}${bar(star.met, star.total, cells)}  ${short ? `${star.met}/${star.total}` : `${padTo(`${star.met}/${star.total}`, 13)}${w.metHint}`}`;
};
const roadGaugeLine = (road, w, cells, short) => {
  const label = short ? padTo(w.road2Short, 5) : padTo(w.road2, labelWidth(w));
  const k = count(road.done, road.total);
  if (!k) return `${label} ${short ? "" : " "}${w.unknownTotal}`;
  const text = `${k} (${Math.floor((road.done * 100) / road.total)}%)`;
  return `${label} ${short ? "" : " "}${bar(road.done, road.total, cells)}  ${short ? text : `${padTo(text, 13)}${w.roadHint}`}`;
};

const starBox = (journey, w, width) => {
  const inner = width - 4;
  const star = journey.northStar;
  const body = [];
  if (star) {
    const sentence = star.measures.map((measure) => [measure.name, measure.bar].filter(Boolean).join(" ")).join(" · ");
    const label = `${w.starLine}: `;
    wrap(sentence, inner - displayWidth(label), 2).forEach((line, index) => body.push(`${index ? " ".repeat(displayWidth(label)) : label}${line}`));
    body.push("", metGaugeLine(star, w, 30, false), roadGaugeLine(journey.roadmap, w, 30, false), "");
    const nameWidth = Math.floor((inner - 2) / 2) - 4 - 16;
    const cells = star.measures.map((measure) => {
      const mark = measure.met === true ? "✓" : measure.met === false ? "○" : "?";
      const state = measure.met === true ? w.ticked(measure.row) : measure.met === false ? w.open(measure.row) : w.noRow;
      return `${mark} ${fit(measure.name, nameWidth)} ${state}`;
    });
    const half = Math.ceil(cells.length / 2);
    const column = Math.floor((inner - 2) / 2);
    for (let index = 0; index < half; index += 1) body.push(`  ${fit(cells[index], column - 2)}${cells[half + index] ? `  ${clipToWidth(cells[half + index], column - 2)}` : ""}`);
    for (const note of star.notes) body.push(clipToWidth(`  ${w.note(note.row, note.date ? note.date.slice(5) : null, note.text)}`, inner));
  } else {
    body.push(...wrap(w.noStar, inner, 2), "", roadGaugeLine(journey.roadmap, w, 30, false));
  }
  if (journey.stalePlans.length) {
    const list = journey.stalePlans.map((plan) => `${plan.name}${count(plan.done, plan.total) ? ` ${count(plan.done, plan.total)}` : ""}`).join(" · ");
    wrap(w.stale(journey.stalePlans.length, list), inner - 4, 3).forEach((line, index) => body.push(`${index ? "    " : "  "}${line}`));
  }
  if (journey.dropped.length) {
    wrap(w.dropped(journey.dropped.length, journey.dropped.map((plan) => plan.title).join(" · ")), inner - 4, 2).forEach((line, index) => body.push(`${index ? "    " : "  "}${line}`));
  }
  const title = star ? `${w.starTitle} · ${star.title}` : w.starTitle;
  return box(title, null, body, width);
};

const nextBox = (journey, w, lang, width, short) => {
  const inner = width - 4;
  const step = stepLines(journey.next, w, lang);
  const body = wrap(step.text, inner - 2, short ? 2 : 3).map((line, index) => `${index ? "  " : "▶ "}${line}`);
  if (step.skipped && !short) body.push(...wrap(step.skipped, inner - 2, 2).map((line) => `  ${line}`));
  body.push(`  ${step.tail}`);
  return box(short ? w.nextShort : w.nextTitle, null, body, width, true);
};

// Each drawn line carries the section it belongs to, so the painter can colour its frame.
const tagged = (tag, lines, extra = {}) => lines.map((text) => ({ text, tag, ...extra }));
const PANEL_SPLIT = 2 + Math.floor((WIDE - 7) / 2) + 1;

const renderWide = (journey, w, lang) => {
  const width = WIDE;
  return [
    ...tagged("header", header(journey, w, width, false)),
    ...tagged("road", roadBox(journey, w, lang, width)),
    ...tagged("panels", twoPanels(w.running, runningLines(journey, w, lang, Math.floor((width - 7) / 2)), w.waiting, waitingLines(journey, w, width - 7 - Math.floor((width - 7) / 2)), width), { split: PANEL_SPLIT }),
    ...tagged("star", starBox(journey, w, width)),
    ...tagged("next", nextBox(journey, w, lang, width, false)),
    ...tagged("footer", footer(journey, w, width)),
  ];
};

// ---- narrower: the route turns vertical ---------------------------------------------------------

const renderNarrow = (journey, w, lang, width) => {
  const out = [...tagged("header", header(journey, w, width, true))];
  const road = [];
  const star = journey.northStar;
  const roadmap = journey.roadmap;
  if (journey.stations.length) {
    road.push(` ${w.start}`);
    for (const [index, station] of journey.stations.entries()) {
      const k = count(station.done, station.total);
      const right = station.kind === "lanes" ? w.reportsShort(station.reports, station.lanes) : k ? `${padLeft(k, 5)} ${bar(station.done, station.total, 8)}` : "";
      const left = `  ${glyph[station.mark]} ${padTo(station.mark === "next" ? w.next : day(station.atMs), 5)}  `;
      const title = `${stationTitle(station, w, lang)}${station.mark === "now" ? ` ${w.nowTag}` : ""}`;
      const titleWidth = width - displayWidth(left) - displayWidth(right) - 1;
      road.push(right ? `${left}${fit(title, titleWidth)} ${right}` : clipToWidth(`${left}${title}`, width));
      if (station.cancelledAtMs) road.push(clipToWidth(`  ┆        ${w.cancelledShort(clock(station.cancelledAtMs))}`, width));
      const following = journey.stations[index + 1];
      // Solid up to what runs now, dotted from there to the star.
      const solid = following && following.mark !== "next" && station.mark !== "next" && !(station.mark === "now" && following.mark !== "now");
      if (following || !station.cancelledAtMs) road.push(`  ${solid ? "│" : "┆"}`);
    }
    const met = star ? (star.known ? w.metStar(star.met, star.total) : null) : null;
    const roadText = count(roadmap.done, roadmap.total) ? w.roadStar(roadmap.done, roadmap.total) : null;
    road.push(clipToWidth(`  ★ ${w.star}  ${star ? w.routeStar(met, roadText) || w.noStarShort : w.routeStar(w.noStarShort, roadText)}`, width));
  } else {
    road.push(` ${w.noStations}`);
  }
  out.push(...tagged("vroute", road));
  const inner = width - 4;
  const now = [];
  const { running, waiting } = journey;
  if (running.self) now.push(clipToWidth(`${w.self(running.self.title)}${running.self.stage ? ` (${running.self.stage})` : ""}`, inner));
  for (const title of running.sessions.slice(0, 1)) now.push(clipToWidth(w.other(title), inner));
  for (const run of running.runs) now.push(clipToWidth(w.run(nameIn(run, lang), count(run.done, run.total) ? ` ${count(run.done, run.total)}` : ""), inner));
  if (running.lanes) now.push(w.lanesShort(running.lanes.total, running.lanes.reports));
  for (const run of running.cancelled.slice(0, 1)) now.push(clipToWidth(w.cancelled(run.title, clock(run.atMs)), inner));
  const asks = [
    waiting.pushes.length ? w.pushShort(waiting.pushes.length) : null,
    waiting.sessions.length ? w.sessionShort(waiting.sessions.length) : null,
    waiting.parked.length ? w.parkedShort(waiting.parked.reduce((sum, item) => sum + item.count, 0)) : null,
    waiting.asks.length ? w.asksShort(waiting.asks.length) : null,
    waiting.restarts.length ? w.restartShort(waiting.restarts.length) : null,
  ].filter(Boolean);
  if (asks.length) now.push(...wrap(`⏳ ${asks.join(" · ")}`, inner - 3, 3).map((line, index) => (index ? `   ${line}` : line)));
  out.push(...tagged("now", box(w.nowBox, null, now.length ? now : [w.nothingRunning, w.nothingWaiting], width)));
  const cells = Math.max(4, Math.min(20, width - 30));
  const starBody = [];
  if (star) {
    const metLine = metGaugeLine(star, w, cells, true);
    const passed = star.measures.filter((measure) => measure.met === true).map((measure) => `${clipToWidth(measure.name, 14)} ✓`).join(" ");
    starBody.push(clipToWidth(displayWidth(`${metLine}  ${passed}`) <= inner ? `${metLine}  ${passed}` : metLine, inner));
    starBody.push(roadGaugeLine(roadmap, w, cells, true));
    const left = star.measures.filter((measure) => measure.met !== true);
    if (left.length) starBody.push(...wrap(w.remaining(left.map((measure) => measure.name).join(" · ")), inner, 2));
  } else {
    starBody.push(w.noStarShort, roadGaugeLine(roadmap, w, cells, true));
  }
  out.push(...tagged("star", box(w.starShort, null, starBody, width)));
  out.push(...tagged("next", nextBox(journey, w, lang, width, true)));
  out.push(...tagged("footer", footer(journey, w, width)));
  return out;
};

// ---- colour: the LitOpenCode look (flame and lime from the mark, Tokyo Night accents) ---------------

const TN = {
  flame: [255, 99, 55], lime: [215, 247, 91], orange: [255, 158, 100], cyan: [125, 207, 255], blue: [122, 162, 247], red: [247, 118, 142], green: [158, 206, 106],
  amber: [224, 175, 104], yellow: [255, 215, 95], ink: [192, 202, 245], dim: [86, 95, 137], faint: [59, 66, 97], dark: [26, 27, 38],
};
const SECTION = { header: TN.flame, road: TN.cyan, star: TN.amber, now: TN.blue, footer: TN.dim };
const mix = (a, b, t) => a.map((value, index) => Math.round(value + (b[index] - value) * Math.max(0, Math.min(1, t))));
// The `🔥 LIT` pill and the header and next-step frames run along one gradient: flame, then lime.
const pillStop = (t) => (t < 0.5 ? mix(TN.flame, TN.orange, t * 2) : mix(TN.orange, TN.lime, (t - 0.5) * 2));
const FRAME = /[╭╮╰╯─│┬┴┏┓┗┛━┃]/u;
const OPENING = /^[╭╰┏┗]/u;

// The xterm 256-colour cube index for an RGB triple.
const nearestXterm256 = (r, g, b) => 16 + 36 * Math.round((r / 255) * 5) + 6 * Math.round((g / 255) * 5) + Math.round((b / 255) * 5);

const sgr = (style, depth) => {
  const codes = [];
  if (style.bold) codes.push("1");
  if (style.dim) codes.push("2");
  const colour = (rgb, base) => (depth === "truecolor" ? `${base};2;${rgb.join(";")}` : `${base};5;${nearestXterm256(...rgb)}`);
  if (style.fg) codes.push(colour(style.fg, 38));
  if (style.bg) codes.push(colour(style.bg, 48));
  return codes.length ? `\x1b[${codes.join(";")}m` : "";
};

// Character indexes of every match of `pattern` in `chars` (an array of code points).
const spans = (chars, pattern) => {
  const text = chars.join("");
  const out = [];
  for (const match of text.matchAll(pattern)) {
    const start = [...text.slice(0, match.index)].length;
    out.push([start, start + [...match[0]].length]);
  }
  return out;
};

/** One laid-out line in colour: escapes wrap whole characters and never change the text. */
const paintLine = ({ text, tag, split }, width, depth) => {
  const chars = [...text];
  const styles = chars.map(() => null);
  const cols = [];
  let col = 0;
  for (const ch of chars) {
    cols.push(col);
    col += displayWidth(ch);
  }
  const set = (index, style) => { styles[index] = { ...(styles[index] ?? {}), ...style }; };
  const range = ([from, to], style) => { for (let index = from; index < to; index += 1) set(index, style); };
  if (tag === "footer") {
    chars.forEach((_, index) => set(index, { fg: TN.dim }));
    return emit(chars, styles, depth);
  }
  const sectionColour = (index) => {
    if (tag === "panels") return cols[index] < split ? TN.blue : TN.orange;
    if (tag === "next" || tag === "header") return pillStop(Math.min(1, cols[index] / Math.max(1, width - 1)));
    return SECTION[tag] ?? TN.cyan;
  };
  const frameIndex = new Set();
  if (OPENING.test(text)) chars.forEach((ch, index) => { if (FRAME.test(ch)) frameIndex.add(index); });
  else if (/^[│┃]/u.test(text)) {
    frameIndex.add(0);
    frameIndex.add(chars.length - 1);
    if (tag === "panels") chars.forEach((ch, index) => { if (ch === "│" && cols[index] === split) frameIndex.add(index); });
  }
  const isBody = (index) => !frameIndex.has(index);
  // Content first, then the frame over it.
  if (OPENING.test(text) && /^[╭┏]/u.test(text)) {
    // Titles: bold in their section's colour; the header's `🔥 LIT` is the pill.
    for (const [from, to] of spans(chars, /[─━] [^─━]+? (?=[─━])/gu)) {
      range([from + 2, to - 1], { bold: true, fg: sectionColour(from + 2) });
    }
    const pill = spans(chars, / 🔥 LIT /gu)[0];
    if (pill) {
      const n = pill[1] - pill[0];
      for (let index = pill[0]; index < pill[1]; index += 1) set(index, { bold: true, bg: pillStop((index - pill[0]) / Math.max(1, n - 1)), fg: TN.dark });
    }
    for (const span of spans(chars, /\d\d-\d\d \d\d:\d\d/gu)) range(span, { bold: false, fg: TN.dim });
  } else {
    // The route: the finished part a green→cyan gradient, now bright, the future dim, the star amber.
    const routeAt = text.search(/[✓◐●○][━┄]/u);
    if (routeAt >= 0 && text.includes("★")) {
      const route = spans(chars, /[✓◐●○━┄★]+/gu)[0];
      const nowAt = chars.findIndex((ch, index) => index >= route[0] && (ch === "●" || ch === "○"));
      const end = nowAt < 0 ? route[1] : nowAt;
      for (let index = route[0]; index < route[1]; index += 1) {
        const ch = chars[index];
        if (index < end) set(index, { fg: mix(TN.green, TN.cyan, (index - route[0]) / Math.max(1, end - route[0])), bold: ch !== "━" });
        else if (ch === "●") set(index, { bold: true, fg: TN.yellow });
        else if (ch === "★") set(index, { bold: true, fg: TN.amber });
        else set(index, { fg: TN.faint });
      }
    } else {
      chars.forEach((ch, index) => {
        if (!isBody(index)) return;
        if (ch === "✓") set(index, { bold: true, fg: TN.green });
        else if (ch === "◐") set(index, { bold: true, fg: TN.amber });
        else if (ch === "●") set(index, { bold: true, fg: TN.yellow });
        else if (ch === "★") set(index, { bold: true, fg: TN.amber });
        else if (ch === "○") set(index, { fg: TN.dim });
        else if (ch === "┄" || ch === "┆" || ch === "░") set(index, { fg: TN.faint });
        else if (ch === "│" && tag === "vroute") set(index, { fg: TN.green });
        else if (ch === "▶") set(index, { bold: true, fg: TN.red });
      });
      // A waiting item or a cancel colours its whole cell.
      for (const [glyphChar, colour] of [["⏳", TN.orange], ["✕", TN.red]]) {
        chars.forEach((ch, index) => {
          if (ch !== glyphChar) return;
          let end = index;
          while (end < chars.length && isBody(end)) end += 1;
          range([index, end], { fg: colour });
          set(index, { bold: true });
        });
      }
      // Gauge fills: one gradient per run.
      for (const [from, to] of spans(chars, /█+/gu)) {
        for (let index = from; index < to; index += 1) set(index, { fg: mix(TN.green, TN.cyan, (index - from) / Math.max(1, to - from - 1)) });
      }
      for (const span of spans(chars, /\d+\/\d+(?: \(\d+%\))?/gu)) range(span, { bold: true, fg: TN.ink });
      for (const span of spans(chars, /(?<![\d/-])\d\d-\d\d(?: \d\d:\d\d)?(?![\d/-])/gu)) range(span, { fg: TN.dim });
      for (const span of spans(chars, /← [^│┃]*/gu)) range(span, { fg: TN.dim });
    }
  }
  frameIndex.forEach((index) => set(index, { fg: sectionColour(index), bold: false }));
  return emit(chars, styles, depth);
};

const emit = (chars, styles, depth) => {
  let out = "";
  let run = "";
  let current = "";
  const flush = () => {
    if (run) out += current ? `${current}${run}\x1b[0m` : run;
    run = "";
  };
  chars.forEach((ch, index) => {
    const code = ch === " " && !styles[index]?.bg ? "" : styles[index] ? sgr(styles[index], depth) : "";
    if (code !== current) {
      flush();
      current = code;
    }
    run += ch;
  });
  flush();
  return out;
};

// ---- ASCII: for terminals without UTF-8, every glyph keeps its width -------------------------------

const ASCII = new Map(Object.entries({
  "✓": "v", "◐": "~", "●": "*", "○": "o", "★": "*", "━": "=", "┄": ".", "█": "#", "░": ".", "✕": "x", "▶": ">", "┆": ":",
  "╭": "+", "╮": "+", "╰": "+", "╯": "+", "┬": "+", "┴": "+", "┏": "+", "┓": "+", "┗": "+", "┛": "+", "─": "-", "│": "|", "┃": "|",
  "①": "1", "②": "2", "③": "3", "④": "4", "⑤": "5", "←": "<", "→": ">", "…": ".", "·": "-", "≤": "<", "≥": ">", "“": "\"", "”": "\"", "‘": "'", "’": "'", "—": "-", "–": "-",
  "⏳": "! ", "🔥": "**",
}));
const toAscii = (text) => [...text].map((ch) => {
  if (ASCII.has(ch)) return ASCII.get(ch);
  if (ch.codePointAt(0) < 0x80 || /\p{Script=Hangul}/u.test(ch)) return ch;
  return "?".repeat(displayWidth(ch));
}).join("");

/**
 * How the terminal wants colour: `plain` (NO_COLOR, TERM=dumb, no TERM), else `truecolor` when COLORTERM
 * or TERM says so, else `256`. `LITOPENCODE_HUD_COLOR_DEPTH` (plain, 16, 256, truecolor) forces it, as
 * it does for the HUD; 16 draws the 256 palette's nearest colours.
 */
export const colorDepthOf = (env = {}) => {
  if (env.NO_COLOR !== undefined || /^dumb$/iu.test(env.TERM ?? "")) return "plain";
  const forced = (env.LITOPENCODE_HUD_COLOR_DEPTH ?? "").toLowerCase();
  if (forced === "plain" || forced === "truecolor") return forced;
  if (forced === "16" || forced === "256") return "256";
  if (/^(?:truecolor|24bit)$/iu.test(env.COLORTERM ?? "") || /direct/iu.test(env.TERM ?? "")) return "truecolor";
  return (env.TERM ?? "") === "" ? "plain" : "256";
};

/** `ascii` for a locale that is set and not UTF-8, else `unicode`. */
export const glyphsOf = (env = {}) => {
  const locale = env.LC_ALL || env.LC_CTYPE || env.LANG || "";
  return locale && !/utf-?8/iu.test(locale) ? "ascii" : "unicode";
};

/**
 * The journey as text. `width` is the terminal's: 100 columns or more draws the 100-column map,
 * anything narrower the vertical route. No line is wider than `width`. `color` adds the colours
 * (`depth` `truecolor` or `256`) as escapes around laid-out characters only; `glyphs: "ascii"` swaps
 * every box and status glyph for ASCII of the same width.
 */
export const renderJourney = (journey, { lang = "ko", width = WIDE, color = false, depth = "truecolor", glyphs = "unicode" } = {}) => {
  const w = WORDS[lang] ?? WORDS.en;
  const columns = Number.isInteger(width) && width > 0 ? width : WIDE;
  const drawn = Math.min(columns, WIDE);
  const lines = (columns >= WIDE ? renderWide(journey, w, lang) : renderNarrow(journey, w, lang, columns)).map((line) => ({ ...line, text: clipToWidth(line.text, drawn) }));
  const painted = color ? lines.map((line) => paintLine(line, drawn, depth)) : lines.map((line) => line.text);
  const text = `${painted.join("\n")}\n`;
  return glyphs === "ascii" ? toAscii(text) : text;
};

// ---- markdown: the same five sections for a chat reply ---------------------------------------------

const MD_STATUS = { done: "✅", impossible: "🟡", now: "🔵", next: "⚪" };
const mdBar = (done, total, cells) => (bar(done, total, cells) ? `\`${bar(done, total, cells)}\`` : null);

const MD = {
  ko: {
    date: "날짜", plan: "계획", progress: "진행", self: "이 세션", other: "다른 세션", run: "실행 중", cancelled: "실행 취소",
    push: (n) => `push 허락 ${n}건`, pushNote: "(하나씩 따로 yes)", session: "답을 기다리는 세션", parked: (n) => `멈춘 단계 ${n}개`, restart: "취소된 실행을 다시 시작할지:",
    measure: "기준", bar: "목표", row: "측정 줄", state: "상태", ticked: "체크됨", open: "열림", rowLabel: (row) => `${row}번 줄`,
  },
  en: {
    date: "date", plan: "plan", progress: "progress", self: "This session", other: "Another session", run: "Running", cancelled: "Run cancelled",
    push: (n) => plural(n, "push to allow", "pushes to allow"), pushNote: "(one yes each)", session: "A session waits for your answer", parked: (n) => plural(n, "parked step", "parked steps"), restart: "Start the cancelled run again?",
    measure: "bar", bar: "target", row: "measured by", state: "state", ticked: "ticked", open: "open", rowLabel: (row) => `row ${row}`,
  },
};

/** The journey as GitHub markdown. Every record string is escaped, so it cannot open markup. */
export const renderJourneyMarkdown = (journey, { lang = "ko" } = {}) => {
  const w = WORDS[lang] ?? WORDS.en;
  const m = MD[lang] ?? MD.en;
  const at = Date.parse(journey.generatedAt);
  const out = [`## 🔥 LIT · lit adhd — ${w.where}`, `<sub>${plain(journey.folder)} · ${day(at)} ${clock(at)} · ${w.window(journey.since)}</sub>`, ""];
  const counts = w.counts({ since: journey.since, ...journey.summary });
  out.push(journey.summary.title ? `> **${w.oneLine}** ${plain(journey.summary.title)}  ` : `> **${w.oneLine}**  `, `> ${plain(counts)}`, "");

  out.push(`### ${w.road}`, "");
  if (journey.stations.length) {
    out.push("```text", ...routeLines(journey.stations, w, 76), "```", "");
    out.push(`| # | | ${m.date} | ${m.plan} | ${m.progress} |`, "|---:|:---:|:---:|---|---|");
    journey.stations.forEach((station, index) => {
      const k = count(station.done, station.total);
      const progress = station.kind === "lanes" ? `${w.reports(station.reports, station.lanes)} · ${w.noGauge}` : k ? `${mdBar(station.done, station.total, 10)} **${k}**` : w.noGauge;
      const name = plain(stationTitle(station, w, lang)) + (station.cancelledAtMs ? ` <sub>${plain(w.cancelledShort(`${day(station.cancelledAtMs)} ${clock(station.cancelledAtMs)}`))}</sub>` : "");
      out.push(`| ${index + 1} | ${MD_STATUS[station.mark]} | ${station.mark === "next" ? w.next : day(station.atMs)} | ${name} | ${progress} |`);
    });
    const star = journey.northStar;
    const road = journey.roadmap;
    const met = star?.known ? w.metStar(star.met, star.total) : null;
    const roadText = count(road.done, road.total) ? w.roadStar(road.done, road.total) : null;
    out.push(`| | ⭐ | | **${w.star}** | ${plain(w.routeStar(star ? met : w.noStarShort, roadText) || w.noStarShort)} |`);
    if (journey.stationsOmitted) out.push("", `_${plain(w.omitted(journey.stationsOmitted))}_`);
    const impossible = journey.stations.find((station) => station.impossible);
    if (impossible) out.push("", `> ${plain(w.impossible(impossible.impossible))}`);
  } else {
    out.push(`_${plain(w.noStations)}_`);
  }
  out.push("");

  out.push(`### ${w.running}`, "");
  const { running, waiting } = journey;
  const items = [];
  if (running.self) items.push(`- 🔵 **${m.self}**: ${plain(running.self.title)}${running.self.skill ? ` · \`${[running.self.skill, running.self.stage].filter(Boolean).join(" · ").replace(/`/gu, "'")}\`` : ""}`);
  for (const title of running.sessions) items.push(`- 🔵 **${m.other}**: ${plain(title)}`);
  for (const run of running.runs) items.push(`- 🔵 **${m.run}**: ${plain(nameIn(run, lang))}${count(run.done, run.total) ? ` ${mdBar(run.done, run.total, 10)} **${count(run.done, run.total)}**` : ""}`);
  if (running.lanes) items.push(`- 🔵 **${plain(w.lanes(running.lanes.total))}**: ${plain(w.reports(running.lanes.reports, running.lanes.total))} — ${running.lanes.names.map((name) => plain(name)).join(" · ")}`);
  for (const run of running.cancelled) items.push(`- ❌ **${m.cancelled}** ${day(run.atMs)} ${clock(run.atMs)}: ${plain(run.title)}`);
  out.push(...(items.length ? items : [`_${w.nothingRunning}_`]), "");

  out.push(`### ${w.waiting}`, "");
  const waits = [];
  if (waiting.pushes.length) waits.push(`- ⏳ **${m.push(waiting.pushes.length)}** ${m.pushNote}: ${waiting.pushes.map((item) => `${plain(item.name)} **${item.ahead}**`).join(" · ")} ${w.commits}`);
  for (const session of waiting.sessions) waits.push(`- ⏳ **${m.session}**: ${plain(session.title)}${session.question ? ` — “${plain(session.question)}”` : ""}`);
  for (const item of waiting.parked) waits.push(`- ⏳ **${m.parked(item.count)}**: ${plain(item.title)} (\`lit approve\` / \`lit deny\`)`);
  for (const ask of waiting.asks) waits.push(`- ⏳ ${plain(ask)}`);
  for (const run of waiting.restarts) waits.push(`- ⏳ **${m.restart}** ${plain(run.title)}`);
  out.push(...(waits.length ? waits : [`_${w.nothingWaiting}_`]));
  if (waiting.pushes.length) out.push("", `<sub>${w.cannot}</sub>`);
  out.push("");

  const star = journey.northStar;
  out.push(`### ${w.starTitle}${star ? ` · ${plain(star.title)}` : ""}`, "");
  if (star) {
    out.push(`| ${m.measure} | ${m.bar} | ${m.row} | ${m.state} |`, "|---|---|---|---|");
    for (const measure of star.measures) {
      const state = measure.met === true ? `✅ ${m.ticked}` : measure.met === false ? `⚪ ${m.open}` : `❔ ${w.noRow}`;
      out.push(`| ${plain(measure.name)} | ${plain(measure.bar)} | ${measure.row ? m.rowLabel(measure.row) : "—"} | ${state} |`);
    }
    out.push("");
    out.push(star.known ? `**${w.met}** ${mdBar(star.met, star.total, 20)} **${star.met}/${star.total}**  ` : `**${w.met}** ${plain(w.metUnknown(star.measures.filter((measure) => measure.met === null).length))}  `);
  } else {
    out.push(`_${plain(w.noStar)}_`, "");
  }
  const road = journey.roadmap;
  out.push(count(road.done, road.total) ? `**${w.road2}** ${mdBar(road.done, road.total, 20)} **${count(road.done, road.total)} (${Math.floor((road.done * 100) / road.total)}%)**` : `**${w.road2}** ${w.unknownTotal}`);
  for (const note of star?.notes ?? []) out.push("", `> ${plain(w.note(note.row, note.date ? note.date.slice(5) : null, note.text))}`);
  if (journey.stalePlans.length) out.push("", `_${plain(w.stale(journey.stalePlans.length, journey.stalePlans.map((plan) => `${plan.name}${count(plan.done, plan.total) ? ` ${count(plan.done, plan.total)}` : ""}`).join(" · ")))}_`);
  if (journey.dropped.length) out.push("", `_${plain(w.dropped(journey.dropped.length, journey.dropped.map((plan) => plan.title).join(" · ")))}_`);
  out.push("");

  const step = stepLines(journey.next, w, lang);
  out.push(`### ${w.nextTitle}`, "", `> **▶ ${plain(step.text)}**  `);
  if (step.skipped) out.push(`> ${plain(step.skipped)}  `);
  out.push(`> _${plain(step.tail)}_`, "");
  out.push(`<sub>${plain(journey.unread.length ? w.unread(journey.unread.map((key) => sourceName(w, key)).join(", ")) : w.allRead)} · ${plain(w.window(journey.since))}</sub>`);
  return `${out.join("\n")}\n`;
};
