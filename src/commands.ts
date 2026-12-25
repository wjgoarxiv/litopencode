import { randomUUID } from "node:crypto";
import { activationBanner, activationProbeInstruction } from "./activation-probe.ts";
import { adhdViewForPrompt } from "./activation-routing.ts";
import { renamedSkillId, skillRenameNote } from "./skill-renames.ts";
import { questionForModel, questionForScreen } from "./goal-guide.ts";
import { proposeGoal } from "./goal-pipeline.ts";
import type { Hooks } from "@opencode-ai/plugin";
import {
  comprehendPromptInjection,
  debuggingPromptInjection,
  deepInterviewPromptInjection,
  gitMasterPromptInjection,
  lspPromptInjection,
  lspSetupPromptInjection,
  rulesPromptInjection,
  browserDrivePromptInjection,
  structuralSearchPromptInjection,
  litGoalPromptInjection,
  litBrainstormPromptInjection,
  ultraBrainstormPromptInjection,
  litTeamPromptInjection,
  litHijackPromptInjection,
  litAdhdPromptInjection,
  adhdSessionNote,
  adhdViewNote,
  litCruciblePromptInjection,
  initDeepPromptInjection,
  litLoopPromptInjection,
  litPlanPromptInjection,
  litRecapPromptInjection,
  litHandoffPromptInjection,
  litResearchPromptInjection,
  litCodePromptInjection,
  refactorPromptInjection,
  removeAiSlopsPromptInjection,
  reviewModeForcedNote,
  reviewWorkPromptInjection,
  scientificVisualizationPromptInjection,
  startWorkPromptInjection,
  litBurnoffFilePromptInjection,
  litFetchPromptInjection,
  litHumanizerPromptInjection
} from "./activation.ts";
import { createLitGoalOperations } from "./ledger.ts";
import { commandAliasOwnership } from "./cli/command-alias-ownership.ts";
import {
  applyTrustedStartWorkDirective,
  parseStartWorkLifecycleDirective
} from "./bounded-authority-hooks.ts";
import type { BoundedAuthorityOptions } from "./bounded-authority.ts";
import { startTypedWork, typedStartArgument } from "./start-work-typed.ts";
import { crucibleModeText, judgeCrucible } from "./crucible-mode.ts";
import { writeNext } from "./adhd-next.ts";
import { litNowPromptInjection } from "./lit-now.ts";
import { autoHandoffSettingText, type AutoHandoffRouteMode } from "./auto-handoff.ts";
import {
  describePlanSaveError,
  formatResolvedPlanNotice,
  formatSavedPlanNotice,
  persistApprovedPlan,
  readPlanSaveArgument,
  resolveLatestDurablePlan
} from "./durable-plan.ts";
import { retireSavedDraft } from "./plan-draft-save.ts";
import { isWorkflowFamilyMode, workflowFamilyCommandDefinitions } from "./workflow-families.ts";
import { recordNativeGoalUnavailable } from "./native-goal-ledger.ts";
import { loopGoalContext, offerLoopGoal } from "./loop-goal.ts";
import { nativeGoalRoute } from "./v2/native-goal.ts";
import {
  captureKnowledgeEvent,
  inspectKnowledge,
  queryKnowledge,
  recoverKnowledge,
  reviewKnowledgeRecord
} from "./knowledge.ts";

export type LitOpenCodeCommandId =
  | "lit"
  | "lit-loop"
  | "litwork"
  | "lit-work"
  | "start-work"
  | "review-work"
  | "review-plan"
  | "lit-plan"
  | "litgoal"
  | "lit-goal"
  | "litresearch"
  | "lit-research"
  | "lit-init"
  | "lit-crucible"
  | "lit-brainstorm"
  | "ultra-brainstorm"
  | "lit-team"
  | "lit-hijack"
  | "lit-adhd"
  | "lit-rewind"
  | "lit-burnoff-file"
  | "lit-fetch"
  | "refactor"
  | "lit-burnoff"
  | "lit-code"
  | "debugging"
  | "lit-commit"
  | "lsp"
  | "lsp-setup"
  | "rules"
  | "deep-interview"
  | "structural-search"
  | "browser-drive"
  | "lit-recap"
  | "lit-now"
  | "lit-comprehend"
  | "lit-handoff"
  | "lit-scientific-visualization"
  | "lit-humanizer"
  | "autoresearch"
  | "autoresearch-debug"
  | "autoresearch-fix"
  | "autoresearch-learn"
  | "autoresearch-plan"
  | "autoresearch-predict"
  | "autoresearch-reason"
  | "autoresearch-scenario"
  | "autoresearch-security"
  | "autoresearch-ship"
  | "autoconference"
  | "autoconference-analyze"
  | "autoconference-debate"
  | "autoconference-plan"
  | "autoconference-resume"
  | "autoconference-ship"
  | "autoconference-survey"
  | "wikify-init"
  | "wikify-ingest"
  | "wikify-query"
  | "wikify-save"
  | "wikify-lint"
  | "lit-model";

export type LitOpenCodeCommand = {
  readonly id: LitOpenCodeCommandId;
  readonly slash: string;
  readonly title: string;
  readonly description: string;
  readonly banner: string;
  readonly activationText: string;
  readonly agent?: string;
  readonly readOnly?: boolean;
};

type CommandExecuteBeforeHook = NonNullable<Hooks["command.execute.before"]>;

type CommandArgumentSummary = {
  readonly present: boolean;
  readonly redacted: boolean;
  readonly length: number;
};

/** Saving a plan approves nothing: the model asks the one question and waits for the user's answer. */
export const savedPlanStop = "The plan is saved, not started. Do not start it, edit files or run commands. End your reply with the question below, word for word, then stop and wait for the user's answer:";

export type CommandActivationOptions = {
  readonly commandAliasRoot?: string;
  readonly boundedAuthority?: BoundedAuthorityOptions;
  readonly knowledgeCaptureEnabled?: boolean;
  readonly autoHandoffRoute?: (text: string, mode: AutoHandoffRouteMode) => Promise<string | undefined>;
  readonly onScientificVisualizationActivation?: (sessionID: string) => void;
  readonly onSkillActivation?: (sessionID: string, skillId: string) => void | Promise<void>;
  /** Shows the plan-approval question where the user sees it: OpenCode 1 drops parts a command hook adds. */
  readonly onPlanQuestion?: (line: string) => void;
  /** Shows the lit-loop goal question that `/lit-loop <task>` or `/litwork <task>` asks. */
  readonly onLoopGoalQuestion?: (line: string) => void;
  /** The host launch directory, when it differs from the project root: a plan path in `/lit-crucible` is read from there too. */
  readonly directory?: string;
  /** `/lit-crucible` judges a plan or a run that exists, so the turn is no plan turn. Called before the activation. */
  readonly onCrucibleJudging?: (sessionID: string) => void;
};

export { litActivationBanner, startWorkPromptInjection } from "./activation.ts";

const litModelPromptInjection = `${activationBanner("lit-model")}
<lit-model-mode>
${activationProbeInstruction("lit-model")}

Call the \`lit-model\` tool once. Set \`choice\` to the user's words after /lit-model, exactly as typed; leave it empty when there are none.
Show the tool's output to the user as it is, then stop. Do not edit config files yourself, and do not pick a model for the user.
</lit-model-mode>`;

/**
 * The four loop commands share one prompt, and an installed alias file hands the host exactly that text,
 * so the prompt alone cannot say which command was typed. A last line names it; the plugin reads it to tell
 * `/lit-loop` and `/litwork` (which set a native goal) from bare `/lit` (which does not).
 */
function loopCommandText(id: string): string {
  return `${litLoopPromptInjection}\nCommand route: "${id}"`;
}

export const litOpenCodeCommands = Object.freeze([
  ...workflowFamilyCommandDefinitions,
  {
    id: "lit-burnoff-file",
    slash: "/lit-burnoff-file",
    title: "LitOpenCode Lit Burnoff File",
    description: "Clean the single named file against its current diff while preserving behavior.",
    banner: activationBanner("lit-burnoff-file"),
    activationText: litBurnoffFilePromptInjection
  },
  {
    id: "lit-fetch",
    slash: "/lit-fetch",
    title: "LitOpenCode Lit Fetch",
    description: "Retrieve public sources through the guarded fetch runtime with evidence and access verdicts.",
    banner: activationBanner("lit-fetch"),
    activationText: litFetchPromptInjection
  },
  {
    id: "lit",
    slash: "/lit",
    title: "LitOpenCode",
    description: "Activate the LitOpenCode model probe line and durable goal loop.",
    banner: activationBanner("lit"),
    activationText: loopCommandText("lit")
  },
  {
    id: "lit-loop",
    slash: "/lit-loop",
    title: "LitOpenCode Lit Loop",
    description: "Activate the full LitOpenCode durable lit-loop prompt.",
    banner: activationBanner("lit-loop"),
    activationText: loopCommandText("lit-loop")
  },
  {
    id: "litwork",
    slash: "/litwork",
    title: "LitOpenCode Work Loop",
    description: "Resume a LitOpenCode work loop with durable ledger-backed progress.",
    banner: activationBanner("litwork"),
    activationText: loopCommandText("litwork")
  },
  {
    id: "lit-work",
    slash: "/lit-work",
    title: "LitOpenCode Work Loop",
    description: "Hyphenated alias for /litwork.",
    banner: activationBanner("lit-work"),
    activationText: loopCommandText("lit-work")
  },
  {
    id: "start-work",
    slash: "/start-work",
    title: "LitOpenCode Start Work",
    description: "Start or resume a plan-backed implementation loop with evidence checkpoints.",
    banner: activationBanner("start-work"),
    activationText: startWorkPromptInjection,
    agent: "lit-implement"
  },
  {
    id: "review-work",
    slash: "/review-work",
    title: "LitOpenCode Review Work",
    description: "Plan review after lit-plan or work review after lit-loop or start-work, picked from what exists; /review-work plan or /review-work work forces one.",
    banner: activationBanner("review-work"),
    activationText: reviewWorkPromptInjection
  },
  {
    id: "review-plan",
    slash: "/review-plan",
    title: "LitOpenCode Review Plan",
    description: "Read-only plan review of a saved or named plan before start-work, including who runs each row; returns PASS, ITERATE or NEEDS-CONTEXT. Same as /review-work plan.",
    banner: activationBanner("review-work"),
    activationText: reviewWorkPromptInjection,
    readOnly: true
  },
  {
    id: "lit-plan",
    slash: "/lit-plan",
    title: "LitOpenCode Plan",
    description: "Create a proportionate objective-achievable checklist before confirmed execution.",
    banner: activationBanner("lit-plan"),
    activationText: litPlanPromptInjection
  },
  {
    id: "litgoal",
    slash: "/litgoal",
    title: "LitOpenCode Goal",
    description: "Set and keep the finish line: one goal with checkable criteria on durable state; lit-loop and start-work run toward it.",
    banner: activationBanner("litgoal"),
    activationText: litGoalPromptInjection
  },
  {
    id: "lit-goal",
    slash: "/lit-goal",
    title: "LitOpenCode Goal",
    description: "Hyphenated alias for /litgoal.",
    banner: activationBanner("lit-goal"),
    activationText: litGoalPromptInjection
  },
  {
    id: "litresearch",
    slash: "/litresearch",
    title: "LitOpenCode Research",
    description: "Run a LitOpenCode research loop with evidence-backed findings.",
    banner: activationBanner("litresearch"),
    activationText: litResearchPromptInjection,
    agent: "lit-loop"
  },
  {
    id: "lit-research",
    slash: "/lit-research",
    title: "LitOpenCode Research",
    description: "Hyphenated alias for /litresearch.",
    banner: activationBanner("lit-research"),
    activationText: litResearchPromptInjection,
    agent: "lit-loop"
  },
  {
    id: "lit-init",
    slash: "/lit-init",
    title: "LitOpenCode Lit Init",
    description: "Create or refresh a sparse AGENTS.md knowledge hierarchy with evidence-backed directory guidance.",
    banner: activationBanner("lit-init"),
    activationText: initDeepPromptInjection
  },
  {
    id: "lit-crucible",
    slash: "/lit-crucible",
    title: "LitOpenCode Lit Crucible",
    description: "Run planning-only adversarial planning before implementation and hand surviving insights to lit-plan.",
    banner: activationBanner("lit-crucible"),
    activationText: litCruciblePromptInjection,
    agent: "lit-plan"
  },
  {
    id: "lit-brainstorm",
    slash: "/lit-brainstorm",
    title: "LitOpenCode Lit Brainstorm",
    description: "Open an unsettled question into many options, narrow them to a short list with trade-offs, and hand the choice to deep-interview or lit-plan without implementing.",
    banner: activationBanner("lit-brainstorm"),
    activationText: litBrainstormPromptInjection
  },
  {
    id: "ultra-brainstorm",
    slash: "/ultra-brainstorm",
    title: "LitOpenCode Ultra Brainstorm",
    description: "Ask how many cheap idea lanes to launch with the cost first, fan them out through the task tool, reduce and judge the ideas, and show a sorted top list to pick from without implementing.",
    banner: activationBanner("ultra-brainstorm"),
    activationText: ultraBrainstormPromptInjection
  },
  {
    id: "lit-team",
    slash: "/lit-team",
    title: "LitOpenCode Lit Team",
    description: "This session becomes the orchestrator: it splits the goal, picks task-tool subagents, batches, git worktrees or herdr panes, briefs and watches the members, merges and re-verifies, and returns one report.",
    banner: activationBanner("lit-team"),
    activationText: litTeamPromptInjection
  },
  {
    id: "lit-hijack",
    slash: "/lit-hijack",
    title: "LitOpenCode Lit Hijack",
    description: "Port the mechanism in someone else's published work into your own skill or system: capture with provenance, licence gate, gap, source-free spec, separate build, parity proof and report.",
    banner: activationBanner("lit-hijack"),
    activationText: litHijackPromptInjection
  },
  {
    id: "lit-now",
    slash: "/lit-now",
    title: "LitOpenCode Lit Now",
    description: "Where this session stands and what you have to do now, which may be nothing. A new session shows the lit-adhd card of your recent ones. Read-only.",
    banner: activationBanner("lit-now"),
    activationText: litNowPromptInjection,
    readOnly: true
  },
  {
    id: "lit-adhd",
    slash: "/lit-adhd",
    title: "LitOpenCode Lit Adhd",
    description: "Pick up where you left off: a read-only KPI board of this worktree family with the one step to take now, done and left counts, milestones and reminders; go follows the step.",
    banner: activationBanner("lit-adhd"),
    activationText: litAdhdPromptInjection
  },
  {
    id: "lit-rewind",
    slash: "/lit-rewind",
    title: "LitOpenCode Lit Rewind",
    description: "Alias for /lit-adhd.",
    banner: activationBanner("lit-rewind"),
    activationText: litAdhdPromptInjection
  },
  {
    id: "refactor",
    slash: "/refactor",
    title: "LitOpenCode Refactor",
    description: "Restructure code without changing behavior, pinned by before/after evidence and a named rollback boundary.",
    banner: activationBanner("refactor"),
    activationText: refactorPromptInjection
  },
  {
    id: "lit-burnoff",
    slash: "/lit-burnoff",
    title: "LitOpenCode Lit Burnoff",
    description: "Remove machine-written artifacts from text or code while preserving facts, APIs, tests, and accessibility behavior.",
    banner: activationBanner("lit-burnoff"),
    activationText: removeAiSlopsPromptInjection
  },
  {
    id: "lit-code",
    slash: "/lit-code",
    title: "LitOpenCode Lit Code",
    description: "Apply minimum-first implementation discipline with paired verification and a cleanup receipt.",
    banner: activationBanner("lit-code"),
    activationText: litCodePromptInjection
  },
  {
    id: "debugging",
    slash: "/debugging",
    title: "LitOpenCode Debugging",
    description: "Reproduce the failure, prove the mechanism, and only then write the fix with before/after evidence.",
    banner: activationBanner("debugging"),
    activationText: debuggingPromptInjection
  },
  {
    id: "lit-commit",
    slash: "/lit-commit",
    title: "LitOpenCode Lit Commit",
    description: "Inspect git state before mutating it and keep commit, push, tag, reset, and history rewrites behind explicit authorization.",
    banner: activationBanner("lit-commit"),
    activationText: gitMasterPromptInjection
  },
  {
    id: "lsp",
    slash: "/lsp",
    title: "LitOpenCode LSP",
    description: "Use the host language server for diagnostics, definitions, references, and rename blast radius; this package bundles none.",
    banner: activationBanner("lsp"),
    activationText: lspPromptInjection
  },
  {
    id: "lsp-setup",
    slash: "/lsp-setup",
    title: "LitOpenCode LSP Setup",
    description: "Handle the file type with no configured language server: name the gap, offer the config, and fall back to real compiler or test evidence.",
    banner: activationBanner("lsp-setup"),
    activationText: lspSetupPromptInjection
  },
  {
    id: "rules",
    slash: "/rules",
    title: "LitOpenCode Rules",
    description: "Inspect the shipped two-lane repository rules engine, apply its scoped guidance, and report which rules actually applied.",
    banner: activationBanner("rules"),
    activationText: rulesPromptInjection
  },
  {
    id: "deep-interview",
    slash: "/deep-interview",
    title: "LitOpenCode Deep Interview",
    description: "Turn a broad or underspecified request into a decision-complete brief before lit-plan starts.",
    banner: activationBanner("deep-interview"),
    activationText: deepInterviewPromptInjection,
    agent: "lit-plan"
  },
  {
    id: "browser-drive",
    slash: "/browser-drive",
    title: "LitOpenCode Browser Drive",
    description: "Drive a real page through an external driver behind a verified identity probe, three named blockers, and a snapshot-then-act loop.",
    banner: activationBanner("browser-drive"),
    activationText: browserDrivePromptInjection
  },
  {
    id: "structural-search",
    slash: "/structural-search",
    title: "LitOpenCode Structural Search",
    description: "Search or rewrite source by syntax shape behind a verified engine probe, a labeled textual fallback, and a bounded rewrite boundary.",
    banner: activationBanner("structural-search"),
    activationText: structuralSearchPromptInjection
  },
  {
    id: "lit-recap",
    slash: "/lit-recap",
    title: "LitOpenCode Recap (moved into lit-adhd)",
    description: "Opens the recap view of lit-adhd: what each session was asked, what it did, what waits and what is next. lit-recap moved into lit-adhd (lit adhd recap).",
    banner: activationBanner("lit-adhd"),
    activationText: litRecapPromptInjection,
    readOnly: true
  },
  {
    id: "lit-comprehend",
    slash: "/lit-comprehend",
    title: "LitOpenCode Comprehend",
    description: "Build a self-contained explainer artifact so the user can reason about work that was already done.",
    banner: activationBanner("lit-comprehend"),
    activationText: comprehendPromptInjection
  },
  {
    id: "lit-handoff",
    slash: "/lit-handoff",
    title: "LitOpenCode Handoff",
    description: "Create or update a resumable project handoff from the complete embedded contract and live evidence.",
    banner: activationBanner("lit-handoff"),
    activationText: litHandoffPromptInjection
  },
  {
    id: "lit-scientific-visualization",
    slash: "/lit-scientific-visualization",
    title: "LitOpenCode Scientific Visualization",
    description: "Pointer: the publication-figure skill moved to wjgoarxiv-skills (figures); offers the one-answer install.",
    banner: activationBanner("lit-scientific-visualization"),
    activationText: scientificVisualizationPromptInjection
  },
  {
    id: "lit-humanizer",
    slash: "/lit-humanizer",
    title: "LitOpenCode Lit Humanizer",
    description: "Revise reader-facing prose across languages and formats while preserving meaning, evidence, citations, useful qualifiers, and author voice.",
    banner: activationBanner("lit-humanizer"),
    activationText: litHumanizerPromptInjection
  },
  {
    id: "lit-model",
    slash: "/lit-model",
    title: "LitOpenCode Lit Model",
    description: "Choose the lead and helper models from every model OpenCode can run, providers you added included; the pick is saved for every new session.",
    banner: activationBanner("lit-model"),
    activationText: litModelPromptInjection,
    readOnly: true
  }
] satisfies readonly LitOpenCodeCommand[]);

/**
 * A command body that reaches a prompt hook as plain text carries the activation banner itself; only the command's
 * own name and what the user typed after the body say what was asked. Any other text comes back as it is.
 */
export function askedAfterCommandBody(text: string): string {
  const trimmed = text.trimStart();
  const command = litOpenCodeCommands.find((candidate) => trimmed.startsWith(candidate.activationText.trim()));
  return command === undefined ? text : `${command.id} ${trimmed.slice(command.activationText.trim().length)}`;
}

export function findLitOpenCodeCommand(input: string): LitOpenCodeCommand | undefined {
  const normalized = input.trim().replace(/^\//, "").toLowerCase();
  const renamed = renamedSkillId(normalized);
  const command = litOpenCodeCommands.find((candidate) => candidate.id === (renamed ?? normalized));
  return command === undefined || renamed === undefined
    ? command
    : { ...command, activationText: `${skillRenameNote(renamed, normalized)}\n${command.activationText}` };
}

function summarizeCommandArguments(value: unknown): CommandArgumentSummary {
  if (typeof value !== "string" || value.length === 0) {
    return { present: false, redacted: false, length: 0 };
  }
  return { present: true, redacted: true, length: value.length };
}

function commandMode(command: LitOpenCodeCommand): string {
  if (isWorkflowFamilyMode(command.id)) return command.id;
  if (command.id === "lit-plan") return "lit-plan";
  if (command.id === "start-work") return "start-work";
  if (command.id === "lit-recap" || command.id === "lit-now") return "lit-adhd";
  if (command.id === "lit-comprehend") return "lit-comprehend";
  if (command.id === "lit-handoff") return "lit-handoff";
  if (command.id === "lit-scientific-visualization") return "lit-scientific-visualization";
  if (command.id === "lit-burnoff-file" || command.id === "lit-fetch" || command.id === "lit-humanizer") return command.id;
  if (command.id === "lit-init") return "lit-init";
  if (command.id === "lit-crucible") return "lit-crucible";
  if (command.id === "lit-brainstorm") return "lit-brainstorm";
  if (command.id === "ultra-brainstorm") return "ultra-brainstorm";
  if (command.id === "lit-team") return "lit-team";
  if (command.id === "lit-hijack") return "lit-hijack";
  if (command.id === "lit-adhd" || command.id === "lit-rewind") return "lit-adhd";
  if (command.id === "litgoal" || command.id === "lit-goal") return "litgoal";
  if (command.id === "refactor") return "refactor";
  if (command.id === "lit-burnoff") return "lit-burnoff";
  if (command.id === "lit-code") return "lit-code";
  if (command.id === "debugging") return "debugging";
  if (command.id === "lit-commit") return "lit-commit";
  if (command.id === "lsp") return "lsp";
  if (command.id === "lsp-setup") return "lsp-setup";
  if (command.id === "rules") return "rules";
  if (command.id === "deep-interview") return "deep-interview";
  if (command.id === "structural-search") return "structural-search";
  if (command.id === "browser-drive") return "browser-drive";
  if (command.id === "litresearch" || command.id === "lit-research") return "lit-research";
  return "lit-loop";
}

async function applyWikifyKnowledgeCommand(
  projectRoot: string,
  input: Parameters<CommandExecuteBeforeHook>[0],
  output: Parameters<CommandExecuteBeforeHook>[1],
  command: LitOpenCodeCommand,
  captureEnabled: boolean | undefined
): Promise<void> {
  if (!command.id.startsWith("wikify-")) return;
  const mode = command.id.slice("wikify-".length);
  let text: string;
  let receipt: Record<string, unknown>;
  try {
    if (mode === "init") {
      const status = await inspectKnowledge(projectRoot);
      text = `Wikify knowledge authority: ${status.path}. claims: ${Object.values(status.counts).reduce((sum, count) => sum + count, 0)}.`;
      receipt = { action: mode, status: "ready", authority: status.authority };
    } else if (mode === "ingest") {
      let event: unknown;
      try {
        event = JSON.parse(input.arguments);
      } catch {
        event = undefined;
      }
      const result = await captureKnowledgeEvent(projectRoot, event, {
        surface: "command.execute.before",
        captureEnabled
      });
      if (result.status === "disabled") {
        text = "Wikify knowledge capture is disabled by .litopencode/config.json.";
        receipt = { action: mode, status: result.status, disabled: true };
      } else if (result.status === "rejected") {
        text = `BLOCKED: structured Wikify event rejected (${result.reason}).`;
        receipt = { action: mode, status: result.status, blocked: true, reason: result.reason };
      } else {
        text = `${result.record.id}: ${result.record.state}. Explicit save or review is required for acceptance.`;
        receipt = { action: mode, status: result.status, id: result.record.id, state: result.record.state };
      }
    } else if (mode === "save") {
      const result = await reviewKnowledgeRecord(projectRoot, {
        id: input.arguments.trim(),
        state: "accepted",
        surface: "command.wikify.save"
      });
      if (result.status === "blocked") {
        text = `BLOCKED: knowledge save rejected (${result.reason}).`;
        receipt = { action: mode, status: result.status, blocked: true, reason: result.reason };
      } else {
        text = `${result.record.id}: accepted.`;
        receipt = { action: mode, status: result.status, id: result.record.id, state: result.record.state };
      }
    } else if (mode === "query") {
      const result = await queryKnowledge(projectRoot, input.arguments);
      text = result.text === "" ? "No accepted relevant knowledge." : result.text;
      receipt = { action: mode, status: "complete", matchCount: result.records.length, byteLength: result.byteLength };
    } else {
      const recovery = await recoverKnowledge(projectRoot);
      try {
        const status = await inspectKnowledge(projectRoot);
        text = `Wikify knowledge lint: review-needed: ${status.counts["review-needed"]}; accepted: ${status.counts.accepted}; rejected: ${status.counts.rejected}; stale: ${status.counts.stale}; snapshot recovery: ${recovery.status}.`;
        receipt = {
          action: mode,
          status: recovery.status === "recovery-required" ? "recovery-required" : "complete",
          counts: status.counts,
          recovered: recovery.recovered,
          recoveryRequired: recovery.recoveryRequired,
          removed: recovery.removed,
          preserved: recovery.preserved
        };
      } catch (error) {
        if (!recovery.recoveryRequired) throw error;
        text = `Wikify knowledge lint: recovery-required; safe stages removed: ${recovery.removed.join(", ") || "none"}; stages preserved for manual recovery: ${recovery.preserved.join(", ") || "none"}.`;
        receipt = {
          action: mode,
          status: "recovery-required",
          recoveryRequired: true,
          removed: recovery.removed,
          preserved: recovery.preserved
        };
      }
    }
  } catch {
    text = "BLOCKED: the local Wikify knowledge operation failed closed.";
    receipt = { action: mode, status: "blocked", blocked: true, reason: "STORE_ERROR" };
  }
  output.parts.push({
    ...storedIds(command, output, "knowledge"),
    sessionID: input.sessionID,
    type: "text",
    text,
    synthetic: true,
    metadata: { litopencodeKnowledge: receipt }
  });
}

/**
 * Ids for one part a command adds. OpenCode 1 keeps the parts of every session in one table keyed by part id, so a
 * repeated id would take the part away from the new message. It reads them back in id order: the part's place comes
 * before its name.
 */
function storedIds(command: LitOpenCodeCommand, output: { readonly parts: readonly unknown[] }, name: string): { readonly id: string; readonly messageID: string } {
  const place = String(output.parts.length).padStart(2, "0");
  const unique = `${command.id.replace(/-/gu, "_")}_${place}_${name}_${randomUUID().replace(/-/gu, "")}`;
  return { id: `prt_litopencode_${unique}`, messageID: `msg_litopencode_${unique}` };
}

export function createCommandActivationHook(
  projectRoot: string,
  options: CommandActivationOptions = {}
): CommandExecuteBeforeHook {
  const operations = createLitGoalOperations(projectRoot);

  return async (input, output) => {
    const command = findLitOpenCodeCommand(input.command);
    if (!command) return;
    if (
      options.commandAliasRoot !== undefined &&
      await commandAliasOwnership(options.commandAliasRoot, input.command.trim().replace(/^\//, "").toLowerCase()) === "preserved"
    ) return;

    let startedPlan: string | undefined;
    await applyWikifyKnowledgeCommand(projectRoot, input, output, command, options.knowledgeCaptureEnabled);

    if (command.id === "lit-handoff" && options.autoHandoffRoute !== undefined) {
      const reply = await options.autoHandoffRoute(input.arguments, "command");
      if (reply !== undefined) {
        // The installed command file carries the full handoff prompt; a settings change must not send it.
        for (let index = output.parts.length - 1; index >= 0; index -= 1) {
          const part = output.parts[index];
          if (part?.type === "text" && part.text.startsWith(command.banner)) output.parts.splice(index, 1);
        }
        output.parts.push({
          ...storedIds(command, output, "auto_setting"),
          sessionID: input.sessionID,
          type: "text",
          text: autoHandoffSettingText(reply),
          synthetic: true,
          metadata: { litopencodeAutoHandoff: { surface: "command.execute.before" } }
        });
        return;
      }
    }

    let typedStartNote: string | undefined;
    if (command.id === "start-work") {
      if (/^save-plan(?:\s|$)/u.test(input.arguments.trim())) {
        try {
          const saved = await persistApprovedPlan(projectRoot, readPlanSaveArgument(input.arguments));
          const replayed = saved.replayed === true;
          retireSavedDraft(projectRoot, input.sessionID, saved.text);
          // The saved plan becomes this session's next step, so a bare `go` starts it through the typed path.
          const goArmed = await writeNext(projectRoot, { kind: "plan", target: saved.relativePath, at: Date.now(), sessionID: input.sessionID })
            .then(() => true, () => false);
          const asked = proposeGoal({ projectRoot, plan: saved.relativePath, planText: saved.text, sessionID: input.sessionID });
          options.onPlanQuestion?.(questionForScreen(asked));
          output.parts.push({
            ...storedIds(command, output, "plan_saved"),
            sessionID: input.sessionID,
            type: "text",
            text: `${formatSavedPlanNotice(saved, replayed, goArmed)}\n${savedPlanStop}\n${questionForModel(asked)}`,
            synthetic: true,
            metadata: {
              litopencode: {
                command: command.id,
                operation: "save-plan",
                authorityGranted: false,
                replayed
              }
            }
          });
        } catch (error) {
          output.parts.push({
            ...storedIds(command, output, "plan_save_blocked"),
            sessionID: input.sessionID,
            type: "text",
            text: describePlanSaveError(error),
            synthetic: true,
            metadata: {
              litopencode: {
                command: command.id,
                operation: "save-plan",
                authorityGranted: false,
                blocked: true
              }
            }
          });
        }
        return;
      }
      const directive = parseStartWorkLifecycleDirective(input.arguments);
      const lifecycleIntent = /^(?:resume(?:$|\s)|(?:init|cancel|complete|status)(?:$|\s+\{))/u.test(input.arguments.trim());
      if (directive === undefined && lifecycleIntent) {
        output.parts.push({
          ...storedIds(command, output, "lifecycle_blocked"),
          sessionID: input.sessionID,
          type: "text",
          text: "BLOCKED: malformed schema-3 start-work lifecycle directive. Use an exact supported action and bounded JSON object.",
          synthetic: true,
          metadata: {
            litopencode: {
              command: command.id,
              mode: "bounded-authority-lifecycle",
              blocked: true
            }
          }
        });
        return;
      }
      if (directive === undefined && !lifecycleIntent) {
        const planArgument = typedStartArgument(`start-work ${input.arguments}`.trim());
        if (planArgument !== undefined) {
          const started = await startTypedWork({
            projectRoot,
            sessionID: input.sessionID,
            ...(planArgument === "" ? {} : { plan: planArgument }),
            ...(options.boundedAuthority === undefined ? {} : { options: options.boundedAuthority })
          });
          if (started.quiet !== true) typedStartNote = started.text;
          startedPlan = started.plan;
        }
      }
      if (directive !== undefined) {
        let lifecycleText: string;
        try {
          lifecycleText = (await applyTrustedStartWorkDirective(
            projectRoot,
            input.sessionID,
            directive,
            options.boundedAuthority
          )).text;
        } catch {
          lifecycleText = `BLOCKED: bounded-authority lifecycle ${directive.action} rejected. Check the exact work id, session, CAS revision, canonical plan/worktree, and matching boundary grant.`;
        }
        output.parts.push({
          ...storedIds(command, output, `lifecycle_${directive.action}`),
          sessionID: input.sessionID,
          type: "text",
          text: lifecycleText,
          synthetic: true,
          metadata: {
            litopencode: {
              command: command.id,
              mode: "bounded-authority-lifecycle",
              action: directive.action
            }
          }
        });
      }
    }

    if (!command.readOnly) {
      await operations.append({
        type: "command.activated",
        command: command.id,
        arguments: summarizeCommandArguments(input.arguments),
        sessionID: input.sessionID,
        timestamp: new Date().toISOString()
      });
    }

    let activationText = command.activationText;
    if (command.id === "review-work") activationText += reviewModeForcedNote(input.arguments);
    if (command.id === "review-plan") activationText += reviewModeForcedNote("plan");
    if (command.id === "start-work") {
      const durablePlan = await resolveLatestDurablePlan(projectRoot);
      // The run's own plan is named above; the text of another saved plan would compete with it.
      if (durablePlan !== undefined && (startedPlan === undefined || startedPlan === durablePlan.relativePath)) {
        activationText = `${command.activationText}\n\n${formatResolvedPlanNotice(durablePlan)}`;
      }
    }
    let judging = false;
    if (command.id === "lit-crucible") {
      // The command runs on the planning-only agent, so a judged plan is read and answered there, never edited.
      const judgement = await judgeCrucible({ projectRoot, ...(options.directory === undefined ? {} : { directory: options.directory }), sessionID: input.sessionID, prompt: input.arguments });
      if (judgement !== undefined) {
        activationText = `${activationText}\n${crucibleModeText(judgement, command.agent === "lit-plan")}`;
        judging = true;
      }
    }
    if (command.id === "lit-adhd" || command.id === "lit-rewind") {
      // `/lit-adhd detail` and `/lit-adhd recap [session]` pick the view; bare `/lit-adhd` is the card.
      const { view, recapSession, lang } = adhdViewForPrompt(`lit adhd ${typeof input.arguments === "string" ? input.arguments : ""}`);
      activationText = `${activationText}\n${adhdViewNote(view, { lang, ...(recapSession === undefined ? {} : { recapSession }) })}`;
    }
    if (command.id === "lit-adhd" || command.id === "lit-rewind" || command.id === "lit-recap") activationText = `${activationText}\n${adhdSessionNote(input.sessionID)}`;
    if (typedStartNote !== undefined) activationText = `${typedStartNote}\n${activationText}`;

    output.parts.push({
      ...storedIds(command, output, "activation"),
      sessionID: input.sessionID,
      type: "text",
      text: activationText,
      synthetic: true,
      metadata: {
        litopencode: {
          command: command.id,
          banner: command.banner,
          mode: commandMode(command)
        }
      }
    });

    if (judging) options.onCrucibleJudging?.(input.sessionID);
    // `/lit-now` starts nothing, so it takes no place among the session's workflows.
    if (command.id !== "lit-now") await options.onSkillActivation?.(input.sessionID, command.id);
    const goalRoute = nativeGoalRoute(command.id, "");
    if (goalRoute !== undefined) await recordNativeGoalUnavailable(projectRoot, input.sessionID, goalRoute, "opencode-1");
    // `/lit-loop <task>` and `/litwork <task>` ask the same goal question as a typed `lit loop <task>`.
    if ((goalRoute === "lit-loop" || goalRoute === "litwork") && input.arguments.trim() !== "") {
      const offered = await offerLoopGoal({ projectRoot, sessionID: input.sessionID, mode: command.id, text: `${command.id} ${input.arguments}` });
      if (offered !== undefined) {
        options.onLoopGoalQuestion?.(offered.screen);
        output.parts.push({
          ...storedIds(command, output, "loop_goal"),
          sessionID: input.sessionID,
          type: "text",
          text: loopGoalContext(offered.line),
          synthetic: true
        });
      }
    }

    if (command.id === "lit-scientific-visualization") {
      options.onScientificVisualizationActivation?.(input.sessionID);
    }
  };
}
