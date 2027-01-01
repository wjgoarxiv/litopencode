// The OpenCode 2 event stream. OpenCode 2 gives plugins no `event` hook; the plugin subscribes itself and
// the subscription ends when the plugin instance is cleaned up. Two OpenCode 1 state machines run on it:
// bounded-authority progress, now read from the finished assistant text (`session.text.ended`), and the
// automatic handoff, which keeps its OpenCode 1 logic and is fed translated events plus a small client
// that maps its calls onto the OpenCode 2 session API.
import type { PluginInput } from "@opencode-ai/plugin";
import { createAutoHandoff, type AutoHandoff } from "../auto-handoff-hooks.ts";
import {
  LifecycleConflictError,
  LifecycleSafetyError,
  createBoundedAuthorityLifecycle,
  parseFencedProgress,
  type BoundedAuthorityOptions
} from "../bounded-authority.ts";
import type { AutoHandoffWork } from "../auto-handoff.ts";
import type { AutoHandoffConfig } from "../config.ts";
import type { SessionLookup } from "../session-lineage.ts";
import { markLiveness } from "../session-liveness.ts";
import type { RuntimePaths } from "../state.ts";
import { appendNotice, type NoticeVariant } from "./notices.ts";

export type StreamEvent = { readonly type: string; readonly data?: unknown };

export type EventDomainLike = {
  readonly subscribe: (options?: { readonly signal?: AbortSignal }) => AsyncIterable<StreamEvent>;
};

export type ModelInfoLike = { readonly providerID: string; readonly modelID?: string; readonly id: string; readonly limit?: { readonly context?: number } };

export type EventSessionLike = {
  readonly prompt: (input: { readonly sessionID: string; readonly text: string; readonly id?: string }) => Promise<unknown>;
  readonly compact: (input: { readonly sessionID: string }) => Promise<unknown>;
};

export type EventModelLike = {
  readonly list: () => Promise<readonly ModelInfoLike[] | { readonly data: readonly ModelInfoLike[] }>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

type StepModel = { readonly sessionID: string; readonly providerID: string; readonly modelID: string; readonly agent?: string; readonly started: number };

/**
 * The calls the OpenCode 1 automatic handoff makes, answered by OpenCode 2. There is no server toast on
 * OpenCode 2, so `tui.showToast` leaves the notice in the project's notices file, which the TUI plugin
 * reads and shows (notices.ts). Without a notices file the call is accepted and dropped.
 */
function handoffClient(session: EventSessionLike, model: EventModelLike, statuses: ReadonlyMap<string, unknown>, noticesFile: string | undefined, onOwnText?: (text: string) => void): PluginInput["client"] {
  const client = {
    tui: {
      async showToast(input: { body?: { title?: string; message?: string; variant?: string; duration?: number } }) {
        const body = input.body;
        if (noticesFile !== undefined && body !== undefined && typeof body.message === "string") {
          appendNotice(noticesFile, { title: body.title ?? "🔥 LIT", message: body.message, variant: (body.variant ?? "info") as NoticeVariant, duration: body.duration ?? 8000 });
        }
        return { data: true };
      }
    },
    session: {
      async promptAsync(input: { path: { id: string }; body: { system?: string; parts?: readonly { text?: string }[] } }) {
        const text = [input.body.system, ...(input.body.parts ?? []).map((part) => part.text)].filter((part): part is string => typeof part === "string" && part !== "").join("\n\n");
        // The system text and the directive go out as one prompt; that joined text is what comes back through the prompt hook.
        onOwnText?.(text);
        await session.prompt({ sessionID: input.path.id, text });
        return { data: {} };
      },
      async summarize(input: { path: { id: string } }) {
        await session.compact({ sessionID: input.path.id });
        return { data: true };
      },
      async status() {
        return { data: Object.fromEntries(statuses) };
      }
    },
    config: {
      async providers() {
        const listed = await model.list();
        const models = Array.isArray(listed) ? listed : (listed as { data: readonly ModelInfoLike[] }).data;
        const providers = new Map<string, Record<string, unknown>>();
        for (const entry of models) {
          const byId = providers.get(entry.providerID) ?? {};
          byId[entry.modelID ?? entry.id] = { limit: entry.limit };
          providers.set(entry.providerID, byId);
        }
        return { data: { providers: [...providers].map(([id, models]) => ({ id, models })) } };
      }
    }
  };
  return client as unknown as PluginInput["client"];
}

export type V2EventOptions = {
  readonly projectRoot: string;
  readonly paths: Pick<RuntimePaths, "autoHandoffFile"> & Partial<Pick<RuntimePaths, "noticesFile">>;
  readonly autoHandoffConfig: AutoHandoffConfig;
  readonly boundedAuthority: BoundedAuthorityOptions;
  readonly getSession: SessionLookup;
  readonly session: EventSessionLike;
  readonly model: EventModelLike;
  readonly onSessionDeleted: (sessionID: string) => void;
  /** Called when a root or child turn ends; `interrupted` when the user stopped it. */
  readonly onIdle?: (sessionID: string, interrupted: boolean) => Promise<void>;
  /** Called before `onIdle` when the turn ended in a provider or API error (`session.execution.failed`). */
  readonly onFailed?: (sessionID: string) => void;
  /** Each finished reply text (`session.text.ended`), for the skill-plan turn-end check. */
  readonly onText?: (sessionID: string, text: string) => void;
  /** The run or goal the automatic handoff resumes after its compaction. */
  readonly activeWork?: (sessionID: string) => Promise<AutoHandoffWork | undefined>;
  /** Told about each prompt the handoff sends itself. */
  readonly onOwnText?: (text: string) => void;
};

export function createV2Events(options: V2EventOptions) {
  const statuses = new Map<string, unknown>();
  /** Sessions whose last turn the user stopped: the handoff waits for the end of their next turn. */
  const stopped = new Set<string>();
  /** Finished texts whose step has not ended yet: a reply the user stops ends its text too, and it must send nothing. */
  const texts = new Map<string, { readonly messageID: string; readonly ordinal: number; readonly text: string }[]>();
  const steps = new Map<string, StepModel>();
  const lifecycle = createBoundedAuthorityLifecycle(options.projectRoot, options.boundedAuthority);
  const autoHandoff: AutoHandoff = createAutoHandoff({
    projectRoot: options.projectRoot,
    paths: options.paths,
    client: handoffClient(options.session, options.model, statuses, options.paths.noticesFile, options.onOwnText),
    config: options.autoHandoffConfig,
    getSession: options.getSession,
    ...(options.activeWork === undefined ? {} : { activeWork: options.activeWork }),
    ...(options.onOwnText === undefined ? {} : { onOwnText: options.onOwnText }),
    stopped: (sessionID) => stopped.has(sessionID)
  });

  // Translated into the OpenCode 1 event shapes the handoff state machine reads.
  async function toHandoff(type: string, properties: Record<string, unknown>): Promise<void> {
    await autoHandoff.event({ event: { type, properties } } as Parameters<AutoHandoff["event"]>[0]);
  }

  async function recordProgress(sessionID: string, messageID: string, ordinal: number, text: string): Promise<void> {
    let progress;
    try {
      progress = parseFencedProgress(text);
    } catch {
      return;
    }
    if (progress === undefined) return;
    const partID = `${messageID}:text:${ordinal}`;
    try {
      const recorded = await lifecycle.recordProgress({ ...progress, sessionID, messageID, partID });
      if (recorded.dispatchRequired !== true || recorded.continuation === undefined || recorded.continuationMessageID === undefined) return;
      try {
        // The id is the host's dedupe key: a replayed text end admits the same message, not a second one.
        await options.session.prompt({ sessionID, text: recorded.continuation, id: recorded.continuationMessageID });
      } catch {
        return;
      }
      await lifecycle.markContinuationSent({ workId: recorded.state.workId, sessionID: recorded.state.sessionID, revision: recorded.state.revision, messageID, partID });
    } catch (error) {
      if (error instanceof LifecycleConflictError || error instanceof LifecycleSafetyError) return;
      throw error;
    }
  }

  async function recordTexts(sessionID: string): Promise<void> {
    const finished = texts.get(sessionID) ?? [];
    texts.delete(sessionID);
    for (const entry of finished) await recordProgress(sessionID, entry.messageID, entry.ordinal, entry.text);
  }

  async function idle(sessionID: string, interrupted = false): Promise<void> {
    statuses.set(sessionID, { type: "idle" });
    if (interrupted) {
      stopped.add(sessionID);
      texts.delete(sessionID);
    }
    await recordTexts(sessionID);
    await markLiveness(options.projectRoot, sessionID, "idle");
    await toHandoff("session.idle", { sessionID });
    await options.onIdle?.(sessionID, interrupted);
  }

  async function handle(event: StreamEvent): Promise<void> {
    const data = isRecord(event.data) ? event.data : {};
    const sessionID = str(data.sessionID);
    if (sessionID === undefined) return;
    switch (event.type) {
      case "session.deleted":
        statuses.delete(sessionID);
        stopped.delete(sessionID);
        texts.delete(sessionID);
        // A step cut short (abort, crash) never ends; its entry goes with its session.
        for (const [messageID, step] of steps) if (step.sessionID === sessionID) steps.delete(messageID);
        options.onSessionDeleted(sessionID);
        await markLiveness(options.projectRoot, sessionID, "ended");
        await toHandoff("session.deleted", { info: { id: sessionID } });
        return;
      case "session.step.started": {
        const messageID = str(data.assistantMessageID);
        const model = isRecord(data.model) ? data.model : {};
        const providerID = str(model.providerID);
        const modelID = str(model.id);
        if (messageID === undefined || providerID === undefined || modelID === undefined) return;
        steps.set(messageID, { sessionID, providerID, modelID, ...(str(data.agent) === undefined ? {} : { agent: str(data.agent) }), started: typeof data.started === "number" ? data.started : Date.now() });
        return;
      }
      case "session.step.ended": {
        await recordTexts(sessionID);
        const messageID = str(data.assistantMessageID);
        const step = messageID === undefined ? undefined : steps.get(messageID);
        if (messageID === undefined || step === undefined) return;
        steps.delete(messageID);
        await toHandoff("message.updated", {
          info: {
            id: messageID,
            role: "assistant",
            sessionID,
            providerID: step.providerID,
            modelID: step.modelID,
            ...(step.agent === undefined ? {} : { mode: step.agent }),
            tokens: data.tokens,
            time: { created: step.started },
            ...(data.finish === "error" ? { error: { name: "StepError" } } : {})
          }
        });
        return;
      }
      // OpenCode 2.2.5 publishes no `session.status` or `session.idle`. A turn runs from
      // `session.execution.started` to one of three endings, and the handoff reads them as busy and idle.
      case "session.execution.started":
        statuses.set(sessionID, { type: "busy" });
        stopped.delete(sessionID);
        await toHandoff("session.status", { sessionID, status: { type: "busy" } });
        return;
      case "session.execution.succeeded":
        await idle(sessionID);
        return;
      case "session.execution.failed":
        options.onFailed?.(sessionID);
        await idle(sessionID);
        return;
      case "session.execution.interrupted":
        await idle(sessionID, true);
        return;
      case "session.status":
        statuses.set(sessionID, data.status);
        await toHandoff("session.status", { sessionID, status: data.status });
        return;
      case "session.idle":
        await idle(sessionID);
        return;
      case "session.compaction.ended":
        await toHandoff("session.compacted", { sessionID });
        return;
      case "session.text.ended": {
        const messageID = str(data.assistantMessageID);
        if (messageID === undefined || typeof data.text !== "string") return;
        options.onText?.(sessionID, data.text);
        texts.set(sessionID, [...(texts.get(sessionID) ?? []), { messageID, ordinal: typeof data.ordinal === "number" ? data.ordinal : 0, text: data.text }]);
        return;
      }
      default:
        return;
    }
  }

  /** Reads the stream until stopped. A failing handler never ends the subscription. */
  function start(events: EventDomainLike): () => Promise<void> {
    const controller = new AbortController();
    const loop = (async () => {
      try {
        for await (const event of events.subscribe({ signal: controller.signal })) {
          if (controller.signal.aborted) break;
          try {
            await handle(event);
          } catch { // no-excuse-ok: catch -- one bad event must not stop the plugin from reading the rest.
          }
        }
      } catch { // no-excuse-ok: catch -- the stream closes with an error when the instance stops.
      }
    })();
    return async () => {
      controller.abort();
      await loop;
    };
  }

  return {
    handle,
    start,
    /** Steps started and not yet ended. */
    pendingSteps: (): number => steps.size,
    route: autoHandoff.route,
    /** True while the automatic handoff owns this session's turn end; the start-work driver then stays quiet. */
    holdsTurnEnd: autoHandoff.holdsTurnEnd,
    /** The saved handoff, handed back once after a compaction. */
    async systemText(sessionID: string): Promise<readonly string[]> {
      const output = { system: [] as string[] };
      await autoHandoff.systemTransform({ sessionID } as Parameters<AutoHandoff["systemTransform"]>[0], output as Parameters<AutoHandoff["systemTransform"]>[1]);
      return output.system;
    }
  };
}
