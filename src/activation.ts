import type { Hooks, PluginInput } from "@opencode-ai/plugin";
import type { TuiShowToastData } from "@opencode-ai/sdk";
import { litOpenCodeAgents } from "./agents.ts";
import {
  detectChatActivationMode,
  endsWithStandaloneLitInvocation,
  unwrapOpenCodeRunMessage,
  promptForChatActivationMode,
  routeLineForPrompt,
  skillPlanOf,
  type ChatActivationMode
} from "./activation-routing.ts";
import { installedExtensionSkills } from "./skill-plan.ts";
import { createLitGoalOperations } from "./ledger.ts";
import type { SessionLookup } from "./session-lineage.ts";
import {
  applyTrustedStartWorkDirective,
  parseStartWorkLifecycleDirective
} from "./bounded-authority-hooks.ts";
import { startWorkPromptInjection } from "./activation-workflow-prompts.ts";
import type { BoundedAuthorityOptions } from "./bounded-authority.ts";
import { autoHandoffSettingText, type AutoHandoffRouteMode } from "./auto-handoff.ts";
import { isReadOnlyWorkflowFamilyPlan } from "./workflow-families.ts";
import { queryKnowledge } from "./knowledge.ts";
import { activationDiscipline } from "./activation-probe.ts";
import { adhdSessionNote } from "./activation-workflow-prompts.ts";
import { typedPromptReply } from "./adhd-next.ts";
import { askedAfterCommandBody } from "./commands.ts";
import { nowAskOfParts, nowContext, type EarlierPrompts } from "./lit-now.ts";
import { loopGoalContext, offerLoopGoal } from "./loop-goal.ts";
import { decideReentry, recordActivation, shownReentry, type ActivationMemory } from "./activation-reentry.ts";
import { startTypedWork, takeCancelNotice, typedStartArgument } from "./start-work-typed.ts";
import { crucibleModeText, judgeCrucible } from "./crucible-mode.ts";
import { takePendingExtensionsNotice } from "./extensions-notice.ts";
import { supportsMarkGlyphs } from "./lit-mark.ts";
import { replyMarkRows } from "./synthwave-mark.ts";
import { recordNativeGoalUnavailable } from "./native-goal-ledger.ts";
import { nativeGoalRoute } from "./v2/native-goal.ts";
import { sessionMode } from "./lit-loop-request.ts";

// Prompt modules preserve minimum-first, single-task or few-task planning, avoidable custom code review,
// and external-source safety; this module only coordinates their unchanged activation surfaces.
export {
  litHandoffPromptInjection,
  scientificVisualizationPromptInjection
} from "./activation-managed-prompts.ts";
export { litActivationBanner } from "./activation-prompt-utils.ts";
export { litLoopPromptInjection, litPlanPromptInjection } from "./activation-primary-prompts.ts";
export {
  containsStandaloneLitTrigger,
  detectChatActivationMode
} from "./activation-routing.ts";
export {
  comprehendPromptInjection,
  debuggingPromptInjection,
  deepInterviewPromptInjection,
  gitMasterPromptInjection,
  litBrainstormPromptInjection,
  ultraBrainstormPromptInjection,
  litTeamPromptInjection,
  litHijackPromptInjection,
  litAdhdPromptInjection,
  adhdSessionNote,
  adhdViewNote,
  litCruciblePromptInjection,
  initDeepPromptInjection,
  litGoalPromptInjection,
  litRecapPromptInjection,
  litResearchPromptInjection,
  lspPromptInjection,
  lspSetupPromptInjection,
  litCodePromptInjection,
  refactorPromptInjection,
  removeAiSlopsPromptInjection,
  browserDrivePromptInjection,
  structuralSearchPromptInjection,
  rulesPromptInjection,
  reviewModeForcedNote,
  reviewWorkPromptInjection,
  startWorkChatPromptInjection,
  startWorkPromptInjection,
  litBurnoffFilePromptInjection,
  litFetchPromptInjection,
  litHumanizerPromptInjection
} from "./activation-workflow-prompts.ts";

type ChatMessageHook = NonNullable<Hooks["chat.message"]>;
type ActivationToastClient = Pick<PluginInput["client"], "tui">;

export function showActivationToast(
  client: ActivationToastClient | undefined,
  skillId: string,
  env: NodeJS.ProcessEnv = process.env
): void {
  const label = `🔥 LIT IGNITED · ${activationDiscipline(skillId)} 🔥`;
  const message = supportsMarkGlyphs(env)
    ? [...replyMarkRows().map((row) => row.replace(/ +$/u, "")), label].join("\n")
    : label;
  const body: NonNullable<TuiShowToastData["body"]> = {
    title: "🔥 LIT IGNITED",
    message,
    variant: "warning",
    duration: 6000
  };

  try {
    const pending = client?.tui?.showToast({ body });
    void pending?.catch(() => undefined);
  } catch { // no-excuse-ok: catch -- a missing or failing TUI must never block prompt activation.
    // The activation prompt is the primary surface; this toast is best-effort UI feedback.
  }
}

const knownSubagentAgentNames = new Set<string>([
  ...litOpenCodeAgents.filter((agent) => agent.mode !== "primary").map((agent) => agent.id),
  "build",
  "plan",
  "general",
  "explore"
]);

export type ChatMessageActivationOptions = {
  readonly getSession?: SessionLookup;
  readonly hostArgv?: readonly string[];
  readonly boundedAuthority?: BoundedAuthorityOptions;
  /** The host launch directory, when it differs from the project root; `lit cancel` looks there too. */
  readonly directory?: string;
  readonly knowledgeCaptureEnabled?: boolean;
  readonly autoHandoffRoute?: (text: string, mode: AutoHandoffRouteMode) => Promise<string | undefined>;
  readonly onScientificVisualizationActivation?: (sessionID: string) => void;
  readonly onRootUserTurn?: (sessionID: string) => void | Promise<void>;
  readonly onSkillActivation?: (sessionID: string, skillId: string, appendedLit?: boolean) => void | Promise<void>;
  /** What this session was asked before: decides whether a status question is about it or shows the cross-session card. */
  readonly earlierPrompts?: EarlierPrompts;
  /** Which discipline each session already runs, so a repeated lit continues it instead of restarting it. */
  readonly activationMemory?: ActivationMemory;
  /** A repeated lit that continues an active discipline: keeps the completion mark state, shows no new toast. */
  readonly onSkillContinue?: (sessionID: string, skillId: string, appendedLit?: boolean) => void | Promise<void>;
  /** Consumes the skill a trusted command activation recorded for this session, if any. */
  readonly trustedInjectedSkill?: (sessionID: string) => string | undefined;
  /** Restores that skill after the root-turn reset; the command already showed its activation toast. */
  readonly onTrustedSkillResume?: (sessionID: string, skillId: string) => void | Promise<void>;
  /** Shows the lit-loop goal question where the user sees it (a toast); the hook cannot rely on the model to ask it. */
  readonly onLoopGoalQuestion?: (line: string) => void;
  /** The OpenCode config root where an install leaves its one-time extensions notice for the next session. */
  readonly extensionsNoticeRoot?: string;
  /** Consumes the notice a command hook wrote for this turn (OpenCode 1 drops the parts a command hook adds). */
  readonly takeCommandNotice?: (sessionID: string) => string | undefined;
  /** The start-work driver's answer words (`lit approve`, `lit skip-row`, ...): the reply, or undefined when not one. */
  readonly autopilotAnswer?: (sessionID: string, text: string, typed: boolean) => Promise<string | undefined>;
  /** The suggestion tier for a prompt without `lit`: one note for the model, or undefined. */
  readonly suggestion?: (text: string, installed: ReadonlySet<string>) => string | undefined;
  /** True for a prompt the start-work driver sent itself; its echoed row text must not start a route. */
  readonly isOwnText?: (text: string) => boolean;
  /** The skills a lit activation's plan requires (empty when it has none), for the turn-end check. */
  readonly onSkillPlan?: (sessionID: string, required: readonly string[], decide?: readonly string[]) => void;
  /** A typed `go` or `yes` started a run, so the session is working, not planning. */
  readonly onTypedStart?: (sessionID: string) => void;
  /** lit-crucible judges a plan or a run that exists on this turn, so the turn is no plan turn. Called before the activation. */
  readonly onCrucibleJudging?: (sessionID: string) => void;
};

// Activation belongs to root user sessions only: a delegated child prompt that
// happens to contain a trigger word must never re-enter a lit workflow, or
// every subagent re-runs the full fan-out instructions recursively.
async function isChildSessionMessage(
  sessionID: string,
  agent: string | undefined,
  getSession: SessionLookup | undefined
): Promise<boolean> {
  if (getSession !== undefined) {
    try {
      const session = await getSession(sessionID);
      return session === undefined || session.parentID !== undefined;
    } catch {
      return true;
    }
  }
  return agent !== undefined && knownSubagentAgentNames.has(agent);
}

export function createChatMessageActivationHook(
  projectRoot: string,
  options: ChatMessageActivationOptions = {}
): ChatMessageHook {
  const operations = createLitGoalOperations(projectRoot);
  const processedOutputs = new WeakSet<object>();

  const handle = async (
    input: Parameters<ChatMessageHook>[0],
    output: Parameters<ChatMessageHook>[1],
    deferred: { extensionsNotice?: string }
  ): Promise<void> => {
    // Object identity is internal to this hook instance; unlike part metadata,
    // it cannot be forged by a user-authored message to preserve stale state.
    if (processedOutputs.has(output)) return;
    processedOutputs.add(output);
    const trustedInjectedSkill = options.trustedInjectedSkill?.(input.sessionID);
    const agent = input.agent ?? (typeof output.message.agent === "string" ? output.message.agent : undefined);
    const childSession = await isChildSessionMessage(input.sessionID, agent, options.getSession);
    if (!childSession) {
      await options.onRootUserTurn?.(input.sessionID);
      // Another window cancelled this session's run: say so on its next prompt, whatever the prompt is.
      const notice = await takeCancelNotice(projectRoot, input.sessionID);
      if (notice !== undefined) {
        output.parts.push({
          id: `prt_litopencode_cancel_notice_${idSuffix(input.messageID ?? output.message.id)}`,
          sessionID: input.sessionID,
          messageID: input.messageID ?? output.message.id,
          type: "text",
          text: notice,
          synthetic: true,
          metadata: { litopencode: { mode: "start-work", source: "chat.message", typed: "cancel-notice" } }
        });
      }
      // Taken here, once per root turn; added after routing so its skill names never read as the user's request.
      if (options.extensionsNoticeRoot !== undefined) {
        deferred.extensionsNotice = await takePendingExtensionsNotice(options.extensionsNoticeRoot);
      }
      // Only the command's own turn carries the notice (its text holds the save-plan argument); a later turn drops it.
      const commandNotice = options.takeCommandNotice?.(input.sessionID);
      if (commandNotice !== undefined && output.parts.some((part) => part.type === "text" && /(?:^|\s)save-plan\s/u.test(part.text))) {
        output.parts.push({
          id: `prt_litopencode_command_notice_${idSuffix(input.messageID ?? output.message.id)}`,
          sessionID: input.sessionID,
          messageID: input.messageID ?? output.message.id,
          type: "text",
          text: commandNotice,
          synthetic: true,
          metadata: { litopencode: { mode: "start-work", source: "chat.message", operation: "save-plan" } }
        });
      }
      if (trustedInjectedSkill !== undefined && trustedInjectedSkill !== "lit-now") {
        await options.onTrustedSkillResume?.(input.sessionID, trustedInjectedSkill);
        return;
      }
    }
    const nonEmptyTextParts = output.parts.filter(
      (part): part is typeof part & { readonly type: "text"; readonly text: string } =>
        part.type === "text" && part.text.trim().length > 0
    ).map((part) => ({ ...part, text: unwrapOpenCodeRunMessage(part.text, options.hostArgv ?? process.argv) }));
    if (
      !childSession &&
      options.autoHandoffRoute !== undefined &&
      nonEmptyTextParts.length === 1 &&
      nonEmptyTextParts[0].synthetic !== true &&
      output.parts.every((part) => part.type === "text")
    ) {
      const reply = await options.autoHandoffRoute(nonEmptyTextParts[0].text, "chat");
      if (reply !== undefined) {
        output.parts.push({
          id: `prt_litopencode_lit_handoff_auto_setting_${idSuffix(input.messageID ?? output.message.id)}`,
          sessionID: input.sessionID,
          messageID: input.messageID ?? output.message.id,
          type: "text",
          text: autoHandoffSettingText(reply),
          // Sent to the model like any text part, but not shown or copied as the user's own words.
          synthetic: true,
          metadata: { litopencodeAutoHandoff: { surface: "chat.message" } }
        });
        return;
      }
    }
    // A continuation or inbox the driver sent comes back here; it keeps the answer-word guard below but routes nothing.
    const ownText = options.isOwnText !== undefined && nonEmptyTextParts.length > 0 &&
      nonEmptyTextParts.every((part) => options.isOwnText?.(part.text) === true);
    // "Where are we?" is answered beside whatever runs or waits, so it goes no further: no route, no plan, no record.
    const nowAsk = childSession || ownText ? undefined : trustedInjectedSkill === "lit-now" ? "command" : nowAskOfParts(output.parts, options.hostArgv);
    if (nowAsk !== undefined) {
      const text = nonEmptyTextParts[0]?.text ?? "";
      // Like every typed prompt it ends an earlier report-only turn; the driver takes it for no answer.
      await options.autopilotAnswer?.(input.sessionID, text, true);
      output.parts.push({
        id: `prt_litopencode_now_${idSuffix(input.messageID ?? output.message.id)}`,
        sessionID: input.sessionID,
        messageID: input.messageID ?? output.message.id,
        type: "text",
        text: await nowContext({
          ask: nowAsk,
          text,
          sessionID: input.sessionID,
          messageID: input.messageID ?? output.message.id,
          ...(agent === undefined ? {} : { agent }),
          earlier: options.earlierPrompts ?? (async () => undefined)
        }),
        synthetic: true,
        // No mode: the status card goes on showing the work the question is about.
        metadata: { litopencode: { source: "chat.message", typed: "now" } }
      });
      return;
    }
    // Only a part the user typed can activate: a host-made (synthetic) part that quotes or relays `lit` is not the user's words.
    const exactBareMode =
      !ownText &&
      output.parts.every((part) => part.type === "text") &&
      nonEmptyTextParts.length === 1 &&
      nonEmptyTextParts[0].synthetic !== true &&
      detectChatActivationMode(nonEmptyTextParts[0].text, agent);
    const mode = ownText
      ? undefined
      : exactBareMode === "lit-handoff" || exactBareMode === "lit-scientific-visualization"
      ? exactBareMode
      : output.parts.reduce<ChatActivationMode | undefined>((detected, part) => {
          if (detected !== undefined || part.type !== "text" || part.synthetic === true) return detected;
          const candidate = detectChatActivationMode(unwrapOpenCodeRunMessage(part.text, options.hostArgv ?? process.argv), agent);
          return candidate === "lit-handoff" || candidate === "lit-scientific-visualization" ? undefined : candidate;
        }, undefined);
    if (!childSession && !hasKnowledgeInjection(output.parts)) {
      const query = nonEmptyTextParts.map((part) => part.text).join(" ").slice(0, 4096);
      try {
        const knowledge = await queryKnowledge(projectRoot, query);
        if (knowledge.text !== "") {
          output.parts.push({
            id: `prt_litopencode_knowledge_${idSuffix(input.messageID ?? output.message.id)}`,
            sessionID: input.sessionID,
            messageID: input.messageID ?? output.message.id,
            type: "text",
            text: knowledge.text,
            metadata: {
              litopencodeKnowledge: {
                source: "chat.message",
                matchCount: knowledge.records.length,
                byteLength: knowledge.byteLength
              }
            }
          });
        }
      } catch { // no-excuse-ok: catch -- local relevance must never block the user message.
        // A malformed or unreadable knowledge store stays silent instead of inventing context.
      }
    }
    if (!childSession && nonEmptyTextParts.length === 1 && output.parts.every((part) => part.type === "text")) {
      // The start-work driver's answer words come first, and only from a part the user typed.
      const typedByUser = nonEmptyTextParts[0].synthetic !== true;
      const answer = options.autopilotAnswer === undefined ? undefined : await options.autopilotAnswer(input.sessionID, nonEmptyTextParts[0].text, typedByUser);
      if (answer !== undefined) {
        output.parts.push({
          id: `prt_litopencode_autopilot_${idSuffix(input.messageID ?? output.message.id)}`,
          sessionID: input.sessionID,
          messageID: input.messageID ?? output.message.id,
          type: "text",
          text: answer,
          synthetic: true,
          metadata: { litopencode: { mode: "start-work", trigger: "lit", source: "chat.message", typed: "autopilot" } }
        });
        return;
      }
      const typed = await typedPromptReply(
        projectRoot,
        input.sessionID,
        nonEmptyTextParts[0].text,
        options.activationMemory,
        options.boundedAuthority,
        input.messageID ?? output.message.id,
        options.directory
      );
      if (typed !== undefined) {
        output.parts.push({
          id: `prt_litopencode_typed_${typed.mode.replace("-", "_")}_${idSuffix(input.messageID ?? output.message.id)}`,
          sessionID: input.sessionID,
          messageID: input.messageID ?? output.message.id,
          type: "text",
          text: typed.text,
          synthetic: true,
          metadata: { litopencode: { mode: typed.mode, trigger: "lit", source: "chat.message", typed: typed.kind } }
        });
        // A run this answer started owns the request now; the earlier skill plan would remind about a finished task.
        if (typed.started === true) options.onSkillPlan?.(input.sessionID, []);
        if (typed.started === true) options.onTypedStart?.(input.sessionID);
        if (typed.started === true && agent === "lit-plan") output.message.agent = "lit-implement";
        if (typed.continued) await options.onSkillContinue?.(input.sessionID, typed.mode, false);
        return;
      }
    }
    if (mode === undefined && !childSession && !ownText && options.suggestion !== undefined && output.parts.every((part) => part.type === "text")) {
      const typedText = nonEmptyTextParts.filter((part) => part.synthetic !== true).map((part) => part.text).join("\n");
      const note = typedText === "" ? undefined : options.suggestion(typedText, options.extensionsNoticeRoot === undefined ? new Set() : installedExtensionSkills(options.extensionsNoticeRoot));
      if (note !== undefined) {
        output.parts.push({
          id: `prt_litopencode_suggestion_${idSuffix(input.messageID ?? output.message.id)}`,
          sessionID: input.sessionID,
          messageID: input.messageID ?? output.message.id,
          type: "text",
          text: note,
          synthetic: true,
          metadata: { litopencode: { source: "chat.message", typed: "suggestion" } }
        });
      }
    }
    if (mode === undefined || childSession) return;

    const trigger = mode === "lit-handoff" ? "handoff" : mode === "lit-scientific-visualization" ? mode : "lit";

    const triggerText = nonEmptyTextParts.find((part) => detectChatActivationMode(part.text, agent) === mode)?.text;
    let activationText = promptForChatActivationMode(mode, triggerText);
    let startText: string | undefined;
    const skillPlan = triggerText === undefined
      ? undefined
      : skillPlanOf(mode, triggerText, options.extensionsNoticeRoot === undefined ? new Set() : installedExtensionSkills(options.extensionsNoticeRoot));
    if (skillPlan !== undefined) activationText = `${activationText}\n${skillPlan.text}`;
    const routeLine = triggerText === undefined ? undefined : routeLineForPrompt(mode, triggerText, agent);
    if (routeLine !== undefined) activationText = `${activationText}\n${routeLine}`;
    // lit-crucible on a plan or a run that exists judges it; the plan or run frame stays where it is.
    const judgement = mode === "lit-crucible" && triggerText !== undefined
      ? await judgeCrucible({ projectRoot, ...(options.directory === undefined ? {} : { directory: options.directory }), sessionID: input.sessionID, prompt: triggerText })
      : undefined;
    if (judgement !== undefined) activationText = `${activationText}\n${crucibleModeText(judgement, agent === "lit-plan")}`;
    if (mode === "lit-adhd") activationText = `${activationText}\n${adhdSessionNote(input.sessionID)}`;
    if (mode === "start-work" && nonEmptyTextParts.length === 1) {
      const directive = parseStartWorkLifecycleDirective(nonEmptyTextParts[0].text, { chat: true });
      const planArgument = directive === undefined ? typedStartArgument(nonEmptyTextParts[0].text) : undefined;
      // The user's typed start leaves the planning-only agent the way /start-work does; a refused one stays in it.
      if (planArgument !== undefined) {
        const started = await startTypedWork({
          projectRoot,
          sessionID: input.sessionID,
          ...(planArgument === "" ? {} : { plan: planArgument }),
          ...(options.boundedAuthority === undefined ? {} : { options: options.boundedAuthority })
        });
        const runs = started.started || started.resumed === true;
        if (runs && agent === "lit-plan") output.message.agent = "lit-implement";
        // Only the planning agent is blocked on the agent switch; any other one gets the execution text.
        if (runs || agent !== "lit-plan") activationText = startWorkPromptInjection;
        if (started.quiet !== true) startText = started.text;
        if (startText !== undefined) activationText = `${startText}\n${activationText}`;
      }
      if (directive?.action === "resume" && agent !== "lit-plan") {
        try {
          const receipt = await applyTrustedStartWorkDirective(
            projectRoot,
            input.sessionID,
            directive,
            options.boundedAuthority
          );
          activationText = `${receipt.text}\n${startWorkPromptInjection}`;
        } catch {
          activationText = "BLOCKED: bounded-authority lifecycle resume rejected. Use /start-work with the exact pending boundary, grant, work id, session, and CAS revision.";
        }
      }
    }

    // The activation is lit-loop's; re-entry, the goal question and the native-goal record read a bounded bare lit as lit-task.
    // A command body that arrives as chat text carries the banner itself: only its name and what follows it say what was asked.
    const asked = askedAfterCommandBody(triggerText ?? "");
    const behaviour = sessionMode(mode, asked);
    const reentry = options.activationMemory === undefined
      ? ({ kind: "full" } as const)
      : shownReentry(await decideReentry({
          memory: options.activationMemory,
          projectRoot,
          sessionID: input.sessionID,
          mode: behaviour,
          text: asked
        }), mode);
    const markMode = reentry.kind === "continue" ? reentry.mode : mode;
    // The turn-end check holds the model to this plan, so a short re-entry note carries it too; a bare repeat keeps the running one.
    if (reentry.kind !== "continue" || reentry.bare !== true) options.onSkillPlan?.(input.sessionID, skillPlan?.required ?? [], skillPlan?.decide ?? []);
    if (reentry.kind === "continue") {
      const plan = reentry.bare === true || skillPlan === undefined ? [] : ["This skill plan replaces any earlier skill plan in this session.", skillPlan.text];
      activationText = [...(startText === undefined ? [] : [startText]), reentry.text, ...plan, ...(reentry.bare === true || routeLine === undefined ? [] : [routeLine])].join("\n");
    }
    else if (reentry.kind === "resume") activationText = `${reentry.line}\n${activationText}`;
    else if (reentry.kind === "confirm") activationText = `${activationText}\n${reentry.line}`;

    if (
      options.activationMemory !== undefined &&
      reentry.kind !== "continue" &&
      reentry.kind !== "confirm" &&
      judgement === undefined &&
      mode !== "lit-handoff" &&
      mode !== "lit-scientific-visualization"
    ) {
      const recorded = await recordActivation({ memory: options.activationMemory, projectRoot, sessionID: input.sessionID, mode: behaviour });
      if (recorded.line !== undefined) activationText = `${activationText}\n${recorded.line}`;
    }

    // A run route's first activation asks the goal question itself; the model is told it was shown.
    if ((reentry.kind === "full" || reentry.kind === "continue") && triggerText !== undefined) {
      const offered = await offerLoopGoal({ projectRoot, sessionID: input.sessionID, mode: behaviour, text: asked, repeat: reentry.kind === "continue" });
      if (offered !== undefined) {
        options.onLoopGoalQuestion?.(offered.screen);
        activationText = `${activationText}\n${loopGoalContext(offered.line)}`;
      }
    }

    output.parts.push({
      id: `prt_litopencode_${markMode.replace("-", "_")}_${idSuffix(input.messageID ?? output.message.id)}`,
      sessionID: input.sessionID,
      messageID: input.messageID ?? output.message.id,
      type: "text",
      text: activationText,
      metadata: {
        litopencode: {
          mode: markMode,
          trigger,
          source: "chat.message",
          ...(reentry.kind === "full" ? {} : { reentry: reentry.kind })
        }
      }
    });

    const appendedLit = nonEmptyTextParts.some((part) => endsWithStandaloneLitInvocation(part.text));
    if (reentry.kind === "continue") {
      await options.onSkillContinue?.(input.sessionID, markMode, appendedLit);
      return;
    }
    if (judgement !== undefined) options.onCrucibleJudging?.(input.sessionID);
    await options.onSkillActivation?.(input.sessionID, mode, appendedLit);
    const goalRoute = nativeGoalRoute(behaviour, asked);
    if (goalRoute !== undefined) await recordNativeGoalUnavailable(projectRoot, input.sessionID, goalRoute, "opencode-1");

    if (mode === "lit-scientific-visualization") {
      options.onScientificVisualizationActivation?.(input.sessionID);
    }

    if (behaviour === "lit-task" || mode === "lit-brainstorm" || mode === "ultra-brainstorm" || isReadOnlyWorkflowFamilyPlan(mode)) return;

    try {
      await operations.init();
      await operations.append({
        type: "prompt.activated",
        trigger,
        source: "chat.message",
        mode,
        sessionID: input.sessionID,
        messageID: input.messageID ?? output.message.id,
        ...(agent === undefined ? {} : { agent }),
        timestamp: new Date().toISOString()
      });
    } catch { // no-excuse-ok: catch -- activation must survive best-effort ledger failure.
      // Prompt injection is the primary activation surface; ledger writes are best-effort.
    }
  };

  return async (input, output) => {
    const deferred: { extensionsNotice?: string } = {};
    try {
      await handle(input, output, deferred);
    } finally {
      if (deferred.extensionsNotice !== undefined) {
        output.parts.push({
          id: `prt_litopencode_extensions_notice_${idSuffix(input.messageID ?? output.message.id)}`,
          sessionID: input.sessionID,
          messageID: input.messageID ?? output.message.id,
          type: "text",
          text: deferred.extensionsNotice,
          synthetic: true,
          metadata: { litopencode: { source: "chat.message", typed: "extensions-notice" } }
        });
      }
    }
  };
}

function idSuffix(value: string): string {
  return value.replace(/[^A-Za-z0-9_]/g, "_");
}

function hasKnowledgeInjection(
  parts: readonly {
    readonly type: string;
    readonly metadata?: { readonly [key: string]: unknown };
  }[]
): boolean {
  return parts.some((part) => part.metadata?.litopencodeKnowledge !== undefined);
}
