// The turn-end check of a lit skill plan (A3 with B5): each planned skill is loaded with the native skill tool
// or skipped with a `SKIP <id>: <reason>` line; otherwise one plain continuation names what is missing.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createSkillPlanCheck, isMovedSkillPointer, skillPlanCheckMarker } from "../src/skill-plan-check.ts";
import { createLitOpenCodePlugin } from "../src/server.ts";

const pointer = "---\nname: lit-docx\n---\n```yaml\nmoved_to: \"wjgoarxiv-skills plugins/documents/skills/lit-docx/\"\n```\n# now a LitFamily extension\n";

test("the check names a planned skill that was neither loaded nor skipped, once per plan", () => {
  const check = createSkillPlanCheck();
  check.plan("s", ["lit-pptx", "lit-docx", "litresearch"]);
  check.loaded("s", { name: "lit-pptx" }, "# Lit PowerPoint\nbuild the deck");
  check.text("s", "SKIP litresearch: the sources are already in the repo\nDone.");
  const nudge = check.turnEnd("s", { runActive: false });
  assert.ok(nudge);
  assert.ok(nudge.startsWith(skillPlanCheckMarker));
  assert.match(nudge, /lit-docx/u);
  assert.doesNotMatch(nudge, /lit-pptx|litresearch/u);
  assert.match(nudge, /`Skills: lit-docx skip: <reason>`/u);
  assert.doesNotMatch(nudge, /SKIP/u, "one format: the Skills line");
  assert.equal(check.turnEnd("s", { runActive: false }), undefined, "never twice for one plan");
});

test("B5: a moved skill counts as loaded only when the loaded text is not the pointer stub", () => {
  assert.equal(isMovedSkillPointer(pointer), true);
  assert.equal(isMovedSkillPointer("# Lit Word\nthe full skill body"), false);
  const check = createSkillPlanCheck();
  check.plan("s", ["lit-docx"]);
  check.loaded("s", { name: "lit-docx" }, pointer);
  assert.match(check.turnEnd("s", { runActive: false }) ?? "", /lit-docx/u);
  const loaded = createSkillPlanCheck();
  loaded.plan("s", ["lit-docx"]);
  loaded.loaded("s", { id: "lit-docx" }, "# Lit Word\nthe full skill body");
  assert.equal(loaded.turnEnd("s", { runActive: false }), undefined, "the OpenCode 2 `id` argument counts too");
});

test("no nudge during a start-work run, on a turn that ended on a question, or when every skill is accounted for", () => {
  const running = createSkillPlanCheck();
  running.plan("s", ["lit-docx"]);
  assert.equal(running.turnEnd("s", { runActive: true }), undefined);
  const check = createSkillPlanCheck();
  check.plan("s", ["lit-docx"]);
  check.text("s", "Should the report be in Korean or English?");
  assert.equal(check.turnEnd("s", { runActive: false }), undefined, "a question waits for the answer");
  check.text("s", "All set.\n\n**Should the report be in Korean or English?**");
  assert.equal(check.turnEnd("s", { runActive: false }), undefined, "a question set in bold waits too");
  check.text("s", "Here is the report.");
  assert.match(check.turnEnd("s", { runActive: false }) ?? "", /lit-docx/u, "the plan carried over to the answer");
  const done = createSkillPlanCheck();
  done.plan("s", ["lit-docx"]);
  done.text("s", "SKIP lit-docx: the user wants Markdown");
  assert.equal(done.turnEnd("s", { runActive: false }), undefined);
  assert.equal(done.turnEnd("other", { runActive: false }), undefined, "no plan, no check");
});

test("R4: a turn that ends with a start-work run active drops the earlier plan, so the run's own finish gets no stale reminder", () => {
  const check = createSkillPlanCheck();
  check.plan("s", ["lit-docx"]);
  check.text("s", "Approve plan and start work? (yes / no)");
  assert.equal(check.turnEnd("s", { runActive: true }), undefined, "the turn the user's yes started the run");
  check.text("s", "Every row is done.");
  assert.equal(check.turnEnd("s", { runActive: false }), undefined, "the run finished; the plan from before it is gone");
});

test("a turn that ended in a provider or API error gets no follow-up; the plan waits for the next turn", () => {
  const check = createSkillPlanCheck();
  check.plan("s", ["lit-docx"]);
  check.failed("s");
  assert.equal(check.turnEnd("s", { runActive: false }), undefined, "the follow-up would be one more failing call");
  check.text("s", "Here is the report.");
  assert.match(check.turnEnd("s", { runActive: false }) ?? "", /lit-docx/u, "a later turn that succeeds is checked as usual");
  check.failed("none");
  assert.equal(check.turnEnd("none", { runActive: false }), undefined);
});

// v1 reachability: the registered plugin hooks, not the module alone.
const deckPrompt = "lit make slides and a report with a chart of the experiment results";

async function withPlugin(fn) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-skill-check-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
  for (const id of ["lit-pptx", "lit-docx", "lit-scientific-visualization"]) {
    const folder = path.join(dir, "xdg", "opencode", "skills", id);
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, ".litfamily-extension.json"), JSON.stringify({ id, variant: "litopencode", source: "x", installed_at: "now" }));
  }
  const prompts = [];
  const client = {
    session: {
      get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }),
      promptAsync: async (input) => { prompts.push(input); return { data: {} }; }
    },
    tui: { showToast: async () => ({ data: true }) }
  };
  const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
  const sessionID = "ses_owner";
  let n = 0;
  const send = async (text, route = {}) => {
    n += 1;
    const output = { message: { id: `m${n}`, sessionID, role: "user", ...route }, parts: [{ id: `p${n}`, sessionID, messageID: `m${n}`, type: "text", text }] };
    await hooks["chat.message"]({ sessionID, messageID: `m${n}`, agent: "build" }, output);
    return output.parts.slice(1);
  };
  const skill = (name, output) => hooks["tool.execute.after"]({ tool: "skill", sessionID, callID: `c_${name}`, args: { name } }, { title: "", output, metadata: {} });
  const reply = (text) => hooks["experimental.text.complete"]({ sessionID, messageID: "a1", partID: "t1" }, { text });
  const idle = () => hooks.event({ event: { type: "session.idle", properties: { sessionID } } });
  const nudges = () => prompts.filter((sent) => sent.body.parts[0].text.startsWith(skillPlanCheckMarker));
  try {
    await fn({ dir, send, skill, reply, idle, nudges, prompts, hooks });
  } finally {
    await hooks.dispose();
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("v1: tool.execute.after records skill loads and session.idle sends one nudge naming the rest", async () => {
  await withPlugin(async ({ send, skill, reply, idle, nudges }) => {
    const added = await send(deckPrompt);
    assert.ok(added.some((part) => /Skill plan: 1 lit-loop/u.test(part.text)), "the plan block rides the activation");
    await skill("lit-pptx", "# Lit PowerPoint\nthe full skill");
    await skill("lit-docx", pointer);
    await reply("SKIP lit-crucible: the design is small\nThe deck is ready.");
    await idle();
    assert.equal(nudges().length, 1);
    const text = nudges()[0].body.parts[0].text;
    assert.equal(nudges()[0].body.noReply, undefined, "the nudge asks the model to continue");
    assert.match(text, /lit-docx/u, "the pointer stub did not count");
    assert.match(text, /lit-scientific-visualization/u);
    assert.doesNotMatch(text, /lit-pptx|lit-crucible/u);
    const echoed = await send(text);
    assert.ok(!echoed.some((part) => part.metadata?.litopencode?.trigger !== undefined), "the nudge is the plugin's own text and starts no route");
    await idle();
    assert.equal(nudges().length, 1, "once per plan");
  });
});

test("v1: no nudge once every planned skill is loaded or skipped, and none when the turn ended on a question", async () => {
  await withPlugin(async ({ send, skill, reply, idle, nudges }) => {
    await send(deckPrompt);
    await reply("Should the deck be in Korean?");
    await idle();
    assert.equal(nudges().length, 0, "a question waits");
    for (const id of ["lit-pptx", "lit-docx", "lit-scientific-visualization"]) await skill(id, `# ${id}\nthe full skill`);
    await reply("SKIP lit-crucible: small\nDone.");
    await idle();
    assert.equal(nudges().length, 0);
  });
});

test("R2 v1: no nudge after the user interrupts the turn (session.error MessageAbortedError, then session.idle)", async () => {
  await withPlugin(async ({ send, reply, idle, nudges, hooks }) => {
    await send(deckPrompt);
    await reply("Working on the deck.");
    await hooks.event({ event: { type: "session.error", properties: { sessionID: "ses_owner", error: { name: "MessageAbortedError", data: { message: "aborted" } } } } });
    await idle();
    assert.equal(nudges().length, 0, "the user stopped the turn; no reminder answers that");
  });
});

test("v1: no nudge after a turn that ended in a provider error (session.error APIError, then session.idle)", async () => {
  await withPlugin(async ({ send, reply, idle, nudges, hooks }) => {
    await send(deckPrompt);
    await reply("Working on the deck.");
    await hooks.event({ event: { type: "session.error", properties: { sessionID: "ses_owner", error: { name: "APIError", data: { message: "overloaded", isRetryable: false } } } } });
    await idle();
    assert.equal(nudges().length, 0, "the reminder would be one more failing call");
  });
});

test("v1: a plain prompt after a nudged turn gets no first-write reminder from the stale plan", async () => {
  await withPlugin(async ({ dir, send, reply, idle, nudges, hooks }) => {
    await send("lit +debug fix the invoice total");
    await reply("Fixed it.");
    await idle();
    assert.equal(nudges().length, 1);
    await reply("Done after the reminder.");
    await idle();
    await send("now rename the helper");
    const output = { title: "", output: "Wrote file successfully.", metadata: {} };
    await hooks["tool.execute.after"]({ tool: "write", sessionID: "ses_owner", callID: "c_w", args: { filePath: path.join(dir, "x.py"), content: "x = 1\n" } }, output);
    assert.equal(output.output, "Wrote file successfully.");
  });
});

test("R3 v1: no nudge while the plan approval question is open, though the reply ends on its answer list", async () => {
  await withPlugin(async ({ dir, send, reply, idle, nudges }) => {
    await send(deckPrompt);
    const { proposeGoal } = await import("../src/goal-pipeline.ts");
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: "# p\n\n## TODOs\n\n- [ ] 1. a\n", sessionID: "ses_owner" });
    await reply("Approve plan and start work? (yes / yes goal / no)\nType the words alone.");
    await idle();
    assert.equal(nudges().length, 0, "the open question waits on the user");
  });
});

test("R8 v1: a yes that starts a one-row run which closes on its first idle sends no stale reminder", async () => {
  await withPlugin(async ({ dir, send, reply, idle, nudges, prompts }) => {
    await send(deckPrompt);
    await fs.mkdir(path.join(dir, "plans"));
    const planText = "# p\n\n## Todos\n\n- [ ] 1. write the report\n\n## Done when\n\ncheck: `node check.mjs`\n";
    await fs.writeFile(path.join(dir, "plans", "p.md"), planText);
    await fs.writeFile(path.join(dir, "check.mjs"), "process.exit(0);\n");
    const { proposeGoal } = await import("../src/goal-pipeline.ts");
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText, sessionID: "ses_owner" });
    await reply("Approve plan and start work? (yes / yes goal / no)\nType the word alone.");
    await idle();
    assert.equal(nudges().length, 0, "the question waits; the plan carries over");
    const started = await send("yes");
    assert.ok(started.some((part) => /start-work/u.test(part.text)), "yes started the run");
    await fs.writeFile(path.join(dir, "plans", "p.md"), planText.replace("- [ ] 1.", "- [x] 1."));
    await reply("The report is written.");
    await idle();
    assert.ok(prompts.some((sent) => /complete/u.test(sent.body.parts[0].text)), "the run closed on this idle");
    assert.equal(nudges().length, 0, "the run took over the request, so the earlier skill plan is gone");
  });
});

test("v1: no nudge during a start-work run", async () => {
  await withPlugin(async ({ dir, send, reply, idle, nudges }) => {
    await fs.mkdir(path.join(dir, "plans"));
    await fs.writeFile(path.join(dir, "plans", "p.md"), "# p\n\n## Todos\n\n- [ ] 1. a\n\n## Done when\n\ncheck: `node check.mjs`\n");
    await fs.writeFile(path.join(dir, "check.mjs"), "process.exit(0);\n");
    await send("start-work plans/p.md");
    await send(deckPrompt);
    await reply("Working on it.");
    await idle();
    assert.equal(nudges().length, 0);
  });
});

test("v1: a bare `lit continue` keeps the running plan, so a skill it named is still checked at turn end", async () => {
  await withPlugin(async ({ send, skill, reply, idle, nudges }) => {
    await send("lit fix the typo");
    await send(deckPrompt);
    await skill("lit-pptx", "# Lit PowerPoint\nthe full skill");
    await reply("Which colour should the cover have?");
    await idle();
    await send("lit continue");
    await reply("The deck is ready.");
    await idle();
    assert.equal(nudges().length, 1);
    assert.match(nudges()[0].body.parts[0].text, /lit-docx/u);
  });
});

test("v1: the reminder goes to the agent and model of the turn it answers, not to the host's default agent", async () => {
  await withPlugin(async ({ send, reply, idle, nudges }) => {
    const model = { providerID: "openai", modelID: "gpt-test" };
    await send(deckPrompt, { agent: "build", model });
    await reply("The deck is ready.");
    await idle();
    assert.equal(nudges()[0].body.agent, "build");
    assert.deepEqual(nudges()[0].body.model, model);
  });
});
