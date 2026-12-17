// X44/X45: session folders idle for seven days move whole to the state archive at the next session
// start, and the state folder ignores its own state entries in git. Nothing is ever deleted or overwritten: the current
// session never moves, symlinked folders and symlinked parents are refused, a taken archive slot keeps
// its source in place, and a folder too large to walk within the entry bound is skipped whole.
import fs from "node:fs";
import path from "node:path";
import { createRuntimePaths } from "./state.ts";

export const sessionArchiveMaxAgeMs = 7 * 24 * 60 * 60 * 1000;
export const SESSION_ARCHIVE_MAX_ENTRIES = 1000;
/** One sweep looks at no more than this many entries in all, so a project with many old sessions never stalls a first reply. */
export const SESSION_ARCHIVE_SWEEP_BUDGET = 20000;

function lstatSafe(file: string): fs.Stats | undefined {
  try {
    return fs.lstatSync(file);
  } catch {
    return undefined;
  }
}

/**
 * Newest mtime under a folder, walking without following symlinks; undefined when the folder holds more
 * than `maxEntries` entries. Directories are read one entry at a time, so a huge flat folder stops at the
 * bound instead of being listed whole. `tally.used` receives the number of entries looked at.
 */
export function newestMtimeBounded(
  folder: string,
  maxEntries: number = SESSION_ARCHIVE_MAX_ENTRIES,
  tally?: { used: number }
): number | undefined {
  let newest: number | undefined;
  let seen = 0;
  const stack = [folder];
  try {
    while (stack.length > 0) {
      const current = stack.pop() as string;
      const stat = lstatSafe(current);
      if (stat === undefined) continue;
      seen += 1;
      if (seen > maxEntries) return undefined;
      if (newest === undefined || stat.mtimeMs > newest) newest = stat.mtimeMs;
      if (!stat.isDirectory()) continue;
      let dir: fs.Dir;
      try {
        dir = fs.opendirSync(current);
      } catch {
        continue;
      }
      try {
        for (let entry = dir.readSync(); entry !== null; entry = dir.readSync()) {
          if (seen + stack.length + 1 > maxEntries) return undefined;
          stack.push(path.join(current, entry.name));
        }
      } catch {
        // An unreadable folder counts as walked as far as it got.
      } finally {
        try {
          dir.closeSync();
        } catch {
          // Already closed.
        }
      }
    }
    return newest;
  } finally {
    if (tally !== undefined) tally.used += seen;
  }
}

/** Each missing level is created only after its parent is checked to be a real (non-symlink) directory. */
function ensureRealDir(levels: readonly string[]): boolean {
  for (const level of levels) {
    const stat = lstatSafe(level);
    if (stat !== undefined) {
      if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
      continue;
    }
    try {
      fs.mkdirSync(level);
    } catch {
      return false;
    }
  }
  return true;
}

function readJsonObject(file: string): Record<string, unknown> | undefined {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink()) return undefined;
    const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** Sessions a live run still owns: the active or paused run, an unfinished goal, and any liveness record newer than the archive age. */
function ownedSessionIds(paths: ReturnType<typeof createRuntimePaths>, now: number): Set<string> {
  const owned = new Set<string>();
  const work = readJsonObject(paths.lifecycleStateFile);
  if (work !== undefined && (work.status === "active" || work.status === "paused") && typeof work.sessionID === "string") owned.add(work.sessionID);
  const goals = readJsonObject(paths.goalsFile);
  if (goals !== undefined && goals.status !== "complete") {
    for (const key of ["sessionId", "sessionID"]) {
      const value = goals[key];
      if (typeof value === "string") owned.add(value);
    }
  }
  try {
    for (const name of fs.readdirSync(paths.livenessDir)) {
      if (!name.endsWith(".json")) continue;
      const stat = lstatSafe(path.join(paths.livenessDir, name));
      if (stat !== undefined && stat.isFile() && now - stat.mtimeMs < sessionArchiveMaxAgeMs) owned.add(name.slice(0, -".json".length));
    }
  } catch {
    // No liveness folder: nothing to protect from it.
  }
  return owned;
}

/** Moves session folders idle past the archive age under `.litopencode/archive/sessions/`; returns moved ids. */
export function archiveStaleSessions(
  projectRoot: string,
  input: { readonly currentSessionId?: string; readonly now?: number; readonly entryBudget?: number } = {}
): readonly string[] {
  try {
    const paths = createRuntimePaths(projectRoot);
    const sessionsDir = path.join(paths.runtimeDir, "sessions");
    const dirStat = lstatSafe(sessionsDir);
    if (dirStat === undefined) return [];
    if (!dirStat.isDirectory() || dirStat.isSymbolicLink()) return [];
    const runtimeStat = lstatSafe(paths.runtimeDir);
    if (runtimeStat === undefined || !runtimeStat.isDirectory() || runtimeStat.isSymbolicLink()) return [];
    const now = input.now ?? Date.now();
    const moved: string[] = [];
    const owned = ownedSessionIds(paths, now);
    const tally = { used: 0 };
    const entryBudget = input.entryBudget ?? SESSION_ARCHIVE_SWEEP_BUDGET;
    let names: string[];
    try {
      names = fs.readdirSync(sessionsDir).sort();
    } catch {
      return [];
    }
    for (const name of names) {
      if (name === input.currentSessionId || owned.has(name)) continue;
      if (tally.used >= entryBudget) break;
      const folder = path.join(sessionsDir, name);
      const stat = lstatSafe(folder);
      if (stat === undefined || !stat.isDirectory() || stat.isSymbolicLink()) continue;
      const newest = newestMtimeBounded(folder, Math.min(SESSION_ARCHIVE_MAX_ENTRIES, entryBudget - tally.used), tally);
      if (newest === undefined || now - newest < sessionArchiveMaxAgeMs) continue;
      const archiveRoot = path.join(paths.runtimeDir, "archive");
      const archiveSessions = path.join(archiveRoot, "sessions");
      if (!ensureRealDir([archiveRoot, archiveSessions])) return moved;
      const dest = path.join(archiveSessions, name);
      if (lstatSafe(dest) !== undefined) continue;
      try {
        fs.renameSync(folder, dest);
        moved.push(name);
      } catch {
        continue;
      }
    }
    return moved;
  } catch {
    return [];
  }
}

/** State folders and files only: rules, config.json and plans in the same folder are the user's and stay visible to git. */
const stateIgnorePatterns = [
  "sessions/", "archive/", "litgoal/", "logs/", "liveness/", "adhd/", "knowledge/", "workflow-stack/", "brainstorm-runs/",
  "receipt-gate/", "handoff/", "snapshots.git/", "state.json", "gates.json", "auto-handoff.json", "notices.jsonl", "shown.jsonl"
];

/**
 * Drops a .gitignore inside the state folder, once, listing the state entries only. An existing file there
 * (any content) is left as it is, a symlinked level stops the write, and the user's own .gitignore is never touched.
 */
export function ensureStateGitignore(projectRoot: string): boolean {
  try {
    const paths = createRuntimePaths(projectRoot);
    if (!ensureRealDir([paths.runtimeDir])) return false;
    const file = path.join(paths.runtimeDir, ".gitignore");
    if (lstatSafe(file) !== undefined) return true;
    try {
      fs.writeFileSync(file, `${stateIgnorePatterns.join("\n")}\n`, { flag: "wx" });
      return true;
    } catch {
      return lstatSafe(file) !== undefined;
    }
  } catch {
    return false;
  }
}

/** One sweep per process, fail-silent: the first session prompt of a process, with that session protected. */
export function createSessionArchiveSweep(projectRoot: string): (currentSessionId?: string) => void {
  let done = false;
  return (currentSessionId?: string) => {
    if (done) return;
    done = true;
    try {
      ensureStateGitignore(projectRoot);
      archiveStaleSessions(projectRoot, { ...(currentSessionId === undefined ? {} : { currentSessionId }) });
    } catch {
      // A failed sweep never blocks the session that triggered it.
    }
  };
}
