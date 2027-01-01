import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import {
  LifecycleConflictError,
  LifecycleSafetyError,
  createBoundedAuthorityLifecycle,
  type BoundedAuthorityOptions,
  type BoundedAuthorityState
} from "./bounded-authority.ts";
import { clearParkedForCancel, createAutopilot } from "./autopilot.ts";
import { resolveLatestDurablePlan } from "./durable-plan.ts";
import { dropPlanConsent, updateIntent } from "./goal-pipeline.ts";
import { currentPlanPath, draftDirectory, promoteDraft, readSessionDraft, replacedDrafts } from "./plan-draft-save.ts";
import { lanesAtWork } from "./open-lanes.ts";
import { parseScopeRoots } from "./plan-scope-roots.ts";
import { agoText, lastRunActivity, otherSessionLine, staleRunMs } from "./run-activity.ts";
import { createRuntimePaths } from "./state.ts";

// Typed start-work: the user's own typed `start-work [plan]`, `/start-work [plan]`, `lit approve`,
// `lit deny` and `lit cancel` drive the schema-3 bounded-authority lifecycle without a pasted JSON
// directive. The grants stay what the strict `start-work init {json}` path would need for an ordinary run:
// read, write and execute under the worktree root. A step outside them is parked while the run keeps
// going; approve and deny settle the parked queue and are optional, and cancel ends the run from any
// window of the project. Commit, push, publish, release, version-bump, host-config and destructive
// actions are still refused by the lifecycle itself, so nothing here can grant them.

export type TypedStartResult = {
  readonly started: boolean;
  readonly text: string;
  /** True when no plan resolved: the ordinary start-work activation says what it always said, with no extra sentence. */
  readonly quiet?: boolean;
  /** True when this session's own run was already open: the same plan goes on. */
  readonly resumed?: boolean;
  /** The plan file that started or goes on. */
  readonly plan?: string;
};

const planFile = /^[\w./@ -]{1,240}\.md$/u;
/** One word that can be a plan's name, `.md` left off; the lifecycle's own words are not. */
const planName = /^(?!(?:init|resume|cancel|complete|status)$)[\w@][\w./@-]{0,240}$/u;
const openRow = /^- \[ \] \d+\./mu;
const openAnyRow = /^- \[ \] F?\d+\./mu;
const planDirectories = ["plans", path.join(".litopencode", "plans"), draftDirectory];

/** Plan argument of a typed start-work prompt: undefined when the prompt is not one, "" for a bare one. */
export function typedStartArgument(text: string): string | undefined {
  const match = /^(?:\/)?(?:start-work|lit\s+start\s+work)(?:\s+(\S[^\r\n]*))?[.!?]*$/iu.exec(text.trim());
  if (match === null) return undefined;
  const argument = (match[1] ?? "").trim();
  if (argument === "" || planFile.test(argument)) return argument;
  const name = argument.replace(/[.!?]+$/u, "");
  return planName.test(name) ? name : undefined;
}

/** The sentence that opens a typed start-work: the user's typed command is the approval, so the first open row starts now. */
export const typedStartApproval = "Typing `/start-work <plan>` is the user's approval of that plan. Start its first open row now; do not ask for approval.";

/** The plans with an open row, drafts included; a draft that a later one of its session replaced is not one. */
export async function openPlans(projectRoot: string): Promise<string[]> {
  const replaced = replacedDrafts(projectRoot);
  const open: string[] = [];
  for (const directory of planDirectories) {
    let names: string[];
    try {
      names = await fs.readdir(path.join(projectRoot, directory));
    } catch {
      continue;
    }
    for (const name of names.filter((entry) => entry.endsWith(".md"))) {
      const file = path.join(projectRoot, directory, name);
      const stat = await fs.lstat(file).catch(() => undefined);
      if (stat === undefined || !stat.isFile() || stat.size > 256 * 1024) continue;
      if (!replaced.has(path.join(directory, name)) && openRow.test(await fs.readFile(file, "utf8"))) open.push(path.join(directory, name));
    }
  }
  return open;
}

type DatedPlan = { readonly plan: string; readonly at: number };

async function hasOpenRow(projectRoot: string, plan: string): Promise<boolean> {
  const file = path.resolve(projectRoot, plan);
  const stat = await fs.lstat(file).catch(() => undefined);
  return stat?.isFile() === true && stat.size <= 256 * 1024 && openAnyRow.test(await fs.readFile(file, "utf8"));
}

async function newestSavedPlan(projectRoot: string): Promise<DatedPlan | undefined> {
  const saved = await resolveLatestDurablePlan(projectRoot).catch(() => undefined);
  if (saved === undefined) return undefined;
  const header = (await fs.readFile(saved.absolutePath, "utf8").catch(() => "")).split("\n", 1)[0];
  return { plan: saved.relativePath, at: Date.parse(/"savedAt":"([^"]+)"/u.exec(header)?.[1] ?? "") || 0 };
}

/** The run's plan relative to the project; the run records real paths, the project root can be a link. */
async function runPlanPath(projectRoot: string, state: BoundedAuthorityState): Promise<string> {
  return path.relative(await fs.realpath(projectRoot), state.plan.path);
}

/**
 * True for an open run with nothing left: every row of its plan is ticked, no step waits for an answer, no lane of the run
 * is still at work and its own Done-when check has no recorded result other than a pass (failed, timed out, refused, unpinned). A run held open on its check is still live.
 */
async function leftOpenAfterLastRow(projectRoot: string, state: BoundedAuthorityState): Promise<boolean> {
  if (state.status !== "active" || state.parkedBoundaries.length > 0) return false;
  try {
    const plan = await fs.readFile(state.plan.path, "utf8");
    const parking = JSON.parse(await fs.readFile(path.join(createRuntimePaths(projectRoot).litLoopDir, "autopilot.json"), "utf8")) as { workId?: unknown; parked?: unknown; check?: { status?: unknown } | null };
    if ((parking.check !== null && parking.check !== undefined && parking.check.status !== "pass") || lanesAtWork(projectRoot, state.sessionID) > 0) return false;
    return /^- \[[xX]\] /mu.test(plan) && !/^\s*- \[ \] /mu.test(plan) && parking.workId === state.workId && Array.isArray(parking.parked) && parking.parked.length === 0;
  } catch { // no-excuse-ok: catch -- a run whose files cannot be read is not known to be finished.
    return false;
  }
}

/** The plan of the last run, dated by its start. A ticked row ends a saved plan's digest, so the run record finds it. */
async function lastRunPlan(projectRoot: string): Promise<DatedPlan | undefined> {
  const state = await createBoundedAuthorityLifecycle(projectRoot).read().catch(() => undefined);
  return state === undefined ? undefined : { plan: await runPlanPath(projectRoot, state), at: Date.parse(state.createdAt) || 0 };
}

/** The newest of this session's draft, the newest saved plan and the last run's plan while they have open rows. */
export async function latestKnownPlan(projectRoot: string, sessionID: string): Promise<DatedPlan | undefined> {
  const draft = readSessionDraft(projectRoot, sessionID);
  const run = await lastRunPlan(projectRoot);
  const known = [
    ...(draft === undefined ? [] : [{ plan: currentPlanPath(projectRoot, draft.plan), at: draft.at }]),
    ...(run === undefined ? [] : [run])
  ];
  const open: DatedPlan[] = [];
  for (const entry of known) if (await hasOpenRow(projectRoot, entry.plan)) open.push(entry);
  const saved = await newestSavedPlan(projectRoot);
  return [...open, ...(saved === undefined ? [] : [saved])].sort((left, right) => right.at - left.at)[0];
}

async function changedAt(projectRoot: string, plan: string): Promise<number> {
  return (await fs.stat(path.join(projectRoot, plan)).catch(() => undefined))?.mtimeMs ?? 0;
}

/** This session's draft that no run has started yet. */
export function waitingDraft(projectRoot: string, sessionID: string): DatedPlan | undefined {
  const draft = readSessionDraft(projectRoot, sessionID);
  return draft !== undefined && draft.started !== true && existsSync(path.join(projectRoot, draft.plan)) ? draft : undefined;
}

/**
 * The plans a typed name stands for: the file itself, else the open plans and the running one with that file name, `.md` and
 * the date in front left out. A full file name wins over one without its date.
 */
async function plansNamed(projectRoot: string, typed: string, running: string | undefined): Promise<readonly string[]> {
  for (const file of [typed, `${typed}.md`]) {
    const plan = currentPlanPath(projectRoot, file);
    if (plan.endsWith(".md") && existsSync(path.resolve(projectRoot, plan))) return [plan];
  }
  if (path.basename(typed) !== typed) return [];
  const name = typed.replace(/\.md$/u, "");
  const plans = [...new Set([...(running === undefined ? [] : [running]), ...(await openPlans(projectRoot))])];
  const stem = (plan: string): string => path.basename(plan, ".md");
  const exact = plans.filter((plan) => stem(plan) === name);
  return exact.length > 0 ? exact : plans.filter((plan) => stem(plan).replace(/^\d{4}-\d{2}-\d{2}-/u, "") === name);
}

/** The plan to start, plus a newer draft of another session that was left alone. */
async function resolvePlan(projectRoot: string, sessionID: string, explicit: string | undefined): Promise<{ readonly plan?: string; readonly passed?: string; readonly open: readonly string[] }> {
  if (explicit !== undefined && explicit !== "") return { plan: currentPlanPath(projectRoot, explicit), open: [] };
  const open = await openPlans(projectRoot);
  const known = await latestKnownPlan(projectRoot, sessionID);
  if (known === undefined) return { ...(open.length === 1 ? { plan: open[0] } : {}), open };
  for (const plan of open) {
    if (plan !== known.plan && path.dirname(plan) === draftDirectory && (await changedAt(projectRoot, plan)) > known.at) return { plan: known.plan, passed: plan, open };
  }
  return { plan: known.plan, open };
}

/** The plan a `go` with nothing waiting names: the one a bare start-work picks, else the most recently changed plan with an open row. */
export async function planToName(projectRoot: string, sessionID: string): Promise<string | undefined> {
  const known = await latestKnownPlan(projectRoot, sessionID);
  if (known !== undefined) return known.plan;
  const open = await openPlans(projectRoot);
  const dated = await Promise.all(open.map(async (plan) => ({ plan, at: await changedAt(projectRoot, plan) })));
  return dated.sort((a, b) => b.at - a.at)[0]?.plan;
}

/** The plan's own `Scope roots:` lines, granted at start so the run never pauses for a folder the plan named. */
async function planScopeGrants(projectRoot: string, plan: string): Promise<Array<{ action: string; root: string }>> {
  const file = path.resolve(projectRoot, plan);
  const stat = await fs.lstat(file).catch(() => undefined);
  if (stat === undefined || !stat.isFile() || stat.size > 256 * 1024) return [];
  const text = await fs.readFile(file, "utf8");
  return parseScopeRoots(text, projectRoot).flatMap((scope) => scope.actions.map((action) => ({ action, root: scope.root })));
}

async function currentState(lifecycle: ReturnType<typeof createBoundedAuthorityLifecycle>): Promise<BoundedAuthorityState | undefined> {
  try {
    return await lifecycle.read();
  } catch (error) {
    if (error instanceof LifecycleConflictError) return undefined;
    throw error;
  }
}

function receipt(state: BoundedAuthorityState): string {
  return `<bounded-authority-lifecycle>\n${JSON.stringify({
    schemaVersion: 3,
    kind: "bounded-authority-lifecycle",
    workId: state.workId,
    revision: state.revision,
    status: state.status,
    pendingBoundary: null,
    parked: state.parkedBoundaries.length
  })}\n</bounded-authority-lifecycle>`;
}

/**
 * Starts a bounded run for the typed prompt: resolves the plan (named, else the newest of this session's draft, the
 * saved plan and the last run's plan, else the only open plan), moves a draft to `.litopencode/plans/`, then calls lifecycle init on the user's behalf. Any refusal returns started:false with a
 * sentence; the caller then runs the ordinary start-work activation so the old behaviour stays the fallback.
 */
export async function startTypedWork(input: {
  readonly projectRoot: string;
  readonly sessionID: string;
  readonly plan?: string;
  readonly options?: BoundedAuthorityOptions;
  /** The plan's grant-line digest when the approval question was asked; absent for a start without one. */
  readonly consentDigest?: string;
  /** True when this start is the answer to the open plan question, which the caller then settles. */
  readonly answersQuestion?: boolean;
}): Promise<TypedStartResult> {
  const lifecycle = createBoundedAuthorityLifecycle(input.projectRoot, input.options);
  try {
    let state = await currentState(lifecycle);
    const running = state?.status === "active" && state.sessionID === input.sessionID ? await runPlanPath(input.projectRoot, state) : undefined;
    const found = input.plan === undefined || input.plan === "" ? undefined : await plansNamed(input.projectRoot, input.plan, running);
    if (found !== undefined && found.length !== 1) {
      const open = found.length > 0 ? [] : await openPlans(input.projectRoot);
      const which = found.length > 0 ? `more than one open plan is named ${input.plan}: ${found.join(", ")}.` : `no plan with an open row is named ${input.plan}.${open.length === 0 ? "" : ` These plans have open rows: ${open.join(", ")}.`}`;
      return { started: false, text: `LitOpenCode: ${which} Nothing was started. Ask the user which plan they mean, or tell them to type /start-work <plan>.` };
    }
    const explicit = found?.[0];
    const named = explicit === undefined ? undefined : path.normalize(explicit);
    // A run whose rows are all ticked but that never closed gives way to the next plan.
    // The finished run is not closed here: it is handed to the init below, which ends it inside its own lock once the new plan passed every check of the start.
    const finished = state !== undefined && (await leftOpenAfterLastRow(input.projectRoot, state));
    const next = finished ? (await resolvePlan(input.projectRoot, input.sessionID, explicit)).plan : undefined;
    let replaces: { readonly workId: string; readonly revision: number; readonly plan: string } | undefined;
    if (finished && state !== undefined && next !== undefined && next !== (await runPlanPath(input.projectRoot, state))) {
      replaces = { workId: state.workId, revision: state.revision, plan: await runPlanPath(input.projectRoot, state) };
    } else if (state !== undefined && running !== undefined && (named === undefined || named === running)) {
      const draft = waitingDraft(input.projectRoot, input.sessionID);
      if (named === undefined && draft !== undefined && draft.plan !== running && draft.at > Date.parse(state.createdAt)) {
        return { started: false, text: `LitOpenCode: a start-work run is already active in this workspace on ${running}, so the newer draft ${draft.plan} was not started. Tell the user: type lit cancel to end that run, then /start-work to start the draft.` };
      }
      return {
        started: false,
        resumed: true,
        plan: running,
        text: `Plan to work: ${running}\n${receipt(state)}\nLitOpenCode: the start-work run on ${running} is already active and goes on. Continue with its first open row; do not ask for approval.`
      };
    }
    const resolved = await resolvePlan(input.projectRoot, input.sessionID, explicit);
    if (resolved.plan === undefined) {
      const text = "LitOpenCode: no approved plan was found to start. Name one, for example start-work plans/my-plan.md, or approve a plan with lit-plan first.";
      if (resolved.open.length < 2) return { started: false, quiet: true, text };
      return { started: false, text: `${text} These plans have open rows: ${resolved.open.join(", ")}. Ask the user which one, or tell them to type /start-work <plan>.` };
    }
    let tookOver = "";
    if (replaces === undefined && state !== undefined && state.status !== "cancelled" && state.status !== "completed" && state.status !== "ended") {
      if (state.sessionID === input.sessionID) {
        return {
          started: false,
          text: `LitOpenCode: a start-work run is already ${state.status} in this workspace. Continue it or let it finish before starting another.`
        };
      }
      // Another session's run: taken over only once it has been idle for 2 hours (S15); a live one never is.
      const idle = (input.options?.now?.().getTime() ?? Date.now()) - lastRunActivity(input.projectRoot, state);
      if (idle < staleRunMs) return { started: false, text: otherSessionLine(idle) };
      state = (await lifecycle.end({ schemaVersion: 3, requestId: `takeover-${randomUUID()}`, workId: state.workId, sessionID: state.sessionID, expectedRevision: state.revision, trustedUser: true })).state;
      tookOver = `Took over the start-work run of another session, idle for ${agoText(idle)}; its run was ended and this session owns the new one.\n`;
    }
    const plan = promoteDraft(input.projectRoot, input.sessionID, resolved.plan);
    const started = await lifecycle.init({
      schemaVersion: 3,
      requestId: `typed-start-${randomUUID()}`,
      sessionID: input.sessionID,
      trustedUser: true,
      expectedRevision: state?.revision ?? 0,
      planPath: plan,
      worktree: null,
      authorized: true,
      authority: [
        { action: "read", root: "." },
        { action: "write", root: "." },
        { action: "execute", root: "." },
        ...(await planScopeGrants(input.projectRoot, plan))
      ],
      ...(replaces === undefined ? {} : { replacesFinished: { workId: replaces.workId, revision: replaces.revision } })
    });
    const finishedNote = replaces === undefined ? "" : `The earlier start-work run on ${replaces.plan} was recorded as finished. Its Done when check was not run at that moment.\n`;
    if (input.answersQuestion !== true) dropPlanConsent(input.projectRoot, input.sessionID);
    // The user typed this start, so an unset `autonomy` setting means zero-touch (given a snapshot).
    const driver = createAutopilot(input.projectRoot, input.options);
    const autopilot = await driver.attach(input.sessionID, input.consentDigest, { userInvoked: true });
    const refusal = (await driver.isZeroTouch(input.sessionID))
      ? "A commit outside a run charter, a push, tag, publish, release or version step is refused and listed in the end report: make the shell call if a row needs it, then go on with the next row."
      : "A commit outside a run charter, a push, tag, publish, release or version step is the user's to approve: make the shell call and the guard parks it, then go on with the next row.";
    const passed = resolved.passed === undefined ? "" : ` A newer draft of another session, ${resolved.passed}, was left alone; /start-work ${resolved.passed} starts it.`;
    return {
      started: true,
      plan,
      text: `${tookOver}${finishedNote}${typedStartApproval}\nPlan to work: ${plan}\n${receipt(started.state)}\nLitOpenCode: start-work began from ${plan}. It may read, write and run commands under this workspace. ${refusal}${passed}${autopilot === undefined ? "" : `\n${autopilot}`}`
    };
  } catch (error) {
    if (error instanceof LifecycleConflictError || error instanceof LifecycleSafetyError) {
      return { started: false, text: `LitOpenCode: start-work was not started (${error.message}).` };
    }
    throw error;
  }
}

export type BoundaryVerdict = "approve" | "deny";

/** `lit approve` / `lit deny` as the whole prompt; both settle the whole parked queue. */
export function boundaryVerdict(text: string): BoundaryVerdict | undefined {
  const match = /^lit\s+(approve|deny)[.!?]*$/iu.exec(text.trim());
  return match === null ? undefined : (match[1].toLowerCase() as BoundaryVerdict);
}

/**
 * The one line for an answer word that found no run of this session to answer: nothing ran, nothing was cleared,
 * and no run starts (only `go` or `yes` to a plan question starts one).
 */
export function noRunAnswerLine(word: "approve" | "approve x" | "deny" | "clear"): string {
  return word === "deny" || word === "clear"
    ? `LitOpenCode start-work: no run is open in this session, so \`lit ${word}\` cleared 0 parked steps.`
    : `LitOpenCode start-work: no run is open in this session, so \`lit ${word}\` ran nothing: nothing is parked.`;
}

/** `lit approve x` (or `lit 승인 x`) as the whole prompt, the form the autopilot answers when a run is open. */
export function typedApproveX(text: string): boolean {
  return /^lit\s+(?:approve|승인)\s+x[.!?]*$/iu.test(text.trim());
}

/** `lit clear` (or `lit 비우기`) as the whole prompt: empties a run's inbox without refusing anything. */
export function typedClear(text: string): boolean {
  return /^lit\s+(?:clear|비우기)[.!?]*$/iu.test(text.trim());
}

const describe = (entry: { readonly action: string; readonly root: string }): string => `${entry.action} on ${entry.root}`;

/**
 * Settles the parked steps of the run this session owns, all at once. Approve grants each of them (up to
 * the grant cap; the rest stay parked) and deny refuses each of them for the rest of the run. The run keeps
 * going either way; only `lit cancel` ends it. Anything else is a sentence and no change.
 */
export async function answerBoundary(input: {
  readonly projectRoot: string;
  readonly sessionID: string;
  readonly verdict: BoundaryVerdict;
  readonly options?: BoundedAuthorityOptions;
}): Promise<string> {
  const lifecycle = createBoundedAuthorityLifecycle(input.projectRoot, input.options);
  const state = await currentState(lifecycle).catch(() => undefined);
  if (state === undefined || (state.status !== "active" && state.status !== "paused")) return noRunAnswerLine(input.verdict);
  if (state.parkedBoundaries.length === 0) {
    return input.verdict === "deny"
      ? "LitOpenCode start-work: nothing is parked, so `lit deny` cleared 0 parked steps."
      : "LitOpenCode start-work: nothing is parked, so `lit approve` ran nothing.";
  }
  if (state.sessionID !== input.sessionID) {
    return "LitOpenCode: the parked steps belong to a run owned by another session; answer them there. Nothing changed.";
  }
  try {
    const result = await lifecycle.settleParked({
      schemaVersion: 3,
      requestId: `typed-${input.verdict}-${randomUUID()}`,
      workId: state.workId,
      sessionID: input.sessionID,
      trustedUser: true,
      verdict: input.verdict
    });
    const listed = result.settled.map(describe).join("; ");
    if (input.verdict === "deny") {
      return `${receipt(result.state)}\nLitOpenCode: refused ${result.settled.length} parked step${result.settled.length === 1 ? "" : "s"} (${listed}); the run keeps going without them.`;
    }
    const extra = [
      result.remaining.length > 0 ? ` ${result.remaining.length} stayed parked because the run already holds the most grants it can (${result.remaining.map(describe).join("; ")}).` : "",
      result.dropped.length > 0 ? ` ${result.dropped.length} were dropped because the path is gone or is a link (${result.dropped.map(describe).join("; ")}).` : ""
    ].join("");
    return `${receipt(result.state)}\nLitOpenCode: approved ${listed}. The run continues; only those steps were granted and nothing else was widened.${extra}`;
  } catch (error) {
    if (error instanceof LifecycleConflictError || error instanceof LifecycleSafetyError) {
      return `LitOpenCode: the answer was not applied (${error.message}). Nothing changed.`;
    }
    throw error;
  }
}

/** `lit cancel` / `lit 취소` as the whole prompt, spaces or tabs between the words. */
export function typedCancel(text: string): boolean {
  if (typeof text !== "string" || text.length > 512) return false;
  return /^lit[ \t]+(?:cancel|취소)[.!?]*$/iu.test(text.trim());
}

function lifecycleFileAt(root: string): string {
  return path.join(root, ".litopencode", "litgoal", "lit-loop", "work-schema-3.json");
}

/** The run's status, or "unreadable" when the run file exists but cannot be parsed (the guards then refuse every call). */
async function lifecycleStatusAt(root: string): Promise<string | undefined> {
  let raw: string;
  try {
    raw = await fs.readFile(lifecycleFileAt(root), "utf8");
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "ENOENT" ? undefined : "unreadable";
  }
  try {
    const status = (JSON.parse(raw) as { status?: unknown }).status;
    return typeof status === "string" ? status : "unreadable";
  } catch {
    return "unreadable";
  }
}

/** The main checkout of a linked worktree: `.git` is a file naming the gitdir, whose commondir is the shared one. */
async function mainCheckoutOf(root: string): Promise<string | undefined> {
  const dotGit = path.join(root, ".git");
  const stat = await fs.lstat(dotGit).catch(() => undefined);
  if (stat === undefined || !stat.isFile() || stat.size > 4096) return undefined;
  const match = /^gitdir:\s*(.+)$/mu.exec(await fs.readFile(dotGit, "utf8"));
  if (match === null) return undefined;
  const gitdir = path.resolve(root, match[1].trim());
  const commonText = await fs.readFile(path.join(gitdir, "commondir"), "utf8").catch(() => undefined);
  if (commonText === undefined) return undefined;
  const common = path.resolve(gitdir, commonText.trim());
  const commonStat = await fs.lstat(common).catch(() => undefined);
  if (commonStat === undefined || commonStat.isSymbolicLink() || !commonStat.isDirectory()) return undefined;
  return path.dirname(common);
}

/** The folders above `start`, nearest first, up to the filesystem root. */
function ancestorsOf(start: string): string[] {
  const out: string[] = [];
  for (let dir = start; path.dirname(dir) !== dir; ) {
    dir = path.dirname(dir);
    out.push(dir);
  }
  return out;
}

/** Where a cancel looks first: the plugin's project root, the host directory, then the main checkout of a linked worktree. */
export async function cancelRoots(projectRoot: string, directory?: string): Promise<string[]> {
  const roots = [path.resolve(projectRoot)];
  if (directory !== undefined && directory.trim() !== "" && path.resolve(directory) !== roots[0]) roots.push(path.resolve(directory));
  const main = await mainCheckoutOf(roots[0]);
  if (main !== undefined && !roots.includes(main)) roots.push(main);
  return roots;
}

/** A cancel waits on a lock only while its holder is alive: a lock older than this whose holder died is taken over. */
const cancelStaleLockMs = 1_000;

export type TypedCancelResult = {
  readonly text: string;
  /** The session that owned the run the cancel closed, and the folder that held it. */
  readonly closed?: { readonly ownerSessionID: string; readonly root: string };
};

/** Ends the project's start-work run from the user's own typed `lit cancel`, in whichever window they typed it. */
export async function cancelTypedWork(input: {
  readonly projectRoot: string;
  readonly sessionID: string;
  readonly messageID: string;
  readonly directory?: string;
  readonly options?: BoundedAuthorityOptions;
}): Promise<string> {
  return (await cancelTypedWorkResult(input)).text;
}

/**
 * The cancel itself: finds the run (see cancelRoots), closes it, which lifts the guard, empties its inbox, closes the
 * goal LitOpenCode armed for its owner, and says in one line what it closed or where it looked.
 */
export async function cancelTypedWorkResult(input: {
  readonly projectRoot: string;
  readonly sessionID: string;
  readonly messageID: string;
  readonly directory?: string;
  readonly options?: BoundedAuthorityOptions;
}): Promise<TypedCancelResult> {
  const options: BoundedAuthorityOptions = { ...input.options, staleLockMs: Math.min(input.options?.staleLockMs ?? cancelStaleLockMs, cancelStaleLockMs) };
  try {
    const own = await cancelRoots(input.projectRoot, input.directory);
    // Then every folder above them, so a window opened in a nested checkout still finds the run of the project
    // around it. A folder above is searched for a live run only; a damaged run file there is left as it is.
    const above = own.flatMap(ancestorsOf).filter((dir, index, all) => !own.includes(dir) && all.indexOf(dir) === index);
    const roots = [...own, ...above];
    let target: string | undefined;
    for (const root of roots) {
      let status = await lifecycleStatusAt(root);
      if (status === "unreadable" && !own.includes(root)) continue;
      // A file with a string status can still fail the schema; the guards then refuse every call, so it counts as
      // unreadable. Only a safety (schema) error counts: a busy lock keeps the file and gets the retry line below.
      if (status === "active" || status === "paused") {
        const invalid = await createBoundedAuthorityLifecycle(root, options).read().then(() => false, (error: unknown) => error instanceof LifecycleSafetyError);
        if (invalid) status = "unreadable";
      }
      if (status === "unreadable") {
        // The user's typed cancel is the way out of a damaged run: the file is kept beside, and no run is left.
        const aside = `${lifecycleFileAt(root)}.unreadable-${Date.now()}`;
        await fs.rename(lifecycleFileAt(root), aside);
        return { text: `LitOpenCode: the start-work run state could not be read, so the run is over and its file was moved aside to ${path.relative(root, aside)}. Stop its work and reply in one line that it was cancelled.` };
      }
      if (status === "active" || status === "paused") {
        target = root;
        break;
      }
    }
    const nothing = `LitOpenCode: no start-work run is active here (looked in ${own.join(" and ")} and the folders above it), so lit cancel changed nothing. Show the user that one line and start no work.`;
    if (target === undefined) return { text: nothing };
    const lifecycle = createBoundedAuthorityLifecycle(target, options);
    const result = await lifecycle.userCancel({ schemaVersion: 3, requestId: `typed-cancel-${input.messageID}`, sessionID: input.sessionID, trustedUser: true });
    if (result.outcome === "nothing" || result.state === undefined) return { text: nothing };
    const cleared = await clearParkedForCancel(target, result.state.workId).catch(() => 0);
    updateIntent(target, result.state.sessionID, { closed: "cancelled" });
    const plan = path.relative(target, result.state.plan.path) || result.state.plan.path;
    const line = `LitOpenCode start-work cancelled the run on ${plan}: its guard is off and ${cleared === 1 ? "1 parked step was" : `${cleared} parked steps were`} cleared, none ran.`;
    return {
      text: `${receipt(result.state)}\nLitOpenCode: the user cancelled the start-work run on ${plan}. It is over: stop its work, emit no progress fence, and reply with this one line as written: ${line}`,
      closed: { ownerSessionID: result.state.sessionID, root: target }
    };
  } catch (error) {
    if (error instanceof LifecycleConflictError && /lock timed out/u.test(error.message)) {
      return { text: "LitOpenCode: the run is busy writing its state; send lit cancel again." };
    }
    const name = error instanceof Error ? error.name : "Error";
    return { text: `LitOpenCode: the cancel was not applied (${name}). Nothing changed.` };
  }
}

/** The one-line notice for a session whose run another window cancelled; read once. */
export async function takeCancelNotice(projectRoot: string, sessionID: string): Promise<string | undefined> {
  try {
    const notice = await createBoundedAuthorityLifecycle(projectRoot).consumeCancelNotice(sessionID);
    if (notice === undefined) return undefined;
    const plan = path.relative(projectRoot, notice.plan) || notice.plan;
    return `LitOpenCode: the user cancelled the start-work run on ${plan} from another window. It is over. Stop its plan work and emit no litopencode-progress fence; tell the user in one line.`;
  } catch {
    return undefined;
  }
}
