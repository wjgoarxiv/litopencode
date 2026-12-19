// The skill plan of a `lit <prompt>` message. The routing cascade in activation-routing.ts still picks ONE
// mode, first match wins; a bare `lit <task>` routes to lit-loop, the base loop. This module turns every other
// content route the same prompt matched into a companion (cascade order, no duplicates; only past 8 companions
// or a block over skillPlanByteLimit is one cut, and each cut is named), adds lit-crucible when the ask is a large
// or risky design, and writes the block the model reads: each planned skill is required, loaded with OpenCode's
// native skill tool when its part starts or skipped on one `Skills: <id> skip: <reason>` line, plus at most one from a
// short catalog of what is installed here. A cored companion (skill-cores.ts) also brings its working core and
// the one-line `Skills: <id> use|skip` decision asked for before the first file change. skill-plan-check.ts checks that at turn end. `lit +viz +ui <task>` names
// the plan outright.
//
// A moved skill (the ten LitFamily extensions in wjgoarxiv-skills) is offered only when its extension copy is
// installed for this OpenCode, which the extension receipt in the skills folder proves; otherwise the plan says
// once how to install it. A read-only primary never gains a companion that writes.
import fs from "node:fs";
import path from "node:path";
import { movedSkillFamilies, type MovedSkillId } from "./moved-skills.ts";
import { coresFor, coresMaxBytes, skillCores } from "./skill-cores.ts";

/** More companions than this are cut from the end, each named. */
export const skillPlanCompanionLimit = 8;
/**
 * A plan block longer than this drops companions from the end until it fits, each named: 3000 bytes for the
 * plan itself plus the companion cores' own budget, so cores never push a companion out of an ordinary plan.
 */
export const skillPlanByteLimit = 3000 + coresMaxBytes;

/** `lit +<alias>` names: short words a user can type without looking anything up. */
export const skillPlanAliases: Readonly<Record<string, string>> = Object.freeze({
  viz: "lit-scientific-visualization",
  plot: "lit-scientific-visualization",
  ui: "frontend-ui-ux",
  design: "frontend-ui-ux",
  qa: "visual-qa",
  crucible: "lit-crucible",
  plan: "lit-plan",
  research: "litresearch",
  review: "review-work",
  debug: "debugging",
  deck: "lit-pptx",
  slides: "lit-pptx",
  pptx: "lit-pptx",
  doc: "lit-docx",
  docx: "lit-docx",
  xlsx: "lit-xlsx",
  excel: "lit-xlsx",
  sheet: "lit-xlsx",
  diagram: "lit-diagram-drawer",
  schematic: "lit-schematic",
  motion: "lit-typographic-motion",
  video: "lit-typographic-motion",
  readme: "readme-studio",
  ast: "structural-search",
  refactor: "refactor",
  brainstorm: "lit-brainstorm",
  ultra: "ultra-brainstorm",
  humanize: "lit-humanizer",
  commit: "lit-commit"
});

/** One "use when" line per skill the catalog may offer. Moved skills appear only when installed. */
export const skillPlanCatalog: Readonly<Record<string, string>> = Object.freeze({
  "lit-plan": "a decision-complete plan before code",
  "lit-crucible": "pressure-test a large or risky design before planning",
  "lit-brainstorm": "options for an open question, scored to a short list",
  "ultra-brainstorm": "hundreds of cheap idea lanes, then a judged top list",
  litresearch: "prior work and primary sources, with references",
  "review-work": "findings-first review of a diff or branch",
  debugging: "reproduce, localize and fix a failure",
  refactor: "behaviour-preserving restructure",
  "structural-search": "syntax-shaped search or codemod",
  "lit-humanizer": "rewrite prose in the writer's own voice",
  "lit-commit": "commits and git history work",
  "browser-drive": "act in a real browser page",
  "lit-pptx": "a finished .pptx deck",
  "lit-docx": "a finished .docx document",
  "lit-xlsx": "a finished .xlsx workbook",
  "lit-diagram-drawer": "a conceptual diagram (architecture, flow, timeline)",
  "lit-schematic": "a physical schematic (P&ID, PFD, apparatus, cutaway)",
  "lit-scientific-visualization": "a publication figure of measured data",
  "frontend-ui-ux": "build or restyle an interface",
  "visual-qa": "check a built interface at several sizes",
  "lit-typographic-motion": "a short kinetic-type film or README cover loop",
  "readme-studio": "a factual README with an inspected cover"
});

/** Skills that only read. A plan led by a read-only primary keeps only companions from this set. */
export const readOnlySkills: ReadonlySet<string> = new Set([
  "lit-adhd",
  "review-work",
  "litresearch",
  "lit-brainstorm",
  "ultra-brainstorm",
  "lit-crucible"
]);
const readOnlyPrimaries: ReadonlySet<string> = new Set(["lit-adhd", "review-work", "litresearch", "lit-brainstorm", "ultra-brainstorm"]);

const extensionReceipt = ".litfamily-extension.json";

const isMoved = (id: string): id is MovedSkillId => Object.hasOwn(movedSkillFamilies, id);

/**
 * The moved skills whose extension copy is installed in this OpenCode: a receipt written by
 * `litopencode extensions install` (or the manual receipt line) for the same id and the litopencode variant.
 * Any unreadable record reads as not installed.
 */
export function installedExtensionSkills(configRoot: string): ReadonlySet<string> {
  const found = new Set<string>();
  for (const id of Object.keys(movedSkillFamilies)) {
    try {
      const file = path.join(configRoot, "skills", id, extensionReceipt);
      if (!fs.lstatSync(file).isFile()) continue;
      const record = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
      if (record.id === id && record.variant === "litopencode") found.add(id);
    } catch { // no-excuse-ok: catch -- a missing or torn receipt means the extension is not installed.
      continue;
    }
  }
  return found;
}

export type SkillHatch = {
  readonly skills: readonly string[];
  readonly unknown: readonly string[];
  readonly rest: string;
};

const hatchPattern = /(?:^|\s)lit(?:work|opencode)?((?:\s+\+[A-Za-z][A-Za-z-]{0,30})+)(?=\s|$)/gu;

/**
 * `lit +viz +ui <task>`: the forced skills in the user's order, unknown names, and the text without them.
 * `active` is the same text with quoted and fenced parts blanked to spaces (same length); the hatch is the
 * last one found there, and exactly that one is removed from `text`, so the plan read and the plan removed
 * are always the same. A quoted or pasted earlier hatch stays in the text as it was.
 */
export function parseSkillHatch(text: string, active: string = text): SkillHatch | undefined {
  const match = [...active.matchAll(hatchPattern)].at(-1);
  if (match === undefined) return undefined;
  const skills: string[] = [];
  const unknown: string[] = [];
  for (const token of match[1].trim().split(/\s+/u)) {
    const name = token.slice(1).toLowerCase();
    const id = skillPlanAliases[name] ?? (Object.hasOwn(skillPlanCatalog, name) ? name : undefined);
    if (id === undefined) unknown.push(name);
    else if (!skills.includes(id)) skills.push(id);
  }
  const namesEnd = match.index + match[0].length;
  const rest = `${text.slice(0, namesEnd - match[1].length)}${text.slice(namesEnd)}`;
  return { skills, unknown, rest };
}

/** The same text with a `lit +…` plan removed, so routing reads the task and never the plan names. */
export function withoutSkillHatch(text: string, active: string = text): string {
  return parseSkillHatch(text, active)?.rest ?? text;
}

// Large or risky design asks: lit-crucible joins as the first companion. A request to explain or describe stays out.
const riskyDesignAsk = /(?<![a-z])(?:redesign(?:ing)?|re-?architect(?:ure|ing)?|architecture|migrat(?:e|ion|ing)|overhaul(?:ing)?)(?![a-z])|재설계|설계|아키텍처|마이그레이션|전면\s?개편/u;
const explainAsk = /(?<![a-z])(?:explain|describe|summari[sz]e|what\s+is)(?![a-z])|설명|요약/u;
const deliverables: ReadonlySet<string> = new Set([
  "lit-pptx",
  "lit-docx",
  "lit-xlsx",
  "frontend-ui-ux",
  "lit-scientific-visualization",
  "lit-diagram-drawer",
  "lit-schematic",
  "lit-typographic-motion",
  "readme-studio"
]);

export function wantsCrucible(raw: string, ids: readonly string[]): boolean {
  if (explainAsk.test(raw)) return false;
  return riskyDesignAsk.test(raw) || ids.filter((id) => deliverables.has(id)).length >= 3;
}

export type SkillPlanEntry = {
  readonly id: string;
  readonly moved: boolean;
  readonly installed: boolean;
};

export type SkillPlan = {
  readonly entries: readonly SkillPlanEntry[];
  readonly dropped: readonly { readonly id: string; readonly why: string }[];
  readonly forced: boolean;
  readonly unknown: readonly string[];
  readonly readOnly: boolean;
  /** Set only when the block was over its byte limit: the catalog is left out and `cut` names the companions dropped. */
  readonly budget?: { readonly bytes: number; readonly cut: readonly string[] };
};

/**
 * The ordered plan. `primary` is the routed skill; `companions` are the other matched routes in cascade order;
 * `forced` (from parseSkillHatch) replaces the companions. Undefined when the plan is the primary alone, so an
 * ordinary prompt's activation text stays exactly as it was.
 */
export function buildSkillPlan(input: {
  readonly primary: string;
  readonly companions?: readonly string[];
  readonly forced?: SkillHatch;
  readonly raw?: string;
  readonly installed?: ReadonlySet<string>;
}): SkillPlan | undefined {
  const { primary, forced } = input;
  const installed = input.installed ?? new Set<string>();
  const readOnly = readOnlyPrimaries.has(primary);
  const dropped: { id: string; why: string }[] = [];
  let picked = forced === undefined ? (input.companions ?? []).filter((id) => id !== primary) : forced.skills.filter((id) => id !== primary);
  if (forced === undefined && !readOnly && primary !== "lit-crucible" && !picked.includes("lit-crucible") && wantsCrucible(input.raw ?? "", [primary, ...picked])) {
    picked = ["lit-crucible", ...picked];
  }
  picked = [...new Set(picked)].filter((id) => {
    if (readOnly && !readOnlySkills.has(id)) {
      dropped.push({ id, why: `${primary} is read-only` });
      return false;
    }
    return true;
  });
  for (const id of picked.slice(skillPlanCompanionLimit)) dropped.push({ id, why: `more than ${skillPlanCompanionLimit} companions` });
  picked = picked.slice(0, skillPlanCompanionLimit);
  if (picked.length === 0 && forced === undefined) return undefined;
  const entries = [primary, ...picked].map((id) => ({
    id,
    moved: isMoved(id),
    installed: isMoved(id) ? installed.has(id) : true
  }));
  return { entries, dropped, forced: forced !== undefined, unknown: forced?.unknown ?? [], readOnly };
}

/** The plan line, e.g. `Skill plan: 1 lit-loop (primary) → 2 lit-scientific-visualization (not installed: …)`. */
export function skillPlanLine(plan: SkillPlan): string {
  const missing = plan.entries.filter((entry) => entry.moved && !entry.installed).map((entry) => entry.id);
  let named = false;
  const label = (entry: SkillPlanEntry, index: number): string => {
    const lead = index === 0 ? " (primary)" : "";
    if (!entry.installed) {
      if (named) return `${entry.id}${lead} (not installed)`;
      named = true;
      return `${entry.id}${lead} (not installed: ask y/N, then litopencode extensions install ${missing.join(" ")} --yes)`;
    }
    return `${entry.id}${lead}`;
  };
  return `Skill plan: ${plan.entries.map((entry, index) => `${index + 1} ${label(entry, index)}`).join(" → ")}`;
}

/** The plan's skill ids, bare. */
export function skillPlanIds(plan: SkillPlan | undefined): readonly string[] {
  return plan === undefined ? [] : plan.entries.map(({ id }) => id);
}

function catalogLines(plan: SkillPlan, installed: ReadonlySet<string>): string[] {
  const inPlan = new Set(plan.entries.map(({ id }) => id));
  return Object.entries(skillPlanCatalog)
    .filter(([id]) => !inPlan.has(id))
    .filter(([id]) => !plan.readOnly || readOnlySkills.has(id))
    .filter(([id]) => !isMoved(id) || installed.has(id))
    .map(([id, use]) => `${id} — ${use}`);
}

/** The skills the turn-end check holds the model to: every installed entry after the primary. */
export function skillPlanRequired(plan: SkillPlan | undefined): readonly string[] {
  return plan === undefined ? [] : plan.entries.slice(1).filter((entry) => entry.installed).map(({ id }) => id);
}

/**
 * The companions whose core rides in the block: bundled, installed skills with a core, in a plan led by a
 * primary that writes. A `lit +debug +refactor …` plan counts too, because debugging, refactor, review-work and
 * lit-humanizer are routed primaries here and reach a plan as companions only when the user names them.
 * review-work comes after the edits, so it is carried but not decided up front.
 */
export function skillPlanCored(plan: SkillPlan): { readonly cored: readonly string[]; readonly decide: readonly string[] } {
  if (plan.readOnly) return { cored: [], decide: [] };
  const cored = plan.entries.slice(1).filter((entry) => !entry.moved && entry.installed && Object.hasOwn(skillCores, entry.id)).map(({ id }) => id);
  return { cored, decide: cored.filter((id) => id !== "review-work") };
}

/** The ids the first-write reminder and the decision line name: the cored companions except review-work. */
export function skillPlanDecide(plan: SkillPlan | undefined): readonly string[] {
  return plan === undefined ? [] : skillPlanCored(plan).decide;
}

function decisionLine(ids: readonly string[]): string {
  return `Before the first file change, write one line \`Skills: ${ids.map((id) => `${id} use`).join(" | ")}\` (or \`<id> skip: <reason>\` for one that does not fit). \`use\` means following its core below. Reading and checks may come first.`;
}

function skillPlanBlock(plan: SkillPlan, installed: ReadonlySet<string>): string {
  const lines = [skillPlanLine(plan)];
  if (plan.forced) {
    lines.push("The user named this plan with `lit +…`: keep it exactly, add nothing and drop nothing.");
    if (plan.unknown.length > 0) lines.push(`Ignored unknown plan names: ${plan.unknown.map((name) => `+${name}`).join(" ")}.`);
  }
  const { cored, decide } = skillPlanCored(plan);
  const cores = coresFor(cored);
  if (decide.length > 0 && cores.length > 0) lines.push(decisionLine(decide));
  lines.push(...cores);
  lines.push("Every skill after the primary is required for this request: load each one with OpenCode's native skill tool when its part of the work starts, or skip one that truly does not fit on one line `Skills: <id> skip: <reason>`." + (plan.forced ? "" : " Add at most one skill from the catalog below when the work clearly needs it."));
  for (const { id, why } of plan.dropped) lines.push(`Left out: ${id} (${why}).`);
  if (plan.budget !== undefined && plan.budget.cut.length > 0) lines.push(`Left out to keep this block within ${plan.budget.bytes} bytes: ${plan.budget.cut.join(", ")}.`);
  const missing = plan.entries.filter((entry) => entry.moved && !entry.installed).length > 0;
  lines.push(`State the final plan on the line right after the LIT IGNITED probe line, in the same \`Skill plan: 1 … → 2 …\` form. The primary is already active.${missing ? " A skill marked not installed is not loaded: ask the user one y/N for all of them (default No, their language). On an explicit yes run the install command shown yourself and read each SKILL.md it prints; on no or unclear carry on without it and ask no more this session." : ""} Where OpenCode reports the end of a turn, LitOpenCode sends one reminder naming any planned skill that was neither loaded nor skipped.`);
  const catalog = plan.forced || plan.budget !== undefined ? [] : catalogLines(plan, installed);
  if (catalog.length > 0) lines.push(`Catalog (installed here): ${catalog.join("; ")}.`);
  return `<litopencode-skill-plan>\n${lines.join("\n")}\n</litopencode-skill-plan>`;
}

/**
 * The plan that fits the block budget. Over `byteLimit` bytes, the catalog line goes first, then companions
 * from the end, each named on one line, until it fits. The returned plan is the one the block shows, so the
 * turn-end check asks for the same skills.
 */
export function fittedSkillPlan(plan: SkillPlan, installed: ReadonlySet<string> = new Set(), byteLimit = skillPlanByteLimit): SkillPlan {
  const fits = (candidate: SkillPlan): boolean => Buffer.byteLength(skillPlanBlock(candidate, installed), "utf8") <= byteLimit;
  if (fits(plan)) return plan;
  let fitted: SkillPlan = { ...plan, budget: { bytes: byteLimit, cut: [] } };
  while (fitted.entries.length > 1 && !fits(fitted)) {
    const last = fitted.entries.at(-1) as SkillPlanEntry;
    fitted = { ...fitted, entries: fitted.entries.slice(0, -1), budget: { bytes: byteLimit, cut: [last.id, ...(fitted.budget?.cut ?? [])] } };
  }
  return fitted;
}

/** The model-facing block. Fixed text around the plan; nothing from the prompt is echoed. */
export function skillPlanContext(plan: SkillPlan, installed: ReadonlySet<string> = new Set(), byteLimit = skillPlanByteLimit): string {
  return skillPlanBlock(fittedSkillPlan(plan, installed, byteLimit), installed);
}
