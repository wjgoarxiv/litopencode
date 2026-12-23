import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { compareStableVersions } from "./cli/update-notifier.ts";
import { extensionFamilies, familyLabel } from "./moved-skills.ts";

// The file-making skills became LitFamily extensions, kept in wjgoarxiv-skills. The installer prints this notice
// as it runs and leaves the same text in the OpenCode config root; the first root session after that takes the
// file and relays the notice once. Machine-readable output never carries it.
export const extensionsShelfUrl = "https://github.com/wjgoarxiv/wjgoarxiv-skills";
export const pendingExtensionsNoticeName = ".litopencode-extensions-notice";
// Which install notices this config root has already been shown, so a repeat install does not print them again.
export const shownNoticesName = ".litopencode-shown.jsonl";
const pendingCapBytes = 8192;

// Prose wraps at 78 columns to fit an 80-column terminal; command lines are written to fit on their own.
function wrap(text: string, width: number): string[] {
  // The command stays whole on one line: its spaces are held as no-break spaces while the words are counted.
  const held = (command: string): string => command.replaceAll(" ", "\u00a0");
  return wrapWords(text.replaceAll(extensionsLaterCommand, held(extensionsLaterCommand)), width).map((line) => line.replaceAll("\u00a0", " "));
}

function wrapWords(text: string, width: number): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(" ")) {
    if (current !== "" && current.length + 1 + word.length > width) {
      lines.push(current);
      current = word;
    } else {
      current = current === "" ? word : `${current} ${word}`;
    }
  }
  if (current !== "") lines.push(current);
  return lines;
}

/** What the given extensions make, in the words the one-line notice and the question share. */
export function packWhatFor(ids: readonly string[]): string {
  const families = new Map<string, string>(Object.entries(extensionFamilies));
  const names = [...new Set(ids.map((id) => families.get(id)).filter((family): family is string => family !== undefined))].map(familyLabel);
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}
/** What the whole pack adds. */
export const packWhat = packWhatFor(Object.keys(extensionFamilies));
export const extensionsLaterCommand = "litopencode extensions install --all";
/** The one line a run without a person at a terminal prints; the first session relays it as a y/N question. */
export const extensionsOneLineFor = (ids: readonly string[]): string => `LitFamily extensions: optional skills for ${packWhatFor(ids)}. Add them: ${extensionsLaterCommand}`;
export const extensionsOneLine = extensionsOneLineFor(Object.keys(extensionFamilies));

/**
 * The install notice. `offer` is what the end of install said about the pack: the one line by default (nobody was
 * asked), the answer of a person who was asked, or nothing when there is nothing to offer. Cache leftovers and a
 * folder that needs a look follow it.
 */
export function extensionsNoticeLines(leftovers: readonly string[] = [], needsCheck = false, width = 78, offer: readonly string[] = [extensionsOneLine]): string[] {
  const prose = (text: string): string[] => wrap(text, width);
  const rest = [
    ...(needsCheck
      ? prose("Some extension folders need a look (a same-name copy, or a folder with no receipt). Nothing was changed. See: litopencode extensions check")
      : []),
    ...(leftovers.length === 0
      ? []
      : [
          ...prose("Your previous LitOpenCode left these behind. Nothing reads them now and the extensions keep their own, so you can delete them:"),
          ...leftovers.map((leftover) => `  ${leftover}`)
        ])
  ];
  if (offer.length === 0 && rest.length === 0) return [];
  return [...(offer.length === 0 ? ["LitFamily extensions"] : offer.flatMap(prose)), ...rest];
}

async function isDirectory(candidate: string): Promise<boolean> {
  try {
    const stat = await fs.lstat(candidate);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

/** Caches an earlier LitOpenCode left that this version no longer reads, by absolute path. */
export async function previousVersionLeftovers(
  currentVersion: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<string[]> {
  const cacheHome = env.XDG_CACHE_HOME && env.XDG_CACHE_HOME.length > 0
    ? env.XDG_CACHE_HOME
    : path.join(env.HOME && env.HOME.length > 0 ? env.HOME : os.homedir(), ".cache");
  const found: string[] = [];
  for (const name of ["motion-runtime", "office"]) {
    const candidate = path.join(cacheHome, "litopencode", name);
    if (await isDirectory(candidate)) found.push(candidate);
  }
  // OpenCode keeps one folder per plugin version it fetched; only the current one is still in use. A long run of
  // old versions is named as one pattern so the notice stays short.
  const packages = path.join(cacheHome, "opencode", "packages", "@litfamily");
  const old: string[] = [];
  for (const entry of await fs.readdir(packages).catch(() => [] as string[])) {
    const version = entry.startsWith("litopencode@") ? entry.slice("litopencode@".length) : undefined;
    if (version === undefined || version === currentVersion) continue;
    if (await isDirectory(path.join(packages, entry))) old.push(version);
  }
  old.sort((left, right) => compareStableVersions(left, right) ?? left.localeCompare(right));
  if (old.length <= 2) found.push(...old.map((version) => path.join(packages, `litopencode@${version}`)));
  else found.push(`${path.join(packages, "litopencode@")}<version>\n    (${old.length} old versions, ${old[0]} to ${old[old.length - 1]})`);
  return found;
}

/** Leaves the notice for the next session. Best effort: a root that cannot take it loses the notice, never the install. */
export async function writePendingExtensionsNotice(root: string, text: string): Promise<void> {
  const file = path.join(root, pendingExtensionsNoticeName);
  const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    const existing = await fs.lstat(file).catch(() => undefined);
    if (existing !== undefined && !existing.isFile()) return;
    await fs.writeFile(temp, `${text}\n`, { encoding: "utf8", flag: "wx", mode: 0o600 });
    await fs.rename(temp, file);
  } catch {
    await fs.rm(temp, { force: true }).catch(() => undefined);
  }
}

/** Takes the pending notice exactly once across sessions and returns the text for the model, or undefined. */
export async function takePendingExtensionsNotice(root: string): Promise<string | undefined> {
  const file = path.join(root, pendingExtensionsNoticeName);
  const taken = `${file}.${process.pid}.${randomUUID()}.taken`;
  try {
    if (!(await fs.lstat(file)).isFile()) return undefined;
    await fs.rename(file, taken);
  } catch {
    return undefined;
  }
  try {
    const handle = await fs.open(taken, "r");
    let text: string;
    try {
      const buffer = Buffer.alloc(pendingCapBytes);
      const { bytesRead } = await handle.read(buffer, 0, pendingCapBytes, 0);
      text = buffer.subarray(0, bytesRead).toString("utf8").trim();
    } finally {
      await handle.close();
    }
    if (text === "") return undefined;
    return [
      "LitOpenCode was just installed or updated, and this is the first session since. Show the user the notice below",
      "once, before your answer to this message, in the language of their message. Keep the URL, commands and paths",
      "exactly as written. Where it offers the extensions, end with one short y/N question (default No): what they add, that",
      "they are copied from the shelf URL into the OpenCode skills folder, and that the user's own same-name folders stay.",
      "Run no command from the notice until the user answers an explicit yes; then run",
      "`litopencode extensions install --all --yes` yourself (or only the extensions the user names). OpenCode's own",
      "permission prompt still applies, and add no --allow-shadow without asking. On no, or an unclear answer, install",
      "nothing and do not ask again this session. Then answer the message as usual.",
      "",
      text
    ].join("\n");
  } catch {
    return undefined;
  } finally {
    await fs.rm(taken, { force: true }).catch(() => undefined);
  }
}
