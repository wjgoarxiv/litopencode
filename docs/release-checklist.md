# LitOpenCode Release Checklist

This checklist is a readiness gate, not an instruction to distribute. The current CI and local workflow are no-publication by default.

The current removal candidate has retired the Skill Observer and skill-learning CLI routes. Existing
project-local learning records are inert and may be deleted; no other state is affected. Installed
users need a patch release to stop receiving the old behavior.

## 1.1.15 Release Scope

- A bare `/start-work`, `go` or `yes` starts the plan just shown in chat, also when the agent stays `lit-loop`; command parts carry unique ids on OpenCode 1; `save-plan` takes an edited or ticked plan; a finished run closes on OpenCode 1 and no longer blocks the next plan; `/start-work` starts a run on OpenCode 2.

- Models: `gpt-6.3-astra`/`xhigh` is the fresh lead, planning and review route (`low` to `max`, 1.05M context, 128K output), `gpt-6.2-sol`/`xhigh` the coding-lead alternative (`low` to `max`, OpenCode 1.19.5). `gpt-6.2-astra`, `gpt-6-astra` and `gpt-6.1-sol` stay selectable as earlier generations, and saved routes naming them are kept as written.

- Step limit: `lit-loop` and `lit-implement` carry no step limit at all (the field is omitted on both OpenCode 1 and OpenCode 2), because you watch these two and can stop them yourself; the background specialists `lit-forge` and `lit-persistence-runner` keep 200, and the other specialists keep their own limits.

## 1.0.61 Release Scope

- Step limit: the `lit-loop`, `lit-implement`, `lit-forge` and `lit-persistence-runner` agents get 200 steps in one request instead of 24, so a long run is not cut off in the middle; the limit stays as a guard against an agent that runs in circles. Other agents keep their own limits.

## 1.0.60 Release Scope

- Fixes: the interface-skill hint after an edit reads the file's path inside the project, so a project under `app` or `ui` gets no hint for every edit; the humanizer judges internal paths (`plans`, `evidence`, `.lit…`, handoff files) from the project root down, and a `.git` inside an internal folder does not make it a project root; the one-time lit-adhd next step is taken by a rename, so two prompts at the same moment cannot both act on it. Maintainers only: the CI placeholder guard scan runs in `npm test` and fails when a scanned folder is missing.

## 1.0.59 Release Scope

- HUD fixes: the card, sunset and badge pill are drawn on a terminal that announces 256 colours, in exact 256-palette colours on every surface; a terminal that announces nothing keeps the theme's colours; Apple Terminal keeps the plain card unless `COLORFGBG` says dark (`COLORFGBG=15;0`); no stray wave on the narrow card; one clean line below 42 columns; `litopencode doctor` prints a `HUD:` line. The real-host QA script (`npm run qa:host`) is repository-only and not packed. Publish note: the CI placeholder guard scans `.github`, `package.json`, `src` and `test` for release-command words, so tests spell them split or escaped.

## 1.0.58 Release Scope

- A bare `lit <task>` runs `lit-loop` as the base and plans every fitting skill, up to eight, each loaded or skipped with a reason; `lit +…` picks only from your own last line. The plan question is `Approve plan and start work? (yes / yes goal / no)`; plans with lanes need an `## Orchestration` section or a dependency matrix, and `/review-plan` opens a read-only plan review. Start-work: plain reads run without parking, a `Run charter` commits with `git -C <repo>`, held steps have their own ceiling, and the inbox is shorter. The LIT card's context gauge moves at every percent and running lanes come first; on OpenCode 1 every reply opens with the sunset mark down to its horizon.

## 1.0.57 Release Scope

- Autopilot and suggestion-tier ported to LitOpenCode: a run can now finish while you are away; parked tier-B and tier-X steps collected into one inbox; `lit approve`, `lit deny`, `lit skip-row`, `lit pause`, `lit resume`; `Run charter` lets a run commit on a branch; native `/goal` only when the plan has `goal: native`; four suggestion-tier rules (scientific plots, diagrams, Word documents, brainstorming).

## 1.0.56 Release Scope

- `install --agent` prints the install steps for a coding agent; `install` and `update` add the Symbols Nerd Font Mono font when no icon font is here, with no question, and `icon-font remove` takes it back; a session start with no icon font starts one detached `icon-font add` a day; `install`, `update` and `doctor` end with one `ROUND_ENDS:` line.

## 1.0.55 Release Scope

- Installer questions as cards in a real terminal (provider, model with a filter-as-you-type list, effort, route review, permissions, output style, LitFamily block), with `--yes`, CI, pipes, `TERM=dumb` and small windows on the earlier plain output; a new README demo loop with a Korean copy and a new README cover loop with its still.

## 1.0.54 Release Scope

- The sunset scene on the LIT card for OpenCode 1 and 2: truecolor and a dark theme only, drawn in the blank end of the rows, moving while a turn runs and still at rest, `"motion": false` keeps it still; round gauge ends in Windows Terminal and VS Code; redrawn README card pictures.

## 1.0.53 Release Scope

- Any provider/model OpenCode knows in the installer menu and `--model`, custom OpenAI-compatible providers included; the in-chat `/lit-model` command and `lit-model` tool that save the pick to `litopencode.json`; a model set for a LitOpenCode agent in `opencode.json` is kept.

## 1.0.52 Release Scope

- A 5 s grace before an ownerless start-work lock is judged stale, plus a retry for a creator whose new lock folder was moved aside; README and guide text for the synthwave mark, a trailing `lit` with its goal question, and lock recovery.

## 1.0.51 Release Scope

- The synthwave LIT mark on install, doctor and help with a gradient pill on the TUI panel; the goal question for a request that ends with `lit`, for plain `lit <task>`, and for `/lit-loop <task>` and `/litwork <task>`; a first-or-last hyphenated `lit-loop` routes like `lit loop`; state locks left by a crashed holder (no owner record, dead owner, unreadable claim, reused pid past ten minutes) are reclaimed, so `lit cancel` gets through.

## 1.0.50 Release Scope

- `ultra-brainstorm` runs exactly the approved number of lanes, checkpoints lanes and clusters to `lanes.jsonl` and `clusters.jsonl`, and a plugin-side run guard nudges an idle session that still owes lanes; the goal question gains an answer guide for each answer word in the saved-plan notice, the lit-loop question and the TUI toast.

## 1.0.49 Release Scope

- Hotfix: `lit-ideator` gets three steps instead of one, so `ultra-brainstorm` idea lanes return their JSON instead of the host's last-step summary.

## 1.0.48 Release Scope

- `lit <prompt>` plans up to three skills at once; `ultra-brainstorm` fans out 100 or more cheap idea lanes behind one launch question with a measured cost range; `lit-team` makes the session the orchestrator; one exact `yes` at plan save starts the start-work run and sets the goal (native `/goal` on OpenCode 2, an advisory check on OpenCode 1); `lit adhd` answers with a Korean verdict card and absorbs `lit-recap` (the old words still open the recap view). Windows host detection and the browser-drive probe find commands whatever the PATH key's case.

## 1.0.46 Release Scope

- Automatic handoff is on by default at 70% of the context window (`autoHandoff.enabled: false`, `lit-handoff auto off` and `LITOPENCODE_AUTO_HANDOFF=0` turn it off; the old `{"enabled": false, "percent": null}` block reads as no choice). The install's extensions notice and the "Earlier work here" suggestion are shown once through an append-only `shown.jsonl` record, and each start-work run's end is written there too.

## 1.0.45 Release Scope

- `litopencode extensions` (`list`, `install`, `update`, `remove`, `check`, `prune-backups`) installs and manages the nine extensions from wjgoarxiv-skills with a content-hashed receipt and a dry run until `--yes`; doctor prints an `EXTENSIONS` line and the install notice points at `check`. The pointer, README and notice install lines now move the old folder into `extension-backups/` instead of deleting it. The READMEs are rewritten as shorter landing pages with the long reference detail moved or collapsed.

## 1.0.44 Release Scope

- Nine content skills (`lit-pptx`, `lit-docx`, `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization`, `frontend-ui-ux`, `visual-qa`, `lit-typographic-motion`, `readme-studio`) leave the package for https://github.com/wjgoarxiv/wjgoarxiv-skills and stay as one-file same-name pointers. `litopencode motion-runtime`, the install pre-warm and doctor's motion, Office and plotting probes are removed. `skills.lock.json` is the one skill-volume and pack-list pin (`npm run gen:skills-lock`, `npm run check:skills-lock`).

## 1.0.43 Release Scope

- start-work: typed `lit cancel` / `lit 취소` from any session or linked worktree (`src/run-paths.ts`), out-of-grant steps parked (up to 16) with `lit approve` / `lit deny`, secret and settings files refused for the run (`src/run-path-guard.ts`), legacy paused records opened as an active run with that step parked, and a progress fence read when it shares its text part with the ignition block. lit-adhd: the KPI board computed by `skills/lit-adhd/scripts/rewind.mjs` (`--lang ko`), with the per-session cards under `lit adhd detail`.

## 1.0.42 Release Scope

- Dependency refresh only: TypeScript 7.0.2 (`"types": ["node"]` in `tsconfig.json`), @types/node 26.6.6 (`statIfPresent` typed as `fs.Stats`), picomatch 4.0.7, and checkout v7.0.1 / setup-node v7.1.0 in `ci.yml`. No runtime change.

## 1.0.41 Release Scope

- TypeScript language-server install hint in `skills/lsp-setup/references/typescript.md` pins `typescript@6` (TypeScript 7 ships no `lib/tsserver.js`); `test/lsp-setup-server-catalog.test.mjs` guards it.

## 1.0.40 Release Scope

- OpenCode 2: the `context` hook skips the reader contract when an `event.system` entry already holds it; rules and the output style still attach. Dependency hygiene: minimatch override to 11.0.4, zod 4.6.7, yaml 2.9.1, `@opencode-ai/plugin` 1.19.5.

## 1.0.39 Release Scope

- OpenCode 1: the static rules block is injected byte-identically on every call (dynamic rules keep their session dedup), the reader contract is not appended when the agent prompt already holds it, and `experimental.chat.messages.transform` strips the leading reply mark from earlier assistant messages sent to the model while the stored reply keeps it.

## 1.0.38 Release Scope

- On OpenCode 2 the footer line steps down with the terminal width, the status card shows the OpenCode Go plan windows, and automatic-handoff notices reach the screen through `.litopencode/notices.jsonl`.
- Automatic handoff fires on OpenCode 2, which ends a turn with `session.execution.succeeded` instead of `session.idle`.
- Dependency alerts cleared in the package and template locks (zod, toml, msgpack, hono); `publish.yml` trusts the green `ci.yml` run on the same commit; the alias goal test waits for the ledger event.

## 1.0.37 Release Scope

- `lit-typographic-motion` films can carry declared keyed overlay clips (`stage/clips/clips.json`, `LitStage.clip`, `/lit/clips.js`), checked against fixed limits and still refused as a flipbook when undeclared; a cover takes no clips.
- On OpenCode 2 the lit HUD matches OpenCode 1: the status card, stage chip, home line and pop-ups for the workflow stage, a discipline switch and a lane starting or finishing.

## 1.0.36 Release Scope

- On OpenCode 2.2 and later, `lit loop`, `litwork` and `/start-work` set OpenCode's native `/goal`; LitOpenCode resumes or clears only a goal it created, leaves a goal you made alone, and reports done only when OpenCode and its ledger agree. OpenCode 1 records `native-goal.unavailable`.

## 1.0.35 Release Scope

- The installer can add a short LitFamily block to OpenCode's global `AGENTS.md` (on a yes only), with `litopencode agent-file on|off|remove|project`; it never creates that file over an existing `~/.claude/CLAUDE.md`.
- `lit adhd` holds this session's own paused discipline while other lanes work.

## 1.0.34 Release Scope

- Publish from GitHub Actions (`publish.yml`, stage only) with npm provenance; the maintainer approves the staged version on npmjs.com.
- Linux and Node 24 test fixes for the motion gate fixture and the scoping child run.

## 1.0.33 Release Scope

- A saved plan arms `go` for 2 hours in the same session, and `Scope roots:` lines are required for outside folders and become run grants.
- Liveness records under `.litopencode/liveness/` drive the mission card's other-session rows (one-session rows, working first, one-minute `done` linger, herdr pane names), and the band shows a restart chip and one toast when a newer install is on disk.
- The lit-adhd brief opens with three lines, counts finished plans and runs as done, keeps plans to the window and falls back to the `HANDOFF.md` next item; add `TRADEMARK.md` to the package and README pages.

## 1.0.32 Release Scope

- Add lit-hijack, lit-schematic and lit-adhd/lit-rewind, with workflow pause and resume, typed start-work and the parallel-lane, YOUR TURN and review-work looks on the status card.
- Ship the lit-pptx, frontend-ui-ux, diagram and motion end states, ask for the look before a design build, and add the README gallery kept out of the package.
- Harden lit-hijack and motion asset fetches (per-hop public-host checks pinned to the checked address, streaming caps) and the review fixes for tree paths, redactors, card text and the brief file.

## 1.0.31 Release Scope

- Update the pinned motion dependencies: `certifi` for motion audio, and `hono` and `fast-uri` in the readme-studio template lockfiles, with the managed-skill manifest refreshed to match.

## 1.0.30 Release Scope

- Support OpenCode 2 alongside OpenCode 1, including agent model routing, user-context delivery and standalone entry types.
- Continue active lit workflows, add brainstorming and explicit review modes, and ship seamless cover rendering with seven-member family artwork.
- Select Python versions covered by the office and audio locks, and harden Windows command launches, exit codes, tool discovery and PDF conversion.

## 1.0.29 Release Scope

- The write guard now catches a paragraph that keeps defining a figure by negation. Two Korean definitional negations in one paragraph, list or table column, or three in any language, are refused, and reworded forms such as `~로 읽을 수 없음`, `~와는 다름`, `does not mean` or `must not be read as` count too; exactly two, unless both are Korean, draw a warning. The refusal carries the fix: say what the figure is first, then give the caveat once, for example "18,420 visits in total, including repeat visits". A limitation stated once, short table cells such as `해당 아님`, plain comparisons such as `~와 다르다`, code and quoted examples still pass. The lit-humanizer skill and its bundled rule teach the same habit.

- Editing a line that sits between two repeated pledges in a document no longer re-raises the pledge that was already there; adding another one is still refused.

- When OpenCode is started from a subfolder of the project, the write guard now resolves relative paths such as `../report.md` against that folder, so those deliverables are checked and internal folders such as `plans/` stay exempt.

- A flood of warnings can no longer push a refusal out of the guard's output: refusals are listed first and the list is capped.

## 1.0.28 Release Scope

- The README gets you started sooner and says who LitOpenCode is for: people who give OpenCode work that spans more than one sitting, such as a feature over a few sessions, a planned refactor, research they come back to, or a report or deck built from their notes. A short evening-and-morning sketch shows a session picked up the next day, and the requirements now name OpenCode 1.18 or 1.19, because OpenCode 2 loads plugins differently and is not supported yet. The images are unchanged.

- Leftover notes about the retired skill-hint feature are gone from the release checklist and the privacy page.

## 1.0.27 Release Scope

- When a startup update fails and the rollback leaves the old setup working, OpenCode no longer reruns the snapshot and npm install on every start. Startup leaves that same version alone for a day; an explicit install still runs it, and a newer release is tried at once. The receipt names the failed step, a timeout or a missing command, without command output. `litopencode doctor` now reports the update state, its cause, what the next start will run ("installed X, running Y") and a remedy for each cause, and says it cannot see inside a running OpenCode.

- lit-loop now loads the skill that matches a request before it inspects the workspace; plain questions and requests no listed skill covers still load none. The review-work trigger now names reviewing a patch, diff, PR or open changes, with Korean cues, and the workflow-loop trigger names carrying one feature, fix or ticket through build, tests, real-surface checks and cleanup.

- A request whose deliverable is a Markdown or plain-text file, such as `report.md` or `slides.md`, now gets ordinary Markdown. lit-docx and lit-pptx no longer write their converter source (YAML front matter and `:::` blocks) into those files or start a DOCX or PPTX build; they keep that source format only for files they render.

## 1.0.26 Release Scope

- The write guard now refuses more of the lines that tell a reader what a document is not for, such as `This table is not a ranking.` or `이 문서는 제품을 비교하려는 것이 아닙니다.` These forms came from real sessions. Bold-label callouts such as `> **주의:** ...` are now read too, while ordinary quoted text is still skipped, and lines from manuals and lab reports that only look similar stay allowed. Files saved through `apply_patch` are now checked before they land, the same way the write and edit tools already were.

## 1.0.25 Release Scope

- The write guard now refuses sentences that say what a document is not for, such as `동일 조건의 독립 성능 비교로 쓰지 않음.` or an English line saying a result is not a benchmark. When the model writes one with the write or edit tool, the call is refused and the model rewrites it. Three new rules cover Korean pledges, a Korean pledge repeated through a document, and the English forms, and the status-negation warning now also reads `쓰지 않음`, the polite endings and bold-wrapped endings. Legal and financial notices, safety warnings, operating rules, method lines and real negative findings stay untouched, and the rules still finish in milliseconds on very long runs of spaces. The lit-docx and lit-pptx skills now ask for a real limit once, as a fact beside the number it affects, and keep anything about what the document is not for in the reply.

## 1.0.24 Release Scope

- The LIT card, the chip beside the prompt, the sidebar panel and the home line now wear the LIT colours in every OpenCode theme: the `🔥 LIT` pill runs from pink to flame, the workflow map ramps from flame through pink to the LIT accent, the running stage and the current skills are accent pills, and warnings and the finished state use LIT amber and green. Text, panels and borders still follow your theme, and on a light theme the LIT colours deepen so they stay readable. The README pictures of the card show the new look.

## 1.0.23 Release Scope

- The README demo on GitHub is a new film of one real OpenCode turn with the workflow map. A numbered label names each part as it appears: the `lit` word, the LIT IGNITED toast, the card's map skipping interview and plan to light WORK, the new test, the running tool and its time beside the map (`bash · 0:00` while `npm test` runs), the passing test run and the card settling to IDLE when the turn ends. It still plays without music.

## 1.0.22 Release Scope

- The LIT card, the chip beside the prompt and the sidebar now show where you are in the workflow, not only which skill ran. A map runs `interview › plan › work › review › done` and lights the step you are on with its count, such as `WORK 3/7` while `/start-work` works through a saved plan. A lit-loop goal counts its criteria instead (`CRITERION 1/3`), and a litresearch run follows its own steps from `decompose` through each `wave` to `synthesis`. A step the request went past without doing shows `–`. The sidebar draws the map top to bottom with a line that fills as you move forward.
- While a tool runs, its name and running time sit beside the map, like `⠹ bash · 0:48`. Only the tool's name and start time are read, never its command or arguments, and the step disappears when the turn ends.
- A finished mission can now tell you so. Add `{ "notify": true }` to the LitOpenCode entry in `tui.json` for a desktop notification and the `done` sound, or turn either one off with `{ "notify": { "sound": false } }` or `{ "notify": { "desktop": false } }`. It is off until you add it, and OpenCode plays nothing unless its own `"attention": { "enabled": true }` is set too.
- The README pictures of the status card are new captures from OpenCode showing the workflow map, the live tool step and the card after the turn, in English and Korean.
- A lit-loop turn shows its criteria even when the agent writes `goals.json` by hand, as one goal at the top or nested under `goal`, with `completed` or `done` counted as passed. A goal marked complete by hand passed no gate, so review stays at `–`; only a goal completed through the ledger, whose gate includes review, marks it done. In the criterion view the card leaves out the separate criteria count, so the live step keeps its room on the row.

## 1.0.21 Release Scope

- The README demo on GitHub is a new film of one real OpenCode turn. It plays without music, and a numbered label names each part LitOpenCode adds as it appears: the `lit` word, the status card switching to WORK, the light mode for a small fix, the reply that reads before editing, the fix with its test, the real test run and the closing summary.
- The README now shows the LIT status card as it looks in OpenCode: quiet before the first lit prompt, bright skill chips while a request runs, and dimmed recent chips after the turn. It also walks through automatic handoff with pictures of the `lit-handoff auto` messages, the message and toast when the handoff runs, and the doctor block, in English and Korean.
- The quick start has a short prompt to paste into a coding agent so it installs LitOpenCode for you. The agent checks the requirements, shows a dry run and asks before installing, runs `litopencode doctor`, and reminds you to restart OpenCode.
- The LIT card along the bottom of the screen no longer stays on WORK after the agent has finished. When the session's turn ends it settles to `○ IDLE`, no step stays lit and the skill chips dim to the recent list; a subagent finishing does not change the main card, and your next prompt brings WORK back.
- Install now asks for a reasoning effort after each model, for the lead and the helpers, and lists every effort OpenCode offers for that model with the recommended one marked as the default. GPT-6 Astra and GPT-6.1 Sol offer low to max; GPT-6 Luna, GPT-6 Sol and the GPT-5.6 models offer none to max, so GPT-5.6 Luna can now use xhigh. OpenCode offers `ultra` for no model, so it is no longer offered either. A route you saved with `ultra` keeps working as `max`, `litopencode doctor` warns about it, and the next install changes it to `max` with a one-line notice after backing up `litopencode.json`.
- `litopencode doctor` now reads the automatic handoff setting from your project, the same place LitOpenCode itself uses, so a `lit-handoff auto on 70` sent in chat shows up in doctor. Run it from the project folder.
- lit-pptx now installs sharp 0.35.5, and the readme-studio motion templates use sharp 0.35.5 and source-map-js 1.2.2.

## 1.0.20 Release Scope

- The band along the bottom of OpenCode's main screen is now a small card that stays on screen for the whole session. The top edge shows LIT, the current workflow and its phase. The first row shows PLAN ━ WORK ━ REVIEW with the goal and the next task. The second row shows a chip for each LitOpenCode skill that ran: skills used by the current request are bright and get a short shine as they appear, then dim into a recent list when the answer is done, and extra chips fold into `+N`. The bottom edge shows context use, elapsed time and the git branch. Before you use lit in a session, the card shows the project's last goal. `band: false` still hides it and `band: { card: true }` still adds the detail card.

## 1.0.19 Release Scope

- The README is shorter for first-time readers. It says what LitOpenCode does, how to install it and what to type first, and the detail now lives in docs pages (guide, skills, screens and brand) in English and Korean. The GitHub page also plays a short film of a real session.
- A lit mission now shows in OpenCode's TUI. A pill chip sits by the prompt, a rounded sidebar panel carries the phase and a smooth progress bar, a band runs along the bottom of the main screen, the home screen shows a line for the last mission, and a finished mission gets a short completion moment. In the plugin's `tui.json` options, `band: false` turns the band off and `band: { card: true }` adds a card under it with the warnings, the next task and the goal.
- Install adds the TUI plugin to `tui.json` or `tui.jsonc` and backs the file up first, and `litopencode tui remove` takes it out again. Auto-update backs up these files with the rest of the install and puts them back when an update fails.
- Install and doctor read a commented `opencode.jsonc` safely. They accept comments, trailing commas, a BOM and CRLF line endings, and an edit keeps every comment. When a comment sits inside an entry that has to change, install stops before writing anything and prints the entry to add by hand. A second install from a local checkout no longer adds a duplicate plugin entry.
- A prompt such as "lit turn notes.md into a 10-slide deck" now loads the office skills: lit-pptx for a deck and lit-docx for a Word report. The dot in a file name no longer breaks the match.
- The prose check that runs before a write now skips YAML, JSON and CSV files, so a line such as `source:` in a config file no longer blocks the write.
- `--dry-run` writes nothing. Loop commands that change the ledger list the files they would touch, and `motion-runtime` refuses an unknown option before it downloads anything.

## 1.0.18 Release Scope

- The prose check that runs before a file is written now works inside OpenCode. It used to start under OpenCode's own program instead of Node and to look for the new text in the wrong place, so it never saw a write. It now stops an added line such as an unrequested source label before the file is saved, adds a short note after the write when the wording only needs a second look, and checks the text of the Word, PowerPoint and PDF files a session creates.
- The eight deck looks and six document looks no longer list settings the engines never applied, such as tabular figures, chart annotation, picture bleed and crop, and page-fill targets, and their reference pages no longer promise them. Decks and documents come out exactly as before.
- The deck check treats a one-word placeholder term such as "todo", "tbd", "fixme" or "placeholder" as a word. A word like "Mastodon" no longer fails a deck, while "TODO:", "TODOs" and "(TBD)" still do.

## 1.0.17 Release Scope

- `lit-pptx` now decides how a deck should look before it builds anything. It reads what the deck is for and who will see it, then picks one of eight looks: one for dense reviews that are read closely, one for pitches, one for decks led by pictures, one for teaching, one for research talks, one for Korean briefing pages, one for editorial portfolios and one for data talks on a dark screen. The reply names the look, says why it fits and offers two alternatives. A bare request gets no style questions.
- `lit-docx` does the same for documents with six looks: Report, Brief, Manual, Proposal, Memo and Journal. Each is built its own way, from what stands on the first page to how sections are numbered, and all six share one quiet page with near-black headings and thin-ruled tables. The reply names the look, the reason and two alternatives. Journal manuscripts keep their publisher profiles.
- New checks read every slide and every page and fail the build until the layout is fixed. They catch an empty area beside a full one, a column much shorter than the one next to it, a heading left alone at the foot of a column or page, a short list split across pages, and a last page whose columns end at different depths. The page checks for documents need LibreOffice to render the pages.
- Decks now ship the official Pretendard Regular and Bold files, unchanged; earlier releases carried a renamed subset. Word documents are set in Pretendard too, so install it on the computer that opens them to see the intended look.

## 1.0.16 Release Scope

- Automatic handoff now finds the handoff it asked for after compaction even when the model formats the marker line, for example as a bullet, in backticks or in bold. A handoff written by another session is still ignored.

## 1.0.15 Release Scope

- `gpt-6.1-sol` is now the recommended coding-lead alternative, because OpenAI lists `gpt-6-sol` as the previous generation. The installer model menu offers it as the coding lead and keeps `gpt-6-sol` listed as the previous generation, and the reference describes both. Routes that already use `gpt-6-sol` keep working, and `litopencode doctor` still accepts them.

## 1.0.14 Release Scope

- Add an optional automatic handoff. It is off until you turn it on, and you choose the context percent; LitOpenCode has no default percent. When the conversation reaches your percent and the turn ends, LitOpenCode asks the model to write a handoff, checks that the file was saved, compacts the conversation, and puts the start of the handoff back in front of the model once. On OpenCode every one of those steps runs by itself. If OpenCode cannot start the compaction, a toast says "Handoff saved. Run /compact now."
- Turn automatic handoff on with `lit-handoff auto on 70` (use your own number), or with `LITOPENCODE_AUTO_HANDOFF=1` and `LITOPENCODE_AUTO_HANDOFF_PERCENT`. `lit-handoff auto status` shows where it stands, and `litopencode doctor` warns when your percent is at or above the point where OpenCode compacts on its own.
- The README no longer shows the A/B comparison; one run per side was too little to support its verdicts. The same section is gone from the npm page.
- The GitHub pages (English and Korean) now show terminal pictures of what LitOpenCode prints, and the motion film was remade in Pretendard with a Korean version.

## 1.0.13 Release Scope

- The GitHub pages gained a short motion film that follows one `lit` prompt from request to record.
- The package no longer carries the pictures and the film that only the GitHub pages show, so the download is about 1.8 MB smaller.

## 1.0.12 Release Scope

- The npm page is a short install card that links to the full guide on GitHub.
- The English and Korean READMEs and the npm card were rewritten in plainer language, with the reason given before each switch.

## 1.0.11 Release Scope

- The motion skill's runtime now installs `ws` 8.22.0 instead of 8.18.3, which fixes a memory-exhaustion denial of service and an uninitialized-memory disclosure in that package. After upgrading, run `litopencode motion-runtime install` again so the cache picks up the new version.
- Two Wikify captures running at the same moment no longer fail with a blocked store error when one of them releases its lock while the other is checking it. The waiting capture now retries.
- A Lit slash command now shows the `🔥 LIT IGNITED` toast once. Before, the same toast appeared twice, with the second one replacing the first.

## 1.0.10 Release Scope

- A skill started with a slash command now stays active in a running OpenCode. Before, it was cleared when the command's message arrived.

## 1.0.9 Release Scope

- The repository no longer carries maintainer-only release tooling, and the package no longer ships it.

## 1.0.8 Release Scope

- Add `lit-humanizer`, which replaces `lit-korean`. It brings an always-on writing rule, a packaged detector, and a pre-write guard for new reader-facing text. `/lit-korean` and the other former Korean prose routes keep working as aliases.
- Add `lit-pptx` for editable PowerPoint decks built from a Markdown slide source, and `lit-docx` for styled Word reports and manuscripts. A bare `lit` request for slides or a report loads the matching skill. Decks are checked against measured slide rules, and reports get a line-length and number-alignment audit.
- Add `lit-diagram-drawer` with 61 type guides, 183 templates, local verification, bounded diagram import, and export checks that need no installs. A bounded diagram request with `lit` loads it before drawing; ordinary work, UI requests, quoted text, and planning are unchanged.
- Give `frontend-ui-ux` build, polish, audit, and harden modes, a craft floor, a list of common interface faults, and a measured interface probe that checks the finished page in a browser. Motion guidance is now part of its routed references.
- Add `lit-typographic-motion`, which directs a film from a written treatment. Films that show things render a stage page frame by frame; films made of words take the type path. Each film gets a generated sound bed and is not done until its look rounds are recorded on the final frames.
- `browser-drive` accepts `agent-browser` 0.34.0 and newer, and shows the manual setup and a first-run check when the driver is missing.
- Replace the two README covers with one looping motion cover: the five robots power on in turn and the LitOpenCode robot wakes. The reduced-motion still shows the fully lit frame.
- Show the README A/B results as final verdicts for ten tasks with pictures of both sides, and add a skill table with a snapshot, routes, and a one-line summary for each user-facing skill, in English and Korean.
- A plain `lit` request for a self-contained task now works on it directly, without a durable plan, goal ledger, or delegation. `lit loop` or a request for long, multi-turn work still starts the full loop.
- `lit` prompts sent through `opencode run` now activate the same way as typed ones.
- `litresearch` version comparisons pair each dimension across the named versions and state a concrete migration effect.

## 1.0.7 Release Scope

- Run the automatic update's staged installer on Node instead of the OpenCode host binary, so a new release no longer rolls back and leaves the plugin unloaded.
- Keep `~/.litopencode/` owner-only instead of refusing a directory created world-readable by earlier state writers, and load the current install when the state directory is unusable.

## 1.0.6 Release Scope

- Ask about competing visual directions the brief leaves open instead of silently applying an announced default.
- Show the link target, its resolved directory, and any same-named shadowing skill for the shared native skills root in install and doctor output.
- Show the robot cover as a visible image under the motion hero in both READMEs instead of behind a hidden link, and remove the duplicate copy that repeated near the LITFAMILY illustration.

## 1.0.5 Release Scope

- Add README Studio decoration patterns and the bounded multi-round design interview.
- Default fresh OpenAI-provider installs to GPT-6 Astra for planning and review and GPT-6 Luna for execution and research, with GPT-6 Sol available as a coding-lead option.
- Align both READMEs with the family layout and pin npm-rendered package links to this release.

## 1.0.4 Release Scope

- Remove the repeated discipline label from completion marks so the model's bold ignition line appears once.

## 1.0.3 Release Scope

- Replace the activation probe with a bold LIT ignition line; show a color-free six-second warning toast with the micro mark and discipline label when mark glyphs are supported, and use the label alone otherwise.

## 1.0.2 Release Scope

- Ship the animated README cover with a static fallback for reduced-motion settings.
- Remove automatic skill review, which never completed a review in practice, and clarify that its
  leftover state files are inert and may be deleted without affecting other state.
- Refuse npm publication when the test suite fails.
- Remove private checkout paths from the `lit-plan` example and two contract examples.

## 1.0.1 Release Scope

- Remove the runtime `@opencode-ai/plugin` dependency chain from consumer installs by using
  the direct `zod` schema helper while retaining the host package for development-time types.
- Prove plain and engine-strict packed consumer installs on Node 22.22.0 resolve no `effect` or
  `ini` packages, and confirm the real OpenCode host registers and calls a LitOpenCode tool schema.

## 1.0.0 Release Scope

- Prepare the unpublished `@litfamily/litopencode` candidate with native binary, plugin,
  configuration, and ownership identities preserved.
- Verify original published-name and prior full-name candidate migrations into this version,
  including repeat installation, doctor, native hooks, removal, and refusal controls.
- Match the bilingual README SVG and WebP fallback to the current Ignition vector exports
  and preserve canonical ASCII.
- Publication, tags, pushes, and remote setup remain separately gated.

## 0.2.7 Release Scope

- Ship the advisory reader-facing communication contract through the native OpenCode prompt and
  rule paths, with default `reader` replies filtering routine operational metadata while preserving
  material failures, risks, and required actions.
- Keep `reader`, `technical`, and `audit` request-scoped, and filter child reports at the parent
  boundary without reducing internal verification, evidence, ledgers, or detailed handoffs.
- Cover prompt injection, compaction, delegation, handoff, structured output, and explicit-detail
  overrides in regression and packed-payload gates.
- Count only package identity fields for JSON version lockstep so matching dependency metadata does
  not create a false release blocker.

## 0.2.6 Release Scope

- Move vendored handoff and scientific-visualization corpora to `vendor/` with thin skill
  wrappers remaining in the skill paths.
- Count vendor license, provenance, and NOTICE companions in family payload-parity so packed
  skills keep the material they name.
- This is a local release candidate only; no publish, tag, or push was performed.

## 0.2.1 Release Scope

- Keep the CLI command inventory, managed-skill manifest, and installer payload aligned with
  shipped surfaces.
- Verify documented OpenCode config, command, and tool routes through isolated host probes.
- Keep runtime state and agent-owned user files outside the package payload.
- Keep package, lockfile, English and Korean README surfaces, and release fixtures aligned at `0.2.1`.

## 0.2.0 Release Scope

- Declare `artifact_genre` and its matching `limitations_channel` across the entire top-level skill corpus,
  keeping the byte-budgeted UI/UX declarations in their reachable complete-contract references.
- Enforce the declaration shape and genre-to-channel mapping through the documentation gate.
- Use the active skill declaration as machine-readable metadata for the `tool.execute.after`
  deliverable hedge guard. The after-hook scans only bounded text carried by recognized native
  write/edit inputs and appends model-visible advisory context without reopening an artifact
  path or replacing the host tool result. Unknown, path-only, and oversized inputs fail open.
- Record the validation limit honestly: two isolated A/B runs found no measurable document-quality
  improvement from contract prose alone. The runtime claim is the guard's genre-aware finding, not
  that the declaration persuades the model to write cleaner prose.
- Keep package, lockfile, English and Korean README surfaces, and release fixtures aligned at `0.2.0`.

## 0.1.70 Release Scope

- Keep package, lockfile, README surfaces, and release-fixture versions aligned at `0.1.70`.

## 0.1.69 Release Scope

- Ship the `frontend-ui-ux` taste dials and `browser-drive` surfaces with managed package coverage.
- Keep package, lockfile, README surfaces, and release-fixture versions aligned at `0.1.69`.

## 0.1.68 Release Scope

- Keep the bilingual README entry paths and repository-owned cover links aligned.
  Heavy covers, their generator, and this maintainer checklist stay out of npm.
- Keep the package and lockfile release metadata aligned at `0.1.68`.

## 0.1.67 Release Scope

- Ship advisory evidence review guidance through the managed `frontend-ui-ux` skill.
- Keep the manifest hash and documentation coverage aligned with the packaged skill.

## 0.1.65 Release Scope

- Ship project-local Wikify knowledge capture and explicit review states. Keep `claims.jsonl` as the
  sole local authority, query accepted records only, and preserve bounded deterministic output with provenance.
- Harden knowledge mutations against concurrent writers, lock-owner races, authority replacement, staged
  publication failures, and interrupted recovery without reporting false save success.

## 0.1.62 Release Scope

This versioned section records the 0.1.62 scope only; it does not describe current model defaults. See the current GPT-6 policy in `docs/reference.md` and the active preflight below.

- Re-route every shipped agent default from the prior role-split SOL/TERRA pair to a
  single `gpt-5.6-luna`/`max` route, offering only LUNA in the interactive picker.
- Re-aim the effort-floor guard from TERRA to LUNA: below-high Luna effort and conflicting Luna
  effort fields fail closed the same way TERRA's did, without silently substituting another model.
- Update README, migration docs, and the `agent-roster`/`doctor-installer`/`start-work` skills to
  describe the LUNA-only route; confirm `check:managed-skill-manifest` passes unchanged (no vendored
  skill payload touched).

## 0.1.61 Release Scope

- Make `lit-plan` report the exact chat-safe `## TODOs` and `## Final verification` checklist
  grammar, with consecutive column-zero implementation rows carrying concrete Action, Output, and
  Verification fields and F rows carrying concrete Verification fields.
- Tighten the optional file-backed checker to reject placeholder, blank, malformed-marker,
  misnumbered, or completed-only active rows, including exact case-insensitive `TBD`/`TODO` and
  ellipsis-only fields, while excluding fenced, nested, indented, and incidental decoy rows.
- Expose the checklist contract through the planning agent, `/lit-plan` command hook, installed skill,
  and optional scaffolder without relaxing `lit-plan`'s planning-only permissions. Separately prove
  that `/start-work` remains routed to `lit-implement`; do not describe that route assertion as an
  exercised plan transfer. Keep `managed-skill-manifest.json` and the focused regression current.

## 0.1.60 Release Scope

- Resolve symlinks on both sides of the `frontend-ui-ux` CLI entrypoint guard. Reached through a
  symlinked skills root the CLI never ran, so an invalid design contract and an unknown subcommand
  both exited 0 with empty output instead of 1 and 2.
- Give the `frontend-ui-ux` JSON trust layer a `ContractError` carrying `JSON_INVALID`,
  `FILE_INVALID`, and `ARGUMENT_INVALID`, with `DESIGN_CONTRACT_INVALID` available to callers, so
  failures within the exit-2 trust class are distinguishable without matching on prose.
- Add reference trees the three doctrine-only skills were missing: a 20-language server catalog for
  `lsp-setup`, runtime/escalation/tool notes for `debugging`, and per-language guidance for
  `lit-code` covering Go, Python, Rust, and TypeScript. Each tree is routed from its skill body
  and covered by a reachability test, so no entry ships as an orphaned document.

## 0.1.59 Release Scope

- Add the `lit-comprehend` runtime skill and `/lit-comprehend` command, enrolled through the
  command registry, the chat activation router, the runtime skill catalog, and the managed
  skill assets so the route reaches a real installed body rather than an orphaned document.
- Add a repo-local `AGENTS.md` describing this package's entry points, `.ts` import convention,
  planning-only agent boundary, and verification commands. Tracked in git and excluded from the
  published package by `.npmignore`.

## 0.1.58 Release Scope

- Keep `lit`, `litwork`, `start-work`, and `review-work` status reads usable when the durable
  ledger contains legacy or malformed events: status paths skip invalid lines through the lenient
  reader and surface a bounded skipped-count diagnostic, while append, recovery, and
  bounded-authority lifecycle paths keep failing closed on malformed records.
- Keep the CI dry-pack report outside the package root and reject non-finite evaluator deadline
  seconds as typed CLI input errors.

- Promote the UI/UX Design Contract to evidence-eligible `v1beta2` and keep valid `v1beta1` contracts compatible. Keep the material Visual QA Evidence Manifest at `v1beta1`. Keep alpha input parseable for diagnostic compatibility but ineligible for PASS evidence.
- Bind immutable manifest and source evidence to exact caller-authorized regular-file descriptors, reject lexical-root-only and incomplete descriptor sets, and close every transferred descriptor exactly once on success or any blocked return.
- Require material `pass` evidence for every contract-required channel. Let smoke follow its declared review inventory, while full and reference-fidelity tiers require host-proven reviewer provenance rather than self-attested receipt JSON.
- Ship the two-lane repository rules engine with bounded discovery, static and glob-scoped delivery, deduplication, compaction-aware reinjection, and untrusted-data fencing.
- Ship the evidence-ledger loop CLI verbs and their `brief.md`, `goals.json`, and append-only `ledger.jsonl` state contract without weakening completion or review-blocker gates.
- Ship LitResearch's append-only `claim-graph.jsonl` protocol and verification gate together with the required package-root attribution notice; unverified claims remain outside synthesis.
- Ship Lit Plan's plan scaffolder, machine-checkable checklist row grammar, and sticky high-accuracy review gate without granting the planning agent execution authority.
- Enroll the LSP capability/setup and structural-search guidance plus the added `lit-burnoff-file`, `comment-checker`, `debugging`, `deep-interview`, `lsp`, `lsp-setup`, `rules`, and `structural-search` skill and route surfaces that exist in the prepared tree.
- Keep the rules glob differential reproducible from this repository alone: `picomatch` is a dev dependency, the runtime matcher remains dependency-free, and no sibling checkout or environment fallback may satisfy the gate.
- Ship `frontend-ui-ux` and `visual-qa` as recursively managed native skills with bounded lazy activations, preserved detailed contracts, deterministic offline runtime helpers, strict schema/runtime parity, licensed provenance, and hash-checked install/doctor enrollment.
- Keep each managed skill tree self-contained: every helper import must resolve inside that skill's own `scripts/` directory, so the manifest's exact-tree check and the runtime import graph cover the same files. A cross-tree import is a release blocker because integrity can pass while imports are broken.
- Keep both model-facing UI/UX activations at or below 4096 UTF-8 bytes. Each concise `SKILL.md` must route `references/complete-contract.md`; that detailed frontend contract must keep one question-bearing table row for each of the fifteen focused topic documents. An unrouted detail document is a release blocker.
- Keep the `visual-qa` verdict families disjoint: `BLOCKED_*` names an absent capability, `FAIL_*` names a completed check that rejected the work, and blocked outranks fail. A review failure routed to a blocked code is a release blocker.
- Regenerate `skills/managed-skill-manifest.json` with `npm run gen:managed-skill-manifest` whenever a managed skill asset is added, removed, or edited. Never hand-edit it.
- Regenerate `skills.lock.json` with `npm run gen:skills-lock` after any skill or pack change. Name an added or removed skill with `-- --accept-new <id>` or `-- --drop <id>`; raise a budget by hand only when a skill grows on purpose, and never lower one to pass.
- Exercise the exact eight-scenario benchmark only through installed public validators, pair every seeded defect with a no-finding control, and fail closed if the installed capability tree mutates.
- Keep reference dimensions/hashes, Design Contract date-time/source/count boundaries, evidence/review contracts, PNG/TUI resource bounds, and importer realpath containment covered by focused and packed-consumer probes.
- Keep the `docs/reference.md` Runtime Skills catalog in exact membership with the actual top-level `skills/*/SKILL.md` directories. A new, omitted, duplicated, or stale catalog id must fail the docs guard; release prose must not hard-code a count that can drift.
- Ship the exact verified 167-file canonical frontend reference library as a separately managed, byte-preserved corpus with its legal files and path/size/SHA-256 manifest, without changing the normalized retrieval dataset or granting execution or fetch authority.
- Ship Autoresearch as one recursively managed ten-mode family, Autoconference as one recursively managed seven-mode family with an explicit Autoresearch dependency and fail-closed OpenCode task-capability gate, and Wikify as one recursively managed five-mode local-wiki family.
- Enroll the family trees, nested contracts, templates, provenance, licenses, command aliases, bounded leading chat activation, package payload, installer, and doctor checks without adding tools, agents, MCP servers, daemons, publication actions, or implicit write authority.
- Keep Autoresearch and Autoconference plan routes read-only until an approved `lit-plan` packet enters explicit `/start-work`; keep Autoconference children depth-one and packet-only, and keep Wikify sources inert and local with LitResearch evidence receipts and review-work continuity.

## Preflight

- Confirm `package.json` name is `@litfamily/litopencode`, its executable alias is `litopencode`, and native IDs remain `litopencode`.
- Confirm `package.json` and `package-lock.json` versions are in lockstep.
- Confirm both README entry paths, `docs/reference.md`, `docs/reference-Ko-KR.md`, `docs/migration.md`, and `docs/release-checklist.md` describe the current implementation state. Use the authoritative family handoff from the umbrella root for family-level state.
- Confirm installer, doctor, and README describe `~/.config/opencode/litopencode.json` and per-agent model routing.
- Capture the installer in a real pseudo-terminal and verify numbered stages, active spinner motion, retained completion lines, aligned borders at 80 columns, the stage-three write boundary, the final restart/Tab receipt, and a readable `NO_COLOR` fallback. Confirm CI/non-TTY/dry-run output remains stable.
- Confirm a fresh config hook routes lead, planning, and review roles to `openai/gpt-6.3-astra`/`xhigh`, while execution/research helpers and ordinary workers use `openai/gpt-6-luna`/`max`; `gpt-6.2-sol`/`xhigh` is the coding-lead alternative, and `gpt-6.2-astra`, `gpt-6-astra`, `gpt-6.1-sol` and `gpt-6-sol` stay accepted as earlier generations. Ordinary install/update preserves existing model routes, and explicit global/project category and per-agent routes preserve unrelated OpenCode settings.
- Confirm existing `momus` and `litwork-reviewer` host entries preserve any explicit route and host fields, while route-less entries receive Astra/xhigh without losing prompts, tools, or permissions. Confirm packed install accepts GPT-6 Luna/xhigh and GPT-5.6 Luna/xhigh, moves a managed route set to `ultra` to `max` with a backup and a one-line notice, preserves custom model IDs, and doctor lists every authored effective route with unsafe diagnostics without rewriting user config. Keep concurrency 20 `advisory` without inventing a numeric worker-limit key.
- Confirm balanced/YOLO permission modes remain explicit opt-in only, default installs do not relax permissions, `lit-plan` edit/bash deny guards remain enforced, and docs tell users to restart OpenCode after config changes.
- Confirm README, runtime skills, and feature catalog state the verified native goal verdict (OpenCode 2.2 and later has `/goal`, OpenCode 1 does not, a user-made goal is never touched) and keep durable goal state under `.litopencode/litgoal`.
- Confirm the Runtime Skills section in `docs/reference.md` exactly matches the actual top-level skill directories and the forced listener-denial regression runs all no-network security cases with zero skips.
- Confirm the packed `vendor/handoff/` corpus for `lit-handoff` preserves its managed inventory and hashes, while installed native skills remain flat wrappers that preserve user-owned collisions; exclude `.pyc`.
- Confirm each moved content skill (`lit-pptx`, `lit-docx`, `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization`, `frontend-ui-ux`, `visual-qa`, `lit-typographic-motion`, `readme-studio`) packs and installs as its one-file pointer, its routes still reach it, and a user-copied folder in its place survives `litopencode install`.
- Confirm `.litopencode/`, `.litcodex/`, generated evidence, reference archives, fixture-only paths, and package archives are excluded from the packed payload.
- Verify the README motion cover at `docs/assets/cover-motion.webp` and its reduced-motion still
  `docs/assets/cover-motion-still.webp`: confirm the Markdown rendering and alt text in both READMEs,
  and retain the independent canonical ASCII hero. Confirm the social preview at `docs/assets/social-preview.png`
  is the 1280x640 sunset card and that the brand page shows it. The Ignition robot art stays removed.
  Keep obsolete root covers and generators archived outside this product, preserving their bytes.
  Pack JSON must exclude `cover.png`, `docs/assets/cover.*`, `generate_cover.py`, and
  `docs/release-checklist.md`, while keeping operational docs, compiled CLI/plugin/types,
  skills and vendor closures. Small native icons are not covered by the cover exclusion.
- Confirm the dependencies were looked at by hand for this release, and at least monthly: routine dependency-update pull requests are off (`open-pull-requests-limit: 0` in `.github/dependabot.yml`), so run `npm outdated` and review the commit pins on the `uses:` lines under `.github/workflows/`.

## Required Gates

Run these commands from the repository root:

```sh
npm run build
npm test
npm test
npm run typecheck
npm run check:managed-skill-manifest
npm run scan:legacy-tokens
npm run check:version
npm run check:pack-payload
npm run qa:negative-gate-matrix
npm run qa:installed-resource-tamper
npm run qa:behavior-replacement
npm run qa:rules-glob-differential
npm pack --dry-run --json
```

`npm run qa:real-surface` builds once and then runs the four probes in this order: `qa:negative-gate-matrix`, `qa:installed-resource-tamper`, `qa:behavior-replacement`, and `node tools/run-wikify-surface-probe.mjs`.

Expected results:

- tests pass twice to reduce stale or misleading success output risk
- build emits `dist/*.js` and `dist/*.d.ts`
- typecheck exits cleanly
- managed-skill manifest reports zero drift; unpinned, changed, or missing managed assets fail the gate
- scanner exits cleanly with zero guarded-token matches and no allowlist exemptions
- version lockstep exits cleanly
- payload guard exits cleanly
- the negative gate matrix reports every standing row, prints its negative control as `mismatch-detected=YES`, and exits non-zero on any row whose observed outcome differs from its expectation
- the tamper probe reports clean, corrupted, and restored integrity for one pinned managed asset and a cleanup receipt with `remaining_paths=0`
- the behavior probes report `REPLACED` for update-notifier concurrency, the schema-3 bounded-authority lifecycle, and subagent depth-one containment
- the rules glob differential resolves repo-local `picomatch`, reports only the documented pinned dialect classes, and reports zero unpinned divergences
- dry pack emits a manifest and leaves no root package archive behind

## Replacement Real-Surface QA

The `qa:*` scripts are the replacement layer for behaviour that the unit tests
prove indirectly. They are additive: they run alongside `npm test`, never instead
of it, and no test or fixture may be removed until this layer proves equal or
better coverage of the behaviour being retired.

| Script | Surface it drives | What it proves |
| --- | --- | --- |
| `qa:negative-gate-matrix` | `litopencode doctor`, `tools/check-pack-payload.mjs` | three negative-gate rows (tampered and restored installed resource, forbidden package paths), each with its expected and observed outcome, plus a negative control that proves the comparator can fail |
| `qa:installed-resource-tamper` | `litopencode install` and `litopencode doctor` against an isolated temporary root | a corrupted pinned managed asset fails integrity by name and passes again once restored |
| `qa:behavior-replacement` | shipped `dist/cli/update-check.js`, shipped `dist/index.js` plugin exports and `config` hook | update-notifier concurrency including future-dated cache and lock timestamps, schema-3 bounded-authority CAS fail-closed idempotency, and subagent depth-one containment |
| `node tools/run-wikify-surface-probe.mjs` | Wikify tool, `tool.execute.after`, chat, and command hooks against isolated temporary state | Wikify capture/save flow, review-needed automatic receipts, route reachability, and no live-profile mutation |

Rules the layer keeps:

- Every probe runs against an isolated `mkdtemp` root. No probe reads or writes a
  live profile, and each driver ends with a cleanup receipt naming every
  temporary path it removed.
- A row that cannot be exercised is reported as `BLOCKED` with its exact reason.
  It is never dropped and never reported as passing.
- Two rows diverge from the shorthand in the standing matrix. `capture bytes
  changed after manifest` and `same-context self-review` are written as FAIL
  there, while this runtime answers `BLOCKED_IMMUTABLE_INPUT_MISMATCH` and
  `BLOCKED_INDEPENDENT_REVIEW_UNAVAILABLE` because a blocked capability outranks
  a failed check. Both rows print `standing-matrix=` next to the shipped
  contract outcome and a `MATRIX-DIVERGENCE` line, so the difference is visible
  rather than reconciled away.

## Packed Artifact Probe

After the source gates pass, verify the packed artifact in a temporary directory:

```sh
tmp="$(mktemp -d)"
version="$(node -p "JSON.parse(require('node:fs').readFileSync('package.json', 'utf8')).version")"
npm pack --pack-destination "$tmp"
tar -xzf "$tmp"/litfamily-litopencode-"$version".tgz -C "$tmp"
node --input-type=module -e "import('$tmp/package/dist/index.js').then((m) => { const id = m.default?.id ?? m.pluginId; if (id !== 'litopencode') throw new Error('unexpected plugin id'); console.log(id) })"
(
  cd "$tmp/package"
  npm run scan:legacy-tokens
  npm run check:version
  npm run check:pack-payload
  npm run typecheck
)
rm -rf "$tmp"
```

Expected results:

- plugin import prints `litopencode`
- package payload includes compiled `dist/*.js` and `dist/*.d.ts` files, not `src/*.ts`
- package payload includes the package-level `vendor/handoff/` tree plus its approved legal/provenance files, without `.pyc`
- `scan:legacy-tokens` reports zero guarded-token matches; non-empty allowlist entries are not release exemptions
- `check:version` skips lockstep when the source-only lockfile is absent from the packed artifact
- `typecheck` skips when TypeScript dev dependencies are not installed in the packed artifact
- `check:pack-payload` still validates the packed manifest

## Installed Package Probe

After the packed artifact probe, verify the public install surface in a clean temporary npm project:

```sh
tmp="$(mktemp -d)"
version="$(node -p "JSON.parse(require('node:fs').readFileSync('package.json', 'utf8')).version")"
npm pack --pack-destination "$tmp"
mkdir "$tmp/consumer"
(
  cd "$tmp/consumer"
  npm init -y
  npm install "$tmp"/litfamily-litopencode-"$version".tgz
  npm ls @litfamily/litopencode --all
  node --input-type=module -e "import('@litfamily/litopencode').then((m) => { if (typeof m.default !== 'function' || m.pluginId !== 'litopencode') throw new Error('unexpected package exports'); console.log(m.pluginId) })"
  node_modules/.bin/litopencode --help
  node_modules/.bin/litopencode doctor --root .
  node_modules/.bin/litopencode install --dry-run --root .
  node_modules/.bin/litopencode install --dry-run --root . --yolo
  node_modules/.bin/litopencode install --dry-run --root . --permission-mode balanced
  node_modules/.bin/litopencode install --root .
  test -f litopencode.json
)
rm -rf "$tmp"
```

Expected results:

- `@opencode-ai/plugin` is declared consistently with `package.json` dependencies so TypeScript host typings and runtime imports resolve in packed and installed probes
- package import prints `litopencode`
- CLI help, doctor, install dry-run, and write-enabled install exit 0
- `install --dry-run --yolo` exits 0, reports `permissionMode: yolo`, and writes no files
- `install --dry-run --permission-mode balanced` exits 0, reports `permissionMode: balanced`, and writes no files
- write-enabled custom-root install creates or updates `opencode.json`, creates `litopencode.json` when missing, and preserves existing `litopencode.json` agent routes without echoing unrelated config secrets
- write-enabled custom-root install exposes both flat managed native skill wrappers to OpenCode discovery; doctor hash-checks the package-vendored source and reports scientific Python readiness separately
- temporary project cleanup removes the probe directory

## OpenCode Host Probe

Use the installed temp-project package, not the source tree, to import `@litfamily/litopencode`, import `@litfamily/litopencode/server`, call the plugin function, invoke the config hook, chat-message hook, command hook, `lit`, `litwork`, `start-work`, and `review-work` tools, and before/after tool guard hooks. Expected results:

- `server()` exposes config, tool, chat-message activation, command activation, text-completion, dispose, and non-enumerable tool guard hooks
- config registers the LitOpenCode agent roster
- config applies the shipped role split to every registered agent and proves a project-local per-agent route can replace an exception default
- config applies `litopencode.json` provider/model/reasoning overrides to `lit-loop`, `lit-plan`, `lit-implement`, and configured specialist agents
- config exposes exact LUNA model plus selected variant routes, keeps `lit-plan` deny guards, and treats at most 20 concurrent subagents as advisory because OpenCode has no verified numeric hard-limit setting
- an explicit LUNA installer selection writes the host-native LUNA `limit.context`/`limit.input` ceiling of `372000`, `limit.output` of `128000`, and `compaction.reserved` of `37200`, which OpenCode 1.17.18 evaluates as the 334800-token auto-compaction threshold; all non-selection installs preserve existing host values
- config applies `permissionMode: "balanced"` or `permissionMode: "yolo"` as explicit OpenCode top-level permission policies, including YOLO `external_directory`, while `lit-plan` remains agent-level edit/bash `deny`
- native goal verdict remains explicit: native goal support is claimed only where the host exposes the `opencode.goal` RPC, a host without it records `native-goal-unavailable`, and a goal the user made is never resumed, cleared or overwritten
- `/litwork`, `/start-work`, `/review-work`, `/lit-korean`, and `/text-neutralization` command activation records durable redacted ledger events
- standalone prompt `lit` and explicit route phrases (`lit plan`, `lit review`, `lit research`, `lit goal`) inject the matching host-adapted directive without storing raw prompt text or firing on slash-command mentions; start-work chat activation requires leading `start-work` or `lit start work`, while diagnostic, copied, quoted, and blockquote mentions never select start-work or append a false start-work event; an independent final `lit` in such diagnostic prose still activates only `lit-loop`, and ordinary prose such as `research ... lit` remains on the default lit-loop directive
- schema-3 `/start-work` lifecycle probes cover init/pause/trusted resume/cancel/complete, monotonic CAS, session/work fail-closed behavior, bounded compaction and reconciliation, consumed-grant retention, exact fenced progress, one-continuation delivery receipts, and inert copied/quoted/slash/stale text
- exact bare `handoff` and `lit-scientific-visualization` messages select their native routes; slash and bare routes select the discipline for a session-local standard/micro completion mark, while generic, quoted, fenced, multipart mixed, and near-miss text cannot activate a discipline. The model emits its own first-line probe; the hook never fabricates it.
- `lit`, `litwork`, `start-work`, and `review-work` tools record durable ledger events
- malformed LitOpenCode tool args are denied fail-closed

## Benchmark-Backed Superiority Guard

Any benchmark-backed superiority statement against the REFERENCE must be checked through the exported claim policy before release notes, README copy, or package docs use it.

- Run or inspect `classifyReferenceSuperiorityClaim` for the exact wording.
- Run or inspect `benchmarkGateAllowsStrongClaim` for the measured suite result.
- Universal or unconditional claims are blocked, including wording that says LitOpenCode is always better, better on every possible real task, or “무조건” better.
- Strong wording is allowed only when scoped to the measured OpenCode-native benchmark suite and every threshold passes.
- For a declared benchmark universe, run `certifyDeclaredBenchmarkUniverse` and `renderDeclaredBenchmarkUniverseClaim`; this may say all tasks in that declared universe passed, but it must not imply all possible real development tasks.
- If the claim guard returns `blocked`, replace the wording with the safe benchmark-scoped alternative returned by the API.

## GitHub and npm README Pages

The repository's `README.md` and `README-Ko-KR.md` are the short GitHub landing pages, with assets loaded by relative `./docs/...` paths. The guide, skills gallery, screens and artwork that moved off them live in `docs/guide.md`, `docs/skills.md`, `docs/screens.md` and `docs/brand.md`, each with a `-Ko-KR` twin. Those pages and `docs/assets/social-preview.png` are GitHub-only: `.npmignore` and `check:pack-payload` keep them out of the tarball, and the npm pages link them on GitHub. The npm package page is a shorter card kept in `README-npm.md` and `README-npm-Ko-KR.md`, with every asset and link pinned to `https://cdn.jsdelivr.net/npm/@litfamily/litopencode@<version>/`. Those pinned URLs return 404 until the version is published. The npm sources use a hyphen, not `README.npm.md`, because npm always packs root files named `README.*`.

`tools/readme-for-npm.mjs` swaps the pages:

- `node tools/readme-for-npm.mjs check` validates the npm pages: every jsDelivr pin matches `package.json`, no relative or non-HTTPS target remains, the GitHub full-guide link is present, the repository-only checklist is not linked, and each page stays under 32 KiB and under half of its GitHub page.
- `apply` runs `check`, saves the GitHub pages with their SHA-256 in the ignored `.readme-npm-backup/` directory, and copies the npm pages over `README.md` and `README-Ko-KR.md`. A second `apply` is a no-op.
- `restore` puts the GitHub pages back byte-identical after checking the recorded hashes, then removes the backup.

`prepack` runs `npm run build && node tools/readme-for-npm.mjs apply` and `postpack` runs `restore`, so a plain `npm pack` or `npm publish` packs the npm pages and leaves the working tree unchanged. `prepublishOnly` runs before `prepack`, so the test gate still reads the GitHub pages. `.npmignore` and `check:pack-payload` keep `README-npm*.md`, `.readme-npm-backup/` and the swap script out of the tarball.

A publish that passes `--ignore-scripts` skips `prepack` and `postpack`. For that flow, run the tests first, then:

```sh
node tools/readme-for-npm.mjs apply
npm publish --access public --ignore-scripts
node tools/readme-for-npm.mjs restore
```

Do not run `npm test` or `prepublishOnly` while the npm pages are applied; the README tests read the GitHub pages and fail. If a pack fails before `postpack`, run `restore` by hand. `npm pack --dry-run --json --ignore-scripts` lists the same files with or without the swap; only the contents of the two README files differ.

## HUMAN-ONLY Registry Publication

The automated readiness workflow stops before registry mutation. After every
required gate passes from a clean checkout, the exact target version returns
`E404`, `npm whoami` confirms the intended account, and the user gives final
explicit publication approval, run this command from the repository root:

```sh
npm publish --access public
```

This command publishes only the scoped `@litfamily/litopencode` package described by the
root `package.json`. It does not authorize or create a Git tag, GitHub Release,
or live OpenCode installation; each remains a separate human-approved action.

## No-Publication Guardrails

- Do not run the npm registry publication command in this workflow.
- Do not push repository refs from this workflow.
- Do not create or move repository tags from this workflow.
- Do not add npm or node auth token values, token variables, or registry credentials to local files, CI, evidence, or docs.
- Do not add a release job, deploy job, publication secret, write permission, or history rewrite step without explicit user authorization.
- CI must keep `permissions: contents: read` and must continue to run tests, typecheck, scanner, version lockstep, dry pack, and payload guard.

## Payload Review

Use `npm pack --dry-run --json --ignore-scripts` after `npm run build` as the observable package surface for payload checking. The manifest must include only public package files required for the compiled JavaScript plugin, type declarations, CLI, docs, and guard scripts. It must not include local state, implementation evidence, reference archives, temporary fixtures, dependency folders, source TypeScript, or generated package archives. Source-only guard inputs such as `package-lock.json` and `tools/legacy-token-allowlist.json` stay out of the public payload; their scripts must degrade explicitly and safely when those inputs are absent in the packed artifact.

## Final Verification Reminder

FV-ALL-style verification is reproducible from the commands below. Do not cite a
local maintainer evidence path as public release proof; local evidence
directories stay untracked and out of the package.

Final verification must run `npm test` twice, then `npm run typecheck`, `npm run scan:legacy-tokens`, `npm run check:version`, `npm run check:pack-payload`, and `npm pack --dry-run --json`. It must also replay the isolated CLI dry-run, durable-ledger, documentation, runtime-skill, and OpenCode host probes described above against the current candidate bytes.
