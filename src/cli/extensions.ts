import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { extensionFamilies, movedSkillFamilies, type ExtensionId } from "../moved-skills.ts";
import { pendingExtensionsNoticeName, extensionsShelfUrl } from "../extensions-notice.ts";
import { litOpenCodeRuntimeSkills } from "../skills.ts";
import { hasLitOpenCodeGeneratedFileMarker } from "../user-facing-markdown.ts";
import { readPackageMetadata } from "./json.ts";
import { detectShadowedSkills, nativeSkillContent, nativeSkillsRoot } from "./native-skill-integrity.ts";
import { assertContained, inventoryTree, lstatIfPresent } from "./native-skill-tree.ts";
import { type ExtensionsIo } from "./extensions-consent.ts";
import type { CliResult } from "./types.ts";

// `litopencode extensions` does the pointer's four lines in code (check, move aside, copy, receipt) for the ten
// skills that moved to wjgoarxiv-skills and for the 3D family, which never had a pointer. It writes only to <root>/skills/<id>, <root>/extension-backups and its own
// source clone under the LitOpenCode cache. Same-name skills in folders OpenCode also reads (~/.agents/skills,
// ~/.claude/skills, a project's skill folders) are read, never written.

export const extensionVerbs = ["list", "check", "install", "update", "remove", "prune-backups", "prune-versions"] as const;
type ExtensionVerb = (typeof extensionVerbs)[number];

export const extensionReceiptName = ".litfamily-extension.json";
export const extensionBackupsDirectoryName = "extension-backups";
export const extensionVersionsDirectoryName = "extension-versions";
const variantPath = ["variants", "litopencode"] as const;
const receiptVariant = "litopencode";

export type ExtensionReceipt = {
  readonly id: string;
  readonly source: string;
  readonly variant: string;
  readonly installed_at: string;
  readonly sha256?: string;
};

export type ExtensionEntry = {
  readonly id: ExtensionId;
  readonly family: string;
  readonly path: string;
  readonly state: "not-installed" | "installed" | "user-managed" | "unsafe";
  readonly pointer: boolean;
  readonly receipt?: ExtensionReceipt;
  readonly competing: readonly string[];
  readonly reason?: string;
};

export type ExtensionIssue = { readonly id?: string; readonly problem: string; readonly fix: string };

export type ExtensionsReport = {
  readonly root: string;
  readonly backups: { readonly path: string; readonly count: number; readonly bytes: number };
  readonly extensions: readonly ExtensionEntry[];
  readonly needsAction: readonly ExtensionIssue[];
  readonly notes: readonly ExtensionIssue[];
};

type ExtensionsArgs = {
  readonly verb: ExtensionVerb;
  readonly ids: readonly ExtensionId[];
  readonly root: string;
  readonly yes: boolean;
  readonly dryRun: boolean;
  readonly json: boolean;
  readonly from?: string;
  readonly allowShadow: boolean;
  readonly olderThanDays?: number;
};

const ids = Object.keys(extensionFamilies) as ExtensionId[];
const families: readonly string[] = [...new Set(Object.values(extensionFamilies))];
const isExtensionId = (value: string): value is ExtensionId => ids.some((id) => id === value);

class UsageError extends Error {}

function defaultRoot(env: NodeJS.ProcessEnv): string {
  return env.XDG_CONFIG_HOME ? path.join(env.XDG_CONFIG_HOME, "opencode") : path.join(os.homedir(), ".config", "opencode");
}

function cacheSourceDirectory(env: NodeJS.ProcessEnv): string {
  const cacheHome = env.XDG_CACHE_HOME ? env.XDG_CACHE_HOME : path.join(os.homedir(), ".cache");
  return path.join(cacheHome, "litopencode", "extensions-src");
}

export function extensionsUsage(): string {
  return [
    `litopencode extensions: install and manage the ${ids.length} LitFamily extensions from wjgoarxiv-skills.`,
    "",
    "  litopencode extensions list [--json]",
    "  litopencode extensions check [--json]",
    "  litopencode extensions install <skill...> | --family <name> | --all [--from <clone>] [--allow-shadow] [--yes]",
    "  litopencode extensions update [<skill...> | --all] [--from <clone>] [--yes]",
    "  litopencode extensions remove <skill...> [--yes]",
    "  litopencode extensions prune-backups [--older-than <days>] [--yes]",
    "  litopencode extensions prune-versions [--yes] [--dry-run]",
    "",
    "Every verb takes --root <OpenCode config folder> (default: $XDG_CONFIG_HOME/opencode or ~/.config/opencode).",
    "Every verb that writes is a dry run until you add --yes. In a terminal, install, update and remove show the plan and",
    "then ask [y/N] (Enter is No); --yes, --dry-run, CI and runs without a terminal never wait. Without --from, the shelf is fetched with git into",
    "the LitOpenCode cache. A replaced folder moves whole into extension-backups beside skills/; nothing is deleted",
    "except by prune-backups --yes.",
    `Skills: ${ids.join(", ")}. Families: ${families.join(", ")}.`
  ].join("\n");
}

function parseExtensionsArgs(argv: readonly string[], env: NodeJS.ProcessEnv): ExtensionsArgs {
  const verb = argv[0];
  if (!extensionVerbs.some((candidate) => candidate === verb)) {
    throw new UsageError(`extensions requires a verb: ${extensionVerbs.join(", ")}`);
  }
  const selected: ExtensionId[] = [];
  let root = defaultRoot(env);
  let yes = false;
  let dryRun = false;
  let json = false;
  let from: string | undefined;
  let allowShadow = false;
  let all = false;
  let olderThanDays: number | undefined;
  const value = (index: number, flag: string): string => {
    const next = argv[index + 1];
    if (next === undefined || next.trim() === "" || next.startsWith("--")) throw new UsageError(`${flag} requires a value`);
    return next;
  };
  for (let index = 1; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--yes") yes = true;
    else if (arg === "--dry-run") dryRun = true;
    else if (arg === "--json" && (verb === "list" || verb === "check")) json = true;
    else if (arg === "--root") root = value(index++, arg);
    else if (arg === "--from" && (verb === "install" || verb === "update")) from = path.resolve(value(index++, arg));
    else if (arg === "--allow-shadow" && verb === "install") allowShadow = true;
    else if (arg === "--all" && (verb === "install" || verb === "update")) all = true;
    else if (arg === "--family" && verb === "install") {
      const name = value(index++, arg);
      if (!families.includes(name)) throw new UsageError(`Unknown family: ${name}. Families: ${families.join(", ")}`);
      selected.push(...ids.filter((id) => extensionFamilies[id] === name));
    } else if (arg === "--older-than" && verb === "prune-backups") {
      const days = Number(value(index++, arg));
      if (!Number.isFinite(days) || days < 0) throw new UsageError("--older-than requires a number of days");
      olderThanDays = days;
    } else if (!arg.startsWith("-") && (verb === "install" || verb === "update" || verb === "remove")) {
      if (!isExtensionId(arg)) throw new UsageError(`Unknown extension: ${arg}. Extensions: ${ids.join(", ")}`);
      selected.push(arg);
    } else throw new UsageError(`Unknown argument for extensions ${verb}: ${arg}`);
  }
  // update --all means every installed extension, which is what an update with no names does.
  if (all && verb === "install") selected.push(...ids);
  else if (all) selected.length = 0;
  if ((verb === "install" || verb === "remove") && selected.length === 0) {
    throw new UsageError(`extensions ${verb} needs at least one skill${verb === "install" ? ", --family <name> or --all" : ""}`);
  }
  return { verb: verb as ExtensionVerb, ids: [...new Set(selected)], root, yes: yes && !dryRun, dryRun, json, allowShadow, ...(from === undefined ? {} : { from }), ...(olderThanDays === undefined ? {} : { olderThanDays }) };
}

// ---------------------------------------------------------------- reading state

async function readReceipt(folder: string, id: string): Promise<ExtensionReceipt | undefined> {
  const file = path.join(folder, extensionReceiptName);
  const stat = await lstatIfPresent(file);
  if (stat === null || !stat.isFile()) return undefined;
  try {
    const parsed: unknown = JSON.parse(await fs.readFile(file, "utf8"));
    if (typeof parsed !== "object" || parsed === null) return undefined;
    const record = parsed as Record<string, unknown>;
    // A receipt another product wrote does not make the folder ours.
    if (record.id !== id || typeof record.source !== "string" || record.variant !== receiptVariant || typeof record.installed_at !== "string") return undefined;
    return {
      id,
      source: record.source,
      variant: record.variant,
      installed_at: record.installed_at,
      ...(typeof record.sha256 === "string" ? { sha256: record.sha256 } : {})
    };
  } catch {
    return undefined;
  }
}

async function classify(skillsRoot: string, id: ExtensionId, competing: readonly string[]): Promise<ExtensionEntry> {
  const folder = path.join(skillsRoot, id);
  const base = { id, family: extensionFamilies[id], path: folder, competing };
  const stat = await lstatIfPresent(folder);
  if (stat === null) return { ...base, state: "not-installed", pointer: false };
  if (stat.isSymbolicLink()) return { ...base, state: "unsafe", pointer: false, reason: `${folder} is a symbolic link` };
  if (!stat.isDirectory()) return { ...base, state: "user-managed", pointer: false, reason: "not a directory" };
  const receipt = await readReceipt(folder, id);
  if (receipt !== undefined) return { ...base, state: "installed", pointer: false, receipt };
  const entry = path.join(folder, "SKILL.md");
  const entryStat = await lstatIfPresent(entry);
  if (entryStat?.isFile() === true && hasLitOpenCodeGeneratedFileMarker(await fs.readFile(entry, "utf8"))) {
    return { ...base, state: "not-installed", pointer: true };
  }
  return { ...base, state: "user-managed", pointer: false };
}

async function directoryBytes(folder: string): Promise<number> {
  let total = 0;
  for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
    const child = path.join(folder, entry.name);
    if (entry.isDirectory()) total += await directoryBytes(child);
    else total += (await fs.lstat(child)).size;
  }
  return total;
}

type BackupFolder = { readonly path: string; readonly bytes: number; readonly ageDays: number };

async function listBackups(backupsRoot: string): Promise<BackupFolder[]> {
  const stat = await lstatIfPresent(backupsRoot);
  if (stat === null) return [];
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error(`The backup folder is not a plain directory: ${backupsRoot}`);
  const found: BackupFolder[] = [];
  for (const entry of (await fs.readdir(backupsRoot, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    // Only the dated folders this command and the pointer's lines make; anything else there is left alone.
    const match = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)(?:-\d+)?$/u.exec(entry.name);
    if (!entry.isDirectory() || match === null) continue;
    const folder = path.join(backupsRoot, entry.name);
    const made = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6])).getTime();
    found.push({ path: folder, bytes: await directoryBytes(folder), ageDays: (Date.now() - made) / 86_400_000 });
  }
  return found;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function pointerIsStale(entry: ExtensionEntry): Promise<boolean> {
  const skill = litOpenCodeRuntimeSkills.find((candidate) => candidate.id === entry.id);
  if (!entry.pointer || skill === undefined) return false;
  const expected = await nativeSkillContent(await readPackageMetadata(), skill);
  return (await fs.readFile(path.join(entry.path, "SKILL.md"), "utf8")) !== expected;
}

/** The `.<id>.<uuid>.stage` folders placeExtension makes; one survives only when a run was killed mid-copy. */
async function leftoverStages(skillsRoot: string): Promise<string[]> {
  const stat = await lstatIfPresent(skillsRoot);
  if (stat === null || !stat.isDirectory()) return [];
  const pattern = /^\.([a-z0-9-]+)\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.stage$/u;
  return (await fs.readdir(skillsRoot)).filter((name) => pattern.test(name) && isExtensionId(pattern.exec(name)?.[1] ?? "")).sort().map((name) => path.join(skillsRoot, name));
}

/** Read only. What `extensions list` and `check` show, and what doctor and the install notice summarize. */
export async function inspectExtensions(root: string, workDir: string = process.cwd()): Promise<ExtensionsReport> {
  const skillsRoot = await nativeSkillsRoot(root);
  const shadowed = await detectShadowedSkills(ids, skillsRoot, os.homedir(), workDir);
  const extensions: ExtensionEntry[] = [];
  for (const id of ids) {
    const competing = (shadowed.find((entry) => entry.id === id)?.locations ?? []).map((location) => path.join(location.root, id));
    extensions.push(await classify(skillsRoot, id, competing));
  }
  const backupsRoot = path.join(path.resolve(root), extensionBackupsDirectoryName);
  const backups = await listBackups(backupsRoot);
  const needsAction: ExtensionIssue[] = [];
  const notes: ExtensionIssue[] = [];
  for (const entry of extensions) {
    for (const other of entry.competing) {
      needsAction.push({
        id: entry.id,
        problem: `OpenCode also reads a same-name skill at ${other}, so two ${entry.id} skills compete.`,
        fix: `mv "${other}" "${path.join(os.homedir(), `${entry.id}.parked-skill`)}"   (a folder OpenCode does not read; or keep it and ignore this)`
      });
    }
    if (entry.state === "unsafe") needsAction.push({ id: entry.id, problem: `${entry.reason}; LitOpenCode will not write through it.`, fix: `replace the link with a folder, or remove it: ${entry.path}` });
    if (entry.state === "user-managed") {
      needsAction.push({
        id: entry.id,
        problem: `${entry.path} has no receipt, so nothing tracks or updates it.`,
        fix: `litopencode extensions install ${entry.id} --yes   (moves it whole into ${extensionBackupsDirectoryName}/ first)`
      });
    }
    if (entry.state === "installed" && entry.receipt !== undefined && (await lstatIfPresent(entry.receipt.source)) === null) {
      needsAction.push({ id: entry.id, problem: `The receipt's source ${entry.receipt.source} no longer exists.`, fix: `litopencode extensions update ${entry.id} --yes` });
    }
    if (await pointerIsStale(entry)) {
      needsAction.push({ id: entry.id, problem: `The ${entry.id} pointer is from another LitOpenCode version.`, fix: "npm exec --package @litfamily/litopencode@latest -- litopencode install" });
    }
  }
  for (const stage of await leftoverStages(skillsRoot)) {
    needsAction.push({
      problem: `${stage} is a half-made copy left by an interrupted install or update.`,
      fix: `rm -r "${stage}"`
    });
  }
  if (backups.length > 0) {
    const bytes = backups.reduce((sum, backup) => sum + backup.bytes, 0);
    notes.push({ problem: `${backups.length} backup ${backups.length === 1 ? "folder" : "folders"} in ${backupsRoot}, ${formatBytes(bytes)} in all.`, fix: "litopencode extensions prune-backups --older-than 30" });
  }
  if ((await lstatIfPresent(path.join(path.resolve(root), pendingExtensionsNoticeName))) !== null) {
    notes.push({ problem: "The extensions notice is still waiting for the next OpenCode session.", fix: "start OpenCode once; it shows the notice and clears it" });
  }
  return {
    root: path.resolve(root),
    backups: { path: backupsRoot, count: backups.length, bytes: backups.reduce((sum, backup) => sum + backup.bytes, 0) },
    extensions,
    needsAction,
    notes
  };
}

/** The one line doctor prints. */
export function extensionsSummaryLine(report: ExtensionsReport): string {
  const installed = report.extensions.filter((entry) => entry.state === "installed").length;
  const pointers = report.extensions.filter((entry) => entry.pointer).length;
  const look = report.needsAction.length;
  return `EXTENSIONS: ${installed} installed, ${pointers} pointers, ${look} ${look === 1 ? "needs" : "need"} a look (details and fixes: litopencode extensions check)`;
}

// ---------------------------------------------------------------- source

type Source = { readonly variants: string; readonly fetched: boolean; readonly pending?: string; readonly warning?: string };

// The variables `git rev-parse --local-env-vars` lists. Inherited from a git hook or an IDE task they would point
// `git -C <cache>` at the user's own repository, so `reset --hard` would land there.
const gitLocationVariables = [
  "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_CONFIG", "GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT", "GIT_OBJECT_DIRECTORY",
  "GIT_DIR", "GIT_WORK_TREE", "GIT_IMPLICIT_WORK_TREE", "GIT_GRAFT_FILE", "GIT_INDEX_FILE", "GIT_NO_REPLACE_OBJECTS",
  "GIT_REPLACE_REF_BASE", "GIT_PREFIX", "GIT_SHALLOW_FILE", "GIT_COMMON_DIR"
] as const;

function git(args: readonly string[], env: NodeJS.ProcessEnv): void {
  const childEnv: NodeJS.ProcessEnv = { ...env, GIT_TERMINAL_PROMPT: "0" };
  for (const name of gitLocationVariables) delete childEnv[name];
  try {
    execFileSync("git", args, { stdio: ["ignore", "pipe", "pipe"], timeout: 180_000, env: childEnv });
  } catch (error) {
    const code = error instanceof Error && "code" in error ? (error as { code?: unknown }).code : undefined;
    if (code === "ENOENT") throw new Error("git is not installed or not on PATH, so the shelf cannot be fetched. Nothing was installed. Clone wjgoarxiv-skills yourself and pass --from <path to the clone>.");
    const stderr = error instanceof Error && "stderr" in error ? String((error as { stderr?: unknown }).stderr ?? "").trim().split("\n").slice(-2).join(" ") : "";
    throw new Error(`git ${args[0] === "-C" ? args[2] : args[0]} failed${stderr ? `: ${stderr}` : ""}. You may be offline. Nothing was installed. Pass --from <path to a wjgoarxiv-skills clone> to install from a local copy.`);
  }
}

/** Whether the cached shelf already holds every wanted id; an install may go on with it when a fetch is not possible. */
async function holdsAll(variants: string, wanted: readonly string[]): Promise<boolean> {
  for (const id of wanted) if ((await lstatIfPresent(path.join(variants, id, "SKILL.md")))?.isFile() !== true) return false;
  return true;
}

async function resolveSource(args: ExtensionsArgs, env: NodeJS.ProcessEnv, wanted: readonly string[]): Promise<Source> {
  if (args.from !== undefined) {
    const variants = path.join(args.from, ...variantPath);
    const stat = await lstatIfPresent(variants);
    if (stat === null || !stat.isDirectory()) throw new Error(`No variants/litopencode folder in ${args.from}. Pass the root of a wjgoarxiv-skills clone with --from. Nothing was installed.`);
    return { variants, fetched: false };
  }
  const cache = cacheSourceDirectory(env);
  const variants = path.join(cache, ...variantPath);
  const present = (await lstatIfPresent(path.join(cache, ".git"))) !== null;
  // A dry run never fetches: it compares with the cached copy, or says the comparison waits for the fetch.
  if (!args.yes) {
    return present
      ? { variants, fetched: false, pending: `Compared with the cached copy in ${cache}. --yes fetches the shelf first, so the result may differ.` }
      : { variants, fetched: false, pending: `No cached copy yet. --yes fetches the shelf with git from ${extensionsShelfUrl} into ${cache} (only variants/litopencode) and compares after the fetch.` };
  }
  if (!present) {
    await fs.mkdir(path.dirname(cache), { recursive: true });
    const temp = `${cache}.${process.pid}.${randomUUID()}.tmp`;
    try {
      git(["clone", "--depth", "1", "--filter=blob:none", "--sparse", `${extensionsShelfUrl}.git`, temp], env);
      git(["-C", temp, "sparse-checkout", "set", variantPath.join("/")], env);
      await fs.rename(temp, cache);
    } finally {
      await fs.rm(temp, { recursive: true, force: true });
    }
  } else {
    // A real run fetches first, so a cache from before the newest editions never hides them. An install that cannot
    // fetch goes on with the cache only when the cache already holds every id asked for.
    try {
      git(["-C", cache, "fetch", "--depth", "1", "origin", "HEAD"], env);
      git(["-C", cache, "reset", "--hard", "FETCH_HEAD"], env);
    } catch (error) {
      if (args.verb !== "install" || !(await holdsAll(variants, wanted))) throw error;
      return { variants, fetched: false, warning: "Could not fetch the shelf; used the cached copy, which has every skill asked for." };
    }
  }
  const stat = await lstatIfPresent(variants);
  if (stat === null || !stat.isDirectory()) throw new Error(`The fetched shelf in ${cache} has no variants/litopencode folder. Nothing was installed.`);
  return { variants, fetched: true };
}

/** sha256 over the sorted file list and each file's bytes, leaving out the receipt and Python bytecode. */
async function treeHash(folder: string): Promise<string> {
  const inventory = await inventoryTree(folder);
  if (inventory.unsafe.length > 0) throw new Error(`${folder} holds a symbolic link or special file: ${inventory.unsafe.join(", ")}`);
  const hash = createHash("sha256");
  for (const file of inventory.files) {
    if (file === extensionReceiptName || (file.split("/").includes("__pycache__") && file.endsWith(".pyc"))) continue;
    hash.update(`${file}\0${createHash("sha256").update(await fs.readFile(path.join(folder, file))).digest("hex")}\n`);
  }
  return hash.digest("hex");
}

// ---------------------------------------------------------------- writing

/** A whole-folder move. rename cannot cross volumes, so a skills folder linked to another disk gets a plain reason. */
async function moveWhole(from: string, to: string): Promise<void> {
  try {
    await fs.rename(from, to);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EXDEV") {
      throw new Error(`Cannot move ${from} to ${to}: they are on different volumes (the skills folder or extension-backups is probably a link to another disk). Nothing was moved. Keep both on one volume, or pass --root <folder> on that volume.`);
    }
    throw error;
  }
}

function localStamp(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

/** One dated folder per run under extension-backups, made on first use; a second run in the same second gets -2. */
function backupFolderFor(root: string): { readonly preview: string; readonly get: () => Promise<string> } {
  const parent = path.join(path.resolve(root), extensionBackupsDirectoryName);
  const stamp = localStamp(new Date());
  let made: string | undefined;
  return {
    preview: path.join(parent, stamp),
    get: async () => {
      if (made !== undefined) return made;
      const parentStat = await lstatIfPresent(parent);
      if (parentStat?.isSymbolicLink() === true) throw new Error(`The backup folder is a symbolic link: ${parent}`);
      await fs.mkdir(parent, { recursive: true, mode: 0o700 });
      for (let attempt = 1; ; attempt += 1) {
        const candidate = path.join(parent, attempt === 1 ? stamp : `${stamp}-${attempt}`);
        try {
          await fs.mkdir(candidate, { mode: 0o700 });
          made = candidate;
          return candidate;
        } catch (error) {
          if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
        }
      }
    }
  };
}

async function copyTree(source: string, destination: string): Promise<void> {
  const inventory = await inventoryTree(source);
  await fs.mkdir(destination, { recursive: false });
  for (const directory of inventory.directories) await fs.mkdir(path.join(destination, directory), { recursive: true });
  for (const file of inventory.files) {
    const target = path.join(destination, file);
    assertContained(destination, target, "Extension copy");
    await fs.copyFile(path.join(source, file), target, fs.constants.COPYFILE_EXCL);
  }
}

/** Same content from a different clone: rewrite only the receipt's source, through a temp file renamed over it. */
async function rewriteReceiptSource(folder: string, source: string): Promise<void> {
  const file = path.join(folder, extensionReceiptName);
  // Start from the file as written so fields this version does not know survive the rewrite.
  const raw = JSON.parse(await fs.readFile(file, "utf8")) as Record<string, unknown>;
  const temp = path.join(folder, `.${extensionReceiptName}.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temp, `${JSON.stringify({ ...raw, source })}\n`, { flag: "wx" });
    await fs.rename(temp, file);
  } finally {
    await fs.rm(temp, { force: true });
  }
}

/** Copies into a stage beside the target, moves any existing folder whole into the backup, then swaps the stage in. */
async function placeExtension(skillsRoot: string, entry: ExtensionEntry, source: string, sourceHash: string, backup: ReturnType<typeof backupFolderFor>): Promise<string | undefined> {
  await fs.mkdir(skillsRoot, { recursive: true });
  const stage = path.join(skillsRoot, `.${entry.id}.${randomUUID()}.stage`);
  let movedTo: string | undefined;
  try {
    await copyTree(source, stage);
    const receipt: ExtensionReceipt = {
      id: entry.id,
      source,
      variant: receiptVariant,
      installed_at: new Date().toISOString().replace(/\.\d{3}Z$/u, "Z"),
      sha256: sourceHash
    };
    await fs.writeFile(path.join(stage, extensionReceiptName), `${JSON.stringify(receipt)}\n`, { flag: "wx" });
    if ((await treeHash(stage)) !== sourceHash) throw new Error(`The copy of ${entry.id} does not match its source; nothing was replaced`);
    const current = await lstatIfPresent(entry.path);
    if (current?.isSymbolicLink() === true) throw new Error(`${entry.path} is a symbolic link; nothing was replaced`);
    if (current !== null) {
      movedTo = path.join(await backup.get(), entry.id);
      await moveWhole(entry.path, movedTo);
    }
    try {
      await moveWhole(stage, entry.path);
    } catch (error) {
      if (movedTo !== undefined) await fs.rename(movedTo, entry.path);
      throw error;
    }
    return movedTo;
  } finally {
    await fs.rm(stage, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- verbs

function header(verb: string, yes: boolean, asking = false): string {
  return `LitOpenCode extensions · ${verb}${yes || asking ? "" : " (dry run: nothing changes until you add --yes)"}`;
}

/** What a verb found: whether it has anything to write, so the terminal knows there is something to ask about. */
type Consent = { readonly asking: boolean; actionable: boolean };

function renderList(report: ExtensionsReport): string {
  const lines = [`LitOpenCode extensions in ${path.join(report.root, "skills")}`, ""];
  for (const entry of report.extensions) {
    const state = entry.state === "installed" && entry.receipt !== undefined
      ? `installed (variant ${entry.receipt.variant}, ${entry.receipt.installed_at}, from ${entry.receipt.source})`
      : entry.state === "not-installed"
        ? (entry.pointer ? "not installed (pointer)" : "not installed")
        : entry.state === "user-managed" ? `user-managed (no receipt: ${entry.path})` : `unsafe (${entry.reason ?? entry.path})`;
    lines.push(`  ${entry.id.padEnd(30)} ${entry.family.padEnd(13)} ${state}`);
    for (const other of entry.competing) lines.push(`  ${"".padEnd(30)} ${"".padEnd(13)} competing: ${other}`);
  }
  lines.push("", "Install one: litopencode extensions install <skill> --yes");
  return lines.join("\n");
}

function renderCheck(report: ExtensionsReport): string {
  const lines = [header("check", true), ""];
  if (report.needsAction.length === 0) lines.push("Nothing needs action.");
  else {
    lines.push(`${report.needsAction.length} ${report.needsAction.length === 1 ? "thing needs" : "things need"} action:`);
    for (const issue of report.needsAction) lines.push(`  - ${issue.id === undefined ? "" : `${issue.id}: `}${issue.problem}`, `    fix: ${issue.fix}`);
  }
  for (const note of report.notes) lines.push(`  · ${note.problem}`, `    ${note.fix}`);
  return lines.join("\n");
}

async function runInstallOrUpdate(args: ExtensionsArgs, env: NodeJS.ProcessEnv, workDir: string, consent: Consent = { asking: false, actionable: false }): Promise<CliResult> {
  const update = args.verb === "update";
  const report = await inspectExtensions(args.root, workDir);
  const skillsRoot = await nativeSkillsRoot(args.root);
  const chosen = update && args.ids.length === 0
    ? report.extensions.filter((entry) => entry.state === "installed")
    : args.ids.map((id) => report.extensions.find((entry) => entry.id === id)).filter((entry): entry is ExtensionEntry => entry !== undefined);
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const entry of chosen) {
    if (entry.state === "unsafe") errors.push(`${entry.id}: ${entry.reason ?? entry.path} is a symbolic link; LitOpenCode will not write through it.`);
    if (update && entry.state !== "installed") errors.push(`${entry.id}: not installed with a receipt; use litopencode extensions install ${entry.id}.`);
    for (const other of entry.competing) {
      const line = `${entry.id}: OpenCode also reads a same-name skill at ${other}. LitOpenCode never touches it.`;
      if (update || args.allowShadow) warnings.push(`warning: ${line}`);
      else errors.push(`${line} Move it out of the way, or pass --allow-shadow to install beside it.`);
    }
  }
  if (errors.length > 0) return { exitCode: 1, stderr: [...errors, "Nothing was installed."].join("\n") };
  const source = await resolveSource(args, env, chosen.map((entry) => entry.id));

  type Plan = { entry: ExtensionEntry; from: string; hash?: string; action: "install" | "current" | "update" | "after-fetch" | "not-cached" };
  const plans: Plan[] = [];
  if (source.pending === undefined || (await lstatIfPresent(source.variants)) !== null) {
    for (const entry of chosen) {
      const from = path.join(source.variants, entry.id);
      const stat = await lstatIfPresent(from);
      if (stat === null || !stat.isDirectory() || (await lstatIfPresent(path.join(from, "SKILL.md")))?.isFile() !== true) {
        // A dry run compares with a cache that may be older than the shelf; what it lacks is the fetch's to find.
        if (source.pending !== undefined) {
          plans.push({ entry, from, action: "not-cached" });
          continue;
        }
        errors.push(`${entry.id}: the shelf has no ${path.join(...variantPath, entry.id)}/SKILL.md under ${path.dirname(path.dirname(source.variants))}.`);
        continue;
      }
      const hash = await treeHash(from);
      const installedHash = entry.state === "installed" ? entry.receipt?.sha256 ?? await treeHash(entry.path) : undefined;
      // Content decides: the same tree hash is current even when it now comes from another clone.
      const same = installedHash === hash;
      plans.push({ entry, from, hash, action: same ? "current" : entry.state === "installed" ? "update" : "install" });
    }
  } else {
    for (const entry of chosen) plans.push({ entry, from: path.join(source.variants, entry.id), action: entry.state === "installed" ? "after-fetch" : "install" });
  }
  if (errors.length > 0) return { exitCode: 1, stderr: [...errors, "Nothing was installed."].join("\n") };

  const backup = backupFolderFor(args.root);
  const lines = [header(args.verb, args.yes, consent.asking), `Source: ${source.variants}`, ...(source.pending === undefined ? [] : [source.pending]), ...(source.warning === undefined ? [] : [source.warning]), ...warnings, ""];
  if (plans.length === 0) lines.push(update ? "No extension is installed with a receipt, so there is nothing to update." : "Nothing selected.");
  let changed = 0;
  const placed: string[] = [];
  for (const plan of plans) {
    const { entry } = plan;
    if (plan.action === "current") {
      if (entry.receipt === undefined || entry.receipt.source === plan.from) {
        lines.push(`${entry.id}: current`);
      } else if (!args.yes) {
        lines.push(`${entry.id}: current (would record ${plan.from} as the source in ${extensionReceiptName})`);
      } else {
        await rewriteReceiptSource(entry.path, plan.from);
        lines.push(`${entry.id}: current (the receipt now names ${plan.from} as the source)`);
      }
      continue;
    }
    if (plan.action === "not-cached") {
      lines.push(`${entry.id}: ${entry.state === "installed" ? "installed; " : ""}not in the cached copy; --yes fetches the shelf first and ${entry.state === "installed" ? "compares" : "installs"} then`);
      continue;
    }
    if (plan.action === "after-fetch") {
      lines.push(`${entry.id}: installed; compared with the shelf after the fetch`);
      continue;
    }
    const verbWord = plan.action === "update" ? "update" : "install";
    if (!args.yes || plan.hash === undefined) {
      const aside = entry.state === "not-installed" && !entry.pointer
        ? ""
        : `move ${entry.path} whole to ${path.join(backup.preview, entry.id)}, then `;
      lines.push(`${entry.id}: would ${verbWord}: ${aside}copy ${plan.from} in and write ${extensionReceiptName}`);
      continue;
    }
    const movedTo = await placeExtension(skillsRoot, entry, plan.from, plan.hash, backup);
    changed += 1;
    placed.push(path.join(entry.path, "SKILL.md"));
    lines.push(`${entry.id}: ${plan.action === "update" ? "updated" : "installed"} from ${plan.from}${movedTo === undefined ? "" : `; the folder that was there is in ${movedTo}`}`);
  }
  if (changed > 0) lines.push("", "Start a new OpenCode session to load the change. litopencode install leaves these folders alone.", `To use it in this session, read: ${placed.join(", ")}`);
  const actionable = plans.some((plan) => plan.action !== "current" || (plan.entry.receipt !== undefined && plan.entry.receipt.source !== plan.from));
  consent.actionable = !args.yes && actionable;
  if (!args.yes && actionable && !consent.asking) lines.push("", `Run again with --yes to do it.`);
  return { exitCode: 0, stdout: lines.join("\n") };
}

async function runRemove(args: ExtensionsArgs, workDir: string, consent: Consent = { asking: false, actionable: false }): Promise<CliResult> {
  const report = await inspectExtensions(args.root, workDir);
  const chosen = args.ids.map((id) => report.extensions.find((entry) => entry.id === id)).filter((entry): entry is ExtensionEntry => entry !== undefined);
  const refused = chosen.filter((entry) => entry.state === "user-managed" || entry.state === "unsafe");
  if (refused.length > 0) {
    return {
      exitCode: 1,
      stderr: [
        ...refused.map((entry) => `${entry.id}: ${entry.path} has no LitOpenCode receipt, so it is yours and stays where it is.`),
        "Nothing was removed."
      ].join("\n")
    };
  }
  const backup = backupFolderFor(args.root);
  const lines = [header("remove", args.yes, consent.asking), ""];
  let removed = 0;
  for (const entry of chosen) {
    if (entry.state !== "installed") {
      lines.push(`${entry.id}: not installed; nothing to remove`);
      continue;
    }
    if (!args.yes) {
      lines.push(`${entry.id}: would move ${entry.path} whole to ${path.join(backup.preview, entry.id)}`);
      continue;
    }
    const movedTo = path.join(await backup.get(), entry.id);
    await moveWhole(entry.path, movedTo);
    removed += 1;
    lines.push(`${entry.id}: moved to ${movedTo}`);
  }
  const pointed = chosen.some((entry) => entry.state === "installed" && Object.hasOwn(movedSkillFamilies, entry.id));
  if (removed > 0) lines.push("", pointed ? "Run litopencode install to bring the pointers back, then start a new OpenCode session." : "Start a new OpenCode session so it no longer loads.");
  consent.actionable = !args.yes && chosen.some((entry) => entry.state === "installed");
  if (consent.actionable && !consent.asking) lines.push("", "Run again with --yes to do it.");
  return { exitCode: 0, stdout: lines.join("\n") };
}

async function runPrune(args: ExtensionsArgs): Promise<CliResult> {
  const backupsRoot = path.join(path.resolve(args.root), extensionBackupsDirectoryName);
  const all = await listBackups(backupsRoot);
  const chosen = args.olderThanDays === undefined ? all : all.filter((backup) => backup.ageDays > (args.olderThanDays ?? 0));
  const lines = [header("prune-backups", args.yes), `Backups: ${backupsRoot}`, ""];
  if (chosen.length === 0) lines.push(all.length === 0 ? "There are no backups." : "No backup is old enough.");
  for (const backup of chosen) {
    if (args.yes) {
      assertContained(backupsRoot, backup.path, "Backup");
      const stat = await fs.lstat(backup.path);
      if (stat.isSymbolicLink() || !stat.isDirectory() || path.dirname(backup.path) !== backupsRoot) throw new Error(`Refusing to delete ${backup.path}`);
      await fs.rm(backup.path, { recursive: true });
    }
    lines.push(`${args.yes ? "deleted" : "would delete"} ${backup.path}  ${formatBytes(backup.bytes)}, ${Math.floor(backup.ageDays)} days old`);
  }
  const total = chosen.reduce((sum, backup) => sum + backup.bytes, 0);
  if (chosen.length > 0) lines.push("", `${args.yes ? "Freed" : "Would free"} ${formatBytes(total)}.${args.yes ? "" : " Run again with --yes to delete."}`);
  return { exitCode: 0, stdout: lines.join("\n") };
}

async function readActiveVersion(root: string, id: string): Promise<string | undefined> {
  const file = path.join(path.resolve(root), "skills", id, extensionReceiptName);
  const stat = await lstatIfPresent(file);
  if (stat === null || !stat.isFile()) return undefined;
  try {
    const parsed = JSON.parse(await fs.readFile(file, "utf8")) as Record<string, unknown>;
    return typeof parsed.version === "string" && parsed.version.trim().length > 0 ? parsed.version.trim() : undefined;
  } catch {
    return undefined;
  }
}

async function runPruneVersions(args: ExtensionsArgs): Promise<CliResult> {
  const versionsRoot = path.join(path.resolve(args.root), extensionVersionsDirectoryName);
  const lines = [header("prune-versions", args.yes), `Cached versions: ${versionsRoot}`, ""];
  const rootStat = await lstatIfPresent(versionsRoot);
  if (rootStat === null) {
    lines.push("LitOpenCode keeps one active copy per extension under skills/; nothing to prune.");
    return { exitCode: 0, stdout: lines.join("\n") };
  }
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    lines.push(`skipped ${versionsRoot} (symlink or not a directory); nothing to prune.`);
    return { exitCode: 0, stdout: lines.join("\n") };
  }

  let candidates = 0;
  let skippedSymlinks = 0;
  const skillEntries = await fs.readdir(versionsRoot);
  for (const skillId of skillEntries.sort()) {
    const skillCacheDir = path.join(versionsRoot, skillId);
    const skillStat = await lstatIfPresent(skillCacheDir);
    if (skillStat === null) continue;
    if (skillStat.isSymbolicLink() || !skillStat.isDirectory()) {
      skippedSymlinks += 1;
      lines.push(`skipped ${skillCacheDir} (symlink or not a directory)`);
      continue;
    }
    const activeVersion = await readActiveVersion(args.root, skillId);
    const versionNames = (await fs.readdir(skillCacheDir)).sort();
    const regularDirs: { readonly name: string; readonly full: string }[] = [];
    for (const ver of versionNames) {
      const full = path.join(skillCacheDir, ver);
      const st = await lstatIfPresent(full);
      if (st === null) continue;
      if (st.isSymbolicLink() || !st.isDirectory()) {
        skippedSymlinks += 1;
        lines.push(`skipped ${skillId}/${ver} (symlink; never followed)`);
        continue;
      }
      regularDirs.push({ name: ver, full });
    }
    const keepName = activeVersion ?? (regularDirs.length > 0 ? regularDirs[regularDirs.length - 1].name : undefined);
    for (const entry of regularDirs) {
      if (entry.name === keepName) continue;
      candidates += 1;
      if (args.yes) {
        assertContained(versionsRoot, entry.full, "Cached extension version");
        const st = await fs.lstat(entry.full);
        if (st.isSymbolicLink() || !st.isDirectory()) {
          skippedSymlinks += 1;
          lines.push(`skipped ${skillId}/${entry.name} (symlink; never followed)`);
          continue;
        }
        await fs.rm(entry.full, { recursive: true });
      }
      lines.push(`${args.yes ? "deleted" : "would delete"} ${skillId}/${entry.name} (${entry.full})`);
    }
  }

  if (candidates === 0 && skippedSymlinks === 0) {
    lines.push("No old cached versions found; nothing to prune.");
  } else if (candidates > 0 && !args.yes) {
    lines.push("", "Run again with --yes to delete.");
  }
  return { exitCode: 0, stdout: lines.join("\n") };
}

/**
 * In a terminal, a verb that would write shows its plan and asks one y/N instead of ending on "run again with --yes".
 * Only an explicit yes runs the plan again with --yes; Enter, end of input and any other answer leave everything as it
 * was. --yes, --dry-run, --json, CI and any run without a terminal (`io` absent or not interactive) never wait.
 */
async function withConsent(args: ExtensionsArgs, io: ExtensionsIo | undefined, run: (args: ExtensionsArgs, consent: Consent) => Promise<CliResult>): Promise<CliResult> {
  if (io?.interactive !== true || args.yes || args.dryRun) return run(args, { asking: false, actionable: false });
  const consent: Consent = { asking: true, actionable: false };
  const plan = await run(args, consent);
  if (plan.exitCode !== 0 || !consent.actionable) return plan;
  const word = args.verb === "update" ? "Update" : args.verb === "remove" ? "Remove" : "Install";
  if (!(await io.ask(plan.stdout ?? "", `${word} now? [y/N] `))) {
    return { exitCode: 0, stdout: `Nothing was ${args.verb === "remove" ? "removed" : args.verb === "update" ? "updated" : "installed"}. To do it later without this question, run the command again with --yes.` };
  }
  return run({ ...args, yes: true }, { asking: false, actionable: false });
}

export async function runExtensionsCommand(argv: readonly string[], env: NodeJS.ProcessEnv = process.env, workDir: string = process.cwd(), io?: ExtensionsIo): Promise<CliResult> {
  if (argv.length === 0 || argv[0] === "--help" || argv[0] === "-h" || argv[0] === "help") return { exitCode: 0, stdout: extensionsUsage() };
  let args: ExtensionsArgs;
  try {
    args = parseExtensionsArgs(argv, env);
  } catch (error) {
    if (error instanceof UsageError) return { exitCode: 2, stderr: `${error.message}\n\n${extensionsUsage()}` };
    throw error;
  }
  try {
    if (args.verb === "list" || args.verb === "check") {
      const report = await inspectExtensions(args.root, workDir);
      const exitCode = args.verb === "check" && report.needsAction.length > 0 ? 1 : 0;
      if (args.json) return { exitCode, stdout: JSON.stringify(report, null, 2) };
      return { exitCode, stdout: args.verb === "list" ? renderList(report) : renderCheck(report) };
    }
    if (args.verb === "install" || args.verb === "update") return await withConsent(args, io, (next, consent) => runInstallOrUpdate(next, env, workDir, consent));
    if (args.verb === "remove") return await withConsent(args, io, (next, consent) => runRemove(next, workDir, consent));
    if (args.verb === "prune-versions") return await runPruneVersions(args);
    return await runPrune(args);
  } catch (error) {
    return { exitCode: 1, stderr: error instanceof Error ? error.message : String(error) };
  }
}
