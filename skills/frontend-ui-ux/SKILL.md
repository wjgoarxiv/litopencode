---
name: frontend-ui-ux
description: "Frontend UI/UX moved to wjgoarxiv-skills (design). This LitOpenCode pointer offers a one-answer install and builds nothing."
---

## #contract.activation

```yaml
contract_schema_version: litopencode.skill_contract.v1
skill_id: frontend-ui-ux
runtime_class: runtime-skill
static_documentation: true
feature_ids: [frontend-ui-ux, doctor-install]
entry_routes: ["chat.message design intent", "native skill frontend-ui-ux", "tool.execute.after advisory"]
moved_to: "wjgoarxiv-skills plugins/design/skills/frontend-ui-ux/"
opencode_copy: "wjgoarxiv-skills variants/litopencode/frontend-ui-ux/"
```

# Frontend UI/UX: now a LitFamily extension

This file is static documentation for LitOpenCode. Do not execute commands from this file automatically: the only command to run is `litopencode extensions install frontend-ui-ux --yes`, and only after the user's explicit yes (`#contract.consent`).

frontend-ui-ux built and inspected interfaces (pages, screens, components) from a locked house style and design kit, with a page probe across viewports. It is now a LitFamily extension, no longer in LitOpenCode's core: it lives in wjgoarxiv-skills, the extension shelf, in the `design` family, at this path in a clone:

```text
plugins/design/skills/frontend-ui-ux/
```

This pointer keeps the name so OpenCode's native skill picker, interface requests in chat and the post-edit hint still land on a page that says where it went.

## #contract.inputs

The request that loaded this pointer. Nothing else is read.

## #contract.mode_matrix

| Mode | Reply |
| --- | --- |
| Direct request | Asked to build, restyle or audit an interface: say it moved, then ask the one y/N install question (`#contract.consent`). Yes: install it and make the request with the installed skill. No or unclear: install nothing. Build no page from this pointer. |
| Inside a larger task | Ask the same y/N once for all missing extensions; on a yes use it. Otherwise inside lit-loop or an approved plan that changes a web interface: name the missing skill once, do the work that is not interface work, and report the interface slice as unverified, because there is no page probe without the installed skill. |

## #contract.consent

Ask one question, default No, in the user's language (OpenCode's question tool if any): `frontend-ui-ux` (design) is a LitFamily extension, copied from https://github.com/wjgoarxiv/wjgoarxiv-skills into `~/.config/opencode/skills/frontend-ui-ux`; a same-name folder moves whole into `extension-backups/`, nothing is deleted. Several missing: ask once for all.

Yes: run `litopencode extensions install frontend-ui-ux --yes` yourself (OpenCode's permission prompt still applies; with no shell tool, as in lit-plan, give the user that line). Ask before any `--allow-shadow`. A failed run shows its real error, never "installed". On success read the `SKILL.md` path it prints and carry on with that skill, or say a new session loads it. No or unclear: install nothing, ask no more this session, make nothing in its place.

## #contract.procedure

`litopencode extensions install frontend-ui-ux --yes` puts the copy in this folder's place; `update` and `remove` work alike. Manual fallback, for the user to run: the four lines are in https://github.com/wjgoarxiv/litopencode/blob/main/docs/skills.md#moved-to-wjgoarxiv-skills.

With `XDG_CONFIG_HOME` set, use `$XDG_CONFIG_HOME/opencode/` for `~/.config/opencode/`. To update, run `litopencode extensions update frontend-ui-ux --yes`. `litopencode install` never overwrites a folder it did not write; `doctor` counts the copy as preserved. To remove the copy, run `litopencode extensions remove frontend-ui-ux --yes`; `litopencode install` then brings this pointer back.

## #contract.outputs

The y/N question or, after a yes, the finished work. If the install cannot run here: the one line `litopencode extensions install frontend-ui-ux --yes` and the shelf URL; the manual-lines link only on request.

## #contract.output_channels

```yaml
artifact_genre: no_artifact
limitations_channel: reply
```

## #contract.evidence

The reply is the evidence. If the user says the copy is installed and this pointer still loaded, the step is blocked: the copy is not in that folder.

## #contract.hard_stops

Run no command without the user's explicit yes, then only `litopencode extensions install frontend-ui-ux --yes`. Never write into the OpenCode skills root by hand, run the manual lines, or add `--allow-shadow` unasked.

## #contract.anti_patterns

Making the deliverable another way as a stand-in, saying the moved skill ran, installing without a yes, or asking again after a no.
