// C12: `litopencode workflow-check [--json] [--root <dir>]` (read-only readiness gates) and
// `litopencode workflow-stage <family> <stage> [--n N --total M --unit U --verdict name=pass --session ID]`.
import fs from "node:fs";
import path from "node:path";
import { readLitOpenCodeConfigFile } from "../config.ts";
import { defaultOpenCodeConfigRoot, litOpenCodeConfigFileForOpenCodeRoot } from "../state.ts";
import { emptyStack, isSpineSkill, readStack, writeStack, type StackFrame, type WorkflowStack } from "../workflow-stack.ts";
import { isRecord, readTextIfPresent } from "./json.ts";
import { parseJsonc } from "./jsonc.ts";
import { isLitOpenCodeEntry } from "./plugin-mutation.ts";
import type { CliResult } from "./types.ts";

export type WorkflowGateResult = { readonly name: string; readonly pass: boolean; readonly detail?: string };

export type WorkflowCheckReport = {
  readonly ok: boolean;
  readonly root: string;
  readonly gates: readonly WorkflowGateResult[];
  readonly missing: readonly string[];
};

const familyStages: Readonly<Record<string, { readonly skill: string; readonly stages: readonly string[] }>> = Object.freeze({
  loop: { skill: "lit-loop", stages: ["INIT", "RED", "GREEN", "VERIFY", "QA", "REVIEW", "DONE"] },
  plan: { skill: "lit-plan", stages: ["RESEARCH", "INTERVIEW", "DRAFT", "CHECK", "APPROVE", "SAVED"] },
  "start-work": { skill: "start-work", stages: ["INIT", "ROW", "VERIFY", "REVIEW", "DONE"] },
  review: { skill: "review-work", stages: ["LANES", "AUDIT", "VERDICT", "DONE"] },
  research: { skill: "litresearch", stages: ["SCOPE", "GATHER", "SYNTHESIZE", "DONE"] },
  debug: { skill: "debugging", stages: ["REPRO", "HYPOTHESIZE", "ISOLATE", "FIX", "VERIFY", "DONE"] },
  autoresearch: { skill: "autoresearch", stages: ["INIT", "RUN", "SCORE", "DECIDE", "DONE"] },
  autoconference: { skill: "autoconference", stages: ["SCOUT", "DEBATE", "REVIEW", "SYNTHESIZE", "DONE"] }
});

function writeGateFile(root: string, gates: readonly WorkflowGateResult[]): void {
  try {
    const dir = path.join(root, ".litopencode");
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "gates.json");
    const existing = fs.lstatSync(file, { throwIfNoEntry: false });
    if (existing?.isSymbolicLink()) return;
    const body = JSON.stringify({ gates: gates.map((gate) => ({ name: gate.name, outcome: gate.pass ? "pass" : "fail" })) });
    fs.writeFileSync(file, `${body}\n`);
  } catch {
    return;
  }
}

const safeShortToken = /^[A-Za-z0-9_-]{1,24}$/u;
const validVerdictValue = new Set(["pass", "fail", "blocked"]);

async function pluginRegisteredInRoot(root: string): Promise<boolean> {
  for (const name of ["opencode.json", "opencode.jsonc"]) {
    const text = await readTextIfPresent(path.join(path.resolve(root), name));
    if (text === null) continue;
    try {
      const parsed = parseJsonc(text);
      if (!isRecord(parsed) || !Array.isArray(parsed.plugin)) continue;
      if (parsed.plugin.some((entry) => isLitOpenCodeEntry(entry))) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function runWorkflowCheckCommand(
  argv: readonly string[],
  env: NodeJS.ProcessEnv = process.env
): Promise<CliResult> {
  let root = defaultOpenCodeConfigRoot();
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") {
      json = true;
    } else if (arg === "--root") {
      const value = argv[i + 1];
      if (!value) return { exitCode: 2, stderr: "--root requires a value" };
      root = value;
      i += 1;
    } else {
      return { exitCode: 2, stderr: `Unknown argument for workflow-check: ${arg}` };
    }
  }

  let configReadable = true;
  let pluginEnabled = true;
  try {
    const parsed = await readLitOpenCodeConfigFile(litOpenCodeConfigFileForOpenCodeRoot(root));
    if (parsed?.enabled === false) pluginEnabled = false;
  } catch {
    configReadable = false;
    pluginEnabled = false;
  }

  const registered = await pluginRegisteredInRoot(root);
  const workflowsFlagOff = env.LITOPENCODE_DISABLE_WORKFLOWS === "1" || env.OPENCODE_DISABLE_WORKFLOWS === "1";
  const subagentsFlagOff = env.LITOPENCODE_DISABLE_SUBAGENTS === "1";

  const gates: WorkflowGateResult[] = [
    { name: "config_readable", pass: configReadable },
    { name: "plugin_registered", pass: registered },
    { name: "goal_support", pass: pluginEnabled },
    { name: "subagent_support", pass: pluginEnabled && !subagentsFlagOff },
    { name: "workflow_enabled", pass: pluginEnabled && !workflowsFlagOff }
  ];
  const missing = gates.filter((g) => !g.pass).map((g) => g.name);
  const report: WorkflowCheckReport = { ok: missing.length === 0, root: path.resolve(root), gates, missing };
  writeGateFile(report.root, gates);

  if (json) {
    return { exitCode: report.ok ? 0 : 1, stdout: JSON.stringify(report, null, 2) };
  }
  const lines = [
    report.ok ? "WORKFLOW_CHECK_PASS" : "WORKFLOW_CHECK_FAIL",
    ...gates.map((g) => `${g.name}=${g.pass ? "pass" : "fail"}`),
    `missing=${missing.length === 0 ? "none" : missing.join(",")}`
  ];
  return { exitCode: report.ok ? 0 : 1, stdout: lines.join("\n") };
}

export async function runWorkflowStageCommand(argv: readonly string[]): Promise<CliResult> {
  const family = argv[0];
  const stage = argv[1];
  const familiesList = Object.keys(familyStages).join(", ");
  if (family === undefined || !(family in familyStages)) {
    return { exitCode: 2, stderr: `Unknown family${family ? `: ${family}` : ""}. Valid families: ${familiesList}` };
  }
  const spec = familyStages[family];
  const upperStage = stage?.toUpperCase();
  if (upperStage === undefined || !spec.stages.includes(upperStage)) {
    return {
      exitCode: 2,
      stderr: `Unknown stage${stage ? `: ${stage}` : ""} for ${family}. Valid stages: ${spec.stages.join(", ")}`
    };
  }

  let projectRoot = process.cwd();
  let sessionId = "default";
  let done: number | undefined;
  let total: number | undefined;
  let unit: string | undefined;
  const verdicts: Record<string, string> = {};

  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--project" || arg === "--root") {
      if (!next) return { exitCode: 2, stderr: `${arg} requires a value` };
      projectRoot = next;
      i += 1;
    } else if (arg === "--session") {
      if (!next) return { exitCode: 2, stderr: "--session requires a value" };
      sessionId = next;
      i += 1;
    } else if (arg === "--n") {
      if (!next || !/^\d+$/u.test(next)) return { exitCode: 2, stderr: "--n requires a non-negative integer" };
      done = Number(next);
      i += 1;
    } else if (arg === "--total") {
      if (!next || !/^\d+$/u.test(next) || Number(next) <= 0) return { exitCode: 2, stderr: "--total requires a positive integer" };
      total = Number(next);
      i += 1;
    } else if (arg === "--unit") {
      if (!next || !safeShortToken.test(next)) {
        return { exitCode: 2, stderr: "--unit must be a short identifier [A-Za-z0-9_-]{1,24} (never a path or prompt)" };
      }
      unit = next;
      i += 1;
    } else if (arg === "--verdict") {
      if (!next) return { exitCode: 2, stderr: "--verdict requires name=pass|fail|blocked" };
      const eq = next.indexOf("=");
      const k = eq > 0 ? next.slice(0, eq) : "";
      const v = eq > 0 ? next.slice(eq + 1) : "";
      if (!safeShortToken.test(k) || !validVerdictValue.has(v)) {
        return { exitCode: 2, stderr: "--verdict must be <name>=pass|fail|blocked with a short identifier name" };
      }
      verdicts[k] = v;
      i += 1;
    } else {
      return { exitCode: 2, stderr: `Unknown argument for workflow-stage: ${arg}` };
    }
  }

  if (done !== undefined && total !== undefined && done > total) {
    return { exitCode: 2, stderr: "--n cannot exceed --total" };
  }

  const now = Date.now();
  const current = (await readStack(projectRoot, sessionId)) ?? emptyStack(sessionId);
  const frame: StackFrame = {
    skill: spec.skill,
    status: "active",
    at: now,
    phase: upperStage,
    ...(done !== undefined && total !== undefined ? { done, total } : {})
  };
  let nextFrames: StackFrame[];
  if (isSpineSkill(spec.skill)) {
    nextFrames = [frame];
  } else {
    const spine = current.frames.find((f) => isSpineSkill(f.skill));
    nextFrames = spine !== undefined ? [{ ...spine, status: "paused" }, frame] : [frame];
  }
  const updated: WorkflowStack = { ...current, frames: nextFrames, updatedAt: now };
  await writeStack(projectRoot, updated);

  const countSuffix = done !== undefined && total !== undefined ? ` (${done}/${total}${unit ? ` ${unit}` : ""})` : "";
  const verdictSuffix =
    Object.keys(verdicts).length > 0
      ? ` verdicts=${Object.entries(verdicts).map(([k, v]) => `${k}=${v}`).join(",")}`
      : "";
  return { exitCode: 0, stdout: `STAGE: ${family} ${upperStage}${countSuffix}${verdictSuffix} [session=${sessionId}]` };
}
