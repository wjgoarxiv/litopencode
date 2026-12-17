// The handoff note every compaction leaves, the user's `/compact` and the host's own included. Before the
// conversation is summarized, LitOpenCode writes `.litopencode/handoff/precompact-<session>.md` from the active
// start-work plan alone (no model turn) and gives the compaction one line asking the summary to keep the plan, its
// progress and the current row. A HANDOFF.md written in the two hours before is named first: it knows more than
// a note built from the plan. The note never holds up a compaction; any failure leaves only what could be said.
import fs from "node:fs/promises";
import path from "node:path";
import { parsePlanRows } from "./autopilot-plan.ts";
import { createBoundedAuthorityLifecycle } from "./bounded-authority.ts";
import { runtimeDirectoryName } from "./state.ts";

const freshWindowMs = 2 * 60 * 60_000;
const rowChars = 120;
const handoffFiles = Object.freeze(["HANDOFF.md", path.join(".handoff", "HANDOFF.md")]);

type PlanSnapshot = { readonly relative: string; readonly done: number; readonly total: number; readonly current?: string; readonly waiting: readonly string[] };

async function activePlan(projectRoot: string, sessionID: string): Promise<PlanSnapshot | undefined> {
  try {
    const state = await createBoundedAuthorityLifecycle(projectRoot).read();
    if (state.sessionID !== sessionID || (state.status !== "active" && state.status !== "paused")) return undefined;
    const rows = parsePlanRows(await fs.readFile(state.plan.path, "utf8"));
    const open = rows.filter((row) => !row.checked);
    const current = open.find((row) => row.blocked === undefined && row.impossible === undefined);
    return {
      relative: path.relative(projectRoot, state.plan.path) || state.plan.path,
      done: rows.length - open.length,
      total: rows.length,
      ...(current === undefined ? {} : { current: current.text.slice(0, rowChars) }),
      waiting: open.filter((row) => row !== current && (row.blocked !== undefined || row.impossible !== undefined)).map((row) => row.text.slice(0, rowChars))
    };
  } catch {
    return undefined;
  }
}

async function freshHandoff(projectRoot: string, now: number): Promise<string | undefined> {
  for (const relative of handoffFiles) {
    try {
      const stat = await fs.lstat(path.join(projectRoot, relative));
      if (stat.isFile() && now - stat.mtimeMs <= freshWindowMs) return relative;
    } catch { // no-excuse-ok: catch -- a missing candidate falls through to the next one.
    }
  }
  return undefined;
}

/** Writes the note and returns the one line for the compaction, or undefined when the session id is not a plain name. */
export async function precompactNote(projectRoot: string, sessionID: string, now: number = Date.now()): Promise<string | undefined> {
  if (!/^[\w-]{1,128}$/u.test(sessionID)) return undefined;
  const plan = await activePlan(projectRoot, sessionID);
  const handoff = await freshHandoff(projectRoot, now);
  const relative = `${runtimeDirectoryName}/handoff/precompact-${sessionID}.md`;
  const body = [
    "# LitOpenCode pre-compaction handoff",
    "",
    `Saved: ${new Date(now).toISOString()} · session: ${sessionID}`,
    ...(handoff === undefined ? [] : [`Read ${handoff} first: it was written shortly before this note and wins where the two differ.`]),
    "",
    "## Plan",
    ...(plan === undefined
      ? ["No start-work run is active for this session. Keep the user's goal and any open decision."]
      : [
          `Plan file: ${plan.relative}.`,
          `Done ${plan.done} of ${plan.total} rows.`,
          plan.current === undefined ? (plan.done === plan.total ? "Every row is ticked; run the final check and report." : "Every open row waits on the user; do not start one.") : `Current row: ${plan.current}`,
          ...plan.waiting.map((row) => `Waiting: ${row}`)
        ]),
    "",
    "## How to resume",
    "Re-read the plan file and trust it over this note: a ticked row is done, so do not redo it. Where this note and the live files differ, trust the files.",
    ""
  ].join("\n");
  try {
    await fs.mkdir(path.join(projectRoot, runtimeDirectoryName, "handoff"), { recursive: true });
    await fs.writeFile(path.join(projectRoot, runtimeDirectoryName, "handoff", `precompact-${sessionID}.md`), body);
  } catch { // no-excuse-ok: catch -- an unwritable state folder must not hold up the compaction; the line still names the plan.
  }
  const keep = plan === undefined
    ? "the user's goal and any open decision"
    : `the plan ${plan.relative}, its ${plan.done} of ${plan.total} rows done, and ${plan.current === undefined ? (plan.done === plan.total ? "that every row is ticked" : "that every open row waits on the user") : `the current row "${plan.current}"`}`;
  return [
    `LitOpenCode saved a handoff note at ${relative} before this compaction.`,
    ...(handoff === undefined ? [] : [`Read ${handoff} first: it was written shortly before and wins where the two differ.`]),
    `In the summary keep ${keep}. Do not redo rows that are already ticked.`
  ].join(" ");
}
