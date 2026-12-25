<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.19/docs/assets/cover-motion-still.webp" /><img src="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.19/docs/assets/cover-motion.webp" width="100%" alt="LitFamily motion cover: a terminal in a sunset look. LitOpenCode's round-cornered card frames the screen with its stage map, task gauge, skill pills, lanes and context gauge, a pixel LITFAMILY wordmark and a striped half-sunk sun fill the middle, the row of seven product names lights LITOPENCODE, and a /lit-loop prompt waits at the bottom." /></picture></p>

# LitOpenCode

**LitOpenCode is an add-on for OpenCode. It makes the agent check its own work before it says "done", and leaves a note so the next session starts where this one stopped.**

<p align="center">
<a href="https://www.npmjs.com/package/@litfamily/litopencode"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.19/docs/assets/readme/badge-version.svg" alt="1.1.19" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litopencode"><img src="https://img.shields.io/npm/dm/@litfamily/litopencode?label=downloads&color=D7F75B" alt="npm downloads per month" /></a>
<a href="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.19/LICENSE"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.19/docs/assets/readme/badge-license.svg" alt="MIT license" /></a>
<a href="https://github.com/wjgoarxiv/litopencode"><img src="https://img.shields.io/github/stars/wjgoarxiv/litopencode?style=social" alt="GitHub stars" /></a>
</p>

You ask OpenCode for a feature. It writes the code and says it is finished, and a day later you find the tests never ran. You open a new session and explain the whole project again. With LitOpenCode you add `lit` to the same request. The agent reads the code first, makes the change, runs the tests that cover it, and ends by telling you what it checked and what it could not. For a longer job, write `lit loop`: it first writes down what "finished" means as checks in `.litopencode/litgoal/` and keeps going until they pass. When you stop, type `handoff`. The agent saves a note in `HANDOFF.md`, and the next session reads it and carries on.

**[Full guide, screens and skills gallery on GitHub →](https://github.com/wjgoarxiv/litopencode#readme)**

## Quick start

You need Node.js with npm, and OpenCode with a model provider set up: OpenCode 1 (1.18.29 or later), OpenCode 2, or both side by side, with OpenCode 1 run as `opencode` and OpenCode 2 as `opencode2`. The installer finds the ones you have and sets up each.

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install
```

The installer asks which models to use, how much freedom the agents get, and at what share of the context window it writes a handoff note (40% unless you choose another). Add `--dry-run` to see what would change before anything is written, or `--yes` to take the defaults. Restart OpenCode, press **Tab**, pick **lit-loop**, and put `lit` at the start or the end of your next request:

```text
lit fix the date parsing bug in src/dates.js, with a test
```

A toast reads `🔥 LIT IGNITED`, then the agent fixes the bug, runs the tests and tells you what it checked. A request without `lit` starts no workflow.

## What you get

| You enter | What happens |
| --- | --- |
| `lit <task>` | The change, the tests it ran, and a short report. |
| `lit-plan` → `/review-plan` → `/start-work` → `/review-work` | Plan, check the plan, approve, build and review. The planner cannot edit files. `start-work` runs without asking: it saves a restore point first, refuses a push, a publish, a tag, a version bump, secrets and writes outside the project, and reports at the end. `litopencode start-work restore <work-id>` puts your files back, and `litopencode autonomy ask` makes the run ask. `lit crucible` tests a plan for weak spots before or during its run. |
| `handoff` · `lit now` | Leave a note for the next session. `lit now` says where things stand and what you have to do; in a new session it shows a card of your recent ones. `lit adhd recap` draws the whole project: finished plans, what is running, what waits for you and one next step (`--en` for English). |
| `/litresearch` | Research in rounds with a source for each claim. |
| `/lit-humanizer` | Rewrite stiff English or Korean prose and keep the facts. |

A small LIT card under the prompt shows the step, the progress and the tool that is running. The [skills gallery on GitHub](https://github.com/wjgoarxiv/litopencode/blob/main/docs/skills.md) pictures every skill, and the [guide](https://github.com/wjgoarxiv/litopencode/blob/main/docs/guide.md#cli-commands-and-settings) lists every command and setting.

## Extensions

Seventeen skills that make files (decks, documents, sheets, figures, design, video covers and 3D scenes) live on the [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills) shelf. Ask for a deck with `lit`, and the agent asks once whether to install the skill; after your yes it installs it and carries on; the 3D skills have no such prompt, so add them with the install question or `litopencode extensions install --family 3dscenes`. Rendering them needs Blender, which the pack does not install. From a terminal, `litopencode extensions install <skill>` prints its plan and asks `Install now? [y/N]`. By hand, clone the shelf once and run these four lines for each skill; nothing is deleted, and running them again updates it.

```sh
ls -d ~/.config/opencode/skills/<skill> ~/.agents/skills/<skill> ~/.claude/skills/<skill> 2>/dev/null
d=~/.config/opencode/extension-backups/$(date +%Y%m%d-%H%M%S); [ ! -e ~/.config/opencode/skills/<skill> ] || { mkdir -p "$d" && mv ~/.config/opencode/skills/<skill> "$d/"; }
mkdir -p ~/.config/opencode/skills && cp -R "<path to your wjgoarxiv-skills clone>/variants/litopencode/<skill>" ~/.config/opencode/skills/<skill>
printf '{"id":"%s","source":"%s","variant":"litopencode","installed_at":"%s"}\n' <skill> "<path to your wjgoarxiv-skills clone>/variants/litopencode/<skill>" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > ~/.config/opencode/skills/<skill>/.litfamily-extension.json
```

## Updates and removal

LitOpenCode checks for updates on interactive start and after a successful install or doctor run. Pass `--no-auto-update` or set `LITOPENCODE_NO_AUTO_UPDATE=1` to choose the time yourself. `litopencode update` does it on request, with a backup, and moves an older `@litfamily/litopencode` version pinned in your OpenCode config; `--yes` never waits for an answer. `npm exec --package @litfamily/litopencode@latest -- litopencode doctor` checks the setup and changes nothing.

`litopencode uninstall` removes its own entries and keeps your settings; add `--dry-run` to preview. If you installed it globally, also run:

```sh
npm uninstall -g @litfamily/litopencode
```

## More

- [Guide on GitHub](https://github.com/wjgoarxiv/litopencode/blob/main/docs/guide.md): install options, automatic handoff, troubleshooting and removal.
- [Workflow reference](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.19/docs/reference.md)
- [Migration notes](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.19/docs/migration.md) · [Changelog](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.19/CHANGELOG.md) · [Privacy and network behavior](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.19/docs/privacy.md)
- [LitFamily hub](https://github.com/wjgoarxiv/litfamily) · [MIT license](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.19/LICENSE) · [Trademark policy](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.19/TRADEMARK.md) · [ASCII font license](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.19/docs/assets/readme/JetBrainsMono-OFL.txt)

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
