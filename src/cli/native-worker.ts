// `litopencode native-worker`: starts a separate OpenCode session that works toward one goal condition. A dry run
// is the default; only --execute launches. The worker prompt is the bare `lit loop` route plus the condition, which
// arms LitOpenCode's own goal on OpenCode 1 and the native /goal on OpenCode 2. Stdin is always closed.
import { spawn } from "node:child_process";
import path from "node:path";
import { containsSecret } from "../secret-shapes.ts";
import type { CliResult, LoopArgs } from "./types.ts";

const usageExit = 64;
const workerModes = ["print", "bg"] as const;

export type WorkerSpawn = (
  command: string,
  args: readonly string[],
  options: { readonly cwd: string; readonly detached: boolean }
) => Promise<{ readonly exitCode: number }>;

const spawnWorker: WorkerSpawn = (command, args, options) =>
  new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, [...args], {
        cwd: options.cwd,
        detached: options.detached,
        stdio: options.detached ? "ignore" : ["ignore", "inherit", "inherit"]
      });
    } catch { // no-excuse-ok: catch -- a missing binary is reported as a failed launch, never thrown.
      resolve({ exitCode: 127 });
      return;
    }
    child.once("error", () => resolve({ exitCode: 127 }));
    if (options.detached) {
      child.once("spawn", () => {
        child.unref();
        resolve({ exitCode: 0 });
      });
      return;
    }
    child.once("close", (code) => resolve({ exitCode: code ?? 1 }));
  });

function refuse(message: string): CliResult {
  return { exitCode: usageExit, stderr: `REFUSED: ${message}` };
}

function quote(value: string): string {
  return /^[\w./=-]+$/u.test(value) ? value : `"${value.replace(/(["\\$`])/gu, "\\$1")}"`;
}

export async function nativeWorker(loop: LoopArgs, launch: WorkerSpawn = spawnWorker): Promise<CliResult> {
  const condition = (loop.condition ?? "").trim();
  if (condition === "") return refuse("--condition is required and cannot be empty");
  if (/[\r\n]/u.test(condition)) return refuse("--condition must be one line");
  if (condition.startsWith("/")) return refuse("--condition cannot start with a slash command");
  if (containsSecret(condition)) return refuse("--condition looks like it carries a secret; describe the goal without it");
  const mode = workerModes.find((candidate) => candidate === (loop.workerMode ?? "print"));
  if (mode === undefined) return refuse(`--mode must be one of ${workerModes.join(", ")}`);
  const name = (loop.workerName ?? "").trim();
  if (mode === "bg" && name === "") return refuse("--name is required with --mode bg");

  const projectRoot = path.resolve(loop.projectRoot);
  const args = ["run", "--dir", projectRoot, ...(name === "" ? [] : ["--title", name]), `lit loop ${condition}`];
  const shown = ["opencode", ...args].map(quote).join(" ");
  if (!loop.execute) {
    return { exitCode: 0, stdout: `DRY_RUN: would launch native goal worker (${mode}).\n${shown}\nAdd --execute to start it.` };
  }
  const result = await launch("opencode", args, { cwd: projectRoot, detached: mode === "bg" });
  if (result.exitCode !== 0) return { exitCode: result.exitCode, stderr: `Native goal worker failed (${mode}). exit ${result.exitCode}\n${shown}` };
  return { exitCode: 0, stdout: `Native goal worker launched (${mode}).\n${shown}` };
}
