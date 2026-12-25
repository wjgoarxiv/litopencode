// Prompt admission and request context on OpenCode 2. OpenCode 1 appended activation text to the user
// message as an extra part; OpenCode 2 has no parts. Here the `prompt` hook marks a lit prompt in the
// user message metadata (which the TUI reads for the ignition toast and the footer line), and the
// `context` hook hands the activation text, the static rules and the reader contract to every model
// request of that session as system parts. Text that comes from the project or a lifecycle file rather
// than from LitOpenCode's own instructions (local knowledge, a start-work receipt, an auto-handoff setting
// reply) rides the latest user message instead, the channel it had on OpenCode 1.
import { fileURLToPath } from "node:url";
import { typedPromptReply } from "../adhd-next.ts";
import { questionForModel, questionForScreen } from "../goal-guide.ts";
import { proposeGoal } from "../goal-pipeline.ts";
import { nowAskOf, nowContext, type EarlierPrompts, type NowAsk } from "../lit-now.ts";
import { loopGoalContext, offerLoopGoal } from "../loop-goal.ts";
import { askedAfterCommandBody, findLitOpenCodeCommand, litOpenCodeCommands, savedPlanStop } from "../commands.ts";
import { describePlanSaveError, formatSavedPlanNotice, persistApprovedPlan, readPlanSaveArgument } from "../durable-plan.ts";
import { retireSavedDraft } from "../plan-draft-save.ts";
import { createActivationMemory, decideReentry, recordActivation, shownReentry } from "../activation-reentry.ts";
import { detectChatActivationMode, promptForChatActivationMode, routeLineForPrompt, skillPlanOf, type ChatActivationMode } from "../activation-routing.ts";
import { installedExtensionSkills } from "../skill-plan.ts";
import { adhdSessionNote, litAdhdPromptInjection, startWorkPromptInjection } from "../activation-workflow-prompts.ts";
import { autoHandoffSettingText, type AutoHandoffRouteMode } from "../auto-handoff.ts";
import { applyTrustedStartWorkDirective, parseStartWorkLifecycleDirective } from "../bounded-authority-hooks.ts";
import type { BoundedAuthorityOptions } from "../bounded-authority.ts";
import type { LitOpenCodeConfig } from "../config.ts";
import { queryKnowledge } from "../knowledge.ts";
import { startTypedWork, takeCancelNotice, typedStartArgument, type TypedStartResult } from "../start-work-typed.ts";
import { takePendingExtensionsNotice } from "../extensions-notice.ts";
import { createRuntimePaths } from "../state.ts";
import { precompactNote } from "../precompact-note.ts";
import { firedSuggestionRules } from "../suggestion-tier.ts";
import { appendNotice } from "./notices.ts";
import { createLitGoalOperations } from "../ledger.ts";
import { readerFacingCommunicationContract } from "../reader-facing-output.ts";
import { applyCompactionRuleReset, applyStaticRuleInjection } from "../rules/hooks.ts";
import { isReadOnlyWorkflowFamilyPlan } from "../workflow-families.ts";
import type { AgentRequestOptions } from "./agents.ts";
import { aliasGoalRoute, type NativeGoal } from "./native-goal-runtime.ts";
import { nativeGoalRoute } from "./native-goal.ts";
import { sessionMode } from "../lit-loop-request.ts";
import { crucibleModeText, judgeCrucible } from "../crucible-mode.ts";
import { forgetLitSession, markLitSession } from "../lit-session.ts";

export type SystemPartLike = { readonly type: "text"; readonly text: string };

export type PromptEvent = {
  readonly sessionID: string;
  readonly messageID: string;
  prompt: { text: string; readonly files?: readonly unknown[] };
  metadata?: Record<string, unknown>;
};

/** An OpenCode 2 request message: an instance of the host's own message class. */
export type MessageLike = { readonly role: string; readonly content: readonly unknown[] };

export type ContextEvent = {
  readonly sessionID: string;
  readonly agent: string;
  system: SystemPartLike[];
  messages?: MessageLike[];
  options: Record<string, unknown>;
};

export type SessionAgentLookup = (sessionID: string) => Promise<{ readonly parentID?: string; readonly agent?: string } | undefined>;

export type V2SessionHookOptions = {
  readonly projectRoot: string;
  /** The host launch directory; `lit cancel` also looks for a run there. */
  readonly directory?: string;
  readonly config: Pick<LitOpenCodeConfig, "outputStyle" | "boundedAuthority">;
  readonly getSession: SessionAgentLookup;
  /** What this session was asked before: decides whether a status question is about it or shows the cross-session card. */
  readonly earlierPrompts?: EarlierPrompts;
  /** Puts a session that has no model of its own on its agent's route. */
  readonly routeModel?: (sessionID: string) => Promise<void>;
  /** Moves a session out of the planning-only agent when the user's typed word started a run there. */
  readonly switchAgent?: (sessionID: string, agent: string) => Promise<unknown>;
  readonly requestOptions: ReadonlyMap<string, AgentRequestOptions>;
  readonly autoHandoffRoute?: (text: string, mode: AutoHandoffRouteMode) => Promise<string | undefined>;
  /** Extra system text for this request, such as the saved handoff after a compaction. */
  readonly extraSystem?: (sessionID: string) => Promise<readonly string[]>;
  readonly onActivation?: (sessionID: string, mode: ChatActivationMode | string) => void;
  /** lit-crucible judges a plan or a run that exists on this turn, so the turn is no plan turn. */
  readonly onJudging?: (sessionID: string) => void;
  /** Accepts a command mark the plugin itself sent for this session; anything else is dropped. */
  readonly acceptCommandMark?: (sessionID: string, marker: unknown) => { readonly command: string; readonly banner: string; readonly work?: string } | undefined;
  /** Sets and manages OpenCode 2's native goal for lit-loop, start-work and litwork. */
  readonly nativeGoal?: NativeGoal;
  /** The OpenCode config root where an install leaves its one-time extensions notice for the next session. */
  readonly extensionsNoticeRoot?: string;
  /** The start-work driver's answer words (`lit approve`, `lit skip-row`, ...): the reply, or undefined when not one. */
  readonly autopilotAnswer?: (sessionID: string, text: string) => Promise<string | undefined>;
  /** The suggestion tier for a prompt without `lit`: one note for the model, or undefined. */
  readonly suggestion?: (text: string, installed: ReadonlySet<string>) => string | undefined;
  /** True for a prompt the start-work driver sent itself; its echoed row text must not start a route. */
  readonly isOwnText?: (text: string) => boolean;
  /** The skills a lit activation's plan requires (empty when it has none), for the turn-end check. */
  readonly onSkillPlan?: (sessionID: string, required: readonly string[], decide?: readonly string[]) => void;
};

type SessionContext = {
  /** The latest activation stays with the session, the way an OpenCode 1 activation part stays in its history. */
  activation?: string;
  /** The skill plan and route line of the latest lit prompt that named work; a short re-entry replaces only these. */
  plan?: string;
  /** LitOpenCode's own text that belongs to the current turn only, such as a re-entry note. */
  turn: string[];
  /** Data for the current turn that belongs to the user message: local knowledge, a receipt, a setting reply. */
  user: string[];
};

const bundledRulesDir = fileURLToPath(new URL("../../rules/bundled-rules", import.meta.url));

/**
 * `opencode2 run "lit fix it"` sends the message wrapped in double quotes (each multi-word argument is
 * quoted, inner quotes escaped). The prompt hook runs in the server, so the run's argv is not available
 * the way it is on OpenCode 1; a message that is exactly one such quoted argument is read without the
 * quotes. Quoted text inside a longer prompt stays inactive. The server cannot tell a run argument from
 * a TUI prompt typed entirely inside double quotes, so such a typed `"lit fix it"` activates as well;
 * on OpenCode 1 it stayed inert.
 */
export function unwrapRunArgument(input: string): string {
  const match = /^"((?:[^"\\]|\\.)*)"$/su.exec(input);
  return match === null ? input : match[1].replace(/\\"/gu, '"');
}

/** The status question a prompt is, if it is nothing else: an attached file makes it more than that. */
export function promptAsksNow(event: PromptEvent): NowAsk | undefined {
  return (event.prompt.files?.length ?? 0) > 0 ? undefined : nowAskOf(unwrapRunArgument(event.prompt.text));
}

function text(value: string): SystemPartLike {
  return { type: "text", text: value };
}

/**
 * Adds text parts to the latest user message. The host builds each message with its own class, so the
 * copy is made with that class; false when there is no user message to carry the text.
 */
function appendToLatestUserMessage(messages: MessageLike[] | undefined, texts: readonly string[]): boolean {
  if (messages === undefined) return false;
  let index = messages.length - 1;
  while (index >= 0 && messages[index].role !== "user") index -= 1;
  if (index < 0) return false;
  const latest = messages[index];
  const Message = latest.constructor as new (input: MessageLike) => MessageLike;
  messages[index] = new Message({ ...latest, content: [...latest.content, ...texts.map(text)] });
  return true;
}

export function createV2SessionHooks(options: V2SessionHookOptions) {
  const operations = createLitGoalOperations(options.projectRoot);
  const sessions = new Map<string, SessionContext>();
  // The latest activation stays in every request of its session, so a repeated lit only adds a note to it.
  const activationMemory = createActivationMemory();

  function stateFor(sessionID: string): SessionContext {
    let state = sessions.get(sessionID);
    if (state === undefined) {
      state = { turn: [], user: [] };
      sessions.set(sessionID, state);
    }
    return state;
  }

  /** A lit activation: the session now gets the lit-only surfaces (bundled humanizer rule, post-edit nudge). */
  function activated(sessionID: string, mode: ChatActivationMode | string): void {
    markLitSession(sessionID);
    options.onActivation?.(sessionID, mode);
  }

  /** Starts the native-goal step for a qualifying route; it never holds up or fails the prompt. */
  function startNativeGoal(sessionID: string, route: ReturnType<typeof nativeGoalRoute>, work: string): void {
    if (route === undefined || options.nativeGoal === undefined) return;
    void options.nativeGoal.activate(sessionID, route, work);
  }

  async function lookup(sessionID: string): Promise<{ readonly child: boolean; readonly agent?: string }> {
    try {
      const session = await options.getSession(sessionID);
      if (session === undefined) return { child: true };
      return { child: session.parentID !== undefined, ...(session.agent === undefined ? {} : { agent: session.agent }) };
    } catch {
      // Fail closed: a session whose lineage cannot be read is treated as delegated.
      return { child: true };
    }
  }

  /**
   * A suggestion that named rules leaves what OpenCode 1's synthetic part leaves: the `typed: "suggestion"` mark on
   * the prompt and one ledger line holding the rule names only, so a test or a QA script can read that it fired.
   * A catalog-only note names no rule and leaves nothing.
   */
  async function recordSuggestion(event: PromptEvent, text: string): Promise<void> {
    const rules = firedSuggestionRules(text).map((rule) => rule.skill);
    if (rules.length === 0) return;
    event.metadata = { ...(event.metadata ?? {}), litopencode: { source: "prompt", typed: "suggestion" } };
    try {
      await operations.init();
      await operations.append({ type: "suggestion.offered", rules, sessionID: event.sessionID, messageID: event.messageID, timestamp: new Date().toISOString() });
    } catch { // no-excuse-ok: catch -- the note already reached the model; the ledger line is best-effort.
      // The mark on the prompt stands even when the ledger cannot be written.
    }
  }

  /** Keeps a command mark only when the plugin sent it; returns the accepted mark for such a trusted command turn. */
  function admitCommandMark(event: PromptEvent): { readonly command: string; readonly work: string } | undefined {
    const metadata = event.metadata;
    if (metadata === undefined || !("litopencode" in metadata)) return undefined;
    const { litopencode: marker, ...rest } = metadata;
    const accepted = options.acceptCommandMark?.(event.sessionID, marker);
    if (accepted === undefined) {
      event.metadata = Object.keys(rest).length === 0 ? undefined : rest;
      return undefined;
    }
    if (accepted.command === "lit-now") {
      event.metadata = Object.keys(rest).length === 0 ? undefined : rest;
      return undefined;
    }
    event.metadata = { ...rest, litopencode: { command: accepted.command, banner: accepted.banner, source: "command" } };
    activated(event.sessionID, accepted.command);
    const work = accepted.work ?? "";
    if (!(accepted.command === "start-work" && /^save-plan(?:\s|$)/u.test(work.trim()))) startNativeGoal(event.sessionID, nativeGoalRoute(accepted.command, ""), work);
    return { command: accepted.command, work };
  }

  /**
   * `/lit-loop <task>` and `/litwork <task>` ask the same goal question as a typed `lit loop <task>`: on the TUI
   * notice row, with the model-context line returned for this turn. A command with no task asks nothing.
   */
  async function offerCommandLoopGoal(sessionID: string, command: string, work: string): Promise<string | undefined> {
    const route = nativeGoalRoute(command, "");
    if ((route !== "lit-loop" && route !== "litwork") || work.trim() === "") return undefined;
    const offered = await offerLoopGoal({ projectRoot: options.projectRoot, sessionID, mode: route, text: `${route} ${work}` });
    if (offered === undefined) return undefined;
    appendNotice(createRuntimePaths(options.projectRoot).noticesFile, { title: "LitOpenCode goal", message: offered.screen, variant: "info", duration: 15000 });
    return loopGoalContext(offered.line);
  }

  /**
   * `/start-work save-plan <JSON>` on OpenCode 2: saves the approved plan and asks the one approval question
   * (start work and set goal). The question goes to the TUI notice row and, for a one-shot run that has no
   * TUI, into this turn with the instruction to end the reply with it and start nothing.
   */
  async function savePlan(sessionID: string, work: string): Promise<string | undefined> {
    if (!/^save-plan(?:\s|$)/u.test(work.trim())) return undefined;
    try {
      const saved = await persistApprovedPlan(options.projectRoot, readPlanSaveArgument(work));
      retireSavedDraft(options.projectRoot, sessionID, saved.text);
      const asked = proposeGoal({ projectRoot: options.projectRoot, plan: saved.relativePath, planText: saved.text, sessionID });
      appendNotice(createRuntimePaths(options.projectRoot).noticesFile, { title: "LitOpenCode", message: questionForScreen(asked.kind === "plan-offer" ? asked : { ...asked, line: asked.line.split("\n")[0] ?? asked.line }), variant: "info", duration: 15000 });
      return [
        formatSavedPlanNotice(saved, saved.replayed === true),
        savedPlanStop,
        questionForModel(asked)
      ].join("\n");
    } catch (error) {
      return describePlanSaveError(error);
    }
  }

  /** A typed start leaves the planning-only agent the way `/start-work` does. */
  async function leavePlanner(sessionID: string, agent: string | undefined): Promise<void> {
    if (agent !== "lit-plan") return;
    try {
      await options.switchAgent?.(sessionID, "lit-implement");
    } catch { // no-excuse-ok: catch -- the run is open; /start-work resumes it in lit-implement.
    }
  }

  /** `/start-work [plan]` from a command, its alias file or a one-shot run; undefined when `work` names no plan form. */
  async function commandStart(sessionID: string, work: string): Promise<TypedStartResult | undefined> {
    const plan = typedStartArgument(`start-work ${work}`.trim());
    if (plan === undefined) return undefined;
    const started = await startTypedWork({
      projectRoot: options.projectRoot,
      sessionID,
      ...(plan === "" ? {} : { plan }),
      options: options.config.boundedAuthority as BoundedAuthorityOptions
    });
    if (started.quiet !== true) stateFor(sessionID).user.push(started.text);
    if (started.started) options.onSkillPlan?.(sessionID, []);
    return started;
  }

  async function prompt(event: PromptEvent): Promise<void> {
    const input = unwrapRunArgument(event.prompt.text);
    try {
      await options.routeModel?.(event.sessionID);
    } catch { // no-excuse-ok: catch -- a failed route switch must never block the user message.
      // The session keeps the model the host chose.
    }
    const mark = admitCommandMark(event);
    if (mark !== undefined) {
      const state = stateFor(event.sessionID);
      state.turn = [];
      state.user = [];
      if (mark.command === "start-work") {
        const saved = await savePlan(event.sessionID, mark.work);
        if (saved !== undefined) state.user.push(saved);
        else await commandStart(event.sessionID, mark.work);
      }
      if (mark.command === "lit-crucible") {
        // The command runs on the planning-only agent, so a judged plan is read and answered there, never edited.
        const judgement = await judgeCrucible({ projectRoot: options.projectRoot, ...(options.directory === undefined ? {} : { directory: options.directory }), sessionID: event.sessionID, prompt: mark.work });
        if (judgement !== undefined) {
          state.turn.push(crucibleModeText(judgement, true));
          options.onJudging?.(event.sessionID);
        }
      }
      const asked = await offerCommandLoopGoal(event.sessionID, mark.command, mark.work);
      if (asked !== undefined) state.turn.push(asked);
      return;
    }
    const session = await lookup(event.sessionID);
    if (session.child) return;
    const state = stateFor(event.sessionID);
    state.turn = [];
    state.user = [];
    // Another window cancelled this session's run: the notice rides this turn, after the reset above.
    const notice = await takeCancelNotice(options.projectRoot, event.sessionID);
    if (notice !== undefined) state.turn.push(notice);
    const extensionsNotice = options.extensionsNoticeRoot === undefined
      ? undefined
      : await takePendingExtensionsNotice(options.extensionsNoticeRoot);
    if (extensionsNotice !== undefined) state.turn.push(extensionsNotice);
    if (input.trim() === "") return;

    if (options.autoHandoffRoute !== undefined) {
      const reply = await options.autoHandoffRoute(input, "chat");
      if (reply !== undefined) {
        state.user.push(autoHandoffSettingText(reply));
        return;
      }
    }

    // "Where are we?" is answered beside whatever runs or waits, so it goes no further: no route, no plan, no record.
    const nowAsk = options.isOwnText?.(input) === true ? undefined : promptAsksNow(event);
    if (nowAsk !== undefined) {
      // Like every typed prompt it ends an earlier report-only turn; the driver takes it for no answer.
      await options.autopilotAnswer?.(event.sessionID, input);
      state.turn.push(await nowContext({
        ask: nowAsk,
        text: input,
        sessionID: event.sessionID,
        messageID: event.messageID,
        ...(session.agent === undefined ? {} : { agent: session.agent }),
        earlier: options.earlierPrompts ?? (async () => undefined)
      }));
      // No mode: the status card goes on showing the work the question is about.
      event.metadata = { ...(event.metadata ?? {}), litopencode: { source: "prompt", typed: "now" } };
      return;
    }

    try {
      const knowledge = await queryKnowledge(options.projectRoot, input.slice(0, 4096));
      if (knowledge.text !== "") state.user.push(knowledge.text);
    } catch { // no-excuse-ok: catch -- local relevance must never block the user message.
      // A malformed or unreadable knowledge store stays silent instead of inventing context.
    }

    const answer = await options.autopilotAnswer?.(event.sessionID, input);
    if (answer !== undefined) {
      state.turn.push(answer);
      event.metadata = { ...(event.metadata ?? {}), litopencode: { mode: "start-work", trigger: "lit", source: "prompt", typed: "autopilot" } };
      return;
    }

    const typed = await typedPromptReply(
      options.projectRoot,
      event.sessionID,
      input,
      activationMemory,
      options.config.boundedAuthority as BoundedAuthorityOptions,
      event.messageID,
      options.directory,
      "native"
    );
    if (typed !== undefined) {
      state.turn.push(typed.text);
      // A run this answer started owns the request now; the earlier skill plan would remind about a finished task.
      if (typed.started === true) options.onSkillPlan?.(event.sessionID, []);
      if (typed.started === true) options.onActivation?.(event.sessionID, "start-work");
      if (typed.started === true) await leavePlanner(event.sessionID, session.agent);
      if (typed.goalCondition !== undefined) void options.nativeGoal?.arm(event.sessionID, typed.goalRoute);
      if (typed.kind === "cancel") void options.nativeGoal?.cancel(event.sessionID);
      if (typed.cancelledOwner !== undefined) void options.nativeGoal?.cancel(typed.cancelledOwner);
      if (typed.kind === "cancel" && /cancelled the start-work run/u.test(typed.text)) {
        appendNotice(createRuntimePaths(options.projectRoot).noticesFile, { title: "LitOpenCode", message: "start-work run cancelled", variant: "warning", duration: 8000 });
      }
      event.metadata = { ...(event.metadata ?? {}), litopencode: { mode: typed.mode, trigger: "lit", source: "prompt", typed: typed.kind } };
      if (typed.continued) activated(event.sessionID, typed.mode);
      return;
    }

    // A continuation or inbox the driver sent comes back here: past the answer words, it routes nothing.
    if (options.isOwnText?.(input) === true) return;

    // An installed alias file makes the host expand /lit-adhd (or /lit-rewind) itself, so the prompt
    // arrives as the command body with no plugin mark; it still runs the brief and takes its look.
    if (input.trimStart().startsWith(litAdhdPromptInjection.trim())) {
      state.turn.push(adhdSessionNote(event.sessionID));
      event.metadata = { ...(event.metadata ?? {}), litopencode: { mode: "lit-adhd", trigger: "lit", source: "alias" } };
      activated(event.sessionID, "lit-adhd");
      return;
    }

    // A command expanded from its alias file (or typed as text by `opencode2 run`) carries no mark and no chat word.
    const expanded = litOpenCodeCommands.find((command) => input.trimStart().startsWith(command.activationText.trim())) ??
      (input.trimStart().startsWith("/") ? findLitOpenCodeCommand(input.trim().split(/\s/u, 1)[0]) : undefined);
    if (expanded !== undefined) options.onActivation?.(event.sessionID, expanded.id);

    const alias = aliasGoalRoute(input);
    // `opencode2 run "/start-work save-plan <JSON>"` arrives as typed text, with no command dispatch.
    const typedSave = /^\/start-work\s+(save-plan\s[\s\S]*)$/u.exec(input.trim())?.[1];
    if (alias?.route === "start-work" || typedSave !== undefined) {
      const saved = await savePlan(event.sessionID, typedSave ?? alias?.work ?? "");
      if (saved !== undefined) {
        state.user.push(saved);
        event.metadata = { ...(event.metadata ?? {}), litopencode: { mode: "start-work", trigger: "lit", source: "alias", operation: "save-plan" } };
        return;
      }
    }
    if (alias !== undefined) {
      startNativeGoal(event.sessionID, alias.route, alias.work);
      const asked = await offerCommandLoopGoal(event.sessionID, alias.route, alias.work);
      if (asked !== undefined) state.turn.push(asked);
    }
    // `/start-work [plan]` expanded from its alias file, or typed as text by `opencode2 run`.
    const typedSlash = /^\/start-work(?:\s+([^\r\n]*))?$/u.exec(input.trim());
    if (alias?.route === "start-work" || typedSlash !== null) {
      const started = await commandStart(event.sessionID, alias?.work.trim() ?? typedSlash?.[1] ?? "");
      if (started !== undefined) {
        if (started.started || started.resumed === true) await leavePlanner(event.sessionID, session.agent);
        // The alias body carries the instructions itself; typed text does not.
        if (alias === undefined) {
          startNativeGoal(event.sessionID, "start-work", input);
          state.activation = startWorkPromptInjection;
        }
        event.metadata = { ...(event.metadata ?? {}), litopencode: { mode: "start-work", trigger: "lit", source: "alias" } };
        activated(event.sessionID, "start-work");
        return;
      }
    }

    const mode = detectChatActivationMode(input, session.agent);
    if (mode === undefined) {
      const note = alias === undefined
        ? options.suggestion?.(input, options.extensionsNoticeRoot === undefined ? new Set() : installedExtensionSkills(options.extensionsNoticeRoot))
        : undefined;
      if (note !== undefined) {
        state.turn.push(note);
        await recordSuggestion(event, input);
      }
      return;
    }
    // The activation is lit-loop's; re-entry, the goal question and the native goal read a bounded bare lit as lit-task.
    // A command body carries the lit-loop banner itself, so only the command's own name and what the user typed after it say what was asked.
    const asked = askedAfterCommandBody(input);
    const behaviour = sessionMode(mode, asked);
    startNativeGoal(event.sessionID, nativeGoalRoute(behaviour, asked), input);
    const trigger = mode === "lit-handoff" ? "handoff" : mode === "lit-scientific-visualization" ? mode : "lit";
    let activation = promptForChatActivationMode(mode, input);
    const skillPlan = skillPlanOf(mode, input, options.extensionsNoticeRoot === undefined ? new Set() : installedExtensionSkills(options.extensionsNoticeRoot));
    const routeLine = routeLineForPrompt(mode, input, session.agent);
    // lit-crucible on a plan or a run that exists judges it; the plan or run frame stays where it is.
    const judgement = mode === "lit-crucible"
      ? await judgeCrucible({ projectRoot: options.projectRoot, ...(options.directory === undefined ? {} : { directory: options.directory }), sessionID: event.sessionID, prompt: input })
      : undefined;
    if (judgement !== undefined) activation = `${activation}\n${crucibleModeText(judgement, session.agent === "lit-plan")}`;
    if (mode === "lit-adhd") activation = `${activation}\n${adhdSessionNote(event.sessionID)}`;
    if (mode === "start-work") {
      const directive = parseStartWorkLifecycleDirective(input, { chat: true });
      const planArgument = directive === undefined ? typedStartArgument(input) : undefined;
      if (planArgument !== undefined) {
        const started = await startTypedWork({
          projectRoot: options.projectRoot,
          sessionID: event.sessionID,
          ...(planArgument === "" ? {} : { plan: planArgument }),
          options: options.config.boundedAuthority as BoundedAuthorityOptions
        });
        if (started.quiet !== true) state.user.push(started.text);
        const runs = started.started || started.resumed === true;
        if (runs) await leavePlanner(event.sessionID, session.agent);
        // Only the planning agent is blocked on the agent switch; any other one gets the execution text.
        if (runs || session.agent !== "lit-plan") activation = startWorkPromptInjection;
      }
      if (directive?.action === "resume" && session.agent !== "lit-plan") {
        try {
          const receipt = await applyTrustedStartWorkDirective(options.projectRoot, event.sessionID, directive, options.config.boundedAuthority as BoundedAuthorityOptions);
          state.user.push(receipt.text);
          activation = startWorkPromptInjection;
        } catch {
          activation = "BLOCKED: bounded-authority lifecycle resume rejected. Use /start-work with the exact pending boundary, grant, work id, session, and CAS revision.";
        }
      }
    }
    const reentry = shownReentry(await decideReentry({
      memory: activationMemory,
      projectRoot: options.projectRoot,
      sessionID: event.sessionID,
      mode: behaviour,
      text: asked
    }), mode);
    // The turn-end check holds the model to this plan, so every request shows it; a bare repeat keeps the running one.
    if (reentry.kind !== "continue" || reentry.bare !== true) {
      options.onSkillPlan?.(event.sessionID, skillPlan?.required ?? [], skillPlan?.decide ?? []);
      state.plan = [skillPlan?.text, routeLine].filter((entry) => entry !== undefined).join("\n") || undefined;
    }
    if (reentry.kind === "continue") {
      state.turn.push(reentry.text);
      // A repeated lit asks again only when this session's earlier goal has closed.
      const again = await offerLoopGoal({ projectRoot: options.projectRoot, sessionID: event.sessionID, mode: behaviour, text: asked, repeat: true });
      if (again !== undefined) {
        appendNotice(createRuntimePaths(options.projectRoot).noticesFile, { title: "LitOpenCode goal", message: again.screen, variant: "info", duration: 15000 });
        state.turn.push(loopGoalContext(again.line));
      }
      event.metadata = { ...(event.metadata ?? {}), litopencode: { mode: reentry.mode, trigger, source: "prompt", reentry: "continue" } };
      activated(event.sessionID, reentry.mode);
      return;
    }
    if (reentry.kind === "resume") activation = `${reentry.line}\n${activation}`;
    else if (reentry.kind === "confirm") activation = `${activation}\n${reentry.line}`;
    if (reentry.kind !== "confirm" && judgement === undefined && mode !== "lit-handoff" && mode !== "lit-scientific-visualization") {
      const recorded = await recordActivation({ memory: activationMemory, projectRoot: options.projectRoot, sessionID: event.sessionID, mode: behaviour });
      if (recorded.line !== undefined) activation = `${activation}\n${recorded.line}`;
    }
    // A run route's first activation asks the goal question itself, on the TUI notice row; the model is told it was shown.
    if (reentry.kind === "full") {
      const offered = await offerLoopGoal({ projectRoot: options.projectRoot, sessionID: event.sessionID, mode: behaviour, text: asked });
      if (offered !== undefined) {
        appendNotice(createRuntimePaths(options.projectRoot).noticesFile, { title: "LitOpenCode goal", message: offered.screen, variant: "info", duration: 15000 });
        activation = `${activation}\n${loopGoalContext(offered.line)}`;
      }
    }
    state.activation = activation;
    event.metadata = {
      ...(event.metadata ?? {}),
      litopencode: { mode, trigger, source: "prompt", ...(reentry.kind === "full" ? {} : { reentry: reentry.kind }) }
    };
    if (judgement !== undefined) options.onJudging?.(event.sessionID);
    activated(event.sessionID, mode);

    if (behaviour === "lit-task" || mode === "lit-brainstorm" || mode === "ultra-brainstorm" || isReadOnlyWorkflowFamilyPlan(mode)) return;
    try {
      await operations.init();
      await operations.append({
        type: "prompt.activated",
        trigger,
        source: "prompt",
        mode,
        sessionID: event.sessionID,
        messageID: event.messageID,
        ...(session.agent === undefined ? {} : { agent: session.agent }),
        timestamp: new Date().toISOString()
      });
    } catch { // no-excuse-ok: catch -- activation must survive best-effort ledger failure.
      // The activation text is the primary surface; the ledger write is best-effort.
    }
  }

  async function context(event: ContextEvent): Promise<void> {
    const state = sessions.get(event.sessionID);
    if (state?.activation !== undefined) event.system.push(text(state.activation));
    if (state?.plan !== undefined) event.system.push(text(state.plan));
    for (const entry of state?.turn ?? []) event.system.push(text(entry));
    const user = state?.user ?? [];
    if (user.length > 0 && !appendToLatestUserMessage(event.messages, user)) {
      for (const entry of user) event.system.push(text(entry));
    }
    for (const entry of (await options.extraSystem?.(event.sessionID)) ?? []) event.system.push(text(entry));
    const rules = { system: [] as string[] };
    await applyStaticRuleInjection(
      { projectRoot: options.projectRoot, bundledRulesDir, outputStyle: options.config.outputStyle },
      { sessionID: event.sessionID } as Parameters<typeof applyStaticRuleInjection>[1],
      rules as Parameters<typeof applyStaticRuleInjection>[2]
    );
    // The lit agents' own system prompts already embed the reader contract; a second copy only costs tokens.
    const contractPresent = event.system.some((part) => part.text.includes(readerFacingCommunicationContract));
    for (const entry of rules.system) {
      if (contractPresent && entry === readerFacingCommunicationContract) continue;
      event.system.push(text(entry));
    }
    const request = options.requestOptions.get(event.agent);
    if (request !== undefined) {
      for (const [key, value] of Object.entries(request)) if (event.options[key] === undefined) event.options[key] = value;
    }
  }

  async function compaction(event: ContextEvent): Promise<void> {
    const output = { context: [] as string[] };
    await applyCompactionRuleReset({ sessionID: event.sessionID }, output);
    const note = await precompactNote(options.projectRoot, event.sessionID);
    if (note !== undefined) output.context.push(note);
    for (const entry of output.context) event.system.push(text(entry));
  }

  return {
    prompt,
    context,
    compaction,
    clear(sessionID: string): void {
      sessions.delete(sessionID);
      activationMemory.forget(sessionID);
      forgetLitSession(sessionID);
    }
  };
}
