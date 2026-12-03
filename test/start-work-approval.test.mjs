import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { litOpenCodeDefaultAgents } from "../src/agents/defaults.ts";
import { pluginModule } from "../src/index.ts";

const approval = "Typing `/start-work <plan>` is the user's approval of that plan. Start its first open row now; do not ask for approval.";

async function workspace(run, names = ["x.md"]) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-approval-")));
  try {
    await fs.mkdir(path.join(dir, "plans"), { recursive: true });
    for (const name of names) await fs.writeFile(path.join(dir, "plans", name), "# plan\n\n- [ ] 1. first\n- [ ] 2. second\n");
    await run(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function startWork(dir, argumentsText) {
  const hooks = await pluginModule.server({
    directory: dir,
    worktree: dir,
    project: {},
    client: { session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }) } },
    experimental_workspace: { register() {} },
    serverUrl: new URL("http://localhost:4096"),
    $: {}
  });
  try {
    const output = { parts: [] };
    await hooks["command.execute.before"]({ command: "/start-work", sessionID: "ses_approval", arguments: argumentsText }, output);
    return output.parts.map((part) => part.text).join("\n");
  } finally {
    await hooks.dispose?.();
  }
}

test("/start-work plans/x.md opens with the approval sentence and names the resolved plan", async () => {
  await workspace(async (dir) => {
    const text = await startWork(dir, "plans/x.md");
    assert.ok(text.includes(approval), "approval sentence present");
    assert.ok(text.indexOf(approval) <text.indexOf("LitOpenCode start-work is active"), "approval comes before the generic guidance");
    assert.match(text, /plans\/x\.md/u);
    assert.match(text, /Plan to work: plans\/x\.md/u);
  });
});

test("a bare /start-work with one open plan names that plan and carries the approval sentence", async () => {
  await workspace(async (dir) => {
    const text = await startWork(dir, "");
    assert.ok(text.includes(approval));
    assert.match(text, /Plan to work: plans\/x\.md/u);
  });
});

test("a bare /start-work with several open plans lists them and does not claim an approval", async () => {
  await workspace(async (dir) => {
    const text = await startWork(dir, "");
    assert.match(text, /plans\/x\.md/u);
    assert.match(text, /plans\/y\.md/u);
    assert.ok(!text.includes(approval));
  }, ["x.md", "y.md"]);
});

test("the no-plan BLOCKED line applies only when no plan was named or resolved", async () => {
  await workspace(async (dir) => {
    const text = await startWork(dir, "plans/x.md");
    assert.doesNotMatch(text, /If no approved plan is visible, emit a single line/u);
    assert.match(text, /no plan is named above and none is visible/u);
  });
});

test("control: the lit-plan agent stays planning-only", () => {
  const planner = litOpenCodeDefaultAgents.find((agent) => agent.id === "lit-plan");
  assert.ok(planner);
  assert.deepEqual([...planner.tools].sort(), ["grep", "read"]);
});
