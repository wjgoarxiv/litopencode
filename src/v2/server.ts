// LitOpenCode's OpenCode 2 server plugin. OpenCode 2 runs one instance per project location and calls
// `setup` once for it; every registration below is released by the host when the instance stops, and
// the returned cleanup releases what the plugin itself holds. There is no automatic self-update here:
// OpenCode 2 updates plugins itself (`opencode plugin update` and its update policy).
import path from "node:path";
import { noteReplyText } from "../adhd-next.ts";
import { earlierPromptsV2 } from "../lit-now.ts";
import { activeWorkFor, createAutopilotDeliveryV2, createAutopilotRuntime } from "../autopilot-hooks.ts";
import { createBrainstormRun } from "../brainstorm-run.ts";
import { suggestionNote } from "../suggestion-tier.ts";
import { isLitSession } from "../lit-session.ts";
import { createReceiptGate, receiptGateSettings } from "../receipt-gate.ts";
import { createInterfaceProbeGate } from "../interface-probe-gate.ts";
import { addedCommentNote } from "../added-comment-lines.ts";
import { createPlanDraftSaver } from "../plan-draft-save.ts";
import { createPlanNotice } from "../plan-notice.ts";
import { createSkillPlanCheck } from "../skill-plan-check.ts";
import { loadConfig } from "../config.ts";
import { createDeliverableHedgeGuard } from "../deliverable-hedge-guard.ts";
import { liveConsent } from "../goal-pipeline.ts";
import { fontAtSessionStart, startFontInBackground } from "../cli/icon-font-session.ts";
import { createLogger } from "../logger.ts";
import { outputMarkNote, readOutputMark } from "../output-mark.ts";
import { defaultOpenCodeConfigRoot, insideInstallFolder } from "../state.ts";
import { applyLitAgents, createSessionModelRoute, enforcePlanningOnly, planLitAgents, registerOpenAiProviderModels } from "./agents.ts";
import { createSessionLookupV2, projectRootFromLocation, type ServerContextLike } from "./context.ts";
import { createV2Commands } from "./commands.ts";
import { createV2Events } from "./events.ts";
import { createNativeGoal } from "./native-goal-runtime.ts";
import { createV2ToolHooks } from "./hooks.ts";
import { appendNotice } from "./notices.ts";
import { createV2SessionHooks, promptAsksNow, unwrapRunArgument } from "./session-hooks.ts";
import { addLitTools, litToolsForProject } from "./tools.ts";
import { createSessionArchiveSweep } from "../session-archive.ts";

export async function setupLitOpenCodeServer(context: ServerContextLike, fontStart: () => Promise<unknown> = fontAtSessionStart): Promise<() => Promise<void>> {
  const root = projectRootFromLocation(context.location);
  // A session inside LitOpenCode's own install folder runs without it: any state written there would stop the next install.
  if (insideInstallFolder(root) || insideInstallFolder(context.location.directory.trim() || root)) return async () => undefined;
  // No icon font here: a detached child fetches it, at most once a day. The session waits for nothing.
  startFontInBackground(fontStart);
  const loaded = await loadConfig(root);
  const logger = createLogger(loaded.paths);
  const getSession = createSessionLookupV2(context.session);
  const deliverableHedgeGuard = createDeliverableHedgeGuard({ projectRoot: context.location.directory.trim() || root });
  const agentPlan = planLitAgents(loaded.config);
  const brainstormRun = createBrainstormRun({
    dir: loaded.paths.brainstormRunsDir,
    getSession,
    send: async (sessionID, text) => {
      await context.session.prompt({ sessionID, text });
    },
    notify: (message) => appendNotice(loaded.paths.noticesFile, { title: "LitOpenCode ultra-brainstorm", message, variant: "warning", duration: 10000 })
  });
  const autopilot = createAutopilotRuntime({
    projectRoot: root,
    directory: context.location.directory.trim() || root,
    getSession,
    autopilot: loaded.config.boundedAuthority
  });
  const autopilotDelivery = createAutopilotDeliveryV2(autopilot, context.session, (message, variant) =>
    appendNotice(loaded.paths.noticesFile, { title: "LitOpenCode start-work", message, variant, duration: 8000 }));
  const skillCheck = createSkillPlanCheck();
  // One plain reminder for a planned skill neither loaded nor skipped, sent as the driver's own text. Only a
  // build with `experimental.idle` reaches this; without it the plan block alone asks for load or SKIP.
  const skillPlanTurnEnd = async (sessionID: string): Promise<void> => {
    let runActive = true;
    try {
      runActive = (await autopilot.autopilot.ownerOf()) !== undefined;
    } catch { // no-excuse-ok: catch -- an unreadable run counts as a live one, so no reminder interrupts it.
    }
    const reminder = skillCheck.turnEnd(sessionID, { runActive, waitingOnUser: liveConsent(root, sessionID) !== undefined });
    if (reminder === undefined) return;
    autopilot.markSent(reminder);
    try {
      await context.session.prompt({ sessionID, text: reminder });
    } catch { // no-excuse-ok: catch -- a failed reminder leaves the turn as it ended; the plan asks only once.
    }
  };
  const receiptGate = createReceiptGate({
    projectRoot: root,
    settings: () => receiptGateSettings(root),
    disciplined: async (sessionID) => isLitSession(sessionID) || (await autopilot.autopilot.ownerOf()) === sessionID
  });
  // Q03: a lit turn that is not a start-work run of this session; start-work rows name their own probe.
  const interfaceGate = createInterfaceProbeGate({
    disciplined: async (sessionID) => isLitSession(sessionID) && (await autopilot.autopilot.ownerOf()) !== sessionID
  });
  // Q01/Q02 at the turn end: a hold is the driver's own prompt; a warning or the closing line is a notice.
  const receiptGateTurnEnd = async (sessionID: string): Promise<void> => {
    const probe = await interfaceGate.turnEnd(sessionID);
    const decision = probe.kind === "none" ? await receiptGate.turnEnd(sessionID) : probe;
    if (decision.kind === "none") return;
    try {
      if (decision.kind !== "hold") {
        await appendNotice(loaded.paths.noticesFile, { title: "LitOpenCode receipt gate", message: decision.text, variant: "warning", duration: 10000 });
        return;
      }
      autopilot.markSent(decision.text);
      await context.session.prompt({ sessionID, text: decision.text });
    } catch { // no-excuse-ok: catch -- the gate never stops a turn end by failing.
    }
  };
  // Q08: a finished lit-plan reply is written as a draft, because the planner itself may not write.
  const planDraft = createPlanDraftSaver({ projectRoot: root, directory: context.location.directory.trim() || root });
  // X23: the newest saved plan, named once at the first turn of a session that runs no plan.
  const planNotice = createPlanNotice({ projectRoot: root, ownerOf: () => autopilot.autopilot.ownerOf() });
  const planDraftTurnEnd = async (sessionID: string): Promise<void> => {
    let agent: string | undefined;
    try {
      agent = ((await getSession(sessionID)) as { readonly agent?: string } | undefined)?.agent;
    } catch {
      return;
    }
    const saved = await planDraft.turnEnd(sessionID, agent);
    if (saved.kind === "none") return;
    try {
      await appendNotice(loaded.paths.noticesFile, { title: "LitOpenCode plan", message: saved.text, variant: "info", duration: 15000 });
    } catch { // no-excuse-ok: catch -- the draft is on disk; a lost notice loses only the notice.
    }
  };
  const toolHooks = createV2ToolHooks({
    onToolResult: (sessionID, tool, args, metadata, output) => {
      planDraft.afterTool(sessionID, tool, args);
      receiptGate.afterTool(sessionID, tool, args, metadata);
      interfaceGate.afterTool(sessionID, tool, args, metadata, output);
    },
    projectRoot: root,
    knowledgeCaptureEnabled: loaded.config.knowledge.capture,
    getSession,
    deliverableHedgeGuard,
    baseDirectory: context.location.directory.trim() || root,
    onToolDone: brainstormRun.toolDone,
    autopilot,
    onSkillLoaded: skillCheck.loaded,
    onFileChange: (sessionID, tool, args) => [skillCheck.fileChange(sessionID, tool, args), addedCommentNote(tool, args)].filter((note) => note !== undefined).join("\n\n") || undefined
  });

  await context.model.transform(registerOpenAiProviderModels);
  await context.agent.transform((editor) => applyLitAgents(editor, agentPlan));
  await context.permission.hook("evaluate", enforcePlanningOnly);
  const tools = litToolsForProject(root);
  await context.tool.transform((editor) => addLitTools(editor, tools));
  await context.tool.hook("execute.before", toolHooks.executeBefore);
  await context.tool.hook("execute.after", toolHooks.executeAfter);

  const commands = createV2Commands([defaultOpenCodeConfigRoot(), path.join(root, ".opencode")], context.session);
  await context.command.transform((editor) => commands.add(editor));

  const events = createV2Events({
    projectRoot: root,
    paths: loaded.paths,
    autoHandoffConfig: loaded.config.autoHandoff,
    boundedAuthority: loaded.config.boundedAuthority,
    getSession,
    session: context.session,
    model: context.model,
    onSessionDeleted: (sessionID) => {
      sessionHooks.clear(sessionID);
      autopilot.forget(sessionID);
      skillCheck.forget(sessionID);
      receiptGate.forget(sessionID);
      interfaceGate.forget(sessionID);
      planDraft.forget(sessionID);
      planNotice.forget(sessionID);
    },
    onText: (sessionID, text) => {
      skillCheck.text(sessionID, text);
      autopilot.noteReply(sessionID, text);
      interfaceGate.text(sessionID, text);
      planDraft.text(sessionID, text);
      noteReplyText(sessionID, text);
    },
    onFailed: skillCheck.failed,
    activeWork: activeWorkFor(autopilot, root),
    onOwnText: (text) => autopilot.markSent(text),
    onIdle: async (sessionID, interrupted) => {
      // The user stopped the turn: the skill plan's reminder would answer that stop, so the plan is dropped.
      if (interrupted) skillCheck.forget(sessionID);
      if (interrupted) await brainstormRun.interrupt(sessionID);
      await brainstormRun.idle(sessionID);
      // An interrupted turn is the user stopping the run; the driver waits for their next prompt. While the
      // automatic handoff owns the turn end (request, compaction, resume) the driver sends nothing on top of it.
      if (!interrupted && !(await events.holdsTurnEnd(sessionID))) await autopilotDelivery.onIdle(sessionID);
      if (!interrupted && !(await events.holdsTurnEnd(sessionID))) await receiptGateTurnEnd(sessionID);
      if (!interrupted) await planDraftTurnEnd(sessionID);
    }
  });
  const nativeGoal = createNativeGoal({ projectRoot: root, host: { ...(context.rpc === undefined ? {} : { rpc: context.rpc }), session: context.session } });
  const sessionHooks = createV2SessionHooks({
    projectRoot: root,
    ...(context.location.directory.trim() ? { directory: context.location.directory.trim() } : {}),
    config: loaded.config,
    getSession,
    earlierPrompts: earlierPromptsV2(context.session.context),
    routeModel: createSessionModelRoute(agentPlan, context.session, context.model),
    switchAgent: (sessionID, agent) => context.session.switchAgent({ sessionID, agent }),
    requestOptions: agentPlan.requestOptions,
    autoHandoffRoute: events.route,
    // OpenCode 2 has no `shell.env` hook, so the stored `mark` reaches the engines through the model (read each turn).
    extraSystem: async (sessionID) => {
      const mark = outputMarkNote(readOutputMark());
      return [...(await events.systemText(sessionID)), ...(await planNotice.systemText(sessionID)), ...(mark === undefined ? [] : [mark])];
    },
    acceptCommandMark: commands.acceptMark,
    nativeGoal,
    extensionsNoticeRoot: defaultOpenCodeConfigRoot(),
    autopilotAnswer: async (sessionID, text) => {
      const answer = await autopilot.answer(sessionID, text, true);
      return answer.handled ? answer.reply : undefined;
    },
    suggestion: suggestionNote,
    isOwnText: autopilot.isOwnText,
    onSkillPlan: skillCheck.plan,
    onActivation: planDraft.activated,
    onJudging: planDraft.judging
  });
  const archiveSweep = createSessionArchiveSweep(root);
  await context.session.hook("prompt", async (event) => {
    archiveSweep(event.sessionID);
    if (promptAsksNow(event)) {
      // A question about the work changes none of its gates.
      planDraft.statusAsk(event.sessionID);
      skillCheck.hold(event.sessionID);
    } else if (!autopilot.isOwnText(event.prompt.text)) {
      planDraft.prompt(event.sessionID);
      receiptGate.userPrompt(event.sessionID);
      interfaceGate.userPrompt(event.sessionID);
    }
    await brainstormRun.userText(event.sessionID, unwrapRunArgument(event.prompt.text));
    await sessionHooks.prompt(event);
  });
  await context.session.hook("context", sessionHooks.context);
  await context.session.hook("compaction", sessionHooks.compaction);
  try {
    await context.session.hook("experimental.idle", async ({ sessionID }) => {
      await nativeGoal.idle(sessionID);
      if (!(await events.holdsTurnEnd(sessionID))) await skillPlanTurnEnd(sessionID);
    });
  } catch { // no-excuse-ok: catch -- an OpenCode 2 build without the idle hook has no native /goal either; the plugin still starts.
    // Activation-time goal handling still runs; only the finished-goal check is missing.
  }
  const stopEvents = events.start(context.event);

  return async () => {
    await stopEvents();
    await nativeGoal.settled();
    deliverableHedgeGuard.dispose();
    await logger.dispose();
  };
}
