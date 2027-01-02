// C13: `litopencode update [--dry-run] [--no-auto-update] [--root <dir>]` and
// one-command `litopencode uninstall [--dry-run] [--root <dir>]` that restores user files.
import fs from "node:fs/promises";
import path from "node:path";
import { litOpenCodeRuntimeSkills, litOpenCodeStaticOnlySkills } from "../skills.ts";
import { defaultOpenCodeConfigRoot } from "../state.ts";
import { hasLitOpenCodeGeneratedFileMarker } from "../user-facing-markdown.ts";
import { agentFileBody, agentFileLine, applyAgentFile, globalAgentFilePath } from "./agent-file.ts";
import { autoUpdatePackageName, runAutoUpdate, type AutoUpdateRunResult } from "./auto-update.ts";
import type { ExtensionsIo } from "./extensions-consent.ts";
import { offerExtensionsPack, plainOfferIo } from "./extensions-offer.ts";
import { iconFontLine, installIconFont, removeIconFont, type IconFontInput } from "./icon-font.ts";
import { renderOpenCodeConfig, writeTextAtomically } from "./install-config.ts";
import { isRecord, readPackageMetadata, readTextIfPresent } from "./json.ts";
import { parseJsonc } from "./jsonc.ts";
import { isLitOpenCodeEntry, pluginEntryId } from "./plugin-mutation.ts";
import { offerTernList, removeTernList, ternOfferIo } from "./tern-list.ts";
import { removeTuiEntries, tuiBackupSuffix } from "./tui-config.ts";
import type { CliResult } from "./types.ts";
import { compareStableVersions, parseStableVersion, requestRegistryLatestVersion } from "./update-notifier.ts";

export type UpdateCommandDeps = {
  readonly currentVersion?: string;
  readonly fetchLatestVersion?: () => Promise<string>;
  readonly runUpdate?: typeof runAutoUpdate;
  /** A person at a terminal: after a finished update the extension pack is offered with one y/N. Absent, nothing is asked. */
  readonly extensionsIo?: ExtensionsIo;
  /** Where the font installer looks and what it fetches; the tests point it at a fixture archive. */
  readonly iconFont?: IconFontInput;
};

type ConfigPin = { readonly file: string; readonly version: string };

/**
 * The exact `@litfamily/litopencode@x.y.z` pins in the config root's opencode.json and opencode.jsonc. An unpinned,
 * tagged or local-path entry is not a pin and is left alone; a config that cannot be read is reported, not skipped.
 */
async function readConfigPins(root: string): Promise<{ readonly pins: readonly ConfigPin[]; readonly unreadable: readonly string[] }> {
  const pins: ConfigPin[] = [];
  const unreadable: string[] = [];
  for (const name of ["opencode.json", "opencode.jsonc"]) {
    const file = path.join(path.resolve(root), name);
    try {
      const text = await readTextIfPresent(file);
      if (text === null) continue;
      const parsed = parseJsonc(text);
      if (!isRecord(parsed) || !Array.isArray(parsed.plugin)) continue;
      for (const entry of parsed.plugin) {
        const id = pluginEntryId(entry);
        if (!id.startsWith(`${autoUpdatePackageName}@`)) continue;
        const version = id.slice(autoUpdatePackageName.length + 1);
        if (parseStableVersion(version) !== undefined) pins.push({ file: name, version });
      }
    } catch {
      unreadable.push(name);
    }
  }
  return { pins, unreadable };
}

export async function runUpdateCommand(argv: readonly string[], deps: UpdateCommandDeps = {}): Promise<CliResult> {
  let root = defaultOpenCodeConfigRoot();
  let dryRun = false;
  let yes = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--root") {
      const value = argv[i + 1];
      if (!value) return { exitCode: 2, stderr: "--root requires a value" };
      root = value;
      i += 1;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--yes") {
      yes = true;
    } else if (arg === "--no-auto-update") {
      // Explicit `update` still checks and runs when invoked by hand; flag accepted for symmetry.
    } else {
      return { exitCode: 2, stderr: `Unknown argument for update: ${arg}` };
    }
  }

  const currentVersion = deps.currentVersion ?? (await readPackageMetadata()).version;
  let latestVersion: string;
  try {
    latestVersion = deps.fetchLatestVersion
      ? await deps.fetchLatestVersion()
      : await requestRegistryLatestVersion();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { exitCode: 1, stderr: `Could not reach npm registry for ${autoUpdatePackageName}: ${reason}. Nothing was changed.` };
  }

  // The CLI can be current while opencode.json still pins an older release; the pin is what OpenCode loads.
  const config = await readConfigPins(root);
  let from = currentVersion;
  let stale: ConfigPin | undefined;
  for (const pin of config.pins) {
    if ((compareStableVersions(pin.version, from) ?? 0) < 0) {
      from = pin.version;
      stale = pin;
    }
  }

  if ((compareStableVersions(latestVersion, from) ?? 0) <= 0) {
    if (config.unreadable.length > 0) {
      return { exitCode: 1, stderr: `Could not read ${config.unreadable.join(", ")} in ${path.resolve(root)}, so a stale ${autoUpdatePackageName} pin cannot be ruled out. Fix the file and run update again.` };
    }
    return { exitCode: 0, stdout: `UP_TO_DATE: ${autoUpdatePackageName}@${currentVersion} is already up to date (registry: ${latestVersion}).` };
  }
  const pinNote = stale === undefined ? "" : `${stale.file} pinned ${stale.version} while this CLI is ${currentVersion}`;

  if (dryRun) {
    return {
      exitCode: 0,
      stdout: `UPDATE_PLAN: ${autoUpdatePackageName} ${from} -> ${latestVersion} (${pinNote === "" ? "" : `${pinNote}; `}dry run; nothing changed)`
    };
  }

  const result = await (deps.runUpdate ?? runAutoUpdate)({
    reason: "management",
    configRoot: root,
    currentVersion: from,
    fetchLatestVersion: async () => latestVersion
  });
  if (result.status === "updated") {
    const updated = `UPDATED: ${autoUpdatePackageName} ${from} -> ${latestVersion}${pinNote === "" ? "" : ` (${pinNote})`}. Restart OpenCode to load it.`;
    // The product's own --yes is not consent to the pack and never waits for an answer, so it asks nobody.
    const offer = await offerExtensionsPack({ root, env: process.env, assumeYes: false, dryRun: false, ...(deps.extensionsIo === undefined || yes ? {} : { io: plainOfferIo(deps.extensionsIo) }) });
    const ternLines = await offerTernList({ assumeYes: yes, renew: false, ...(deps.extensionsIo === undefined ? {} : { io: ternOfferIo(deps.extensionsIo) }) });
    // An update adds the icon font as an install does: no question, only when none is here, one line if it fails.
    const font = await installIconFont(deps.iconFont);
    const fontLine = font === undefined || font.state === "present" || font.state === "unsupported" ? [] : [iconFontLine(font)];
    return { exitCode: 0, stdout: [updated, ...fontLine, ...(offer.state === "none" ? [] : offer.lines), ...ternLines].join("\n") };
  }
  if (result.reason === "refused-link") {
    return { exitCode: 1, stderr: `LitOpenCode was not updated, because ${result.detail}. Nothing was changed. Put that right first, then run the update again.` };
  }
  if (result.reason === "backup-unavailable") {
    return {
      exitCode: 1,
      stderr: `LitOpenCode was not updated, because it could not keep a copy of your files first: ${result.detail}. Nothing was changed. \`npx ${autoUpdatePackageName}@latest install\` updates without that copy; where a settings file is a link, it can put a plain file in its place.`
    };
  }
  return {
    exitCode: 1,
    stderr: `Update did not complete (${result.status}${result.reason ? `: ${result.reason}` : ""}). Run \`litopencode doctor\` for details.${replacedNote(result)}`
  };
}

function replacedNote(result: AutoUpdateRunResult): string {
  if (result.replacedPath === undefined) return "";
  return result.status === "rolled-back"
    ? ` Your files from before are back. What they replaced, also a change you made during the install, is in ${result.replacedPath}.`
    : ` Files that were already taken out of the config folder are in ${result.replacedPath}.`;
}

async function removeOpenCodePluginEntries(
  root: string,
  dryRun: boolean
): Promise<readonly { readonly path: string; readonly removed: number; readonly backup?: string }[]> {
  const reports: { path: string; removed: number; backup?: string }[] = [];
  for (const name of ["opencode.json", "opencode.jsonc"]) {
    const filePath = path.join(path.resolve(root), name);
    const text = await readTextIfPresent(filePath);
    if (text === null) continue;
    let parsed: unknown;
    try {
      parsed = parseJsonc(text);
    } catch {
      continue;
    }
    if (!isRecord(parsed) || !Array.isArray(parsed.plugin)) continue;
    const kept = parsed.plugin.filter((entry) => !isLitOpenCodeEntry(entry));
    const removed = parsed.plugin.length - kept.length;
    if (removed === 0) continue;
    if (dryRun) {
      reports.push({ path: filePath, removed });
      continue;
    }
    const backupPath = filePath + tuiBackupSuffix;
    await writeTextAtomically(backupPath, text);
    const nextText = renderOpenCodeConfig(filePath, text, { ...parsed, plugin: kept });
    await writeTextAtomically(filePath, nextText);
    reports.push({ path: filePath, removed, backup: backupPath });
  }
  return reports;
}

async function removeManagedNativeSkills(root: string, dryRun: boolean): Promise<readonly string[]> {
  const knownIds = new Set<string>([...litOpenCodeRuntimeSkills, ...litOpenCodeStaticOnlySkills].map((s) => s.id));
  const skillsDir = path.join(path.resolve(root), "skills");
  const removed: string[] = [];
  let names: string[];
  try {
    names = await fs.readdir(skillsDir);
  } catch {
    return removed;
  }
  for (const id of names.sort()) {
    if (!knownIds.has(id)) continue;
    const folder = path.join(skillsDir, id);
    const stat = await fs.lstat(folder).catch(() => undefined);
    if (stat === undefined || stat.isSymbolicLink() || !stat.isDirectory()) continue;
    const skillMd = path.join(folder, "SKILL.md");
    const text = await readTextIfPresent(skillMd);
    if (text === null || !hasLitOpenCodeGeneratedFileMarker(text)) continue;
    removed.push(id);
    if (!dryRun) await fs.rm(folder, { recursive: true, force: true });
  }
  return removed;
}

export async function runUninstallCommand(argv: readonly string[]): Promise<CliResult> {
  let root = defaultOpenCodeConfigRoot();
  let dryRun = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--root") {
      const value = argv[i + 1];
      if (!value) return { exitCode: 2, stderr: "--root requires a value" };
      root = value;
      i += 1;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else {
      return { exitCode: 2, stderr: `Unknown argument for uninstall: ${arg}` };
    }
  }

  const version = (await readPackageMetadata()).version;
  const pluginReports = await removeOpenCodePluginEntries(root, dryRun);
  const tuiReport = await removeTuiEntries(root, dryRun, { cliJson: true });
  const agentResult = applyAgentFile({
    path: globalAgentFilePath(root),
    version,
    body: agentFileBody("global"),
    action: "uninstall",
    dryRun
  });
  const fontResult = await removeIconFont({ dryRun });
  const ternLine = await removeTernList({ dryRun });
  const skillsRemoved = await removeManagedNativeSkills(root, dryRun);

  const lines: string[] = [
    dryRun ? "UNINSTALL (dry run; nothing changed)" : "UNINSTALL: LitOpenCode removed; user files and settings preserved.",
    `PLUGIN_CONFIG: ${pluginReports.reduce((n, r) => n + r.removed, 0)} entry/entries ${dryRun ? "would be removed" : "removed"}`,
    `TUI_CONFIG: ${tuiReport.removed} entry/entries ${dryRun ? "would be removed" : "removed"}`,
    agentFileLine(agentResult),
    fontResult.line,
    ternLine,
    `MANAGED_SKILLS: ${skillsRemoved.length} ${dryRun ? "would be removed" : "removed"}`,
    `SETTINGS_KEPT: ${path.join(path.resolve(root), "litopencode.json")} (user preferences preserved)`
  ];
  return { exitCode: 0, stdout: lines.join("\n") };
}
