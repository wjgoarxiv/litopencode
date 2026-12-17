// X28: `litopencode evidence` prints three read-only sections from the project's own state.
// It never writes a goal, a lane or a gate.
import fs from "node:fs";
import path from "node:path";
import { createRuntimePaths } from "../state.ts";
import { formatEvidence, type EvidenceSection } from "../tui/screen-status.ts";
import type { CliResult } from "./types.ts";

const quietMs = 10 * 60_000;

function readJson(file: string): unknown {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024 * 1024) return undefined;
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function criteriaOf(raw: unknown): EvidenceSection["criteria"] {
  if (!isRecord(raw)) return [];
  const goals = Array.isArray(raw.goals) ? raw.goals.filter(isRecord) : [];
  const active = typeof raw.activeGoalId === "string" ? goals.find((goal) => goal.id === raw.activeGoalId) ?? goals[0] : goals[0];
  if (active === undefined || !Array.isArray(active.criteria)) return [];
  return active.criteria.filter(isRecord).map((row) => {
    const evidence = Array.isArray(row.evidence) ? row.evidence.filter(isRecord)[0] : undefined;
    const ref = evidence !== undefined && typeof evidence.ref === "string" ? evidence.ref : undefined;
    return {
      id: typeof row.id === "string" ? row.id : "criterion",
      status: typeof row.status === "string" ? row.status : "open",
      ...(ref === undefined || ref === "" ? {} : { evidence: ref })
    };
  });
}

function lanesOf(dir: string, now: number): EvidenceSection["lanes"] {
  let names: string[];
  try {
    const stat = fs.lstatSync(dir);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return [];
    names = fs.readdirSync(dir).filter((name) => name.endsWith(".json"));
  } catch {
    return [];
  }
  const lanes: { name: string; state: string; quiet: boolean }[] = [];
  for (const name of names) {
    const file = path.join(dir, name);
    const raw = readJson(file);
    if (!isRecord(raw) || !Array.isArray(raw.frames)) continue;
    let updated = typeof raw.updatedAt === "number" ? raw.updatedAt : undefined;
    if (updated === undefined) {
      try {
        const stat = fs.lstatSync(file);
        if (stat.isFile() && !stat.isSymbolicLink()) updated = stat.mtimeMs;
      } catch {
        updated = undefined;
      }
    }
    for (const frame of raw.frames.filter(isRecord)) {
      const skill = typeof frame.skill === "string" ? frame.skill : "";
      if (skill === "") continue;
      const state = frame.status === "paused" ? "paused" : "working";
      lanes.push({ name: skill, state, quiet: state === "working" && updated !== undefined && now - updated >= quietMs });
    }
  }
  return lanes;
}

function gatesOf(file: string): EvidenceSection["gates"] {
  const raw = readJson(file);
  if (!isRecord(raw) || !Array.isArray(raw.gates)) return [];
  return raw.gates.filter(isRecord).map((row) => ({
    name: typeof row.name === "string" ? row.name : "gate",
    outcome: typeof row.outcome === "string" ? row.outcome : "unknown"
  }));
}

/** The three sections for one project. Reads regular files only. */
export function evidenceReport(projectRoot: string, now = Date.now()): string {
  const paths = createRuntimePaths(projectRoot);
  return formatEvidence({
    criteria: criteriaOf(readJson(paths.goalsFile)),
    lanes: lanesOf(paths.workflowStackDir, now),
    gates: gatesOf(path.join(paths.runtimeDir, "gates.json"))
  });
}

export function isEvidencePrompt(text: string): boolean {
  return text.trim().toLowerCase() === "lit evidence";
}

export function runEvidenceCommand(argv: readonly string[]): CliResult {
  let project = process.cwd();
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--project") {
      const value = argv[index + 1];
      if (!value) return { exitCode: 64, stderr: "--project requires a directory" };
      project = value;
      index += 1;
    } else {
      return { exitCode: 64, stderr: "evidence takes only --project <dir>" };
    }
  }
  return { exitCode: 0, stdout: evidenceReport(project) };
}
