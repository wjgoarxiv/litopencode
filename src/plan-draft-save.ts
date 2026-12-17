// Q08: a finished lit-plan reply never lives only in chat. The lit-plan agent may not write files, so at the turn
// end LitOpenCode writes the reply itself as a draft under .litopencode/plans/drafts/<date>-<slug>.md (apart from saved plans) when it holds at
// least one `- [ ] N.` task row and no interview question (`Q1. ...?`). The draft approves nothing: approval still
// goes through /start-work save-plan. An existing draft with other text is never overwritten; the new one gets a
// numbered name.
import fs from "node:fs";
import path from "node:path";
import { runtimeDirectoryName } from "./state.ts";

export type PlanDraftDecision = { readonly kind: "none" } | { readonly kind: "saved"; readonly relativePath: string; readonly text: string };

const taskRow = /^- \[ \] \d+\. \S/mu;
const interviewQuestion = /^Q\d+\.\s.+\?\s*$/mu;

function slugOf(reply: string): string {
  const title = /^# (.+)$/mu.exec(reply)?.[1] ?? "plan";
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "").slice(0, 48);
  return slug === "" ? "plan" : slug;
}

export function createPlanDraftSaver(options: { readonly projectRoot: string; readonly now?: () => Date }) {
  const replies = new Map<string, string>();

  function text(sessionID: string, reply: string): void {
    replies.set(sessionID, reply);
  }

  async function turnEnd(sessionID: string, agent: string | undefined): Promise<PlanDraftDecision> {
    const reply = replies.get(sessionID);
    replies.delete(sessionID);
    if (agent !== "lit-plan" || reply === undefined || !taskRow.test(reply) || interviewQuestion.test(reply)) return { kind: "none" };
    const body = `${reply.trimEnd()}\n`;
    const dir = path.join(options.projectRoot, runtimeDirectoryName, "plans", "drafts");
    const base = `${(options.now?.() ?? new Date()).toISOString().slice(0, 10)}-${slugOf(reply)}`;
    try {
      fs.mkdirSync(dir, { recursive: true });
      for (let n = 1; n < 100; n += 1) {
        const name = n === 1 ? `${base}.md` : `${base}-${n}.md`;
        const file = path.join(dir, name);
        if (fs.existsSync(file) && fs.readFileSync(file, "utf8") !== body) continue;
        fs.writeFileSync(file, body, { flag: fs.existsSync(file) ? "r+" : "wx" });
        const relativePath = path.relative(options.projectRoot, file);
        return { kind: "saved", relativePath, text: `LitOpenCode saved this plan as a draft at ${relativePath} (not approved). Approve it with /start-work save-plan, or ask for changes.` };
      }
    } catch { // no-excuse-ok: catch -- a draft that cannot be written leaves the plan in chat as before.
    }
    return { kind: "none" };
  }

  function forget(sessionID: string): void {
    replies.delete(sessionID);
  }

  return { text, turnEnd, forget };
}
