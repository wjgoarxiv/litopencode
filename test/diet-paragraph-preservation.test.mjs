// The lean diet rewrote the always-on texts dense; it may not delete a sentence. The fixture holds every
// paragraph of those texts as released at the baseline commit (fixture `baseline`), sentence by sentence, with the
// clauses that carry each one now. No release version is spelled here, so the version-lockstep registry stays exact.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { promptForChatActivationMode } from "../src/activation-routing.ts";
import { litOpenCodeDefaultAgents } from "../src/agents/defaults.ts";
import { progressFenceFormat } from "../src/bounded-authority.ts";
import { interfaceWorkHandoff } from "../src/interface-handoff.ts";
import { readerFacingCommunicationContract } from "../src/reader-facing-output.ts";
import { renderRuleBlock } from "../src/rules/engine.ts";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/diet-baseline-paragraphs.json", import.meta.url), "utf8"));
const flat = (text) => text.replace(/\s+/gu, " ").trim();
const fill = (text) =>
  text.replaceAll("{progressFenceFormat}", progressFenceFormat).replaceAll("{interfaceWorkHandoff}", interfaceWorkHandoff);
const agentPrompt = (id) => litOpenCodeDefaultAgents.find((agent) => agent.id === id)?.prompt ?? "";

const rule = {
  id: "fixture",
  sourceId: "cursor",
  filePath: "/repo/.cursor/rules/fixture.mdc",
  scopeDir: "/repo",
  priority: 0,
  distance: 0,
  isGlobal: false,
  frontmatter: {},
  body: "fixture body"
};

const current = {
  "reader-facing-contract": readerFacingCommunicationContract,
  "lit-loop-prompt": agentPrompt("lit-loop"),
  "rule-fence": `${renderRuleBlock([{ rule, matchedPaths: [] }], "static")}\n${renderRuleBlock([{ rule, matchedPaths: ["a.ts"] }], "dynamic")}`,
  "humanizer-rule": readFileSync(new URL("../rules/bundled-rules/lit-humanizer.md", import.meta.url), "utf8")
};

const movedSurfaces = {
  "lit-implement-prompt": () => agentPrompt("lit-implement"),
  "lit-loop-interface-activation": () => promptForChatActivationMode("lit-loop", "Create a web app with a user-facing dashboard lit")
};

test("the fixture holds every baseline paragraph of the five rewritten texts", () => {
  assert.deepEqual(Object.keys(fixture.texts).sort(), Object.keys(current).sort());
  for (const [name, entry] of Object.entries(fixture.texts)) {
    const baseline = entry.paragraphs.map((sentences) => sentences.map((sentence) => sentence.was).join(" ")).join("\n");
    assert.equal(createHash("sha256").update(baseline).digest("hex"), entry.sha256, `${name}: the baseline sentences were edited or dropped`);
  }
});

for (const [name, entry] of Object.entries(fixture.texts)) {
  test(`${name}: every baseline sentence is still carried`, () => {
    const now = flat(current[name]);
    assert.ok(now.length > 0, `${name}: no current text`);
    for (const sentence of entry.paragraphs.flat()) {
      assert.ok(Array.isArray(sentence.now) && sentence.now.length > 0, `${name}: no carrying clause for "${sentence.was}"`);
      // A sentence moved out of the always-on text (row 9b) is carried whole by the packaged references file the
      // short form names.
      let carrier = now;
      if (sentence.moved !== undefined) {
        assert.ok(current[name].includes(sentence.moved), `${name}: the short form must name ${sentence.moved}`);
        carrier = flat(readFileSync(new URL(`../${sentence.moved}`, import.meta.url), "utf8"));
      }
      for (const clause of sentence.now) {
        assert.ok(clause.trim().length > 0, `${name}: empty clause for "${sentence.was}"`);
        assert.ok(carrier.includes(flat(fill(clause))), `${name}: "${sentence.was}" lost its clause "${clause}"`);
      }
      for (const surface of sentence.movedTo ?? []) {
        assert.ok(flat(movedSurfaces[surface]()).includes(flat(fill(sentence.was))), `${name}: "${sentence.was}" is not whole in ${surface}`);
      }
    }
  });
}
