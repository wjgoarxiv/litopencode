// HUD captures for LitOpenCode, drawn with no host and no model turn. OpenCode draws the HUD from text builders in
// src/tui/ and src/v2/tui-footer.ts (compiled into dist/); this module calls those builders on a fixed sample
// session, turns their segments into ANSI at the colour depth of each mode, prints that in a private tmux server at
// 120 columns, and saves what tmux shows (`capture-pane -e`). The host's own frame (the rounded box around the sidebar
// panel, the row the chip sits in) is the only part drawn here instead of by OpenCode: the panel border below.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const HUD_COLUMNS = 120;
export const HUD_ROWS = 40;
export const HUD_MODES = ["truecolor", "256color", "no-icon-font"];
const now = Date.parse("2026-11-25T09:00:00.000Z");
const privateUse = /[-]/u;

const card = (extra = []) => [/LIT/u, /lit-task/u, ...extra];

/** A surface with `narrow` is drawn once more below the size limit that `narrow.limit` names. */
export const HUD_SURFACES = [
  { id: "v1-card", host: "v1", slot: "app_bottom (the band)", draw: "card", expect: card([/WORK/u, /ctx 34%/u, /⎇ main/u]), narrow: { columns: 72, limit: "the full card needs 72 columns of card width (src/tui/mission-card.ts:15)", expect: card() } },
  { id: "v1-chip", host: "v1", slot: "session_prompt_right", draw: "chip", expect: [/LIT/u, /WORK/u, /1\/3/u], narrow: { columns: 120, chipColumns: 80, limit: "the chip steps down as the prompt row narrows (src/tui/mission-text.ts chipBudget)", expect: [/1\/3/u] } },
  { id: "v1-panel", host: "v1", slot: "sidebar_content", draw: "panel", expect: [/LIT ▸ WORK/u, /1\/3 tasks/u, /interview/u, /Add tests/u] },
  { id: "v1-home", host: "v1", slot: "home_bottom", draw: "home", expect: [/lit ready/u, /last: Spanish greeting/u, /✓ 3\/3/u] },
  { id: "v2-card", host: "v2", slot: "app", hostNote: "inside opencode2 this card is unproven: it was not visible on 2.2.5 (plans/2026-11-01-oc2-hud/report.md) and no capture of the current v2 card in the host exists, so treat it as a silent no-op there", draw: "card", expect: card([/WORK/u, /ctx 34%/u, /⎇ main/u]), narrow: { columns: 72, limit: "the full card needs 72 columns of card width (src/tui/mission-card.ts:15)", expect: card() } },
  { id: "v2-chip", host: "v2", slot: "prompt.footer.status", draw: "footer", footerColumns: 120, expect: [/LIT IGNITED · lit-loop/u, /WORK/u, /1\/3/u], narrow: { columns: 120, footerColumns: 100, limit: "the footer line steps down below about 110 columns (src/v2/tui-footer.ts)", expect: [/1\/3/u] } },
  { id: "v2-chip-sidebar", host: "v2", slot: "prompt.footer.status, sidebar assumed open (more than 120 columns)", draw: "footer", footerColumns: 160, expect: [/LIT IGNITED · lit-loop/u, /1\/3/u] },
  { id: "v2-panel", host: "v2", slot: "sidebar.content", draw: "panel", expect: [/LIT ▸ WORK/u, /1\/3 tasks/u, /interview/u, /Add tests/u] },
  { id: "v2-home", host: "v2", slot: "home.footer", draw: "home", expect: [/lit ready/u, /last: Spanish greeting/u, /✓ 3\/3/u] }
];

export const HUD_SILENT_NO_OPS = [
  "home line: draws nothing when the project has no earlier mission (homeLine returns an empty line)",
  "v2 footer: only the ignition mark when no lit view is active, and nothing when fewer than 2 cells are free",
  "band: off when the plugin option band is false; the OpenCode 1 home screen never has a card (session routes only)",
  "full card and sunset: only on a dark theme with truecolor and NO_COLOR unset, otherwise the plain card (the 256color capture shows it)"
];

export function hudPlan(hostKeys) {
  const surfaces = HUD_SURFACES.filter((surface) => hostKeys.includes(surface.host));
  return {
    kind: "renderer+tmux",
    needsHostTurn: false,
    hostSurfaceShown: false,
    verdictRule: "every capture is labelled BLOCKED \"renderer only\" (the renderer judge's PASS or FAIL is kept in the reason and in rendererVerdict): no host program draws these, so no host surface is shown. The exit status follows rendererVerdict: 0 when every renderer passed, 1 when one failed or a capture was BLOCKED for a real reason (no tmux, no build)",
    columns: HUD_COLUMNS,
    rows: HUD_ROWS,
    modes: HUD_MODES,
    captures: surfaces.reduce((sum, surface) => sum + HUD_MODES.length + (surface.narrow === undefined ? 0 : 1), 0),
    renderer: "dist/tui/*.js and dist/v2/tui-footer.js (run `npm run build` first); a private tmux server prints the ANSI; headless Chrome makes the PNGs",
    surfaces: surfaces.map(({ id, host, slot, narrow }) => ({ id, host, slot, needsHostTurn: false, ...(narrow === undefined ? {} : { narrow: { windowColumns: narrow.columns, drawnForColumns: narrow.chipColumns ?? narrow.footerColumns ?? narrow.columns, below: narrow.limit } }) })),
    silentNoOps: HUD_SILENT_NO_OPS
  };
}

// ---------- segments to ANSI ----------

const channels = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

/** The xterm-256 index nearest to a #rrggbb colour (the 6x6x6 cube or the grey ramp). */
export function nearest256(hex) {
  const [r, g, b] = channels(hex);
  const level = (value) => (value < 48 ? 0 : value < 115 ? 1 : Math.min(5, Math.floor((value - 35) / 40)));
  const steps = [0, 95, 135, 175, 215, 255];
  const [qr, qg, qb] = [level(r), level(g), level(b)];
  const cube = 16 + 36 * qr + 6 * qg + qb;
  const grey = Math.max(0, Math.min(23, Math.round(((r + g + b) / 3 - 8) / 10)));
  const greyValue = 8 + grey * 10;
  const distance = (x, y, z) => (r - x) ** 2 + (g - y) ** 2 + (b - z) ** 2;
  return distance(steps[qr], steps[qg], steps[qb]) <= distance(greyValue, greyValue, greyValue) ? cube : 232 + grey;
}

function sgr(segment, depth) {
  const colour = (hex, base) => {
    if (typeof hex !== "string" || !/^#[0-9a-f]{6}$/iu.test(hex)) return "";
    if (depth === 256) return `${base}8;5;${nearest256(hex)}`;
    const [r, g, b] = channels(hex);
    return `${base}8;2;${r};${g};${b}`;
  };
  const codes = [segment.bold === true ? "1" : "", colour(segment.fg, 3), colour(segment.bg, 4)].filter(Boolean);
  return codes.length === 0 ? "" : `\u001b[${codes.join(";")}m`;
}

export function lineToAnsi(line, depth) {
  return `${line.map((segment) => `${sgr(segment, depth)}${segment.text}\u001b[0m`).join("")}\n`;
}

// ---------- the product's own builders ----------

async function loadBuilders(distDir) {
  const load = (file) => import(pathToFileURL(path.join(distDir, file)).href);
  const [cardModule, model, motion, text, threads, footer, glyphs] = await Promise.all([
    load("tui/mission-card.js"), load("tui/mission-model.js"), load("tui/mission-motion.js"), load("tui/mission-text.js"),
    load("tui/mission-threads.js"), load("v2/tui-footer.js"), load("round-glyphs.js")
  ]);
  return { ...cardModule, ...model, ...motion, ...text, ...threads, ...footer, roundCaps: glyphs.roundCaps };
}

function sampleSession(b) {
  const todos = [["Write greeting", "completed"], ["Add tests", "in_progress"], ["Run npm test", "pending"]].map(([content, status]) => ({ content, status }));
  const view = b.buildMissionView({ todos, now, marks: [{ at: now - 180_000, mode: "lit-task" }], sessionStatus: "busy", live: { tool: "edit", start: now - 9000 } });
  const lane = (name, more = {}) => ({ kind: "task", name, status: "working", startedAt: now - 34_000, touchedAt: now, ...more });
  const threads = b.threadsOf([{ kind: "stack", name: "lit-task", status: "working", touchedAt: now, done: 1, total: 3 }, lane("Write greeting", { done: 1, total: 3 }), lane("lit-prover"), lane("문서 정리", { status: "done", doneAt: now - 9000 })], now);
  return { view, frame: b.restingFrameFor(view, now), threads, last: { title: "Spanish greeting", passed: 3, total: 3, complete: true } };
}

/** Palette of one mode, decided by the product's own rules: the badge gate and the glyph rule, given that mode's environment. */
function paletteFor(b, mode) {
  const base = b.paletteFromTheme({ background: "#0a0a0a", backgroundPanel: "#141414", backgroundElement: "#1e1e1e" }, "dark");
  const env = mode === "256color" ? { TERM: "xterm-256color" } : { COLORTERM: "truecolor", TERM: "xterm-256color" };
  const glyphs = mode === "no-icon-font" ? { LITOPENCODE_GLYPHS: "square" } : { LITOPENCODE_GLYPHS: "round" };
  const round = b.roundCaps(glyphs, () => false);
  return { ...base, ...(b.synthwaveBadgeAllowed(env, "dark") ? { synthwave: true } : {}), round };
}

function panelLines(b, panel) {
  const width = b.panelWidth;
  const bar = (left, title, right, titleColour, fill) => {
    const dashes = Math.max(0, width - b.cellWidth(left) - b.cellWidth(title) - b.cellWidth(right) - b.cellWidth(fill));
    return [{ text: left, fg: panel.border }, { text: title, fg: titleColour ?? panel.border, bold: true }, { text: "─".repeat(dashes), fg: panel.border }, { text: right, fg: titleColour ?? panel.border }, { text: fill, fg: panel.border }];
  };
  const inner = width - 4;
  const lines = [bar("╭─", panel.title ?? "", "", panel.titleColor, "╮")];
  for (const row of panel.rows) {
    const used = b.lineWidth(row);
    lines.push([{ text: "│ ", fg: panel.border }, ...row, { text: " ".repeat(Math.max(0, inner - used)), fg: panel.border }, { text: " │", fg: panel.border }]);
  }
  lines.push(bar("╰", "", panel.bottomTitle ?? "", panel.titleColor, "─╯"));
  return lines;
}

function drawSurface(b, session, surface, mode, narrow) {
  const palette = paletteFor(b, mode === "narrow" ? "truecolor" : mode);
  const columns = narrow === undefined ? HUD_COLUMNS : narrow.columns;
  const pad = (line, width) => [{ text: " ".repeat(Math.max(0, width - b.lineWidth(line))), fg: palette.text }, ...line];
  if (surface.draw === "card") {
    return b.missionCard({
      view: session.view, frame: session.frame, busy: true, motion: true, rows: HUD_ROWS, threads: session.threads,
      chips: [{ name: "lit-task", current: true }, { name: "debugging", current: false }],
      figures: { contextPercent: 34, branch: "main", inLane: false },
      ...(palette.synthwave === true ? { scene: { t: 1003.4 } } : {})
    }, palette, columns - 2);
  }
  if (surface.draw === "chip") {
    const width = narrow?.chipColumns ?? HUD_COLUMNS;
    const budget = b.chipBudget({ width, sidebar: "auto", child: false });
    return [pad(b.chipLine(session.view, session.frame, palette, budget), columns)];
  }
  if (surface.draw === "footer") {
    const footerColumns = narrow?.footerColumns ?? surface.footerColumns;
    const budget = b.footerBudget({ columns: footerColumns, sidebar: footerColumns > 120, busy: false });
    return [b.footerStatus({ name: "lit-loop", view: session.view, frame: session.frame, palette, budget })];
  }
  if (surface.draw === "panel") return panelLines(b, b.missionPanel(session.view, session.frame, palette));
  const line = b.homeLine(session.last, palette, Math.min(69, columns - 10));
  return [[{ text: " ".repeat(Math.max(0, Math.floor((columns - b.lineWidth(line)) / 2))), fg: palette.text }, ...line]];
}

/** Every capture the surfaces call for, as ANSI text with the window width it is printed in; no tmux, no files. */
export async function renderCaptures(distDir, hostKeys) {
  const builders = await loadBuilders(distDir);
  const session = sampleSession(builders);
  const captures = [];
  for (const surface of HUD_SURFACES.filter((candidate) => hostKeys.includes(candidate.host))) {
    const variants = [...HUD_MODES.map((mode) => ({ mode })), ...(surface.narrow === undefined ? [] : [{ mode: "narrow", narrow: surface.narrow }])];
    for (const variant of variants) {
      const lines = drawSurface(builders, session, surface, variant.mode, variant.narrow);
      const depth = variant.mode === "256color" ? 256 : 24;
      captures.push({
        surface: surface.id,
        slot: surface.slot,
        hostNote: surface.hostNote,
        mode: variant.mode,
        columns: variant.narrow === undefined ? HUD_COLUMNS : Math.min(HUD_COLUMNS, variant.narrow.columns),
        expect: variant.narrow === undefined ? surface.expect : variant.narrow.expect,
        ansi: lines.map((line) => lineToAnsi(line, depth)).join("")
      });
    }
  }
  return captures;
}

// ---------- the judge ----------

export const stripSgr = (text) => text.replace(/\u001b\[[0-9;:?]*[ -/]*[@-~]/gu, "");

/** PASS: not empty, every expected field is on screen, and the colour depth is the mode's. */
export function judgeCapture({ mode, expect, ansi, text }) {
  if (text.trim() === "") return { verdict: "FAIL", reason: "the surface drew nothing (empty capture)" };
  const missing = expect.filter((field) => !field.test(text)).map(String);
  if (missing.length > 0) return { verdict: "FAIL", reason: `expected fields missing from the text: ${missing.join(", ")}` };
  const truecolor = /\u001b\[[0-9;]*\b38;2;/u.test(ansi);
  const palette256 = /\u001b\[[0-9;]*\b38;5;/u.test(ansi);
  if (mode === "256color") {
    if (!palette256) return { verdict: "FAIL", reason: "no 38;5 colour sequence in a 256-colour capture" };
    if (/\u001b\[[0-9;]*\b[34]8;2;/u.test(ansi)) return { verdict: "FAIL", reason: "a truecolor 38;2/48;2 sequence in a 256-colour capture" };
    return { verdict: "PASS", reason: "fields present, 256-colour sequences only" };
  }
  if (!truecolor) return { verdict: "FAIL", reason: `no 38;2 colour sequence in a ${mode} capture` };
  if (mode === "no-icon-font" && (privateUse.test(text) || privateUse.test(stripSgr(ansi)))) return { verdict: "FAIL", reason: "a private-use (icon font) glyph in the no-icon-font capture" };
  return { verdict: "PASS", reason: mode === "no-icon-font" ? "fields present, truecolor, no private-use glyphs" : "fields present, truecolor sequences" };
}

/**
 * What the capture proves. Nothing here ran a host, so no capture shows a host surface: the verdict is BLOCKED and
 * says "renderer only", with the renderer's own judgement kept in the reason. A renderer that failed stays FAIL.
 */
export function rendererOnly(capture, judged) {
  if (judged.verdict !== "PASS") return judged;
  const note = capture.hostNote === undefined ? "" : `; ${capture.hostNote}`;
  return { verdict: "BLOCKED", reason: `renderer only, the host surface is not shown (host slot: ${capture.slot}); renderer judge: PASS, ${judged.reason}${note}` };
}

/**
 * The exit status of --hud: green when every capture's renderer judged PASS, whatever the "renderer only" label says.
 * A capture with no renderer verdict (no tmux, no build) was BLOCKED for a real reason and is not green, and no captures at all is not green.
 */
export function hudGreen(entries) {
  return entries.length > 0 && entries.every((entry) => (entry.rendererVerdict ?? entry.verdict) === "PASS");
}

// ---------- tmux ----------

function tmux(socket, ...args) {
  return spawnSync("tmux", ["-L", socket, ...args], { encoding: "utf8" });
}

const trimBlankTail = (text) => text.replace(/(?:\n[ \t]*)+$/u, "\n");

/** Prints `ansi` in a private tmux window of `columns` x 40 and returns what tmux shows, with and without colour codes. */
async function printInTmux(socket, work, name, columns, ansi) {
  const file = path.join(work, `${name}.in`);
  fs.writeFileSync(file, ansi);
  const session = `hud-${name}`;
  const started = tmux(socket, "new-session", "-d", "-s", session, "-x", String(columns), "-y", String(HUD_ROWS), "-c", work, `cat '${file}'; sleep 30`);
  if (started.status !== 0) return { error: (started.stderr ?? "").trim() || "tmux could not start" };
  let plain = "";
  for (let tries = 0; tries < 100 && plain.trim() === ""; tries += 1) {
    await sleep(100);
    plain = tmux(socket, "capture-pane", "-p", "-t", session).stdout ?? "";
  }
  await sleep(100);
  const colour = tmux(socket, "capture-pane", "-e", "-p", "-t", session).stdout ?? "";
  plain = tmux(socket, "capture-pane", "-p", "-t", session).stdout ?? "";
  tmux(socket, "kill-session", "-t", session);
  return { ansi: trimBlankTail(colour), text: trimBlankTail(plain) };
}

// ---------- PNG through headless Chrome ----------

// The Chrome path and the font folder are macOS defaults, read-only; SHOT_CHROME and SHOT_FONT_DIR override them.
const chromePath = () => process.env.SHOT_CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const fontFile = path.join(process.env.SHOT_FONT_DIR || path.join(os.homedir(), "Library", "Fonts"), "JetBrainsMonoNerdFontMono-Regular.ttf");

const ansiPalette = ["#2b2039", "#ff5c8a", "#4fe0a5", "#ffcc66", "#7aa2ff", "#d18cff", "#5fe1ff", "#d9cfe6", "#6f5d86", "#ff86a8", "#82f3c6", "#ffe08a", "#a3c0ff", "#e3b0ff", "#93efff", "#ffffff"];

function hexOf256(n) {
  if (n < 16) return ansiPalette[n];
  if (n < 232) {
    const steps = [0, 95, 135, 175, 215, 255];
    const i = n - 16;
    return `#${[steps[Math.floor(i / 36)], steps[Math.floor(i / 6) % 6], steps[i % 6]].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  }
  const v = 8 + (n - 232) * 10;
  return `#${[v, v, v].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

const escapeHtml = (text) => text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");

/** SGR text to HTML spans: bold, 16/256/truecolor foreground and background, which is all tmux gives back. */
export function ansiToHtml(ansi, wide) {
  let style = { fg: null, bg: null, bold: false };
  let out = "";
  const apply = (params) => {
    const p = params === "" ? [0] : params.split(/[;:]/u).map(Number);
    for (let i = 0; i < p.length; i += 1) {
      const c = p[i];
      if (c === 0) style = { fg: null, bg: null, bold: false };
      else if (c === 1) style.bold = true;
      else if (c === 22) style.bold = false;
      else if (c >= 30 && c <= 37) style.fg = ansiPalette[c - 30];
      else if (c >= 90 && c <= 97) style.fg = ansiPalette[c - 90 + 8];
      else if (c >= 40 && c <= 47) style.bg = ansiPalette[c - 40];
      else if (c >= 100 && c <= 107) style.bg = ansiPalette[c - 100 + 8];
      else if (c === 39) style.fg = null;
      else if (c === 49) style.bg = null;
      else if (c === 38 || c === 48) {
        let value = null;
        if (p[i + 1] === 5) { value = hexOf256(p[i + 2] ?? 0); i += 2; }
        else if (p[i + 1] === 2) { value = `#${[p[i + 2], p[i + 3], p[i + 4]].map((v) => (v ?? 0).toString(16).padStart(2, "0")).join("")}`; i += 4; }
        if (c === 38) style.fg = value; else style.bg = value;
      }
    }
  };
  for (const row of ansi.replace(/\r/gu, "").split("\n")) {
    let html = "";
    for (const token of row.split(/(\u001b\[[0-9;:]*m)/u)) {
      const m = /^\u001b\[([0-9;:]*)m$/u.exec(token);
      if (m) { apply(m[1]); continue; }
      const css = [style.fg ? `color:${style.fg}` : "", style.bg ? `background:${style.bg}` : "", style.bold ? "font-weight:700" : ""].filter(Boolean).join(";");
      for (const ch of token) {
        const cell = wide(ch);
        if (cell === 0) { html += escapeHtml(ch); continue; }
        html += `<span class="c${cell === 2 ? " w" : ""}"${css ? ` style="${css}"` : ""}>${escapeHtml(ch)}</span>`;
      }
    }
    out += `<div class="l">${html || " "}</div>`;
  }
  return out;
}

const pageCss = (font) => `${fs.existsSync(font) ? `@font-face{font-family:TermMono;src:url("${pathToFileURL(font).href}")}` : ""}
html,body{margin:0;background:#1a1124}
.win{padding:18px 22px;font:15px/21px TermMono,"JetBrainsMono Nerd Font Mono",Menlo,monospace;color:#e9e0f5;background:#1a1124}
.l{white-space:pre;height:21px}.c{display:inline-block;width:1ch;text-align:center;overflow:visible}.c.w{width:2ch}
.label{font:700 13px/22px Menlo,monospace;color:#a593bd;padding:10px 22px 2px;background:#231732}`;

/** One headless Chrome run per page; the mock keychain and basic password store keep it from asking the user for anything. */
function chromeShot(html, png, width, height, profile) {
  const page = `${profile}.html`;
  fs.writeFileSync(page, html);
  const result = spawnSync(chromePath(), [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--use-mock-keychain", "--password-store=basic", "--no-first-run", "--no-default-browser-check",
    `--user-data-dir=${profile}`, `--screenshot=${png}`, `--window-size=${width},${height}`, "--force-device-scale-factor=2", pathToFileURL(page).href
  ], { encoding: "utf8", timeout: 60_000 });
  return result.status === 0 && fs.existsSync(png) ? undefined : (result.error?.code === "ENOENT" ? "Chrome not found (set SHOT_CHROME)" : `Chrome exited ${result.status}`);
}

// ---------- the run ----------

/** Draws every capture, saves .ansi/.txt/.png, builds sheet.png and captures.json, prints one VERDICT line per capture. */
export async function runHud(run, opts, hostKeys) {
  fs.mkdirSync(opts.out, { recursive: true });
  const distDir = path.join(here, "..", "dist");
  const entries = [];
  let captures;
  try {
    captures = await renderCaptures(distDir, hostKeys);
  } catch (error) {
    for (const surface of HUD_SURFACES.filter((candidate) => hostKeys.includes(candidate.host))) {
      for (const mode of HUD_MODES) entries.push({ surface: surface.id, mode, verdict: "BLOCKED", reason: `the compiled renderers are not usable (${error.code ?? error.message}); run npm run build`, png: null });
    }
    return finish(opts, entries);
  }
  const hasTmux = spawnSync("tmux", ["-V"], { encoding: "utf8" }).status === 0;
  const socket = `litopencode-hud-${run.pid}`;
  const work = path.join(run.workBase(), "hud");
  fs.mkdirSync(work, { recursive: true });
  run.sockets.add(socket);
  const wide = (await import(pathToFileURL(path.join(distDir, "tui", "mission-text.js")).href)).cellWidth;
  const sheet = [];
  for (const capture of captures) {
    const name = `${capture.surface}-${capture.mode}`;
    const entry = { surface: capture.surface, mode: capture.mode, png: null };
    if (!hasTmux) {
      entries.push({ ...entry, verdict: "BLOCKED", reason: "tmux is not installed" });
      continue;
    }
    const shown = await printInTmux(socket, work, name.replace(/[^\w-]/gu, "_"), capture.columns, capture.ansi);
    if (shown.error !== undefined) {
      entries.push({ ...entry, verdict: "BLOCKED", reason: shown.error });
      continue;
    }
    fs.writeFileSync(path.join(opts.out, `${name}.ansi`), shown.ansi);
    fs.writeFileSync(path.join(opts.out, `${name}.txt`), shown.text);
    const judged = judgeCapture({ mode: capture.mode, expect: capture.expect, ansi: shown.ansi, text: shown.text });
    const rows = shown.text.split("\n").length;
    const html = `<!doctype html><meta charset="utf-8"><style>${pageCss(fontFile)}</style><div class="win">${ansiToHtml(shown.ansi, wide)}</div>`;
    const png = `${name}.png`;
    const problem = chromeShot(html, path.join(opts.out, png), Math.ceil(capture.columns * 9.1 + 44), rows * 21 + 36, path.join(work, `chrome-${name}`));
    const verdict = rendererOnly(capture, judged);
    entries.push({ ...entry, ...verdict, rendererVerdict: judged.verdict, png: problem === undefined ? png : null, ...(problem === undefined ? {} : { reason: `${verdict.reason}; no PNG: ${problem}` }) });
    sheet.push({ name, columns: capture.columns, rows, html: ansiToHtml(shown.ansi, wide), verdict: verdict.verdict });
  }
  run.sockets.delete(socket);
  tmux(socket, "kill-server");
  if (sheet.length > 0) {
    const body = sheet.map((item) => `<div class="label">${escapeHtml(`${item.name}  (${item.columns} columns)  ${item.verdict}`)}</div><div class="win">${item.html}</div>`).join("");
    const width = Math.ceil(Math.max(...sheet.map((item) => item.columns)) * 9.1 + 44);
    const height = sheet.reduce((sum, item) => sum + item.rows * 21 + 36 + 34, 0);
    const problem = chromeShot(`<!doctype html><meta charset="utf-8"><style>${pageCss(fontFile)}</style>${body}`, path.join(opts.out, "sheet.png"), width, height, path.join(work, "chrome-sheet"));
    if (problem !== undefined) process.stdout.write(`NOTE sheet.png not written: ${problem}\n`);
  }
  return finish(opts, entries);
}

function finish(opts, entries) {
  for (const entry of entries) process.stdout.write(`VERDICT ${entry.surface}/${entry.mode} ${entry.verdict} ${entry.reason}\n`);
  fs.writeFileSync(path.join(opts.out, "captures.json"), `${JSON.stringify(entries, null, 2)}\n`);
  return entries;
}
