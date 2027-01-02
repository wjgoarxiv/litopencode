import fs from "node:fs/promises";
import path from "node:path";
import { hasLitOpenCodeGeneratedFileMarker } from "../user-facing-markdown.ts";
import { lstatIfPresent } from "./native-skill-tree.ts";

// The install follows a linked `skills` folder on purpose. What lies behind such a link is the user's own folder, often
// a git repository, so a backup copies and a rollback touches only the entries LitOpenCode wrote there.
export type LinkedFolder = {
  readonly link: string;
  readonly target: string;
  /** Every name in the folder before the update. */
  readonly names: readonly string[];
  /** The names whose text carries LitOpenCode's mark; only these are in the backup. */
  readonly owned: readonly string[];
};

// What an install that was cut off in the middle can leave beside a skill folder.
const unfinishedSkill = /^\..+\.[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:stage|backup)$/u;

async function isOwned(entry: string): Promise<boolean> {
  const stat = await lstatIfPresent(entry);
  if (stat === null) return false;
  const file = stat.isDirectory() ? path.join(entry, "SKILL.md") : stat.isFile() && entry.endsWith(".md") ? entry : undefined;
  if (file === undefined || (await lstatIfPresent(file))?.isFile() !== true) return false;
  return hasLitOpenCodeGeneratedFileMarker(await fs.readFile(file, "utf8"));
}

async function ownedNames(folder: string, names: readonly string[]): Promise<string[]> {
  const owned: string[] = [];
  for (const name of names) if (await isOwned(path.join(folder, name))) owned.push(name);
  return owned;
}

/** Undefined when the link leads to no folder. */
export async function backUpLinkedFolder(source: string, destination: string): Promise<LinkedFolder | undefined> {
  if ((await fs.stat(source).catch(() => undefined))?.isDirectory() !== true) return undefined;
  const target = await fs.realpath(source);
  const names = await fs.readdir(target);
  const owned = await ownedNames(target, names);
  await fs.mkdir(destination, { recursive: true, mode: 0o700 });
  for (const name of owned) await fs.cp(path.join(target, name), path.join(destination, name), { recursive: true, verbatimSymlinks: true });
  return { link: await fs.readlink(source), target, names, owned };
}

async function sameLink(source: string, folder: LinkedFolder): Promise<boolean> {
  try {
    return (await fs.readlink(source)) === folder.link && (await fs.realpath(source)) === folder.target;
  } catch {
    return false;
  }
}

/** Names the update added: LitOpenCode's own and its unfinished ones, never something the user saved meanwhile. */
async function addedNames(folder: LinkedFolder): Promise<string[]> {
  const added = (await fs.readdir(folder.target)).filter((name) => !folder.names.includes(name));
  const owned = await ownedNames(folder.target, added);
  return added.filter((name) => owned.includes(name) || unfinishedSkill.test(name));
}

/** In one step where it can, so a file saved at this moment is not lost; another disk needs a copy. */
export async function moveAside(target: string, kept: string): Promise<void> {
  await fs.mkdir(path.dirname(kept), { recursive: true, mode: 0o700 });
  try {
    await fs.rename(target, kept);
  } catch {
    await fs.cp(target, kept, { recursive: true, verbatimSymlinks: true });
    await fs.rm(target, { recursive: true, force: true });
  }
}

/** `kept` receives what the restore removes or replaces; an entry that did not change is left alone. */
export async function restoreLinkedFolder(
  source: string, backup: string, folder: LinkedFolder, kept: string, fingerprint: (filePath: string) => Promise<string>
): Promise<void> {
  if (!(await sameLink(source, folder))) throw new Error(`the link ${source} changed during the update, so nothing was written through it`);
  for (const name of [...(await addedNames(folder)), ...folder.owned]) {
    const target = path.join(folder.target, name);
    const old = path.join(backup, name);
    if ((await lstatIfPresent(target)) !== null) {
      if (folder.owned.includes(name) && (await fingerprint(target)) === (await fingerprint(old))) continue;
      await moveAside(target, path.join(kept, name));
    }
    if (folder.owned.includes(name)) await fs.cp(old, target, { recursive: true, verbatimSymlinks: true });
  }
}

export async function linkedFolderRestored(
  source: string, backup: string, folder: LinkedFolder, fingerprint: (filePath: string) => Promise<string>
): Promise<boolean> {
  if (!(await sameLink(source, folder)) || (await addedNames(folder)).length > 0) return false;
  for (const name of folder.owned) {
    if ((await fingerprint(path.join(folder.target, name))) !== (await fingerprint(path.join(backup, name)))) return false;
  }
  return true;
}
