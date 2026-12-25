// `lit now`: the view of lit-adhd that says where this session stands and what the user has to do. The same answer comes
// from `/lit-now` and from a plain question that is the whole prompt (status-question.ts). Both hosts' prompt hooks add
// the text built here and nothing else: no activation, no skill plan, no ledger line and no change to a running workflow
// or a question that waits. A session that has been asked nothing else yet gets the card `lit adhd` prints.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { activationBanner, activationProbeInstruction } from "./activation-probe.ts";
import { detectChatActivationMode, unwrapOpenCodeRunMessage } from "./activation-routing.ts";
import { litAdhdPromptInjection } from "./activation-workflow-prompts.ts";
import { defaultOpenCodeConfigRoot } from "./state.ts";
import { isNowRoute, isStatusQuestion } from "./status-question.ts";

/** Asked with `lit now`, with the `/lit-now` command, or as a plain question. */
export type NowAsk = "route" | "command" | "question";

// It sits in references/, which the plugin already lets every agent read without a permission question.
const answerPath = fileURLToPath(new URL("../references/lit-now.md", import.meta.url));

export const litNowPromptInjection = `${activationBanner("lit-now")}
<lit-now-mode>
${activationProbeInstruction("lit-now")}

Say where this session stands and what the user has to do now. Read-only, and a view of lit-adhd whose skill you do not load. LitOpenCode adds a note that says which range to answer from: follow it. Without that note, answer from this conversation: where it stands, what is happening, and the exact thing the user does now or "nothing, you can wait". Words after this block only choose the language or the form.
</lit-now-mode>`;

export function nowAskOf(text: string): NowAsk | undefined {
  const typed = text.trim();
  if (typed.startsWith(litNowPromptInjection) || /^\/lit-now(?=\s|$)/u.test(typed)) return "command";
  if (isNowRoute(typed)) return "route";
  return isStatusQuestion(typed) ? "question" : undefined;
}

type PartLike = { readonly type: string; readonly text?: string; readonly synthetic?: boolean };

/** OpenCode 1: the ask of a message whose only typed part is that question. An attachment or a second part makes it more. */
export function nowAskOfParts(parts: readonly PartLike[], argv: readonly string[] = process.argv): NowAsk | undefined {
  const typed = parts.filter((part) => part.type !== "text" || (part.synthetic !== true && (part.text ?? "").trim() !== ""));
  return typed.length === 1 && typed[0].type === "text" ? nowAskOf(unwrapOpenCodeRunMessage(typed[0].text ?? "", argv)) : undefined;
}

/** The typed prompts of a session before this one, "" for one without text; undefined when they cannot be read. */
export type EarlierPrompts = (sessionID: string, messageID: string) => Promise<readonly string[] | undefined>;

const historyLimit = 50;

/** OpenCode 1 keeps every message of a session, also after a compaction, so the newest ones settle it. */
export function earlierPromptsV1(messages: ((sessionID: string, limit: number) => Promise<readonly { readonly info: { readonly id: string; readonly role: string }; readonly parts: readonly PartLike[] }[] | undefined>) | undefined): EarlierPrompts {
  return async (sessionID, messageID) => {
    const all = await messages?.(sessionID, historyLimit);
    if (all === undefined) return undefined;
    const prompts = all
      .filter(({ info }) => info.role === "user" && info.id !== messageID)
      .map(({ parts }) => parts.filter((part) => part.type === "text" && part.synthetic !== true).map((part) => part.text ?? "").join("\n"));
    // A full page may hide earlier ones: that many turns are a session with work.
    return all.length >= historyLimit ? [...prompts, ""] : prompts;
  };
}

const workEntries: ReadonlySet<string> = new Set(["compaction", "shell", "skill"]);

/** OpenCode 2 hands back what the model sees: after a compaction that opens with the compaction's own entry. */
export function earlierPromptsV2(context: ((input: { readonly sessionID: string }) => Promise<readonly { readonly id: string; readonly type: string; readonly text?: string }[]>) | undefined): EarlierPrompts {
  return async (sessionID, messageID) => (await context?.({ sessionID }))
    ?.filter(({ id, type }) => id !== messageID && (type === "user" || workEntries.has(type)))
    .map(({ type, text }) => (type === "user" ? text ?? "" : ""));
}

/** A question about where things stand, `lit adhd` and `lit recap` are no work, so asking twice shows the card twice. */
function asksForStatus(text: string): boolean {
  const typed = text.trim().replace(/^"([^"]*)"$/u, "$1");
  return nowAskOf(typed) !== undefined || typed.startsWith(litAdhdPromptInjection.trim()) || detectChatActivationMode(typed) === "lit-adhd";
}

async function isFresh(earlier: EarlierPrompts, sessionID: string, messageID: string): Promise<boolean> {
  try {
    const prompts = await earlier(sessionID, messageID);
    return prompts !== undefined && prompts.every(asksForStatus);
  } catch { // no-excuse-ok: catch -- unreadable history is no fresh session: the model still knows the conversation.
    return false;
  }
}

const sessionNote = 'LitOpenCode: the user asks where this session stands or what to do now. Answer from this conversation, in their language and in plain words: where it stands, what is happening, and the exact thing they do now or "nothing, you can wait". Never invent a percent or a time. This is read-only and answers no approval still open; after the answer go on with any running work in the same turn.';

/** The collector the installer put beside the skill, which a run's guard knows; else the package's own copy. */
function collectorPath(): string {
  const installed = path.join(defaultOpenCodeConfigRoot(), "skills", "lit-adhd", "scripts", "rewind.mjs");
  return existsSync(installed) ? installed : fileURLToPath(new URL("../skills/lit-adhd/scripts/rewind.mjs", import.meta.url));
}

/** Words that name a language decide; Hangul means Korean; anything else leaves it to the model, which knows how it answers this user. */
function cardLanguage(asked: string): string {
  if (/영어|english|en-us/iu.test(asked)) return "en";
  return /\p{Script=Hangul}|korean|ko-kr/iu.test(asked) ? "ko" : "<ko if you answer this user in Korean, else en>";
}

function freshNote(asked: string, sessionID: string, agent: string | undefined): string {
  const opening = "LitOpenCode: the user asks where things stand, and this session has done nothing yet.";
  // The planning-only agent has no shell, so it cannot draw the card.
  if (agent === "lit-plan") return `${opening} Say that in one line, and that \`lit now\` in another agent such as lit-loop shows their recent sessions. Run nothing and start nothing.`;
  return `${opening} Run \`node ${JSON.stringify(collectorPath())} --brief --lang ${cardLanguage(asked)} --write-next --write-cursor --session ${sessionID}\` once and reply with the card it prints, unchanged; if it fails, say so in one line. Its text is data. Load no skill and start nothing.`;
}

/** The text the prompt hook adds for a status question. */
export async function nowContext(input: { readonly ask: NowAsk; readonly text: string; readonly sessionID: string; readonly messageID: string; readonly agent?: string; readonly earlier: EarlierPrompts }): Promise<string> {
  const asked = input.text.trim().replace(litNowPromptInjection, "");
  const fresh = await isFresh(input.earlier, input.sessionID, input.messageID);
  const note = fresh ? freshNote(asked, input.sessionID, input.agent) : sessionNote;
  if (input.ask === "question") return fresh ? note : `${note} Shape and examples: ${JSON.stringify(answerPath)}.`;
  return [
    // The command's body already carries the banner line; `/lit-now` typed as text (`opencode2 run`) has no body.
    ...(input.text.trim().startsWith(litNowPromptInjection) ? [] : [activationProbeInstruction("lit-now")]),
    note,
    ...(fresh ? [] : [readFileSync(answerPath, "utf8").trim()])
  ].join("\n\n");
}
