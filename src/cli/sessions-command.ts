// C04: `litopencode sessions [--project <dir>] [--json]` — read-only list of live project sessions, newest first.
import fsSync from "node:fs";
import path from "node:path";
import { createRuntimePaths } from "../state.ts";
import { readLivenessSync, type LivenessState } from "../session-liveness.ts";
import type { CliResult } from "./types.ts";

export const sessionMaxIdleMs = 7 * 24 * 60 * 60 * 1000;

export type SessionListEntry = {
  readonly sessionId: string;
  readonly state: LivenessState;
  readonly lastSeen: string;
  readonly lastSeenMs: number;
  readonly ownsRun: boolean;
  readonly goal: string | null;
  readonly path: string | null;
};

function readJsonSync(filePath: string): Record<string, unknown> | undefined {
  try {
    const stat = fsSync.lstatSync(filePath);
    if (!stat.isFile()) return undefined;
    const parsed: unknown = JSON.parse(fsSync.readFileSync(filePath, "utf8"));
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

function listJsonIds(dir: string): string[] {
  try {
    if (!fsSync.lstatSync(dir).isDirectory()) return [];
    return fsSync
      .readdirSync(dir)
      .filter((name) => name.endsWith(".json"))
      .map((name) => name.slice(0, -".json".length));
  } catch {
    return [];
  }
}

function listSubdirs(dir: string): string[] {
  try {
    if (!fsSync.lstatSync(dir).isDirectory()) return [];
    return fsSync
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

export function listLiveSessions(projectRoot: string, now: number = Date.now()): readonly SessionListEntry[] {
  const paths = createRuntimePaths(projectRoot);
  const sessionsDir = path.join(paths.runtimeDir, "sessions");
  const ids = new Set<string>([
    ...listJsonIds(paths.livenessDir),
    ...listJsonIds(paths.workflowStackDir),
    ...listSubdirs(sessionsDir)
  ]);

  const work = readJsonSync(paths.lifecycleStateFile);
  const runOwner =
    work !== undefined &&
    (work.status === "active" || work.status === "paused") &&
    typeof work.sessionID === "string"
      ? work.sessionID
      : undefined;
  if (runOwner !== undefined) ids.add(runOwner);

  const goals = readJsonSync(paths.goalsFile);
  const goalSession =
    goals !== undefined && goals.status !== "complete"
      ? typeof goals.sessionId === "string"
        ? goals.sessionId
        : typeof goals.sessionID === "string"
          ? goals.sessionID
          : undefined
      : undefined;
  const goalObjective =
    goalSession !== undefined && typeof goals?.objective === "string" && goals.objective.trim().length > 0
      ? goals.objective.trim()
      : null;

  const entries: SessionListEntry[] = [];
  for (const id of ids) {
    const liveness = readLivenessSync(projectRoot, id);
    const stack = readJsonSync(path.join(paths.workflowStackDir, `${id}.json`));
    const stackAt = typeof stack?.updatedAt === "number" && Number.isFinite(stack.updatedAt) ? stack.updatedAt : 0;
    const sessionFolder = path.join(sessionsDir, id);
    let folderPath: string | null = null;
    let folderMtime = 0;
    try {
      const st = fsSync.lstatSync(sessionFolder);
      if (st.isDirectory()) {
        folderPath = sessionFolder;
        folderMtime = st.mtimeMs;
      }
    } catch {
      // No dedicated session folder; still listed with path: null.
    }

    const livenessAt = liveness !== undefined ? Date.parse(liveness.at) : 0;
    const lastSeenMs = Math.max(livenessAt, stackAt, folderMtime);
    if (liveness?.state === "ended" && Math.max(stackAt, folderMtime) <= livenessAt) continue;
    if (lastSeenMs > 0 && now - lastSeenMs > sessionMaxIdleMs && runOwner !== id) continue;

    const effectiveMs = lastSeenMs > 0 ? lastSeenMs : now;
    entries.push({
      sessionId: id,
      state: liveness?.state ?? "idle",
      lastSeen: new Date(effectiveMs).toISOString(),
      lastSeenMs: effectiveMs,
      ownsRun: runOwner === id,
      goal: goalSession === id ? goalObjective : null,
      path: folderPath
    });
  }

  return entries.sort((a, b) => b.lastSeenMs - a.lastSeenMs || a.sessionId.localeCompare(b.sessionId));
}

export function formatSessionsList(sessions: readonly SessionListEntry[]): string {
  if (sessions.length === 0) return "No live sessions found for this project.";
  const header = `${"SESSION".padEnd(20)} ${"STATE".padEnd(7)} ${"RUN".padEnd(5)} ${"LAST SEEN".padEnd(24)} GOAL`;
  const rows = sessions.map((s) => {
    const run = s.ownsRun ? "yes" : "no";
    const goal = s.goal ?? "-";
    return `${s.sessionId.padEnd(20)} ${s.state.padEnd(7)} ${run.padEnd(5)} ${s.lastSeen.padEnd(24)} ${goal}`;
  });
  return [header, ...rows].join("\n");
}

export function runSessionsCommand(argv: readonly string[]): CliResult {
  let projectRoot = process.cwd();
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") {
      json = true;
    } else if (arg === "--project" || arg === "--root") {
      const value = argv[i + 1];
      if (!value) return { exitCode: 2, stderr: `${arg} requires a value` };
      projectRoot = value;
      i += 1;
    } else {
      return { exitCode: 2, stderr: `Unknown argument for sessions: ${arg}` };
    }
  }
  const sessions = listLiveSessions(projectRoot);
  return {
    exitCode: 0,
    stdout: json ? JSON.stringify({ projectRoot: path.resolve(projectRoot), sessions }, null, 2) : formatSessionsList(sessions)
  };
}
