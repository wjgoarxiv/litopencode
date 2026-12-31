# AGENTS.md — LitOpenCode

Family-wide rules live in the parent `../AGENTS.md`. Read that first if you
started here; an agent launched inside this directory does not see it automatically.

This file covers only what differs in this repository.

## What this is

LitOpenCode — the **OpenCode** port of the lit workflow family. npm package `@litfamily/litopencode` (executable/native ID `litopencode`).
TypeScript ESM, tests via `node --test`. Git root is this directory. The public branch is `main`; day-to-day work happens on a named work branch.

## Entry points

| Surface | Path |
|---|---|
| Activation and routing | `src/activation.ts`, `src/activation-routing.ts`, `src/activation-prompt-utils.ts` |
| Command and feature registries | `src/commands.ts`, `src/features.ts`, `src/skills.ts` |
| Installer asset handling | `src/cli/managed-skill-assets.ts` |
| Multi-skill plan and goal consent | `src/skill-plan.ts` (every fitting skill per `lit` prompt, eight companions at most; `src/skill-plan-check.ts` reminds once at turn end about any not loaded or skipped), `src/goal-pipeline.ts` (Done-when condition, lint, dry run, the yes that arms it; OpenCode 2 sets it via `src/v2/native-goal-runtime.ts`) |
| Automatic handoff (on by default at 40%) | `src/auto-handoff.ts` (settings, route, marker, digest), `src/auto-handoff-hooks.ts` (event and system-prompt hooks) |
| TUI mission panel | `src/tui.ts` (`./tui` export, slots and toasts), `src/tui/` (pure model, layout, motion), `src/cli/tui-config.ts` (tui.json edits) |
| List in Tern's sidebar | `src/tern-pane.ts` (the pane file, written by the TUI half only), `tern/` (the Tern plugin), `src/cli/tern-list.ts` (question, install, remove) |
| Skills corpus | `skills/<id>/SKILL.md` |

## Extensions install from one y/N answer

Family rule (see the umbrella `../AGENTS.md`), made concrete here. Never hand the user an install command to type.

- **Agent session.** The ten same-name stubs (`skills/<id>/SKILL.md`, section `#contract.consent`), the skill-plan line and
  block (`src/skill-plan.ts`), `movedSkillRouteContext` (`src/moved-skills.ts`), the interface hand-off, the next-session
  relay (`takePendingExtensionsNotice`) and the global AGENTS.md block all say the same: ask one y/N (default No); on an
  explicit yes run `litopencode extensions install <id> --yes`; then read the installed `SKILL.md`; on no or unclear install
  nothing and do not ask again this session. `lit-plan` has no shell and stays planning-only: its stub path gives the user the line.
- **Terminal.** `extensions install|update|remove` ask `Install now? [y/N]` after the plan (`src/cli/extensions-consent.ts`,
  `withConsent` in `src/cli/extensions.ts`). `--yes`, `--dry-run`, `--json`, CI and a non-TTY never wait.
  `LITOPENCODE_EXTENSIONS_PROMPT=1` is the test hook that treats a pipe as a terminal.
- **End of install and an interactive update.** `src/cli/extensions-offer.ts` offers the pack once (a card in the install cards,
  a plain prompt otherwise). A No is stored as `extensionsOffer: "declined"` in `litopencode.json`; the product's own `--yes`
  is not consent; a user's own same-name folder is left alone.

## Verification

```bash
npm test                            # node --test; 2222 pass, 3 skipped as of 2026-11-29
npm run typecheck
npm run build
npm run scan:legacy-tokens
npm run check:version
npm run check:pack-payload
npm run check:managed-skill-manifest
npm run check:skills-lock
```

Do not pipe a suite through `| tail` — `$?` then reports tail's exit code, not the suite's,
and the failure detail is truncated away. Redirect to a file instead. Running several repos'
suites concurrently has produced phantom failures here that do not reproduce serially.

## Local conventions

- **`skills.lock.json` is the one skill-volume pin.** `npm run gen:skills-lock` rewrites its measured half (a
  size, file count and SHA-256 row per top-level skill over git-tracked files, and the sorted
  `npm pack --dry-run --json --ignore-scripts` file list); `policy` (the corpus word floor and minimum skill count
  that `test/docs.test.mjs` reads) and the per-skill `budgets` are hand-owned and kept as written. A new skill needs
  `npm run gen:skills-lock -- --accept-new <id>`, a removed one `-- --drop <id>`; without them the run refuses to
  write, so a floor cannot be lowered by removing and re-adding a skill. `git add` a new skill before running it.
  Run it after any skill or pack change, then the full suite. The lock and its tool stay out of the package.
- **Relative imports carry explicit `.ts` extensions** (`rewriteRelativeImportExtensions`).
  Preserve that — dropping the extension breaks the build, not just style.
- The `lit-plan` agent is **planning-only by design**: edit and bash are denied even in yolo
  mode. Never grant it write access to make a task easier.
- Some test filenames intentionally keep an older prefix (e.g.
  `test/comprehend-command.test.mjs` for the `lit-comprehend` skill). A SKILL contract's
  `verification:` list names that exact path, so the pair is internally consistent. Renaming
  means editing the contract; do not "fix" it casually.

## Do not touch

- `HANDOFF.md` in this directory is **deprecated**. The authoritative handoff is
  `../HANDOFF.md` at the family root.
- `vendor/` holds exact vendored sources; treat those corpus files as read-only authority rather
  than editing them to change behavior.

## Packaging

Publication is governed by `.npmignore` (its presence disables the `.gitignore` fallback).
`AGENTS.md` is listed there, so this file is tracked in git but never published — a bare
`npm pack --dry-run` did include it before that entry was added.

docs/release-checklist.md stays in Git and is excluded from npm. The WebP motion cover and its still frame ship because the package README references them. The Ignition robot art (the static cover, the vector cover, the family illustration, the poster, film and GIF, and the two apparatus pictures) has been removed from the repository, and a test keeps those files from coming back. Obsolete cover.png and generate_cover.py have been archived outside this product; keep their npm exclusions, and the one for docs/assets/cover.svg, with the pack-guard negative controls so those files cannot re-enter the package.

README.md and README-Ko-KR.md are the short GitHub landing pages and load assets by relative ./docs/... paths. What moved off them lives in the GitHub-only pages docs/guide.md, docs/skills.md, docs/screens.md and docs/brand.md (each with a -Ko-KR twin, images relative to docs/); those pages and docs/assets/social-preview.png are excluded from npm, check-pack-payload.mjs rejects them in a tarball and requires the shipped images they show. The npm package pages are README-npm.md and README-npm-Ko-KR.md (a hyphen, because npm always packs root README.* files); tools/readme-for-npm.mjs copies them over the GitHub pages in prepack and restores them in postpack, and a publish with --ignore-scripts must run its apply and restore by hand (see docs/release-checklist.md). Every file referenced by the npm pages must ship in the package and use a version-pinned https://cdn.jsdelivr.net/npm/@litfamily/litopencode@<version>/... URL. The exact README asset allowlist in .npmignore includes the outlined ASCII display, badges, wordmark and clay mark, licensed Lucide icons and license, and font license. The eight dark and light on-screen pictures (install, doctor, ignition toast, planner permissions), the three status card pictures, the six dark and light automatic handoff pictures and the promo film in English and Korean (animated preview, poster, MP4, a shared reduced-motion still, and the sources and Pretendard license under docs/assets/readme/promo-source/) are shown only by the GitHub pages, so they stay in Git and out of the package; the pack guard rejects them and does not require them. check-pack-payload.mjs requires the landing README targets and rejects unapproved presentation files. Keep the copyable ASCII in all four README pages and update tools/version-manifests.json when a pinned URL is added or removed. docs/release-checklist.md remains repository-only: the GitHub pages may link it, the npm pages must not. Runtime icons elsewhere remain supported. Keep README entry paths concise; detailed operational contracts live in docs/reference.md and docs/reference-Ko-KR.md and remain packaged. Preserve native runtime payloads and supported small icons. New documentation assets must resolve locally before committing.
