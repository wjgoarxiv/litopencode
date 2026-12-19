---
name: lit-typographic-motion
description: "Film director moved to wjgoarxiv-skills (video-covers). This LitOpenCode pointer offers a one-answer install and builds nothing."
---

## #contract.activation

```yaml
contract_schema_version: litopencode.skill_contract.v1
skill_id: lit-typographic-motion
runtime_class: runtime-skill
static_documentation: true
feature_ids: [lit-typographic-motion]
entry_routes: ["native skill picker lit-typographic-motion", "bare lit film request"]
moved_to: "wjgoarxiv-skills plugins/video-covers/skills/lit-typographic-motion/"
opencode_copy: "wjgoarxiv-skills variants/litopencode/lit-typographic-motion/"
```

# Film director: now a LitFamily extension

This file is static documentation for LitOpenCode. Do not execute commands from this file automatically: the only command to run is `litopencode extensions install lit-typographic-motion --yes`, and only after the user's explicit yes (`#contract.consent`).

lit-typographic-motion directed short films from a written treatment (stage films, kinetic type, title sequences) and silent README cover loops, each checked and looked at. It is now a LitFamily extension, no longer in LitOpenCode's core: it lives in wjgoarxiv-skills, the extension shelf, in the `video-covers` family, at this path in a clone:

```text
plugins/video-covers/skills/lit-typographic-motion/
```

This pointer keeps the name so OpenCode's native skill picker and bounded `lit` film requests still land on a page that says where it went.

## #contract.inputs

The request that loaded this pointer. Nothing else is read.

## #contract.mode_matrix

| Mode | Reply |
| --- | --- |
| Direct request | Asked for a film, a kinetic type piece or a cover loop: say it moved, then ask the one y/N install question (`#contract.consent`). Yes: install it and make the request with the installed skill. No or unclear: install nothing. Render nothing and do not encode a video another way as a stand-in. |
| Inside a larger task | Ask the same y/N once for all missing extensions; on a yes use it. Otherwise inside a larger lit task: name the missing skill once, finish the parts that need no film, and do not report a film as made. |

## #contract.consent

Ask one question, default No, in the user's language (OpenCode's question tool if any): `lit-typographic-motion` (video-covers) is a LitFamily extension, copied from https://github.com/wjgoarxiv/wjgoarxiv-skills into `~/.config/opencode/skills/lit-typographic-motion`; a same-name folder moves whole into `extension-backups/`, nothing is deleted. Several missing: ask once for all.

Yes: run `litopencode extensions install lit-typographic-motion --yes` yourself (OpenCode's permission prompt still applies; with no shell tool, as in lit-plan, give the user that line). Ask before any `--allow-shadow`. A failed run shows its real error, never "installed". On success read the `SKILL.md` path it prints and carry on with that skill, or say a new session loads it. No or unclear: install nothing, ask no more this session, make nothing in its place.

## #contract.procedure

`litopencode extensions install lit-typographic-motion --yes` puts the copy in this folder's place; `update` and `remove` work alike. Manual fallback, for the user to run: the four lines are in https://github.com/wjgoarxiv/litopencode/blob/main/docs/skills.md#moved-to-wjgoarxiv-skills.

With `XDG_CONFIG_HOME` set, use `$XDG_CONFIG_HOME/opencode/` for `~/.config/opencode/`. To update, run `litopencode extensions update lit-typographic-motion --yes`. The copy then needs its fonts and pinned engine packages once (network, about 20 MB into the user cache), from a normal terminal: `node ~/.config/opencode/skills/lit-typographic-motion/runtime.mjs install`. `litopencode install` never overwrites a folder it did not write; `doctor` counts the copy as preserved. To remove the copy, run `litopencode extensions remove lit-typographic-motion --yes`; `litopencode install` then brings this pointer back.

## #contract.outputs

The y/N question or, after a yes, the finished work. If the install cannot run here: the one line `litopencode extensions install lit-typographic-motion --yes` and the shelf URL; the manual-lines link only on request.

## #contract.output_channels

```yaml
artifact_genre: no_artifact
limitations_channel: reply
```

## #contract.evidence

The reply is the evidence. If the user says the copy is installed and this pointer still loaded, the step is blocked: the copy is not in that folder.

## #contract.hard_stops

Run no command without the user's explicit yes, then only `litopencode extensions install lit-typographic-motion --yes`. Never write into the OpenCode skills root by hand, run the manual lines, or add `--allow-shadow` unasked.

## #contract.anti_patterns

Making the deliverable another way as a stand-in, saying the moved skill ran, installing without a yes, or asking again after a no.
