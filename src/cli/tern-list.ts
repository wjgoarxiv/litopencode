// The OpenCode list for the sidebar of Tern: offered with one y/N at the end of an install or update where Tern is found,
// and handled later by `litopencode tern install|remove|status`. Tern's own program copies and removes the plugin folder;
// ~/.litopencode/tern-list.json keeps the hashes of what was put there (or the No), so a plugin of the same name that the
// user linked, changed or got elsewhere is never replaced or removed. In WSL the one yes also counts for Tern for Windows
// (tern-windows.ts), whose window shows the WSL tabs; the file keeps the hashes of that copy beside the others.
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
import { windowsTern, windowsTernProgram, type WindowsPlace } from "./tern-windows.ts";
import type { CliResult } from "./types.ts";

type Input = { readonly env?: NodeJS.ProcessEnv; readonly home?: string; readonly windows?: WindowsPlace };
type Hashes = Readonly<Record<string, string>>;
type Note = { readonly files?: Hashes; readonly windows?: Hashes; readonly declined?: boolean };
type Key = "files" | "windows";
type State = "none" | "installed" | "older" | "changed" | "foreign" | "linked";
type Found = {
  readonly name: string;
  readonly key: Key;
  readonly state: State;
  readonly folder: string;
  readonly shipped: Hashes;
  /** Whether LitOpenCode has put it there before. */
  readonly noted: boolean;
  readonly install: (...flags: string[]) => Promise<unknown>;
  readonly remove: () => Promise<unknown>;
};

/** The plain prompt for a terminal without cards. */
export function ternOfferIo(io: ExtensionsIo): OfferIo {
  return { interactive: io.interactive, ask: (question) => io.ask(question.note, `${question.title} [y/N] `) };
}

const id = "litopencode";
const callMs = 20_000;
const missing = "Tern was not found on this computer.";
const later = "litopencode tern install";
const stay = ({ name, state }: Found): string | undefined => ({
  changed: `The LitOpenCode list in ${name} was changed after LitOpenCode put it there, so it stays as it is.`,
  foreign: `${name} has a plugin named litopencode that was not put there by LitOpenCode, so it stays as it is.`,
  linked: `${name} has a linked plugin named litopencode, so it stays as it is.`
} as Partial<Record<State, string>>)[state];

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
    files[path.relative(folder, file).split(path.sep).join("/")] = sha(fs.readFileSync(file));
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
    const put = (["files", "windows"] as const).filter((key) => isRecord(parsed[key])).map((key) => [key, parsed[key] as Hashes]);
    return { ...Object.fromEntries(put), ...(parsed.declined === true ? { declined: true } : {}) };
  } catch {
    return {};
  }
}

async function writeNote(home: string, note: Note): Promise<void> {
  await ensurePrivateStateRoot(home);
  await writeTextAtomically(noteFile(home), `${JSON.stringify(note, null, 2)}\n`);
}

const has = (note: Note): boolean => note.files !== undefined || note.windows !== undefined;
const sha = (text: string | Buffer): string => createHash("sha256").update(text).digest("hex");

function stateIn(folder: string, shipped: Hashes, put: Hashes | undefined): State {
  if (fs.lstatSync(`${folder}.path`, { throwIfNoEntry: false }) !== undefined) return "linked";
  if (fs.lstatSync(folder, { throwIfNoEntry: false }) === undefined) return "none";
  if (put === undefined) return "foreign";
  return !same(hashes(folder), put) ? "changed" : same(put, shipped) ? "installed" : "older";
}

/** The Terns whose windows show the chats of this computer, and how the list stands in each; empty when none answers. */
async function inspect(env: NodeJS.ProcessEnv, home: string, windows?: WindowsPlace): Promise<readonly Found[]> {
  const source = path.join((await readPackageMetadata()).packageRoot, "tern");
  const files = hashes(source) ?? {};
  const note = readNote(home);
  const found: Found[] = [];
  const program = ternProgram(env, home);
  if (program !== undefined) {
    const run = async (...args: string[]): Promise<string> => (await execCommand(program, ["plugin", ...args], { env, timeout: callMs })).stdout;
    let plugins: unknown;
    try {
      plugins = (JSON.parse(await run("dir", "--json")) as { dir?: unknown }).dir;
    } catch {
      // Another program of this name.
    }
    if (typeof plugins === "string" && path.isAbsolute(plugins)) {
      const folder = path.join(plugins, id);
      found.push({ name: "Tern", key: "files", folder, shipped: files, noted: note.files !== undefined, state: stateIn(folder, files, note.files), install: (...flags) => run("install", source, ...flags), remove: () => run("remove", id) });
    }
  }
  const other = await windowsTern(env, windows);
  if (other !== undefined) {
    const config = await other.config(ternPaneFolder(home));
    const shipped = { ...files, "config.json": sha(config) };
    const folder = path.join(other.plugins, id);
    found.push({ name: "Tern for Windows", key: "windows", folder, shipped, noted: note.windows !== undefined, state: stateIn(folder, shipped, note.windows), install: (...flags) => other.install(source, config, ...flags), remove: () => other.run("remove", id) });
  }
  return found;
}

/** The words of a failed call to Tern, without the command line Node puts in front. */
function reason(error: unknown): string {
  const words = isRecord(error) && typeof error.stderr === "string" ? error.stderr.trim() : "";
  return words !== "" ? words.split("\n")[0] : error instanceof Error ? error.message.split("\n")[0] : String(error);
}

async function put(found: Found, home: string): Promise<void> {
  await found.install(...(found.state === "older" ? ["--force"] : []));
  const { declined: _, ...kept } = readNote(home);
  await writeNote(home, { ...kept, [found.key]: found.shipped });
}

const arrives = ({ key }: Found): string => key === "windows" ? "It shows in the WSL tabs you open from now on." : "It appears with the next OpenCode chat you start in a Tern window.";

const off = (env: NodeJS.ProcessEnv): boolean => env.LITOPENCODE_NO_TERN === "1";

/** Whether an interactive install would ask: used to count the question cards before the first one is drawn. */
export function willOfferTernList(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir(), windows?: WindowsPlace): boolean {
  const note = readNote(home);
  return !off(env) && note.declined !== true && !has(note) && (ternProgram(env, home) ?? windowsTernProgram(env, windows)) !== undefined;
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
  if (off(env) || note.declined === true || (has(note) ? input.renew === false : person === undefined)) return [];
  const lines: string[] = [];
  let at: Found | undefined;
  try {
    const terns = await inspect(env, home, input.windows);
    lines.push(...terns.map(stay).filter((line) => line !== undefined));
    // One the user took out in Tern is a No there; a Tern that never had it gets it with the yes for the other one.
    const due = terns.filter(({ state, noted }) => state === "older" || (state === "none" && !noted));
    if (!has(note) && due.length > 0) {
      const yes = await person?.ask({
        title: "Add the LitOpenCode list to Tern's sidebar?",
        note:
          "Tern is on this computer. The list shows the OpenCode chats of a Tern window: which one asks you something, which one works and how far its plan is. " +
          `It is copied from this package into ${due.map(({ folder }) => folder).join(" and ")}; no Tern setting changes. It is for Tern on this computer only, not for phones.`
      });
      if (yes !== true) {
        await writeNote(home, { declined: true });
        return [...lines, `Tern list skipped. Add it later: ${later}`];
      }
    }
    for (at of due) {
      await put(at, home);
      const where = at.key === "windows" ? "the sidebar of Tern for Windows" : "Tern's sidebar";
      lines.push(at.state === "older" ? `The LitOpenCode list in ${where} was renewed.` : `The LitOpenCode list is in ${where}. ${arrives(at)}`);
    }
    return lines;
  } catch (error) {
    return [...lines, `Tern list not installed${at?.key === "windows" ? " in Tern for Windows" : ""}: ${reason(error)}`, `Try again: ${later}`];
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
  const mine = has(readNote(home));
  try {
    const terns = mine ? await inspect(env, home, input.windows) : [];
    const ours = terns.filter(({ state }) => state === "installed" || state === "older");
    const folders = ours.map(({ folder }) => folder).join(" and ");
    if (input.dryRun) return ours.length > 0 ? `TERN_LIST: would be removed from ${folders}` : `TERN_LIST: ${mine ? "nothing to remove" : "not installed"}`;
    for (const one of ours) await one.remove();
    removePaneFiles(home);
    fs.rmSync(noteFile(home), { force: true });
    const kept = terns.map(stay).filter((line) => line !== undefined);
    if (ours.length > 0) return [`TERN_LIST: removed from ${folders}`, ...kept].join("\n");
    if (mine && terns.length === 0) return `TERN_LIST: ${missing} If Tern still shows the list, remove the plugin litopencode in Tern's preferences.`;
    return `TERN_LIST: ${kept.join("\n") || "not installed"}`;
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
  const terns = await inspect(env, home, input.windows);
  const own = terns.find(({ key }) => key === "files");
  const other = terns.find(({ key }) => key === "windows");
  const label = ({ key, name }: Found): string => (key === "windows" ? `${name}: ` : "");
  if (verb === "status") {
    if (flags.includes("--json")) return { exitCode: 0, stdout: JSON.stringify({ tern: terns.length > 0, state: own?.state ?? "none", ...(other === undefined ? {} : { windows: other.state }) }) };
    return { exitCode: 0, stdout: terns.map((one) => `TERN_LIST: ${label(one)}${says[one.state]}`).join("\n") || `TERN_LIST: ${missing}` };
  }
  if (terns.length === 0) return { exitCode: 1, stderr: missing };
  const done: string[] = [];
  const wrong: string[] = [];
  for (const one of terns) {
    const kept = stay(one);
    const say = (words: string): number => done.push(`TERN_LIST: ${label(one)}${words}`);
    try {
      if (kept !== undefined) wrong.push(kept);
      else if (verb === "install") {
        if (one.state === "installed") say("already installed");
        else if (dryRun) say(`would be installed into ${one.folder}`);
        else {
          await put(one, home);
          say(`installed into ${one.folder}. ${arrives(one)}`);
        }
      } else if (one.state === "none") say("not installed");
      else if (dryRun) say(`would be removed from ${one.folder}`);
      else {
        await one.remove();
        say(`removed from ${one.folder}`);
      }
    } catch (error) {
      wrong.push(`TERN_LIST: ${label(one)}${reason(error)}`);
    }
  }
  // Taken out by hand, so the next update does not ask again.
  if (verb === "remove" && !dryRun && wrong.length === 0) await writeNote(home, { declined: true });
  return { exitCode: wrong.length > 0 ? 1 : 0, ...(done.length > 0 ? { stdout: done.join("\n") } : {}), ...(wrong.length > 0 ? { stderr: wrong.join("\n") } : {}) };
}
