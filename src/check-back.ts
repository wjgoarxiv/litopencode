// `lit check-back`: a report-only look at saved state, typed by the user. OpenCode gives a plugin no scheduler, so
// LitOpenCode never sets a timer (S17's weaker form): the user types the prompt when they want the report. The report
// holds no clock values, so the same state gives the same words; when the words match the last report of the session
// the reply says only that nothing changed. The turn is report-only: until the user types another prompt, file writes,
// helper lanes and shell steps that do more than read are refused (autopilot-hooks.ts holds that switch).
import fs from "node:fs";
import path from "node:path";
import { parsePlanRows } from "./autopilot-plan.ts";
import { createBoundedAuthorityLifecycle } from "./bounded-authority.ts";
import { readIntent } from "./goal-pipeline.ts";
import { createRuntimePaths, runtimeDirectoryName } from "./state.ts";

export const checkBackPrompt = "lit check-back";
const quietPlanMs = 2 * 60 * 60_000;

export function isCheckBack(text: string): boolean {
  return text.trim().toLowerCase() === checkBackPrompt;
}

async function reportLines(projectRoot: string, sessionID: string, now: number): Promise<string[]> {
  const lines: string[] = [];
  try {
    const state = await createBoundedAuthorityLifecycle(projectRoot).read();
    const rows = parsePlanRows(fs.readFileSync(state.plan.path, "utf8"));
    const done = rows.filter((row) => row.checked).length;
    let parked = 0;
    try {
      const autopilot: unknown = JSON.parse(fs.readFileSync(path.join(createRuntimePaths(projectRoot).litLoopDir, "autopilot.json"), "utf8"));
      const list = typeof autopilot === "object" && autopilot !== null ? (autopilot as { parked?: unknown }).parked : undefined;
      parked = Array.isArray(list) ? list.length : 0;
    } catch { // no-excuse-ok: catch -- a run without autopilot state has nothing parked.
    }
    const relative = path.relative(projectRoot, state.plan.path) || state.plan.path;
    lines.push(`- start-work: ${done} of ${rows.length} rows done in ${relative} (${state.status})${parked === 0 ? "" : `, ${parked} parked step${parked === 1 ? "" : "s"} waiting for you`}.`);
    if ((state.status === "active" || state.status === "paused") && now - fs.statSync(state.plan.path).mtimeMs >= quietPlanMs) lines.push("- the plan has not changed for 2 hours or more.");
  } catch {
    lines.push("- start-work: no run found.");
  }
  const intent = readIntent(projectRoot, sessionID);
  if (intent !== undefined) lines.push(`- goal: ${intent.closed === undefined ? "armed" : `closed (${intent.closed})`}.`);
  return lines;
}

/** The reply to a typed `lit check-back`, and whether it is new since the last one of this session. */
export async function checkBackReport(projectRoot: string, sessionID: string, now: number = Date.now()): Promise<{ readonly reply: string; readonly changed: boolean }> {
  const body = (await reportLines(projectRoot, sessionID, now)).join("\n");
  const file = path.join(projectRoot, runtimeDirectoryName, "check-back.json");
  let seen: Record<string, string> = {};
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    if (typeof parsed === "object" && parsed !== null) seen = parsed as Record<string, string>;
  } catch { // no-excuse-ok: catch -- the first check-back has nothing to compare with.
  }
  if (seen[sessionID] === body) {
    return { reply: "LitOpenCode check-back (report only): Nothing changed since the last check-back. Reply with that one line and do nothing else.", changed: false };
  }
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify({ ...seen, [sessionID]: body })}\n`);
  } catch { // no-excuse-ok: catch -- an unwritable record only means the next report is not compared.
  }
  return {
    reply: `LitOpenCode check-back (report only): report this to the user in a few lines, then end the turn. Do not edit files, run commands that change anything, or start helpers this turn.\n${body}`,
    changed: true
  };
}
