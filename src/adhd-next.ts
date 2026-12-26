import { answerConsent, answersConsent, consentAnswer, dropLoopConsent, liveConsent, updateIntent } from "./goal-pipeline.ts";
import { randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { createActivationMemory, decideReentry, recordActivation, type ActivationMemory } from "./activation-reentry.ts";
import type { ChatActivationMode } from "./activation-routing.ts";
import { startWorkPromptInjection } from "./activation-workflow-prompts.ts";
import { createBoundedAuthorityLifecycle, type BoundedAuthorityOptions } from "./bounded-authority.ts";
import { answerBoundary, boundaryVerdict, cancelTypedWorkResult, noRunAnswerLine, planToName, startTypedWork, waitingDraft, typedApproveX, typedCancel, typedClear } from "./start-work-typed.ts";
import { createRuntimePaths } from "./state.ts";

// The brief from lit-adhd ends with one recommended next step and the word `go`. The collector writes that
// step as a small record for ONE session; a bare `go` only means something while that record is alive.
// Without it `go`, `고` and `진행` are ordinary words and nothing routes.

export const adhdNextSchema = "litopencode.adhd-next/v1";
export const adhdNextTtlMs = 2 * 60 * 60_000;

export type NextKind = "continue" | "work" | "plan" | "elsewhere";

export type NextRecord = {
  readonly schema: typeof adhdNextSchema;
  readonly kind: NextKind;
  readonly target: string;
  readonly at: number;
  readonly sessionID: string;
};

const safeSessionID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/u;
const recordByteLimit = 4096;
const goWord = /^(?:lit\s+go|go|ㄱㄱ|고|진행)[.!?。]*$/iu;

/** True only when the WHOLE prompt is a go word; a go word inside a sentence or a code span is not one. */
export function detectGoWord(text: string): boolean {
  return goWord.test(text.trim());
}

export function nextFile(projectRoot: string, sessionID: string): string {
  if (!safeSessionID.test(sessionID)) throw new Error("next-step session id must match [A-Za-z0-9_-]");
  return path.join(createRuntimePaths(projectRoot).adhdDir, `next-${sessionID}.json`);
}

function isNextRecord(value: unknown): value is NextRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    record.schema === adhdNextSchema &&
    (record.kind === "continue" || record.kind === "work" || record.kind === "plan" || record.kind === "elsewhere") &&
    typeof record.target === "string" &&
    record.target.length <= 512 &&
    typeof record.at === "number" &&
    Number.isFinite(record.at) &&
    typeof record.sessionID === "string"
  );
}

export async function writeNext(projectRoot: string, record: Omit<NextRecord, "schema">): Promise<void> {
  const file = nextFile(projectRoot, record.sessionID);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const existing = await fs.lstat(file).catch(() => undefined);
  if (existing !== undefined && !existing.isFile()) throw new Error("next-step record path is not a regular file");
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, JSON.stringify({ schema: adhdNextSchema, ...record }), { mode: 0o600, flag: "w" });
  await fs.rename(temp, file);
}

/**
 * Takes the next-step record of THIS session, once. The record is claimed by renaming it to a name only this
 * call has, which exactly one of several simultaneous callers can do (deleting it, or reading it before deleting it,
 * lets two callers both win); whoever loses finds no record. A record of another session, an older one, a link,
 * an oversized file or malformed JSON is treated as absent; a file that was taken is deleted either way.
 */
export async function consumeNext(projectRoot: string, sessionID: string, now: number): Promise<NextRecord | undefined> {
  let file: string;
  try {
    file = nextFile(projectRoot, sessionID);
  } catch {
    return undefined;
  }
  const seen = await fs.lstat(file).catch(() => undefined);
  if (seen === undefined || (!seen.isFile() && !seen.isSymbolicLink())) return undefined;
  const taken = `${file}.${process.pid}.${randomUUID()}.taken`;
  try {
    await fs.rename(file, taken);
  } catch {
    return undefined;
  }
  try {
    const stat = await fs.lstat(taken);
    if (!stat.isFile() || stat.size > recordByteLimit) return undefined;
    let parsed: unknown;
    try {
      const handle = await fs.open(taken, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW);
      try {
        parsed = JSON.parse(await handle.readFile("utf8"));
      } finally {
        await handle.close();
      }
    } catch {
      parsed = undefined;
    }
    return validRecord(parsed, sessionID, now);
  } finally {
    await fs.unlink(taken).catch(() => undefined);
  }
}

function validRecord(parsed: unknown, sessionID: string, now: number): NextRecord | undefined {
  if (!isNextRecord(parsed) || parsed.sessionID !== sessionID) return undefined;
  const age = now - parsed.at;
  return age >= 0 && age <= adhdNextTtlMs ? parsed : undefined;
}

export type GoRoute = {
  readonly text: string;
  readonly mode: ChatActivationMode;
  readonly kind: NextKind;
  /** True when this answer started a start-work run. */
  readonly started?: boolean;
};

/**
 * Turns a live `go` into the existing re-entry or start path. A paused spine returns through the same
 * resume a `lit continue` takes, running work gets the continue note, and one open plan goes through the typed
 * start-work path. Parked steps are never settled here: only `lit approve` or `lit deny` can, and only
 * `lit cancel` ends the run.
 */
export async function routeGo(input: {
  readonly projectRoot: string;
  readonly sessionID: string;
  readonly text: string;
  readonly memory?: ActivationMemory;
  readonly boundedAuthority?: BoundedAuthorityOptions;
  readonly now?: number;
}): Promise<GoRoute | undefined> {
  if (!detectGoWord(input.text)) return undefined;
  const now = input.now ?? Date.now();
  const stored = await consumeNext(input.projectRoot, input.sessionID, now);
  // The plan lit-plan drafted in this session is its next step too, for the same 2 hours; the newer step wins.
  const draft = waitingDraft(input.projectRoot, input.sessionID);
  const record: NextRecord | undefined = draft !== undefined && now - draft.at <= adhdNextTtlMs && draft.at > (stored?.at ?? 0)
    ? { schema: adhdNextSchema, kind: "plan", target: draft.plan, at: draft.at, sessionID: input.sessionID }
    : stored;
  if (record === undefined) return undefined;
  if (record.kind === "continue") {
    const decision = await decideReentry({
      memory: input.memory ?? createActivationMemory(),
      projectRoot: input.projectRoot,
      sessionID: input.sessionID,
      mode: "lit-task",
      text: "lit continue",
      now
    });
    return decision.kind === "continue" ? { text: decision.text, mode: decision.mode, kind: "continue" } : undefined;
  }
  if (record.kind === "elsewhere") {
    // The brief's step belongs to another session or worktree; go here only says where to act.
    return {
      text: `LitOpenCode: the user answered go to the card of their recent sessions, but its next step is outside this session: ${record.target} Say in one line where to open it; do not start that work here.`,
      mode: "lit-adhd",
      kind: "elsewhere"
    };
  }
  if (record.kind === "work") {
    // The brief saw this session's run active; go re-checks that before it says keep working.
    const state = await createBoundedAuthorityLifecycle(input.projectRoot, input.boundedAuthority).read().catch(() => undefined);
    if (state?.status !== "active" || state.sessionID !== input.sessionID) {
      const why = state === undefined ? "there is no start-work run any more" : state.sessionID !== input.sessionID ? "the start-work run now belongs to another session" : `the start-work run is ${state.status}`;
      return {
        text: `LitOpenCode: the user answered go to the card of their recent sessions, but its step no longer holds: ${why}. Say so in one line and start nothing; \`lit now\` gives a fresh step.`,
        mode: "lit-adhd",
        kind: "elsewhere"
      };
    }
    return {
      text: "LitOpenCode: the user answered go to the brief's next step, which is the running start-work run. Keep working from the checked plan; do not restart it, replan or widen what it may touch. Parked steps, if any, wait for the user's answer at the end of the run.",
      mode: "start-work",
      kind: "work"
    };
  }
  const started = await startTypedWork({
    projectRoot: input.projectRoot,
    sessionID: input.sessionID,
    ...(record.target === "" ? {} : { plan: record.target }),
    ...(input.boundedAuthority === undefined ? {} : { options: input.boundedAuthority })
  });
  // A refused start keeps the step, so the same go works once the reason is gone.
  if (!started.started) await writeNext(input.projectRoot, { kind: record.kind, target: record.target, at: record.at, sessionID: record.sessionID }).catch(() => undefined);
  return { text: `${started.text}\n${startWorkPromptInjection}`, mode: "start-work", kind: "plan", ...(started.started ? { started: true } : {}) };
}

/** `go` with nothing waiting for it: the model shows one line naming the plan to type, and starts nothing. */
async function goHint(projectRoot: string, sessionID: string): Promise<string> {
  const plan = await planToName(projectRoot, sessionID).catch(() => undefined);
  const line = plan === undefined
    ? "LitOpenCode go: no plan is waiting for approval in this session; write one with `lit plan <task>`, then answer its question with `go` or `yes`."
    : `LitOpenCode go: no plan is waiting for approval in this session; type \`start-work ${plan}\` to start it.`;
  return `The user typed \`go\`, but nothing was waiting for it, so LitOpenCode started nothing. Show the user this one line exactly as written and start no work: ${line}`;
}

/** A run the typed answer started becomes the remembered discipline, as a typed /start-work does, so a later lit continue speaks for the run and not for the plan. */
async function rememberStartedRun(projectRoot: string, sessionID: string, memory: ActivationMemory | undefined): Promise<void> {
  if (memory === undefined) return;
  await recordActivation({ memory, projectRoot, sessionID, mode: "start-work" });
}

export type TypedPromptReply = {
  readonly text: string;
  readonly mode: ChatActivationMode;
  readonly kind: "approve" | "deny" | "clear" | "cancel" | "goal" | NextKind;
  readonly continued: boolean;
  /** Set when the user's `yes` armed a goal condition; OpenCode 2 sets it as its native `/goal`. */
  readonly goalCondition?: string;
  /** Set when that goal belongs to a lit-loop run rather than a start-work plan. */
  readonly goalRoute?: "lit-loop";
  /** True when this answer started a start-work run; the callers then drop the session's skill plan. */
  readonly started?: boolean;
  /** Set when `lit cancel` closed a run another session owned; OpenCode 2 clears that session's native goal too. */
  readonly cancelledOwner?: string;
};

// The last reply text per session, so a `yes` to the model's own question is not read as one to a goal question.
const lastReplies = new Map<string, string>();

export function noteReplyText(sessionID: string, text: string): void {
  lastReplies.delete(sessionID);
  lastReplies.set(sessionID, text);
  if (lastReplies.size > 64) lastReplies.delete(lastReplies.keys().next().value as string);
}

/** True when the last reply ended on a question and did not show the goal question itself. */
function askedSomethingElse(sessionID: string): boolean {
  const reply = lastReplies.get(sessionID)?.trim() ?? "";
  return /[?？]["'*_)\]]*$/u.test(reply) && !/\/goal\b|\(yes \/ /u.test(reply);
}

/**
 * The whole-prompt typed words of a ROOT user session: `lit cancel`, `lit approve`, `lit deny`, `lit clear` and a live
 * `go`. Callers pass only prompts that came from the user in a root session; anything else never reaches here.
 */
export async function typedPromptReply(
  projectRoot: string,
  sessionID: string,
  text: string,
  memory: ActivationMemory | undefined,
  boundedAuthority: BoundedAuthorityOptions | undefined,
  messageID?: string,
  directory?: string,
  goalHost: "advisory" | "native" = "advisory"
): Promise<TypedPromptReply | undefined> {
  // The plan-approval answer. `yes` starts the plan's start-work run through the same typed start path as
  // `go` and `start-work <plan>` (same grants), then arms the goal; a refused start arms nothing.
  // A plan drafted after that question replaced the plan it asked about.
  const question = liveConsent(projectRoot, sessionID);
  const live = question !== undefined && question.kind !== "loop" && (waitingDraft(projectRoot, sessionID)?.at ?? 0) > Date.parse(question.askedAt) ? undefined : question;
  if (live?.kind === "loop") {
    // The lit-loop goal question: `yes` arms its goal and starts nothing; `no` and any other prompt drop it.
    const consent = askedSomethingElse(sessionID) ? undefined : answerConsent(projectRoot, sessionID, text, goalHost === "advisory");
    if (consent === undefined) dropLoopConsent(projectRoot, sessionID);
    else {
      const mode = memory?.active(sessionID) === "lit-task" ? "lit-task" : "lit-loop";
      const first = consent.answer === "no"
        ? `The user answered no to the lit-loop goal question, so no goal is set. Make the first line of your reply exactly \`${consent.line}\`, then go on with the lit-loop work.`
        : consent.intent === undefined
          ? `The goal could not be armed. Make the first line of your reply exactly \`${consent.line}\`, then go on with the lit-loop work.`
          : `The user approved the lit-loop goal with yes. Make the first line of your reply exactly \`${consent.line}\`, then go on with the lit-loop work. Do not run /goal yourself.`;
      return {
        text: first,
        mode,
        kind: "goal",
        continued: true,
        ...(consent.intent === undefined || goalHost !== "native" ? {} : { goalCondition: consent.intent.condition, goalRoute: "lit-loop" as const })
      };
    }
  }
  // A whole-prompt `go` answers this session's plan question as `yes` does (same record, same 2 hours); it
  // never answers a lit-loop goal question, and it never arms an offered goal (that takes `yes goal`).
  const goAnswersPlan = detectGoWord(text) && live !== undefined && live.kind !== "loop" && live.plan !== null;
  const answerText = goAnswersPlan ? "yes" : text;
  const word = consentAnswer(answerText);
  const asked = word === undefined || live === undefined || live.kind === "loop" || !answersConsent(live, word) ? undefined : live;
  if (asked !== undefined && asked.plan !== null) {
    // `yes` and `yes goal` both start the work; only `yes goal` (or `yes` to a `goal: native` plan) arms the goal.
    const start = word === "yes" || word === "yes goal"
      ? await startTypedWork({
          projectRoot,
          sessionID,
          plan: asked.plan,
          answersQuestion: true,
          ...(boundedAuthority === undefined ? {} : { options: boundedAuthority }),
          ...(asked.grantDigest === undefined ? {} : { consentDigest: asked.grantDigest })
        })
      : undefined;
    const consent = answerConsent(projectRoot, sessionID, answerText, goalHost === "advisory", Date.now(), start);
    if (consent !== undefined) {
      const started = start?.started === true;
      if (started) await rememberStartedRun(projectRoot, sessionID, memory);
      // The saved-plan step a later go would read is spent by this start too.
      if (started && goAnswersPlan) await consumeNext(projectRoot, sessionID, Date.now());
      return {
        text: started ? `${start.text}\n${consent.line}\n${startWorkPromptInjection}` : consent.line,
        mode: "start-work",
        kind: "goal",
        continued: false,
        ...(started ? { started: true } : {}),
        ...(consent.intent === undefined || goalHost !== "native" ? {} : { goalCondition: consent.intent.condition })
      };
    }
  }
  if (typedCancel(text)) {
    updateIntent(projectRoot, sessionID, { closed: "cancelled" });
    const reply = await cancelTypedWorkResult({
      projectRoot,
      sessionID,
      messageID: messageID ?? `unkeyed-${Date.now()}`,
      ...(directory === undefined ? {} : { directory }),
      ...(boundedAuthority === undefined ? {} : { options: boundedAuthority })
    });
    return {
      text: reply.text,
      mode: "start-work",
      kind: "cancel",
      continued: false,
      ...(reply.closed === undefined || reply.closed.ownerSessionID === sessionID ? {} : { cancelledOwner: reply.closed.ownerSessionID })
    };
  }
  const verdict = boundaryVerdict(text);
  if (verdict !== undefined) {
    const reply = await answerBoundary({ projectRoot, sessionID, verdict, ...(boundedAuthority === undefined ? {} : { options: boundedAuthority }) });
    return { text: reply, mode: "start-work", kind: verdict, continued: false };
  }
  // The autopilot answers `lit approve x` while this session owns a run; reaching here means it does not.
  if (typedApproveX(text)) return { text: noRunAnswerLine("approve x"), mode: "start-work", kind: "approve", continued: false };
  if (typedClear(text)) return { text: noRunAnswerLine("clear"), mode: "start-work", kind: "clear", continued: false };
  const go = await routeGo({
    projectRoot,
    sessionID,
    text,
    ...(memory === undefined ? {} : { memory }),
    ...(boundedAuthority === undefined ? {} : { boundedAuthority })
  });
  if (go?.started === true) await rememberStartedRun(projectRoot, sessionID, memory);
  if (go === undefined && detectGoWord(text)) return { text: await goHint(projectRoot, sessionID), mode: "start-work", kind: "elsewhere", continued: false };
  return go === undefined ? undefined : { text: go.text, mode: go.mode, kind: go.kind, continued: go.kind !== "plan" && go.kind !== "elsewhere", ...(go.started === true ? { started: true } : {}) };
}
