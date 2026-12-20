// The install question "at how much context should the automatic handoff run?". The answer is stored as the
// user-level default in litopencode.json (the same `autoHandoff` key `litopencode config autoHandoff` writes), so
// it holds in every project. A project's typed `lit-handoff auto ...` and the environment still win over it.
import { defaultAutoHandoff } from "../auto-handoff.ts";
import { litOpenCodeConfigFileForOpenCodeRoot } from "../state.ts";
import { storeLitRawSetting } from "./agent-file.ts";
import { applyHostLimits, inspectHostCompactionPoint } from "./host-limits.ts";
import type { InstallCards } from "./install-cards.ts";
import { isRecord, readJsonObjectIfPresent } from "./json.ts";
import { createPromptReader, shouldPromptForInstallChoice } from "./model-routing.ts";
import type { PermissionPromptMode } from "./types.ts";

export const dialMin = 10;
export const dialMax = 95;

/** A percent from 10 to 95, or "off". */
export type DialValue = number | "off";

export function dialLabel(value: DialValue): string {
  return value === "off" ? "off" : `${String(value)}%`;
}

/** What was typed or passed as a flag: 10 to 95, with or without a percent sign, or `off`. Undefined when it is neither. */
export function parseDialValue(text: string): DialValue | undefined {
  const trimmed = text.trim().toLowerCase();
  if (trimmed === "off") return "off";
  const match = /^([0-9]{1,3})%?$/u.exec(trimmed);
  if (match === null) return undefined;
  const percent = Number(match[1]);
  return percent >= dialMin && percent <= dialMax ? percent : undefined;
}

type StoredAutoHandoff = { readonly enabled: boolean; readonly percent: number | null } | undefined;

async function readStored(root: string): Promise<StoredAutoHandoff> {
  let file: Record<string, unknown> | null;
  try {
    file = await readJsonObjectIfPresent(litOpenCodeConfigFileForOpenCodeRoot(root));
  } catch {
    return undefined;
  }
  const stored = file?.autoHandoff;
  if (!isRecord(stored) || typeof stored.enabled !== "boolean") return undefined;
  const percent = stored.percent;
  if (percent !== null && (typeof percent !== "number" || !Number.isSafeInteger(percent))) return undefined;
  // The pair older installs wrote records no choice.
  if (!stored.enabled && percent === null) return undefined;
  return { enabled: stored.enabled, percent };
}

/** The user default in force: the stored one, else the shipped one. A file that cannot be used counts as none. */
export async function readAutoHandoffDefault(root: string): Promise<DialValue> {
  const stored = await readStored(root);
  if (stored === undefined) return defaultAutoHandoff.percent;
  if (!stored.enabled) return "off";
  return stored.percent === null ? defaultAutoHandoff.percent : Math.max(dialMin, Math.min(dialMax, stored.percent));
}

/** Writes the user default; off keeps the last percent so a later switch on has one. */
export async function storeAutoHandoffDefault(root: string, value: DialValue): Promise<void> {
  if (value !== "off") return storeLitRawSetting(root, "autoHandoff", { enabled: true, percent: value });
  const kept = (await readStored(root))?.percent ?? defaultAutoHandoff.percent;
  await storeLitRawSetting(root, "autoHandoff", { enabled: false, percent: kept });
}

/**
 * Where OpenCode starts its own compaction once the install is done, in percent of the window. Only the
 * window LitOpenCode configures gives a number (`reconfigure` is true when this install writes it); otherwise null.
 */
export function hostCompactionPercent(config: Record<string, unknown> | null, reconfigure: boolean): number | null {
  try {
    return inspectHostCompactionPoint(reconfigure ? applyHostLimits(config) : config).percent;
  } catch {
    return null;
  }
}

/** Asked only for a person at a terminal who gave no flag; `--yes`, CI, pipes and dry runs never ask. */
export function asksHandoffDial(promptMode: PermissionPromptMode, dryRun: boolean, flag: DialValue | undefined): boolean {
  return flag === undefined && shouldPromptForInstallChoice(promptMode, dryRun);
}

const cardNote = "When the chat fills up, LIT writes a handoff note so nothing is lost. At how much context? LitOpenCode then compacts the chat and loads the note back.";

/** The chosen value, or undefined when the answer leaves the value as it was. */
export async function askAutoHandoff(input: {
  readonly current: DialValue;
  readonly hostPercent: number | null;
  readonly cards?: InstallCards;
}): Promise<DialValue | undefined> {
  const { current, hostPercent, cards } = input;
  const warn = (value: number | null): string | undefined =>
    value !== null && hostPercent !== null && value >= hostPercent
      ? `OpenCode compacts by itself at about ${String(hostPercent)}%. At ${String(value)}% or more it goes first, so the note has no time to be written.`
      : undefined;
  let chosen: DialValue;
  if (cards !== undefined) {
    const picked = await cards.dial({
      title: "Auto handoff",
      note: cardNote,
      initial: current === "off" ? null : current,
      min: dialMin,
      max: dialMax,
      goodStart: defaultAutoHandoff.percent,
      warn
    });
    chosen = picked === null ? "off" : picked;
  } else {
    const reader = createPromptReader();
    try {
      process.stdout.write("\nAuto handoff: when the chat fills up, LIT writes a handoff note and then compacts the chat.\n");
      const answer = (await reader.question(`At what context percent (${String(dialMin)}-${String(dialMax)}) or off [${dialLabel(current)}]: `)).trim();
      if (answer === "") return undefined;
      const parsed = parseDialValue(answer);
      if (parsed === undefined) throw new Error(`Invalid auto handoff: ${answer}. Use ${String(dialMin)}-${String(dialMax)} or off.`);
      chosen = parsed;
      const note = typeof chosen === "number" ? warn(chosen) : undefined;
      if (note !== undefined) process.stdout.write(note + "\n");
    } finally {
      reader.close();
    }
  }
  return chosen === current ? undefined : chosen;
}
