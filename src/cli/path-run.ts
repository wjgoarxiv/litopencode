// X46: `litopencode path` prints the installed plugin folder; `litopencode run -- ...` starts OpenCode.
// Both require a real install first: the running copy's package.json must be a regular file naming this
// package, and the OpenCode config at the root must register this plugin. A foreign folder, a symlinked
// or missing manifest, or an unregistered config all read as "not installed" and stop with the install line.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { officialPackageName, readOwnManifest } from "./official-build.ts";
import { parseJsonc } from "./jsonc.ts";
import { isLitOpenCodeEntry, pluginEntryId } from "./plugin-mutation.ts";
import type { CliResult } from "./types.ts";

export const installLine = `Not installed. Set it up with: litopencode install`;

export type HostSpawn = (file: string, args: readonly string[], options: { readonly stdio: "inherit"; readonly shell: false }) => HostSpawnChild;

export type HostSpawnChild = {
  on(event: "error", listener: (error: Error) => void): unknown;
  on(event: "exit", listener: (code: number | null, signal: NodeJS.Signals | null) => void): unknown;
};

function packageRootOf(manifestRoot?: string): string {
  return manifestRoot ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
}

const exactVersionPin = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;

/** A name entry pinned to an exact version that is not this copy's version points at another copy. */
function entryMatchesCopy(entry: unknown, packageRoot: string, version: string | undefined): boolean {
  const id = pluginEntryId(entry);
  if (id === packageRoot) return true;
  if (!isLitOpenCodeEntry(entry)) return false;
  const at = id.lastIndexOf("@");
  const pin = at > 0 ? id.slice(at + 1) : "";
  return !(exactVersionPin.test(pin) && version !== undefined && pin !== version);
}

function configRegistersPlugin(root: string, packageRoot: string, version: string | undefined): boolean {
  for (const name of ["opencode.json", "opencode.jsonc"]) {
    const file = path.join(path.resolve(root), name);
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink()) continue;
      const parsed: unknown = parseJsonc(fs.readFileSync(file, "utf8"));
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) continue;
      const entries = (parsed as Record<string, unknown>).plugin;
      if (!Array.isArray(entries)) continue;
      if (entries.some((entry) => entryMatchesCopy(entry, packageRoot, version))) return true;
    } catch {
      continue;
    }
  }
  return false;
}

/** The installed plugin folder for a config root, or undefined when this copy is not installed there. */
export function installedPluginFolder(root: string, manifestRoot?: string): string | undefined {
  const packageRoot = packageRootOf(manifestRoot);
  const manifest = readOwnManifest(packageRoot);
  if (manifest?.name !== officialPackageName) return undefined;
  if (!configRegistersPlugin(root, packageRoot, manifest.version)) return undefined;
  return packageRoot;
}

export function quoteArg(arg: string): string {
  return /^[A-Za-z0-9_@%+=:,./-]+$/u.test(arg) ? arg : `"${arg.replace(/["\\$`]/gu, (char) => `\\${char}`)}"`;
}

export function formatHostCommand(file: string, args: readonly string[]): string {
  return [file, ...args].map(quoteArg).join(" ");
}

export function resolveHostBinary(
  resolve: (name: string) => string | undefined = (name) => {
    for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
      if (dir === "") continue;
      const candidate = path.join(dir, name);
      try {
        fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      } catch {
        continue;
      }
    }
    return undefined;
  }
): string {
  return resolve("opencode") ?? resolve("opencode2") ?? "opencode";
}

const defaultSpawn: HostSpawn = (file, args, options) => spawn(file, [...args], options) as HostSpawnChild;

/** Starts the host with inherited stdio and an argv array (never a shell join); returns the host's exit status. */
export async function runHostCommand(input: {
  readonly root: string;
  readonly hostArgs: readonly string[];
  readonly dryRun?: boolean;
  readonly manifestRoot?: string;
  readonly spawnImpl?: HostSpawn;
  readonly resolveBinary?: (name: string) => string | undefined;
}): Promise<CliResult> {
  const binary = resolveHostBinary(input.resolveBinary);
  const display = path.basename(binary);
  if (input.dryRun === true) {
    const stdout = formatHostCommand(display, input.hostArgs);
    return installedPluginFolder(input.root, input.manifestRoot) === undefined
      ? { exitCode: 0, stdout, stderr: `note: not installed here, so a real run would stop. ${installLine}` }
      : { exitCode: 0, stdout };
  }
  if (installedPluginFolder(input.root, input.manifestRoot) === undefined) {
    return { exitCode: 1, stderr: installLine };
  }
  const spawnImpl = input.spawnImpl ?? defaultSpawn;
  try {
    const child = spawnImpl(binary, input.hostArgs, { stdio: "inherit", shell: false });
    const failure = await new Promise<{ readonly code: number; readonly reason?: string }>((resolvePromise) => {
      child.on("error", (error) => resolvePromise({ code: -1, reason: error.message }));
      child.on("exit", (exitCode, signal) =>
        resolvePromise({ code: exitCode ?? (signal !== null && signal !== undefined ? 128 + (os.constants.signals[signal] ?? 0) : 1) })
      );
    });
    if (failure.code === -1) return { exitCode: 127, stderr: `failed to start ${display}: ${failure.reason ?? `${binary} could not be started`}` };
    const code = failure.code;
    return { exitCode: code };
  } catch (error) {
    return { exitCode: 127, stderr: `failed to start ${display}: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export function runPathCommand(root: string, manifestRoot?: string): CliResult {
  const folder = installedPluginFolder(root, manifestRoot);
  if (folder === undefined) return { exitCode: 1, stderr: installLine };
  return { exitCode: 0, stdout: folder };
}
