// `litopencode autonomy [zero-touch|ask]`: shows or stores the start-work run mode (`autonomy` in
// litopencode.json). zero-touch runs every local call and refuses the denylist; ask parks calls for
// `lit approve`. Without a stored value a run the user starts is zero-touch and one an agent starts asks.
import { autonomyModes } from "../autopilot-zero-touch.ts";
import type { AutonomyMode } from "../config.ts";
import { defaultOpenCodeConfigRoot, litOpenCodeConfigFileForOpenCodeRoot } from "../state.ts";
import { storeLitSetting } from "./agent-file.ts";
import { readJsonObjectIfPresent } from "./json.ts";
import type { CliResult } from "./types.ts";

const unsetNote = "unset (a run you start is zero-touch, a run an agent starts asks)";
const usage = `autonomy takes one of: ${autonomyModes.join(", ")} (or nothing, to show it)`;

export async function runAutonomyCommand(argv: readonly string[]): Promise<CliResult> {
  let root = defaultOpenCodeConfigRoot();
  let dryRun = false;
  let mode: AutonomyMode | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--root") {
      const value = argv[index + 1];
      if (!value) return { exitCode: 2, stderr: "--root requires a value" };
      root = value;
      index += 1;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (mode === undefined && autonomyModes.some((candidate) => candidate === arg)) {
      mode = arg as AutonomyMode;
    } else {
      return { exitCode: 2, stderr: usage };
    }
  }
  if (mode === undefined) {
    const stored = (await readJsonObjectIfPresent(litOpenCodeConfigFileForOpenCodeRoot(root)))?.autonomy;
    return { exitCode: 0, stdout: `AUTONOMY: ${stored === "zero-touch" || stored === "ask" ? stored : unsetNote}` };
  }
  if (dryRun) return { exitCode: 0, stdout: `AUTONOMY: ${mode} (dry run, nothing written)` };
  await storeLitSetting(root, "autonomy", mode);
  return { exitCode: 0, stdout: `AUTONOMY: ${mode} (stored in ${litOpenCodeConfigFileForOpenCodeRoot(root)}; the next start-work run uses it)` };
}
