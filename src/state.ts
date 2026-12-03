import { realpathSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { litOpenCodeRuntimeSkills, litOpenCodeStaticOnlySkills } from "./skills.ts";

export type RuntimePaths = {
  projectRoot: string;
  runtimeDir: string;
  configFile: string;
  globalConfigFile: string;
  stateFile: string;
  logsDir: string;
  logFile: string;
  litGoalDir: string;
  litLoopDir: string;
  ledgerFile: string;
  goalsFile: string;
  briefFile: string;
  evidenceDir: string;
  lifecycleStateFile: string;
  lifecycleEventsFile: string;
  lifecycleLockDir: string;
  cancelNoticesFile: string;
  knowledgeDir: string;
  knowledgeClaimsFile: string;
  autoHandoffFile: string;
  noticesFile: string;
  shownFile: string;
  workflowStackDir: string;
  adhdDir: string;
  livenessDir: string;
  brainstormRunsDir: string;
  opencodeConfigFile: string;
};

export const runtimeDirectoryName = ".litopencode";

export function defaultOpenCodeConfigRoot(): string {
  const configHome = process.env.XDG_CONFIG_HOME;
  if (configHome && configHome.length > 0) return path.join(configHome, "opencode");
  const home = process.env.HOME;
  return path.join(home !== undefined && home.length > 0 ? home : os.homedir(), ".config", "opencode");
}

export function litOpenCodeConfigFileForOpenCodeRoot(root: string = defaultOpenCodeConfigRoot()): string {
  return path.join(path.resolve(root), "litopencode.json");
}

function withRealpath(target: string): string[] {
  const resolved = path.resolve(target);
  try {
    return [resolved, realpathSync(resolved)];
  } catch {
    return [resolved];
  }
}

/**
 * True when `candidate` is inside a folder LitOpenCode installed: a native skill folder it manages under
 * the OpenCode config root, or its npm package folder. The installer refuses such a folder once it holds a
 * file it did not ship, so a session rooted there must not write `.litopencode` into it.
 */
export function insideInstallFolder(candidate: string): boolean {
  const skillIds = new Set<string>([...litOpenCodeRuntimeSkills, ...litOpenCodeStaticOnlySkills].map((skill) => skill.id));
  for (const location of withRealpath(candidate)) {
    const segments = location.split(path.sep);
    for (let index = 0; index + 2 < segments.length; index += 1) {
      if (segments[index] === "node_modules" && segments[index + 1] === "@litfamily" && segments[index + 2] === "litopencode") return true;
    }
    for (const configRoot of withRealpath(defaultOpenCodeConfigRoot())) {
      const relative = path.relative(path.join(configRoot, "skills"), location);
      if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) continue;
      if (skillIds.has(relative.split(path.sep)[0] ?? "")) return true;
    }
  }
  return false;
}

export function createRuntimePaths(projectRoot: string): RuntimePaths {
  const root = path.resolve(projectRoot);
  const runtimeDir = path.join(root, runtimeDirectoryName);
  const litGoalDir = path.join(runtimeDir, "litgoal");
  const litLoopDir = path.join(litGoalDir, "lit-loop");

  return {
    projectRoot: root,
    runtimeDir,
    configFile: path.join(runtimeDir, "config.json"),
    globalConfigFile: litOpenCodeConfigFileForOpenCodeRoot(),
    stateFile: path.join(runtimeDir, "state.json"),
    logsDir: path.join(runtimeDir, "logs"),
    logFile: path.join(runtimeDir, "logs", "litopencode.log"),
    litGoalDir,
    litLoopDir,
    ledgerFile: path.join(litLoopDir, "ledger.jsonl"),
    goalsFile: path.join(litLoopDir, "goals.json"),
    briefFile: path.join(litLoopDir, "brief.md"),
    evidenceDir: path.join(litLoopDir, "evidence"),
    lifecycleStateFile: path.join(litLoopDir, "work-schema-3.json"),
    lifecycleEventsFile: path.join(litLoopDir, "work-schema-3.jsonl"),
    lifecycleLockDir: path.join(litLoopDir, ".work-schema-3.lock"),
    cancelNoticesFile: path.join(litLoopDir, "cancel-notices.json"),
    knowledgeDir: path.join(runtimeDir, "knowledge"),
    knowledgeClaimsFile: path.join(runtimeDir, "knowledge", "claims.jsonl"),
    autoHandoffFile: path.join(runtimeDir, "auto-handoff.json"),
    noticesFile: path.join(runtimeDir, "notices.jsonl"),
    shownFile: path.join(runtimeDir, "shown.jsonl"),
    workflowStackDir: path.join(runtimeDir, "workflow-stack"),
    adhdDir: path.join(runtimeDir, "adhd"),
    livenessDir: path.join(runtimeDir, "liveness"),
    brainstormRunsDir: path.join(runtimeDir, "brainstorm-runs"),
    opencodeConfigFile: path.join(root, "opencode.json")
  };
}
