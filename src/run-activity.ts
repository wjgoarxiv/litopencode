// When a start-work run last did something, for the one rule other sessions follow: while the owner session was
// active in the last 2 hours, another session may read but not change the project, and may not take the run over;
// once the run has been idle for 2 hours it limits nobody, and typing the start route in another session takes it over.
// Activity is the later of the run's last lifecycle write and the autopilot's last state write (every guarded call
// of the owner session that parks, records or replays a step touches it).
import fs from "node:fs";
import path from "node:path";
import type { BoundedAuthorityState } from "./bounded-authority.ts";
import { createRuntimePaths } from "./state.ts";

export const staleRunMs = 2 * 60 * 60_000;

export function lastRunActivity(projectRoot: string, state: BoundedAuthorityState): number {
  const updated = Date.parse(state.updatedAt);
  let touched = 0;
  try {
    touched = fs.statSync(path.join(createRuntimePaths(projectRoot).litLoopDir, "autopilot.json")).mtimeMs;
  } catch { // no-excuse-ok: catch -- a run without autopilot state is judged by its lifecycle write alone.
  }
  return Math.max(Number.isFinite(updated) ? updated : 0, touched);
}

/** A short age for the user: `12m`, `1h 05m`. */
export function agoText(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

/** The refusal another session sees for a change while the owner is active. */
export function otherSessionLine(idleMs: number): string {
  return `LitOpenCode: the start-work run here belongs to another session (last activity ${agoText(idleMs)} ago). This session may read; once that session has been idle for 2 hours it no longer limits this one, and typing start-work here takes the work over.`;
}
