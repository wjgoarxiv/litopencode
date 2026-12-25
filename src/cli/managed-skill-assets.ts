import { readFileSync } from "node:fs";
import type { LitOpenCodeRuntimeSkillId } from "../skills.ts";
import { renamedSkillIds } from "../skill-renames.ts";

// A skill becomes "managed" when it ships assets beyond SKILL.md: the installer then reproduces its
// local tree and both exact-tree gates pin the file set. External canonical roots stay unchanged in
// the package and install as a private canonical/ subtree of their native wrapper. lit-plan joined this list when it gained
// scripts/scaffold-plan.mjs, because the skill invokes that script by skill-root path and a script
// that does not install cannot be invoked. lit-code, debugging and lsp-setup joined for the same reason:
// their SKILL.md bodies link references/ trees that an unmanaged install left behind. lit-crucible joined with
// references/premortem.md, which its mid-run offer reaches through the skill tool.
export type ManagedSkillId =
  | "lit-code"
  | "debugging"
  | "lsp-setup"
  | "lit-crucible"
  | "lit-brainstorm"
  | "ultra-brainstorm"
  | "lit-team"
  | "lit-hijack"
  | "lit-adhd"
  | "lit-comprehend"
  | "lit-handoff"
  | "lit-plan"
  | "browser-drive"
  | "lit-humanizer"
  | "autoresearch"
  | "autoconference"
  | "wikify";

export type CanonicalManagedAsset = {
  readonly path: string;
  readonly sha256: string;
};

export type ManagedSkillDefinition = {
  readonly distributionFiles: readonly string[];
  /** Canonical assets may live outside the native skill wrapper, at this path relative to it. */
  readonly canonicalRoot?: string;
  readonly canonicalFiles: readonly CanonicalManagedAsset[];
};

export type ManagedVendorAsset = CanonicalManagedAsset;

type ManagedSkillManifest = {
  readonly schemaVersion: 1;
  readonly renamedSkills?: Readonly<Partial<Record<LitOpenCodeRuntimeSkillId, string | readonly string[]>>>;
  readonly vendorFiles?: readonly ManagedVendorAsset[];
  readonly skills: Readonly<Record<ManagedSkillId, ManagedSkillDefinition>>;
};

const manifestUrl = new URL("../../skills/managed-skill-manifest.json", import.meta.url);
const managedSkillManifest = JSON.parse(readFileSync(manifestUrl, "utf8")) as ManagedSkillManifest;

if (managedSkillManifest.schemaVersion !== 1) {
  throw new Error(`Unsupported managed-skill manifest schema: ${String(managedSkillManifest.schemaVersion)}`);
}

export function managedSkillDefinition(id: LitOpenCodeRuntimeSkillId): ManagedSkillDefinition | undefined {
  if (
    id !== "lit-code" &&
    id !== "debugging" &&
    id !== "lsp-setup" &&
    id !== "lit-crucible" &&
    id !== "lit-brainstorm" &&
    id !== "ultra-brainstorm" &&
    id !== "lit-team" &&
    id !== "lit-hijack" &&
    id !== "lit-adhd" &&
    id !== "lit-comprehend" &&
    id !== "lit-handoff" &&
    id !== "browser-drive" &&
    id !== "lit-humanizer" &&
    id !== "lit-plan" &&
    id !== "autoresearch" &&
    id !== "autoconference" &&
    id !== "wikify"
  ) {
    return undefined;
  }
  return managedSkillManifest.skills[id];
}

export function managedVendorAssets(): readonly ManagedVendorAsset[] {
  return managedSkillManifest.vendorFiles ?? [];
}

export function previousManagedSkillId(id: LitOpenCodeRuntimeSkillId): string | undefined {
  const previous = managedSkillManifest.renamedSkills?.[id];
  const expected = Object.entries(renamedSkillIds).find(([canonical]) => canonical === id)?.[1];
  const first = Array.isArray(previous) ? previous[0] : previous;
  if (first !== expected) throw new Error(`Managed skill rename manifest drift: ${id}`);
  return first;
}

export function assetPathsForManagedSkill(id: LitOpenCodeRuntimeSkillId): readonly string[] {
  const definition = managedSkillDefinition(id);
  if (definition === undefined) return [];
  return [
    ...definition.distributionFiles.filter((relativePath) => relativePath !== "SKILL.md"),
    ...(definition.canonicalRoot === undefined ? definition.canonicalFiles.map((asset) => asset.path) : [])
  ];
}

export function expectedManagedSkillFiles(id: LitOpenCodeRuntimeSkillId): readonly string[] {
  const definition = managedSkillDefinition(id);
  return definition === undefined
    ? ["SKILL.md"]
    : [
        ...definition.distributionFiles,
        ...(definition.canonicalRoot === undefined ? definition.canonicalFiles.map((asset) => asset.path) : [])
      ];
}

export const installedCanonicalDirectory = "canonical";

export function nativeManagedSkillReferences(id: LitOpenCodeRuntimeSkillId, content: string): string {
  const root = managedSkillDefinition(id)?.canonicalRoot;
  return root === undefined ? content : content.replaceAll(root, `./${installedCanonicalDirectory}`);
}

export function expectedInstalledSkillFiles(id: LitOpenCodeRuntimeSkillId): readonly string[] {
  const definition = managedSkillDefinition(id);
  return definition?.canonicalRoot === undefined
    ? expectedManagedSkillFiles(id)
    : [
        ...definition.distributionFiles,
        ...definition.canonicalFiles.map((asset) => `${installedCanonicalDirectory}/${asset.path}`)
      ];
}

export function isRecursivelyManagedSkill(id: LitOpenCodeRuntimeSkillId): id is ManagedSkillId {
  return managedSkillDefinition(id) !== undefined;
}

// Every runtime skill id must map to a capability-shaped trigger, because this string is the ONLY
// thing the host reads when deciding whether to surface a skill. A name-echo description ("trigger
// when the user asks for <id>") fires only when the user already knows the skill exists, so it never
// surfaces the skill at the moment it is needed. The record is total by type: adding a runtime skill
// id without writing its trigger is a compile error, not a silent fallback.
const skillDiscoveryDescriptions = Object.freeze({
  "workflow-loop":
    "Trigger when the user wants a multi-step LitOpenCode work loop started, resumed or kept running (bare `lit`, `/lit`, `/litwork`, \"keep going\"), or hands over a whole feature, fix or ticket to carry through to done: build, test, verify on the real path, clean up, report (\"end to end\", \"끝까지 해줘\"). Not for a question, an explanation or a one-line snippet.",
  litgoal:
    "Trigger when work needs a finish line that outlives the current turn — litgoal sets and keeps it, lit-loop and start-work run toward it: binding a goal with checkable criteria, reading or appending the `.litopencode/litgoal` ledger, resuming a schema-3 bounded-authority work record, or answering \"what was I working on\" from durable state rather than chat memory.",
  "agent-roster":
    "Trigger when deciding which OpenCode agent should do the work, and the moment work is about to be split across several lanes: before delegating through the task tool, when a request fans out into plan, build, review, research or verify lanes, or when the user asks which agents exist. Lanes are depth-one, with non-overlapping slices and every lane's evidence aggregated.",
  "lit-plan":
    "Trigger when the user asks for a plan, checklist, approach, or design before implementation, or when a request is large or risky enough that execution must not start until scope, non-goals, ordered action/output/verification items, and a falsifiable DoneClaim are agreed. Do not trigger to perform the work itself.",
  "start-work":
    "Trigger when an approved plan or an explicit go-ahead already exists and implementation should begin or resume — \"start work\", \"execute the plan\", \"pick up where we left off\" — so the loop runs in verifiable slices with delegation lanes, evidence, and an independent verifier before any completion claim.",
  "review-work":
    "Trigger when something must be judged rather than produced: a patch, diff, PR or open changes to check for defects, risks or merge readiness (\"review this\", \"is this safe to merge\", \"리뷰해줘\", \"검토해줘\"); a draft plan needing a PASS / ITERATE / NEEDS-CONTEXT verdict; or finished work needing the five-lane check before done. Not for general git questions.",
  litresearch:
    "Trigger when a question needs sourced investigation rather than recall — comparing options, confirming whether a library, API, or behavior actually works as claimed, gathering public evidence across several sources — so verified facts, hypotheses, contradictions, and residual uncertainty stay separated before a verdict.",
  "reference-benchmark-claims":
    "Trigger before writing any comparative or superiority claim about this package — \"faster than\", \"better than\", \"always wins\", \"무조건\" — so the wording is classified against the measured benchmark suite and universal all-task claims are blocked rather than shipped.",
  "native-goal-verdict":
    "Trigger when someone assumes the OpenCode host has a built-in goal primitive — asking for `/goal`, native goal tracking, or host-side objective state — so the answer reflects the verified host capability and routes to LitOpenCode durable goal state instead of promising an integration that does not exist.",
  "doctor-installer":
    "Trigger when the plugin itself must be installed, inspected, repaired, or previewed: \"install litopencode\", missing commands or skills after an update, a plugin that will not load, editing `litopencode.json` routes, or testing an unpublished local checkout before it reaches a registry.",
  "search-workflow-ideas":
    "Trigger when planning how to retrieve something from public sources — choosing a route, deciding what counts as evidence for a retrieval claim, or setting the A/B probes that must prove a behavior change across the CLI, plugin, command, tool, and package surfaces.",
  "lit-fetch":
    "Trigger when a public HTTP(S) page, README, raw file, or API response must actually be fetched, so retrieval runs through the SSRF guards and returns a typed verdict, and so authentication, paywall, rate-limit, consent, and challenge boundaries become stop conditions instead of improvised workarounds.",
  "release-guardrails":
    "Trigger before any release-shaped action — version bump, tag, publish, changelog, \"is this ready to ship\" — so vocabulary scanning, version lockstep, and a real dry-pack manifest run before the claim is made and publication stays behind explicit user approval.",
  "lit-init":
    "Trigger when a repository needs agent-facing guidance created or refreshed: \"set up AGENTS.md\", \"document this repo for agents\", onboarding an unfamiliar codebase, or a restructure that left directory guidance stale and misleading.",
  "lit-brainstorm":
    "Trigger when the question is still open and the user wants options before a decision (\"any ideas for\", \"how else could we do this\", \"brainstorm\", `lit idea`, `lit brainstorm`): many options generated, clustered, scored and narrowed to a short list with trade-offs, then one hand-off. Not to plan a chosen thing, interview toward one spec, or implement.",
  "ultra-brainstorm":
    "Trigger when the user asks for `ultra-brainstorm` or `lit ultra-brainstorm` — a wide question where missing a direction is expensive and many cheap idea lanes should be fanned out, reduced and judged into a sorted top list. Ask the launch question with the cost first. Do not trigger for an everyday \"give me options\" (lit-brainstorm), to plan a chosen thing, or to implement.",
  "lit-team":
    "Trigger when the user types `lit team <goal>` or `/lit-team`, or asks for a team of agents, coordinated parallel work or member briefs — so this session splits the goal, picks task-tool subagents, batches, git worktrees or herdr panes, briefs and watches the members, merges, re-verifies and returns one report. Do not trigger for a single one-shot delegation, which needs no team.",
  "lit-hijack":
    "Trigger when the user wants the technique in someone else's published work (an X post, repo, gist, blog post, PDF, transcript) ported into their own skill or system (\"hijack this\", \"port this technique\", `lit hijack`, `lit 하이재킹`): captured with provenance, licence-gated, rebuilt source-free and proven on the real surface. Not to find sources, brainstorm or copy text.",
  "lit-adhd":
    "Trigger when the user asks where things stand or what they must do now (`lit now`, \"What should I do now?\", \"현재 상황은?\"), or lost the thread or comes back to earlier work (\"where was I\", \"recap\") — via `lit now`, `lit adhd`, `lit adhd recap`, `lit rewind` or the old `lit recap`: a read-only verdict card with one next step that `go` follows, the KPI board on `detail`, the project map on `recap`.",
  "lit-crucible":
    "Trigger before planning when the approach itself is uncertain, contested, or expensive to reverse — competing designs, hidden coupling, a request to pressure-test assumptions or find what will go wrong — so independent read-only lanes attack the idea and only surviving evidence-backed insights reach lit-plan.",
  refactor:
    "Trigger when code should change shape without changing behavior: extracting, renaming, deduplicating, splitting an overgrown module, or paying down structure the user calls messy or hard to follow — so the behavior boundary is pinned by before/after checks and feature work is not smuggled into the diff.",
  "lit-burnoff":
    "Trigger when text or code reads as machine-written and should not — comments restating the code, hedging filler, decorative headings, invented emphasis — or when the user asks to \"clean this up\", \"make it less AI\", or strip generated padding, while facts, APIs, tests, and accessibility behavior stay intact.",
  "lit-burnoff-file":
    "Trigger right after a single source file was edited and should be cleaned against its own diff — restated comments, hedging filler, unused scaffolding, an abstraction introduced for one call site — without touching any other file or changing what the code does.",
  "comment-checker":
    "Trigger right after an edit added or changed comments, to decide per comment whether it survives: delete anything that restates the line below it, keep anything that records a reason, a constraint, or a trap the code cannot state itself.",
  "lit-code":
    "Trigger whenever code is being written or changed — implementing a feature, fixing a defect, adding a test, wiring a surface — so the smallest correct change wins over an invented abstraction and the change is paired with a real-surface probe before it is claimed done.",
  debugging:
    "Trigger when something is broken and the cause is not yet known — a failing test, a stack trace, a wrong result, \"it worked yesterday\", flaky or intermittent behavior, a fix that did not take — so the failure is reproduced and the mechanism proven before any code is edited.",
  "lit-commit":
    "Trigger for any git operation or question: staging, committing, branching, diff review, an unexpectedly dirty worktree, rebase or history inspection, or preparing a PR — so state is inspected before it is mutated and no commit, push, tag, reset, clean, or history rewrite happens without explicit authorization.",
  lsp:
    "Trigger when a code question is better answered by the language server than by reading files — real diagnostics after an edit, where a symbol is defined, who calls it, what a type actually resolves to — and when a rename or signature change needs its true blast radius before it is made.",
  "lsp-setup":
    "Trigger when the file type being edited has no language server behind it — diagnostics come back empty for a language the host does not serve, or the user asks why there are no errors, no go-to-definition, no rename — so the gap is named and a compiler or test fallback replaces the missing signal.",
  rules:
    "Trigger before editing an unfamiliar repository, or when the user invokes house style, conventions, or \"the rules\" — so the shipped rule files are located and ordered before code is written rather than discovered by a reviewer afterwards.",
  "deep-interview":
    "Trigger when a request is too broad or underspecified to plan — \"make it better\", \"add auth\", \"build the dashboard\", a one-line feature ask with no acceptance criteria — so the forks that change scope, risk, or acceptance get settled into a decision-complete brief before lit-plan starts.",
  "browser-drive":
    "Trigger only when the answer lives in a running page and the user explicitly asked to drive one: the exact `browser-drive` name, or a page task no document can settle. LitOpenCode bundles no browser: probe the driver by identity and stop at a BLOCKED_BROWSER_DRIVER_* verdict rather than substitute a fetch. A mention of a browser or URL is not a request; how a surface looks is visual-qa.",
  "structural-search":
    "Trigger when the target of a search or rewrite is a syntax SHAPE rather than a string (\"find every call site that passes a callback\", \"rewrite these imports\", any codemod), so the query survives line breaks and comments that defeat a regex, or when a text search gave a match set nobody trusts. LitOpenCode bundles no engine: probe by identity, label a textual fallback as textual.",
  "lit-humanizer":
    "Trigger when a reader-facing draft needs a focused prose revision — translated-sounding or templated wording, a request to 자연스럽게 / 다듬기 / revise for the reader, or review of documentation, reports, slides, comments, or README text — while preserving meaning, facts, citations, useful qualifiers, and the author's voice.",
  "lit-comprehend":
    "Trigger when the user needs to UNDERSTAND completed work rather than just see its status — after a long agent session, an overnight lit-loop, or a multi-file change — so the answer is a self-contained explainer with delta-anchored themes, intuition-first diagrams, and a micro-world, not a chronological recap.",
  "lit-handoff":
    "Trigger only for explicit `/lit-handoff`, an exact bare `handoff` message, or native selection by the exact `lit-handoff` id.",
  "lit-scientific-visualization":
    "Moved to wjgoarxiv-skills (figures). Select when the user asks for a plot, chart or publication figure of measured data, or on the exact id; this pointer offers a one-answer install and plots nothing.",
  "lit-diagram-drawer":
    "Moved to wjgoarxiv-skills (figures). Select when the user asks for an architecture map, workflow, schema, timeline or conceptual chart; this pointer says where the diagram skill went, offers a one-answer install, and draws nothing.",
  "lit-schematic":
    "Moved to wjgoarxiv-skills (figures). Select when the user asks to draw a P&ID, PFD, apparatus figure or isometric cutaway of real equipment; this pointer offers a one-answer install and draws nothing.",
  "lit-pptx":
    "Moved to wjgoarxiv-skills (decks). Select for a PowerPoint deck or slides, including a bounded lit slide request; this pointer offers a one-answer install and builds no deck.",
  "lit-typographic-motion":
    "Moved to wjgoarxiv-skills (video-covers). Select for a new film, kinetic type piece or README cover loop; this pointer offers a one-answer install and renders nothing.",
  "lit-docx":
    "Moved to wjgoarxiv-skills (documents). Select for a Word report, proposal or document, including a bounded lit report request; this pointer offers a one-answer install and writes no document.",
  "lit-xlsx":
    "Moved to wjgoarxiv-skills (sheets). Select for an Excel workbook or spreadsheet, including a bounded lit spreadsheet request; this pointer offers a one-answer install and builds no workbook.",
  "readme-studio":
    "Moved to wjgoarxiv-skills (video-covers). Select by native skill name for README Studio covers and outlined title type; this pointer offers a one-answer install.",
  "frontend-ui-ux":
    "Moved to wjgoarxiv-skills (design). Trigger when interface work is described (design, build or restyle a page, screen, layout or component) or on the exact `frontend-ui-ux` id; this pointer offers a one-answer install and builds nothing.",
  "visual-qa":
    "Moved to wjgoarxiv-skills (design). Trigger on an explicit `visual-qa` request or a check of how a rendered surface looks; this pointer offers a one-answer install and gives no visual verdict.",
  autoresearch:
    "Trigger when a measurable objective needs repeated hypothesis, experiment, evaluation, and keep/revert decisions, or when its debug, fix, learn, plan, predict, reason, scenario, security, or readiness modes fit the request.",
  autoconference:
    "Trigger when several genuinely independent research lanes should explore partitions and exchange peer-reviewed packets; block rather than role-play when the current root lacks real OpenCode task capability.",
  wikify:
    "Trigger when the current project needs a maintained local markdown wiki: initialize structure, ingest inert sources, query grounded pages, save durable context, or lint provenance, navigation, contradictions, and drift."
} satisfies Record<LitOpenCodeRuntimeSkillId, string>);

export function managedSkillDiscoveryDescription(id: LitOpenCodeRuntimeSkillId): string {
  return skillDiscoveryDescriptions[id];
}
