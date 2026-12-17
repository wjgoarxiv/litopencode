import fsSync from "node:fs";
import os from "node:os";
import path from "node:path";
import { isRecord } from "./json.ts";
import type { InstallModelEffort, InstallModelRoute } from "./types.ts";

export type ModelProvider = "openai" | "xai";

export type ModelMenuRow = {
  readonly provider: ModelProvider;
  readonly model: string;
  readonly effort: InstallModelEffort;
  readonly efforts: readonly InstallModelEffort[];
  readonly hint: string;
};

export type ProviderMenuRow = {
  readonly provider: ModelProvider;
  readonly label: string;
  readonly credentialEnv: string;
};

export const providerMenu: readonly ProviderMenuRow[] = [
  { provider: "openai", label: "OpenAI GPT-6 family / GPT-5.6 previous generation", credentialEnv: "OPENAI_API_KEY" },
  { provider: "xai", label: "xAI Grok", credentialEnv: "XAI_API_KEY" }
];

export const installModelEfforts = Object.freeze(["none", "low", "medium", "high", "xhigh", "max"] as const);
// What a config file may name. Custom models are user-owned, so this stays wider than any catalog row.
export const nativeReasoningEfforts = Object.freeze(["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"] as const);

// The efforts OpenCode itself offers for each OpenAI row: the model's `variants` in
// `opencode models openai --verbose`, checked on OpenCode 1.18.35 (GPT-6.2 rows on 1.19.5).
// GPT-6.3 Astra takes OpenAI's published list, low to max (1.05M context, 128K output).
const hostEffortsWithNone: readonly InstallModelEffort[] = installModelEfforts;
const hostEffortsFromLow: readonly InstallModelEffort[] = installModelEfforts.slice(1);

export const defaultOpenAiRoutes = Object.freeze({
  lead: Object.freeze({ provider: "openai", model: "gpt-6.3-astra", effort: "xhigh" }),
  helper: Object.freeze({ provider: "openai", model: "gpt-6-luna", effort: "max" })
});
// There is no newer Luna, so the helper stays on GPT-6 Luna.
export const newGenerationOpenAiModels = Object.freeze({
  astra: defaultOpenAiRoutes.lead.model,
  sol: "gpt-6.2-sol",
  luna: defaultOpenAiRoutes.helper.model
} as const);

// The earlier GPT-6 rows stay accepted for existing configs and are never rewritten.
// Like the GPT-5.6 ids they are a previous generation, but they keep exact-id
// semantics: no inferred -fast alias.
export const previousGpt6OpenAiModels = Object.freeze({
  astra62: "gpt-6.2-astra",
  astra: "gpt-6-astra",
  sol61: "gpt-6.1-sol",
  sol: "gpt-6-sol"
} as const);

// Every Astra id shares the lead's effort rules and native reasoningEffort mirroring.
export const astraOpenAiModels: readonly string[] = Object.freeze([
  newGenerationOpenAiModels.astra,
  previousGpt6OpenAiModels.astra62,
  previousGpt6OpenAiModels.astra
]);

export const previousGenerationOpenAiModels = Object.freeze({
  sol: "gpt-5.6-sol",
  terra: "gpt-5.6-terra",
  luna: "gpt-5.6-luna",
  family: "gpt-5.6"
} as const);

export const legacyManagedModelIds = Object.freeze(["gpt-5.4", "gpt-5.5"] as const);
export const legacyFastAliasModels = Object.freeze([
  previousGenerationOpenAiModels.sol,
  previousGenerationOpenAiModels.terra,
  previousGenerationOpenAiModels.luna,
  previousGenerationOpenAiModels.family
] as const);
export const hostLimitModelIds = Object.freeze([
  defaultOpenAiRoutes.helper.model,
  previousGenerationOpenAiModels.luna
] as const);

// The OpenAI rows choose the models and their recommended efforts; each row's
// efforts are the host list above. The picker, flags, config reader, and route
// guard all consume this one catalog rather than independent literal lists.
export const openaiRows: readonly ModelMenuRow[] = [
  { provider: "openai", model: defaultOpenAiRoutes.lead.model, effort: defaultOpenAiRoutes.lead.effort, efforts: hostEffortsFromLow, hint: "frontier reasoning (recommended lead)" },
  { provider: "openai", model: newGenerationOpenAiModels.sol, effort: "xhigh", efforts: hostEffortsFromLow, hint: "coding lead (recommended alternative)" },
  { provider: "openai", model: defaultOpenAiRoutes.helper.model, effort: defaultOpenAiRoutes.helper.effort, efforts: hostEffortsWithNone, hint: "balanced (recommended helper)" },
  { provider: "openai", model: previousGpt6OpenAiModels.astra62, effort: "xhigh", efforts: hostEffortsFromLow, hint: "frontier reasoning, previous generation" },
  { provider: "openai", model: previousGpt6OpenAiModels.astra, effort: "xhigh", efforts: hostEffortsFromLow, hint: "frontier reasoning, previous generation" },
  { provider: "openai", model: previousGpt6OpenAiModels.sol61, effort: "xhigh", efforts: hostEffortsFromLow, hint: "coding lead, previous generation" },
  { provider: "openai", model: previousGpt6OpenAiModels.sol, effort: "xhigh", efforts: hostEffortsWithNone, hint: "coding lead, previous generation" },
  { provider: "openai", model: previousGenerationOpenAiModels.sol, effort: "xhigh", efforts: hostEffortsWithNone, hint: "deepest reasoning, previous generation" },
  { provider: "openai", model: previousGenerationOpenAiModels.luna, effort: "max", efforts: hostEffortsWithNone, hint: "balanced, previous generation" },
  { provider: "openai", model: previousGenerationOpenAiModels.family, effort: "high", efforts: hostEffortsWithNone, hint: "previous generation" },
  { provider: "openai", model: previousGenerationOpenAiModels.terra, effort: "xhigh", efforts: hostEffortsWithNone, hint: "previous generation" }
];

export const openaiProviderModels = Object.freeze({
  [newGenerationOpenAiModels.astra]: Object.freeze({ name: "GPT-6.3 Astra", reasoning: true, temperature: false, tool_call: true }),
  [newGenerationOpenAiModels.sol]: Object.freeze({ name: "GPT-6.2 Sol", reasoning: true, temperature: false, tool_call: true }),
  [previousGpt6OpenAiModels.astra62]: Object.freeze({ name: "GPT-6.2 Astra", reasoning: true, temperature: false, tool_call: true }),
  [previousGpt6OpenAiModels.astra]: Object.freeze({ name: "GPT-6 Astra", reasoning: true, temperature: false, tool_call: true }),
  [previousGpt6OpenAiModels.sol61]: Object.freeze({ name: "GPT-6.1 Sol", reasoning: true, temperature: false, tool_call: true }),
  [previousGpt6OpenAiModels.sol]: Object.freeze({ name: "GPT-6 Sol", reasoning: true, temperature: false, tool_call: true }),
  [newGenerationOpenAiModels.luna]: Object.freeze({ name: "GPT-6 Luna", reasoning: true, temperature: false, tool_call: true })
});

export function openAiModelRow(model: string): ModelMenuRow | undefined {
  return openaiRows.find((row) => row.model === model);
}

export function openAiModelEfforts(model: string): readonly InstallModelEffort[] {
  return openAiModelRow(model)?.efforts ?? [];
}

/**
 * OpenCode no longer offers `ultra` for any OpenAI row. A saved route that names it on a catalog
 * model runs as `max`, and the next install rewrites it; this returns that replacement, or undefined.
 */
export function replacedRetiredEffort(provider: string | undefined, model: string | undefined, effort: string | undefined): "max" | undefined {
  if (effort !== "ultra" || model === undefined) return undefined;
  const slash = model.indexOf("/");
  const owner = slash > 0 ? model.slice(0, slash) : provider;
  const id = slash > 0 ? model.slice(slash + 1) : model;
  return owner === "openai" && openAiModelRow(stripFastSuffix(id)) !== undefined ? "max" : undefined;
}

export function isInstallModelEffort(value: string): value is InstallModelEffort {
  return (installModelEfforts as readonly string[]).includes(value);
}

export function openaiModelHelpLine(): string {
  return openaiRows
    .map((row) => `${row.model}·${row.effort} (${row.efforts.join("/")})`)
    .join(", ");
}

export function shippedDefaultsSummary(): string {
  return `GPT-6.3 Astra/${defaultOpenAiRoutes.lead.effort} lead + planning/review; GPT-6 Luna/${defaultOpenAiRoutes.helper.effort} execution/research helpers`;
}

export function legacyFastAliasHelp(): string {
  return "The previous-generation GPT-5.6 rows retain their <id>-fast aliases; GPT-6 rows have no inferred -fast alias.";
}

export function modelEffortHelp(): string {
  return `GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol, GPT-6 Astra and GPT-6.1 Sol accept ${openAiModelEfforts(newGenerationOpenAiModels.astra).join(", ")}; GPT-6 Luna, GPT-6 Sol and the GPT-5.6 rows accept ${openAiModelEfforts(newGenerationOpenAiModels.luna).join(", ")}.`;
}

// Used only when the host catalog (~/.cache/opencode/models.json) is absent or unreadable.
const fallbackXaiRows: readonly ModelMenuRow[] = [
  { provider: "xai", model: "grok-4.6", effort: "xhigh", efforts: ["low", "medium", "high", "xhigh"], hint: "frontier reasoning (catalog unavailable)" },
  { provider: "xai", model: "grok-4.5", effort: "high", efforts: ["low", "medium", "high"], hint: "catalog unavailable" },
  { provider: "xai", model: "grok-4.3", effort: "high", efforts: ["none", "low", "medium", "high"], hint: "catalog unavailable" }
];

const xaiRowLimit = 3;

export function hostCatalogPath(): string {
  const cacheHome = process.env.XDG_CACHE_HOME;
  const base = cacheHome && cacheHome.length > 0 ? cacheHome : path.join(os.homedir(), ".cache");
  return path.join(base, "opencode", "models.json");
}

function isEffort(value: unknown): value is InstallModelEffort {
  return typeof value === "string" && isInstallModelEffort(value);
}

function catalogEfforts(entry: Record<string, unknown>): readonly InstallModelEffort[] {
  if (!Array.isArray(entry.reasoning_options)) return [];
  const values: InstallModelEffort[] = [];
  for (const option of entry.reasoning_options) {
    if (!isRecord(option) || option.type !== "effort" || !Array.isArray(option.values)) continue;
    for (const value of option.values) if (isEffort(value) && !values.includes(value)) values.push(value);
  }
  return values.sort((left, right) => installModelEfforts.indexOf(left) - installModelEfforts.indexOf(right));
}

function xaiRowsFromCatalog(): readonly ModelMenuRow[] | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fsSync.readFileSync(hostCatalogPath(), "utf8"));
  } catch {
    return undefined;
  }
  if (!isRecord(parsed) || !isRecord(parsed.xai) || !isRecord(parsed.xai.models)) return undefined;
  const rows: { row: ModelMenuRow; release: string }[] = [];
  for (const [id, entry] of Object.entries(parsed.xai.models)) {
    if (!isRecord(entry) || entry.reasoning !== true) continue;
    const efforts = catalogEfforts(entry);
    if (efforts.length === 0) continue;
    const release = typeof entry.release_date === "string" ? entry.release_date : "";
    const top = efforts[efforts.length - 1];
    if (top === undefined) continue;
    rows.push({ row: { provider: "xai", model: id, effort: top, efforts, hint: "released " + (release || "unknown") }, release });
  }
  if (rows.length === 0) return undefined;
  rows.sort((left, right) => (left.row.model === "grok-4.6" ? -1 : right.row.model === "grok-4.6" ? 1 : right.release.localeCompare(left.release)));
  return rows.slice(0, xaiRowLimit).map((entry) => entry.row);
}

export function modelMenuRows(provider: ModelProvider): readonly ModelMenuRow[] {
  if (provider === "openai") return openaiRows;
  return xaiRowsFromCatalog() ?? fallbackXaiRows;
}

export function isModelProvider(value: string): value is ModelProvider {
  return providerMenu.some((row) => row.provider === value);
}

export function providerCredentialEnv(provider: string): string | undefined {
  return providerMenu.find((row) => row.provider === provider)?.credentialEnv;
}

// OpenCode exposes `<id>-fast` as a priority-tier alias for previous-generation
// OpenAI rows; GPT-6 rows remain exact model ids.
export function stripFastSuffix(model: string): string {
  return legacyFastAliasModels.includes(model as (typeof legacyFastAliasModels)[number])
    ? model
    : model.endsWith("-fast") && legacyFastAliasModels.includes(model.slice(0, -"-fast".length) as (typeof legacyFastAliasModels)[number])
      ? model.slice(0, -"-fast".length)
      : model;
}

const customProviderPattern = /^[A-Za-z0-9][\w.@:+-]*$/u;

/** A route to a provider other than the OpenAI and xAI rows: any provider the user set up in OpenCode. */
export function isCustomRoute(route: InstallModelRoute): boolean {
  return !isModelProvider(route.provider);
}

export function resolveModelRoute(
  provider: string,
  model: string,
  effort: InstallModelEffort | undefined,
  optionName: string
): InstallModelRoute {
  if (!isModelProvider(provider)) {
    // Checked against the host's own model list once the install root is known.
    if (!customProviderPattern.test(provider) || model.length === 0 || /\s/u.test(model)) {
      throw new Error(optionName + " needs provider/model, for example openai/" + defaultOpenAiRoutes.lead.model + " or my-gateway/deepseek-chat (got " + provider + "/" + model + ")");
    }
    return { provider, model, ...(effort === undefined ? {} : { effort }) };
  }
  const rows = modelMenuRows(provider);
  const row = rows.find((candidate) => candidate.model === (provider === "openai" ? stripFastSuffix(model) : model));
  if (row === undefined) {
    throw new Error(optionName + " model " + provider + "/" + model + " is not offered; choose one of " + rows.map((candidate) => candidate.model).join(", "));
  }
  if (effort !== undefined && !row.efforts.includes(effort)) {
    if (row.model === previousGenerationOpenAiModels.luna) throw new Error("Luna effort must be high or max");
    throw new Error(provider + "/" + model + " accepts effort " + row.efforts.join(", ") + " (got " + effort + ")");
  }
  return { provider, model, effort: effort ?? row.effort };
}
