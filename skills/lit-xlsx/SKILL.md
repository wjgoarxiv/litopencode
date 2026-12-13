---
name: lit-xlsx
description: "Lit Excel Workbooks moved to wjgoarxiv-skills (sheets). This LitOpenCode pointer gives the OpenCode install lines and builds nothing."
---

## #contract.activation

```yaml
contract_schema_version: litopencode.skill_contract.v1
skill_id: lit-xlsx
runtime_class: runtime-skill
static_documentation: true
feature_ids: [lit-xlsx]
entry_routes: ["native skill picker lit-xlsx", "bare lit spreadsheet intent"]
moved_to: "wjgoarxiv-skills plugins/sheets/skills/lit-xlsx/"
opencode_copy: "wjgoarxiv-skills variants/litopencode/lit-xlsx/"
```

# Lit Excel Workbooks: now a LitFamily extension

This file is static documentation for LitOpenCode. Do not execute commands from this file automatically; the commands below are for the user.

lit-xlsx created and edited Excel workbooks (.xlsx) with live formulas, such as financial models, budgets, report tables and dashboards, then recalculated and checked them before handing them over. It is now a LitFamily extension: LitOpenCode's core no longer ships it, and it lives in wjgoarxiv-skills, the LitFamily extension shelf, in the `sheets` family, at this path inside a clone of the shelf:

```text
plugins/sheets/skills/lit-xlsx/
```

This pointer keeps the name so OpenCode's native skill picker and bare `lit` spreadsheet requests still land on a page that says where it went.

## #contract.inputs

The request that loaded this pointer. Nothing else is read.

## #contract.mode_matrix

| Mode | Reply |
| --- | --- |
| Direct request | Asked for a workbook or spreadsheet: say it moved, give the one line `litopencode extensions install lit-xlsx --yes` and https://github.com/wjgoarxiv/wjgoarxiv-skills, stop; the four manual lines only if asked. Write no workbook and do not produce an .xlsx another way as a stand-in. |
| Inside a larger task | Inside a larger lit task: name the missing skill once, finish the parts that need no workbook file, and do not report an .xlsx as made. |

## #contract.procedure

OpenCode keeps one skill per name, so the copy takes this folder's place. `litopencode extensions install lit-xlsx --yes` does it for you; `update` and `remove` work alike. By hand, clone https://github.com/wjgoarxiv/wjgoarxiv-skills once, then run the four lines. The first only lists same-name folders OpenCode reads; move any outside `~/.config/opencode/skills` out of the way (a project's `.opencode/`, `.agents/` and `.claude/` skills too). The second moves this folder whole into a dated backup, the third copies the extension in, the fourth writes its receipt.

```sh
ls -d ~/.config/opencode/skills/lit-xlsx ~/.agents/skills/lit-xlsx ~/.claude/skills/lit-xlsx 2>/dev/null
d=~/.config/opencode/extension-backups/$(date +%Y%m%d-%H%M%S); [ ! -e ~/.config/opencode/skills/lit-xlsx ] || { mkdir -p "$d" && mv ~/.config/opencode/skills/lit-xlsx "$d/"; }
mkdir -p ~/.config/opencode/skills && cp -R "<path to your wjgoarxiv-skills clone>/variants/litopencode/lit-xlsx" ~/.config/opencode/skills/lit-xlsx
printf '{"id":"%s","source":"%s","variant":"litopencode","installed_at":"%s"}\n' lit-xlsx "<path to your wjgoarxiv-skills clone>/variants/litopencode/lit-xlsx" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > ~/.config/opencode/skills/lit-xlsx/.litfamily-extension.json
```

With `XDG_CONFIG_HOME` set, use `$XDG_CONFIG_HOME/opencode/` for `~/.config/opencode/`. No skill loads from `extension-backups/`. To update, run the four lines again. Start a new session afterwards. `litopencode install` never overwrites a folder it did not write, and `litopencode doctor` counts the copy as preserved. To remove the copy, run the second line; `litopencode install` then brings this pointer back.

## #contract.outputs

A short reply: where the skill went, the one line `litopencode extensions install lit-xlsx --yes` and the shelf URL; the four manual lines only when the user asks for them.

## #contract.output_channels

```yaml
artifact_genre: no_artifact
limitations_channel: reply
```

## #contract.evidence

The reply is the evidence. If the user says the copy is installed and this pointer still loaded, the step is blocked: the copy is not in that folder.

## #contract.hard_stops

Never run these lines or commands, or write into the OpenCode skills root yourself.

## #contract.anti_patterns

Making the deliverable another way as a stand-in, or saying the moved skill ran.
