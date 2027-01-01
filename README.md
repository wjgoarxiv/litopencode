<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/cover-motion-still.webp" /><img src="./docs/assets/cover-motion.webp" width="100%" alt="LitFamily motion cover: a terminal in a sunset look. LitOpenCode's round-cornered card frames the screen with its stage map, task gauge, skill pills, lanes and context gauge, a pixel LITFAMILY wordmark and a striped half-sunk sun fill the middle, the row of eight product names lights LITOPENCODE, and a /lit-loop prompt waits at the bottom." /></picture></p>

<h1 align="center">LitOpenCode</h1>
<p align="center"><strong>Keep the work lit.</strong></p>
<p align="center">LitOpenCode is an add-on for OpenCode. When a long chat fills up, the agent saves a handoff note and goes on from it. Write lit before a request, and the agent also tests its work before it says "done".</p>

## Install

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install
```

Run it once, from any terminal. You need Node.js with npm, and [OpenCode](https://opencode.ai) with a model provider already set up: OpenCode 1 (1.18.29 or later), OpenCode 2, or both side by side.

- **Look first:** `npm exec --package @litfamily/litopencode@latest -- litopencode install --dry-run` prints every change and makes none.
- **Take it out:** `npm exec --package @litfamily/litopencode@latest -- litopencode uninstall` removes what LitOpenCode added and keeps your own settings.

**Then do this:**

1. Answer the questions. Enter takes the marked answer. The marked models are from OpenAI, so pick your own provider if you use another one. For the two extras Enter means **No**: the skill pack, and a list of your chats for the Tern terminal, which is asked only when Tern is on your computer. With Enter, the automatic handoff starts at 40%, and a short LitFamily block goes into OpenCode's global `AGENTS.md`. If you have no icon font, the installer adds a small one without asking (macOS and Linux).
2. Quit OpenCode and start it again, so the plugin loads. There is nothing else to approve.
3. Open a project. OpenCode starts on the `lit-loop` agent. If you see another one, press **Tab** until `lit-loop` appears. Then put `lit` in front of your next request.

[Every install option](./docs/guide.md#install-options) · [choosing models](./docs/guide.md#choosing-models) · [the plugin without the installer](./docs/guide.md#plugin-only-without-the-installer)

You can also hand the job to a coding agent. Paste it the prompt below. It shows you what would change and waits for your yes.

<details>
<summary>Install prompt for a coding agent</summary>

Copy the whole block. `litopencode install --agent` prints the same steps.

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

<p align="center">
<a href="https://www.npmjs.com/package/@litfamily/litopencode"><img src="./docs/assets/readme/badge-version.svg" alt="1.1.25" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litopencode"><img src="https://img.shields.io/npm/dm/@litfamily/litopencode?label=downloads&color=D7F75B" alt="npm downloads per month" /></a>
<a href="./LICENSE"><img src="./docs/assets/readme/badge-license.svg" alt="MIT license" /></a>
<a href="https://github.com/wjgoarxiv/litopencode"><img src="https://img.shields.io/github/stars/wjgoarxiv/litopencode?style=social" alt="GitHub stars" /></a>
</p>

<p align="center">
<a href="#install">Install</a> &nbsp; <a href="#quick-start">Quick start</a> &nbsp; <a href="./docs/guide.md"><img src="./docs/assets/readme/lucide-book-open.svg" width="16" alt="" /> Guide</a> &nbsp; <a href="./docs/screens.md"><img src="./docs/assets/readme/lucide-play.svg" width="16" alt="" /> Screens</a> &nbsp; <a href="./docs/skills.md">Skills</a> &nbsp; <a href="./LICENSE"><img src="./docs/assets/readme/lucide-shield-check.svg" width="16" alt="" /> MIT</a> &nbsp; <a href="./README-Ko-KR.md">한국어</a>
</p>

## What you see

**Before.** You work with the agent for two hours, and the chat fills the model's memory, the context window. OpenCode shortens the chat to make room. A decision you made in the first hour can get lost there, and you explain it again.

**With LitOpenCode.** You type nothing extra. When the chat has used 40% of the context window, LitOpenCode asks the agent to write the decisions and the next step to `HANDOFF.md`. It checks that the note was saved, shortens the chat, and gives the agent the note to read:

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/readme/auto-handoff-compact-dark.webp" /><img src="./docs/assets/readme/auto-handoff-compact-light.webp" width="760" alt="The message LitOpenCode sends once the conversation reaches 70%: Automatic handoff: this conversation has reached about 70% of the context window. Write the handoff now. It asks for the line Auto-handoff marker: ses_2b9f1c7a4e 2026-10-12T17:05:00.000Z under the handoff's title and a one-sentence reply that names the file. Below it, a toast titled LitOpenCode auto-handoff reads Handoff saved. Compacting the conversation now." /></picture><br /><sub>For this picture the handoff was set to 70%. A new install starts at 40%.</sub></p>

The other half is the word `lit`. Here is one whole request, from the first word to the last check:

<!-- demo-gif --><p align="center"><img src="./docs/assets/demo.webp" width="960" alt="A silent loop of an OpenCode session with LitOpenCode, in eight captioned steps. The prompt &quot;lit fix the --shout flag so it prints capitals, with a test&quot; raises a toast, 🔥 LIT IGNITED · lit-loop 🔥, and the LIT card under the prompt lights WORK. Its bar follows OpenCode's todo list from 0/3, and two lanes, Lit Forge and Lit Prover, get their own rows. The test fails first, a toast says Goal set, the fix passes and the next toast says C1 passed. node greet.js --shout Ada prints HELLO, ADA!, and the card ends on COMPLETE ✓ with criteria 1/1." /></p>

<p align="center"><sub>The film shows an earlier release on OpenCode 1. The LIT card and the toasts are LitOpenCode's own output; the OpenCode screen around them is redrawn.</sub></p>

## Quick start

Open OpenCode in a project and write your request the way you always do, with `lit` at the start or at the end:

```text
lit move src/api.js from callbacks to async/await, with a test for each function
```

A toast reads `🔥 LIT IGNITED`, so you know the request was picked up. If your project has a test command such as `npm test`, LitOpenCode asks whether "this is done and the tests pass" should be the goal. You answer `yes` or `no`. Then the agent makes the change, runs the tests, and ends with a short report. Most days this is all you need. These are the other words worth knowing:

| Type this | What you get |
| --- | --- |
| `lit plan <task>`, or `/lit-plan <task>` | A written plan. Nothing starts until you answer `yes` |
| `yes` to that plan, or `/start-work` | The whole plan worked through, then one report |
| `/review-work` | A review from five angles, worst problems first |
| `/litresearch <question>` | An answer with a source next to each claim |
| A bare `handoff`, or `/lit-handoff` | Decisions and the next step, saved to `HANDOFF.md` |
| `lit now` | What is done, what is running, and what you do now |

Leave `lit` out and no LitOpenCode workflow starts. Its short standing rules, its safety guards and the automatic handoff stay on. One question is an exception: ask only "What should I do now?" and you get the `lit now` answer.

[All skills and commands, with pictures](./docs/skills.md) · [the full workflow, step by step](./docs/guide.md#the-full-workflow-step-by-step)

## What it is good at

### A long chat goes on by itself

The automatic handoff is on from the start, and it runs when the agent has finished its turn. If a plan or a goal was running, LitOpenCode tells the agent to read the note and carry on. If nothing was running, the chat waits for your next message. If the agent did not save a note, LitOpenCode leaves the chat as it is and tells you so.

You choose when it happens. Type one of these as a message of its own:

| Type this | What happens in this project |
| --- | --- |
| `lit-handoff auto on 60 compact` | Note saved and chat shortened at 60% |
| `lit-handoff auto on 60` | Note saved at 60%. You run `/compact` yourself when it reminds you |
| `lit-handoff auto off` | No automatic handoff |
| `lit-handoff auto status` | The setting that counts now, and where it comes from |

[How the handoff works, and how to set it for every project](./docs/guide.md#automatic-handoff)

### Let it run while you are away

Type `lit plan <task>`, read the plan, and answer `yes`. LitOpenCode saves a copy of your project files, and the agent works through the plan row by row. LitOpenCode asks you nothing on the way. A guard refuses a push, a publish, a tag, a new version number, reading secrets, and writing outside the project. The agent skips such a step and goes on with the next row.

At the end you get one report: what is done, what is blocked and why, and what was skipped. If you do not like the result, bring your saved files back with `npm exec --package @litfamily/litopencode@latest -- litopencode start-work restore <work-id>`. The report names the id.

<p align="center"><img src="./docs/assets/readme/showcase-end-report.webp" width="760" alt="The end report of a no-question run: three of four rows done, the publish row blocked, four steps skipped and not run (npm version patch, git tag, npm publish, git push), and the restore command litopencode start-work restore 2026-10-13-quoted-commas. Nothing waits for an answer." /></p>

Three things to know before you walk away. OpenCode's own permission questions can still appear, for example before a read outside the project, and one of them can hold the run until you answer. The saved copy needs Git; without it, risky steps wait for your answer. The run commits only on the branch that the plan names in a `Run charter:` line. [How a run works, and how to make it ask](./docs/guide.md#leaving-a-run-to-finish-by-itself)

### Plan with an agent that cannot touch your files

The `lit-plan` agent only plans. Editing files, running commands and starting helpers are switched off for it, whatever permission choice you made at install. Pick it with **Tab**, or type `/lit-plan <task>`. On OpenCode 1, `opencode debug agent lit-plan` shows you what is switched off.

`lit plan <task>` on the `lit-loop` agent writes a plan too. That agent is asked to only plan, but it keeps its right to edit files.

### Get proof with "done"

A `lit` task ends with what the agent checked and what it could not check. If the code changes after the last passing check, LitOpenCode warns once that the check is out of date.

### See what is going on

The LIT card sits under the prompt from the start. It shows the stage, the point being checked, the helpers working beside the agent, and how full the context window is:

<p align="center"><img src="./docs/assets/readme/status-card-working.webp" width="760" alt="The LIT status card while a lit-loop request runs. The top border reads 🔥 LIT · lit-loop, with a round pink LIT pill fading cyan through blue and violet, and CRITERION ● on the right. The first row shows the workflow map interview – ━━ plan – ━━ CRITERION ── review · ── done · with the current step as a round pill filled from violet to cyan, and 2 lanes 0m at the right edge. The second row reads └ criterion 1/3 with a round bar about a third full, next ▸ C2 the default greeting is unchanged, and the live step ⠏ bash · 0:09 at the right edge. The third row shows the lit-loop job with a green bar, 1/3 running. Below, 2 lanes in parallel lists explore and test-writer, both running for under a minute on a thin line, and beside them a three-row sun, sky blue, blue and violet with dark slits, sinks into a lit sea under a few stars. The last row reads skills lit-loop, with lit-loop as a bright cyan chip. The border glows from pink to cyan. The bottom border shows ctx 4% with a short round bar, then ⎇ main." /></p>

The full card needs a dark theme and a window at least 74 columns wide. A smaller window or a light theme gets a plain one. [How to read it](./docs/guide.md#the-lit-card)

Back after a break? Type `lit now` in a new session. A short card tells you what changed, the one thing to do now, and what to type. `lit now detail` shows all your recent sessions.

<p align="center"><img src="./docs/assets/readme/showcase-adhd-en.webp" width="560" alt="The English lit adhd card, from `lit adhd --en`: since 09:10 one finished and one waiting on you; do now answer the question in the Refund webhook retries session; nothing to type, you answer in that session." /><br /><sub>The picture says <code>lit adhd</code>, an older name for the same word.</sub></p>

## OpenCode 1 and OpenCode 2

LitOpenCode works on both, also when both are on one computer. The installer finds `opencode` and `opencode2` and sets up each one it finds. The agents, the card, the guards and the automatic handoff are the same. These things differ:

- **Goals.** OpenCode 2.2 and later has its own `/goal`, and LitOpenCode sets it after your yes. On OpenCode 1, LitOpenCode runs the test command itself at the end of each turn.
- **The LIT mark.** On OpenCode 1 it opens the answer. On OpenCode 2 it is a line under the prompt.
- **Updates.** On OpenCode 1, LitOpenCode looks for a new release when OpenCode starts. On OpenCode 2 it does not: run `opencode plugin update`, or leave it to OpenCode 2's own update setting.

[All differences](./docs/reference.md#opencode-2)

## It also does this

- **Finds the weak spots of a plan.** Type `lit crucible`. Before a run it says how the plan could fail. During a run it answers `CONTINUE`, `FIX` or `STOP`.
- **Clears up a vague idea.** `/deep-interview <idea>` asks questions until the goal is clear.
- **Makes stiff text read well.** `/lit-humanizer` rewrites English or Korean prose and keeps the facts.

[Screens](./docs/screens.md) shows the installer, the toasts, the goal question and the cards.

### Extensions

Seventeen extra skills make files, pictures and 3D scenes. They come from [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills). Ask for a slide deck with `lit`, and the agent asks once whether to install the skill. After your yes it installs it and makes the deck.

| Family | What it makes |
| --- | --- |
| `decks` | PowerPoint decks |
| `documents` | Word reports, proposals and manuscripts |
| `sheets` | Excel workbooks with live formulas |
| `figures` | Diagrams, journal figures, and plant drawings with `lit-schematic` |
| `design` | Web pages, and a visual check of a finished one |
| `video-covers` | Short films and README covers |
| `3dscenes` | 3D scenes. Rendering needs Blender, which you install yourself |

<table>
<tr><td width="50%" valign="top"><img src="./docs/assets/readme/showcase-deck.webp" width="380" alt="Contact sheet of a nine-slide computational-brutalism deck on a hydrate rig: a dark cover, a KPI row, a native line chart of pressure drop for three runs, a results table, a two-column comparison, four numbered steps, a dark statement slide, an approval box and an appendix." /><br /><b>lit-pptx</b> · a nine-slide deck</td><td width="50%" valign="top"><img src="./docs/assets/readme/showcase-ui.webp" width="380" alt="A run monitor page for a hydrate rig: a side menu, four figure cards for reactor pressure, liquid temperature, gas uptake and induction time, a line chart of pressure drop with an induction marker at 30 minutes, an alarms list with coloured status dots and a control loop panel." /><br /><b>frontend-ui-ux</b> · a run monitor page</td></tr>
<tr><td width="50%" valign="top"><img src="./docs/assets/readme/showcase-pid-reactor-feed.webp" width="380" alt="An A2 P&amp;ID of a reactor feed train with the equipment drawn in its real shapes: feed tank TK-101, pump P-101, heater E-101, stirred reactor R-101, control valves TV-201 and LV-101, relief valve PSV-101, a legend and a title block." /><br /><b>lit-schematic</b> · a plant drawing (P&amp;ID) on one sheet</td><td width="50%" valign="top"><img src="./docs/assets/readme/showcase-lab-rig-render.webp" width="380" alt="Photoreal render of a gas hydrate lab rig: a bench with a syringe pump, a gas chromatograph and a view cell in a glass water bath, a red gas cylinder at one end and a chiller joined to the bath by two black hoses." /><br /><b>3d-plant</b> · a lab rig, rendered from its drawing</td></tr>
</table>

The agent does not offer `3dscenes` by itself. Say yes to the skill pack at install, or run `npm exec --package @litfamily/litopencode@latest -- litopencode extensions install --family 3dscenes`. [Every skill, installing by hand, updating, removing](./docs/skills.md#moved-to-wjgoarxiv-skills)

### If you use the Tern terminal

[Tern](https://docs.stencil.so/tern/) is a terminal app with a sidebar. LitOpenCode can list your OpenCode chats there. The chat that waits for you comes first, with its question, and a click takes you to it. It is added only after your yes:

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode tern install
```
<p align="center"><img src="./docs/assets/readme/tern-opencode.webp" width="800" alt="The Tern window with three OpenCode chats in tabs: bakery, travel-blog and recipe-api. The bakery tab shows OpenCode with a file just written, test/message.test.js, and LitOpenCode's card under the prompt: stage WORK, task 3/6, next 4. Send the baker a message. Below the tabs, the LitOpenCode list reads 1 asks. First row: Photo for the Jeju post, with its question Which one should come first?. Second row, with a check mark: Search recipes by ingredient. Third row, the open chat: Order page, start-work, work, 3/6." /><br /><sub>Three OpenCode chats in Tern. The answers come from a stand-in model on the same computer.</sub></p>

`tern remove` takes it out again. The list works in Tern on the same computer, and phones do not show it. [What the list shows and stores](./docs/reference.md#tui-mission-panel)

## Limits

- **The agent can still be wrong.** LitOpenCode makes it test and report. Open the result and read the report before you rely on it.
- **It does not ask before each step.** The `lit-loop` agent edits files and runs commands in your project without a question, also with the install choice `Safe`. `Safe` means that LitOpenCode leaves OpenCode's own permission settings as they are.
- **The guard is no sandbox.** While a plan runs alone, the guard reads each command as text. A script can still do something the guard does not see.
- **The saved copy leaves some files out:** files over 5 MB, `node_modules`, `.env` files and keys.
- **It is made for the terminal.** OpenCode's web and desktop apps load the same plugin, but nobody has tested it there.
- **It goes online for updates.** On OpenCode 1 it asks the npm registry for a new release. `LITOPENCODE_NO_AUTO_UPDATE=1` turns that off ([privacy](./docs/privacy.md)).

## Check, update, remove

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode doctor
```

`doctor` checks that everything is in place and changes nothing. In a healthy report `install.ok` is `true`. To get the newest release now, use `update` in place of `doctor`. To take LitOpenCode out, use `uninstall`; `uninstall --dry-run` shows first what would go. If you also installed the package globally, finish with `npm uninstall -g @litfamily/litopencode`. The `.litopencode/` folders in your projects hold your own records and stay there. [Troubleshooting](./docs/guide.md#troubleshooting)

## Learn more

| Page | What it covers |
| --- | --- |
| [Guide](./docs/guide.md) | Install options, the LIT card, goals, automatic handoff, long runs, safety, removal |
| [Skills and commands](./docs/skills.md) | Every command and skill with a picture, the extensions, and how the plugin works |
| [Screens](./docs/screens.md) | The installer, the health check, the toasts, the cards, and a 22-second film |
| [Workflow reference](./docs/reference.md) | Models, permissions, OpenCode 2, all commands and settings |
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

To contribute, start with [Contributing](./CONTRIBUTING.md); questions go to [Support](./SUPPORT.md), security reports follow [Security](./SECURITY.md), and the [Code of conduct](./CODE_OF_CONDUCT.md) applies to everyone. LitOpenCode is released under the [MIT license](./LICENSE). It is an independent project, not made by or affiliated with the makers of OpenCode. Reference material bundled for `lit-handoff` keeps its own license files under `vendor/`, and the name, logos and mascot art follow the [trademark policy](./TRADEMARK.md).

Icons: [Lucide](./docs/assets/readme/Lucide-LICENSE.txt). ASCII glyphs: [JetBrains Mono, OFL](./docs/assets/readme/JetBrainsMono-OFL.txt).
