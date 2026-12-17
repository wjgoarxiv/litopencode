// X23: the first turn of a session names the newest saved plan (plans/<slug>.md written by save-plan, a regular
// file that passes the stored-plan check) and its open rows, so "go on" finds it. The host gives the plugin the
// project root even when OpenCode starts in a nested folder. A session that owns a start-work run is never pointed
// at another plan. Any read failure gives no notice.
import { resolveLatestDurablePlan } from "./durable-plan.ts";

export function createPlanNotice(options: { readonly projectRoot: string; readonly ownerOf: () => Promise<string | undefined> }) {
  const told = new Set<string>();

  async function systemText(sessionID: string): Promise<readonly string[]> {
    if (told.has(sessionID)) return [];
    told.add(sessionID);
    try {
      if ((await options.ownerOf()) === sessionID) return [];
      const plan = await resolveLatestDurablePlan(options.projectRoot);
      if (plan === undefined) return [];
      const open = (plan.text.match(/^- \[ \] /gmu) ?? []).length;
      if (open === 0) return [];
      return [`Newest saved plan: ${plan.relativePath} (${open} open row${open === 1 ? "" : "s"}). Discovery only: it is not started; /start-work ${plan.relativePath} starts it.`];
    } catch {
      return [];
    }
  }

  function forget(sessionID: string): void {
    told.delete(sessionID);
  }

  return { systemText, forget };
}
