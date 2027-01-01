// Tern for Windows as a program in WSL reaches it. Its window draws the WSL tabs with the plugins of Windows, so a list that is
// only in a Tern inside WSL never shows there. Outside WSL the answer is undefined, and no program is started.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execCommand } from "./command-plan.ts";
import { findCommandOnPath } from "./host-detect.ts";

const callMs = 20_000;

/** For tests: `wsl` says whether this is WSL, `users` is the folder of the Windows accounts. */
export type WindowsPlace = { readonly wsl?: boolean; readonly users?: string };
export type WindowsTern = {
  readonly run: (...args: string[]) => Promise<string>;
  /** Its plugin folder as WSL sees it. */
  readonly plugins: string;
  /** The config.json its copy needs to read the chats' files in `folder`. */
  readonly config: (folder: string) => Promise<string>;
  /** Installs a copy of `source` with that config.json. */
  readonly install: (source: string, config: string, ...flags: string[]) => Promise<void>;
};

function inWsl(): boolean {
  if (process.platform !== "linux") return false;
  try {
    return /microsoft/iu.test(fs.readFileSync("/proc/sys/kernel/osrelease", "utf8"));
  } catch {
    return false;
  }
}

/** Where WSL hands on the PATH of Windows, Tern is on it. Elsewhere the one Windows account with a Tern counts. */
export function windowsTernProgram(env: NodeJS.ProcessEnv, { wsl = inWsl(), users = "/mnt/c/Users" }: WindowsPlace = {}): string | undefined {
  if (!wsl) return undefined;
  const onPath = findCommandOnPath("tern.exe", env);
  if (onPath !== undefined || !fs.existsSync(users)) return onPath;
  const all = fs.readdirSync(users).map((name) => path.join(users, name, "AppData/Local/Programs/Tern/tern.exe")).filter((file) => fs.existsSync(file));
  return all.length === 1 ? all[0] : undefined;
}

export async function windowsTern(env: NodeJS.ProcessEnv, place?: WindowsPlace): Promise<WindowsTern | undefined> {
  const program = windowsTernProgram(env, place);
  if (program === undefined) return undefined;
  // A program of Windows cannot start in a folder of WSL.
  const answer = async (file: string, args: readonly string[]): Promise<string> => (await execCommand(file, args, { env, cwd: path.dirname(program), timeout: callMs })).stdout.trim();
  const run = (...args: string[]): Promise<string> => answer(program, ["plugin", ...args]);
  // wslpath names only what is there.
  const windowsPath = async (file: string): Promise<string> => fs.existsSync(file)
    ? (await answer("wslpath", ["-w", file])).replaceAll("\\", "/").replace(/\/$/u, "")
    : `${await windowsPath(path.dirname(file))}/${path.basename(file)}`;
  try {
    const { dir } = JSON.parse(await run("dir", "--json")) as { dir: string };
    return {
      run,
      plugins: await answer("wslpath", ["-u", dir]),
      config: async (folder) => `${JSON.stringify({ folder: await windowsPath(folder), wsl: true })}\n`,
      install: async (source, config, ...flags) => {
        const staged = fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-tern-"));
        try {
          fs.cpSync(source, staged, { recursive: true });
          fs.writeFileSync(path.join(staged, "config.json"), config);
          await run("install", await windowsPath(staged), ...flags);
        } finally {
          fs.rmSync(staged, { recursive: true, force: true });
        }
      }
    };
  } catch {
    return undefined;
  }
}
