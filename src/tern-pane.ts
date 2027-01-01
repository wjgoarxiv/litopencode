// The file one OpenCode window writes for the LitOpenCode list in Tern's sidebar: ~/.litopencode/tern/<pane>.json.
// Only the TUI half writes it. That half runs in the pane's own process on OpenCode 1 and 2, while the server half may
// run in a worker or a shared service whose TERN_PANE belongs to another pane. Without a plain TERN_PANE nothing here
// reads, writes or starts a timer, and no failure ever reaches OpenCode.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { containsIngressSecret } from "./secret-shapes.ts";
import { stepName, type MissionView } from "./tui/mission-model.ts";
import { chatEnd, messageTimes, taskSources, type CardInput, type MissionStateSource } from "./tui/mission-source.ts";
import type { ThreadSource } from "./tui/mission-threads.ts";

type Env = Readonly<Record<string, string | undefined>>;
export type PaneHelper = { readonly name: string; readonly since: number };

/** What the window shows now, before it becomes a state. */
export type PaneChat = {
  readonly session: string;
  readonly name: string;
  readonly busy: boolean;
  readonly waiting: boolean;
  /** The open question or permission, or what a held run waits for. */
  readonly question?: string;
  /** The question that closes the last reply. */
  readonly asks?: string;
  readonly failed: boolean;
  readonly stopped: boolean;
  readonly discipline?: string;
  readonly stage?: string;
  readonly done?: number;
  readonly total?: number;
  /** Open plan rows marked BLOCKED or IMPOSSIBLE. */
  readonly blocked?: number;
  readonly context?: number;
  readonly helpers: readonly PaneHelper[];
  readonly lastAt?: number;
  readonly promptAt?: number;
};

type State = "waiting" | "working" | "done" | "failed" | "idle";
export type PaneReporter = { readonly report: (chat: PaneChat | undefined) => void; readonly close: () => void };
export type PaneOptions = { readonly env?: Env; readonly home?: string; readonly now?: () => number; readonly pid?: number; readonly everyMs?: number };

const version = 1;
const questionMax = 80;
const labelMax = 40;
const helperMax = 8;
const everyMs = 1000;
// The list drops a file older than a day, so a chat that has waited since yesterday writes its file again.
const refreshMs = 60 * 60_000;
const staleMs = 24 * 60 * 60_000;

/** This window's Tern pane, or undefined. A multiplexer inside Tern hands on the value of another pane. */
export function ternPaneOf(env: Env): string | undefined {
  if (env.LITOPENCODE_NO_TERN === "1" || env.TMUX || env.STY || env.ZELLIJ || env.HERDR_ENV) return undefined;
  const pane = env.TERN_PANE;
  return pane !== undefined && /^[A-Za-z0-9_-]{1,32}$/u.test(pane) ? pane : undefined;
}

export function ternPaneFolder(home: string = os.homedir()): string {
  return path.join(home, ".litopencode", "tern");
}

function oneLine(value: string, max: number): string {
  const plain = value
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/gu, "")
    .replace(/[\u202a-\u202e\u2066-\u2069]/gu, "")
    .replace(/[\s\u0000-\u001f\u007f-\u009f]+/gu, " ")
    .trim();
  const letters = [...plain];
  return letters.length <= max ? plain : `${letters.slice(0, max - 1).join("")}…`;
}

/** One line for the file; text that may hold a secret is left out whole. */
function safe(value: string | undefined, max: number): string | undefined {
  if (value === undefined || containsIngressSecret(value)) return undefined;
  return oneLine(value, max) || undefined;
}

const record = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {});
const text = (value: unknown): string | undefined => (typeof value === "string" && value.trim() !== "" ? value : undefined);

/** The words of an open question: OpenCode 1 keeps `questions`, OpenCode 2 a form with a title and fields. */
function questionText(request: unknown): string | undefined {
  const { questions, title, fields } = record(request);
  const asked = Array.isArray(questions) ? text(record(questions[0]).question) : undefined;
  const field = Array.isArray(fields) ? record(fields[0]) : {};
  const words = [asked, text(title), text(field.description), text(field.title)];
  return words.find((value) => value !== undefined && /[?？]\s*$/u.test(value)) ?? words.find((value) => value !== undefined);
}

function permissionText(request: unknown): string {
  const { permission, patterns, action, resources } = record(request);
  const name = text(permission) ?? text(action) ?? "this step";
  const targets = Array.isArray(patterns) ? patterns : resources;
  const target = Array.isArray(targets) ? text(targets[0]) : undefined;
  return target === undefined || containsIngressSecret(target) ? `Allow ${name}` : `Allow ${name}: ${target}`;
}

/** What a finished reply asks: the words after WAITING-ON-USER or BLOCKED, or the last question near its end. */
function closingAsk(reply: string): string | undefined {
  const prose = reply.replace(/```[\s\S]*?(?:```|$)/gu, "").split("\n").filter((line) => line.trim() !== "" && !line.includes("LIT IGNITED"));
  const held = /^\s*(?:WAITING-ON-USER|BLOCKED):\s*(.+)$/u.exec(prose[0] ?? "");
  if (held !== null) return held[1];
  let after = 0;
  for (const part of prose.join("\n").replace(/\*\*|__|`/gu, "").trimEnd().split(/(?<=[.!?？。])\s+|\n+/u).reverse()) {
    if (/[?？][\s*_]*$/u.test(part)) return part.replace(/^[\s>#*_-]+|[\s*_]+$/gu, "");
    after += part.length;
    if (after > 400) return undefined;
  }
  return undefined;
}

type Shown = { readonly view: MissionView; readonly card: Pick<CardInput, "contextPercent">; readonly waiting: boolean };

/**
 * What a walk over all messages found, kept by the caller between two reads. It holds until a message comes or goes. A
 * helper starts only from the newest reply, so once no older one has a working helper, that reply alone is read again.
 */
export type PaneMemory = { settled?: { readonly key: string; readonly times: ReturnType<typeof messageTimes> } };

/** The facts of one chat, from the state the status card reads. */
export function readPaneChat(source: MissionStateSource, sessionID: string, shown: Shown, now: number, memory: PaneMemory = {}): PaneChat {
  const { view } = shown;
  const status = source.session.status(sessionID)?.type;
  const busy = status === "busy" || status === "retry";
  const question = source.session.question(sessionID)[0];
  const permission = source.session.permission(sessionID)[0];
  const asked = question !== undefined ? questionText(question) : permission !== undefined ? permissionText(permission) : undefined;
  const { count, last, reply: newest } = chatEnd(source, sessionID);
  const reply = busy || last?.role !== "assistant" ? undefined : closingAsk(source.part(last.id).map((part) => (part.type === "text" ? text(part.text) ?? "" : "")).join("\n"));
  const error = record(last).error;
  const outcome = source.session.outcome?.(sessionID) ?? (error === undefined ? undefined : record(error).name === "MessageAbortedError" ? "interrupted" : "failed");
  const waiting = question !== undefined || permission !== undefined || (!busy && shown.waiting);
  const directory = source.path.directory ?? source.path.worktree ?? "";
  const working = (messages?: Parameters<typeof taskSources>[3]): ThreadSource[] => taskSources(source, sessionID, now, messages).sources.filter((lane) => lane.status === "working");
  const newestHelpers = working(newest === undefined ? [] : [newest]);
  const key = JSON.stringify([sessionID, count, last?.id, newest?.id]);
  const settled = memory.settled?.key === key ? memory.settled : undefined;
  const helpers = settled === undefined ? working() : newestHelpers;
  const times = settled?.times ?? messageTimes(source, sessionID);
  memory.settled = helpers.length === newestHelpers.length ? { key, times } : undefined;
  return {
    session: sessionID,
    name: path.basename(directory),
    busy,
    waiting,
    ...(asked !== undefined ? { question: asked } : waiting && reply !== undefined ? { question: reply } : {}),
    ...(reply === undefined ? {} : { asks: reply }),
    failed: outcome === "failed",
    stopped: outcome === "interrupted",
    ...(view.active ? { discipline: view.discipline, stage: stepName(view.phase, view) } : {}),
    ...(view.active && view.progress !== undefined ? { done: view.progress.done, total: view.progress.total, ...(view.progress.blocked === undefined ? {} : { blocked: view.progress.blocked }) } : {}),
    ...(shown.card.contextPercent === null ? {} : { context: shown.card.contextPercent }),
    helpers: helpers.map((lane) => ({ name: lane.name, since: lane.startedAt ?? now })),
    ...(times.lastAt === undefined ? {} : { lastAt: times.lastAt }),
    ...(times.lastPromptAt === undefined ? {} : { promptAt: times.lastPromptAt })
  };
}

function alive(pid: unknown): boolean {
  if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function readRecord(file: string): Record<string, unknown> {
  try {
    return record(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    return {};
  }
}

/** Runs one step on the pane files; a failure costs the list one update and never reaches OpenCode. */
function quietly(task: () => void): void {
  try {
    task();
  } catch {
    // OpenCode goes on.
  }
}

const ownFile = /^(?:[A-Za-z0-9_-]{1,32}\.json|\.[A-Za-z0-9_-]{1,32}\.\d+\.part)$/u;

/** Takes away what a chat that was broken off left here more than a day ago. Links are neither followed nor removed. */
function tidy(folder: string, now: number): void {
  if (![path.dirname(folder), folder].every((place) => fs.lstatSync(place, { throwIfNoEntry: false })?.isDirectory() === true)) return;
  for (const name of fs.readdirSync(folder)) {
    if (!ownFile.test(name)) continue;
    quietly(() => {
      const stat = fs.lstatSync(path.join(folder, name));
      if (stat.isFile() && now - stat.mtimeMs > staleMs) fs.rmSync(path.join(folder, name), { force: true });
    });
  }
}

/** Writes this window's file, or undefined when the window is in no Tern pane. */
export function createPaneReporter(options: PaneOptions = {}): PaneReporter | undefined {
  const pane = ternPaneOf(options.env ?? process.env);
  if (pane === undefined) return undefined;
  const now = options.now ?? Date.now;
  const pid = options.pid ?? process.pid;
  const started = now();
  const folder = ternPaneFolder(options.home);
  const file = path.join(folder, `${pane}.json`);
  let memory: { session: string; state?: State; since: number; worked: boolean } | undefined;
  let written: { body: string; at: number } | undefined;

  const mine = (current: Record<string, unknown>): boolean => current.pid === pid && current.started === started;

  function remove(): void {
    if (written !== undefined && mine(readRecord(file))) fs.rmSync(file, { force: true });
    written = undefined;
  }

  // Finished and failed belong to work this window saw; an old chat that is only opened rests.
  function stateOf(chat: PaneChat, worked: boolean): State {
    if (chat.waiting) return "waiting";
    if (chat.busy) return "working";
    if (!worked || chat.stopped) return "idle";
    return chat.failed ? "failed" : chat.asks !== undefined ? "waiting" : "done";
  }

  function report(chat: PaneChat | undefined): void {
    if (chat === undefined) return remove();
    const at = now();
    if (memory?.session !== chat.session) memory = { session: chat.session, since: at, worked: false };
    if (chat.busy) memory.worked = true;
    const state = stateOf(chat, memory.worked);
    if (memory.state !== state) {
      const since = state === "working" && memory.state !== "waiting" ? chat.promptAt : memory.state === undefined ? chat.lastAt : undefined;
      memory = { ...memory, state, since: since ?? at };
    }
    const question = state === "waiting" ? safe(chat.question ?? chat.asks, questionMax) : undefined;
    const body = JSON.stringify({
      v: version,
      pane,
      session: oneLine(chat.session, questionMax),
      name: safe(chat.name, questionMax) ?? "OpenCode",
      state,
      since: memory.since,
      discipline: safe(chat.discipline, labelMax),
      stage: safe(chat.stage, labelMax),
      done: chat.done,
      total: chat.total,
      blocked: chat.blocked,
      question,
      helpers: chat.helpers.slice(-helperMax).map((helper) => ({ name: safe(helper.name, labelMax) ?? "helper", since: helper.since })),
      context: chat.context === undefined ? undefined : Math.round(chat.context),
      pid,
      started
    });
    if (written?.body === body && at - written.at < refreshMs && fs.existsSync(file)) return;
    const current = readRecord(file);
    if (!mine(current) && typeof current.started === "number" && current.started > started && alive(current.pid)) return;
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    const part = path.join(folder, `.${pane}.${pid}.part`);
    try {
      fs.writeFileSync(part, `${body.slice(0, -1)},"at":${at}}\n`, { mode: 0o600 });
      fs.renameSync(part, file);
    } catch (error) {
      fs.rmSync(part, { force: true });
      throw error;
    }
    written = { body, at };
  }

  quietly(() => tidy(folder, started));
  return { report: (chat) => quietly(() => report(chat)), close: () => quietly(remove) };
}

/** Reports what `read` returns once a second until the returned function is called; no timer outside a Tern pane. */
export function followPane(read: () => PaneChat | undefined, options: PaneOptions = {}): () => void {
  const reporter = createPaneReporter(options);
  if (reporter === undefined) return () => undefined;
  const timer = setInterval(() => {
    let chat: PaneChat | undefined;
    try {
      chat = read();
    } catch {
      return;
    }
    reporter.report(chat);
  }, options.everyMs ?? everyMs);
  timer.unref?.();
  return () => {
    clearInterval(timer);
    reporter.close();
  };
}
