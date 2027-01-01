<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.28/docs/assets/cover-motion-still.webp" /><img src="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.28/docs/assets/cover-motion.webp" width="100%" alt="LitFamily motion cover: a terminal in a sunset look. LitOpenCode's round-cornered card frames the screen with its stage map, task gauge, skill pills, lanes and context gauge, a pixel LITFAMILY wordmark and a striped half-sunk sun fill the middle, the row of eight product names lights LITOPENCODE, and a /lit-loop prompt waits at the bottom." /></picture></p>

# LitOpenCode

**LitOpenCode is an add-on for OpenCode. When a long chat fills up, the agent saves a handoff note and goes on from it. Write lit before a request, and the agent also tests its work before it says "done".**

<p align="center">
<a href="https://www.npmjs.com/package/@litfamily/litopencode"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.28/docs/assets/readme/badge-version.svg" alt="1.1.28" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litopencode"><img src="https://img.shields.io/npm/dm/@litfamily/litopencode?label=downloads&color=D7F75B" alt="npm downloads per month" /></a>
<a href="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.28/LICENSE"><img src="https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.28/docs/assets/readme/badge-license.svg" alt="MIT license" /></a>
<a href="https://github.com/wjgoarxiv/litopencode"><img src="https://img.shields.io/github/stars/wjgoarxiv/litopencode?style=social" alt="GitHub stars" /></a>
</p>

The automatic handoff is on from the start. When a chat has used 40% of the model's memory (the context window), the agent writes the decisions and the next step to `HANDOFF.md`. LitOpenCode checks that the note was saved, shortens the chat, and gives the agent the note to read. A running plan or goal goes on by itself. Type `lit-handoff auto on 60 compact` to do this at 60%, or `lit-handoff auto off` to switch it off.

The other half is the word `lit`. The agent makes the change, runs the tests that cover it, and tells you what it checked and what it could not. What it did is recorded in `.litopencode/litgoal/`.

**[Full guide, screens and skills gallery on GitHub →](https://github.com/wjgoarxiv/litopencode#readme)**

## Quick start

You need Node.js with npm, and OpenCode with a model provider set up: OpenCode 1 (1.18.29 or later), OpenCode 2, or both side by side, with OpenCode 1 run as `opencode` and OpenCode 2 as `opencode2`. The installer finds the ones you have and sets up each.

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install
```

Add `--dry-run` to see every change before anything is written, or `--yes` to take the defaults. The installer asks which models to use; the marked ones are from OpenAI, so pick your own provider if you use another one. For the extras, Enter means No. Then quit OpenCode and start it again. It starts on the `lit-loop` agent (press **Tab** if you see another one). Put `lit` at the start or the end of your next request:

```text
lit move src/api.js from callbacks to async/await, with a test for each function
```

A toast reads `🔥 LIT IGNITED`, then the agent makes the change, runs the tests and tells you what it checked. A request without `lit` starts no workflow.

## What you get

| You enter | What happens |
| --- | --- |
| `lit <task>` | The change, the tests it ran, and a short report. |
| `lit-plan` → `/review-plan` → `/start-work` → `/review-work` | Plan, check the plan, approve, build and review. The `lit-plan` agent cannot edit files. `start-work` runs without asking: it saves a restore point first, refuses a push, a publish, a tag, a version bump, secrets and writes outside the project, and reports at the end. `npm exec --package @litfamily/litopencode@latest -- litopencode start-work restore <work-id>` puts your files back, and `litopencode autonomy ask` makes the run ask. `lit crucible` tests a plan for weak spots before or during its run. |
| `handoff` · `lit now` | Leave a note for the next session. `lit now` says where things stand and what you have to do; in a new session it shows a card of your recent ones. `lit now detail` shows the board of all of them. |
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

On OpenCode 1, LitOpenCode checks for updates on interactive start. On OpenCode 2 it does not: run `opencode plugin update`, or leave it to OpenCode 2's own update setting. The command line also checks after a successful install or doctor run. Pass `--no-auto-update` or set `LITOPENCODE_NO_AUTO_UPDATE=1` to choose the time yourself. `litopencode update` does it on request, with a backup, and moves an older `@litfamily/litopencode` version pinned in your OpenCode config; `--yes` never waits for an answer. `npm exec --package @litfamily/litopencode@latest -- litopencode doctor` checks the setup and changes nothing.

`litopencode uninstall` removes its own entries and keeps your settings; add `--dry-run` to preview. If you installed it globally, also run:

```sh
npm uninstall -g @litfamily/litopencode
```

## Limits

The agent can still be wrong, so read its report and open the result. The `lit-loop` agent edits files and runs commands in your project without a question, also with the install choice `Safe`, which leaves OpenCode's own permission settings as they are. The guard of an unattended run reads commands as text and is no sandbox. LitOpenCode is an independent project, not made by or affiliated with the makers of OpenCode.

## More

- [Guide on GitHub](https://github.com/wjgoarxiv/litopencode/blob/main/docs/guide.md): install options, automatic handoff, troubleshooting and removal.
- [Workflow reference](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.28/docs/reference.md)
- [Migration notes](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.28/docs/migration.md) · [Changelog](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.28/CHANGELOG.md) · [Privacy and network behavior](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.28/docs/privacy.md)
- [LitFamily hub](https://github.com/wjgoarxiv/litfamily) · [MIT license](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.28/LICENSE) · [Trademark policy](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.28/TRADEMARK.md) · [ASCII font license](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.28/docs/assets/readme/JetBrainsMono-OFL.txt)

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
