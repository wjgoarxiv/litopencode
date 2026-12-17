// `litopencode start-work restore <work-id> [--exact] [--root <dir>]`: puts a zero-touch run's project files back
// as they were when the run started. Newer files stay; `--exact` also removes files made since.
import path from "node:path";
import { restoreSnapshot, SnapshotError } from "../autopilot-snapshot.ts";
import type { CliResult } from "./types.ts";

const usage = "usage: litopencode start-work restore <work-id> [--exact] [--root <dir>]";

export function runStartWorkCommand(argv: readonly string[]): CliResult {
  const [verb, ...rest] = argv;
  if (verb !== "restore") return { exitCode: 2, stderr: usage };
  let workId: string | undefined;
  let root = process.cwd();
  let exact = false;
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === "--exact") exact = true;
    else if (arg === "--root") {
      const value = rest[index + 1];
      if (value === undefined) return { exitCode: 2, stderr: usage };
      root = value;
      index += 1;
    } else if (arg.startsWith("-") || workId !== undefined) return { exitCode: 2, stderr: usage };
    else workId = arg;
  }
  if (workId === undefined) return { exitCode: 2, stderr: usage };
  try {
    const restored = restoreSnapshot(path.resolve(root), workId, { exact });
    const removed = restored.removed.length === 0 ? "" : ` and removed ${restored.removed.length} file(s) made since`;
    return { exitCode: 0, stdout: `Restored ${restored.restored} file(s) of run ${workId}${removed}.` };
  } catch (error) {
    if (error instanceof SnapshotError) return { exitCode: 1, stderr: `ERROR: ${error.message}` };
    throw error;
  }
}
