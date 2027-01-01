import type { Hooks, PluginInput } from "@opencode-ai/plugin";
import { litHandoffPromptInjection } from "./activation-managed-prompts.ts";
import {
  assistantTokenTotal,
  autoHandoffDirective,
  autoHandoffMarker,
  autoHandoffResumeText,
  createAutoHandoffSettings,
  handoffDigestText,
  readFreshHandoff,
  type AutoHandoffRouteMode,
  type AutoHandoffResolution,
  type AutoHandoffWork
} from "./auto-handoff.ts";
import type { AutoHandoffConfig } from "./config.ts";
import { createSessionLookup, type SessionLookup } from "./session-lineage.ts";
import type { RuntimePaths } from "./state.ts";

type OpenCodeClient = PluginInput["client"];
type EventHook = NonNullable<Hooks["event"]>;
type SystemTransformHook = NonNullable<Hooks["experimental.chat.system.transform"]>;

export const compactReminder = "Handoff saved. Run /compact now.";
export const compactReminderWithResume = "Handoff saved, but OpenCode did not start the compaction. Run /compact now; the run continues by itself after it.";
export const compactionWaitsNotice = "Handoff saved. Compaction waits until the current turn of this session ends; /compact works by hand.";

// `resumed`: the one resume prompt of the crossing was sent and its turn has not started yet.
type Phase = "armed" | "crossed" | "sent" | "compacting" | "resumed" | "done";

type SessionState = {
  phase: Phase;
  root: boolean | undefined;
  model: { readonly providerID: string; readonly modelID: string; readonly agent: string | undefined } | undefined;
  observedPercent: number;
  sentAt: number | undefined;
  marker: string | undefined;
  sawActivity: boolean;
  digestArmed: boolean;
  /** The run or goal active when the handoff was asked for. */
  work: AutoHandoffWork | undefined;
  /** One resume per crossing: set when the request is sent, spent by the first compaction after it. */
  resumeArmed: boolean;
  resumedAt: number | undefined;
  resumeIdles: number;
  waitNoticeShown: boolean;
  finishing: boolean;
  /** False for a write-only crossing: the handoff is saved and the user is reminded; nothing is compacted. */
  compact: boolean;
};

export type AutoHandoffOptions = {
  readonly projectRoot: string;
  readonly paths: Pick<RuntimePaths, "autoHandoffFile">;
  readonly client: OpenCodeClient | undefined;
  readonly config: AutoHandoffConfig;
  readonly env?: NodeJS.ProcessEnv;
  readonly getSession?: SessionLookup;
  /** The start-work run or lit-loop goal this session is driving now, if any. */
  readonly activeWork?: (sessionID: string) => Promise<AutoHandoffWork | undefined>;
  /** Told about each prompt LitOpenCode sends itself, so the prompt hook does not route it as the user's text. */
  readonly onOwnText?: (text: string) => void;
  /** True from the moment the user stopped a turn until their next prompt: nothing is sent in between. */
  readonly stopped?: (sessionID: string) => boolean;
};

export type AutoHandoff = {
  readonly event: EventHook;
  /**
   * True while a turn end belongs to the handoff (request sent, compaction running, resume not yet started), so the
   * start-work driver does not send its own continuation on top of it. Ask after the idle event was handed in.
   */
  readonly holdsTurnEnd: (sessionID: string) => Promise<boolean>;
  readonly systemTransform: SystemTransformHook;
  readonly route: (text: string, mode: AutoHandoffRouteMode) => Promise<string | undefined>;
  readonly resolve: () => Promise<AutoHandoffResolution>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function failed(result: unknown): boolean {
  return isRecord(result) && result.error !== undefined && result.error !== null;
}

/**
 * Opt-in automatic handoff for OpenCode. The plugin watches each assistant message's token count,
 * waits for the turn to end once the user's percent is reached, asks the model to save a handoff
 * that carries a session-bound marker, compacts the session itself after a verified handoff, and
 * hands the handoff back through the system prompt once, after the compaction.
 */
export function createAutoHandoff(options: AutoHandoffOptions): AutoHandoff {
  const settings = createAutoHandoffSettings({
    stateFile: options.paths.autoHandoffFile,
    config: options.config,
    ...(options.env === undefined ? {} : { env: options.env })
  });
  const client = options.client;
  const getSession = options.getSession ?? createSessionLookup(client);
  const directory = options.projectRoot;
  const sessions = new Map<string, SessionState>();
  const windows = new Map<string, number>();

  function stateFor(sessionID: string): SessionState {
    let state = sessions.get(sessionID);
    if (state === undefined) {
      state = {
        phase: "armed",
        root: undefined,
        model: undefined,
        observedPercent: 0,
        sentAt: undefined,
        marker: undefined,
        sawActivity: false,
        digestArmed: false,
        work: undefined,
        resumeArmed: false,
        resumedAt: undefined,
        resumeIdles: 0,
        waitNoticeShown: false,
        finishing: false,
        compact: true
      };
      sessions.set(sessionID, state);
    }
    return state;
  }

  function toast(message: string, variant: "info" | "warning" = "info"): void {
    try {
      const pending = client?.tui?.showToast({ body: { title: "LitOpenCode auto-handoff", message, variant, duration: 8000 } });
      void pending?.catch(() => undefined);
    } catch { // no-excuse-ok: catch -- a missing or failing TUI must never stop the handoff.
    }
  }

  async function isRootSession(state: SessionState, sessionID: string): Promise<boolean> {
    if (state.root !== undefined) return state.root;
    if (getSession === undefined) return false;
    try {
      const session = await getSession(sessionID);
      if (session === undefined) return false;
      state.root = session.parentID === undefined;
      return state.root;
    } catch {
      return false;
    }
  }

  async function contextWindow(providerID: string, modelID: string): Promise<number | undefined> {
    const key = `${providerID}/${modelID}`;
    const known = windows.get(key);
    if (known !== undefined) return known;
    if (client?.config?.providers === undefined) return undefined;
    try {
      const result: unknown = await client.config.providers({ query: { directory } });
      const data = isRecord(result) ? result.data : undefined;
      const providers = isRecord(data) && Array.isArray(data.providers) ? data.providers : [];
      for (const provider of providers) {
        if (!isRecord(provider) || provider.id !== providerID || !isRecord(provider.models)) continue;
        const model = provider.models[modelID];
        const limit = isRecord(model) && isRecord(model.limit) ? model.limit.context : undefined;
        if (typeof limit === "number" && Number.isFinite(limit) && limit > 0) {
          windows.set(key, limit);
          return limit;
        }
      }
    } catch { // no-excuse-ok: catch -- an unknown window only means no percent and no action.
    }
    return undefined;
  }

  async function onMessage(info: unknown): Promise<void> {
    if (!isRecord(info) || info.role !== "assistant" || typeof info.sessionID !== "string") return;
    const sessionID = info.sessionID;
    const state = stateFor(sessionID);

    const created = isRecord(info.time) ? info.time.created : undefined;
    const since = state.phase === "sent" ? state.sentAt : state.phase === "resumed" ? state.resumedAt : undefined;
    if (since !== undefined && typeof created === "number" && created >= since) state.sawActivity = true;
    if (info.summary === true || (info.error !== undefined && info.error !== null)) return;
    const tokens = assistantTokenTotal(info);
    if (tokens === 0 || typeof info.providerID !== "string" || typeof info.modelID !== "string") return;
    state.model = {
      providerID: info.providerID,
      modelID: info.modelID,
      agent: typeof info.mode === "string" && info.mode !== "" ? info.mode : undefined
    };

    const resolved = await settings.resolve();
    if (!resolved.enabled || resolved.percent === null) return;
    if (!(await isRootSession(state, sessionID))) return;
    const window = await contextWindow(info.providerID, info.modelID);
    if (window === undefined) return;

    const reached = tokens * 100 >= resolved.percent * window;
    if (state.phase === "done" && !reached) state.phase = "armed";
    if (state.phase === "armed" && reached) {
      state.phase = "crossed";
      state.observedPercent = Math.floor((tokens * 100) / window);
    }
  }

  async function workOf(sessionID: string): Promise<AutoHandoffWork | undefined> {
    try {
      return await options.activeWork?.(sessionID);
    } catch {
      return undefined;
    }
  }

  async function sendHandoffRequest(sessionID: string, state: SessionState, compact: boolean): Promise<void> {
    state.compact = compact;
    const sentAt = Date.now();
    state.phase = "sent";
    state.sentAt = sentAt;
    state.marker = autoHandoffMarker(sessionID, sentAt);
    state.sawActivity = false;
    state.digestArmed = false;
    state.waitNoticeShown = false;
    state.work = await workOf(sessionID);
    state.resumeArmed = compact;
    const text = autoHandoffDirective(state.observedPercent, state.marker, state.work, compact);
    try {
      if (client === undefined) throw new Error("no client");
      options.onOwnText?.(text);
      const result: unknown = await client.session.promptAsync({
        path: { id: sessionID },
        query: { directory },
        body: {
          ...(state.model?.agent === undefined ? {} : { agent: state.model.agent }),
          ...(state.model === undefined ? {} : { model: { providerID: state.model.providerID, modelID: state.model.modelID } }),
          system: litHandoffPromptInjection,
          parts: [{ type: "text", text }]
        }
      });
      if (failed(result)) throw new Error("promptAsync refused");
    } catch {
      state.phase = "done";
      state.marker = undefined;
      state.resumeArmed = false;
      toast("The automatic handoff could not be started. The conversation was left as it is.", "warning");
    }
  }

  /**
   * The one resume turn of a crossing, after a compaction: only while a start-work run or lit-loop goal of this
   * session is still active, and only when the handoff that carries this crossing's marker is there to read.
   */
  async function resume(sessionID: string, state: SessionState): Promise<void> {
    if (!state.resumeArmed || state.marker === undefined || state.sentAt === undefined || options.stopped?.(sessionID) === true) return;
    state.resumeArmed = false;
    const work = await workOf(sessionID);
    if (work === undefined) return;
    const fresh = await readFreshHandoff(options.projectRoot, state.marker, state.sentAt);
    if (fresh === undefined) {
      toast("The conversation was compacted, but no handoff carrying this session's marker was found, so the run was not continued by itself. Send a message to continue.", "warning");
      return;
    }
    const text = autoHandoffResumeText(fresh.relativePath, work);
    state.phase = "resumed";
    state.resumedAt = Date.now();
    state.resumeIdles = 0;
    state.sawActivity = false;
    try {
      if (client === undefined) throw new Error("no client");
      options.onOwnText?.(text);
      const result: unknown = await client.session.promptAsync({
        path: { id: sessionID },
        query: { directory },
        body: {
          ...(state.model?.agent === undefined ? {} : { agent: state.model.agent }),
          ...(state.model === undefined ? {} : { model: { providerID: state.model.providerID, modelID: state.model.modelID } }),
          parts: [{ type: "text", text }]
        }
      });
      if (failed(result)) throw new Error("promptAsync refused");
      toast(`Compacted. Continuing ${work === "start-work" ? "the start-work run" : "the lit-loop goal"} from ${fresh.relativePath}.`);
    } catch {
      if (state.phase === "resumed") state.phase = "done";
      toast(`The conversation was compacted, but the run could not be continued by itself. Send: Read ${fresh.relativePath} and continue.`, "warning");
    }
  }

  /**
   * A compaction after this crossing's handoff ended (the plugin's own or anyone's): arm the digest and resume.
   * The phase stays `compacting` until the resume is decided, so no turn end in between slips to the driver; the
   * summarize answer and the compaction event can both arrive, and only the first one does the work.
   */
  async function finishCompaction(sessionID: string, state: SessionState): Promise<void> {
    if (state.finishing) return;
    state.finishing = true;
    state.phase = "compacting";
    state.digestArmed = true;
    try {
      await resume(sessionID, state);
    } finally {
      state.finishing = false;
      if (state.phase === "compacting") state.phase = "done";
    }
  }

  async function sessionIsBusy(sessionID: string): Promise<boolean> {
    try {
      const result: unknown = await client?.session.status({ query: { directory } });
      const data = isRecord(result) ? result.data : undefined;
      const status = isRecord(data) ? data[sessionID] : undefined;
      return isRecord(status) && typeof status.type === "string" && status.type !== "idle";
    } catch {
      return false;
    }
  }

  async function startCompaction(sessionID: string, state: SessionState): Promise<void> {
    state.phase = "compacting";
    toast("Handoff saved. Compacting the conversation now.");
    try {
      if (client === undefined || state.model === undefined) throw new Error("no model");
      const result: unknown = await client.session.summarize({
        path: { id: sessionID },
        query: { directory },
        body: { providerID: state.model.providerID, modelID: state.model.modelID }
      });
      if (failed(result)) throw new Error("summarize refused");
      if (state.phase === "compacting") await finishCompaction(sessionID, state);
    } catch {
      if (state.phase === "compacting" && !state.finishing) {
        state.phase = "done";
        toast(state.work === undefined ? compactReminder : compactReminderWithResume);
      }
    }
  }

  async function afterHandoffReply(sessionID: string, state: SessionState): Promise<void> {
    if (!state.sawActivity || state.marker === undefined || state.sentAt === undefined) return;
    if (await sessionIsBusy(sessionID)) {
      if (!state.waitNoticeShown && state.phase === "sent") {
        state.waitNoticeShown = true;
        toast(compactionWaitsNotice);
      }
      return;
    }
    if (state.phase !== "sent") return;
    const fresh = await readFreshHandoff(options.projectRoot, state.marker, state.sentAt);
    if (state.phase !== "sent") return;
    if (fresh === undefined) {
      state.phase = "done";
      state.marker = undefined;
      toast(
        "No handoff carrying this session's marker was found, so the conversation was not compacted and nothing was lost.",
        "warning"
      );
      return;
    }
    if (!state.compact) {
      // Write-only: the handoff is saved; the user compacts when they choose. The crossing is spent.
      state.phase = "done";
      state.marker = undefined;
      toast(compactReminder);
      return;
    }
    // Compaction runs in the background: the host answers the request only when it has finished.
    void startCompaction(sessionID, state);
  }

  async function onIdle(sessionID: string, statusOnly = false): Promise<void> {
    const state = sessions.get(sessionID);
    if (state === undefined || options.stopped?.(sessionID) === true) return;
    if (state.phase === "crossed") {
      const resolved = await settings.resolve();
      if (state.phase !== "crossed") return;
      if (!resolved.enabled || resolved.percent === null) {
        state.phase = "armed";
        return;
      }
      await sendHandoffRequest(sessionID, state, resolved.compact);
      return;
    }
    if (state.phase === "sent") await afterHandoffReply(sessionID, state);
    else if (state.phase === "resumed" && !statusOnly) {
      // OpenCode 1 publishes each turn end twice, as a status idle and as an idle; only the second is counted.
      // The compaction's own late turn end is held once; a second idle with no sign of the resume turn lets go.
      state.resumeIdles += 1;
      if (state.sawActivity || state.resumeIdles > 1) state.phase = "done";
    }
  }

  async function onCompacted(sessionID: string): Promise<void> {
    const state = sessions.get(sessionID);
    if (state === undefined) return;
    // A compaction that arrives before any request was sent has already freed the context.
    if (state.phase === "crossed") {
      state.phase = "armed";
      return;
    }
    if (state.marker === undefined) return;
    // The user's own /compact after the handoff (or after a refused compaction) continues the run the same way.
    if (state.phase === "sent" || state.phase === "compacting" || state.phase === "done") await finishCompaction(sessionID, state);
  }

  async function handle(hostEvent: Parameters<EventHook>[0]["event"]): Promise<void> {
    const properties: unknown = (hostEvent as { properties?: unknown }).properties;
    if (!isRecord(properties)) return;
    switch (hostEvent.type) {
      case "message.updated":
        await onMessage(properties.info);
        return;
      case "session.status": {
        const status = properties.status;
        const sessionID = properties.sessionID;
        if (typeof sessionID !== "string" || !isRecord(status)) return;
        if (status.type === "busy") {
          const state = sessions.get(sessionID);
          if (state?.phase === "sent" || state?.phase === "resumed") state.sawActivity = true;
        } else if (status.type === "idle") {
          await onIdle(sessionID, true);
        }
        return;
      }
      case "session.idle":
        if (typeof properties.sessionID === "string") await onIdle(properties.sessionID);
        return;
      case "session.compacted":
        if (typeof properties.sessionID === "string") await onCompacted(properties.sessionID);
        return;
      case "session.deleted": {
        const info = properties.info;
        if (isRecord(info) && typeof info.id === "string") sessions.delete(info.id);
        return;
      }
      default:
        return;
    }
  }

  // The host publishes a turn's final usage update and its idle event in the same millisecond and does
  // not wait for a hook to finish, so handling them in parallel would let the idle event overtake the
  // usage update it depends on.
  let queue: Promise<void> = Promise.resolve();
  const event: EventHook = ({ event: hostEvent }) => {
    const run = queue.then(() => handle(hostEvent));
    queue = run.catch(() => undefined);
    return run;
  };

  const systemTransform: SystemTransformHook = async (input, output) => {
    if (typeof input.sessionID !== "string" || input.sessionID === "") return;
    const state = sessions.get(input.sessionID);
    if (state === undefined || !state.digestArmed || state.marker === undefined || state.sentAt === undefined) return;
    const { marker, sentAt } = state;
    state.digestArmed = false;
    state.marker = undefined;
    const fresh = await readFreshHandoff(options.projectRoot, marker, sentAt);
    if (fresh === undefined || !Array.isArray(output.system)) return;
    output.system.push(handoffDigestText(fresh.relativePath, fresh.text));
  };

  const holdsTurnEnd = async (sessionID: string): Promise<boolean> => {
    await queue;
    const state = sessions.get(sessionID);
    if (state === undefined) return false;
    return state.phase === "sent" || state.phase === "compacting" || (state.phase === "resumed" && !state.sawActivity);
  };

  return { event, holdsTurnEnd, systemTransform, route: settings.route, resolve: settings.resolve };
}
