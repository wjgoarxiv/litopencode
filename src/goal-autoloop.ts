// X08 litgoal autoloop for OpenCode 1, whose turn end cannot be refused: while this session's active ledger goal
// has open criteria, the end of a turn sends one continuation that names the next open criterion. OpenCode 2
// keeps its own /goal for this. Caps: 8 continuations or 30 minutes from the first, whichever comes first. The
// counter is written before the continuation is sent, and a counter that cannot be read or written lets the turn
// end. A pause word in the user's prompt lets that one turn end; a new goal starts the count again.
import fs from "node:fs";
import path from "node:path";
import { autoloopFile, autoloopMaxBlocks, autoloopMaxMs } from "./goal-autoloop-figure.ts";
import { readEvidenceLedger, refreshStaleEvidence, reopenStaleCriteria, type Goal } from "./ledger.ts";

export { autoloopFile, autoloopMaxBlocks, autoloopMaxMs, readAutoloopFigure } from "./goal-autoloop-figure.ts";
const pauseWord = /(?:^|[\s,.!?])(?:멈춰|pause|stop here)(?=$|[\s,.!?])/iu;

type AutoloopRecord = { readonly goal: string; readonly n: number; readonly firstAt: number; readonly capNoted?: boolean };

export type AutoloopOutcome = "none" | "blocked" | "paused" | "cap" | "write-failed";

export type GoalAutoloopOptions = {
  readonly projectRoot: string;
  readonly send: (sessionID: string, text: string) => Promise<boolean>;
  readonly notify?: (sessionID: string, text: string) => void;
  readonly now?: () => number;
};

function goalKey(goal: Goal): string {
  return [goal.id, goal.objective, ...goal.criteria.map((criterion) => criterion.scenario)].join("\u0000");
}

function readRecord(file: string): AutoloopRecord | undefined | "unreadable" {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "ENOENT" ? undefined : "unreadable";
  }
  try {
    const parsed = JSON.parse(text) as Partial<AutoloopRecord>;
    if (typeof parsed.goal !== "string" || !Number.isInteger(parsed.n) || typeof parsed.firstAt !== "number") return "unreadable";
    return parsed as AutoloopRecord;
  } catch { // no-excuse-ok: catch -- a damaged counter is unreadable, which lets the turn end.
    return "unreadable";
  }
}

function writeRecord(file: string, record: AutoloopRecord): boolean {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(record)}\n`);
    return true;
  } catch { // no-excuse-ok: catch -- a counter that cannot be written allows the stop.
    return false;
  }
}

export function createGoalAutoloop(options: GoalAutoloopOptions) {
  const now = options.now ?? Date.now;
  const paused = new Set<string>();

  async function sessionGoal(sessionID: string): Promise<Goal | undefined> {
    try {
      const state = await readEvidenceLedger(options.projectRoot);
      const goal = state.goals.find((candidate) => candidate.id === state.activeGoalId);
      if (goal === undefined || goal.sessionId !== sessionID || goal.status !== "active") return undefined;
      // Stale evidence is reopened first, so a changed input is named as the next thing to redo.
      const checked = await reopenStaleCriteria(options.projectRoot, goal);
      return checked === goal ? goal : await refreshStaleEvidence(options.projectRoot);
    } catch { // no-excuse-ok: catch -- an unreadable ledger has nothing to loop on.
      return undefined;
    }
  }

  return {
    userPrompt(sessionID: string, text: string): void {
      if (pauseWord.test(text)) paused.add(sessionID);
      else paused.delete(sessionID);
    },
    async turnEnd(sessionID: string): Promise<AutoloopOutcome> {
      if (paused.delete(sessionID)) return "paused";
      const goal = await sessionGoal(sessionID);
      const next = goal?.criteria.find((criterion) => criterion.status !== "pass");
      if (goal === undefined || next === undefined) return "none";
      const file = autoloopFile(options.projectRoot, sessionID);
      const stored = readRecord(file);
      if (stored === "unreadable") return "write-failed";
      const at = now();
      const record = stored !== undefined && stored.goal === goalKey(goal) ? stored : { goal: goalKey(goal), n: 0, firstAt: at };
      const elapsed = record.n === 0 ? 0 : at - record.firstAt;
      if (record.n >= autoloopMaxBlocks || elapsed >= autoloopMaxMs) {
        if (record.capNoted !== true && writeRecord(file, { ...record, capNoted: true })) {
          options.notify?.(sessionID, `Litgoal autoloop reached its cap (${autoloopMaxBlocks} continuations or ${autoloopMaxMs / 60_000} minutes); the turn ends with ${next.id} still open.`);
        }
        return "cap";
      }
      const n = record.n + 1;
      const firstAt = record.n === 0 ? at : record.firstAt;
      if (!writeRecord(file, { goal: record.goal, n, firstAt })) return "write-failed";
      const left = Math.ceil((autoloopMaxMs - (at - firstAt)) / 60_000);
      const why = next.status === "stale" ? ` is stale (${(next.staleInputs ?? []).join(", ")} changed)` : ` is still ${next.status}`;
      await options.send(
        sessionID,
        `Litgoal autoloop ${n}/${autoloopMaxBlocks}, ${left} min left: ${next.id}${why}: ${next.scenario}. ` +
          "Work on it now and record its evidence with `litopencode record-evidence`; if you cannot, record a review blocker or an `unknown add --ask-user` question instead of stopping."
      );
      return "blocked";
    },
    forget(sessionID: string): void {
      paused.delete(sessionID);
    }
  };
}
