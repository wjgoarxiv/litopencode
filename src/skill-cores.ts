// The working core of each skill a `lit` skill plan can name as a companion: the few steps that decide the
// outcome, carried inside the plan block so the model has them without a skill-tool round trip (a skill that is
// only named is often never loaded). The full skill stays the source for depth; a core never replaces it.
// Plain factual steps, no imperative framing: text injected beside the user's prompt reads best as information.
// test/skill-plan-invoke.test.mjs pins both byte limits.
export const coreMaxBytes = 900;
export const coresMaxBytes = 2400;

export const skillCores: Readonly<Record<string, string>> = Object.freeze({
  debugging: [
    "1. Find the smallest command that shows the failure and keep it as the reproduction.",
    "2. List three or more causes that would explain it, each with the observation that tells it apart from the others.",
    "3. Look at runtime values (test output, a print, a debugger) rather than reasoning from the source alone, and drop the causes they rule out.",
    "4. A cause is confirmed when changing it switches the failure on and off.",
    "5. A test that fails before the fix comes first, then the smallest fix, then the reproduction and the nearby tests again.",
    "6. Prints and temporary files added along the way are removed at the end."
  ].join("\n"),
  refactor: [
    "1. The tests that cover the code run before anything moves; a characterization test pins output that no test pins yet.",
    "2. Public names, signatures and outputs stay the same, so callers outside the change notice nothing.",
    "3. The work goes in small steps (extract, rename, inline), with the same tests after each step.",
    "4. It is finished when every test that passed before still passes and the diff changes structure only."
  ].join("\n"),
  "review-work": [
    "1. The whole diff and the code around it are read before any judgment.",
    "2. Five lanes: scope (only what was asked), tests and evidence, packaging, security, and whether the real surface works.",
    "3. Findings come first, most severe first, each with file:line, what goes wrong and when.",
    "4. A finding counts only when the failing input or state can be named; anything else is a question.",
    "5. Fixes follow the findings, and only when asked."
  ].join("\n"),
  litresearch: [
    "1. The question splits into a few sub-questions, each with the source type that answers it (code, official docs, papers, web).",
    "2. Primary sources win: official docs, source code at a pinned version, the paper itself.",
    "3. Each strong lead is followed one step further to its origin; a claim seen only in a summary stays unverified.",
    "4. Claims that sources disagree on are checked before use.",
    "5. The answer opens with the recommendation, then the evidence, with a link or file:line per material claim."
  ].join("\n"),
  "structural-search": [
    "1. Syntax-aware search (ast-grep patterns, language-server references) replaces text search when text would also hit comments, strings or look-alikes.",
    "2. One exact pattern first, a few hits checked by hand, then a wider pattern.",
    "3. A rewrite is previewed before it is applied, and the tests run after it."
  ].join("\n"),
  "lit-humanizer": [
    "1. Meaning, facts, numbers, names and stated uncertainty stay exactly as the writer had them.",
    "2. Template scaffolding goes: status labels, stacked disclaimers, chatbot closers, filler transitions.",
    "3. What a thing is comes before its caveat, and each caveat appears once.",
    "4. Register and language follow the writer; the result should read aloud with a natural rhythm."
  ].join("\n"),
  "lit-crucible": [
    "1. Before planning: the goal, scope, non-goals and the evidence that would prove it done, restated.",
    "2. The risks a first plan misses: data loss, hidden coupling, compatibility, rollback, security.",
    "3. Each risk gets the check that would catch it (a test, a dry run, a backup).",
    "4. Only constraints backed by a file, a command or the user's words go forward into the plan."
  ].join("\n")
});

/** The core blocks for a plan's companions, in plan order, cut where the next one would pass the total budget. */
export function coresFor(ids: readonly string[]): readonly string[] {
  const out: string[] = [];
  let used = 0;
  for (const id of ids) {
    const core = skillCores[id];
    if (core === undefined) continue;
    const block = `Core of ${id}:\n${core}`;
    const size = Buffer.byteLength(block, "utf8");
    if (used + size > coresMaxBytes) break;
    out.push(block);
    used += size;
  }
  return out;
}
