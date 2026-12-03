// LitOpenCode's OpenCode 2 server plugin. OpenCode 2 runs one instance per project location and calls
// `setup` once for it; every registration below is released by the host when the instance stops, and
// the returned cleanup releases what the plugin itself holds. There is no automatic self-update here:
// OpenCode 2 updates plugins itself (`opencode plugin update` and its update policy).
import path from "node:path";
import { createAutopilotDeliveryV2, createAutopilotRuntime } from "../autopilot-hooks.ts";
import { createBrainstormRun } from "../brainstorm-run.ts";
import { suggestionNote } from "../suggestion-tier.ts";
import { createSkillPlanCheck } from "../skill-plan-check.ts";
import { loadConfig } from "../config.ts";
import { createDeliverableHedgeGuard } from "../deliverable-hedge-guard.ts";
import { liveConsent } from "../goal-pipeline.ts";
import { createLogger } from "../logger.ts";
import { defaultOpenCodeConfigRoot, insideInstallFolder } from "../state.ts";
import { applyLitAgents, createSessionModelRoute, enforcePlanningOnly, planLitAgents, registerOpenAiProviderModels } from "./agents.ts";
import { createSessionLookupV2, projectRootFromLocation, type ServerContextLike } from "./context.ts";
import { createV2Commands } from "./commands.ts";
import { createV2Events } from "./events.ts";
import { createNativeGoal } from "./native-goal-runtime.ts";
import { createV2ToolHooks } from "./hooks.ts";
import { appendNotice } from "./notices.ts";
import { createV2SessionHooks, unwrapRunArgument } from "./session-hooks.ts";
import { addLitTools, litToolsForProject } from "./tools.ts";

export async function setupLitOpenCodeServer(context: ServerContextLike): Promise<() => Promise<void>> {
  const root = projectRootFromLocation(context.location);
  // A session inside LitOpenCode's own install folder runs without it: any state written there would stop the next install.
  if (insideInstallFolder(root) || insideInstallFolder(context.location.directory.trim() || root)) return async () => undefined;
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
  const toolHooks = createV2ToolHooks({
    projectRoot: root,
    knowledgeCaptureEnabled: loaded.config.knowledge.capture,
    getSession,
    deliverableHedgeGuard,
    baseDirectory: context.location.directory.trim() || root,
    onToolDone: brainstormRun.toolDone,
    autopilot,
    onSkillLoaded: skillCheck.loaded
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
    },
    onText: skillCheck.text,
    onIdle: async (sessionID, interrupted) => {
      // The user stopped the turn: the skill plan's reminder would answer that stop, so the plan is dropped.
      if (interrupted) skillCheck.forget(sessionID);
      if (interrupted) await brainstormRun.interrupt(sessionID);
      await brainstormRun.idle(sessionID);
      // An interrupted turn is the user stopping the run; the driver waits for their next prompt.
      if (!interrupted) await autopilotDelivery.onIdle(sessionID);
    }
  });
  const nativeGoal = createNativeGoal({ projectRoot: root, host: { ...(context.rpc === undefined ? {} : { rpc: context.rpc }), session: context.session } });
  const sessionHooks = createV2SessionHooks({
    projectRoot: root,
    ...(context.location.directory.trim() ? { directory: context.location.directory.trim() } : {}),
    config: loaded.config,
    getSession,
    routeModel: createSessionModelRoute(agentPlan, context.session, context.model),
    requestOptions: agentPlan.requestOptions,
    autoHandoffRoute: events.route,
    extraSystem: events.systemText,
    acceptCommandMark: commands.acceptMark,
    nativeGoal,
    extensionsNoticeRoot: defaultOpenCodeConfigRoot(),
    autopilotAnswer: async (sessionID, text) => {
      const answer = await autopilot.answer(sessionID, text, true);
      return answer.handled ? answer.reply : undefined;
    },
    suggestion: suggestionNote,
    isOwnText: autopilot.isOwnText,
    onSkillPlan: skillCheck.plan
  });
  await context.session.hook("prompt", async (event) => {
    await brainstormRun.userText(event.sessionID, unwrapRunArgument(event.prompt.text));
    await sessionHooks.prompt(event);
  });
  await context.session.hook("context", sessionHooks.context);
  await context.session.hook("compaction", sessionHooks.compaction);
  try {
    await context.session.hook("experimental.idle", async ({ sessionID }) => {
      await nativeGoal.idle(sessionID);
      await skillPlanTurnEnd(sessionID);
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
