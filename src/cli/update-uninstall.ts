// C13: `litopencode update [--dry-run] [--no-auto-update] [--root <dir>]` and
// one-command `litopencode uninstall [--dry-run] [--root <dir>]` that restores user files.
import fs from "node:fs/promises";
import path from "node:path";
import { litOpenCodeRuntimeSkills, litOpenCodeStaticOnlySkills } from "../skills.ts";
import { defaultOpenCodeConfigRoot } from "../state.ts";
import { hasLitOpenCodeGeneratedFileMarker } from "../user-facing-markdown.ts";
import { agentFileBody, agentFileLine, applyAgentFile, globalAgentFilePath } from "./agent-file.ts";
import { autoUpdatePackageName, runAutoUpdate } from "./auto-update.ts";
import type { ExtensionsIo } from "./extensions-consent.ts";
import { offerExtensionsPack, plainOfferIo } from "./extensions-offer.ts";
import { removeIconFont } from "./icon-font.ts";
import { renderOpenCodeConfig, writeTextAtomically } from "./install-config.ts";
import { isRecord, readPackageMetadata, readTextIfPresent } from "./json.ts";
import { parseJsonc } from "./jsonc.ts";
import { isLitOpenCodeEntry } from "./plugin-mutation.ts";
import { removeTuiEntries, tuiBackupSuffix } from "./tui-config.ts";
import type { CliResult } from "./types.ts";
import { compareStableVersions, requestRegistryLatestVersion } from "./update-notifier.ts";

export type UpdateCommandDeps = {
  readonly currentVersion?: string;
  readonly fetchLatestVersion?: () => Promise<string>;
  readonly runUpdate?: typeof runAutoUpdate;
  /** A person at a terminal: after a finished update the extension pack is offered with one y/N. Absent, nothing is asked. */
  readonly extensionsIo?: ExtensionsIo;
};

export async function runUpdateCommand(argv: readonly string[], deps: UpdateCommandDeps = {}): Promise<CliResult> {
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

  if ((compareStableVersions(latestVersion, currentVersion) ?? 0) <= 0) {
    return { exitCode: 0, stdout: `UP_TO_DATE: ${autoUpdatePackageName}@${currentVersion} is already up to date (registry: ${latestVersion}).` };
  }

  if (dryRun) {
    return {
      exitCode: 0,
      stdout: `UPDATE_PLAN: ${autoUpdatePackageName} ${currentVersion} -> ${latestVersion} (dry run; nothing changed)`
    };
  }

  const result = await (deps.runUpdate ?? runAutoUpdate)({
    reason: "management",
    configRoot: root,
    currentVersion,
    fetchLatestVersion: async () => latestVersion
  });
  if (result.status === "updated") {
    const updated = `UPDATED: ${autoUpdatePackageName} ${currentVersion} -> ${latestVersion}. Restart OpenCode to load it.`;
    const offer = await offerExtensionsPack({ root, env: process.env, assumeYes: false, dryRun: false, ...(deps.extensionsIo === undefined ? {} : { io: plainOfferIo(deps.extensionsIo) }) });
    return { exitCode: 0, stdout: [updated, ...(offer.state === "none" ? [] : offer.lines)].join("\n") };
  }
  return {
    exitCode: 1,
    stderr: `Update did not complete (${result.status}${result.reason ? `: ${result.reason}` : ""}). Run \`litopencode doctor\` for details.`
  };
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
  const skillsRemoved = await removeManagedNativeSkills(root, dryRun);

  const lines: string[] = [
    dryRun ? "UNINSTALL (dry run; nothing changed)" : "UNINSTALL: LitOpenCode removed; user files and settings preserved.",
    `PLUGIN_CONFIG: ${pluginReports.reduce((n, r) => n + r.removed, 0)} entry/entries ${dryRun ? "would be removed" : "removed"}`,
    `TUI_CONFIG: ${tuiReport.removed} entry/entries ${dryRun ? "would be removed" : "removed"}`,
    agentFileLine(agentResult),
    fontResult.line,
    `MANAGED_SKILLS: ${skillsRemoved.length} ${dryRun ? "would be removed" : "removed"}`,
    `SETTINGS_KEPT: ${path.join(path.resolve(root), "litopencode.json")} (user preferences preserved)`
  ];
  return { exitCode: 0, stdout: lines.join("\n") };
}
