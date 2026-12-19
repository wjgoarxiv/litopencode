// X23: the first turn of a session names the newest saved plan (plans/<slug>.md written by save-plan, a regular
// file that passes the stored-plan check), or the newer plan a bare /start-work would pick instead, and its open rows, so "go on" finds it. The host gives the plugin the
// project root even when OpenCode starts in a nested folder. A session that owns a start-work run is never pointed
// at another plan. Any read failure gives no notice.
import fs from "node:fs/promises";
import path from "node:path";
import { resolveLatestDurablePlan } from "./durable-plan.ts";
import { latestKnownPlan } from "./start-work-typed.ts";

export function createPlanNotice(options: { readonly projectRoot: string; readonly ownerOf: () => Promise<string | undefined> }) {
  const told = new Set<string>();

  async function systemText(sessionID: string): Promise<readonly string[]> {
    if (told.has(sessionID)) return [];
    told.add(sessionID);
    try {
      if ((await options.ownerOf()) === sessionID) return [];
      const plan = await resolveLatestDurablePlan(options.projectRoot);
      if (plan === undefined) return [];
      const newest = (await latestKnownPlan(options.projectRoot, sessionID))?.plan ?? plan.relativePath;
      const text = newest === plan.relativePath ? plan.text : await fs.readFile(path.join(options.projectRoot, newest), "utf8");
      const open = (text.match(/^- \[ \] /gmu) ?? []).length;
      if (open === 0) return [];
      return [`Newest ${newest === plan.relativePath ? "saved " : ""}plan: ${newest} (${open} open row${open === 1 ? "" : "s"}). Discovery only: it is not started; /start-work ${newest} starts it.`];
    } catch {
      return [];
    }
  }

  function forget(sessionID: string): void {
    told.delete(sessionID);
  }

  return { systemText, forget };
}
