// The turn-end check of a lit skill plan. The plan block (skill-plan.ts) makes each planned skill required:
// load it with OpenCode's native skill tool, or skip it on the one `Skills: <id> skip: <reason>` line. This module
// remembers the plan per session, records each `skill` tool load (OpenCode 1 `tool.execute.after`, OpenCode 2
// `execute.after`) and the turn's reply text (decision lines, and whether it ended on a question), and at turn end
// (OpenCode 1 `session.idle`, OpenCode 2 `experimental.idle`) returns one plain continuation naming each planned
// skill that is still missing. A `skip` entry settles any skill; a `use` entry settles only a cored companion,
// because `use` means following the core inlined in the plan block. An older `SKIP <id>: <reason>` line still counts.
// Before that, the first file-changing call of a plan with an undecided cored companion runs as usual and gets
// one reminder appended to its result (the tool result is the only text OpenCode's tool hooks hand back to the
// model; `tool.execute.before` can only rewrite arguments or throw, and a throw would refuse the call). The
// turn-end continuation fires once per plan, never during a start-work run (a turn that ends with a
// run active drops the plan, and so does a typed answer that starts one, so a run that finishes in its first
// turn gets no reminder either) and never after a turn
// that waits on the user (a reply ending on a question, or an open plan or goal approval question, whose answer
// list ends the reply instead); then the plan carries over to the user's answer. A turn the user stopped drops
// the plan (server.ts, v2/server.ts); a turn that ended in a provider or API error gets no continuation, which
// would only be one more failing call, and the plan waits for the next turn. Once the nudge is sent the plan's
// turn is over: no first-write reminder follows, and the next turn end drops the plan. The caller sends the text through
// the start-work driver's own-text marker, so the reminder routes nothing when it comes back as a prompt.
//
// A moved skill counts only when the loaded text is the installed collection copy. Its LitOpenCode pointer
// stub (the same name, with a `moved_to:` line in its contract) loads too, but builds nothing.

/** The first line of every reminder; it is also one of the driver's own-text markers. */
export const skillPlanCheckMarker = "<litopencode-skill-plan-check>";

const pointerContract = /^moved_to:\s*"wjgoarxiv-skills /mu;
const skipLine = /^\s*SKIP\s+`?([a-z0-9][a-z0-9:-]*)`?\s*:/gimu;
// The decision line the plan block asks for: `Skills: debugging use | refactor skip: <reason>`.
const decisionLine = /^[ \t]*[`*_]{0,3}Skills:[`*_]{0,3}[ \t]*([^\n]+)/gmu;
const decisionEntry = /^[`*_]{0,3}(?:[a-z][a-z0-9-]{0,40}:)?([a-z][a-z0-9-]{0,63})[`*_]{0,3}[ \t]+(use|skip)\b/u;

function decisionEntries(reply: string): readonly { readonly id: string; readonly verb: "use" | "skip" }[] {
  const entries: { id: string; verb: "use" | "skip" }[] = [];
  for (const line of reply.matchAll(decisionLine)) {
    for (const entry of line[1].split("|")) {
      const found = decisionEntry.exec(entry.trim());
      if (found !== null) entries.push({ id: found[1], verb: found[2] as "use" | "skip" });
    }
  }
  return entries;
}

/** The skill ids a reply names with `Skills: <id> use|skip` entries. */
export function decidedSkills(reply: string): readonly string[] {
  return decisionEntries(reply).map(({ id }) => id);
}

// The calls that may change files. OpenCode 2's shell tool arrives here under its OpenCode 1 name, bash.
const fileTools: ReadonlySet<string> = new Set(["write", "edit", "multiedit", "patch", "apply_patch"]);
const editingShell = /(?:^|[\s;&|])(?:sed\s+-i|perl\s+-[a-z]*i|tee\b|mv\b|cp\b|rm\b|patch\b|git\s+(?:apply|checkout\s+--|restore)\b)|>{1,2}\s*[^\s&>]/u;

/** True when a tool call may change files: a file tool, or a shell command that edits, moves or redirects into a file. */
export function changesFiles(tool: string, args: unknown): boolean {
  if (fileTools.has(tool)) return true;
  if (tool !== "bash" || typeof args !== "object" || args === null) return false;
  const command = (args as Record<string, unknown>).command;
  if (typeof command !== "string") return false;
  // Quoted text is data: `grep "=>"` or `--format="%h -> %s"` writes nothing.
  return editingShell.test(command.replace(/'[^']*'|"(?:\\.|[^"\\])*"/gu, "''").replace(/[12]?>\s*\/dev\/null|2>&1/gu, ""));
}

/** True when a loaded skill text is a LitOpenCode pointer stub rather than the skill itself. */
export function isMovedSkillPointer(text: string): boolean {
  return pointerContract.test(text);
}

function endsOnQuestion(text: string): boolean {
  return /[?？][\s*_]*$/u.test(text);
}

function skillName(args: unknown): string | undefined {
  if (typeof args !== "object" || args === null) return undefined;
  const record = args as Record<string, unknown>;
  // OpenCode 1's skill tool takes `name`; OpenCode 2's takes `id`. A plugin-qualified name keeps its last part.
  const value = typeof record.name === "string" ? record.name : typeof record.id === "string" ? record.id : undefined;
  return value?.split(":").at(-1)?.trim().toLowerCase();
}

type PlanState = {
  readonly required: readonly string[];
  /** The cored companions the decision line names; the first-write reminder asks only for these. */
  readonly decide: readonly string[];
  readonly done: Set<string>;
  lastText: string;
  nudged: boolean;
  writeReminded: boolean;
  /** The current turn ended in a provider or API error. */
  failed: boolean;
  /** The last turn ended waiting on the user, and a status question since then answered nothing. */
  waits: boolean;
  held: boolean;
};

/** The note appended to the result of the first file change while a cored companion is undecided. */
export function firstWriteReminder(open: readonly string[]): string {
  return `LitOpenCode skill plan: this first file change went through, but ${open.join(", ")} ${open.length === 1 ? "is" : "are"} not decided yet. Before the next change, write one line \`Skills: ${open.map((id) => `${id} use`).join(" | ")}\` (or \`<id> skip: <reason>\`) and follow the core in the plan block; load the full skill with OpenCode's native skill tool when its part needs more.`;
}

export function reminderText(missing: readonly string[]): string {
  const names = missing.join(", ");
  return [
    skillPlanCheckMarker,
    `The skill plan for this request is not finished: ${names} ${missing.length === 1 ? "was" : "were"} neither loaded nor skipped.`,
    `Load each one now with OpenCode's native skill tool and use it, or, for one that truly does not fit, write one line such as \`Skills: ${missing[0]} skip: <reason>\`. Then finish the work.`,
    "</litopencode-skill-plan-check>"
  ].join("\n");
}

export function createSkillPlanCheck() {
  const plans = new Map<string, PlanState>();

  /** A new lit plan for the session; an empty list clears the check. */
  function plan(sessionID: string, required: readonly string[], decide: readonly string[] = []): void {
    if (required.length === 0) plans.delete(sessionID);
    else plans.set(sessionID, { required: [...new Set(required)], decide: [...new Set(decide)].filter((id) => required.includes(id)), done: new Set(), lastText: "", nudged: false, writeReminded: false, failed: false, waits: false, held: false });
  }

  /** The session's turn is ending in a provider or API error (OpenCode 1 `session.error`, OpenCode 2 `session.execution.failed`). */
  function failed(sessionID: string): void {
    const state = plans.get(sessionID);
    if (state !== undefined) state.failed = true;
  }

  /** The user asked where things stand (lit-now.ts): a plan that waits on their answer waits through that reply too. */
  function hold(sessionID: string): void {
    const state = plans.get(sessionID);
    if (state !== undefined) state.held = state.waits;
  }

  /**
   * The reminder to append to a finished file-changing call, or undefined. The call has already run; this never
   * refuses anything. Once per plan, and only while a cored companion is neither loaded, skipped nor decided.
   */
  function fileChange(sessionID: string, tool: string, args: unknown): string | undefined {
    const state = plans.get(sessionID);
    if (state === undefined || state.writeReminded || state.decide.length === 0 || !changesFiles(tool, args)) return undefined;
    const open = state.decide.filter((id) => !state.done.has(id));
    if (open.length === 0) return undefined;
    state.writeReminded = true;
    return firstWriteReminder(open);
  }

  function loaded(sessionID: string, args: unknown, output: string): void {
    const state = plans.get(sessionID);
    const id = skillName(args);
    if (state === undefined || id === undefined || isMovedSkillPointer(output)) return;
    state.done.add(id);
  }

  /** The reply text of the turn, as the host reports it; a later text replaces the earlier one. */
  function text(sessionID: string, reply: string): void {
    const state = plans.get(sessionID);
    if (state === undefined) return;
    for (const match of reply.matchAll(skipLine)) state.done.add(match[1].split(":").at(-1) as string);
    for (const { id, verb } of decisionEntries(reply)) if (verb === "skip" || state.decide.includes(id)) state.done.add(id);
    if (reply.trim() !== "") state.lastText = reply;
  }

  /** The reminder to send at this turn end, or undefined. */
  function turnEnd(sessionID: string, context: { readonly runActive: boolean; readonly waitingOnUser?: boolean }): string | undefined {
    const state = plans.get(sessionID);
    if (state === undefined) return undefined;
    // The turn the nudge started has ended: the plan's work is over, and a later plain prompt must not inherit it.
    if (state.nudged) {
      plans.delete(sessionID);
      return undefined;
    }
    const turnFailed = state.failed;
    state.failed = false;
    const { held } = state;
    state.held = false;
    // A start-work run took the turn over (the user's yes attaches it outside any lit activation): the plan
    // from before the run is stale, and keeping it would fire on the idle where the run completes.
    if (context.runActive) {
      plans.delete(sessionID);
      return undefined;
    }
    // A cored companion the first-write reminder named is not asked for again: the plan block carried its core, and
    // loading the whole skill after the work is done only costs a turn.
    const missing = state.required.filter((id) => !state.done.has(id) && !(state.writeReminded && state.decide.includes(id)));
    if (missing.length === 0) {
      plans.delete(sessionID);
      return undefined;
    }
    // An errored turn: the follow-up would be one more failing call. The plan waits for the next turn.
    if (turnFailed) return undefined;
    state.waits = held || context.waitingOnUser === true || endsOnQuestion(state.lastText);
    if (state.waits) return undefined;
    state.nudged = true;
    state.writeReminded = true;
    return reminderText(missing);
  }

  function forget(sessionID: string): void {
    plans.delete(sessionID);
  }

  return { plan, hold, loaded, text, fileChange, turnEnd, failed, forget };
}

export type SkillPlanCheck = ReturnType<typeof createSkillPlanCheck>;
