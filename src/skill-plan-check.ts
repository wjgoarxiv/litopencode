// The turn-end check of a lit skill plan. The plan block (skill-plan.ts) makes each planned skill required:
// load it with OpenCode's native skill tool, or write one `SKIP <id>: <reason>` line. This module remembers the
// plan per session, records each `skill` tool load (OpenCode 1 `tool.execute.after`, OpenCode 2
// `execute.after`) and the turn's reply text (SKIP lines, and whether it ended on a question), and at turn end
// (OpenCode 1 `session.idle`, OpenCode 2 `experimental.idle`) returns one plain continuation naming each planned
// skill that is still missing. It fires once per plan, never during a start-work run (a turn that ends with a
// run active drops the plan, and so does a typed answer that starts one, so a run that finishes in its first
// turn gets no reminder either) and never after a turn
// that waits on the user (a reply ending on a question, or an open plan or goal approval question, whose answer
// list ends the reply instead); then the plan carries over to the user's answer. A turn the user stopped drops
// the plan (server.ts, v2/server.ts). The caller sends the text through
// the start-work driver's own-text marker, so the reminder routes nothing when it comes back as a prompt.
//
// A moved skill counts only when the loaded text is the installed collection copy. Its LitOpenCode pointer
// stub (the same name, with a `moved_to:` line in its contract) loads too, but builds nothing.

/** The first line of every reminder; it is also one of the driver's own-text markers. */
export const skillPlanCheckMarker = "<litopencode-skill-plan-check>";

const pointerContract = /^moved_to:\s*"wjgoarxiv-skills /mu;
const skipLine = /^\s*SKIP\s+`?([a-z0-9][a-z0-9:-]*)`?\s*:/gimu;

/** True when a loaded skill text is a LitOpenCode pointer stub rather than the skill itself. */
export function isMovedSkillPointer(text: string): boolean {
  return pointerContract.test(text);
}

function endsOnQuestion(text: string): boolean {
  return /[?？]\s*$/u.test(text);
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
  readonly done: Set<string>;
  lastText: string;
  nudged: boolean;
};

export function reminderText(missing: readonly string[]): string {
  const names = missing.join(", ");
  return [
    skillPlanCheckMarker,
    `The skill plan for this request is not finished: ${names} ${missing.length === 1 ? "was" : "were"} neither loaded nor skipped.`,
    `Load each one now with OpenCode's native skill tool and use it, or write one line per skill such as \`SKIP ${missing[0]}: <reason>\` when it truly does not fit. Then finish the work.`,
    "</litopencode-skill-plan-check>"
  ].join("\n");
}

export function createSkillPlanCheck() {
  const plans = new Map<string, PlanState>();

  /** A new lit plan for the session; an empty list clears the check. */
  function plan(sessionID: string, required: readonly string[]): void {
    if (required.length === 0) plans.delete(sessionID);
    else plans.set(sessionID, { required: [...new Set(required)], done: new Set(), lastText: "", nudged: false });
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
    if (reply.trim() !== "") state.lastText = reply;
  }

  /** The reminder to send at this turn end, or undefined. */
  function turnEnd(sessionID: string, context: { readonly runActive: boolean; readonly waitingOnUser?: boolean }): string | undefined {
    const state = plans.get(sessionID);
    if (state === undefined || state.nudged) return undefined;
    // A start-work run took the turn over (the user's yes attaches it outside any lit activation): the plan
    // from before the run is stale, and keeping it would fire on the idle where the run completes.
    if (context.runActive) {
      plans.delete(sessionID);
      return undefined;
    }
    const missing = state.required.filter((id) => !state.done.has(id));
    if (missing.length === 0) {
      plans.delete(sessionID);
      return undefined;
    }
    if (context.waitingOnUser === true || endsOnQuestion(state.lastText)) return undefined;
    state.nudged = true;
    return reminderText(missing);
  }

  function forget(sessionID: string): void {
    plans.delete(sessionID);
  }

  return { plan, loaded, text, turnEnd, forget };
}

export type SkillPlanCheck = ReturnType<typeof createSkillPlanCheck>;
