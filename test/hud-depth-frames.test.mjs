import assert from "node:assert/strict";
import { test } from "node:test";
import { cardMinimum, fullCardMinimum, missionCard } from "../src/tui/mission-card.ts";
import { bandCard, statusCard } from "../src/tui/mission-band.ts";
import { buildMissionView } from "../src/tui/mission-model.ts";
import { restingFrameFor } from "../src/tui/mission-motion.ts";
import { paintSky } from "../src/tui/mission-sunset.ts";
import { threadsOf } from "../src/tui/mission-threads.ts";
import { announcedDepth, chipLine, homeLine, hudLook, lineWidth, missionPanel, nearest256Hex, paletteFromTheme } from "../src/tui/mission-text.ts";
import { footerBudget, footerStatus } from "../src/v2/tui-footer.ts";

// The HUD on a terminal that is not truecolor, and below the card's size limits.
process.env.LITOPENCODE_HUD_GLYPHS = "square";
const now = Date.parse("2026-11-30T09:00:00.000Z");
const base = paletteFromTheme({ background: "#0a0a0a", backgroundPanel: "#141414", backgroundElement: "#1e1e1e" }, "dark");
const truecolor = { ...base, synthwave: true };
const indexed = { ...truecolor, palette256: true };
const todos = [["Write greeting", "completed"], ["Add tests", "in_progress"], ["Run npm test", "pending"]].map(([content, status]) => ({ content, status }));
const view = buildMissionView({ todos, now, marks: [{ at: now - 180_000, mode: "lit-task" }], sessionStatus: "busy", live: { tool: "edit", start: now - 9000 } });
const goalView = buildMissionView({
  marks: [{ at: now - 60_000, mode: "lit-loop" }], todos: [], now, agent: "lit-loop", sessionStatus: "busy",
  ledger: { version: 1, activeGoalId: "g1", goals: [{ id: "g1", sessionId: "s", objective: "o", title: "hello.txt greeting", status: "active", createdAt: new Date(now - 60_000).toISOString(), updatedAt: "", criteria: [["C1", "pass"], ["C2", "pending"]].map(([id, status]) => ({ id, scenario: `${id} README`, qaChannel: "", testRef: "", status, evidence: [] })), checkpoints: [], steering: [], reviewBlockers: [] }] }
});
const lane = (name, more = {}) => ({ kind: "task", name, status: "working", startedAt: now - 34_000, touchedAt: now, ...more });
const threads = threadsOf([{ kind: "stack", name: "lit-task", status: "working", touchedAt: now, done: 1, total: 3 }, lane("Write greeting", { done: 1, total: 3 }), lane("lit-prover"), lane("문서 정리", { status: "done", doneAt: now - 9000 })], now);
const input = (extra = {}) => ({ view, frame: restingFrameFor(view, now), busy: true, motion: true, rows: 40, threads, chips: [{ name: "lit-task", current: true }, { name: "debugging", current: false }], figures: { contextPercent: 34, branch: "main", inLane: false }, scene: { t: 1003.4 }, ...extra });
const text = (line) => line.map((segment) => segment.text).join("");

// Every colour of the xterm 256 palette that a program may ask for (16 to 255), built here from the published layout.
const levels = [0, 95, 135, 175, 215, 255];
const palette256 = new Set([
  ...levels.flatMap((r) => levels.flatMap((g) => levels.map((b) => [r, g, b]))),
  ...Array.from({ length: 24 }, (_, i) => [8 + 10 * i, 8 + 10 * i, 8 + 10 * i])
].map((rgb) => "#" + rgb.map((value) => value.toString(16).padStart(2, "0")).join("")));
const strangers = (lines) => [...new Set(lines.flatMap((line) => line.flatMap((segment) => [segment.fg, segment.bg]).filter((hex) => hex !== undefined && !palette256.has(hex))))];

test("only a terminal that announces 256 colours gets palette entries; one that announces nothing keeps the released colours", () => {
  const look = (env, mode = "dark") => {
    const { synthwave, palette256 } = hudLook(env, mode);
    return { synthwave, palette256 };
  };
  assert.deepEqual(look({ COLORTERM: "truecolor" }), { synthwave: true, palette256: false });
  assert.deepEqual(look({ TERM: "xterm-direct" }), { synthwave: true, palette256: false });
  assert.deepEqual(look({ TERM: "xterm-256color" }), { synthwave: true, palette256: true });
  assert.deepEqual(look({ TERM: "xterm-256color" }, "light"), { synthwave: false, palette256: true }, "a light background gets the plain card");
  assert.deepEqual(look({}), { synthwave: false, palette256: false }, "nothing announced: the theme's own colours, as released");
  assert.deepEqual(look({ TERM: "xterm" }), { synthwave: false, palette256: false });
  assert.deepEqual(look({ TERM: "xterm-256color", NO_COLOR: "1" }), { synthwave: false, palette256: false });
  assert.deepEqual(look({ TERM: "dumb" }), { synthwave: false, palette256: false });
  assert.equal(announcedDepth({ TERM: "xterm-256color", COLORTERM: "truecolor" }), "truecolor");
  for (const hex of ["#000000", "#ff6337", "#5fd7ff", "#0a0a0a", "#141414", "#7d8590", "#ffffff", "#b457d6", "#1a1030"]) {
    const snapped = nearest256Hex(hex);
    assert.ok(palette256.has(snapped), `${hex} -> ${snapped}`);
    assert.equal(nearest256Hex(snapped), snapped, "a palette entry stays itself");
  }
  assert.equal(nearest256Hex("#ff0000"), "#ff0000");
  assert.equal(nearest256Hex("#0a0a0a"), "#080808");
});

test("every surface draws only 256-palette colours when the palette says the terminal is not truecolor", () => {
  const frame = restingFrameFor(view, now);
  const surfaces = {
    "full card": [72, 100, 120, 160].flatMap((width) => missionCard(input(), indexed, width)),
    "full card, idle": [100].flatMap((width) => missionCard(input({ busy: false, scene: {}, threads: undefined }), indexed, width)),
    "plain card": [40, 60, 71].flatMap((width) => statusCard(input({ scene: undefined }), indexed, width)),
    "compact card": [1, 6, 12, 39].flatMap((width) => missionCard(input(), indexed, width)),
    chip: [8, 20, 40, 80].map((budget) => chipLine(view, frame, indexed, budget)),
    home: [20, 40, 69].map((budget) => homeLine({ title: "Spanish greeting", passed: 3, total: 3, complete: true }, indexed, budget)),
    footer: [60, 100, 130].map((columns) => footerStatus({ name: "lit-loop", view, frame, palette: indexed, budget: footerBudget({ columns, sidebar: columns > 120, busy: false }) })),
    panel: missionPanel(view, frame, indexed).rows
  };
  for (const [name, lines] of Object.entries(surfaces)) {
    assert.ok(lines.length > 0, name);
    assert.deepEqual(strangers(lines), [], name);
  }
  const panel = missionPanel(view, frame, indexed);
  for (const hex of [panel.border, panel.titleColor, panel.background]) assert.ok(hex === undefined || palette256.has(hex), `panel box ${hex}`);
  const band = bandCard(goalView, restingFrameFor(goalView, now), indexed, 100);
  assert.ok(palette256.has(band.border), `band card border ${band.border}`);
  assert.deepEqual(strangers(band.rows), []);
  assert.ok(strangers(missionCard(input(), truecolor, 120)).length > 0, "the truecolor card keeps its own colours");
});

test("the card is the same card in 256 colours: same rows, same badge pill, same sunset", () => {
  for (const width of [72, 100, 120]) {
    const [full, indexedRows] = [missionCard(input(), truecolor, width), missionCard(input(), indexed, width)];
    assert.deepEqual(indexedRows.map(text), full.map(text), `width ${width}`);
    assert.ok(indexedRows[0].some((segment) => segment.bg !== undefined && segment.text.includes("LIT") === false && segment.text !== " "), "the pill keeps its filled cells");
    if (width >= 100) assert.ok(indexedRows.some((row) => /[▁▂▃▄▅▆▇█]{8,}/u.test(text(row))), `the sun stands at ${width}`);
  }
});

test("the sea is drawn only where the card has room for the sun, so a narrow card keeps no stray wave", () => {
  const rowsFor = (inner) => ["interview – plan – WORK", "", "finished"].map((words) => [{ text: words + " ".repeat(inner - words.length), fg: "#ffffff" }]);
  for (let inner = 24; inner < 72; inner += 1) {
    const rows = rowsFor(inner);
    for (const t of [0, 1003.4, 17.5]) assert.deepEqual(paintSky(rows, inner, { dim: false, t }).rows.map(text), rows.map(text), `inner ${inner} t ${t}`);
  }
  const wide = paintSky(rowsFor(100), 100, { dim: false, t: 1003.4 });
  assert.ok(wide.rows.some((row) => /[▁▂▃▄▅▆▇█]{8,}/u.test(text(row))), "the sun still stands on a wide card");
});

test("a card below its limit is one clean line: one badge, no fragment, never wider than the window, never empty", () => {
  for (let width = 1; width < cardMinimum; width += 1) {
    const rows = missionCard(input(), truecolor, width);
    assert.equal(rows.length, 1, `width ${width}`);
    assert.equal(lineWidth(rows[0]), width, `width ${width}: ${text(rows[0])}`);
    const shown = text(rows[0]);
    assert.notEqual(shown.trim(), "", `width ${width} is not empty`);
    assert.doesNotMatch(shown, /[╭╮╰╯│─]/u, `width ${width} has no frame fragment`);
    assert.ok((shown.match(/LIT/gu) ?? []).length <= 1, `width ${width} badge count`);
    if (width >= 8) assert.match(shown, /LIT/u, `width ${width} names the product`);
    if (width >= 14) assert.match(shown, /WORK/u, `width ${width} names the stage`);
    if (width >= 20) assert.match(shown, /1\/3/u, `width ${width} counts the tasks`);
  }
  const idle = missionCard(input({ view: buildMissionView({ marks: [], todos: [], now }), busy: false, scene: {}, threads: undefined }), truecolor, 30);
  assert.equal(idle.length, 1);
  assert.match(text(idle[0]), /LIT/u);
});

test("the frame closes at every width from the limit up, in plain, full and 256-colour forms", () => {
  for (const palette of [truecolor, indexed, base, { ...base, round: true }]) {
    for (let width = cardMinimum; width <= 220; width += width < 130 ? 1 : 9) {
      const withScene = palette.synthwave === true;
      const rows = missionCard(input(withScene ? {} : { scene: undefined }), palette, width);
      rows.forEach((row, index) => {
        const shown = text(row);
        assert.equal(lineWidth(row), width, `width ${width} row ${index}: ${shown}`);
        const [first, last] = index === 0 ? ["╭", "╮"] : index === rows.length - 1 ? ["╰", "╯"] : ["│", "│"];
        assert.equal(shown[0], first, `width ${width} row ${index} opens with ${first}`);
        assert.equal(shown.at(-1), last, `width ${width} row ${index} closes with ${last}`);
      });
      assert.ok(rows.every((row) => (text(row).match(/🔥 ?LIT|LIT/gu) ?? []).length <= 1), `width ${width} badge once per row`);
    }
  }
  assert.ok(fullCardMinimum >= cardMinimum);
});

test("Apple Terminal, a 256-colour terminal with a light profile by default, keeps the plain card unless a background hint says dark", () => {
  const apple = { TERM: "xterm-256color", TERM_PROGRAM: "Apple_Terminal" };
  const look = (env, mode = "dark") => {
    const { synthwave, palette256 } = hudLook(env, mode);
    return { synthwave, palette256 };
  };
  assert.deepEqual(look(apple), { synthwave: false, palette256: true }, "plain, in palette colours");
  assert.match(hudLook(apple, "dark").plain, /^Apple Terminal with no background hint; /u);
  assert.deepEqual(look({ ...apple, COLORFGBG: "15;0" }), { synthwave: true, palette256: true }, "a dark background hint gets the card");
  assert.deepEqual(look({ ...apple, COLORFGBG: "0;15" }), { synthwave: false, palette256: true }, "a light background hint keeps the plain card even when the theme says dark");
  assert.deepEqual(look({ ...apple, COLORFGBG: "0;7" }), { synthwave: false, palette256: true });
  assert.equal(hudLook({ ...apple, COLORFGBG: "0;15" }, "dark").plain, "light ground; use a dark theme");
  assert.deepEqual(look({ ...apple, COLORTERM: "truecolor" }), { synthwave: true, palette256: false }, "a truecolor announcement is not the 256-only default");
  assert.deepEqual(look({ ...apple, TERM_PROGRAM: "iTerm.app" }), { synthwave: true, palette256: true });
  assert.equal(hudLook({ COLORTERM: "truecolor" }, "dark").plain, undefined);
  assert.match(hudLook({}, "dark").plain, /^no colour depth announced; set COLORTERM=truecolor or TERM=xterm-256color$/u);
});

test("a home line never outgrows the room it was given", () => {
  for (let budget = 2; budget <= 70; budget += 1) {
    const line = homeLine({ title: "Spanish greeting 한국어", passed: 3, total: 3, complete: true }, truecolor, budget);
    assert.ok(line.length > 0 && lineWidth(line) <= budget, `budget ${budget}: ${text(line)}`);
  }
});
