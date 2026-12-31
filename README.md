<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/cover-motion-still.webp" /><img src="./docs/assets/cover-motion.webp" width="100%" alt="LitFamily motion cover: a terminal in a sunset look. LitOpenCode's round-cornered card frames the screen with its stage map, task gauge, skill pills, lanes and context gauge, a pixel LITFAMILY wordmark and a striped half-sunk sun fill the middle, the row of eight product names lights LITOPENCODE, and a /lit-loop prompt waits at the bottom." /></picture></p>

# LitOpenCode

**LitOpenCode is an add-on for OpenCode. It makes the agent check its own work before it says "done", and leaves a note so the next session starts where this one stopped.**

<p align="center">
<a href="https://www.npmjs.com/package/@litfamily/litopencode"><img src="./docs/assets/readme/badge-version.svg" alt="1.1.24" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litopencode"><img src="https://img.shields.io/npm/dm/@litfamily/litopencode?label=downloads&color=D7F75B" alt="npm downloads per month" /></a>
<a href="./LICENSE"><img src="./docs/assets/readme/badge-license.svg" alt="MIT license" /></a>
<a href="https://github.com/wjgoarxiv/litopencode"><img src="https://img.shields.io/github/stars/wjgoarxiv/litopencode?style=social" alt="GitHub stars" /></a>
</p>

You ask OpenCode for a feature. It writes the code and says it is finished, and a day later you find the tests never ran. You open a new session and explain the whole project again.

With LitOpenCode you add `lit` to the same request. The agent reads the code first, makes the change, runs the tests that cover it, and ends by telling you what it checked and what it could not. When you stop, type `handoff`. The agent saves a note in `HANDOFF.md`, and the next session reads it and carries on.

<p align="center">
<a href="#install">Install</a> &nbsp; <a href="#quick-start">Quick start</a> &nbsp; <a href="./docs/guide.md"><img src="./docs/assets/readme/lucide-book-open.svg" width="16" alt="" /> Guide</a> &nbsp; <a href="./docs/screens.md"><img src="./docs/assets/readme/lucide-play.svg" width="16" alt="" /> Screens</a> &nbsp; <a href="./docs/skills.md">Skills</a> &nbsp; <a href="./LICENSE"><img src="./docs/assets/readme/lucide-shield-check.svg" width="16" alt="" /> MIT</a> &nbsp; <a href="./README-Ko-KR.md">한국어</a>
</p>

<p align="center"><img src="./docs/assets/demo.webp" width="960" alt="A silent loop of an OpenCode session with LitOpenCode, in eight captioned steps. The prompt &quot;lit fix the --shout flag so it prints capitals, with a test&quot; raises a toast, 🔥 LIT IGNITED · lit-loop 🔥, and the LIT card under the prompt lights WORK. Its bar follows OpenCode's todo list from 0/3, and two lanes, Lit Forge and Lit Prover, get their own rows. The test fails first, a toast says Goal set, the fix passes and the next toast says C1 passed. node greet.js --shout Ada prints HELLO, ADA!, and the card ends on COMPLETE ✓ with criteria 1/1." /><br /><sub>One request from start to finish: a toast, the todo-driven bar, two lanes and COMPLETE. The LIT card and the toast are LitOpenCode's own output; the OpenCode screen around them is redrawn.</sub></p> <!-- demo-gif -->

## Install

You need Node.js with npm, and [OpenCode](https://opencode.ai) with a model provider already set up: OpenCode 1 (1.18.29 or later), OpenCode 2, or both side by side. Run this once, from any terminal:

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install
```

The installer finds `opencode` and `opencode2` and sets up each one it finds; `--host v1`, `--host v2` or `--host both` picks for it. It asks which models to use, how much freedom the agents get (it starts at `safe`, where OpenCode asks you before acting), how replies should look, at what share of the context window it writes a handoff note (`--auto-handoff <10-95|off>` answers it in advance), and whether to add a short LitFamily block to OpenCode's global `AGENTS.md`. Arrow keys and Enter answer every question. At the end it offers the extension pack once, and Enter means no.

Want to look first? Add `--dry-run` to see every change before anything is written. After the install, restart OpenCode so the plugin loads. The guide covers [every install option](./docs/guide.md#install-options), [choosing models](./docs/guide.md#choosing-models) and [the plugin without the installer](./docs/guide.md#plugin-only-without-the-installer).

<details>
<summary>Or let a coding agent install it</summary>

Paste this into the agent you already use. It checks first, shows you the plan and waits for your yes before anything changes. `litopencode install --agent` prints the same steps.

```text
Please install LitOpenCode, the lit workflow plugin for OpenCode, on this machine.
1. Check that Node.js, npm and OpenCode are installed (node --version, npm --version, opencode --version or opencode2 --version). If one is missing, stop and tell me.
2. Preview. Run: npm exec --yes --package @litfamily/litopencode@latest -- litopencode install --dry-run
   Show me what it would change. It prints JSON and writes nothing.
3. Then ask me whether to go ahead with every default or change some:
   Lead model: gpt-6.3-astra on OpenAI (--provider <openai|xai> --model <id>, or --model <provider/id>), effort xhigh (--effort <e>).
   Helper model: gpt-6-luna on OpenAI (--subagent-model <provider/id>, together with --model), effort max (--subagent-effort <e>).
   Permissions: Safe (--permission-mode <safe|balanced|yolo>). LitFamily block in AGENTS.md: Yes (--no-agent-file).
   Auto handoff: a handoff note at 40% of the context window (--auto-handoff <10-95|off>).
   No flag, so I can choose them later: the model route with /lit-model in a chat, the output style (None) with install in my own terminal.
   Icon font: install and update add SymbolsNerdFontMono-Regular.ttf to ~/Library/Fonts (macOS) or ~/.local/share/fonts (Linux) by themselves, only when no icon font is here.
   Visible surface: the LIT card under the prompt and the LIT panel in the sidebar, both on by default.
   Extension pack: No. It adds 17 skills that make decks, documents, workbooks, figures, web interfaces, covers and films, and 3D scenes, from github.com/wjgoarxiv/wjgoarxiv-skills (rendering 3D scenes needs Blender, which the pack does not install). No answer, or keeping every default, means No: install nothing and say nothing more about it. The install's own --yes is never a yes to the pack.
4. Wait for my yes. Use only the npm package @litfamily/litopencode: add no other source (the extension pack, after my explicit yes, is the one exception), edit no OpenCode config by hand, and leave hooks, trust and sign-in to me.
5. Install, with the flags for any answer I changed at the end. Run: npm exec --yes --package @litfamily/litopencode@latest -- litopencode install --yes
   To update later, run the same line again.
   Only if I said yes to the extension pack, and only after that install finished, run once: npm exec --yes --package @litfamily/litopencode@latest -- litopencode extensions install --all --yes
6. Check. Run: npm exec --yes --package @litfamily/litopencode@latest -- litopencode doctor
   It passes when install.ok, install.plugin.ok and install.nativeSkills.ok are true, and the install printed a ROUND_ENDS: line. Quote any warning.
   If a step fails, show me the lines and stop.
7. Show me this and ask if both ends are round:  LIT 
   Round: nothing to do.
   Boxes: tell me that my terminal's own font has to be a full Nerd Font or have Symbols Nerd Font Mono as its fallback font (iTerm2 Non-ASCII Font, VS Code fontFamily, kitty symbol_map; Terminal.app has no fallback setting), then ask again.
   Over SSH or on a phone: leave it as it is.
8. Tell me what only I can do: restart OpenCode (quit and start OpenCode 1 and 2 again), press Tab and choose lit-loop, sign in to a model provider, and approve what OpenCode asks.
```

</details>

## Quick start

Open OpenCode in a project. It starts on the `lit-loop` agent; if another one is showing, press **Tab** until **lit-loop** appears. Write your request the way you always do, with `lit` at the start or the end:

```text
lit fix the date parsing bug in src/dates.js, with a test
```

A toast reads `🔥 LIT IGNITED`, so you know the request was picked up. When your project has a test command, LitOpenCode offers to make "this is done and the tests pass" the goal, and you answer `yes` or `no`. The agent then fixes the bug, runs the tests and tells you what it checked. What it did is recorded in `.litopencode/litgoal/`. The model can still be wrong, so open the result and look.

When you stop for the day, type `handoff`. When you come back, or lose the thread, type `lit now`: it says where things stand and what you have to do.

A request without `lit` starts no workflow. The short standing rules and the safety guards stay on, a plain status question such as `What's next?` gets the `lit now` answer, and a request that fits an extension you installed can bring the agent a hint about it.

## What you can type

Most days `lit <task>` is all you need. For a bigger job, go step by step; each step leaves a record the next one reads.

| When you want to… | Type | What you get |
| --- | --- | --- |
| Get a task done and checked | `lit <task>` | The change, the tests it ran, and a short report |
| Think before building | `lit plan <task>` | A written plan from `lit-plan`, which cannot edit files. Nothing starts until you answer |
| Let a plan run on its own | `yes` to that plan, or `/start-work` | The whole plan worked through, then one report |
| Clear up a vague idea | `/deep-interview <idea>` | Questions until the goal is clear |
| Have work reviewed | `/review-work` | A review from five angles, worst findings first |
| Research a question | `/litresearch <question>` | An answer with a source next to each claim |
| Stop for now | A bare `handoff`, or `/lit-handoff` | Decisions and the next step, saved to `HANDOFF.md` |
| See where things stand | `lit now` | What is done, what is running and what you do now. In a new session, a card of your recent sessions |

[All skills and commands, with pictures](./docs/skills.md) · [the full workflow, step by step](./docs/guide.md#the-full-workflow-step-by-step)

## What you see

Every picture here is LitOpenCode's own output, drawn from made-up projects.

**While it works,** the LIT card sits under the prompt. It shows the step you are on, the criterion being checked, the helpers running beside it and how full the context window is.

<p align="center"><img src="./docs/assets/readme/status-card-working.webp" width="760" alt="The LIT status card while a lit-loop request runs. The top border reads 🔥 LIT · lit-loop, with a round pink LIT pill fading cyan through blue and violet, and CRITERION ● on the right. The first row shows the workflow map interview – ━━ plan – ━━ CRITERION ── review · ── done · with the current step as a round pill filled from violet to cyan, and 2 lanes 0m at the right edge. The second row reads └ criterion 1/3 with a round bar about a third full, next ▸ C2 the default greeting is unchanged, and the live step ⠏ bash · 0:09 at the right edge. The third row shows the lit-loop job with a green bar, 1/3 running. Below, 2 lanes in parallel lists explore and test-writer, both running for under a minute on a thin line, and beside them a three-row sun, sky blue, blue and violet with dark slits, sinks into a lit sea under a few stars. The last row reads skills lit-loop, with lit-loop as a bright cyan chip. The border glows from pink to cyan. The bottom border shows ctx 4% with a short round bar, then ⎇ main." /></p>

**When a long run ends,** you get one report: what is done, what is blocked and why, what was skipped, and the command that puts your files back.

<p align="center"><img src="./docs/assets/readme/showcase-end-report.webp" width="760" alt="The end report of a no-question run: three of four rows done, the publish row blocked, four steps skipped and not run (npm version patch, git tag, npm publish, git push), and the restore command litopencode start-work restore 2026-10-13-quoted-commas. Nothing waits for an answer." /></p>

**When you come back,** `lit now` in a new session gives you a short card: what changed, the one thing to do now, and what to type. `lit now detail` shows the board of all your recent sessions. (`lit adhd`, in the picture, is the same word.)

<p align="center"><img src="./docs/assets/readme/showcase-adhd-en.webp" width="560" alt="The English lit adhd card, from `lit adhd --en`: since 09:10 one finished and one waiting on you; do now answer the question in the Refund webhook retries session; nothing to type, you answer in that session." /></p>

[Screens](./docs/screens.md) has the rest: the installer, the toasts, the goal question and the six-line card. [How to read the LIT card](./docs/guide.md#the-lit-card) explains each part of it.

## Let it run while you are away

Write a plan with `lit plan <task>` and answer `yes`. LitOpenCode first saves a restore point of your project files, then the agent works through the plan without asking you anything. It will not push, publish, tag, bump a version, read secrets, write outside the project, or commit on a branch the plan's `Run charter:` line does not name. Those steps are skipped and listed in the report, ready for you to run yourself. To test the plan first, type `lit crucible`: before the run it tells you how the plan could break and where it will need you, and once the run is going it answers `CONTINUE`, `FIX` or `STOP`.

If you don't like the result, run `npm exec --package @litfamily/litopencode@latest -- litopencode start-work restore <work-id>` from the report, and the saved files come back. When no restore point can be made, for example without git, the run asks you instead. The guard reads commands as text, so it is a careful helper and not a sandbox. [How a run works, and how to make it ask](./docs/guide.md#leaving-a-run-to-finish-by-itself)

Long conversations are covered too. At 40% of the context window LitOpenCode saves a handoff, compacts the conversation and loads the note back. [Change the percent or turn it off](./docs/guide.md#automatic-handoff)

## Extensions

Slides, Word reports, Excel sheets, figures, web pages, short films and 3D scenes come from seventeen extra skills on the [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills) shelf. You don't have to set anything up. Ask for a deck with `lit`, and the agent asks once whether to install the skill. After your yes it installs the skill itself and carries on with the deck. The 3D skills have no such prompt: you add them with the install question or `litopencode extensions install --family 3dscenes`.

<table>
<tr><td width="33%" valign="top"><img src="./docs/assets/readme/showcase-deck.webp" width="260" alt="Contact sheet of a nine-slide computational-brutalism deck on a hydrate rig: a dark cover, a KPI row, a native line chart of pressure drop for three runs, a results table, a two-column comparison, four numbered steps, a dark statement slide, an approval box and an appendix." /><br /><b>lit-pptx</b> · nine slides, computational brutalism</td><td width="33%" valign="top"><img src="./docs/assets/readme/showcase-ui.webp" width="260" alt="A run monitor page for a hydrate rig: a side menu, four figure cards for reactor pressure, liquid temperature, gas uptake and induction time, a line chart of pressure drop with an induction marker at 30 minutes, an alarms list with coloured status dots and a control loop panel." /><br /><b>frontend-ui-ux</b> · a run monitor page</td><td width="33%" valign="top"><img src="./docs/assets/readme/showcase-pid-reactor-feed.webp" width="260" alt="An A2 P&amp;ID of a reactor feed train with the equipment drawn in its real shapes: feed tank TK-101, pump P-101, heater E-101, stirred reactor R-101, control valves TV-201 and LV-101, relief valve PSV-101, a legend and a title block." /><br /><b>lit-schematic</b> · pack example, a P&amp;ID on one A2 sheet</td></tr>
<tr><td colspan="3" valign="top"><img src="./docs/assets/readme/showcase-lab-rig-render.webp" width="780" alt="Photoreal render of a gas hydrate lab rig: a bench with a syringe pump, a gas chromatograph and a view cell in a glass water bath, a red gas cylinder at one end and a chiller joined to the bath by two black hoses." /><br /><b>3d-plant</b> · pack example, a 3D render of a lab rig built from its P&amp;ID</td></tr>
</table>

| Family | Skills | What they make |
| --- | --- | --- |
| `decks` | `lit-pptx` | PowerPoint decks |
| `documents` | `lit-docx` | Word reports, proposals and manuscripts |
| `sheets` | `lit-xlsx` | Excel workbooks with live formulas |
| `figures` | `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization` | Diagrams, P&IDs and cutaways, journal figures |
| `design` | `frontend-ui-ux`, `visual-qa` | Web pages, and a visual check of a finished one |
| `video-covers` | `lit-typographic-motion`, `readme-studio` | Short films and README covers |
| `3dscenes` | `3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`, `3d-plant` | 3D scenes, from the plan to the render. Rendering needs Blender, which the pack does not install |

[Installing from a terminal or by hand, updating and removing them](./docs/skills.md#moved-to-wjgoarxiv-skills)

## Check, update, remove

Put `npm exec --package @litfamily/litopencode@latest --` in front of these if `litopencode` is not on your path:

```sh
litopencode doctor      # is everything in place? changes nothing
litopencode update      # get the newest release now
litopencode uninstall   # take out what LitOpenCode added, keep your settings
```

In a healthy `doctor` report, `install.ok` is `true`. You rarely need `update`, because LitOpenCode looks for a new release when OpenCode starts; set `LITOPENCODE_NO_AUTO_UPDATE=1` to stop that. If your OpenCode config names an older `@litfamily/litopencode` version, `update` moves it to the new one, and `--yes` runs it without waiting for an answer. `uninstall --dry-run` shows what would go. If you also installed the package globally, finish with `npm uninstall -g @litfamily/litopencode`. [Troubleshooting](./docs/guide.md#troubleshooting)

## Learn more

| Page | What it covers |
| --- | --- |
| [Guide](./docs/guide.md) | Install options, the LIT card, goals, automatic handoff, long runs, safety, removal |
| [Skills and commands](./docs/skills.md) | Every route and skill with a picture, the extensions, and how the plugin works |
| [Screens](./docs/screens.md) | The installer, the health check, the toasts, the cards, and a 22-second film |
| [Workflow reference](./docs/reference.md) | Models, permissions, host hooks, all commands and settings |
| [Privacy](./docs/privacy.md), [artwork and licenses](./docs/brand.md), [terminal mark](./docs/lit-mark.md) | What leaves your machine, and the pictures used here |
| [Migration notes](./docs/migration.md), [Changelog](./CHANGELOG.md), [release checklist](./docs/release-checklist.md) | Renamed skills, what changed per version, and how a release is made |

## LITFAMILY

LitOpenCode is one of eight. Each LitFamily product is made for its own coding agent and works on its own, so install only the one you use: [LitClaude](https://github.com/wjgoarxiv/litclaude), [LitHermes](https://github.com/wjgoarxiv/lithermes), [LitCodex](https://github.com/wjgoarxiv/litcodex), LitOpenCode, [LitGrok](https://github.com/wjgoarxiv/litgrok), [LitMuse](https://github.com/wjgoarxiv/litmuse), [LitGravity](https://github.com/wjgoarxiv/litgravity) and [LitPi](https://github.com/wjgoarxiv/litpi) (for pi and oh-my-pi). The [LitFamily page](https://github.com/wjgoarxiv/litfamily) shows them side by side.

<details>
<summary>Copy ASCII logo</summary>

```text
                             ▄▄▄▄
                   ▗███▌   ▗██████▖
 ▗▄▄▄▄▄          ▗▟████▌   ▝██████▘
 ▐█████        ▗▟██████▌    ▝▀▜█▀▘
 ▐█████      ▗▟███████▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄
 ▐█████    ▗▟█████████████████████████ ▐█▀
 ▐█████    ████████████████████████████▀
 ▐█████    ██▛▘   ▄ ▄▄▄▄▖▄▄▄▄▄▄▄▄▄▄▄▄▄▖
 ▐█████    ▀    ▄██ ████▌█████████████▌
 ▐█████       ▄████ ████▌█████████████▌
 ▐█████     ▄█████▛                                 litopencode
 ▐█████  ▗▟█████▀▘       ▄▄▄▄▄     ▗▖
 ▐█████ ▐█████▀          █████     ▐▛▀
 ▐█████ ▐███▀            █████
 ▐█████ ▐█▀              █████
 ▐█████ ▝                █████
 ▐█████▄▄▄▄▄▄▄▖          █████
 ▐███████████▛           █████
 ▐██████████▀            █████

```

</details>

If LitOpenCode saves you a morning of "where was I?", a star on GitHub helps other OpenCode users find it.

To contribute, start with [Contributing](./CONTRIBUTING.md); questions go to [Support](./SUPPORT.md), security reports follow [Security](./SECURITY.md), and the [Code of conduct](./CODE_OF_CONDUCT.md) applies to everyone. LitOpenCode is released under the [MIT license](./LICENSE). Reference material bundled for `lit-handoff` keeps its own license files under `vendor/`, and the name, logos and mascot art follow the [trademark policy](./TRADEMARK.md).

Icons: [Lucide](./docs/assets/readme/Lucide-LICENSE.txt). ASCII glyphs: [JetBrains Mono, OFL](./docs/assets/readme/JetBrainsMono-OFL.txt).
