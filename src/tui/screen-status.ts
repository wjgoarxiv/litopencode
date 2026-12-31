// Screen figures for the status card: the status line, this turn's weight, colour depth, notices,
// the waiting stage, evidence text and the handoff mark. Each figure is omitted when the host did not
// report it. Nothing here writes a file except the caller that already owns the setting.
import fs from "node:fs";
import { defaultAutoHandoff, isValidAutoHandoffPercent, resolveAutoHandoff, type AutoHandoffResolution } from "../auto-handoff.ts";
import type { AutoHandoffConfig } from "../config.ts";
import { litOpenCodeConfigFileForOpenCodeRoot } from "../state.ts";

const hourMs = 3_600_000;

export type StatusLimit = {
  readonly label: string;
  readonly percent: number;
  readonly elapsedMs?: number;
  readonly windowMs?: number;
};

export type StatusPayload = {
  readonly model?: string;
  readonly effort?: string;
  readonly contextPercent?: number;
  readonly windowTokens?: number;
  readonly limits?: readonly StatusLimit[];
  readonly branch?: string;
  readonly prompt?: string;
  readonly handoff?: string;
  readonly turn?: string;
};

export function formatWindowLabel(tokens: number): string {
  if (tokens >= 1_000_000 && tokens % 100_000 === 0) return `${tokens / 1_000_000}m`;
  return `${Math.max(1, Math.round(tokens / 1000))}k`;
}

/** Milliseconds until a window runs out at the pace so far; null when it still lasts to its reset. */
export function runsOutMs(input: { readonly percent: number; readonly elapsedMs: number; readonly windowMs: number }): number | null {
  const left = input.windowMs - input.elapsedMs;
  if (!(left > 0) || input.elapsedMs < input.windowMs * 0.1 || input.percent <= 0 || input.percent >= 100) return null;
  const out = ((100 - input.percent) / input.percent) * input.elapsedMs;
  return out < left ? out : null;
}

/** A rough pace, in whole days, hours or five-minute steps. Not a ticking clock. */
export function formatRunsOut(ms: number): string {
  if (ms >= 48 * hourMs) return `~${Math.round(ms / (24 * hourMs))}d`;
  if (ms >= hourMs) return `~${Math.round(ms / hourMs)}h`;
  return `~${Math.max(5, Math.round(ms / 300_000) * 5)}m`;
}

export function clipPrompt(text: string): string {
  const blanked = text.replace(/[\u0000-\u001F\u007F]/gu, " ").replace(/\s+/gu, " ").trim();
  return blanked.length > 120 ? `${blanked.slice(0, 117)}...` : blanked;
}

function shown(value: string | undefined): string | undefined {
  if (value === undefined || value === "") return undefined;
  const clipped = clipPrompt(value);
  return clipped === "" ? undefined : clipped;
}

/** One status line. Limit, model and prompt segments appear only when the payload carries them. Labels are clipped. */
export function formatStatusLine(payload: StatusPayload): string {
  const parts: string[] = [];
  const model = shown(payload.model);
  if (model !== undefined) {
    const effort = shown(payload.effort);
    parts.push(effort === undefined ? model : `${model} [${effort}]`);
  }
  if (typeof payload.contextPercent === "number" && Number.isFinite(payload.contextPercent)) {
    const window = typeof payload.windowTokens === "number" ? ` ${formatWindowLabel(payload.windowTokens)}` : "";
    parts.push(`ctx ${Math.round(payload.contextPercent)}%${window}`);
  }
  const handoff = shown(payload.handoff);
  if (handoff !== undefined) parts.push(handoff);
  for (const limit of payload.limits ?? []) {
    const label = shown(limit.label) ?? "limit";
    let text = `${label} ${Math.round(limit.percent)}%`;
    if (limit.elapsedMs !== undefined && limit.windowMs !== undefined) {
      const out = runsOutMs({ percent: limit.percent, elapsedMs: limit.elapsedMs, windowMs: limit.windowMs });
      if (out !== null) text += ` out ${formatRunsOut(out)}`;
    }
    parts.push(text);
  }
  const turn = shown(payload.turn);
  if (turn !== undefined) parts.push(turn);
  const branch = shown(payload.branch);
  if (branch !== undefined) parts.push(branch);
  const line = parts.join(" · ");
  if (payload.prompt === undefined) return line;
  const clipped = clipPrompt(payload.prompt);
  return clipped === "" ? line : `${line}${line === "" ? "" : " · "}${clipped}`;
}

export type TurnWeight = { readonly added: number; readonly read: number; readonly total: number; readonly cache: boolean };

export function emptyTurn(): TurnWeight {
  return { added: 0, read: 0, total: 0, cache: false };
}

function tokenCount(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

/** Adds one model request. A missing cache key is not a zero: the cache figure stays hidden. */
export function addTurnUsage(
  weight: TurnWeight | undefined,
  usage: { readonly input?: unknown; readonly created?: unknown; readonly read?: unknown } | undefined
): TurnWeight {
  const base = weight ?? emptyTurn();
  if (usage === undefined || typeof usage !== "object") return base;
  const hasCache = Object.hasOwn(usage, "read") || Object.hasOwn(usage, "created");
  const input = tokenCount(usage.input);
  const created = tokenCount(usage.created);
  const read = tokenCount(usage.read);
  return {
    added: base.added + input + created,
    read: base.read + read,
    total: base.total + input + created + read,
    cache: base.cache || hasCache
  };
}

export function compactTokens(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)}k`;
  return `${(n / 1_000_000).toFixed(1)}M`;
}

/** `turn +1.7k · cache 91%`, or undefined when this turn reported no tokens. */
export function formatTurnWeight(weight: TurnWeight | undefined): string | undefined {
  if (weight === undefined || weight.total <= 0) return undefined;
  const turn = `turn +${compactTokens(weight.added)}`;
  if (!weight.cache) return turn;
  return `${turn} · cache ${Math.round((100 * weight.read) / weight.total)}%`;
}

export type ColorDepth = "truecolor" | "256" | "16" | "plain";

/** Colour depth for this terminal. `NO_COLOR`, `TERM=dumb` and a non-UTF-8 locale stay plain. */
export function colorDepth(env: Readonly<Record<string, string | undefined>>): ColorDepth {
  if (env.NO_COLOR !== undefined) return "plain";
  if (/^dumb$/iu.test(env.TERM ?? "")) return "plain";
  const locale = env.LC_ALL ?? env.LC_CTYPE ?? env.LANG ?? "";
  if (locale !== "" && !/utf-?8/iu.test(locale)) return "plain";
  const forced = (env.LITOPENCODE_HUD_COLOR_DEPTH ?? "").toLowerCase();
  if (forced === "plain" || forced === "16" || forced === "256" || forced === "truecolor") return forced;
  if (/^(truecolor|24bit)$/iu.test(env.COLORTERM ?? "")) return "truecolor";
  if (/256/u.test(env.TERM ?? "")) return "256";
  if ((env.TERM ?? "") !== "") return "16";
  return "plain";
}

/** Wraps text for the depth. Plain depth returns the text with no escape bytes. */
export function paintStatus(text: string, depth: ColorDepth): string {
  if (depth === "plain") return text;
  if (depth === "truecolor") return `\u001b[38;2;95;215;255m${text}\u001b[0m`;
  if (depth === "256") return `\u001b[38;5;117m${text}\u001b[0m`;
  return `\u001b[36m${text}\u001b[0m`;
}

const accentTable = { flame: "#ff6337", lime: "#9ece6a", ivory: "#e0def4", cyan: "#5fd7ff" } as const;
export type AccentName = keyof typeof accentTable;

export function accentHex(name: string): string | undefined {
  return Object.hasOwn(accentTable, name) ? accentTable[name as AccentName] : undefined;
}

/** `dark` or `light` when the env or the saved setting says so. `auto` and an empty setting leave it to the theme. */
export function appearanceMode(env: Readonly<Record<string, string | undefined>>, saved: string | undefined): "dark" | "light" | undefined {
  const forced = (env.LITOPENCODE_HUD_APPEARANCE ?? "").toLowerCase();
  if (forced === "dark" || forced === "light") return forced;
  if (saved === "dark" || saved === "light") return saved;
  return undefined;
}

export function motionRuns(saved: string | undefined, optionMotion: unknown): boolean {
  if (saved === "off") return false;
  if (saved === "full" || saved === "subtle") return true;
  return optionMotion !== false;
}

export type SavedScreen = { readonly motion?: string; readonly accent?: string; readonly appearance?: string; readonly look?: string; readonly notify?: string; readonly spinner?: string };

/** The screen keys in litopencode.json. A missing or unreadable file is an empty result, not a guess. */
export function readSavedScreen(root?: string): SavedScreen {
  try {
    const file = litOpenCodeConfigFileForOpenCodeRoot(root);
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink()) return {};
    const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    if (typeof parsed !== "object" || parsed === null) return {};
    const record = parsed as Record<string, unknown>;
    const pick = (key: string, allowed: readonly string[]): string | undefined =>
      typeof record[key] === "string" && allowed.includes(record[key]) ? (record[key] as string) : undefined;
    return {
      ...(pick("motion", ["full", "subtle", "off"]) === undefined ? {} : { motion: pick("motion", ["full", "subtle", "off"]) }),
      ...(pick("accent", ["flame", "lime", "ivory", "cyan"]) === undefined ? {} : { accent: pick("accent", ["flame", "lime", "ivory", "cyan"]) }),
      ...(pick("appearance", ["dark", "light", "auto"]) === undefined ? {} : { appearance: pick("appearance", ["dark", "light", "auto"]) }),
      ...(pick("look", ["on", "still", "off"]) === undefined ? {} : { look: pick("look", ["on", "still", "off"]) }),
      ...(pick("notify", ["off", "finish", "finish+sound"]) === undefined ? {} : { notify: pick("notify", ["off", "finish", "finish+sound"]) }),
      ...(pick("spinner", ["on", "off"]) === undefined ? {} : { spinner: pick("spinner", ["on", "off"]) })
    };
  } catch {
    return {};
  }
}

export function finishNotice(input: { readonly notify: string; readonly elapsedMs: number; readonly title: string }): string | undefined {
  if (input.notify !== "finish" && input.notify !== "finish+sound") return undefined;
  if (!(input.elapsedMs >= 3 * 60_000)) return undefined;
  const minutes = Math.round(input.elapsedMs / 60_000);
  return `LIT turn finished · ${input.title} · ${minutes}m`;
}

export function parkNoticeText(step: { readonly command: string; readonly tier?: string }): string {
  const command = step.command.replace(/[\u0000-\u001F\u007F]/gu, " ").replace(/\s+/gu, " ").trim();
  const tier = step.tier === undefined || step.tier === "" ? "" : ` [${step.tier}]`;
  return `Parked${tier}${command === "" ? "" : ` ${command}`} is waiting. Type lit approve or lit deny.`;
}

/** One notice per parked step. A second call for the same id returns nothing and approves nothing. */
export function takeParkNotice(seen: Set<string>, step: { readonly id: string; readonly command: string; readonly tier?: string }): string | undefined {
  if (seen.has(step.id)) return undefined;
  seen.add(step.id);
  return parkNoticeText(step);
}

export type RunHold = "approval" | "user";

/**
 * `approval` when every open task is blocked and a parked step could still run.
 * `user` when nothing can run without the user. Undefined while an open task can still go on.
 */
export function runHold(input: { readonly parked: number; readonly open: number; readonly blocked: number; readonly runnable: number }): RunHold | undefined {
  if (input.open > input.blocked) return undefined;
  if (input.blocked !== input.open) return undefined;
  if (input.runnable > 0) return "approval";
  if (input.open > 0 || input.parked > 0) return "user";
  return undefined;
}

export function workStageText(input: { readonly parked?: number; readonly hold?: RunHold }): string {
  if (input.hold === "user") return "paused · waiting on you";
  if (input.hold === "approval") return "paused · approval needed";
  return (input.parked ?? 0) > 0 ? `${input.parked} parked` : "";
}

export type EvidenceSection = {
  readonly criteria?: readonly { readonly id: string; readonly status: string; readonly evidence?: string }[];
  readonly lanes?: readonly { readonly name: string; readonly state: string; readonly quiet?: boolean }[];
  readonly gates?: readonly { readonly name: string; readonly outcome: string }[];
};

export function formatEvidence(input: EvidenceSection): string {
  const criteria = input.criteria ?? [];
  const lanes = input.lanes ?? [];
  const gates = input.gates ?? [];
  const criteriaText = criteria.length === 0
    ? "criteria: empty"
    : ["criteria:", ...criteria.map((row) => `- ${row.id} ${row.status}${row.evidence ? ` · ${row.evidence}` : ""}`)].join("\n");
  const laneText = lanes.length === 0
    ? "lanes: empty"
    : ["lanes:", ...lanes.map((row) => `- ${row.name} ${row.state}${row.quiet ? " quiet" : ""}`)].join("\n");
  const gateText = gates.length === 0
    ? "gates: empty"
    : ["gates:", ...gates.map((row) => `- ${row.name} ${row.outcome}`)].join("\n");
  return `${criteriaText}\n\n${laneText}\n\n${gateText}\n`;
}

export type ScreenSnap = {
  readonly discipline?: string;
  readonly stage?: string;
  readonly goal?: string;
  readonly lanes?: readonly { readonly id: string; readonly state: string }[];
};

/**
 * F1 X29: the snap both hosts toast from. OpenCode 1 now passes its lane rows too, so a lane starting or finishing
 * toasts there as on OpenCode 2 (`lane review working`).
 */
export function screenSnapOf(
  view: { readonly discipline: string; readonly phase: string; readonly goal?: { readonly title: string } },
  threads: readonly { readonly name: string; readonly status: string }[] = []
): ScreenSnap {
  return {
    discipline: view.discipline,
    stage: view.phase,
    ...(view.goal === undefined ? {} : { goal: view.goal.title }),
    ...(threads.length === 0 ? {} : { lanes: threads.map((row) => ({ id: `lane ${row.name}`, state: row.status })) })
  };
}

/** Changes since the last snap. The first snap, and an unchanged one, produce none. */
export function screenChanges(prev: ScreenSnap | undefined, next: ScreenSnap): readonly string[] {
  if (prev === undefined) return [];
  const out: string[] = [];
  if ((prev.discipline ?? "") !== (next.discipline ?? "") && (next.discipline ?? "") !== "") out.push(next.discipline as string);
  if ((prev.stage ?? "") !== (next.stage ?? "") && (next.stage ?? "") !== "") out.push(next.stage as string);
  if ((prev.goal ?? "") !== (next.goal ?? "") && (next.goal ?? "") !== "") out.push(next.goal as string);
  const before = new Map((prev.lanes ?? []).map((lane) => [lane.id, lane.state]));
  for (const lane of next.lanes ?? []) {
    if (before.get(lane.id) !== lane.state) out.push(`${lane.id} ${lane.state}`);
  }
  return out;
}

/** One toast for a gap. Further changes in the same gap are a count, not more toasts. */
export function oneToast(changes: readonly string[]): string | undefined {
  if (changes.length === 0) return undefined;
  if (changes.length === 1) return changes[0];
  return `${changes[0]} · +${changes.length - 1} more`;
}

export function spinnerCaption(view: { readonly discipline?: string; readonly progress?: { readonly done: number; readonly total: number } }): string {
  const name = view.discipline !== undefined && view.discipline !== "" ? view.discipline : "lit";
  if (view.progress === undefined || !(view.progress.total > 0)) return name;
  return `${name} ${view.progress.done}/${view.progress.total}`;
}

export function handoffStatusMark(input: { readonly enabled?: boolean; readonly percent?: unknown }): string | undefined {
  if (input.enabled !== true) return undefined;
  if (!isValidAutoHandoffPercent(input.percent)) return "handoff ⚠";
  return `handoff@${input.percent}%`;
}

/** The percent of a `handoff@N%` mark; undefined when the handoff is off or its mark warns. */
export function handoffPercentOf(mark: string | undefined): number | undefined {
  const match = /^handoff@(\d{1,2})%$/u.exec(mark ?? "");
  const percent = match === null ? undefined : Number(match[1]);
  return isValidAutoHandoffPercent(percent) ? percent : undefined;
}

/**
 * How hot the ctx figure is. With the handoff on: warning from ten points under its percent, error from the percent.
 * Off, the card's own `warnAt` stands alone.
 */
export function contextLevel(percent: number, handoffMark: string | undefined, warnAt: number): "calm" | "warning" | "error" {
  const handoff = handoffPercentOf(handoffMark);
  if (handoff === undefined) return percent >= warnAt ? "warning" : "calm";
  return percent >= handoff ? "error" : percent >= handoff - 10 ? "warning" : "calm";
}

const markOf = (resolution: AutoHandoffResolution): string | undefined =>
  resolution.enabled ? handoffStatusMark({ enabled: true, percent: resolution.percent }) : resolution.warnings.length > 0 ? "handoff ⚠" : undefined;

/**
 * The setting in litopencode.json files, later files over earlier ones and both over the shipped default: the user's
 * file first, then the project's. A missing, symlinked or oversized file is skipped; one that cannot be read as JSON
 * gives undefined, which the mark shows as a warning.
 */
export function readAutoHandoffConfigSync(files: readonly string[]): AutoHandoffConfig | undefined {
  let merged: AutoHandoffConfig = defaultAutoHandoff;
  for (const file of files) {
    let raw: unknown;
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1_000_000) continue;
      raw = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
      if (error instanceof Error && "code" in error) continue;
      return undefined;
    }
    const setting = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>).autoHandoff : undefined;
    if (setting === undefined || setting === null) continue;
    if (typeof setting !== "object" || Array.isArray(setting)) return undefined;
    const { enabled, percent } = setting as { readonly enabled?: unknown; readonly percent?: unknown };
    // The pair older installs wrote records no choice.
    if (enabled === false && percent === null) continue;
    merged = {
      ...merged,
      ...(typeof enabled === "boolean" ? { enabled } : {}),
      ...(percent === null || typeof percent === "number" ? { percent } : {})
    };
  }
  return merged;
}

/**
 * The mark for one auto-handoff file. A missing file is omitted; a file that does not add up warns. Given the
 * configured setting, a missing file falls back to it and the environment wins, as in the plugin's own reader.
 */
export function readHandoffMark(file: string, config?: AutoHandoffConfig | undefined, env: NodeJS.ProcessEnv = process.env): string | undefined {
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(file);
  } catch {
    return config === undefined ? undefined : markOf(resolveAutoHandoff({ config, state: undefined, env }));
  }
  if (!stat.isFile() || stat.isSymbolicLink()) return "handoff ⚠";
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    if (typeof parsed !== "object" || parsed === null) return "handoff ⚠";
    const record = parsed as { readonly enabled?: unknown; readonly percent?: unknown };
    if (config !== undefined && typeof record.enabled === "boolean") {
      const percent = typeof record.percent === "number" ? record.percent : null;
      return markOf(resolveAutoHandoff({ config, state: { enabled: record.enabled, percent }, env }));
    }
    if (record.enabled === false) return undefined;
    return handoffStatusMark({ enabled: true, percent: record.percent });
  } catch {
    return "handoff ⚠";
  }
}

export type AppLook = { readonly theme: boolean; readonly motion: boolean };

/** What an app surface may change. A terminal draws no look. `off` makes no theme call. `still` does not move. */
export function appLookPlan(input: { readonly surface: "app" | "terminal"; readonly look: string; readonly stage?: string }): AppLook {
  if (input.surface === "terminal" || input.look === "off") return { theme: false, motion: false };
  if (input.look === "still") return { theme: true, motion: false };
  return { theme: true, motion: input.stage !== undefined && input.stage !== "" && input.stage !== "idle" };
}
