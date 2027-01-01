import { advisoryGoalCheck, advisoryLoopGoalCheck, liveConsent } from "./goal-pipeline.ts";
import type { Hooks, PluginInput } from "@opencode-ai/plugin";
import { fileURLToPath } from "node:url";
import { createChatMessageActivationHook, showActivationToast } from "./activation.ts";
import { createActivationMemory } from "./activation-reentry.ts";
import { noteReplyText } from "./adhd-next.ts";
import { earlierPromptsV1, nowAskOfParts } from "./lit-now.ts";
import { registerLitOpenCodeAgents } from "./agents.ts";
import { createAutoHandoff } from "./auto-handoff-hooks.ts";
import { activeWorkFor, createAutopilotDeliveryV1, createAutopilotRuntime } from "./autopilot-hooks.ts";
import { createBoundedAuthorityEventHook, type TurnRoute } from "./bounded-authority-hooks.ts";
import { precompactNote } from "./precompact-note.ts";
import { suggestionNote } from "./suggestion-tier.ts";
import { createBrainstormRun } from "./brainstorm-run.ts";
import { createCommandActivationHook } from "./commands.ts";
import { loadConfig } from "./config.ts";
import { createDeliverableHedgeGuard } from "./deliverable-hedge-guard.ts";
import { createToolExecuteAfterHook, createToolExecuteBeforeHook } from "./hooks.ts";
import { createLogger } from "./logger.ts";
import { createIgnitionState, stripIgnitionMarksFromHistory } from "./ignition.ts";
import { forgetLitSession, isLitSession, markLitSession } from "./lit-session.ts";
import { createReceiptGate, receiptGateSettings } from "./receipt-gate.ts";
import { createGoalAutoloop } from "./goal-autoloop.ts";
import { createInterfaceProbeGate } from "./interface-probe-gate.ts";
import { addedCommentNote } from "./added-comment-lines.ts";
import { createPlanDraftSaver } from "./plan-draft-save.ts";
import { createPlanNotice } from "./plan-notice.ts";
import { createSessionLookup } from "./session-lineage.ts";
import { createSkillPlanCheck } from "./skill-plan-check.ts";
import { markLiveness } from "./session-liveness.ts";
import { applyCompactionRuleReset, applyStaticRuleInjection } from "./rules/hooks.ts";
import { createSessionArchiveSweep } from "./session-archive.ts";
import { defaultOpenCodeConfigRoot, insideInstallFolder } from "./state.ts";
import { createOutputMarkShellEnvHook } from "./output-mark.ts";
import { litOpenCodeTools } from "./tools.ts";
import { autoUpdateDiagnostic, canContinueAfterAutoUpdate, runPluginAutoUpdate } from "./cli/auto-update.ts";
import { fontAtSessionStart, startFontInBackground } from "./cli/icon-font-session.ts";

function trustedCommandSkillId(part: unknown): string | undefined {
  if (typeof part !== "object" || part === null || !("metadata" in part)) return undefined;
  const metadata = part.metadata;
  if (typeof metadata !== "object" || metadata === null || !("litopencode" in metadata)) return undefined;
  const marker = metadata.litopencode;
  if (typeof marker !== "object" || marker === null || !("banner" in marker) || !("command" in marker)) return undefined;
  return typeof marker.banner === "string" && typeof marker.command === "string" ? marker.command : undefined;
}

export function resolvePluginProjectRoot(input?: Pick<PluginInput, "directory" | "worktree">): string {
  const worktree = input?.worktree?.trim();
  if (worktree !== undefined && worktree !== "" && worktree !== "/") return worktree;

  const directory = input?.directory?.trim();
  if (directory !== undefined && directory !== "") return directory;

  return ".";
}

export function createLitOpenCodePlugin(autoUpdateRunner: typeof runPluginAutoUpdate = runPluginAutoUpdate, fontStart: () => Promise<unknown> = fontAtSessionStart) {
  return async (input?: PluginInput): Promise<Hooks> => {
    // Await the foreground barrier before exposing hooks. A packaged plugin may
    // update its registration before the host proceeds. If the transaction
    // cannot prove rollback, fail closed instead of exposing a mixed state.
    const autoUpdateResult = await autoUpdateRunner();
    if (!canContinueAfterAutoUpdate(autoUpdateResult)) throw new Error(autoUpdateDiagnostic(autoUpdateResult));
    const root = resolvePluginProjectRoot(input);
    // A session inside LitOpenCode's own install folder runs without it: any state written there would stop the next install.
    if (insideInstallFolder(root) || insideInstallFolder(input?.directory?.trim() || root)) return {};
    // No icon font here: a detached child fetches it, at most once a day. The session waits for nothing.
    startFontInBackground(fontStart);
    const loaded = await loadConfig(root);
    const logger = createLogger(loaded.paths);
    const getSession = createSessionLookup(input?.client);
    const ignitionState = createIgnitionState();
    // The completion mark resets every root turn; which discipline a session runs must outlive the turn.
    const activationMemory = createActivationMemory();
    const autoHandoff = createAutoHandoff({
      projectRoot: root,
      paths: loaded.paths,
      client: input?.client,
      config: loaded.config.autoHandoff,
      ...(getSession === undefined ? {} : { getSession }),
      activeWork: (sessionID) => activeWorkFor(autopilot, root)(sessionID),
      onOwnText: (text) => autopilot.markSent(text),
      stopped: (sessionID) => interrupted.has(sessionID)
    });
    const brainstormRun = createBrainstormRun({
      dir: loaded.paths.brainstormRunsDir,
      getSession,
      send: async (sessionID, text, route) => {
        if (input?.client === undefined) return;
        await input.client.session.promptAsync({
          path: { id: sessionID },
          query: { directory: root },
          body: {
            ...(route?.agent === undefined ? {} : { agent: route.agent }),
            ...(route?.providerID === undefined || route.modelID === undefined ? {} : { model: { providerID: route.providerID, modelID: route.modelID } }),
            parts: [{ type: "text", text }]
          }
        });
      },
      notify: (message) => {
        try {
          void input?.client?.tui?.showToast({ body: { title: "LitOpenCode ultra-brainstorm", message, variant: "warning", duration: 10000 } })?.catch(() => undefined);
        } catch { // no-excuse-ok: catch -- a missing TUI must never stop the session; the run stays paused.
        }
      }
    });
    const withBrainstormToolCount = (hook: NonNullable<Hooks["tool.execute.after"]>): NonNullable<Hooks["tool.execute.after"]> => async (toolInput, toolOutput) => {
      await brainstormRun.toolDone({ sessionID: toolInput.sessionID, tool: toolInput.tool, args: toolInput.args, output: typeof toolOutput.output === "string" ? toolOutput.output : "" });
      await hook(toolInput, toolOutput);
    };
    const archiveSweep = createSessionArchiveSweep(root);
    // The run guard reads what the user typed, and the agent and model to continue on, before activation runs.
    const withBrainstormUserText = (hook: NonNullable<Hooks["chat.message"]>): NonNullable<Hooks["chat.message"]> => async (messageInput, messageOutput) => {
      archiveSweep(messageInput.sessionID);
      const typed = messageOutput.parts.flatMap((part) => (part.type === "text" && part.synthetic !== true ? [part.text] : [])).join("\n");
      if (nowAskOfParts(messageOutput.parts) !== undefined) {
        // A question about the work changes none of its gates.
        planDraft.statusAsk(messageInput.sessionID);
        skillCheck.hold(messageInput.sessionID);
      } else if (typed.trim() !== "" && !autopilot.isOwnText(typed)) {
        planDraft.prompt(messageInput.sessionID);
        receiptGate.userPrompt(messageInput.sessionID);
        interfaceGate.userPrompt(messageInput.sessionID);
        goalAutoloop.userPrompt(messageInput.sessionID, typed);
      }
      await brainstormRun.userText(messageInput.sessionID, typed, {
        ...(messageInput.agent === undefined ? {} : { agent: messageInput.agent }),
        ...(messageInput.model === undefined ? {} : { providerID: messageInput.model.providerID, modelID: messageInput.model.modelID })
      });
      await hook(messageInput, messageOutput);
    };
    // The host resolves a relative write or edit path against its launch directory, which can be a subfolder of the worktree.
    const deliverableHedgeGuard = createDeliverableHedgeGuard({ projectRoot: input?.directory?.trim() || root });
    const recordSkillActivation = async (sessionID: string, skillId: string, appendedLit = false): Promise<void> => {
      showActivationToast(input?.client, skillId);
      markLitSession(sessionID);
      ignitionState.activate(sessionID, skillId, !appendedLit);
    };
    // A prompt the plugin sends stays on the agent and model of the session's last turn.
    const turnRoutes = new Map<string, TurnRoute>();
    const routeOf = (sessionID: string): TurnRoute => turnRoutes.get(sessionID) ?? {};
    // An approved run cannot go on in a planning-only agent, so there the host's default agent takes it over.
    const runRouteOf = (sessionID: string): TurnRoute => {
      const route = routeOf(sessionID);
      return route.agent === "lit-plan" || route.agent === "plan" ? {} : route;
    };
    const withTurnRoute = (hook: NonNullable<Hooks["chat.message"]>): NonNullable<Hooks["chat.message"]> => async (messageInput, messageOutput) => {
      const agent = messageOutput.message.agent ?? messageInput.agent;
      const model = messageOutput.message.model ?? messageInput.model;
      // A prompt of the plugin that was on its way when the user stopped lifts nothing.
      const text = messageOutput.parts.flatMap((part) => (part.type === "text" && part.synthetic !== true ? [part.text] : [])).join("\n");
      if (!autopilot.isOwnText(text)) interrupted.delete(messageInput.sessionID);
      turnRoutes.set(messageInput.sessionID, {
        ...(agent === undefined ? {} : { agent }),
        ...(model === undefined ? {} : { model: { providerID: model.providerID, modelID: model.modelID } })
      });
      const before = messageOutput.message.agent;
      await hook(messageInput, messageOutput);
      // A typed start moved this turn out of the planning agent: it is no planning turn any more.
      if (messageOutput.message.agent !== before) {
        const { agent: _planning, ...route } = routeOf(messageInput.sessionID);
        turnRoutes.set(messageInput.sessionID, route);
      }
    };
    const boundedAuthorityEvent = createBoundedAuthorityEventHook(root, input?.client, loaded.config.boundedAuthority, runRouteOf, (sessionID) => interrupted.has(sessionID));
    const autopilot = createAutopilotRuntime({
      projectRoot: root,
      directory: input?.directory?.trim() || root,
      ...(getSession === undefined ? {} : { getSession }),
      autopilot: loaded.config.boundedAuthority
    });
    const autopilotDelivery = createAutopilotDeliveryV1(autopilot, input?.client, root, runRouteOf);
    const skillCheck = createSkillPlanCheck();
    // Sessions whose turn the user stopped: the plugin starts no turn there until their next prompt, as on OpenCode 2.
    // OpenCode 1 publishes two idles for one stop, so an idle does not clear the mark.
    const interrupted = new Set<string>();
    type ToolAfter = NonNullable<Hooks["tool.execute.after"]>;
    // The skill tool's text is read before any later hook appends to it. The first-write reminder goes last, on
    // the result of a file change that already ran.
    const receiptGate = createReceiptGate({
      projectRoot: root,
      settings: () => receiptGateSettings(root),
      disciplined: async (sessionID) => isLitSession(sessionID) || (await autopilot.autopilot.ownerOf()) === sessionID
    });
    // Q03: a lit turn that is not a start-work run of this session; start-work rows name their own probe.
    const interfaceGate = createInterfaceProbeGate({
      disciplined: async (sessionID) => isLitSession(sessionID) && (await autopilot.autopilot.ownerOf()) !== sessionID
    });
    // Q01/Q02 at the turn end: a warning is a toast; a hold or the closing line is the driver's own prompt or toast.
    const receiptGateTurnEnd = async (sessionID: string): Promise<boolean> => {
      const probe = await interfaceGate.turnEnd(sessionID);
      const decision = probe.kind === "none" ? await receiptGate.turnEnd(sessionID) : probe;
      if (decision.kind === "none") return false;
      try {
        if (decision.kind !== "hold" || input?.client === undefined) {
          await input?.client?.tui?.showToast({ body: { title: "LitOpenCode receipt gate", message: decision.text, variant: "warning", duration: 10000 } });
          return false;
        }
        autopilot.markSent(decision.text);
        await input.client.session.promptAsync({
          path: { id: sessionID },
          query: { directory: root },
          body: { ...routeOf(sessionID), parts: [{ type: "text", text: decision.text }] }
        } as Parameters<NonNullable<PluginInput["client"]>["session"]["promptAsync"]>[0]);
        return true;
      } catch { // no-excuse-ok: catch -- the gate never stops a turn end by failing.
        return false;
      }
    };
    // X08: OpenCode 1 has no /goal, so an open litgoal criterion of this session sends one capped continuation.
    // The start-work run owner is left to the run's own driver, so one turn end never queues two prompts.
    const goalAutoloop = createGoalAutoloop({
      projectRoot: root,
      send: async (sessionID, text) => {
        if (input?.client === undefined) return false;
        try {
          autopilot.markSent(text);
          await input.client.session.promptAsync({
            path: { id: sessionID },
            query: { directory: root },
            body: { ...routeOf(sessionID), parts: [{ type: "text", text }] }
          } as Parameters<NonNullable<PluginInput["client"]>["session"]["promptAsync"]>[0]);
          return true;
        } catch { // no-excuse-ok: catch -- a failed send only ends this turn; the counter already moved.
          return false;
        }
      },
      notify: (_sessionID, text) => {
        try {
          void input?.client?.tui?.showToast({ body: { title: "LitOpenCode goal", message: text, variant: "info", duration: 10000 } })?.catch(() => undefined);
        } catch { // no-excuse-ok: catch -- a missing toast loses only the note.
        }
      }
    });
    const goalAutoloopTurnEnd = async (sessionID: string): Promise<void> => {
      if ((await autopilot.autopilot.ownerOf()) === sessionID) return;
      await goalAutoloop.turnEnd(sessionID);
    };
    // Q08: a finished lit-plan reply is written as a draft, because the planner itself may not write.
    const planDraft = createPlanDraftSaver({ projectRoot: root, directory: input?.directory?.trim() || root });
    // X23: the newest saved plan, named once at the first turn of a session that runs no plan.
    const planNotice = createPlanNotice({ projectRoot: root, ownerOf: () => autopilot.autopilot.ownerOf() });
    /** An activation the user typed or ran as a command; a tool the model calls goes to recordSkillActivation alone. */
    const recordUserActivation = async (sessionID: string, skillId: string, appendedLit = false): Promise<void> => {
      planDraft.activated(sessionID, skillId);
      await recordSkillActivation(sessionID, skillId, appendedLit);
    };
    const planDraftTurnEnd = async (sessionID: string): Promise<void> => {
      const saved = await planDraft.turnEnd(sessionID, routeOf(sessionID).agent);
      if (saved.kind === "none") return;
      try {
        await input?.client?.tui?.showToast({ body: { title: "LitOpenCode plan", message: saved.text, variant: "info", duration: 15000 } });
      } catch { // no-excuse-ok: catch -- the draft is on disk; a missing toast loses only the notice.
      }
    };
    const withSkillPlanLoads = (hook: ToolAfter): ToolAfter => async (toolInput, toolOutput) => {
      planDraft.afterTool(toolInput.sessionID, toolInput.tool, toolInput.args);
      receiptGate.afterTool(toolInput.sessionID, toolInput.tool, toolInput.args, toolOutput.metadata);
      interfaceGate.afterTool(toolInput.sessionID, toolInput.tool, toolInput.args, toolOutput.metadata, typeof toolOutput.output === "string" ? toolOutput.output : "");
      if (toolInput.tool === "skill") skillCheck.loaded(toolInput.sessionID, toolInput.args, typeof toolOutput.output === "string" ? toolOutput.output : "");
      await hook(toolInput, toolOutput);
      const reminder = skillCheck.fileChange(toolInput.sessionID, toolInput.tool, toolInput.args);
      if (reminder !== undefined && typeof toolOutput.output === "string") toolOutput.output = `${toolOutput.output}\n\n${reminder}`;
      const comments = addedCommentNote(toolInput.tool, toolInput.args);
      if (comments !== undefined && typeof toolOutput.output === "string") toolOutput.output = `${toolOutput.output}\n\n${comments}`;
    };
    // One plain reminder for a planned skill neither loaded nor skipped, sent as the driver's own text.
    const skillPlanTurnEnd = async (sessionID: string): Promise<void> => {
      let runActive = true;
      try {
        runActive = (await autopilot.autopilot.ownerOf()) !== undefined;
      } catch { // no-excuse-ok: catch -- an unreadable run counts as a live one, so no reminder interrupts it.
      }
      const reminder = skillCheck.turnEnd(sessionID, { runActive, waitingOnUser: liveConsent(root, sessionID) !== undefined });
      if (reminder === undefined || input?.client === undefined) return;
      autopilot.markSent(reminder);
      try {
        await input.client.session.promptAsync({
          path: { id: sessionID },
          query: { directory: root },
          body: { ...routeOf(sessionID), parts: [{ type: "text", text: reminder }] }
        } as Parameters<NonNullable<PluginInput["client"]>["session"]["promptAsync"]>[0]);
      } catch { // no-excuse-ok: catch -- a failed reminder leaves the turn as it ended; the plan asks only once.
      }
    };
    // Keyed by session: the host resolves command parts into a new array before chat.message runs.
    const trustedCommandActivations = new Map<string, string>();
    // A `/lit-crucible` that judges a plan: the root-turn reset of the plan saver comes after the command hook, so the chat hook sets it again.
    const judgingCommands = new Set<string>();
    const commandNotices = new Map<string, string>();
    const commandActivation = createCommandActivationHook(root, {
      commandAliasRoot: defaultOpenCodeConfigRoot(),
      boundedAuthority: loaded.config.boundedAuthority,
      knowledgeCaptureEnabled: loaded.config.knowledge.capture,
      autoHandoffRoute: autoHandoff.route,
      ...(input?.directory?.trim() ? { directory: input.directory.trim() } : {}),
      onCrucibleJudging: (sessionID) => {
        judgingCommands.add(sessionID);
        planDraft.judging(sessionID);
      },
      onSkillActivation: recordUserActivation,
      onPlanQuestion: (line) => {
        try {
          void input?.client?.tui?.showToast({ body: { title: "LitOpenCode plan", message: line, variant: "info", duration: 30000 } })?.catch(() => undefined);
        } catch { // no-excuse-ok: catch -- a missing TUI must never block the plan save.
          // The question still rides the saved-plan notice.
        }
      },
      onLoopGoalQuestion: (line) => {
        try {
          void input?.client?.tui?.showToast({ body: { title: "LitOpenCode goal", message: line, variant: "info", duration: 30000 } })?.catch(() => undefined);
        } catch { // no-excuse-ok: catch -- a missing TUI must never block the command.
          // The consent stays recorded, so the user's yes still arms the goal.
        }
      }
    });

    const hooks: Hooks = {
      config: async (config) => {
        registerLitOpenCodeAgents(config, loaded.config);
      },
      event: async (eventInput) => {
        if (eventInput.event.type === "session.error" && eventInput.event.properties.error?.name === "MessageAbortedError" && eventInput.event.properties.sessionID !== undefined) {
          interrupted.add(eventInput.event.properties.sessionID);
        }
        if (eventInput.event.type === "session.idle") {
          await markLiveness(root, eventInput.event.properties.sessionID, "idle");
          await brainstormRun.idle(eventInput.event.properties.sessionID);
          // OpenCode 1 has no /goal: an armed goal is checked here, as an advisory, when the turn ends.
          const line = advisoryGoalCheck(root, eventInput.event.properties.sessionID)
            ?? await advisoryLoopGoalCheck(root, eventInput.event.properties.sessionID);
          if (line !== undefined) {
            try {
              await input?.client?.tui?.showToast({ body: { title: "LitOpenCode goal", message: line, variant: "info", duration: 10000 } });
            } catch { // no-excuse-ok: catch -- a missing toast must not stop the session; the intent file holds the result.
            }
          }
        }
        // The bounded-authority hook runs first, so a progress fence it continued is seen by the driver.
        await boundedAuthorityEvent(eventInput);
        if (eventInput.event.type === "session.idle") {
          // The handoff reads the turn end first: while it owns the turn end (request, compaction, resume) the
          // driver and the skill-plan reminder send nothing of their own, so no second turn is queued on top.
          await autoHandoff.event(eventInput);
          if (!interrupted.has(eventInput.event.properties.sessionID) && !(await autoHandoff.holdsTurnEnd(eventInput.event.properties.sessionID))) {
            await autopilotDelivery.onIdle(eventInput.event.properties.sessionID);
            await skillPlanTurnEnd(eventInput.event.properties.sessionID);
            if (!(await receiptGateTurnEnd(eventInput.event.properties.sessionID))) await goalAutoloopTurnEnd(eventInput.event.properties.sessionID);
            await planDraftTurnEnd(eventInput.event.properties.sessionID);
          }
        }
        if (eventInput.event.type === "session.deleted") {
          await markLiveness(root, eventInput.event.properties.info.id, "ended");
          ignitionState.clear(eventInput.event.properties.info.id);
          activationMemory.forget(eventInput.event.properties.info.id);
          forgetLitSession(eventInput.event.properties.info.id);
          trustedCommandActivations.delete(eventInput.event.properties.info.id);
          autopilot.forget(eventInput.event.properties.info.id);
          skillCheck.forget(eventInput.event.properties.info.id);
          receiptGate.forget(eventInput.event.properties.info.id);
          goalAutoloop.forget(eventInput.event.properties.info.id);
          interfaceGate.forget(eventInput.event.properties.info.id);
          planDraft.forget(eventInput.event.properties.info.id);
          planNotice.forget(eventInput.event.properties.info.id);
          turnRoutes.delete(eventInput.event.properties.info.id);
          interrupted.delete(eventInput.event.properties.info.id);
        }
        if (eventInput.event.type === "session.error" && eventInput.event.properties.error?.name === "MessageAbortedError" && eventInput.event.properties.sessionID !== undefined) {
          // The user stopped the turn: the skill plan's reminder would answer that stop, so the plan is dropped.
          skillCheck.forget(eventInput.event.properties.sessionID);
          await brainstormRun.interrupt(eventInput.event.properties.sessionID);
        } else if (eventInput.event.type === "session.error" && eventInput.event.properties.sessionID !== undefined) {
          // A provider or API error ended the turn: a reminder at the idle that follows would fail the same way.
          skillCheck.failed(eventInput.event.properties.sessionID);
        }
        if (eventInput.event.type !== "session.idle") await autoHandoff.event(eventInput);
      },
      tool: litOpenCodeTools,
      "chat.message": withTurnRoute(withBrainstormUserText(createChatMessageActivationHook(root, {
        getSession,
        earlierPrompts: earlierPromptsV1(input?.client === undefined ? undefined : async (sessionID, limit) => (await input.client.session.messages({ path: { id: sessionID }, query: { directory: root, limit } })).data),
        boundedAuthority: loaded.config.boundedAuthority,
        ...(input?.directory?.trim() ? { directory: input.directory.trim() } : {}),
        knowledgeCaptureEnabled: loaded.config.knowledge.capture,
        autoHandoffRoute: autoHandoff.route,
        onRootUserTurn: (sessionID) => {
          ignitionState.resetDiscipline(sessionID);
        },
        onSkillActivation: recordUserActivation,
        onTypedStart: (sessionID) => planDraft.activated(sessionID, "start-work"),
        onCrucibleJudging: (sessionID) => planDraft.judging(sessionID),
        activationMemory,
        onSkillContinue: (sessionID, skillId, appendedLit = false) => {
          planDraft.activated(sessionID, skillId);
          markLitSession(sessionID);
          ignitionState.activate(sessionID, skillId, !appendedLit);
        },
        trustedInjectedSkill: (sessionID) => {
          const skillId = trustedCommandActivations.get(sessionID);
          trustedCommandActivations.delete(sessionID);
          return skillId;
        },
        onTrustedSkillResume: (sessionID, skillId) => {
          if (judgingCommands.delete(sessionID)) planDraft.judging(sessionID);
          planDraft.activated(sessionID, skillId);
          markLitSession(sessionID);
          ignitionState.activate(sessionID, skillId);
        },
        extensionsNoticeRoot: defaultOpenCodeConfigRoot(),
        onLoopGoalQuestion: (line) => {
          try {
            void input?.client?.tui?.showToast({ body: { title: "LitOpenCode goal", message: line, variant: "info", duration: 30000 } })?.catch(() => undefined);
          } catch { // no-excuse-ok: catch -- a missing TUI must never block the activation.
            // The question still reaches the model as context, and the consent stays recorded.
          }
        },
        takeCommandNotice: (sessionID) => {
          const notice = commandNotices.get(sessionID);
          commandNotices.delete(sessionID);
          return notice;
        },
        autopilotAnswer: async (sessionID, text, typed) => {
          const answer = await autopilot.answer(sessionID, text, typed);
          return answer.handled ? answer.reply : undefined;
        },
        suggestion: suggestionNote,
        isOwnText: autopilot.isOwnText,
        onSkillPlan: skillCheck.plan
      }))),
      "command.execute.before": async (commandInput, commandOutput) => {
        const priorLength = commandOutput.parts.length;
        judgingCommands.delete(commandInput.sessionID);
        await commandActivation(commandInput, commandOutput);
        const activationPart = commandOutput.parts.slice(priorLength).reverse().find(
          (part) => trustedCommandSkillId(part) !== undefined
        );
        const skillId = trustedCommandSkillId(activationPart);
        // The saved-plan notice and its approval question reach the model through chat.message.
        const saved = commandOutput.parts.slice(priorLength).find((part) => part.type === "text" && (part.metadata as { litopencode?: { operation?: string } } | undefined)?.litopencode?.operation === "save-plan");
        if (saved?.type === "text") commandNotices.set(commandInput.sessionID, saved.text);
        else commandNotices.delete(commandInput.sessionID);
        if (skillId === undefined) trustedCommandActivations.delete(commandInput.sessionID);
        else trustedCommandActivations.set(commandInput.sessionID, skillId);
      },
      "experimental.text.complete": async (textInput, textOutput) => {
        skillCheck.text(textInput.sessionID, textOutput.text);
        autopilot.noteReply(textInput.sessionID, textOutput.text);
        interfaceGate.text(textInput.sessionID, textOutput.text);
        planDraft.text(textInput.sessionID, textOutput.text);
        noteReplyText(textInput.sessionID, textOutput.text);
        await ignitionState.complete(textInput, textOutput);
      },
      "experimental.chat.messages.transform": stripIgnitionMarksFromHistory,
      "shell.env": createOutputMarkShellEnvHook(),
      "experimental.chat.system.transform": async (transformInput, transformOutput) => {
        await applyStaticRuleInjection({
          projectRoot: root,
          bundledRulesDir: fileURLToPath(new URL("../rules/bundled-rules", import.meta.url)),
          outputStyle: loaded.config.outputStyle
        }, transformInput, transformOutput);
        await autoHandoff.systemTransform(transformInput, transformOutput);
        if (typeof transformInput.sessionID === "string" && transformInput.sessionID !== "" && Array.isArray(transformOutput.system)) {
          transformOutput.system.push(...(await planNotice.systemText(transformInput.sessionID)));
        }
      },
      "experimental.session.compacting": async (compactInput, compactOutput) => {
        activationMemory.forget(compactInput.sessionID);
        await applyCompactionRuleReset(compactInput, compactOutput);
        const note = await precompactNote(root, compactInput.sessionID);
        if (note !== undefined && Array.isArray(compactOutput.context)) compactOutput.context.push(note);
      },
      dispose: async () => {
        deliverableHedgeGuard.dispose();
        ignitionState.dispose();
        await logger.dispose();
      }
    };

    Object.defineProperties(hooks, {
      "tool.execute.before": {
        value: createToolExecuteBeforeHook({ getSession, deliverableHedgeGuard, projectRoot: root, baseDirectory: input?.directory?.trim() || root, autopilot }),
        enumerable: false
      },
      "tool.execute.after": {
        value: withSkillPlanLoads(withBrainstormToolCount(createToolExecuteAfterHook({
          projectRoot: root,
          knowledgeCaptureEnabled: loaded.config.knowledge.capture,
          deliverableHedgeGuard,
          onSkillActivation: recordSkillActivation,
          autopilot
        }))),
        enumerable: false
      }
    });

    return hooks;
  };
}

const litOpenCodePlugin = createLitOpenCodePlugin();

export default litOpenCodePlugin;
