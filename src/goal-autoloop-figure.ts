// The X08 autoloop counter's place and caps, and the card figure read from it. Kept apart from the turn-end
// logic so the TUI reads one small file without loading the evidence ledger.
import fs from "node:fs";
import path from "node:path";

export const autoloopMaxBlocks = 8;
export const autoloopMaxMs = 30 * 60_000;

export function autoloopFile(projectRoot: string, sessionID: string): string {
  return path.join(projectRoot, ".litopencode", "litgoal", "lit-loop", "autoloop", `${sessionID.replace(/[^\w.-]/gu, "_")}.json`);
}

/** The card figure: continuations used, the cap, and the time left; undefined when no loop ran for the session. */
export function readAutoloopFigure(projectRoot: string, sessionID: string, now: number): { readonly n: number; readonly max: number; readonly leftMs: number } | undefined {
  try {
    const record = JSON.parse(fs.readFileSync(autoloopFile(projectRoot, sessionID), "utf8")) as { readonly n?: unknown; readonly firstAt?: unknown };
    if (typeof record.n !== "number" || !Number.isInteger(record.n) || record.n < 1 || typeof record.firstAt !== "number") return undefined;
    return { n: record.n, max: autoloopMaxBlocks, leftMs: Math.max(0, autoloopMaxMs - (now - record.firstAt)) };
  } catch { // no-excuse-ok: catch -- no counter, or a damaged one, shows no figure.
    return undefined;
  }
}
