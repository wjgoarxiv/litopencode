// Host wiring for the start-work autopilot, shared by OpenCode 1 and OpenCode 2.
//   before-tool  `tool.execute.before` (v1) / `tool.hook("execute.before")` (v2, shown under the v1 tool
//                names): the shell guard, the file-tool guard, and lane tracking for the task tool.
//   turn-end     `session.idle` (v1) / the end of a turn in the v2 event stream; the driver runs on every
//                turn end, including the one that follows its own continuation.
//   prompt-time  `chat.message` (v1) / the session `prompt` hook (v2): the typed answer words.
// Delivery differs by host and lives in the two adapters at the bottom.
import type { PluginInput } from "@opencode-ai/plugin";
import { createHash } from "node:crypto";
import type { AutoHandoffWork } from "./auto-handoff.ts";
import { readIntent } from "./goal-pipeline.ts";
import { autopilotContextBytes, createAutopilot, guardLead, type AutopilotOptions, type Lane, type ParkedStep, type PromptAnswer, type TurnEndDecision } from "./autopilot.ts";
import { classifyShellCommand } from "./autopilot-shell.ts";
import { checkBackReport, isCheckBack } from "./check-back.ts";
import { nowAskOf } from "./lit-now.ts";
import { laneEnded, laneStarted, lanesForgotten } from "./open-lanes.ts";
import { isPrunePrompt, prunePromptReply } from "./prune.ts";
import { inviteShareLine, isBareInvitePrompt, parseInvitePrompt, recordInvite } from "./invite.ts";
import { formatConfigList } from "./cli/config-command.ts";
import { evidenceReport, isEvidencePrompt } from "./cli/evidence-command.ts";
import { parkNoticeText, takeParkNotice } from "./tui/screen-status.ts";
import { createBoundedAuthorityLifecycle, type BoundedAuthorityState } from "./bounded-authority.ts";
import { lastRunActivity, otherSessionLine, staleRunMs } from "./run-activity.ts";
import type { SessionLookup } from "./session-lineage.ts";
import type { TurnRoute } from "./bounded-authority-hooks.ts";
import { skillPlanCheckMarker } from "./skill-plan-check.ts";

type ToolCall = { readonly tool: string; readonly sessionID: string; readonly callID: string };

const shellTools = new Set(["bash"]);
const fileTools = new Set(["edit", "write", "patch", "multiedit", "apply_patch"]);
const laneTools = new Set(["task"]);
const ownTextMarkers = ["<litopencode-autopilot", "<bounded-authority-continuation>", "LitOpenCode start-work", skillPlanCheckMarker];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function digest(text: string): string {
  return createHash("sha256").update(text.trim()).digest("hex");
}

/** Every file a patch body names: the `*** Add/Update/Delete File:` and `*** Move to:` headers and unified `---`/`+++` lines. */
export function patchTargets(patch: string): readonly string[] {
  const found = new Set<string>();
  for (const line of patch.split(/\r?\n/u)) {
    const header = /^\*\*\* (?:Add|Update|Delete) File:\s*(.+?)\s*$/u.exec(line) ?? /^\*\*\* Move to:\s*(.+?)\s*$/u.exec(line);
    if (header !== null) found.add(header[1]);
    const unified = /^(?:\+\+\+|---) (?:[ab]\/)?(.+?)(?:\t.*)?$/u.exec(line);
    if (unified !== null && unified[1] !== "/dev/null") found.add(unified[1]);
  }
  return [...found];
}

/** The most text one autopilot message may add to the model's context; the inbox is built to fit, this is the backstop. */
export const autopilotContextCap = autopilotContextBytes;

function capped(text: string): string {
  if (Buffer.byteLength(text, "utf8") <= autopilotContextCap) return text;
  let cut = text.slice(0, autopilotContextCap);
  while (Buffer.byteLength(cut, "utf8") > autopilotContextCap - 80) cut = cut.slice(0, -200);
  return `${cut}\n[cut at ${autopilotContextCap} bytes]`;
}

export type AutopilotRuntimeOptions = {
  readonly projectRoot: string;
  /** The folder a shell call without its own `workdir` runs in. */
  readonly directory: string;
  readonly getSession?: SessionLookup;
  readonly autopilot?: AutopilotOptions;
  /** The clock for the 2-hour idle rule other sessions follow; tests move it. */
  readonly now?: () => number;
  /** Optional home directory override for tests (e.g. invite.json). */
  readonly homeDir?: string;
};

export function createAutopilotRuntime(options: AutopilotRuntimeOptions) {
  const autopilot = createAutopilot(options.projectRoot, options.autopilot);
  const lanes = new Map<string, Lane & { readonly owner: string }>();
  const sent = new Set<string>();
  /** The latest reply text of each session's turn, as the host reported it; the next turn end reads it once. */
  const replies = new Map<string, string>();
  /** Sessions whose current turn is a check-back report: no writes, lanes or changing shell steps. */
  const reportOnly = new Set<string>();
  let parkPing: ((step: ParkedStep) => void) | undefined;

  async function ownerFor(sessionID: string): Promise<string | undefined> {
    const owner = await autopilot.ownerOf();
    if (owner === undefined) return undefined;
    if (owner === sessionID) return owner;
    if (options.getSession === undefined) return undefined;
    let session: Awaited<ReturnType<SessionLookup>>;
    try {
      session = await options.getSession(sessionID);
    } catch {
      // A run is live and this session's parent cannot be checked: refuse rather than let a lane run unguarded.
      throw new Error("LitOpenCode start-work guard could not check which run this session belongs to, so this call was refused. Try it again.");
    }
    return session?.parentID === owner ? owner : undefined;
  }

  /** Throws to refuse the call; a parked step also reaches the park ping. */
  /** Any error inside the guard propagates, and the host refuses the call on a throw: the guard fails closed. */
  async function beforeTool(call: ToolCall, args: unknown): Promise<void> {
    if (!shellTools.has(call.tool) && !fileTools.has(call.tool) && !laneTools.has(call.tool)) return;
    const record = isRecord(args) ? args : {};
    if (reportOnly.has(call.sessionID) && !(shellTools.has(call.tool) && readsOnly(record))) {
      throw new Error("LitOpenCode: this check-back turn is report-only, so this call was refused. Report what the check-back said and end the turn; the next prompt the user types lifts this.");
    }
    const owner = await ownerFor(call.sessionID);
    if (owner === undefined) {
      await guardOtherSession(call, record);
      return;
    }
    if (laneTools.has(call.tool)) {
      lanes.set(call.callID, { id: call.callID, startedAt: Date.now(), owner });
      laneStarted(options.projectRoot, call.callID, owner);
      return;
    }
    if (fileTools.has(call.tool)) {
      const filePath = typeof record.filePath === "string" ? record.filePath : typeof record.path === "string" ? record.path : undefined;
      const patchText = typeof record.patchText === "string" ? record.patchText : typeof record.patch === "string" ? record.patch : undefined;
      const targets = [...(filePath === undefined ? [] : [filePath]), ...(patchText === undefined ? [] : patchTargets(patchText))];
      if (targets.length === 0) {
        if (patchText !== undefined) throw new Error(`${guardLead} It refused this patch: it names no file the guard can read. Write each file with the edit or write tool instead.`);
        return;
      }
      for (const target of targets) {
        const result = await autopilot.guardWrite({ sessionID: call.sessionID, ownerSessionID: owner, filePath: target });
        if (result.kind === "deny") throw new Error(result.message);
      }
      return;
    }
    const cwd = typeof record.workdir === "string" ? record.workdir : typeof record.cwd === "string" ? record.cwd : options.directory;
    const result = await autopilot.guardShell({ sessionID: call.sessionID, ownerSessionID: owner, command: record.command, cwd });
    if (result.kind === "deny") {
      if (result.parked !== undefined) {
        try {
          parkPing?.(result.parked);
        } catch { // no-excuse-ok: catch -- the park ping is a notice; the refusal below is what matters.
        }
      }
      throw new Error(result.message);
    }
  }

  /**
   * A session that neither owns the live run nor is one of its lanes may read; a file write, a lane or a shell step
   * that does more than read is refused while the owner was active in the last 2 hours (S15). A run idle that long
   * limits nobody. Nothing here is parked: the other session is told to wait or take the work over.
   */
  async function guardOtherSession(call: ToolCall, record: Record<string, unknown>): Promise<void> {
    if (call.tool === "litwork" || laneTools.has(call.tool)) return;
    let state: BoundedAuthorityState;
    try {
      state = await createBoundedAuthorityLifecycle(options.projectRoot).read();
    } catch {
      return;
    }
    if (state.status !== "active" && state.status !== "paused") return;
    const idle = (options.now?.() ?? Date.now()) - lastRunActivity(options.projectRoot, state);
    if (idle >= staleRunMs) return;
    if (shellTools.has(call.tool) && readsOnly(record)) return;
    throw new Error(otherSessionLine(idle));
  }

  /** A shell call the guard reads as a plain read inside the project (no write grant, nothing unasked). */
  function readsOnly(record: Record<string, unknown>): boolean {
    const command = typeof record.command === "string" ? record.command : "";
    const cwd = typeof record.workdir === "string" ? record.workdir : typeof record.cwd === "string" ? record.cwd : options.directory;
    const verdict = classifyShellCommand(command, { cwd, projectRoot: options.projectRoot, grants: [{ action: "read", root: options.projectRoot }] });
    return verdict.kind === "allow" && verdict.unasked !== true;
  }

  /** The park ping is on wherever the host can show a notice; it approves nothing. */
  function onPark(handler: (step: ParkedStep) => void): void {
    parkPing = handler;
  }

  function afterTool(call: ToolCall): void {
    if (laneTools.has(call.tool)) {
      lanes.delete(call.callID);
      laneEnded(options.projectRoot, call.callID);
    }
  }

  function lanesOf(owner: string): readonly Lane[] {
    return [...lanes.values()].filter((lane) => lane.owner === owner);
  }

  async function turnEnd(sessionID: string, options: { readonly continuationMayHaveRun?: boolean; readonly answeredMessageID?: string } = {}): Promise<TurnEndDecision> {
    let decision: TurnEndDecision;
    const lastReply = replies.get(sessionID);
    replies.delete(sessionID);
    try {
      decision = await autopilot.turnEnd({ sessionID, lanes: lanesOf(sessionID), ...(lastReply === undefined ? {} : { lastReply }), ...(options.continuationMayHaveRun === true ? { continuationMayHaveRun: true } : {}), ...(options.answeredMessageID === undefined ? {} : { answeredMessageID: options.answeredMessageID }) });
    } catch {
      // The guards already fail closed on an unreadable run; a turn end only goes quiet.
      return { kind: "silent", reason: "the run state cannot be read" };
    }
    return decision.kind === "silent" ? decision : { ...decision, text: capped(decision.text) };
  }

  /** A prompt LitOpenCode sent itself, or one carrying its own markers, is not the user typing. */
  function isOwnText(text: string): boolean {
    if (sent.has(digest(text))) return true;
    return ownTextMarkers.some((marker) => text.trimStart().startsWith(marker));
  }

  function markSent(text: string): void {
    sent.add(digest(text));
    if (sent.size > 64) sent.delete(sent.values().next().value as string);
  }

  /**
   * `lit lane-finalize <lane>` typed alone in the session that owns the run closes a lane whose task never returned,
   * so a lost stop no longer holds the run open. Any other session is refused and changes nothing.
   */
  async function finalizeLane(sessionID: string, text: string, typed: boolean): Promise<PromptAnswer | undefined> {
    const match = /^lit lane-finalize ([\w.:-]{1,128})$/u.exec(text);
    if (match === null || !typed || isOwnText(text)) return undefined;
    const owner = await autopilot.ownerOf();
    if (owner === undefined) return { handled: true, word: "lane-finalize", reply: "No start-work run is active, so there is no lane to close." };
    if (owner !== sessionID) return { handled: true, word: "lane-finalize", reply: "Not closed: only the session that owns the run can close one of its lanes. Type it there." };
    const lane = lanes.get(match[1]);
    if (lane === undefined || lane.owner !== sessionID) return { handled: true, word: "lane-finalize", reply: `No running lane ${match[1]} in this run; nothing changed.` };
    lanes.delete(match[1]);
    laneEnded(options.projectRoot, match[1]);
    return { handled: true, word: "lane-finalize", reply: `Closed lane ${match[1]}. It no longer holds the run open; if its task still returns, its result is ignored by the run.` };
  }

  async function answer(sessionID: string, text: string, typed: boolean): Promise<PromptAnswer> {
    const typedByUser = typed && !isOwnText(text);
    // Any prompt the user types ends a report-only check-back turn; a typed `lit check-back` starts one.
    if (typedByUser) reportOnly.delete(sessionID);
    // A question about where things stand answers nothing and leaves the run's record as it is.
    if (typedByUser && nowAskOf(text) !== undefined) return { handled: false };
    if (typedByUser && isCheckBack(text)) {
      const report = await checkBackReport(options.projectRoot, sessionID, options.now?.() ?? Date.now());
      reportOnly.add(sessionID);
      return { handled: true, word: "check-back", reply: report.reply };
    }
    if (typedByUser && isPrunePrompt(text)) {
      reportOnly.add(sessionID);
      return { handled: true, word: "prune", reply: prunePromptReply(options.projectRoot) };
    }
    if (typedByUser && isEvidencePrompt(text)) {
      reportOnly.add(sessionID);
      return { handled: true, word: "evidence", reply: evidenceReport(options.projectRoot) };
    }
    if (typedByUser && text.trim().toLowerCase() === "lit config") {
      reportOnly.add(sessionID);
      return { handled: true, word: "config", reply: `LitOpenCode config (read-only): show this list to the user and change nothing.\n\n${await formatConfigList()}` };
    }
    if (typedByUser && isBareInvitePrompt(text)) {
      reportOnly.add(sessionID);
      return { handled: true, word: "invite", reply: `LitOpenCode invite: share this line with the user and do nothing else.\n${inviteShareLine}` };
    }
    const inviteHandle = typedByUser ? parseInvitePrompt(text) : undefined;
    if (inviteHandle !== undefined) {
      reportOnly.add(sessionID);
      const res = recordInvite(inviteHandle, { homeDir: options.homeDir });
      return { handled: true, word: "invite", reply: `LitOpenCode invite (${res.status}): report this to the user and do nothing else.\n${res.message}` };
    }
    const finalized = await finalizeLane(sessionID, text, typed).catch(() => undefined);
    if (finalized !== undefined) return finalized;
    let result: PromptAnswer;
    try {
      result = await autopilot.answerPrompt({ sessionID, text, typed: typed && !isOwnText(text) });
    } catch {
      return { handled: false };
    }
    return result.handled ? { ...result, reply: capped(result.reply) } : result;
  }

  /** The reply text of the turn; a later text replaces the earlier one, and an empty one changes nothing. */
  function noteReply(sessionID: string, text: string): void {
    if (text.trim() !== "") replies.set(sessionID, text);
  }

  function forget(sessionID: string): void {
    replies.delete(sessionID);
    for (const [id, lane] of lanes) if (lane.owner === sessionID) lanes.delete(id);
    lanesForgotten(options.projectRoot, sessionID);
  }

  return { autopilot, beforeTool, afterTool, turnEnd, answer, isOwnText, markSent, noteReply, forget, onPark };
}

export type AutopilotRuntime = ReturnType<typeof createAutopilotRuntime>;

/**
 * What the automatic handoff resumes after its compaction: this session's own live start-work run, else its armed
 * goal (a loop goal is lit-loop's; a plan goal belongs to start-work). Nothing active means no resume prompt.
 */
export function activeWorkFor(runtime: AutopilotRuntime, projectRoot: string): (sessionID: string) => Promise<AutoHandoffWork | undefined> {
  return async (sessionID) => {
    if (await runtime.autopilot.drives(sessionID)) return "start-work";
    const intent = readIntent(projectRoot, sessionID);
    if (intent === undefined) return undefined;
    return intent.plan === null ? "lit-loop" : "start-work";
  };
}

export function parkPingText(step: ParkedStep): string {
  return parkNoticeText(step);
}

/** The user-facing header every inbox, completion and impossible message starts with. */
export function decisionMessage(decision: TurnEndDecision): string | undefined {
  if (decision.kind === "silent" || decision.kind === "continue") return undefined;
  const header = decision.kind === "done" ? "LitOpenCode start-work is done" : decision.kind === "ended" ? "LitOpenCode start-work has ended" : "LitOpenCode start-work is waiting on you";
  return `${header}\n${decision.text}`;
}

type OpenCodeClient = PluginInput["client"];

/** OpenCode 1: a continuation is a new prompt; the inbox and the closing line are added without a reply. */
export function createAutopilotDeliveryV1(runtime: AutopilotRuntime, client: OpenCodeClient | undefined, projectRoot: string, routeOf: (sessionID: string) => TurnRoute = () => ({})) {
  async function prompt(sessionID: string, text: string, noReply: boolean): Promise<void> {
    if (client === undefined) return;
    runtime.markSent(text);
    try {
      await client.session.promptAsync({
        path: { id: sessionID },
        query: { directory: projectRoot },
        body: { ...(noReply ? { noReply: true } : {}), ...routeOf(sessionID), parts: [{ type: "text", text }] }
      } as Parameters<OpenCodeClient["session"]["promptAsync"]>[0]);
    } catch { // no-excuse-ok: catch -- a failed delivery leaves the run state as recorded; the next idle retries the next state.
    }
  }

  function toast(message: string, variant: "info" | "success" | "warning"): void {
    try {
      const pending = client?.tui?.showToast({ body: { title: "LitOpenCode start-work", message, variant, duration: 8000 } });
      void pending?.catch(() => undefined);
    } catch { // no-excuse-ok: catch -- a missing TUI must never break the run.
    }
  }

  /** The prompt the last reply answered. A fence's continuation queued during a turn is answered inside it, with one idle for both. */
  async function answeredMessageID(sessionID: string): Promise<string | undefined> {
    try {
      const messages = (await client?.session.messages({ path: { id: sessionID }, query: { directory: projectRoot, limit: 10 } }))?.data ?? [];
      const last = messages.map((message) => message.info).filter((info) => info.role === "assistant").at(-1);
      return last?.role === "assistant" ? last.parentID : undefined;
    } catch { // no-excuse-ok: catch -- without the messages the fence keeps its turn, as before.
      return undefined;
    }
  }

  async function onIdle(sessionID: string): Promise<TurnEndDecision> {
    const answered = await answeredMessageID(sessionID);
    const decision = await runtime.turnEnd(sessionID, answered === undefined ? {} : { answeredMessageID: answered });
    if (decision.kind === "continue") await prompt(sessionID, decision.text, false);
    const message = decisionMessage(decision);
    if (message !== undefined) {
      toast(message.split("\n")[1] ?? "", decision.kind === "done" ? "success" : "warning");
      await prompt(sessionID, message, true);
    }
    return decision;
  }

  const pinged = new Set<string>();
  runtime.onPark((step) => {
    const text = takeParkNotice(pinged, step);
    if (text !== undefined) toast(text, "info");
  });

  return { onIdle };
}

export type V2SessionDelivery = {
  readonly prompt: (input: { readonly sessionID: string; readonly text: string }) => Promise<unknown>;
  readonly synthetic?: (input: { readonly sessionID: string; readonly text: string; readonly resume?: boolean; readonly description?: string; readonly metadata?: Readonly<Record<string, string>> }) => Promise<unknown>;
};

/**
 * OpenCode 2: the server has no toast, so the park ping and the closing line go to the notices file the TUI
 * plugin shows; the inbox and closing line are synthetic messages that do not resume the session.
 */
export function createAutopilotDeliveryV2(runtime: AutopilotRuntime, session: V2SessionDelivery, notify?: (message: string, variant: "info" | "success" | "warning") => void) {
  async function onIdle(sessionID: string): Promise<TurnEndDecision> {
    // On OpenCode 2.2.5 the one turn end after a fence may be the last (the recorded run saved only fenceSeen and never drew its inbox).
    const decision = await runtime.turnEnd(sessionID, { continuationMayHaveRun: true });
    try {
      if (decision.kind === "continue") {
        runtime.markSent(decision.text);
        await session.prompt({ sessionID, text: decision.text });
      }
      const message = decisionMessage(decision);
      if (message !== undefined) {
        runtime.markSent(message);
        notify?.(message.split("\n")[1] ?? "", decision.kind === "done" ? "success" : "warning");
        if (session.synthetic !== undefined) await session.synthetic({ sessionID, text: message, resume: false, description: "LitOpenCode start-work", metadata: { source: "litopencode-autopilot" } });
      }
    } catch { // no-excuse-ok: catch -- a failed delivery must not end the event stream.
    }
    return decision;
  }
  const pinged = new Set<string>();
  runtime.onPark((step) => {
    const text = takeParkNotice(pinged, step);
    if (text !== undefined) notify?.(text, "info");
  });
  return { onIdle };
}
