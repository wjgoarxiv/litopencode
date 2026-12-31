// The OpenCode list for the sidebar of Tern: offered with one y/N at the end of an install or update where Tern is found,
// and handled later by `litopencode tern install|remove|status`. Tern's own program copies and removes the plugin folder;
// ~/.litopencode/tern-list.json keeps the hashes of what was put there (or the No), so a plugin of the same name that the
// user linked, changed or got elsewhere is never replaced or removed.
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ternPaneFolder } from "../tern-pane.ts";
import { ensurePrivateStateRoot } from "./auto-update.ts";
import { execCommand } from "./command-plan.ts";
import type { ExtensionsIo } from "./extensions-consent.ts";
import type { OfferIo } from "./extensions-offer.ts";
import { findCommandOnPath } from "./host-detect.ts";
import { writeTextAtomically } from "./install-config.ts";
import { isRecord, readPackageMetadata } from "./json.ts";
import type { CliResult } from "./types.ts";

type Input = { readonly env?: NodeJS.ProcessEnv; readonly home?: string };
type Hashes = Readonly<Record<string, string>>;
type Note = { readonly files?: Hashes; readonly declined?: boolean };
type State = "none" | "installed" | "older" | "changed" | "foreign" | "linked";
type Found = { readonly state: State; readonly folder: string; readonly source: string; readonly shipped: Hashes; readonly run: (...args: string[]) => Promise<string> };

/** The plain prompt for a terminal without cards. */
export function ternOfferIo(io: ExtensionsIo): OfferIo {
  return { interactive: io.interactive, ask: (question) => io.ask(question.note, `${question.title} [y/N] `) };
}

const id = "litopencode";
const callMs = 20_000;
const missing = "Tern was not found on this computer.";
const later = "litopencode tern install";
const stays: Partial<Record<State, string>> = {
  changed: "The LitOpenCode list in Tern was changed after LitOpenCode put it there, so it stays as it is.",
  foreign: "Tern has a plugin named litopencode that was not put there by LitOpenCode, so it stays as it is.",
  linked: "Tern has a linked plugin named litopencode, so it stays as it is."
};

/** Tern's own program: the usual places first, since other tools are called `tern` too. */
function ternProgram(env: NodeJS.ProcessEnv, home: string): string | undefined {
  const isFile = (file: string): boolean => fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true;
  if (env.LITOPENCODE_TERN_BIN) return isFile(env.LITOPENCODE_TERN_BIN) ? env.LITOPENCODE_TERN_BIN : undefined;
  const app = path.join("Applications", "Tern.app", "Contents", "MacOS", "tern");
  const places = process.platform === "darwin"
    ? [path.join("/", app), path.join(home, app)]
    : process.platform === "win32"
      ? env.LOCALAPPDATA ? [path.join(env.LOCALAPPDATA, "Programs", "Tern", "tern.exe")] : []
      : [path.join(home, ".local", "bin", "tern"), path.join(home, ".local", "share", "tern", "build", "tern")];
  return places.find(isFile) ?? findCommandOnPath("tern", env);
}

/** SHA-256 of every file below `folder`; undefined when it is no plain folder or holds a link. */
function hashes(folder: string): Hashes | undefined {
  if (fs.lstatSync(folder, { throwIfNoEntry: false })?.isDirectory() !== true) return undefined;
  const files: Record<string, string> = {};
  for (const entry of fs.readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    if (!entry.isFile()) return undefined;
    const file = path.join(entry.parentPath, entry.name);
    files[path.relative(folder, file).split(path.sep).join("/")] = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  }
  return files;
}

function same(left: Hashes | undefined, right: Hashes | undefined): boolean {
  if (left === undefined || right === undefined) return false;
  const names = Object.keys(left);
  return names.length === Object.keys(right).length && names.every((name) => left[name] === right[name]);
}

function noteFile(home: string): string {
  return path.join(home, ".litopencode", "tern-list.json");
}

function readNote(home: string): Note {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(noteFile(home), "utf8"));
    if (!isRecord(parsed)) return {};
    return { ...(isRecord(parsed.files) ? { files: parsed.files as Hashes } : {}), ...(parsed.declined === true ? { declined: true } : {}) };
  } catch {
    return {};
  }
}

async function writeNote(home: string, note: Note): Promise<void> {
  await ensurePrivateStateRoot(home);
  await writeTextAtomically(noteFile(home), `${JSON.stringify(note, null, 2)}\n`);
}

/** Asks Tern for its plugin folder and compares what is there; undefined when there is no Tern that answers. */
async function inspect(env: NodeJS.ProcessEnv, home: string): Promise<Found | undefined> {
  const program = ternProgram(env, home);
  if (program === undefined) return undefined;
  const run = async (...args: string[]): Promise<string> => (await execCommand(program, ["plugin", ...args], { env, timeout: callMs })).stdout;
  let plugins: unknown;
  try {
    plugins = (JSON.parse(await run("dir", "--json")) as { dir?: unknown }).dir;
  } catch {
    return undefined;
  }
  if (typeof plugins !== "string" || !path.isAbsolute(plugins)) return undefined;
  const folder = path.join(plugins, id);
  const source = path.join((await readPackageMetadata()).packageRoot, "tern");
  const shipped = hashes(source) ?? {};
  const put = readNote(home).files;
  const state: State = fs.lstatSync(`${folder}.path`, { throwIfNoEntry: false }) !== undefined
    ? "linked"
    : fs.lstatSync(folder, { throwIfNoEntry: false }) === undefined
      ? "none"
      : put === undefined ? "foreign" : !same(hashes(folder), put) ? "changed" : same(put, shipped) ? "installed" : "older";
  return { state, folder, source, shipped, run };
}

/** The words of a failed call to Tern, without the command line Node puts in front. */
function reason(error: unknown): string {
  const words = isRecord(error) && typeof error.stderr === "string" ? error.stderr.trim() : "";
  return words !== "" ? words.split("\n")[0] : error instanceof Error ? error.message.split("\n")[0] : String(error);
}

async function put(found: Found, home: string): Promise<void> {
  await found.run("install", found.source, ...(found.state === "older" ? ["--force"] : []));
  await writeNote(home, { files: found.shipped });
}

const off = (env: NodeJS.ProcessEnv): boolean => env.LITOPENCODE_NO_TERN === "1";

/** Whether an interactive install would ask: used to count the question cards before the first one is drawn. */
export function willOfferTernList(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): boolean {
  const note = readNote(home);
  return !off(env) && note.declined !== true && note.files === undefined && ternProgram(env, home) !== undefined;
}

/**
 * The end of an install or update: renews its own copy, or asks once whether to add the list. `renew: false` is for the
 * `update` command: the new version's own install has renewed the copy by then, and this process still holds the old one.
 */
export async function offerTernList(input: Input & { readonly assumeYes: boolean; readonly io?: OfferIo; readonly renew?: boolean }): Promise<readonly string[]> {
  const env = input.env ?? process.env;
  const home = input.home ?? os.homedir();
  const note = readNote(home);
  const person = !input.assumeYes && input.io?.interactive === true ? input.io : undefined;
  // Without a person to ask and a copy to renew, Tern is not even started.
  if (off(env) || note.declined === true || (note.files === undefined ? person === undefined : input.renew === false)) return [];
  try {
    const found = await inspect(env, home);
    if (found === undefined || found.state === "installed") return [];
    if (found.state === "older") {
      await put(found, home);
      return ["The LitOpenCode list in Tern's sidebar was renewed."];
    }
    if (found.state !== "none") return [stays[found.state] ?? ""];
    // The user took it out in Tern: that is a No.
    if (note.files !== undefined || person === undefined) return [];
    const yes = await person.ask({
      title: "Add the LitOpenCode list to Tern's sidebar?",
      note:
        "Tern is on this computer. The list shows the OpenCode chats of a Tern window: which one asks you something, which one works and how far its plan is. " +
        `It is copied from this package into ${found.folder}; no Tern setting changes. It is for Tern on this computer only, not for phones.`
    });
    if (!yes) {
      await writeNote(home, { declined: true });
      return [`Tern list skipped. Add it later: ${later}`];
    }
    await put(found, home);
    return ["The LitOpenCode list is in Tern's sidebar. It appears with the next OpenCode chat you start in a Tern window."];
  } catch (error) {
    return [`Tern list not installed: ${reason(error)}`, `Try again: ${later}`];
  }
}

/** Takes the pane files away; anything else in that folder is not ours. */
function removePaneFiles(home: string): void {
  const folder = ternPaneFolder(home);
  if (fs.lstatSync(folder, { throwIfNoEntry: false })?.isDirectory() !== true) return;
  for (const name of fs.readdirSync(folder)) if (/^[A-Za-z0-9_-]+\.json$|^\..+\.part$/u.test(name)) fs.rmSync(path.join(folder, name), { force: true });
  if (fs.readdirSync(folder).length === 0) fs.rmdirSync(folder);
}

/** The line `litopencode uninstall` prints about the list. */
export async function removeTernList(input: Input & { readonly dryRun: boolean }): Promise<string> {
  const env = input.env ?? process.env;
  const home = input.home ?? os.homedir();
  if (off(env)) return "TERN_LIST: left alone (LITOPENCODE_NO_TERN=1)";
  const mine = readNote(home).files !== undefined;
  try {
    const found = mine ? await inspect(env, home) : undefined;
    const ours = found?.state === "installed" || found?.state === "older";
    if (input.dryRun) return ours ? `TERN_LIST: would be removed from ${found.folder}` : `TERN_LIST: ${mine ? "nothing to remove" : "not installed"}`;
    if (ours) await found.run("remove", id);
    removePaneFiles(home);
    fs.rmSync(noteFile(home), { force: true });
    if (ours) return `TERN_LIST: removed from ${found.folder}`;
    if (mine && found === undefined) return `TERN_LIST: ${missing} If Tern still shows the list, remove the plugin litopencode in Tern's preferences.`;
    return `TERN_LIST: ${found === undefined || found.state === "none" ? "not installed" : stays[found.state]}`;
  } catch (error) {
    return `TERN_LIST: not removed: ${reason(error)}. Try: tern plugin remove ${id}`;
  }
}

const says: Record<State, string> = {
  none: `not installed. Add it: ${later}`,
  installed: "installed",
  older: `installed from an older LitOpenCode. Renew it: ${later}`,
  changed: "installed, but changed since. It stays as it is",
  foreign: "not installed. Tern has another plugin named litopencode",
  linked: "not installed. Tern has a linked plugin named litopencode"
};

/** `litopencode tern install|remove|status`. */
export async function runTernCommand(argv: readonly string[], input: Input = {}): Promise<CliResult> {
  const env = input.env ?? process.env;
  const home = input.home ?? os.homedir();
  const [verb = "status", ...flags] = argv;
  const unknown = flags.find((flag) => !["--json", "--dry-run", "--yes"].includes(flag));
  if (!["install", "remove", "status"].includes(verb) || unknown !== undefined) {
    return { exitCode: 2, stderr: `${unknown === undefined ? "" : `Unknown argument for tern: ${unknown}\n`}usage: litopencode tern install|remove [--dry-run] | litopencode tern status [--json]` };
  }
  const dryRun = flags.includes("--dry-run");
  const found = await inspect(env, home);
  if (verb === "status") {
    if (flags.includes("--json")) return { exitCode: 0, stdout: JSON.stringify({ tern: found !== undefined, state: found?.state ?? "none" }) };
    return { exitCode: 0, stdout: `TERN_LIST: ${found === undefined ? missing : says[found.state]}` };
  }
  if (found === undefined) return { exitCode: 1, stderr: missing };
  const kept = stays[found.state];
  if (kept !== undefined) return { exitCode: 1, stderr: kept };
  const there = found.state !== "none";
  try {
    if (verb === "install") {
      if (found.state === "installed") return { exitCode: 0, stdout: "TERN_LIST: already installed" };
      if (dryRun) return { exitCode: 0, stdout: `TERN_LIST: would be installed into ${found.folder}` };
      await put(found, home);
      return { exitCode: 0, stdout: `TERN_LIST: installed into ${found.folder}. It appears with the next OpenCode chat you start in a Tern window.` };
    }
    if (dryRun) return { exitCode: 0, stdout: `TERN_LIST: ${there ? `would be removed from ${found.folder}` : "not installed"}` };
    if (there) await found.run("remove", id);
    // Taken out by hand, so the next update does not ask again.
    await writeNote(home, { declined: true });
    return { exitCode: 0, stdout: `TERN_LIST: ${there ? `removed from ${found.folder}` : "not installed"}` };
  } catch (error) {
    return { exitCode: 1, stderr: `TERN_LIST: ${reason(error)}` };
  }
}
