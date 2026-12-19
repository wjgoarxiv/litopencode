---
name: lit-schematic
description: "Lit Schematic moved to wjgoarxiv-skills (figures). This LitOpenCode pointer offers a one-answer install and builds nothing."
---

## #contract.activation

```yaml
contract_schema_version: litopencode.skill_contract.v1
skill_id: lit-schematic
runtime_class: runtime-skill
static_documentation: true
feature_ids: [lit-schematic]
entry_routes: ["native skill picker lit-schematic", "bare lit P&ID, PFD, schematic or cutaway drawing intent"]
moved_to: "wjgoarxiv-skills plugins/figures/skills/lit-schematic/"
opencode_copy: "wjgoarxiv-skills variants/litopencode/lit-schematic/"
```

# Lit Schematic: now a LitFamily extension

This file is static documentation for LitOpenCode. Do not execute commands from this file automatically: the only command to run is `litopencode extensions install lit-schematic --yes`, and only after the user's explicit yes (`#contract.consent`).

lit-schematic drew physical schematics of real equipment (P&IDs, PFDs, apparatus figures and isometric cutaways) as editable SVG with a drawing check. It is now a LitFamily extension, no longer in LitOpenCode's core: it lives in wjgoarxiv-skills, the extension shelf, in the `figures` family, at this path in a clone:

```text
plugins/figures/skills/lit-schematic/
```

This pointer keeps the name so OpenCode's native skill picker and bounded `lit` P&ID, PFD and cutaway requests still land on a page that says where it went.

## #contract.inputs

The request that loaded this pointer. Nothing else is read.

## #contract.mode_matrix

| Mode | Reply |
| --- | --- |
| Direct request | Asked for a P&ID, PFD, apparatus figure or cutaway: say it moved, then ask the one y/N install question (`#contract.consent`). Yes: install it and make the request with the installed skill. No or unclear: install nothing. Draw nothing as a stand-in. |
| Inside a larger task | Ask the same y/N once for all missing extensions; on a yes use it. Otherwise inside a larger lit task: name the missing skill once, finish the parts that need no drawing, and do not report a schematic as drawn. |

## #contract.consent

Ask one question, default No, in the user's language (OpenCode's question tool if any): `lit-schematic` (figures) is a LitFamily extension, copied from https://github.com/wjgoarxiv/wjgoarxiv-skills into `~/.config/opencode/skills/lit-schematic`; a same-name folder moves whole into `extension-backups/`, nothing is deleted. Several missing: ask once for all.

Yes: run `litopencode extensions install lit-schematic --yes` yourself (OpenCode's permission prompt still applies; with no shell tool, as in lit-plan, give the user that line). Ask before any `--allow-shadow`. A failed run shows its real error, never "installed". On success read the `SKILL.md` path it prints and carry on with that skill, or say a new session loads it. No or unclear: install nothing, ask no more this session, make nothing in its place.

## #contract.procedure

`litopencode extensions install lit-schematic --yes` puts the copy in this folder's place; `update` and `remove` work alike. Manual fallback, for the user to run: the four lines are in https://github.com/wjgoarxiv/litopencode/blob/main/docs/skills.md#moved-to-wjgoarxiv-skills.

With `XDG_CONFIG_HOME` set, use `$XDG_CONFIG_HOME/opencode/` for `~/.config/opencode/`. To update, run `litopencode extensions update lit-schematic --yes`. `litopencode install` never overwrites a folder it did not write; `doctor` counts the copy as preserved. To remove the copy, run `litopencode extensions remove lit-schematic --yes`; `litopencode install` then brings this pointer back.

## #contract.outputs

The y/N question or, after a yes, the finished work. If the install cannot run here: the one line `litopencode extensions install lit-schematic --yes` and the shelf URL; the manual-lines link only on request.

## #contract.output_channels

```yaml
artifact_genre: no_artifact
limitations_channel: reply
```

## #contract.evidence

The reply is the evidence. If the user says the copy is installed and this pointer still loaded, the step is blocked: the copy is not in that folder.

## #contract.hard_stops

Run no command without the user's explicit yes, then only `litopencode extensions install lit-schematic --yes`. Never write into the OpenCode skills root by hand, run the manual lines, or add `--allow-shadow` unasked.

## #contract.anti_patterns

Making the deliverable another way as a stand-in, saying the moved skill ran, installing without a yes, or asking again after a no.
