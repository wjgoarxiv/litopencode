import type { Hooks } from "@opencode-ai/plugin";
import { activationBanner } from "./activation-probe.ts";
import type { AutopilotRuntime } from "./autopilot-hooks.ts";
import type { SessionLookup } from "./session-lineage.ts";
import type { DeliverableHedgeGuardState } from "./deliverable-hedge-guard.ts";
import { dynamicRulesForPaths } from "./rules/hooks.ts";
import {
  applyLitOpenCodePostEditHook,
  applyLitOpenCodeToolAfterHook,
  applyLitOpenCodeToolBeforeHook,
  applyTaskRecursionGuard,
  mutatedFilePaths
} from "./tool-guards.ts";
import { captureKnowledgeEvent } from "./knowledge.ts";
import { createRunPathGuard } from "./run-path-guard.ts";
import { markLiveness } from "./session-liveness.ts";

type ToolExecuteBeforeHook = NonNullable<Hooks["tool.execute.before"]>;
type ToolExecuteAfterHook = NonNullable<Hooks["tool.execute.after"]>;

export type ToolExecuteHookOptions = {
  readonly getSession?: SessionLookup;
  readonly deliverableHedgeGuard?: DeliverableHedgeGuardState;
  /** With a project root, protected files are refused while a start-work run is live. */
  readonly projectRoot?: string;
  /** The host launch directory a relative tool path resolves against. */
  readonly baseDirectory?: string;
  /** The start-work autopilot: parks the shell calls a live run refuses and tracks its lanes. */
  readonly autopilot?: AutopilotRuntime;
};

export function createToolExecuteBeforeHook(options: ToolExecuteHookOptions = {}): ToolExecuteBeforeHook {
  const runPathGuard = options.projectRoot === undefined
    ? undefined
    : createRunPathGuard({
        projectRoot: options.projectRoot,
        ...(options.baseDirectory === undefined ? {} : { baseDirectory: options.baseDirectory }),
        ...(options.getSession === undefined ? {} : { getSession: options.getSession })
      });
  return async (input, output) => {
    await applyTaskRecursionGuard(input, options.getSession);
    applyLitOpenCodeToolBeforeHook(input, output);
    await runPathGuard?.before(input, output.args ?? (input as { args?: unknown }).args);
    await options.autopilot?.beforeTool(input, output.args ?? (input as { args?: unknown }).args);
    // OpenCode sends the tool arguments only in output.args before a call.
    await options.deliverableHedgeGuard?.before({ ...input, args: output.args ?? (input as { args?: unknown }).args });
  };
}

export type ToolExecuteAfterHookOptions = {
  readonly projectRoot?: string;
  readonly knowledgeCaptureEnabled?: boolean;
  readonly deliverableHedgeGuard?: DeliverableHedgeGuardState;
  readonly onSkillActivation?: (sessionID: string, skillId: string) => void | Promise<void>;
  readonly autopilot?: AutopilotRuntime;
};

export function createToolExecuteAfterHook(options: ToolExecuteAfterHookOptions = {}): ToolExecuteAfterHook {
  return async (input, output) => {
    options.autopilot?.afterTool(input);
    if (options.projectRoot !== undefined) await markLiveness(options.projectRoot, input.sessionID, "alive");
    applyLitOpenCodeToolAfterHook(input, output);
    applyLitOpenCodePostEditHook(input, output, options.projectRoot);

    const activationAction = input.tool === "lit" ? "activate"
      : input.tool === "litwork" || input.tool === "start-work" ? "start"
      : input.tool === "review-work" ? "review" : undefined;
    if (activationAction !== undefined && output.metadata?.command === input.tool &&
      output.metadata.action === activationAction && output.metadata.blocked !== true &&
      output.output.startsWith(`${activationBanner(input.tool)}\n`)) {
      await options.onSkillActivation?.(input.sessionID, input.tool);
    }

    await options.deliverableHedgeGuard?.after(input, output);

    if (options.projectRoot !== undefined && output.metadata?.litopencodeKnowledgeCapture !== undefined) {
      const request = output.metadata.litopencodeKnowledgeCapture;
      const metadata = { ...output.metadata };
      delete metadata.litopencodeKnowledgeCapture;
      try {
        const event = typeof request === "object" && request !== null
          ? { ...request as Record<string, unknown>, source: input.tool }
          : request;
        const receipt = await captureKnowledgeEvent(options.projectRoot, event, {
          surface: "tool.execute.after",
          captureEnabled: options.knowledgeCaptureEnabled
        });
        const knowledgeReceipt = receipt.status === "rejected"
          ? { status: receipt.status, reason: receipt.reason }
          : receipt.status === "disabled"
          ? { status: receipt.status }
          : { status: receipt.status, id: receipt.record.id, state: receipt.record.state };
        output.metadata = { ...metadata, litopencodeKnowledgeReceipt: knowledgeReceipt };
      } catch {
        output.metadata = { ...metadata, litopencodeKnowledgeReceipt: { status: "rejected", reason: "STORE_ERROR" } };
      }
    }

    // The dynamic rules lane rides the same post-edit surface: rules scoped by globs are delivered
    // only when a path the session actually mutated matches one.
    if (options.projectRoot === undefined) return;
    if (input.tool !== "edit" && input.tool !== "write") return;
    const mutated = mutatedFilePaths(input.args);
    if (mutated.length === 0) return;

    try {
      const rules = await dynamicRulesForPaths({ projectRoot: options.projectRoot }, input.sessionID, mutated);
      if (rules.text === "") return;
      output.output = `${output.output}\n\n${rules.text}`;
      output.metadata = { ...output.metadata, litopencodeRules: { lane: "dynamic", ruleCount: rules.ruleCount } };
    } catch { // no-excuse-ok: catch -- a rules read must never break the tool result the user is waiting on.
      // Rule discovery touches the filesystem; an unreadable repository must not fail the edit.
    }
  };
}
