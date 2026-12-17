import assert from "node:assert/strict";
import { test } from "node:test";
import { promptForChatActivationMode } from "../src/activation-routing.ts";
import { litOpenCodeDefaultAgents } from "../src/agents/defaults.ts";
import { readFileSync } from "node:fs";

test("loop and approved-plan agents hand user-facing web work to the measured interface gate", () => {
  // lit-implement carries the full gate. lit-loop is the default agent, so its always-on prompt keeps one line and
  // activation routing appends the full gate to an interface request (next test).
  const implement = litOpenCodeDefaultAgents.find((agent) => agent.id === "lit-implement")?.prompt;
  for (const pattern of [/user-facing web interface/, /frontend-ui-ux/, /probe\.mjs --path/, /RS matrix/, /HIGH/, /CLI or backend-only/]) {
    assert.match(implement, pattern);
  }
  const loop = litOpenCodeDefaultAgents.find((agent) => agent.id === "lit-loop")?.prompt;
  for (const pattern of [/user-facing web interface/, /frontend-ui-ux/, /page probe/, /report the interface slice as unverified/, /CLI or backend-only/]) {
    assert.match(loop, pattern);
  }
  assert.doesNotMatch(loop, /probe\.mjs --path/, "the full gate rides the interface request, not every turn");
});

test("loop activation adds a concrete hand-off for interface work only", () => {
  const ui = promptForChatActivationMode("lit-loop", "Create a web app with a user-facing dashboard lit");
  assert.match(ui, /Interface hand-off for this request:/);
  assert.match(ui, /frontend-ui-ux/);
  assert.match(ui, /probe\.mjs --path/);
  for (const request of ["Implement a CLI parser lit", "Build a backend-only API lit"]) {
    assert.doesNotMatch(promptForChatActivationMode("lit-loop", request), /Interface hand-off for this request:/);
  }
});

test("the installed interface pointer gives its install line, and the hand-off says to report the slice unverified", () => {
  const skill = readFileSync(new URL("../skills/frontend-ui-ux/SKILL.md", import.meta.url), "utf8");
  assert.match(skill, /wjgoarxiv-skills/);
  assert.ok(skill.includes('cp -R "<path to your wjgoarxiv-skills clone>/variants/litopencode/frontend-ui-ux" ~/.config/opencode/skills/frontend-ui-ux'));
  const ui = promptForChatActivationMode("lit-loop", "Create a web app with a user-facing dashboard lit");
  assert.match(ui, /report the interface slice as unverified/);
});

test("a missing interface skill gets the one extensions line, never a copy line that needs a clone", async () => {
  const { interfaceWorkHandoff, interfaceWorkHandoffShort } = await import("../src/interface-handoff.ts");
  assert.ok(interfaceWorkHandoff.includes("litopencode extensions install frontend-ui-ux --yes"));
  assert.ok(interfaceWorkHandoffShort.includes("litopencode extensions install frontend-ui-ux --yes"));
  for (const text of [interfaceWorkHandoff, interfaceWorkHandoffShort]) {
    assert.doesNotMatch(text, /wjgoarxiv-skills clone|cp -R/u, "the reply must not ask the user for a clone");
  }
});
