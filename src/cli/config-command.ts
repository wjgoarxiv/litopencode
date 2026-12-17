// `litopencode config [<key> <value>] [--root <dir>]`: a bare `config` lists every setting (read-only);
// `config <key> <value>` stores one in litopencode.json. A wrong key or value exits 64 and writes nothing.
import { autonomyModes } from "../autopilot-zero-touch.ts";
import { defaultAutoHandoff } from "../auto-handoff.ts";
import { defaultOutputMarkMode, outputMarkModes } from "../output-mark.ts";
import { defaultReceiptGate, defaultVerifyNudge, receiptGateModes, verifyNudgeModes } from "../receipt-gate.ts";
import { glyphChoices } from "../round-glyphs.ts";
import { defaultOpenCodeConfigRoot, litOpenCodeConfigFileForOpenCodeRoot } from "../state.ts";
import {
  agentFileBody,
  agentFileLine,
  applyAgentFile,
  globalAgentFilePath,
  storeLitRawSetting,
  storeLitSetting,
  type LitSettingKey
} from "./agent-file.ts";
import { isRecord, readJsonObjectIfPresent, readPackageMetadata } from "./json.ts";
import type { CliResult } from "./types.ts";

export const lookChoices = Object.freeze(["on", "still", "off"] as const);
export const motionChoices = Object.freeze(["full", "subtle", "off"] as const);
export const accentChoices = Object.freeze(["flame", "lime", "ivory", "cyan"] as const);
export const appearanceChoices = Object.freeze(["dark", "light", "auto"] as const);
export const bandChoices = Object.freeze(["always", "auto", "off"] as const);
export const notifyChoices = Object.freeze(["off", "finish", "finish+sound"] as const);
export const clubChoices = Object.freeze(["on", "off"] as const);
export const autoUpdateChoices = Object.freeze(["on", "off"] as const);
export const outputStyleChoices = Object.freeze(["off", "asd-ste100", "asd-ste100-ko", "eli5", "eli5-ko"] as const);

export const attributionHostNoReason = "OpenCode adds no commit attribution line; lit-commit forbids AI trailers";

type ChoiceSpec = { readonly choices: readonly string[]; readonly unset: string };

const choiceKeys: Readonly<Record<LitSettingKey, ChoiceSpec>> = Object.freeze({
  autonomy: { choices: autonomyModes, unset: "unset" },
  mark: { choices: outputMarkModes, unset: defaultOutputMarkMode },
  look: { choices: lookChoices, unset: "on" },
  motion: { choices: motionChoices, unset: "full" },
  glyphs: { choices: glyphChoices, unset: "auto" },
  accent: { choices: accentChoices, unset: "cyan" },
  appearance: { choices: appearanceChoices, unset: "auto" },
  band: { choices: bandChoices, unset: "always" },
  notify: { choices: notifyChoices, unset: "off" },
  club: { choices: clubChoices, unset: "on" },
  agentFile: { choices: ["on", "off"], unset: "unset" },
  receiptGate: { choices: receiptGateModes, unset: defaultReceiptGate },
  verifyNudge: { choices: verifyNudgeModes, unset: defaultVerifyNudge },
  autoUpdate: { choices: autoUpdateChoices, unset: "on" },
  outputStyle: { choices: outputStyleChoices, unset: "off" }
});

export const allConfigKeys = Object.freeze([
  "autonomy",
  "receiptGate",
  "verifyNudge",
  "mark",
  "look",
  "motion",
  "glyphs",
  "accent",
  "appearance",
  "band",
  "notify",
  "club",
  "agentFile",
  "attribution",
  "autoHandoff",
  "autoUpdate",
  "outputStyle"
] as const);

export type ConfigKey = (typeof allConfigKeys)[number];

function currentAutoHandoff(stored: Record<string, unknown>): string {
  const raw = stored.autoHandoff;
  if (!isRecord(raw)) return `${defaultAutoHandoff.percent}%`;
  if (raw.enabled === false) return "off";
  if (typeof raw.percent === "number" && Number.isFinite(raw.percent)) return `${raw.percent}%`;
  return `${defaultAutoHandoff.percent}%`;
}

function parseAutoHandoffValue(value: string): { readonly enabled: boolean; readonly percent: number } | undefined {
  if (value === "off") return { enabled: false, percent: defaultAutoHandoff.percent };
  if (value === "on") return { enabled: true, percent: defaultAutoHandoff.percent };
  const stripped = value.endsWith("%") ? value.slice(0, -1) : value;
  if (!/^\d+$/u.test(stripped)) return undefined;
  const pct = Number(stripped);
  if (!Number.isInteger(pct) || pct < 10 || pct > 95) return undefined;
  return { enabled: true, percent: pct };
}

/** Formats the read-only config table for `<cli> config` and `lit config`. */
export async function formatConfigList(root: string = defaultOpenCodeConfigRoot()): Promise<string> {
  const stored = (await readJsonObjectIfPresent(litOpenCodeConfigFileForOpenCodeRoot(root))) ?? {};
  const lines: string[] = [];
  for (const key of allConfigKeys) {
    if (key === "attribution") {
      lines.push(`${key.padEnd(13)}${"host-no".padEnd(12)}(host-no: ${attributionHostNoReason})`);
      continue;
    }
    if (key === "autoHandoff") {
      lines.push(`${key.padEnd(13)}${currentAutoHandoff(stored).padEnd(12)}(on, off, 10-95)`);
      continue;
    }
    const spec = choiceKeys[key];
    const value = stored[key];
    const current = typeof value === "string" && spec.choices.includes(value) ? value : spec.unset;
    lines.push(`${key.padEnd(13)}${current.padEnd(12)}(${spec.choices.join(", ")})`);
  }
  lines.push("Change one with litopencode config <key> <value>; it applies from the next turn.");
  return lines.join("\n");
}

export async function runConfigCommand(argv: readonly string[]): Promise<CliResult> {
  let root = defaultOpenCodeConfigRoot();
  const words: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--root") {
      const value = argv[index + 1];
      if (!value) return { exitCode: 64, stderr: "--root requires a value" };
      root = value;
      index += 1;
    } else {
      words.push(argv[index]);
    }
  }
  if (words.length === 0) {
    return { exitCode: 0, stdout: await formatConfigList(root) };
  }
  const [key, value] = words;
  if (words.length !== 2 || !allConfigKeys.includes(key as ConfigKey)) {
    return { exitCode: 64, stderr: `config takes one of the keys ${allConfigKeys.join(", ")} and one value` };
  }
  if (key === "attribution") {
    return { exitCode: 64, stderr: `attribution is host-no: ${attributionHostNoReason}` };
  }
  try {
    if (key === "autoHandoff") {
      const parsed = parseAutoHandoffValue(value);
      if (parsed === undefined) return { exitCode: 64, stderr: "autoHandoff takes one of: on, off, or an integer 10-95" };
      await storeLitRawSetting(root, "autoHandoff", parsed);
      return { exitCode: 0, stdout: `AUTOHANDOFF: ${value}` };
    }
    const spec = choiceKeys[key as LitSettingKey];
    if (!spec.choices.includes(value)) {
      return { exitCode: 64, stderr: `${key} takes one of: ${spec.choices.join(", ")}` };
    }
    await storeLitSetting(root, key as LitSettingKey, value);
    if (key === "agentFile") {
      const version = (await readPackageMetadata()).version;
      const result = applyAgentFile({
        path: globalAgentFilePath(root),
        version,
        body: agentFileBody("global"),
        action: value === "on" ? "install" : "uninstall"
      });
      return { exitCode: 0, stdout: `AGENTFILE: ${value}\n${agentFileLine(result)}` };
    }
    return { exitCode: 0, stdout: `${key.toUpperCase()}: ${value}` };
  } catch (error) {
    return { exitCode: 1, stderr: `Failed to write config: ${error instanceof Error ? error.message : String(error)}` };
  }
}
