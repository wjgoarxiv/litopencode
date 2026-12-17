// `litopencode prune [--json] [--root <dir>] [--config-root <dir>]`: read-only report on always-loaded text.
import { formatPruneReport, pruneReport } from "../prune.ts";
import type { CliResult } from "./types.ts";

export function runPruneCommand(argv: readonly string[]): CliResult {
  let projectRoot = process.cwd();
  let configRoot: string | undefined;
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") {
      json = true;
    } else if (arg === "--root" || arg === "--project") {
      const value = argv[i + 1];
      if (!value) return { exitCode: 2, stderr: `${arg} requires a value` };
      projectRoot = value;
      i += 1;
    } else if (arg === "--config-root") {
      const value = argv[i + 1];
      if (!value) return { exitCode: 2, stderr: "--config-root requires a value" };
      configRoot = value;
      i += 1;
    } else {
      return { exitCode: 2, stderr: `Unknown argument for prune: ${arg}` };
    }
  }
  const report = pruneReport({ projectRoot, configRoot });
  return { exitCode: 0, stdout: json ? JSON.stringify(report, null, 2) : formatPruneReport(report) };
}
