import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { detectChatActivationMode } from "../src/activation.ts";
import { promptForChatActivationMode } from "../src/activation-routing.ts";
import { createCommandActivationHook, findLitOpenCodeCommand } from "../src/commands.ts";
import { litOpenCodeFeatures } from "../src/index.ts";
import { checkPlanOrchestration, planDelegates, singleLaneLine, taskSubagentIds } from "../src/plan-orchestration.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { createFakeV2Context } from "../test-support/opencode-v2-fake.mjs";

// A5: a plan says who runs each row. One lane is one line; a plan that hands rows to a task subagent or the
// user, or runs rows together, carries a dependency matrix and a ## Orchestration section.

const rows = [
  "## TODOs",
  "",
  "- [ ] 1. port the parser — Action: hand it to a task subagent; Output: src/parser.ts; Verification: node --test test/parser.test.mjs",
  "- [ ] 2. write the docs — Action: edit docs/parser.md; Output: docs/parser.md; Verification: node --test test/docs.test.mjs",
  "",
  "## Final verification",
  "",
  "- [ ] F1. gates — Verification: npm test",
  ""
];
const matrix = (two = "| 2 | none | lane-b | 1 | none |") => [
  "## Dependency matrix",
  "",
  "| Row | Needs first | Same lane as | Runs with | Who must act besides the agent |",
  "|---|---|---|---|---|",
  "| 1 | none | lane-a | 2 | none |",
  two,
  ""
];
const executors = (one = "| 1 | task: lit-forge-worker | long build-and-test loop | main session |") => [
  "### Executors",
  "",
  "| Row | Executor | Why | Fallback |",
  "|---|---|---|---|",
  one,
  "| 2 | main session | short edit | none |",
  ""
];
const rest = [
  "### Isolation", "", "Row 1 works in its own git worktree under .worktrees/parser.", "",
  "### Concurrency", "", "Rows 1 and 2 run at the same time; nothing else does.", "",
  "### Hand-back", "", "Row 1 writes .litopencode/lanes/1/DONE with its changed files.", "",
  "### Watchdog", "", "The main session checks the hand-back file every ten minutes.", "",
  "### Courier rows", "", "none", "",
  "### Guard notes", "", "No lane commits; the main session commits after review.", ""
];
const plan = (parts) => ["# Parser", "", ...parts].join("\n");
// A plan declares lanes with a heading; this one has the heading and nothing under it.
const declared = plan([...rows, "## Dependency matrix", ""]);
const fullPlan = (options = {}) => plan([...rows, ...matrix(options.two), "## Orchestration", "", ...executors(options.one), ...(options.rest ?? rest)]);

test("A5 (a): a one-lane plan passes with no section, and with the single-lane line", () => {
  const single = plan(rows.map((line) => line.replace("hand it to a task subagent", "edit src/parser.ts")));
  assert.deepEqual(checkPlanOrchestration(single), { ok: true, findings: [], delegates: false });
  assert.equal(checkPlanOrchestration(`${single}\n${singleLaneLine}\n`).ok, true);
});

test("A5 (a): a declared plan with no matrix table and no section names both", () => {
  const result = checkPlanOrchestration(declared);
  assert.equal(result.ok, false);
  assert.equal(result.delegates, true);
  assert.match(result.findings.join("\n"), /Dependency matrix" table with the columns Row \| Needs first \| Same lane as \| Runs with \| Who must act besides the agent/u);
  assert.match(result.findings.join("\n"), /## Orchestration section \(parts: Executors, Isolation, Concurrency, Hand-back, Watchdog, Courier rows, Guard notes\)/u);
});

test("A5 (a): a complete delegating plan passes", () => {
  assert.deepEqual(checkPlanOrchestration(fullPlan()), { ok: true, findings: [], delegates: true });
});

test("A5 (a): rows that share a lane and run together fail", () => {
  const result = checkPlanOrchestration(fullPlan({ two: "| 2 | none | lane-a | 1 | none |" }));
  assert.match(result.findings.join("\n"), /rows 1 and 2 run together but share the lane "lane-a"/u);
});

test("A5 (a): a delegated row with no fallback fails", () => {
  const result = checkPlanOrchestration(fullPlan({ one: "| 1 | task: lit-forge-worker | long loop | none |" }));
  assert.match(result.findings.join("\n"), /a fallback for row 1, which is handed to a task subagent/u);
});

test("A5 (a): an executor LitOpenCode cannot launch fails, and the registered subagents are the choices", () => {
  assert.ok(taskSubagentIds.includes("lit-forge-worker") && taskSubagentIds.includes("lit-explorer"));
  assert.equal(taskSubagentIds.includes("lit-plan"), false, "a primary agent is not a task subagent");
  for (const executor of ["herdr pane", "Workflow fan-out", "a second model", "lit-plan"]) {
    const result = checkPlanOrchestration(fullPlan({ one: `| 1 | ${executor} | reason | main session |` }));
    assert.match(result.findings.join("\n"), new RegExp(`row 1 names the executor "${executor}", which LitOpenCode cannot launch`, "u"), executor);
  }
});

test("A5 (a): missing parts and a bad courier table each fail", () => {
  const noWatchdog = checkPlanOrchestration(fullPlan({ rest: rest.filter((line) => !/Watchdog|ten minutes/u.test(line)) }));
  assert.match(noWatchdog.findings.join("\n"), /the part ### Watchdog under ## Orchestration/u);
  const courier = rest.map((line) => line === "none" ? "| Row | Question |\n|---|---|\n| 1 | which port? |" : line);
  assert.match(checkPlanOrchestration(fullPlan({ rest: courier })).findings.join("\n"), /the courier table lacks the column\(s\) Where to ask, Answer file, Meanwhile, If no answer/u);
});

test("R1: a row that only talks about subagents or parallel runs is not a delegation, and the single-lane line always passes", () => {
  const topics = plan([
    "## TODOs",
    "",
    "- [ ] 1. Fix the subagent recursion guard in src/subagent.ts — Action: edit it; Output: src/subagent.ts; Verification: node --test",
    "- [ ] 2. Run node --test in parallel with --test-concurrency=4 — Action: run it; Output: log; Verification: exit 0",
    "  Then check the teammate list and the task tool docs a second agent wrote.",
    ""
  ]);
  assert.deepEqual(checkPlanOrchestration(topics), { ok: true, findings: [], delegates: false });
  assert.equal(planDelegates(topics), false);
  assert.deepEqual(checkPlanOrchestration(`${topics}\n${singleLaneLine}\n`).findings, []);
  assert.equal(checkPlanOrchestration(`${plan([...rows, ...matrix()])}\n${singleLaneLine}\n`).ok, true, "the single-lane line passes even beside a matrix");
});

test("R7c: lit-plan says what save-plan checks: a declared section or matrix, not a row merely handed to the user", async () => {
  const skill = await fs.readFile(new URL("../skills/lit-plan/SKILL.md", import.meta.url), "utf8");
  const section = skill.slice(skill.indexOf("\n## Orchestration\n"));
  assert.doesNotMatch(section, /`\/start-work save-plan` refuses such a plan/u);
  assert.match(section, /`## Orchestration` or `## Dependency matrix` heading/u);
  assert.match(section, /words in a row/iu);
});

test("A5 (a): a fenced example of a delegating row is data, not a declaration", () => {
  const fenced = plan([...rows.map((line) => line.replace("hand it to a task subagent", "edit src/parser.ts")), "```", "- [ ] 3. x — Action: run in parallel with a subagent; Output: o; Verification: v", "```", ""]);
  assert.equal(checkPlanOrchestration(fenced).ok, true);
});

async function withDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-orchestration-"));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("A5 (b): OpenCode 1 save-plan refuses a delegating plan, names each missing part, and saves a complete one", async () => {
  await withDir(async (dir) => {
    const hook = createCommandActivationHook(dir);
    const refused = { parts: [] };
    await hook({ command: "/start-work", sessionID: "ses_o", arguments: `save-plan ${JSON.stringify({ approved: true, slug: "o", markdown: declared })}` }, refused);
    const text = refused.parts.at(-1).text;
    assert.match(text, /^BLOCKED: the approved plan was not saved\. The plan hands rows to someone besides the main session/u, text);
    assert.match(text, /\n- a "Dependency matrix" table/u);
    assert.match(text, /\n- a ## Orchestration section/u);
    await assert.rejects(fs.access(path.join(dir, ".litopencode", "plans", "o.md")));
    const saved = { parts: [] };
    await hook({ command: "/start-work", sessionID: "ses_o", arguments: `save-plan ${JSON.stringify({ approved: true, slug: "o", markdown: fullPlan() })}` }, saved);
    assert.match(saved.parts.at(-1).text, /^Saved durable plan: /u);
  });
});

test("A5 (b): OpenCode 2 save-plan refuses the same plan with the same findings", async () => {
  await withDir(async (dir) => {
    const previous = process.env.XDG_CONFIG_HOME;
    process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
    const fake = createFakeV2Context({ directory: dir, sessions: { ses_root: { id: "ses_root", agent: "lit-plan" } } });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    try {
      const body = `${findLitOpenCodeCommand("start-work").activationText}\n\nsave-plan ${JSON.stringify({ approved: true, slug: "o", markdown: declared })}`;
      const admitted = await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m1", prompt: { text: body }, delivery: "queue" });
      assert.equal(admitted.metadata?.litopencode?.operation, "save-plan");
      const event = await fake.run("session", "context", { sessionID: "ses_root", agent: "lit-plan", model: { providerID: "openai", id: "gpt-test" }, system: [], messages: [], options: {}, tools: {} });
      const injected = JSON.stringify(event);
      assert.match(injected, /BLOCKED: the approved plan was not saved\. The plan hands rows to someone besides the main session/u);
      assert.match(injected, /\\n- a ## Orchestration section/u);
      await assert.rejects(fs.access(path.join(dir, ".litopencode", "plans", "o.md")));
    } finally {
      await cleanup();
      if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
      else process.env.XDG_CONFIG_HOME = previous;
    }
  });
});

const forcedNote = (text) => /\nMode forced by the user: (plan|work) review\.$/u.exec(text)?.[1];

test("A5 (e): lit review plan <path> and review-plan <path> route to review-work in plan mode", () => {
  for (const prompt of ["lit review plan plans/x.md", "review-plan plans/x.md", "lit review-plan plans/x.md"]) {
    assert.equal(detectChatActivationMode(prompt), "review-work", prompt);
    assert.equal(forcedNote(promptForChatActivationMode("review-work", prompt)), "plan", prompt);
  }
  assert.equal(detectChatActivationMode("please review the plan we wrote"), undefined, "plain prose is not the route");
});

test("A5 (e): /review-plan is a read-only command that forces plan review and is in the feature list", async () => {
  const command = findLitOpenCodeCommand("/review-plan");
  assert.equal(command?.id, "review-plan");
  assert.equal(command.readOnly, true);
  assert.match(command.description, /PASS, ITERATE or NEEDS-CONTEXT/u);
  await withDir(async (dir) => {
    const output = { parts: [] };
    await createCommandActivationHook(dir)({ sessionID: "ses_r", command: "/review-plan", arguments: "plans/x.md" }, output);
    assert.equal(forcedNote(output.parts.at(-1).text), "plan");
  });
  const binding = litOpenCodeFeatures.flatMap((feature) => feature.bindings.map((entry) => ({ feature: feature.id, ...entry }))).find((entry) => entry.kind === "command" && entry.id === "review-plan");
  assert.equal(binding?.feature, "review-work");
  assert.match(binding.surface, /\/review-plan/u);
});

test("A5 (c)(d): lit-plan writes the orchestration section and review-work audits it as a sixth plan check", async () => {
  const litPlan = await fs.readFile(path.join("skills", "lit-plan", "SKILL.md"), "utf8");
  assert.match(litPlan, /^## Orchestration$/mu);
  assert.ok(litPlan.includes(singleLaneLine));
  for (const part of ["Executors", "Isolation", "Concurrency", "Hand-back", "Watchdog", "Courier rows", "Guard notes", "Fallback"]) assert.ok(litPlan.includes(part), part);
  assert.match(litPlan, /\| Row \| Needs first \| Same lane as \| Runs with \| Who must act besides the agent \|/u);
  const review = await fs.readFile(path.join("skills", "review-work", "SKILL.md"), "utf8");
  assert.match(review, /Audit six planning dimensions/u);
  assert.match(review, /6\. \*\*Orchestration\*\*[^\n]*ITERATE/u);
  assert.match(review, /hand-back file/iu);
  assert.match(review, /no lane committed/iu);
  assert.match(review, /review-plan/u);
});
