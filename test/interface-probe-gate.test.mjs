// Q03: interface-probe gate with the `Interface limitation:` way out.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInterfaceProbeGate } from "../src/interface-probe-gate.ts";

const gate = (disciplined = true) => createInterfaceProbeGate({ disciplined: () => disciplined });
const edit = (g, filePath) => g.afterTool("ses", "edit", { filePath }, {}, "");
const probe = (g, exit, output = "Approve") => g.afterTool("ses", "bash", { command: "npx playwright test e2e/home.spec.ts" }, { exit }, output);

test("Q03: a lit turn that edits index.html with no probe is held and told both ways out", async () => {
  const g = gate();
  g.userPrompt("ses");
  edit(g, "/p/index.html");
  const end = await g.turnEnd("ses");
  assert.equal(end.kind, "hold");
  assert.match(end.text, /interface probe/u);
  assert.match(end.text, /Interface limitation: <why>/u);
});

test("Q03: a clean probe after the last interface edit lets the turn end; a BLOCKED or failing one does not", async () => {
  const g = gate();
  g.userPrompt("ses");
  edit(g, "/p/src/App.tsx");
  probe(g, 0, "BLOCKED: no browser");
  assert.equal((await g.turnEnd("ses")).kind, "hold");
  probe(g, 0);
  assert.equal((await g.turnEnd("ses")).kind, "none");
});

test("Q03 must never: a backend-only change under app/ is never held", async () => {
  const g = gate();
  g.userPrompt("ses");
  edit(g, "/p/app/server/api.ts");
  assert.equal((await g.turnEnd("ses")).kind, "none");
});

test("Q03: an `Interface limitation:` line lets the turn end with a warning", async () => {
  const g = gate();
  g.userPrompt("ses");
  edit(g, "/p/styles/site.css");
  g.text("ses", "Done.\nInterface limitation: no browser in this sandbox");
  const end = await g.turnEnd("ses");
  assert.equal(end.kind, "warn");
  assert.match(end.text, /no browser in this sandbox/u);
});

test("Q03 must never: held at most twice per turn, then the turn ends with a warning", async () => {
  const g = gate();
  g.userPrompt("ses");
  edit(g, "/p/index.html");
  assert.equal((await g.turnEnd("ses")).kind, "hold");
  probe(g, 1, "1 failed");
  assert.equal((await g.turnEnd("ses")).kind, "hold");
  const third = await g.turnEnd("ses");
  assert.equal(third.kind, "warn");
  assert.match(third.text, /ui probe: failed/u);
  assert.equal((await g.turnEnd("ses")).kind, "none");
});

test("Q03: an undisciplined session, a start-work owner (not disciplined) and a new prompt are not held", async () => {
  const plain = gate(false);
  plain.userPrompt("ses");
  edit(plain, "/p/index.html");
  assert.equal((await plain.turnEnd("ses")).kind, "none");
  const g = gate();
  g.userPrompt("ses");
  edit(g, "/p/index.html");
  g.userPrompt("ses");
  assert.equal((await g.turnEnd("ses")).kind, "none", "every prompt re-arms: an edit of the last prompt is not held");
});
