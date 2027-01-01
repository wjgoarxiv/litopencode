// The band: a status card in OpenCode's full-width app_bottom slot that stays on screen for the
// whole session, plus an opt-in detail card. Its border carries the LIT mark, the discipline and the
// phase; row one is the phase track, row two the skill chips, and the bottom border the live figures.
// It reuses the chip's pills, the panel's bar and the shared motion frame, so the chip, the panel and
// the band always move together.
import { ease, mixHex, motionTiming, seg, type MotionFrame } from "./mission-motion.ts";
import { blockedNote, contextWarnPercent, currentStepIndex, missionStatus, stepName, type MissionView } from "./mission-model.ts";
import { clipPrompt, contextLevel, formatWindowLabel } from "./screen-status.ts";
import { laneColor, reviewLanes, reviewMark, turnColor, turnMark, type LaneReports } from "./mission-looks.ts";
import { isRainbowSkill, rainbowColor, rainbowPill, rainbowText, rewindMark, type Rainbow } from "./mission-rainbow.ts";
import type { ChipShimmer, SkillChip } from "./mission-skills.ts";
import { neonAt, neonRow, paintSky, sceneBreath, stageFrom, type Scene } from "./mission-sunset.ts";
import { threadLines, type ThreadRow } from "./mission-threads.ts";
import {
  cellWidth,
  chipSparkCells,
  chipSparkWidth,
  crumb,
  depthLine,
  fade,
  gaugeTrack,
  lineWidth,
  linkColor,
  liveSegments,
  missionPanel,
  pillWords,
  progressBar,
  rateRing,
  roundPills,
  saysAll,
  shimmerAt,
  shine,
  stageFlash,
  statusSegments,
  synthwavePill,
  truncateCells,
  type LastMission,
  type Line,
  type MissionPalette,
  type PanelRest,
  type Segment
} from "./mission-text.ts";

export type BandOptions = { readonly enabled: boolean; readonly card: boolean };

/**
 * Reads the band switches from the plugin's tui.json options: `band: false` turns the band off,
 * `band: { card: true }` adds the detail card under the status card. Anything else keeps the defaults.
 */
export function readBandOptions(options: unknown): BandOptions {
  const band = typeof options === "object" && options !== null ? (options as Record<string, unknown>).band : undefined;
  if (band === false) return { enabled: false, card: false };
  const card = typeof band === "object" && band !== null && (band as Record<string, unknown>).card === true;
  return { enabled: true, card };
}

export type NotifyOptions = { readonly enabled: boolean; readonly desktop: boolean; readonly sound: boolean };

/**
 * Reads the finish alert switch from the plugin's tui.json options. It is off unless `notify` is true
 * (desktop notification and the host's `done` sound) or an object that turns either part off with
 * `desktop: false` or `sound: false`.
 */
export function readNotifyOptions(options: unknown): NotifyOptions {
  const notify = typeof options === "object" && options !== null ? (options as Record<string, unknown>).notify : undefined;
  if (notify === true) return { enabled: true, desktop: true, sound: true };
  if (typeof notify !== "object" || notify === null) return { enabled: false, desktop: false, sound: false };
  const record = notify as Record<string, unknown>;
  const desktop = record.desktop !== false;
  const sound = record.sound !== false;
  return { enabled: desktop || sound, desktop, sound };
}

const minimumText = 12;
export const idleHint = "lit now to see where you left off";

export function elapsedText(minutes: number | undefined): string {
  const total = Math.max(0, minutes ?? 0);
  return total < 60 ? `${total}m` : `${Math.floor(total / 60)}h${String(total % 60).padStart(2, "0")}`;
}

/**
 * The text after the bar: a warning (⚑ and words) replaces the live step and the next task; a finished
 * mission shows COMPLETE. Otherwise the live step, then the next task when it still has room.
 */
export function trailing(view: MissionView, frame: MotionFrame, palette: MissionPalette, room: number): Segment[] {
  if (view.complete) {
    // Before COMPLETE pops in, the slot stays empty rather than flashing the header's "● active".
    if (frame.celebrate !== undefined && frame.celebrate < motionTiming.popAt) return [];
    const status = statusSegments(view, frame, palette);
    const lead = Math.max(1, 2 + status.offset);
    return [{ text: " ".repeat(lead), fg: palette.muted }, ...status.segments];
  }
  const warning = view.warnings[0];
  if (warning !== undefined) {
    const color = warning.kind === "retry" ? mixHex(palette.warning, palette.error, 0.5) : palette.warning;
    return [{ text: "  ⚑ ", fg: color, bold: true }, { text: truncateCells(warning.text, room - 4), fg: color }];
  }
  const live = liveSegments(view, frame, palette, Math.min(28, room - 2));
  const lead: Segment[] = live.length === 0 ? [] : [{ text: "  ", fg: palette.muted }, ...live];
  const left = room - lineWidth(lead);
  if (view.next === undefined || left < minimumText) return lead;
  return [...lead, { text: "  ▸ ", fg: palette.muted }, { text: truncateCells(view.next, left - 4), fg: palette.text }];
}

/** Cuts or pads a line to exactly `width` cells, keeping wide glyphs whole. */
export function fitLine(line: Line, width: number, palette: MissionPalette): Segment[] {
  const out: Segment[] = [];
  let used = 0;
  for (const segment of line) {
    const room = width - used;
    if (room <= 0) break;
    if (cellWidth(segment.text) <= room) {
      out.push(segment);
      used += cellWidth(segment.text);
      continue;
    }
    let text = "";
    let taken = 0;
    for (const char of segment.text) {
      const w = cellWidth(char);
      if (taken + w > room) break;
      text += char;
      taken += w;
    }
    if (text !== "") out.push({ ...segment, text });
    used += taken;
    break;
  }
  if (used < width) out.push({ text: " ".repeat(width - used), fg: palette.muted });
  return out;
}

/** A border row: corner, optional left label, rule, optional right label, corner; undefined when it does not fit. */
export function ruled(lead: string, left: Line, right: Line, tail: string, width: number, border: string): Segment[] | undefined {
  const space: Segment = { text: " ", fg: border };
  const l = left.length > 0 ? [space, ...left, space] : [];
  const r = right.length > 0 ? [space, ...right, space] : [];
  const fill = width - cellWidth(lead) - lineWidth(l) - lineWidth(r) - cellWidth(tail);
  if (fill < 1) return undefined;
  return [{ text: lead, fg: border }, ...l, { text: "─".repeat(fill), fg: border }, ...r, { text: tail, fg: border }];
}

/**
 * A lit session whose turn has ended rests: nothing is running, so the card stops showing a lit step.
 * A finished goal and an open warning still show, since they are news after the turn.
 */
export function resting(view: MissionView, busy: boolean | undefined): boolean {
  return view.active && busy === false && !view.complete && view.warnings.length === 0;
}

/** What the sidebar panel says of a lit session at rest, as the card does; undefined while the panel's own state stands. */
export function panelRest(view: MissionView, busy: boolean, waiting: boolean): PanelRest | undefined {
  if (!resting(view, busy)) return undefined;
  return waiting ? "YOUR TURN" : "IDLE";
}

export function borderColor(view: MissionView, frame: MotionFrame, palette: MissionPalette, rest: boolean): string {
  if (!view.active || rest) return palette.borderActive;
  const enter = frame.chipEnter ? ease.outCubic(seg(frame.t, 0, motionTiming.entry)) : 1;
  const done = view.complete ? (frame.celebrate === undefined ? 1 : ease.inOutCubic(seg(frame.celebrate, 0, motionTiming.crossfade))) : 0;
  return mixHex(palette.borderActive, mixHex(mixHex(palette.accent, palette.warning, frame.warn), palette.success, done), enter);
}

/** The phase on the right of the title: always a glyph plus words. */
function phaseLabel(view: MissionView, frame: MotionFrame, palette: MissionPalette, rest: boolean): Segment {
  if (!view.active || rest) return { text: "○ IDLE", fg: palette.muted };
  const status = missionStatus(view);
  if (status.tone === "success") return { text: "✓ COMPLETE", fg: palette.success, bold: true };
  if (status.tone === "warning") return { text: `⚑ ${status.text}`, fg: mixHex(palette.info, palette.warning, Math.max(frame.warn, 0.5)), bold: true };
  return { text: `● ${stepName(view.phase, view).toUpperCase()}`, fg: palette.info, bold: true };
}

function topLine(view: MissionView, frame: MotionFrame, palette: MissionPalette, width: number, border: string, rest: boolean, mark?: Line, pill?: Line, versionPill?: Line): Line {
  const brand: Segment[] = pill !== undefined ? [...pill] : [{ text: "🔥 ", fg: palette.text }, { text: "LIT", fg: shine(palette.secondary, palette, 0.5, shimmerAt(frame), 0.6), bold: true }];
  const name = view.active ? view.discipline : "ready";
  const right: Line = mark ?? [phaseLabel(view, frame, palette, rest)];
  const withName = (room: number): Segment[] => [...brand, { text: " · ", fg: palette.muted }, { text: truncateCells(name, room), fg: view.active ? palette.text : palette.muted }];
  const nameRoom = width - cellWidth("╭─") - lineWidth(withName(0)) - 2 - (lineWidth(right) + 2) - cellWidth("─╮") - 1;
  const attempts: [Line, Line][] = [];
  if (versionPill !== undefined && nameRoom - lineWidth(versionPill) + lineWidth(brand) >= cellWidth(name)) attempts.push([[...versionPill, ...withName(nameRoom).slice(brand.length)], right]);
  if (nameRoom >= Math.min(4, cellWidth(name))) attempts.push([withName(nameRoom), right]);
  attempts.push([brand, right], [brand, []]);
  for (const [left, label] of attempts) {
    const line = ruled("╭─", left, label, "─╮", width, border);
    if (line !== undefined) return line;
  }
  return fitLine([{ text: "╭" + "─".repeat(Math.max(0, width)), fg: border }], width, palette);
}

export const limitWarnPercent = 90;

/** The figures in the bottom border, most important first; the last ones go first when room runs out. */
function figureParts(view: MissionView, figures: CardFigures, palette: MissionPalette): Segment[] {
  const parts: Segment[] = [];
  if (figures.restartTo !== undefined) parts.push({ text: `restart to ${truncateCells(figures.restartTo, 16)}`, fg: palette.warning });
  if (figures.model !== undefined && figures.model !== "") parts.push({ text: figures.effort ? `${clipPrompt(figures.model)} [${clipPrompt(figures.effort)}]` : clipPrompt(figures.model), fg: palette.muted });
  if (figures.contextPercent !== null) {
    const percent = Math.round(figures.contextPercent);
    const window = figures.windowTokens === undefined ? "" : ` ${formatWindowLabel(figures.windowTokens)}`;
    const level = contextLevel(percent, figures.handoff, contextWarnPercent);
    parts.push({ text: `ctx ${percent}%${window}`, fg: level === "calm" ? palette.muted : palette[level] });
  }
  for (const limit of figures.limits ?? []) {
    const out = limit.runOut === undefined || limit.runOut === "" ? "" : ` out ${limit.runOut}`;
    parts.push({ text: `${rateRing(limit.percent)} ${clipPrompt(limit.label)} ${limit.percent}%${limit.limited ? " limited" : ""}${out}`, fg: limit.limited || limit.percent >= limitWarnPercent ? palette.warning : palette.muted });
  }
  if (view.active) parts.push({ text: `⟳ ${elapsedText(view.elapsedMinutes)}${figures.inLane ? " · in lane" : ""}`, fg: palette.muted });
  if (figures.branch !== undefined) parts.push({ text: `⎇ ${truncateCells(clipPrompt(figures.branch), 24)}`, fg: palette.muted });
  if (figures.turn !== undefined && figures.turn !== "") parts.push({ text: figures.turn, fg: palette.muted });
  if (figures.handoff !== undefined && figures.handoff !== "") parts.push({ text: figures.handoff, fg: palette.muted });
  return parts;
}

function bottomLine(view: MissionView, figures: CardFigures, palette: MissionPalette, width: number, border: string): Line {
  const parts = figureParts(view, figures, palette);
  for (let count = parts.length; count >= 0; count -= 1) {
    const right: Segment[] = [];
    parts.slice(0, count).forEach((part, index) => right.push(...(index === 0 ? [] : [{ text: " · ", fg: palette.muted }]), part));
    const line = ruled("╰", [], right, "─╯", width, border);
    if (line !== undefined) return line;
  }
  return fitLine([{ text: "╰" + "─".repeat(Math.max(0, width)), fg: border }], width, palette);
}

/** The whole stage map as a breadcrumb, `plan ✓ ━ WORK 1/3 ─ review ─ done`, or only the running stage when tight. */
export function trackPills(view: MissionView, frame: MotionFrame, palette: MissionPalette, tight: boolean, note = ""): Segment[] {
  const alpha = (index: number): number => (frame.chipEnter ? ease.outCubic(seg(frame.t, index * motionTiming.stagger, motionTiming.entry)) : 1);
  const reached = currentStepIndex(view);
  const current = Math.min(view.steps.length - 1, Math.max(0, reached));
  const flash = stageFlash(frame);
  // The blocked rows stand where the work stage shows its count.
  const blocked = (index: number): Segment[] => {
    const step = view.steps[index];
    return note === "" || step.id !== "work" || step.state === "todo" || step.state === "skip" ? [] : [{ text: note, fg: palette.text }];
  };
  if (tight) return [...crumb(view, current, frame, palette, 0, flash), ...blocked(current)].map((segment) => fade(segment, alpha(0), palette));
  const out: Segment[] = [];
  view.steps.forEach((_step, index) => {
    if (index > 0) {
      const color = linkColor(view, index, frame, palette, palette.borderSubtle);
      out.push(fade({ text: color === palette.borderSubtle ? " ─ " : " ━ ", fg: color }, alpha(index), palette));
    }
    for (const segment of [...crumb(view, index, frame, palette, 0, index === current && reached >= 0 ? flash : -1), ...blocked(index)]) out.push(fade(segment, alpha(index), palette));
  });
  return out;
}

/** The text after the track in an idle session: the project's last goal, or how to start. */
export function idleText(last: LastMission | undefined, palette: MissionPalette, room: number, earlier: boolean): Segment[] {
  if (last === undefined || last.title === "") {
    return [{ text: "  ", fg: palette.muted }, { text: truncateCells(earlier ? idleHint : "add lit to a prompt to start", room - 2), fg: earlier ? palette.accent : palette.muted }];
  }
  const mark: Segment = last.complete ? { text: ` ✓ ${last.passed}/${last.total}`, fg: palette.success } : { text: ` ● ${last.passed}/${last.total}`, fg: palette.info };
  const head: Segment = { text: "  last: ", fg: palette.muted };
  const hint: Segment[] = earlier ? [{ text: `  ${idleHint}`, fg: palette.accent }] : [];
  const fixed = cellWidth(head.text) + cellWidth(mark.text);
  const withHint = hint.length > 0 && room - fixed - lineWidth(hint) >= 12 ? hint : [];
  return [head, { text: truncateCells(last.title, room - fixed - lineWidth(withHint)), fg: palette.text }, mark, ...withHint];
}

type TrackPlan = { readonly tight: boolean; readonly bar: number; readonly criteria: boolean; readonly text: boolean };

// Shedding order as the row narrows: the next-task text, bar width, the bar, the criteria count and
// then the step labels. Each plan is tried in turn and the first that fits wins.
const trackPlans: readonly TrackPlan[] = [
  { tight: false, bar: 16, criteria: true, text: true },
  { tight: false, bar: 16, criteria: true, text: false },
  { tight: false, bar: 8, criteria: true, text: false },
  { tight: false, bar: 0, criteria: true, text: false },
  { tight: false, bar: 0, criteria: false, text: false },
  { tight: true, bar: 0, criteria: false, text: false }
];

function trackRow(view: MissionView, frame: MotionFrame, palette: MissionPalette, width: number, last: LastMission | undefined, earlier: boolean): Line {
  const sweep = shimmerAt(frame);
  const gap: Segment = { text: "  ", fg: palette.muted };
  const lineOf = (plan: TrackPlan, note: string): Segment[] | undefined => {
    const pills = trackPills(view, frame, palette, plan.tight, note);
    const bar = plan.bar > 0 && view.progress !== undefined ? [gap, ...progressBar(frame.barRatio, plan.bar, palette, sweep)] : [];
    // In the criterion loop the stage itself counts criteria, so the count is not repeated.
    const goal = view.family === "loop" ? undefined : view.goal;
    const criteria: Segment[] = plan.criteria && goal !== undefined ? [gap, { text: `${goal.passed}/${goal.total} criteria`, fg: goal.total > 0 && goal.passed === goal.total ? palette.success : palette.muted }] : [];
    const fixed = lineWidth(pills) + lineWidth(bar) + lineWidth(criteria);
    if (fixed > width) return undefined;
    const room = width - fixed;
    const after = plan.text ? (view.active ? trailing(view, frame, palette, room) : idleText(last, palette, room, earlier)) : [];
    const keepText = plan.text && after.length > 0 && (view.complete ? lineWidth(after) <= room : room >= minimumText);
    if (plan.text && after.length > 0 && !keepText) return undefined;
    return [...pills, ...bar, ...criteria, ...(keepText ? after : [])];
  };
  const note = blockedNote(view.progress);
  for (const plan of trackPlans) {
    const bare = lineOf(plan, "");
    if (bare === undefined) continue;
    const told = note === "" ? undefined : lineOf(plan, note);
    const body = told !== undefined && saysAll(bare, told, note) ? told : bare;
    // Sparks sit after the text, in the free space, so the pills never shift while they play.
    const sparks = frame.celebrate !== undefined && lineWidth(body) + chipSparkWidth <= width ? chipSparkCells(frame.celebrate, palette) ?? [] : [];
    return fitLine([...body, ...sparks], width, palette);
  }
  return fitLine(trackPills(view, frame, palette, true), width, palette);
}

export function chipSegments(chip: SkillChip, shimmer: ChipShimmer | undefined, palette: MissionPalette, rainbow?: Rainbow): Segment[] {
  const text = ` ${chip.name} `;
  if (rainbow !== undefined && chip.current && isRainbowSkill(chip.name)) return rainbowPill(text, rainbow, 180);
  const quiet = palette.fillFrom === undefined ? palette.element : gaugeTrack;
  if (!chip.current) return [{ text, fg: palette.muted, ...(quiet === undefined ? {} : { bg: quiet }) }];
  const sweep = shimmer?.names.includes(chip.name) === true ? shimmer.sweep : -1;
  const from = palette.fillFrom ?? palette.fill;
  if (sweep < 0 && from === palette.fill) return [{ text, fg: palette.onFill, bg: palette.fill, bold: true }];
  const chars = [...text];
  return chars.map((char, index) => ({ text: char, fg: palette.onFill, bg: shine(mixHex(from, palette.fill, index / (chars.length - 1)), palette, index / (chars.length - 1), sweep, 0.3), bold: true }));
}

/**
 * The skill chips row, exactly `width` cells: bright LIT accent pills for the current request first, then
 * dim recent names, and `+N` for the ones that do not fit. The label goes before any chip does.
 */
export function skillRow(chips: readonly SkillChip[], shimmer: ChipShimmer | undefined, palette: MissionPalette, width: number, rainbow?: Rainbow): Line {
  const label: Segment = { text: "skills ", fg: palette.muted };
  if (chips.length === 0) return fitLine([label, { text: " none yet", fg: palette.muted }], width, palette);
  const pills = chips.map((chip) => chipSegments(chip, shimmer, palette, rainbow));
  const space: Segment = { text: " ", fg: palette.muted };
  for (const lead of [[label], []] as const) {
    const all = lineWidth(lead) + pills.reduce((total, pill, index) => total + lineWidth(pill) + (index === 0 ? 0 : 1), 0);
    let shown = pills.length;
    if (all > width) {
      let used = lineWidth(lead);
      shown = 0;
      for (const pill of pills) {
        const next = used + (shown === 0 ? 0 : 1) + lineWidth(pill);
        if (next + cellWidth(` +${pills.length - shown - 1}`) > width) break;
        used = next;
        shown += 1;
      }
    }
    if (shown === 0 && lead.length > 0) continue;
    const out: Segment[] = [...lead];
    pills.slice(0, shown).forEach((pill, index) => out.push(...(index === 0 ? [] : [space]), ...pill));
    if (shown < pills.length) out.push({ text: `${shown === 0 ? "" : " "}+${pills.length - shown}`, fg: palette.muted });
    return fitLine(out, width, palette);
  }
  return fitLine([{ text: `+${pills.length}`, fg: palette.muted }], width, palette);
}

/** `restartTo`: an installed LitOpenCode version newer than the code this OpenCode start loaded. */
export type CardFigures = {
  readonly contextPercent: number | null;
  readonly branch?: string;
  readonly inLane: boolean;
  readonly restartTo?: string;
  /** The version this start loaded, inside the LIT badge while the whole discipline still fits beside it. */
  readonly version?: string;
  readonly limits?: readonly CardLimit[];
  readonly model?: string;
  readonly effort?: string;
  readonly windowTokens?: number;
  readonly turn?: string;
  readonly handoff?: string;
};

/** A plan window the host reports (`5h 42%`), shown after the context figure; absent when the host reports none. */
export type CardLimit = { readonly label: string; readonly percent: number; readonly limited: boolean; readonly runOut?: string };

export type CardInputs = {
  readonly view: MissionView;
  readonly frame: MotionFrame;
  readonly chips: readonly SkillChip[];
  /** Whether the session's turn is running; false lets a lit card rest at idle. Unknown keeps it working. */
  readonly busy?: boolean;
  readonly shimmer?: ChipShimmer;
  readonly figures: CardFigures;
  /** The project's last goal, shown on the track while the session has no lit mission. */
  readonly last?: LastMission;
  /** Other lanes of work beside the session's own; two or more draw the thread rows. */
  readonly threads?: readonly ThreadRow[];
  /** Rows to keep under the skill row while lanes are live, so the card never shrinks between repaints. */
  readonly reserve?: number;
  /** Rows of the whole window; the card gives up a blank row in a short one. */
  readonly rows?: number;
  /** False under reduced motion: pulses hold one steady frame. */
  readonly motion?: boolean;
  /** Present while lit-adhd or lit-rewind runs: the colour cycle for the border, the LIT word and the gauges. */
  readonly rainbow?: Rainbow;
  /** Earlier work exists in this workspace, so an idle card names the way back in. */
  readonly earlier?: boolean;
  /** Present while the session waits on the user: the amber look, `glow` easing it 0 to 1 (0 at rest). */
  readonly turn?: { readonly glow: number };
  /** Present while review-work runs: the lanes reported so far, each a stretch of the top border. */
  readonly lanes?: LaneReports;
  /** Present on a dark truecolor terminal: the sunset behind the words, moving while it carries a clock. */
  readonly scene?: Scene;
};

/** The longest run of rule in the top border, split into the five review lanes, each in its lane's colour. */
export function laneRule(top: Line, reports: LaneReports, palette: MissionPalette): Line {
  let at = -1;
  top.forEach((segment, index) => {
    if (/^─+$/u.test(segment.text) && (at < 0 || segment.text.length > (top[at]?.text.length ?? 0))) at = index;
  });
  const rule = top[at];
  if (rule === undefined || rule.text.length < reviewLanes.length) return top;
  const size = rule.text.length;
  const parts: Segment[] = reviewLanes.map((lane, index) => {
    const from = Math.floor((index * size) / reviewLanes.length);
    const to = Math.floor(((index + 1) * size) / reviewLanes.length);
    return { text: "─".repeat(to - from), fg: laneColor(lane, reports, palette), ...(reports[lane] === undefined ? {} : { bold: true }) };
  });
  return [...top.slice(0, at), ...parts, ...top.slice(at + 1)];
}

/**
 * The status card: four rows of exactly `width` cells whether the session is idle or working, so
 * the prompt never moves. Each row sheds its own low-priority parts as the terminal narrows.
 */
export function statusCard(input: CardInputs, palette: MissionPalette, width: number): Line[] {
  const { frame } = input;
  const rest = resting(input.view, input.busy);
  // At rest the track keeps what is done and unlights the step that was running.
  const view: MissionView = rest ? { ...input.view, steps: input.view.steps.map((step) => (step.state === "now" ? { ...step, state: "todo" } : step)) } : input.view;
  // One look at a time: waiting on the user first, then the rewind look, then the review lanes.
  const turn = input.turn;
  const rainbow = turn === undefined ? input.rainbow : undefined;
  const lanes = turn === undefined && rainbow === undefined ? input.lanes : undefined;
  const border = turn !== undefined ? turnColor(palette, turn.glow) : rainbow === undefined ? borderColor(view, frame, palette, rest) : rainbowColor(rainbow.hue);
  // The scene gives way to the completion moment; a warning, a finished goal and the looks keep their own border.
  const scene = frame.celebrate === undefined ? input.scene : undefined;
  const plain = turn === undefined && rainbow === undefined && lanes === undefined;
  const neon = scene !== undefined && plain && !view.complete && view.warnings.length === 0 && frame.warn === 0;
  const dim = plain && input.busy !== true;
  const trackPalette: MissionPalette = {
    ...palette,
    ...(rainbow === undefined ? {} : { primary: rainbowColor(rainbow.hue + 40), accent: rainbowColor(rainbow.hue + 160) }),
    ...(scene !== undefined && plain ? { fillFrom: mixHex(palette.fill, stageFrom, 0.75) } : {})
  };
  const inner = Math.max(0, width - 4);
  const mark = turn !== undefined ? turnMark(palette, turn.glow) : rainbow !== undefined ? rewindMark(rainbow) : lanes !== undefined ? reviewMark(lanes, palette) : undefined;
  const badge = palette.synthwave === true;
  const { version } = input.figures;
  const pillOf = (named?: string): Line => rainbow !== undefined ? rainbowPill(pillWords(named), rainbow, 90) : synthwavePill(undefined, scene === undefined ? 0 : 0.22 * sceneBreath(scene.t), named);
  const pill = badge ? pillOf() : undefined;
  const versionPill: Line | undefined = version === undefined || version === "" ? undefined : badge ? pillOf(version)
    : [{ text: "🔥 ", fg: palette.text }, { text: "LIT", fg: shine(palette.secondary, palette, 0.5, shimmerAt(frame), 0.6), bold: true }, { text: ` v${version}`, fg: palette.secondary, bold: true }];
  const ruledTop = topLine(view, frame, palette, width, border, rest, mark, pill, versionPill);
  const top = lanes === undefined ? ruledTop : laneRule(ruledTop, lanes, palette);
  const threadRows = input.threads === undefined ? [] : threadLines(input.threads, trackPalette, inner, {
    now: frame.now ?? 0,
    motion: input.motion ?? true,
    ...(rainbow === undefined ? {} : { gaugeColor: (index: number) => rainbowColor(rainbow.hue + 60 + index * 50) })
  });
  while (threadRows.length < (input.reserve ?? 0)) threadRows.push([]);
  const track = trackRow(view, frame, trackPalette, inner, input.last, input.earlier === true);
  const bottom = bottomLine(view, input.figures, palette, width, border);
  // The rewind look reaches every pill cell by cell: LIT, the running phase, the lit-adhd chip; the phase
  // labels and the context figure turn on the card's own ground.
  const names = view.steps.map((step) => stepName(step.id, view).toLowerCase());
  const label = (text: string): number => names.findIndex((name) => text.trim().toLowerCase().startsWith(name));
  const turned: Line = rainbow === undefined ? track : track.flatMap((segment) => {
    if (segment.bg !== undefined && segment.bold === true && /\S/u.test(segment.text)) return rainbowPill(segment.text, rainbow, 160);
    const at = segment.bg === undefined ? label(segment.text) : -1;
    return at >= 0 ? [{ ...segment, fg: rainbowColor(rainbow.hue + 200 + at * 50), bold: true }] : [segment];
  });
  const body = [turned, skillRow(input.chips, input.shimmer, palette, inner, rainbow), ...threadRows].map((line) => fitLine(line, inner, palette));
  const sky = scene === undefined ? undefined : paintSky(body.slice(-3), inner, {
    dim,
    ...(scene.t === undefined ? {} : { t: scene.t }),
    ...(turn === undefined ? {} : { turn: true }),
    ...(rainbow === undefined ? {} : { rainbow: (position: number) => rainbowColor(rainbow.hue + position * 360) })
  });
  const rows: readonly Line[] = sky === undefined ? body : [...body.slice(0, -3), ...sky.rows];
  const light = { width, accent: palette.accent, dim, sun: sky?.sun ?? 0, ...(scene?.t === undefined ? {} : { t: scene.t }) };
  const edge = (line: Line, water: boolean): Line => (neon ? neonRow(line, border, water, light) : line);
  const [left, right] = neon ? [neonAt(0, false, light), neonAt(width - 1, false, light)] : [border, border];
  const row = (content: Line): Line => (width < 4 ? fitLine([], width, palette) : [{ text: "│ ", fg: left }, ...content, { text: " │", fg: right }]);
  const card = [
    edge(rainbow === undefined ? top : top.flatMap((segment) => (segment.text === "LIT" ? rainbowPill("LIT", rainbow, 90) : [segment])), false),
    ...rows.map(row),
    edge(rainbow === undefined ? bottom : bottom.flatMap((segment) => (segment.text.startsWith("ctx ") ? rainbowText(segment.text, rainbow, 120) : [segment])), true)
  ];
  return card.map((line) => depthLine([...roundPills(line, palette)], palette));
}

export type BandCard = { readonly title: string; readonly border: string; readonly rows: readonly Line[] };

const cardRows = 4;

/**
 * The opt-in detail card under the status card. It keeps a fixed four rows whenever a goal exists, warnings
 * first, so turning a warning on or off never moves the prompt.
 */
export function bandCard(view: MissionView, frame: MotionFrame, palette: MissionPalette, width: number, rest?: PanelRest): BandCard | undefined {
  if (!view.active || (view.goal === undefined && view.warnings.length === 0)) return undefined;
  const panel = missionPanel(view, frame, palette, rest);
  if (panel === undefined) return undefined;
  const inner = Math.max(8, width - 4);
  const rows: Line[] = [];
  for (const warning of view.warnings.slice(0, 2)) {
    rows.push([{ text: "⚑ ", fg: palette.warning, bold: true }, { text: truncateCells(warning.text, inner - 2), fg: palette.warning }]);
  }
  if (view.next !== undefined && !view.complete) rows.push([{ text: "next  ", fg: palette.muted }, { text: truncateCells(`▸ ${view.next}`, inner - 6), fg: palette.text }]);
  if (view.goal !== undefined) {
    const loop = view.goal.autoloop === undefined ? "" : ` ↻${view.goal.autoloop.n}/${view.goal.autoloop.max} ${Math.ceil(view.goal.autoloop.leftMs / 60_000)}m`;
    const criteria = view.goal.criteria.map((criterion) => `${criterion.status === "pass" ? "✓" : criterion.status === "fail" ? "✗" : "○"}${criterion.id}`).join(" ") + loop;
    const title = truncateCells(view.goal.title, Math.max(4, inner - 8 - cellWidth(criteria)));
    rows.push([
      { text: "goal  ", fg: palette.muted },
      { text: title, fg: palette.text, bold: true },
      { text: "  ", fg: palette.muted },
      { text: truncateCells(criteria, Math.max(0, inner - 8 - cellWidth(title))), fg: palette.muted }
    ]);
  }
  while (rows.length < cardRows) rows.push([]);
  return { title: panel.title, border: panel.border, rows: rows.slice(0, cardRows).map((row) => depthLine(row, palette)) };
}
