import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRuntimePaths } from "../state.ts";
import type {
  CliResult,
  InstallModelSelection,
  InstallPermissionMode,
  InstallProgress,
  InstallReport,
  InstallStageLabel,
  ModelPromptMode,
  PackageMetadata,
  PluginMutation,
  PermissionPromptMode
} from "./types.ts";
import { describeCommandAliasMutation, ensureCommandAliases, inspectCommandAliases } from "./command-aliases.ts";
import { execCommand } from "./command-plan.ts";
import { autoUpdateRecursionEnv } from "./auto-update.ts";
import { openCodeHostCapabilities } from "./host-capabilities.ts";
import { applyHostLimits, describeHostLimitMutation, ensureHostLimits } from "./host-limits.ts";
import {
  assertExistingModelRoutesSafe,
  migrateRetiredEfforts,
  describeInstallRoutes,
  describeLitConfigMutation,
  ensureLitConfig,
  OpenCodeConfigCommentError,
  readExistingOutputStyle,
  readInstallModelClassification,
  readInstallModelSelection,
  renderOpenCodeConfig,
  writeOpenCodeConfig
} from "./install-config.ts";
import { readJsonObjectIfPresent, readPackageMetadata, readTextIfPresent } from "./json.ts";
import { renderInstallReport, wrapReceiptLine } from "./install-report.ts";
import { homePath, type CardSection } from "./install-cards.ts";
import { askAutoHandoff, asksHandoffDial, dialLabel, hostCompactionPercent, readAutoHandoffDefault, storeAutoHandoffDefault, type DialValue } from "./handoff-dial.ts";
import { cardWordmark, renderLitOpenCodeWordmark } from "./install-tui.ts";
import { asksOutputStyle, modelChoiceCards, promptModelSelection, promptOutputStyle, promptPermissionMode, shouldPromptForModel, shouldPromptForPermissions } from "./model-routing.ts";
import { listHostModels, type HostModelList } from "./host-models.ts";
import { litOpenCodeConfigFileForOpenCodeRoot } from "../state.ts";
import { describeNativeSkillMutation, ensureNativeSkills, inspectNativeSkills } from "./native-skills.ts";
import { extensionsNoticeLines, previousVersionLeftovers, shownNoticesName, writePendingExtensionsNotice } from "../extensions-notice.ts";
import { noticeHash, noticeShown, recordNotice } from "../shown-record.ts";
import { inspectExtensions } from "./extensions.ts";
import type { ExtensionsIo } from "./extensions-consent.ts";
import { offerExtensionsPack, plainOfferIo, willOfferExtensions, type OfferIo } from "./extensions-offer.ts";
import { agentPointer } from "./agent-guide.ts";
import { globalAgentFilePath } from "./agent-file.ts";
import { iconFontLine, installIconFont, planIconFont, type IconFontInput, type IconFontResult } from "./icon-font.ts";
import { roundEndsLine } from "./round-ends.ts";
import { fontFolders, iconFontInstalled } from "../round-glyphs.ts";
import { askAgentFileCard, installAgentFile, planAgentFile, shouldAskAgentFile } from "./agent-file-command.ts";
import { isNewerVersion } from "./doctor.ts";
import { applyPluginMutation, describePluginMutation, isLitOpenCodeEntry, pluginEntryId } from "./plugin-mutation.ts";
import { offerTernList, ternOfferIo, willOfferTernList } from "./tern-list.ts";
import { applyCliJsonCleanup, applyTuiWrites, backupTuiFiles, inspectTuiPlugin, planCliJsonCleanup, planTuiInstall, skippedTuiPlan } from "./tui-config.ts";
import { confirmUnplacedOpenCode, detectOpenCodeHosts, targetsV1, targetsV2, type HostChoice, type HostDetection } from "./host-detect.ts";


type OpenCodeInstallTarget = {
  readonly value: string;
  readonly label: string;
};

type CommandFailure = Error & {
  readonly code?: unknown;
  readonly signal?: unknown;
  readonly stdout?: unknown;
  readonly stderr?: unknown;
};

function withProgress<T>(
  progress: InstallProgress | undefined,
  label: InstallStageLabel,
  task: () => Promise<T>
): Promise<T> {
  return progress === undefined ? task() : progress.run(label, task);
}

/** The test the question prompts use: a person sits at both ends of this run. */
function personAtTerminal(): boolean {
  return process.stdin.isTTY === true && process.stdout.isTTY === true && process.env.CI === undefined;
}

/** The banner of a run without progress screens: when no person is at the terminal, the pointer for an agent stands right under its first line. */
function pointedWordmark(packageLabel: string): string {
  const wordmark = renderLitOpenCodeWordmark(packageLabel, false);
  if (personAtTerminal()) return wordmark;
  const [first, ...rest] = wordmark.split("\n");
  // Art is kept whole; the pointer follows it.
  return process.stdout.isTTY === true ? [first, ...rest, agentPointer].join("\n") : [first, agentPointer, ...rest].join("\n");
}

function pluginSpec(metadata: Pick<PackageMetadata, "name" | "version">): string {
  return metadata.name + "@" + metadata.version;
}

async function isLitOpenCodePathEntry(root: string, value: unknown): Promise<boolean> {
  if (typeof value !== "string" || isLitOpenCodeEntry(value)) return false;
  if (!(path.isAbsolute(value) || value.startsWith("."))) return false;
  const metadata = await readJsonObjectIfPresent(path.join(path.resolve(root, value), "package.json"));
  return metadata?.name === "litopencode" || metadata?.name === "@litfamily/opencode" || metadata?.name === "@litfamily/litopencode";
}

function defaultOpenCodeRoot(): string {
  const configHome = process.env.XDG_CONFIG_HOME;
  if (configHome && configHome.length > 0) return path.join(configHome, "opencode");
  return path.join(os.homedir(), ".config", "opencode");
}

function shouldUseOpenCodeInstaller(root: string): boolean {
  return path.resolve(root) === path.resolve(defaultOpenCodeRoot());
}

// The host command runs only for the real OpenCode root, and only once a custom route or the model
// menu needs the list; a custom root (tests, sandboxes) reads its own config files only.
function memoizedHostModels(root: string, quiet = false): () => HostModelList {
  let cached: HostModelList | undefined;
  return () => {
    if (cached !== undefined) return cached;
    const askHost = shouldUseOpenCodeInstaller(root);
    if (askHost && !quiet) process.stdout.write("Reading the models OpenCode can run (opencode models)...\n");
    cached = listHostModels({ root, ...(askHost ? { command: "opencode" } : {}) });
    return cached;
  };
}

function openCodeConfigCandidates(root: string): readonly string[] {
  const resolvedRoot = path.resolve(root);
  return [path.join(resolvedRoot, "opencode.json"), path.join(resolvedRoot, "opencode.jsonc")];
}

async function openCodeManagedConfigFile(root: string): Promise<string> {
  const [jsonFile, jsoncFile] = openCodeConfigCandidates(root);
  if (await pathExists(jsonFile)) return jsonFile;
  if (await pathExists(jsoncFile)) return jsoncFile;
  return jsoncFile;
}

function outputText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Uint8Array) return Buffer.from(value).toString("utf8");
  return "";
}

function stripAnsi(value: string): string {
  return value.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "");
}

function commandFailureDetail(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const failure = error as CommandFailure;
  const parts: string[] = [];
  const stderr = stripAnsi(outputText(failure.stderr)).trim();
  const stdout = stripAnsi(outputText(failure.stdout)).trim();
  const code = typeof failure.code === "number" || typeof failure.code === "string" ? String(failure.code) : "";
  const signal = typeof failure.signal === "string" ? failure.signal : "";

  if (stderr.length > 0) parts.push("stderr:\n" + stderr);
  if (stdout.length > 0) parts.push("stdout:\n" + stdout);
  if (code.length > 0) parts.push("exit code: " + code);
  if (signal.length > 0) parts.push("signal: " + signal);
  if (parts.length === 0 && error.message.length > 0) parts.push(error.message);
  return parts.join("\n\n");
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fs.stat(filePath);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return false;
    throw error;
  }
}

async function isLocalSourcePackage(packageRoot: string): Promise<boolean> {
  const realPackageRoot = await fs.realpath(packageRoot);
  return (await pathExists(path.join(realPackageRoot, ".git"))) && (await pathExists(path.join(realPackageRoot, "src")));
}

async function openCodeInstallTarget(metadata: PackageMetadata): Promise<OpenCodeInstallTarget> {
  if (await isLocalSourcePackage(metadata.packageRoot)) {
    const realPackageRoot = await fs.realpath(metadata.packageRoot);
    return { value: realPackageRoot, label: metadata.name + "@" + metadata.version + " (local checkout)" };
  }
  const spec = pluginSpec(metadata);
  return { value: spec, label: spec };
}

async function openCodeVersion(command: string): Promise<string | undefined> {
  try {
    const { stdout } = await execCommand(command, ["--version"], { timeout: 15_000, maxBuffer: 64 * 1024 });
    return String(stdout);
  } catch {
    return undefined;
  }
}

async function installWithOpenCode(target: OpenCodeInstallTarget, command = "opencode"): Promise<void> {
  try {
    await execCommand(command, ["plugin", target.value, "--global", "--force"], {
      // `opencode plugin` loads the plugins already configured. An older LitOpenCode among them would update itself
      // here and replace the skill folders, and the user files in them, before this install could copy them out.
      env: { ...process.env, LITOPENCODE_NO_AUTO_UPDATE: "1", [autoUpdateRecursionEnv]: "1" },
      timeout: 120_000,
      maxBuffer: 1024 * 1024 * 4
    });
  } catch (error) {
    const detail = commandFailureDetail(error);
    throw new Error("OpenCode plugin install failed for " + target.label + (detail ? ":\n" + detail : ""));
  }
}

async function normalizedPluginEntries(
  root: string,
  target: OpenCodeInstallTarget,
  pluginValue: readonly unknown[]
): Promise<unknown[]> {
  const nextPlugin: unknown[] = [];
  let registered = false;
  for (const entry of pluginValue) {
    const id = Array.isArray(entry) ? entry[0] : entry;
    if (id === target.value || isLitOpenCodeEntry(entry) || (await isLitOpenCodePathEntry(root, id))) {
      if (!registered) nextPlugin.push(Array.isArray(entry) ? [target.value, ...entry.slice(1)] : target.value);
      registered = true;
    } else {
      nextPlugin.push(entry);
    }
  }
  return nextPlugin;
}

async function normalizeOpenCodeEntries(root: string, target: OpenCodeInstallTarget): Promise<void> {
  for (const configFile of openCodeConfigCandidates(root)) {
    const config = await readJsonObjectIfPresent(configFile);
    const pluginValue = config?.plugin;
    if (!Array.isArray(pluginValue)) continue;
    const nextPlugin = await normalizedPluginEntries(root, target, pluginValue);
    if (JSON.stringify(nextPlugin) === JSON.stringify(pluginValue)) continue;
    await writeOpenCodeConfig(configFile, { ...config, plugin: nextPlugin });
  }
}

function v2PluginEntryId(value: unknown): unknown {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) return (value as { package?: unknown }).package;
  return value;
}

/**
 * OpenCode 2 merges its own `plugins` key with the OpenCode 1 `plugin` list and refuses a second plugin
 * with the same id, so a LitOpenCode entry under `plugins` is removed when OpenCode 2 is a target. The
 * one registration stays in `plugin`, which both hosts read.
 */
export function withoutV2PluginEntries(config: Record<string, unknown> | null): Record<string, unknown> | null {
  if (config === null || !Array.isArray(config.plugins)) return config;
  const kept = config.plugins.filter((entry) => !isLitOpenCodeEntry(v2PluginEntryId(entry)));
  return kept.length === config.plugins.length ? config : { ...config, plugins: kept };
}

// OpenCode 1 refuses to start when the shared config holds the OpenCode 2 `permissions` key, and OpenCode 2
// keeps `policies` there too. LitOpenCode never writes either; this check makes that a hard rule.
const hostOnlyKeys = ["permissions", "policies"] as const;

export function assertNoHostOnlyKeysAdded(before: Record<string, unknown> | null, next: Record<string, unknown> | null): void {
  for (const key of hostOnlyKeys) {
    if (next !== null && key in next && JSON.stringify(next[key]) !== JSON.stringify(before?.[key])) {
      throw new Error(`Refusing to write the OpenCode 2 \`${key}\` key into the shared config.`);
    }
  }
}

// Works out every OpenCode config edit the install will make before anything is written, and returns
// the refusal when one of them would delete a user comment. On the default root OpenCode registers the
// plugin itself; LitOpenCode then only cleans up stale entries and sets host limits.
async function commentLossRefusal(
  root: string,
  configFile: string,
  target: OpenCodeInstallTarget,
  before: Record<string, unknown> | null,
  mutation: PluginMutation,
  reconfigureHostLimits: boolean,
  useOpenCodeInstaller: boolean,
  stripV2Plugins = false
): Promise<string | undefined> {
  const planned: { readonly file: string; readonly next: Record<string, unknown> | null }[] = [];
  const v2 = (next: Record<string, unknown> | null) => (stripV2Plugins ? withoutV2PluginEntries(next) : next);
  if (!useOpenCodeInstaller) {
    const next = applyPluginMutation(before, mutation, target.value);
    planned.push({ file: configFile, next: v2(reconfigureHostLimits ? applyHostLimits(next) : next) });
  } else {
    for (const file of openCodeConfigCandidates(root)) {
      const config = file === configFile ? before : await readJsonObjectIfPresent(file);
      let next = config;
      const pluginValue = config?.plugin;
      if (config !== null && Array.isArray(pluginValue)) {
        const registered = file === configFile &&
          !pluginValue.some((entry) => (Array.isArray(entry) ? entry[0] : entry) === target.value)
          ? [...pluginValue, target.value]
          : pluginValue;
        const normalized = await normalizedPluginEntries(root, target, registered);
        if (JSON.stringify(normalized) !== JSON.stringify(registered)) next = { ...config, plugin: normalized };
      }
      planned.push({ file, next: v2(file === configFile && reconfigureHostLimits ? applyHostLimits(next) : next) });
    }
  }
  try {
    for (const { file, next } of planned) {
      if (next !== null) renderOpenCodeConfig(file, await readTextIfPresent(file), next);
    }
  } catch (error) {
    if (error instanceof OpenCodeConfigCommentError) return error.message;
    throw error;
  }
  return undefined;
}

async function verifyInstalledSurfaces(
  root: string,
  configFile: string,
  target: OpenCodeInstallTarget,
  metadata: PackageMetadata,
  selectedModel: InstallModelSelection | undefined,
  selectedPermissionMode: InstallPermissionMode,
  selectedPermissionExplicit: boolean,
  selectedOutputStyle: string,
  host: HostDetection = { mode: "v1", binaries: [], evidence: { cliJson: false, tuiJson: false } }
): Promise<void> {
  const config = await readJsonObjectIfPresent(configFile);
  const pluginEntries = Array.isArray(config?.plugin) ? config.plugin : [];
  const pluginIds = pluginEntries.map((entry) =>
    typeof entry === "string" ? entry : Array.isArray(entry) && typeof entry[0] === "string" ? entry[0] : ""
  );
  const targetCount = pluginIds.filter((id) => id === target.value).length;
  const staleLitEntries = pluginIds.filter((id) => id !== target.value && isLitOpenCodeEntry(id));
  const litConfig = await describeLitConfigMutation(root, selectedModel, selectedPermissionMode, selectedPermissionExplicit, selectedOutputStyle);
  const commandAliases = await inspectCommandAliases(root);
  const nativeSkills = await inspectNativeSkills(root, metadata);
  const failures: string[] = [];
  if (targetCount !== 1 || staleLitEntries.length > 0) failures.push("plugin registration");
  if (targetsV1(host.mode)) {
    const tui = await inspectTuiPlugin(root, target.value);
    if (!tui.ok) failures.push("TUI plugin registration in " + tui.path);
  }
  if (targetsV2(host.mode)) {
    if (withoutV2PluginEntries(config) !== config) failures.push("duplicate LitOpenCode entry under plugins");
    if ((await planCliJsonCleanup(root)).removed > 0) failures.push("LitOpenCode entry left in cli.json");
  }
  if (litConfig.changed) failures.push("LitOpenCode routes");
  if (!commandAliases.ok) failures.push("command aliases: " + commandAliases.missing.join(", "));
  if (!nativeSkills.ok) {
    const details = [...new Set([...nativeSkills.missing, ...nativeSkills.invalid])];
    failures.push("native skills: " + details.join(", "));
  }
  if (metadata.name !== "@litfamily/litopencode") failures.push("package identity");
  if (failures.length > 0) throw new Error("Install verification failed: " + failures.join("; "));
}

const permissionNames: Readonly<Record<InstallPermissionMode, string>> = {
  safe: "safe: agents ask before they act",
  balanced: "balanced: routine work runs, dangerous shell commands ask",
  yolo: "YOLO: bash, edit, task, webfetch and external folders run without asking; lit-plan stays deny-only"
};

function opencodeIsV2(detection: HostDetection): boolean {
  return [...detection.binaries, ...(detection.unplaced ?? [])].some((found) => found.command === "opencode" && found.major === 2);
}

/** Why `opencode plugin` could not run: no OpenCode 1 command where one is needed. Undefined when nothing is missing. */
function missingHost(detection: HostDetection): string | undefined {
  if (!targetsV1(detection.mode) || detection.v1Command !== undefined) return undefined;
  if (opencodeIsV2(detection)) {
    return "Found no OpenCode 1 command: `opencode` is OpenCode 2, and `opencode plugin` would change OpenCode 2's config. Install for OpenCode 2 with --host v2, or put OpenCode 1 on PATH as `opencode`.";
  }
  if (detection.v2Command !== undefined) return "Found no OpenCode 1 command (`opencode`) on PATH, so nothing was written. Install for OpenCode 2 with --host v2, or put OpenCode 1 on PATH.";
  return "Found no OpenCode command (`opencode` or `opencode2`) on PATH, so nothing was written. Install OpenCode first, then run this again.";
}

/** What the closing card says: the installed parts, the choices made, and what to do next. */
function summarySections(report: InstallReport, target: OpenCodeInstallTarget, agentFile: string, kept: string | undefined): readonly CardSection[] {
  const { model, permissionMode, outputStyle } = report.litopencodeConfig;
  const route = (entry: { readonly provider?: string; readonly model?: string; readonly effort?: string }): string =>
    `${entry.provider ?? ""}/${entry.model ?? ""}${entry.effort === undefined ? "" : " · " + entry.effort}`;
  const link = report.nativeSkills.link;
  const usesTuiFile = report.host === undefined || targetsV1(report.host.mode);
  const agentStatus = agentFile.replace(/^AGENT_FILE: /u, "");
  return [
    {
      head: "Installed",
      fields: [
        { label: "Plugin", value: `${target.label} in ${homePath(report.path)}` },
        { label: "Commands", value: `${String(report.commandAliases.write.length)} managed, ${String(report.commandAliases.preserve.length)} preserved` },
        { label: "Skills", value: `${String(report.nativeSkills.write.length)} managed, ${String(report.nativeSkills.preserve.length)} preserved` },
        ...(link === undefined ? [] : [{
          label: "Skills link",
          value: `${homePath(link.path)} -> ${homePath(link.target)}` + (link.gitRepositoryRoot === undefined ? "" : `; that folder is inside the git repository ${homePath(link.gitRepositoryRoot)}, so the managed skills appear there`),
          mark: link.gitRepositoryRoot === undefined ? "note" as const : "warn" as const
        }]),
        ...(kept === undefined ? [] : [{ label: "Your files", value: kept, mark: "warn" as const }]),
        ...(usesTuiFile ? [{ label: "TUI panel", value: homePath(report.tui.path) }] : []),
        { label: "AGENTS.md", value: agentStatus.replace(os.homedir() + path.sep, "~" + path.sep), mark: /^(?:refused|skipped)/u.test(agentStatus) ? "warn" : agentStatus.startsWith("off") ? "note" : "done" }
      ]
    },
    {
      head: "Settings",
      fields: [
        ...(model.provider === undefined || model.model === undefined
          ? [{ label: "Models", value: "as they were (change them: litopencode install --model-prompt, or /lit-model in a chat)" }]
          : [{ label: "Lead", value: route(model) }, { label: "Helpers", value: route(model.helper ?? model) }]),
        { label: "Permissions", value: permissionNames[permissionMode.mode] },
        ...(report.autoHandoff === undefined ? [] : [{ label: "Auto handoff", value: report.autoHandoff.value }]),
        { label: "Reply style", value: outputStyle.style === "off" ? "none" : outputStyle.style },
        { label: "Stored in", value: homePath(report.litopencodeConfig.path) }
      ]
    },
    { head: "Next", fields: [{ label: "Start", value: "Restart OpenCode, press Tab, choose lit-loop" }] }
  ];
}

/** The version OpenCode is set to load, when it is newer than this copy: `npx` without a version can run an old global one. */
async function newerRegisteredVersion(root: string, version: string): Promise<string | undefined> {
  for (const file of openCodeConfigCandidates(root)) {
    const entries = (await readJsonObjectIfPresent(file))?.plugin;
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (!isLitOpenCodeEntry(entry)) continue;
      const pinned = pluginEntryId(entry).split("@").at(-1) ?? "";
      if (isNewerVersion(pinned, version)) return pinned;
    }
  }
  return undefined;
}

export async function install(
  root: string,
  dryRun: boolean,
  modelSelection: InstallModelSelection | undefined = undefined,
  modelPrompt: ModelPromptMode = "auto",
  permissionMode: InstallPermissionMode = "safe",
  permissionModeExplicit = false,
  permissionPrompt: PermissionPromptMode = "auto",
  progress?: InstallProgress,
  outputStylePrompt: PermissionPromptMode = "auto",
  host: HostChoice = "auto",
  agentFileChoice: { readonly assumeYes: boolean; readonly skip: boolean } = { assumeYes: false, skip: false },
  iconFontInput: IconFontInput = {},
  extensions?: ExtensionsIo,
  autoHandoffFlag?: DialValue,
  allowDowngrade = false
): Promise<CliResult> {
  const metadata = await readPackageMetadata();
  const newer = allowDowngrade ? undefined : await newerRegisteredVersion(root, metadata.version);
  if (newer !== undefined) {
    throw new Error(
      `this copy is LitOpenCode ${metadata.version}, older than the installed ${newer}. Nothing was changed.\n` +
      "Get the newest with: npx --yes @litfamily/litopencode@latest install\n" +
      `To go back to ${metadata.version} on purpose, add --allow-downgrade.`
    );
  }
  // Asked before anything is drawn, asked or written: an install that cannot register its plugin leaves no trace.
  if (!dryRun && shouldUseOpenCodeInstaller(root)) {
    const missing = missingHost(await detectOpenCodeHosts({ root, override: host }));
    if (missing !== undefined) throw new Error(missing);
  }
  const cards = dryRun ? undefined : progress?.cards;
  const agentFileInput = { root, version: metadata.version, ...agentFileChoice };
  cards?.banner(cardWordmark(pluginSpec(metadata)));
  cards?.intro(`Installs into ${homePath(path.resolve(root))}. OpenCode is set up only after your answers.`);
  const retiredNotice = await migrateRetiredEfforts(root, dryRun);
  if (retiredNotice !== undefined) {
    if (cards === undefined) process.stdout.write(retiredNotice + "\n");
    else cards.warn(retiredNotice);
  }
  await assertExistingModelRoutesSafe(root);
  const classification = await readInstallModelClassification(root);
  const currentModel = await readInstallModelSelection(root);
  const existingOutputStyle = await readExistingOutputStyle(root);
  const asksDial = asksHandoffDial(outputStylePrompt, dryRun, autoHandoffFlag);
  cards?.expect((shouldPromptForModel(modelPrompt, modelSelection, dryRun, classification, currentModel) ? modelChoiceCards : 0) + [
    shouldPromptForPermissions(permissionPrompt, permissionMode, dryRun),
    asksOutputStyle(outputStylePrompt, dryRun),
    asksDial,
    (await planAgentFile(agentFileInput)).action === "ask" && shouldAskAgentFile(process.env),
    cards !== undefined && !agentFileChoice.assumeYes && await willOfferExtensions(root),
    cards !== undefined && !agentFileChoice.assumeYes && willOfferTernList()
  ].filter(Boolean).length);
  const selectedModel = await promptModelSelection(
    modelSelection,
    modelPrompt,
    dryRun,
    classification,
    litOpenCodeConfigFileForOpenCodeRoot(root),
    currentModel,
    memoizedHostModels(root, cards !== undefined),
    cards
  );
  const selectedPermission = await promptPermissionMode(permissionMode, permissionPrompt, dryRun, cards);
  const selectedOutputStyle = await promptOutputStyle(existingOutputStyle, outputStylePrompt, dryRun, cards);
  const handoffNow = await readAutoHandoffDefault(root);
  const handoffChoice: DialValue | undefined = asksDial
    ? await askAutoHandoff({
        current: handoffNow,
        hostPercent: hostCompactionPercent(await readJsonObjectIfPresent(await openCodeManagedConfigFile(root)).catch(() => null), selectedModel !== undefined),
        ...(cards === undefined ? {} : { cards })
      })
    : autoHandoffFlag;
  const selectedPermissionMode = selectedPermission.mode;
  const selectedPermissionExplicit = permissionModeExplicit || selectedPermission.explicit;
  const activeProgress = dryRun ? undefined : progress;
  if (activeProgress !== undefined) {
    await activeProgress.start(pluginSpec(metadata));
    if (cards === undefined && !personAtTerminal()) process.stdout.write(agentPointer + "\n");
  }
  const spec = pluginSpec(metadata);
  const located = await withProgress(activeProgress, "Resolve package", async () => {
    const paths = createRuntimePaths(root);
    const useOpenCodeInstaller = shouldUseOpenCodeInstaller(root);
    const target = useOpenCodeInstaller ? await openCodeInstallTarget(metadata) : { value: spec, label: spec };
    // A custom root says nothing about which host reads it, so only its config files count there.
    const detection = await detectOpenCodeHosts({
      root,
      override: host,
      ...(useOpenCodeInstaller ? {} : { resolvePackage: async () => undefined })
    });
    return { paths, useOpenCodeInstaller, target, detection };
  });
  const resolveFor = (detection: HostDetection) => {
    const forV1 = targetsV1(detection.mode);
    const forV2 = targetsV2(detection.mode);
    // `opencode plugin` is the OpenCode 1 command; OpenCode 2 installs the package itself on first load.
    const runInstaller = located.useOpenCodeInstaller && forV1;
    const missing = runInstaller && opencodeIsV2(detection) ? missingHost(detection) : undefined;
    if (missing !== undefined) throw new Error(missing);
    return { ...located, detection, runInstaller, forV1, forV2 };
  };
  type Resolved = ReturnType<typeof resolveFor>;
  const inspect = async (current: Resolved) => {
    const configFile = current.useOpenCodeInstaller
      ? await openCodeManagedConfigFile(root)
      : current.paths.opencodeConfigFile;
    const before = await readJsonObjectIfPresent(configFile);
    return {
      configFile,
      before,
      mutation: describePluginMutation(before, current.target.value),
      litopencodeConfig: await describeLitConfigMutation(
        root,
        selectedModel,
        selectedPermissionMode,
        selectedPermissionExplicit,
        selectedOutputStyle
      ),
      commandAliases: await describeCommandAliasMutation(root),
      nativeSkills: await describeNativeSkillMutation(root, metadata),
      hostLimits: describeHostLimitMutation(before, selectedModel !== undefined),
      tui: current.forV1 ? await planTuiInstall(root, current.target.value) : skippedTuiPlan(root),
      cliJson: current.forV2 ? await planCliJsonCleanup(root) : { path: path.join(path.resolve(root), "cli.json"), removed: 0 },
      routes: dryRun
        ? await describeInstallRoutes(
            root,
            before,
            selectedModel,
            selectedPermissionMode,
            selectedPermissionExplicit,
            selectedOutputStyle
          )
        : undefined
    };
  };
  const refusalFor = async (current: Resolved, plan: Awaited<ReturnType<typeof inspect>>) =>
    (await commentLossRefusal(
      root,
      plan.configFile,
      current.target,
      plan.before,
      plan.mutation,
      plan.hostLimits.reconfigure,
      current.runInstaller,
      current.forV2
    )) ?? plan.tui.blocked ?? plan.cliJson.blocked;
  let resolved = resolveFor(located.detection);
  let inspected = await withProgress(activeProgress, "Read OpenCode config", async () => inspect(resolved));
  let blocked = await refusalFor(resolved, inspected);
  // A real install that passed every refusal is about to run `opencode plugin`. An `opencode` only guessed
  // to be OpenCode 1 answers `--version` first, so an OpenCode 2 installed outside npm gets the OpenCode 2
  // setup instead. A dry run and a refused install start nothing.
  if (blocked === undefined && !dryRun && resolved.runInstaller) {
    const confirmed = await confirmUnplacedOpenCode(resolved.detection, openCodeVersion);
    if (confirmed !== resolved.detection) {
      resolved = resolveFor(confirmed);
      inspected = await inspect(resolved);
      blocked = await refusalFor(resolved, inspected);
    }
  }
  const { configFile, before, mutation, litopencodeConfig, commandAliases, nativeSkills, hostLimits, routes, tui, cliJson } = inspected;
  const v2PluginsChanged = resolved.forV2 && withoutV2PluginEntries(before) !== before;
  const report: InstallReport = {
    dryRun,
    path: configFile,
    litopencodeConfig,
    ...(dryRun ? { agentFile: await planAgentFile(agentFileInput), roundEnds: { iconFont: planIconFont(iconFontInput) } } : {}),
    plugin: mutation.plugin,
    commandAliases,
    nativeSkills,
    tui: tui.report,
    patch: mutation.patch,
    changed: mutation.changed || litopencodeConfig.changed || (handoffChoice !== undefined && handoffChoice !== handoffNow) || commandAliases.changed || nativeSkills.changed || hostLimits.changed || tui.report.changed || cliJson.removed > 0 || v2PluginsChanged,
    ...(blocked === undefined ? {} : { blocked }),
    routes,
    hostLimits: { path: configFile, ...hostLimits },
    capabilities: openCodeHostCapabilities(),
    package: { name: metadata.name, version: metadata.version },
    host: {
      mode: resolved.detection.mode,
      binaries: resolved.detection.binaries,
      ...(resolved.detection.unplaced === undefined ? {} : { unplaced: resolved.detection.unplaced }),
      evidence: resolved.detection.evidence,
      ...(resolved.detection.override === undefined ? {} : { override: resolved.detection.override })
    },
    cliJson: { path: cliJson.path, removed: cliJson.removed, changed: cliJson.removed > 0 },
    ...(dryRun && handoffChoice === undefined
      ? {}
      : { autoHandoff: { value: dialLabel(handoffChoice ?? handoffNow), changed: handoffChoice !== undefined && handoffChoice !== handoffNow } })
  };

  if (dryRun) {
    return {
      exitCode: blocked === undefined ? 0 : 1,
      stdout: JSON.stringify(report, null, 2),
      ...(blocked === undefined ? {} : { stderr: "ERROR: " + blocked })
    };
  }

  if (nativeSkills.collisions.length > 0) {
    throw new Error(
      "Native skill collision: refusing to overwrite pre-existing roots without managed entrypoints: " +
        nativeSkills.collisions.join(", ")
    );
  }

  if (blocked !== undefined) throw new OpenCodeConfigCommentError(blocked);

  await withProgress(activeProgress, "Write litopencode.json", async () => {
    await ensureLitConfig(root, selectedModel, selectedPermissionMode, selectedPermissionExplicit, selectedOutputStyle);
    if (handoffChoice !== undefined) await storeAutoHandoffDefault(root, handoffChoice);
    await ensureCommandAliases(root);
  });

  const registerPlugin = async (): Promise<void> => {
    if (resolved.runInstaller) {
      // The package's `./tui` export makes `opencode plugin` add the TUI entry itself, so back up
      // first, then normalize whatever it wrote without a second backup.
      await backupTuiFiles(tui);
      // Both config candidates as they were, so an OpenCode 2 key added to either one is caught.
      const candidates = openCodeConfigCandidates(root);
      const snapshots = new Map(await Promise.all(candidates.map(async (file) => [file, await readJsonObjectIfPresent(file)] as const)));
      await installWithOpenCode(resolved.target, resolved.detection.v1Command ?? "opencode");
      const installed = await readJsonObjectIfPresent(configFile);
      if (!Array.isArray(installed?.plugin) || !installed.plugin.some((entry) =>
        (Array.isArray(entry) ? entry[0] : entry) === resolved.target.value
      )) throw new Error("OpenCode did not register the requested package target");
      await normalizeOpenCodeEntries(root, resolved.target);
      if (resolved.forV2) {
        for (const file of candidates) {
          const current = await readJsonObjectIfPresent(file);
          const stripped = withoutV2PluginEntries(current);
          if (stripped === current || stripped === null) continue;
          assertNoHostOnlyKeysAdded(snapshots.get(file) ?? null, stripped);
          await writeOpenCodeConfig(file, stripped);
        }
      }
      await ensureHostLimits(configFile, await readJsonObjectIfPresent(configFile), hostLimits.reconfigure);
      const settled = await planTuiInstall(root, resolved.target.value);
      if (settled.blocked !== undefined) throw new OpenCodeConfigCommentError(settled.blocked);
      await applyTuiWrites(settled.writes, { backup: false });
      for (const file of candidates) assertNoHostOnlyKeysAdded(snapshots.get(file) ?? null, await readJsonObjectIfPresent(file));
      return;
    }
    await applyTuiWrites(tui.writes);
    const withPlugin = applyPluginMutation(before, mutation, resolved.target.value);
    const limited = hostLimits.reconfigure ? applyHostLimits(withPlugin) : withPlugin;
    const next = resolved.forV2 ? withoutV2PluginEntries(limited) : limited;
    assertNoHostOnlyKeysAdded(before, next);
    if (next === null || JSON.stringify(next) === JSON.stringify(before)) return;
    await writeOpenCodeConfig(configFile, next);
  };
  // The skill folders are replaced only after the plugin is registered, so a failed registration leaves the
  // installed skills, and any file the user keeps in them, exactly as they were.
  const skillBackup = await withProgress(activeProgress, "Register plugin", async () => {
    await registerPlugin();
    return ensureNativeSkills(root, metadata);
  });
  if (resolved.forV2) await applyCliJsonCleanup(cliJson);
  const iconFont = await withProgress(activeProgress, "Verify install", async (): Promise<IconFontResult | undefined> => {
    await verifyInstalledSurfaces(
      root,
      configFile,
      resolved.target,
      metadata,
      selectedModel,
      selectedPermissionMode,
      selectedPermissionExplicit,
      selectedOutputStyle,
      resolved.detection
    );
    return installIconFont(iconFontInput);
  });
  await activeProgress?.complete();
  // The block is the last step: it asks a question, and a refusal here never undoes a finished install.
  const agentFileStatus = await installAgentFile(agentFileInput, process.env, cards === undefined ? undefined : () => askAgentFileCard(cards, globalAgentFilePath(root)));
  // The pack is offered with one y/N after the AGENTS.md question; a refusal of either never undoes a finished install.
  const offerIo: OfferIo | undefined = cards !== undefined
    ? { interactive: true, ask: (question) => cards.confirm({ title: "LitFamily extensions", note: `${question.title} ${question.note}`, initial: false, yes: "install", no: "later" }) }
    : extensions === undefined ? undefined : plainOfferIo(extensions);
  const offer = await offerExtensionsPack({ root, env: process.env, assumeYes: agentFileChoice.assumeYes, dryRun: false, io: offerIo });
  const offerLines = offer.state === "none" ? [] : offer.lines;
  const ternIo: OfferIo | undefined = cards !== undefined
    ? { interactive: true, ask: (question) => cards.confirm({ title: "Tern sidebar", note: `${question.title} ${question.note}`, initial: false, yes: "add", no: "later" }) }
    : extensions === undefined ? undefined : ternOfferIo(extensions);
  const ternLines = await offerTernList({ assumeYes: agentFileChoice.assumeYes, ...(ternIo === undefined ? {} : { io: ternIo }) });
  // An existing user is pointed at `extensions check` once when it finds something; nothing changes on its own.
  const needsCheck = await inspectExtensions(root).then((report) => report.needsAction.length > 0, () => false);
  const leftovers = await previousVersionLeftovers(metadata.version);
  const notice = extensionsNoticeLines(leftovers, needsCheck, 78, offerLines).join("\n");
  // A person's own answer is always shown. Anything else is printed and relayed once per config root; a changed
  // text (a new leftover, a folder that needs a look) is a new notice. An unreadable record shows it again.
  const answeredNow = offer.state === "installed" || offer.state === "declined" || offer.state === "failed";
  const shownFile = path.join(root, shownNoticesName);
  const noticeKey = noticeHash(notice);
  const noticeSeen = notice === "" || (!answeredNow && noticeShown(shownFile, noticeKey));
  if (!noticeSeen && !answeredNow) {
    await writePendingExtensionsNotice(root, notice);
    recordNotice(shownFile, noticeKey);
  }
  const backupLines = skillBackup.directory === undefined
    ? ""
    : wrapReceiptLine(
        `Kept ${skillBackup.files.length} ${skillBackup.files.length === 1 ? "file" : "files"} you added or changed in skill folders LitOpenCode replaced. ` +
        "They are in:"
      ) + `\n  ${skillBackup.directory}\n`;
  const fontLine = iconFont === undefined || iconFont.state === "present" || iconFont.state === "unsupported" ? undefined : iconFontLine(iconFont);
  const endsLine = roundEndsLine({
    surface: true,
    env: process.env,
    platform: process.platform,
    iconFont: () => iconFontInstalled(fontFolders(process.env, process.platform)),
    ...(iconFont?.state === "failed" ? { failure: iconFont.reason } : {}),
    stream: process.stdout
  });
  if (cards !== undefined) {
    const kept = skillBackup.directory === undefined
      ? undefined
      : `kept ${skillBackup.files.length} ${skillBackup.files.length === 1 ? "file" : "files"} you added or changed in skill folders LitOpenCode replaced, in ${homePath(skillBackup.directory)}`;
    cards.panel(`LitOpenCode ${metadata.version} is installed`, summarySections(report, resolved.target, agentFileStatus, kept));
    const [heading, ...lines] = extensionsNoticeLines(leftovers, needsCheck, cards.textWidth, offerLines);
    if (!noticeSeen && heading !== undefined) cards.notice(heading, lines);
    if (ternLines.length > 0) cards.notice(ternLines[0], ternLines.slice(1));
    if (fontLine !== undefined) cards.notice(fontLine, []);
    cards.notice(endsLine, []);
    return { exitCode: 0 };
  }
  const agentFileLine = wrapReceiptLine(agentFileStatus);
  const tail = backupLines + "\n" + (noticeSeen ? "" : notice + "\n\n") + agentFileLine + "\n" + ternLines.map((line) => wrapReceiptLine(line) + "\n").join("") + (fontLine === undefined ? "" : wrapReceiptLine(fontLine) + "\n") + endsLine;

  return {
    exitCode: 0,
    stdout: activeProgress === undefined
      ? pointedWordmark(pluginSpec(metadata)) + "\n" + renderInstallReport(report) + "\n" + tail
      : tail
  };
}
