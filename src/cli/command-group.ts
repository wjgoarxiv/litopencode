import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { endWindowsTree, replayShell, startEnvironment } from "../autopilot.ts";
import { commandPlan, npmPlan } from "./command-plan.ts";

type GroupOptions = { readonly cwd: string; readonly env: NodeJS.ProcessEnv; readonly timeout: number; readonly maxBuffer: number };

const endingSignals = ["SIGINT", "SIGTERM", "SIGHUP", "SIGQUIT"] as const;

/**
 * Runs one command of the update. At the time limit it ends the command with all it started: `opencode plugin` once
 * outlived an update that had given up, and wrote the new version into settings that were already put back.
 * Its errors carry `ended`: nothing of the command works on, so what a restore puts back stays.
 */
export async function runInGroup(command: string, args: readonly string[], options: GroupOptions): Promise<{ stdout: string; stderr: string }> {
  const plan = command === "npm" ? npmPlan(args, { env: options.env }) : commandPlan(command, args, { env: options.env });
  const windows = process.platform === "win32";
  const id = randomUUID();
  return await new Promise((resolve, reject) => {
    const child = spawn(plan.command, [...plan.args], {
      cwd: options.cwd, env: startEnvironment(id, options.env), detached: !windows, shell: plan.shell, windowsHide: true, stdio: ["ignore", "pipe", "pipe"]
    });
    const output = { stdout: "", stderr: "" };
    let size = 0;
    let stopped: { readonly why: string; readonly killed?: true } | undefined;
    const end = (): void => {
      try {
        if (child.pid === undefined) return;
        if (windows) endWindowsTree(child.pid, id, replayShell());
        else process.kill(-child.pid, "SIGKILL");
      } catch {
        // The group may already be gone.
      }
    };
    const stop = (why: string, killed?: true): void => {
      stopped ??= { why, ...(killed === undefined ? {} : { killed }) };
      end();
    };
    // In a group of its own the command no longer hears Ctrl+C, so it is handed on; this process then ends as it would have.
    const onSignal = (signal: NodeJS.Signals): void => {
      end();
      settle();
      if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
    };
    const timer = setTimeout(() => stop(`automatic update command exceeded ${options.timeout}ms`, true), options.timeout);
    const settle = (): void => {
      clearTimeout(timer);
      for (const signal of endingSignals) process.off(signal, onSignal);
      process.off("exit", end);
    };
    for (const signal of endingSignals) process.on(signal, onSignal);
    process.on("exit", end);
    for (const name of ["stdout", "stderr"] as const) {
      child[name].setEncoding("utf8");
      child[name].on("data", (text: string) => {
        size += text.length;
        if (size > options.maxBuffer) stop(`automatic update command wrote more than ${options.maxBuffer} bytes`);
        else output[name] += text;
      });
    }
    child.on("error", (error) => {
      settle();
      reject(Object.assign(error, { ended: true }));
    });
    child.on("close", (code, signal) => {
      settle();
      if (stopped === undefined && code === 0) {
        resolve(output);
        return;
      }
      // A command that failed by itself can leave a step of its own at work.
      if (stopped === undefined) end();
      const { why, ...killed } = stopped ?? { why: `${command} failed`, code: code ?? undefined, signal: signal ?? undefined };
      reject(Object.assign(new Error(why), { ...output, ...killed, ended: true }));
    });
  });
}
