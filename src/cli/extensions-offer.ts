import fs from "node:fs/promises";
import path from "node:path";
import { extensionsLaterCommand, extensionsOneLineFor, extensionsShelfUrl, packWhatFor, pendingExtensionsNoticeName } from "../extensions-notice.ts";
import { extensionFamilies } from "../moved-skills.ts";
import { litOpenCodeConfigFileForOpenCodeRoot } from "../state.ts";
import { storeLitRawSetting } from "./agent-file.ts";
import { inspectExtensions, runExtensionsCommand } from "./extensions.ts";
import type { ExtensionsIo } from "./extensions-consent.ts";
import { readJsonObjectIfPresent } from "./json.ts";

// The end of `litopencode install` and of an interactive `litopencode update`: the extension pack is offered with one
// y/N instead of a list of commands. A Yes installs it (the same code as `extensions install --yes`); a No, or Enter,
// skips it and is remembered in litopencode.json as `extensionsOffer: "declined"`, so the next update does not ask.
// The product's own --yes is not consent, and a run without a terminal prints one line and asks nothing.

export const extensionsOfferSetting = "extensionsOffer";

export type OfferState = "none" | "installed" | "declined" | "failed" | "not-asked";
export type OfferOutcome = { readonly state: OfferState; readonly lines: readonly string[] };

/** The question, written once for the plain prompt and for the install card. */
export type OfferQuestion = { readonly title: string; readonly note: string };

/** Who answers: a person at a terminal. `ask` is the plain prompt or a card; absent means nobody is asked. */
export type OfferIo = { readonly interactive: boolean; readonly ask: (question: OfferQuestion) => Promise<boolean> };

const laterCommand = extensionsLaterCommand;

/** The plain prompt for a terminal without cards. */
export function plainOfferIo(io: ExtensionsIo): OfferIo {
  return { interactive: io.interactive, ask: (question) => io.ask(`LitFamily extensions: ${question.note}`, `${question.title} [y/N] `) };
}

type Pack = { readonly ids: readonly string[]; readonly left: readonly string[]; readonly skillsRoot: string };

/** The extensions this run would add: the ones with no folder of the user's and no same-name skill elsewhere. */
async function pendingPack(root: string, workDir: string): Promise<Pack> {
  const report = await inspectExtensions(root, workDir);
  const ids = report.extensions.filter((entry) => entry.state === "not-installed" && entry.competing.length === 0).map((entry) => entry.id);
  const left = report.extensions.filter((entry) => entry.state !== "installed" && !ids.includes(entry.id)).map((entry) => entry.id);
  return { ids, left, skillsRoot: path.join(report.root, "skills") };
}

export async function extensionsOfferDeclined(root: string): Promise<boolean> {
  try {
    return (await readJsonObjectIfPresent(litOpenCodeConfigFileForOpenCodeRoot(root)))?.[extensionsOfferSetting] === "declined";
  } catch {
    return false;
  }
}

/** Whether an interactive install would ask: used to count the question cards before the first one is drawn. */
export async function willOfferExtensions(root: string, workDir: string = process.cwd()): Promise<boolean> {
  if (await extensionsOfferDeclined(root)) return false;
  return (await pendingPack(root, workDir).catch(() => ({ ids: [] as string[] }))).ids.length > 0;
}

/** Takes the relay for the next session away: a person has answered, so the agent must not ask again. */
export async function dropPendingExtensionsNotice(root: string): Promise<void> {
  await fs.rm(path.join(root, pendingExtensionsNoticeName), { force: true }).catch(() => undefined);
}

function packQuestion(pack: Pack): OfferQuestion {
  return {
    title: "Install the LitFamily extension pack now?",
    note:
      `It adds ${pack.ids.length} skills (${packWhatFor(pack.ids)}), ` +
      `copied from ${extensionsShelfUrl} into ${pack.skillsRoot}. Your own same-name folders stay as they are; nothing is deleted.` +
      (pack.ids.some((id) => extensionFamilies[id as keyof typeof extensionFamilies] === "3dscenes") ? " Rendering the 3D scenes needs Blender, which the pack does not install." : "")
  };
}

export async function offerExtensionsPack(input: {
  readonly root: string;
  readonly env: NodeJS.ProcessEnv;
  readonly workDir?: string;
  readonly assumeYes: boolean;
  readonly dryRun: boolean;
  readonly io?: OfferIo;
}): Promise<OfferOutcome> {
  const workDir = input.workDir ?? process.cwd();
  if (input.dryRun) return { state: "none", lines: [] };
  if (await extensionsOfferDeclined(input.root)) return { state: "none", lines: [] };
  let pack: Pack;
  try {
    pack = await pendingPack(input.root, workDir);
  } catch {
    return { state: "none", lines: [] };
  }
  if (pack.ids.length === 0) return { state: "none", lines: [] };
  // The product's own --yes answers nothing about the pack, and a run without a terminal has nobody to ask.
  if (input.assumeYes || input.io === undefined || !input.io.interactive) return { state: "not-asked", lines: [extensionsOneLineFor(pack.ids)] };

  const answered = await input.io.ask(packQuestion(pack));
  await dropPendingExtensionsNotice(input.root);
  if (!answered) {
    await storeLitRawSetting(input.root, extensionsOfferSetting, "declined").catch(() => undefined);
    return { state: "declined", lines: [`Extensions skipped. Add them later: ${laterCommand}`] };
  }
  const result = await runExtensionsCommand(["install", ...pack.ids, "--yes", "--root", input.root], input.env, workDir);
  if (result.exitCode !== 0) {
    const reason = (result.stderr ?? "").trim().split("\n").filter((line) => line !== "").join(" ");
    return { state: "failed", lines: [`Extensions not installed: ${reason}`, `Try again: ${laterCommand}`] };
  }
  const left = pack.left.length === 0 ? [] : [`Left alone (your own folder or a same-name skill elsewhere): ${pack.left.join(", ")}.`];
  return {
    state: "installed",
    lines: [`Extensions installed: ${pack.ids.join(", ")}.`, ...left, "Start a new OpenCode session to load them."]
  };
}
