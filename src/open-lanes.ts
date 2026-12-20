import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { staleRunMs } from "./run-activity.ts";
import { createRuntimePaths } from "./state.ts";

/**
 * The lanes (task-tool calls) of a start-work run that are still at work. The autopilot guard records them as they start
 * and end; the typed start reads them to know a run with an unfinished lane is not finished.
 *
 * Each OpenCode process writes only its own file, `lanes-<pid>.json`, next to the run's autopilot record, so a second
 * process on the same project sees the lanes of the first without any shared write. A file counts while its process is
 * alive and its lane started less than the takeover limit ago; a dead process's file is ignored and removed.
 */
type Lane = { readonly id: string; readonly owner: string; readonly startedAt: number };

const mine = new Map<string, Map<string, Lane>>();
const fileOf = (projectRoot: string, pid: number): string => path.join(createRuntimePaths(projectRoot).litLoopDir, `lanes-${pid}.json`);
const keyOf = (projectRoot: string): string => path.resolve(projectRoot);

function write(projectRoot: string): void {
  const lanes = [...(mine.get(keyOf(projectRoot))?.values() ?? [])];
  const file = fileOf(projectRoot, process.pid);
  try {
    if (lanes.length === 0) {
      rmSync(file, { force: true });
      return;
    }
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const temp = `${file}.tmp`;
    writeFileSync(temp, JSON.stringify({ pid: process.pid, lanes }), { mode: 0o600 });
    renameSync(temp, file);
  } catch { // no-excuse-ok: catch -- lane files only help a second process see this one; a write that fails must never block the guard.
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "EPERM";
  }
}

export function laneStarted(projectRoot: string, callID: string, owner: string): void {
  const key = keyOf(projectRoot);
  const lanes = mine.get(key) ?? new Map<string, Lane>();
  lanes.set(callID, { id: callID, owner, startedAt: Date.now() });
  mine.set(key, lanes);
  write(projectRoot);
}

export function laneEnded(projectRoot: string, callID: string): void {
  if (mine.get(keyOf(projectRoot))?.delete(callID) === true) write(projectRoot);
}

export function lanesForgotten(projectRoot: string, owner: string): void {
  const lanes = mine.get(keyOf(projectRoot));
  if (lanes === undefined) return;
  let changed = false;
  for (const [id, lane] of lanes) if (lane.owner === owner) changed = lanes.delete(id) || changed;
  if (changed) write(projectRoot);
}

/** Lanes of `owner` at work in this process or in any other live process of the project. */
export function lanesAtWork(projectRoot: string, owner: string): number {
  const dir = createRuntimePaths(projectRoot).litLoopDir;
  let names: string[];
  try {
    names = readdirSync(dir).filter((name) => /^lanes-\d+\.json$/u.test(name));
  } catch {
    return 0;
  }
  let count = 0;
  for (const name of names) {
    const pid = Number(/\d+/u.exec(name)?.[0]);
    if (!alive(pid)) {
      rmSync(path.join(dir, name), { force: true });
      continue;
    }
    try {
      const parsed = JSON.parse(readFileSync(path.join(dir, name), "utf8")) as { lanes?: readonly Lane[] };
      count += (parsed.lanes ?? []).filter((lane) => lane.owner === owner && Date.now() - lane.startedAt < staleRunMs).length;
    } catch { // no-excuse-ok: catch -- an unreadable lane file is not a lane the guard can name.
    }
  }
  return count;
}
