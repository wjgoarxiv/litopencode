// Q08: a finished plan reply never lives only in chat. A turn plans when its agent is lit-plan or the session's
// workflow is lit-plan on any agent (`lit plan ...`, `/lit-plan`, a follow-up), and it changed no code. At its end
// the plan file the model wrote itself counts as the session's plan; without one LitOpenCode
// writes the reply itself as a draft under .litopencode/plans/drafts/<date>-<slug>.md (apart from saved plans) when it
// holds at least one `- [ ] N.` task row and no interview question (`Q1. ...?`). The draft approves nothing: the
// user's typed /start-work does, and it moves the draft to .litopencode/plans/, where the run ticks it. Which draft
// belongs to which session is kept in .litopencode/plan-drafts/<session>.json, so it survives a restart. An existing
// draft with other text is never overwritten; the new one gets a numbered name. Saving a draft also asks the plan
// question, so a whole-prompt `yes` starts it; the question lasts until the session's next reply that shows no plan.
import fs from "node:fs";
import path from "node:path";
import { dropPlanConsent, proposeGoal } from "./goal-pipeline.ts";
import { runtimeDirectoryName } from "./state.ts";

export type PlanDraftDecision = { readonly kind: "none" } | { readonly kind: "saved"; readonly relativePath: string; readonly text: string };

/** The plan a session drafted last (its path follows a start), when, and the earlier drafts it replaced. */
export type SessionDraft = { readonly sessionID: string; readonly plan: string; readonly at: number; readonly replaced: readonly string[]; readonly started?: boolean };

const savedPlans = path.join(runtimeDirectoryName, "plans");
export const draftDirectory = path.join(savedPlans, "drafts");
const safeSessionID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/u;

function recordDirectory(projectRoot: string): string {
  return path.join(projectRoot, runtimeDirectoryName, "plan-drafts");
}

/** Any Markdown file inside the project: a model that may write can put its plan where the project keeps plans. */
function isProjectPlan(value: unknown): value is string {
  return typeof value === "string" && value.endsWith(".md") && !path.isAbsolute(value) && path.normalize(value).split(path.sep)[0] !== "..";
}

function isPlanPath(value: unknown): value is string {
  return typeof value === "string" && value.endsWith(".md") && [savedPlans, draftDirectory].includes(path.dirname(value));
}

/** The draft record of this session, or undefined when it has none or the file is not one. */
export function readSessionDraft(projectRoot: string, sessionID: string): SessionDraft | undefined {
  if (!safeSessionID.test(sessionID)) return undefined;
  try {
    const file = path.join(recordDirectory(projectRoot), `${sessionID}.json`);
    if (!fs.lstatSync(file).isFile()) return undefined;
    const record = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<SessionDraft>;
    if (record.sessionID !== sessionID || !isProjectPlan(record.plan) || typeof record.at !== "number" || !Array.isArray(record.replaced)) return undefined;
    return { sessionID, plan: record.plan, at: record.at, replaced: record.replaced.filter(isPlanPath), ...(record.started === true ? { started: true } : {}) };
  } catch { // no-excuse-ok: catch -- a missing or damaged record means this session has no draft to prefer.
    return undefined;
  }
}

function writeSessionDraft(projectRoot: string, record: SessionDraft): void {
  if (!safeSessionID.test(record.sessionID)) return;
  const file = path.join(recordDirectory(projectRoot), `${record.sessionID}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(record), { mode: 0o600 });
  fs.renameSync(temp, file);
}

/** Every draft that a later draft of its own session replaced. */
export function replacedDrafts(projectRoot: string): ReadonlySet<string> {
  let names: string[];
  try {
    names = fs.readdirSync(recordDirectory(projectRoot));
  } catch { // no-excuse-ok: catch -- no records, nothing replaced.
    return new Set();
  }
  const records = names.filter((name) => name.endsWith(".json")).flatMap((name) => readSessionDraft(projectRoot, name.slice(0, -5)) ?? []);
  const latest = new Set(records.map((record) => record.plan));
  return new Set(records.flatMap((record) => record.replaced).filter((plan) => !latest.has(plan)));
}

/** The path a draft's run works from. */
const runPathOf = (plan: string): string => path.dirname(plan) === draftDirectory ? path.join(savedPlans, path.basename(plan)) : plan;

/** Where a plan is now: a draft moves out of drafts/ when it starts, so either of its two paths finds it. */
export function currentPlanPath(projectRoot: string, plan: string): string {
  const named = path.normalize(plan);
  if (!isPlanPath(named) || fs.existsSync(path.join(projectRoot, named))) return plan;
  const other = path.dirname(named) === draftDirectory ? runPathOf(named) : path.join(draftDirectory, path.basename(named));
  return fs.existsSync(path.join(projectRoot, other)) ? other : plan;
}

/**
 * Asks the plan question about the path the run will use and returns what the notice adds about a goal. A draft
 * has an open row, so its goal is false now; no project check runs before the user's yes.
 */
function askAbout(projectRoot: string, sessionID: string, draft: string, planText: string): string {
  const asked = proposeGoal({ projectRoot, plan: runPathOf(draft), planText, sessionID });
  if (asked.consent === undefined || asked.kind === "plan-start") return "";
  return `\n\`${asked.kind === "plan-goal" ? "yes" : "yes goal"}\` also sets the goal: /goal ${asked.consent.condition}`;
}

/**
 * Moves a draft that a run is about to start to `.litopencode/plans/`, where the run ticks it and the recap and the
 * LIT card read it. Any other plan stays where it is. An existing file is never overwritten. The session's record
 * then says its plan has started.
 */
export function promoteDraft(projectRoot: string, sessionID: string, plan: string): string {
  const named = path.normalize(plan);
  const from = path.join(projectRoot, named);
  const record = readSessionDraft(projectRoot, sessionID);
  if (path.dirname(named) !== draftDirectory || fs.lstatSync(from, { throwIfNoEntry: false })?.isFile() !== true) {
    if (record?.plan === named) writeSessionDraft(projectRoot, { ...record, started: true });
    return plan;
  }
  const base = path.basename(named, ".md");
  for (let n = 1; ; n += 1) {
    const moved = path.join(savedPlans, n === 1 ? `${base}.md` : `${base}-${n}.md`);
    try {
      fs.copyFileSync(from, path.join(projectRoot, moved), fs.constants.COPYFILE_EXCL);
    } catch (error) {
      if (n < 100 && error instanceof Error && "code" in error && error.code === "EEXIST") continue;
      throw error;
    }
    fs.unlinkSync(from);
    if (record?.plan === named) writeSessionDraft(projectRoot, { ...record, plan: moved, started: true });
    return moved;
  }
}

const taskRow = /^- \[ \] \d+\. \S/mu;
const interviewQuestion = /^Q\d+\.\s.+\?\s*$/mu;

function slugOf(reply: string): string {
  const title = /^# (.+)$/mu.exec(reply)?.[1] ?? "plan";
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "").slice(0, 48);
  return slug === "" ? "plan" : slug;
}

const firstRow = (plan: string): string | undefined => /^- \[ \] \d+\. (.+)$/mu.exec(plan)?.[1]?.trim();

/**
 * A draft the user saved by hand (save-plan) would run a second time once the saved plan is done. The draft it came
 * from, known by its title or its first row, is kept beside the others as `<name>.md.old-N` and is no plan any more.
 */
export function retireSavedDraft(projectRoot: string, sessionID: string, savedText: string): void {
  const draft = readSessionDraft(projectRoot, sessionID)?.plan;
  if (draft === undefined || path.dirname(draft) !== draftDirectory) return;
  const file = path.join(projectRoot, draft);
  try {
    const text = fs.readFileSync(file, "utf8");
    const sameTitle = slugOf(text) !== "plan" && slugOf(text) === slugOf(savedText);
    if (!sameTitle && (firstRow(text) === undefined || firstRow(text) !== firstRow(savedText))) return;
    for (let n = 1; n < 100; n += 1) {
      if (fs.existsSync(`${file}.old-${n}`)) continue;
      fs.renameSync(file, `${file}.old-${n}`);
      return;
    }
  } catch { // no-excuse-ok: catch -- the plan is saved; a draft that cannot be moved only stays listed.
  }
}

/** The title part of a draft's file name, without its date and number. */
function slugOfFile(plan: string): string {
  return path.basename(plan, ".md").replace(/^\d{4}-\d{2}-\d{2}-/u, "").replace(/-\d{1,2}$/u, "");
}

// The workflows whose reply is a plan; the ones that look at a plan and leave the session planning; any other one ends it.
const planningWorkflows: ReadonlySet<string> = new Set(["lit-plan", "lit-crucible", "deep-interview"]);
const besidePlanning: ReadonlySet<string> = new Set(["review-work", "review-plan", "lit-adhd", "lit-rewind", "lit-recap", "lit-research", "litresearch"]);
const fileTools: ReadonlySet<string> = new Set(["write", "edit", "multiedit", "patch", "apply_patch"]);

type Turn = { startedAt: number; beside?: boolean; judging?: boolean; statusAsk?: boolean; wasPlanning?: boolean; plan?: string; last?: string; readonly files: string[]; changedCode?: boolean };

export function createPlanDraftSaver(options: { readonly projectRoot: string; readonly directory?: string; readonly now?: () => Date }) {
  const planning = new Set<string>();
  const turns = new Map<string, Turn>();

  function turnOf(sessionID: string): Turn {
    let turn = turns.get(sessionID);
    if (turn === undefined) turns.set(sessionID, (turn = { startedAt: Date.now(), files: [] }));
    return turn;
  }

  /** A prompt the user typed starts a new turn; it comes before that turn's activation. */
  function prompt(sessionID: string): void {
    turns.delete(sessionID);
    turnOf(sessionID);
  }

  /** A question about where things stand (lit-now.ts) opens no new turn: what the work before it left still counts. */
  function statusAsk(sessionID: string): void {
    turnOf(sessionID).statusAsk = true;
  }

  /** The workflow the user activated, by chat word or command. A follow-up without one keeps the session's workflow. */
  function activated(sessionID: string, workflow: string): void {
    const turn = turnOf(sessionID);
    // A plan under judgement leaves the session's workflow as it was.
    if (turn.judging === true) return;
    turn.wasPlanning ??= planning.has(sessionID);
    if (besidePlanning.has(workflow)) turnOf(sessionID).beside = true;
    else if (planningWorkflows.has(workflow)) planning.add(sessionID);
    else planning.delete(sessionID);
  }

  /**
   * lit-crucible is looking at a plan or a run that exists (a premortem, a mid-run check, a question which one): its reply
   * may quote task rows, and it is no plan. The turn saves no draft, drops no approval question and, if the session was not
   * planning, does not make it so. It may come before or after the turn's own activation.
   */
  function judging(sessionID: string): void {
    const turn = turnOf(sessionID);
    turn.wasPlanning ??= planning.has(sessionID);
    turn.judging = true;
    if (!turn.wasPlanning) planning.delete(sessionID);
  }

  function text(sessionID: string, reply: string): void {
    const turn = turnOf(sessionID);
    turn.last = reply;
    if (taskRow.test(reply)) turn.plan = reply;
  }

  /** Files a tool call of this turn named. Code changed by a file tool makes it a work turn, whatever rows it lists. */
  function afterTool(sessionID: string, tool: string, args: unknown): void {
    const input = (typeof args === "object" && args !== null ? args : {}) as Record<string, unknown>;
    const turn = turnOf(sessionID);
    if (tool === "bash") {
      if (typeof input.command === "string") turn.files.push(...(input.command.match(/[\w./@-]+\.md\b/gu) ?? []));
      return;
    }
    if (!fileTools.has(tool)) return;
    const patch = typeof input.patchText === "string" ? input.patchText : typeof input.patch === "string" ? input.patch : "";
    const named = [input.filePath, input.path, ...[...patch.matchAll(/^\*\*\* (?:Add File|Update File|Move to): (.+)$/gmu)].map((match) => match[1])];
    for (const file of named) {
      if (typeof file !== "string") continue;
      if (file.endsWith(".md")) turn.files.push(file);
      else if (!file.split(/[\\/]/u).includes(runtimeDirectoryName)) turn.changedCode = true;
    }
  }

  /** The plan file the model itself wrote in this turn, relative to the project. */
  function writtenPlan(turn: Turn): string | undefined {
    const root = fs.realpathSync(options.projectRoot);
    for (const named of [...turn.files].reverse()) {
      try {
        const file = path.resolve(options.directory ?? options.projectRoot, named);
        const stat = fs.lstatSync(file);
        const relative = path.relative(root, fs.realpathSync(file));
        // A file only read by a shell command is older than the turn.
        if (stat.isFile() && stat.size <= 256 * 1024 && stat.mtimeMs >= turn.startedAt - 1 && isProjectPlan(relative) && taskRow.test(fs.readFileSync(file, "utf8"))) return relative;
      } catch { // no-excuse-ok: catch -- a named file that is gone or unreadable is not the plan.
      }
    }
    return undefined;
  }

  function keep(sessionID: string, earlier: SessionDraft | undefined, plan: string, body: string, at: number, lead: string): PlanDraftDecision {
    const replaced = [...(earlier?.replaced ?? []), ...(earlier === undefined ? [] : [earlier.plan])].filter((entry) => entry !== plan && path.dirname(entry) === draftDirectory);
    writeSessionDraft(options.projectRoot, { sessionID, plan, at, replaced: [...new Set(replaced)].slice(-50) });
    return { kind: "saved", relativePath: plan, text: `${lead} (not approved). Type /start-work or yes to approve and start it, or ask for changes.${askAbout(options.projectRoot, sessionID, plan, body)}` };
  }

  async function turnEnd(sessionID: string, agent: string | undefined): Promise<PlanDraftDecision> {
    const turn = turns.get(sessionID);
    if (turn === undefined) return { kind: "none" };
    if (turn.last === undefined && turn.files.length === 0) {
      // A judged turn that said nothing ends here, so the next turn is its own.
      delete turn.judging;
      return { kind: "none" };
    }
    // What the driver sends next still belongs to the user's turn, so only what this reply left is cleared.
    turns.set(sessionID, {
      startedAt: Date.now(),
      files: [],
      ...(turn.beside === true ? { beside: true } : {}),
      ...(turn.judging === true ? { judging: true } : {}),
      ...(turn.statusAsk === true ? { statusAsk: true } : {}),
      ...(turn.wasPlanning === undefined ? {} : { wasPlanning: turn.wasPlanning })
    });
    if (turn.judging === true) return { kind: "none" };
    // The reply to a status question is no answer to talk about, so a plan that waits for approval goes on waiting.
    if (turn.statusAsk === true && turn.plan === undefined && writtenPlan(turn) === undefined) return { kind: "none" };
    const earlier = readSessionDraft(options.projectRoot, sessionID);
    // A reply after the plan (an interview question, other talk) is what a `yes` answers now.
    if (earlier !== undefined) dropPlanConsent(options.projectRoot, sessionID, runPathOf(earlier.plan));
    const reply = turn.plan;
    const asking = interviewQuestion.test(`${reply ?? ""}\n${turn.last ?? ""}`);
    const rows = reply !== undefined && !asking;
    if (agent !== "lit-plan") {
      if (turn.changedCode === true) planning.delete(sessionID);
      // The waiting plan shown again under its own title is that plan, also after a restart or in a `lit` follow-up.
      const again = rows && earlier !== undefined && earlier.started !== true && slugOf(reply) !== "plan" && slugOf(reply) === slugOfFile(earlier.plan);
      // Ticked rows are a progress report, not a new plan.
      const progress = reply !== undefined && /^- \[[xX]\] /mu.test(reply);
      if (turn.changedCode === true || turn.beside === true || progress || !(planning.has(sessionID) || again)) return { kind: "none" };
    }
    // While an interview question is open, a `yes` answers that, not the plan.
    if (asking) return { kind: "none" };
    const now = options.now?.() ?? new Date();
    try {
      const written = writtenPlan(turn);
      if (written !== undefined) return keep(sessionID, earlier, written, fs.readFileSync(path.join(options.projectRoot, written), "utf8"), now.getTime(), `LitOpenCode: this session's plan is ${written}`);
      if (!rows) return { kind: "none" };
      const body = `${reply.trimEnd()}\n`;
      const dir = path.join(options.projectRoot, draftDirectory);
      const base = `${now.toISOString().slice(0, 10)}-${slugOf(reply)}`;
      fs.mkdirSync(dir, { recursive: true });
      for (let n = 1; n < 100; n += 1) {
        const name = n === 1 ? `${base}.md` : `${base}-${n}.md`;
        const file = path.join(dir, name);
        if (fs.existsSync(path.join(options.projectRoot, savedPlans, name))) continue;
        if (fs.existsSync(file) && fs.readFileSync(file, "utf8") !== body) continue;
        fs.writeFileSync(file, body, { flag: fs.existsSync(file) ? "r+" : "wx" });
        const relativePath = path.relative(options.projectRoot, file);
        return keep(sessionID, earlier, relativePath, body, now.getTime(), `LitOpenCode saved this plan as a draft at ${relativePath}`);
      }
    } catch { // no-excuse-ok: catch -- a draft that cannot be written leaves the plan in chat as before.
    }
    return { kind: "none" };
  }

  function forget(sessionID: string): void {
    turns.delete(sessionID);
    planning.delete(sessionID);
  }

  return { prompt, statusAsk, activated, judging, afterTool, text, turnEnd, forget };
}
