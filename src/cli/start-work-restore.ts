// `litopencode start-work restore <work-id> [--exact] [--root <dir>]`: puts a zero-touch run's project files back
// as they were when the run started, where they differ. A restore deletes nothing: what it writes over or
// (with `--exact`) takes away is first moved to `.litopencode/restored-over/<work-id>-<time>/`.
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
    const parts = [`Restored ${restored.restored} file(s) of run ${workId}.`];
    if (restored.overwritten !== undefined && restored.overwritten.length > 0) parts.push(`Wrote over: ${restored.overwritten.join(", ")}.`);
    if (restored.removed.length > 0) parts.push(`Took away ${restored.removed.length} file(s) made since: ${restored.removed.join(", ")}.`);
    if (restored.kept_older !== undefined && restored.kept_older.length > 0) parts.push(`Left alone, older than the snapshot: ${restored.kept_older.join(", ")}.`);
    if (restored.left_out !== undefined && restored.left_out.length > 0) parts.push(`The restore point leaves out ${restored.left_out.join(", ")}; a change or a delete in there cannot be undone.`);
    if (restored.saved_in !== undefined) parts.push(`What was written over or taken away is kept in ${restored.saved_in}/.`);
    return { exitCode: 0, stdout: parts.join(" ") };
  } catch (error) {
    if (error instanceof SnapshotError) return { exitCode: 1, stderr: `ERROR: ${error.message}` };
    throw error;
  }
}
