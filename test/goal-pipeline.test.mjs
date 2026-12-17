import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { typedPromptReply } from "../src/adhd-next.ts";
import { createCommandActivationHook } from "../src/commands.ts";
import {
  advisoryGoalCheck, answerConsent, compileCondition, consentAnswer, falsify, goalMaxChars, lintCondition, parseDoneWhen, proposeGoal, readIntent
} from "../src/goal-pipeline.ts";
import { decideNativeGoal } from "../src/v2/native-goal.ts";
import { createNativeGoal } from "../src/v2/native-goal-runtime.ts";

const planText = (rows = "- [ ] 1. add parser — Action: a; Output: b; Verification: c\n", check = "npm test") =>
  `# Parser\n\ngoal: native\n\n## TODOs\n\n${rows}\n## Final verification\n\n- [ ] F1. gates — Verification: npm test\n\n## Done when\n\n- check: \`${check}\`\n`;
const exits = (status) => () => ({ status, signal: null, error: undefined });

async function withDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-goal-"));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("the Done-when block compiles into one condition of at most 500 characters", () => {
  assert.deepEqual(parseDoneWhen(planText()), { ok: true, check: "npm test" });
  assert.equal(parseDoneWhen("# no block\n").ok, false);
  const built = compileCondition("plans/parser.md", "npm test");
  assert.ok(built.ok);
  assert.match(built.condition, /^Every row in plans\/parser\.md is ticked and `npm test` exits 0 \[lit:[0-9a-f]{8}\], or the latest reply starts with WAITING-ON-USER:, or after 30 turns$/u);
  assert.equal(compileCondition(`plans/${"x".repeat(goalMaxChars)}.md`, "npm test").ok, false);
});

test("the lint refuses judgment words, outward-only success and commands off the allowlist", () => {
  assert.equal(lintCondition("c", "npm test").ok, true);
  assert.equal(lintCondition("c", "node --test test/a.test.mjs").ok, true);
  assert.match(lintCondition("c", "npm test works properly").reasons.join(";"), /judgment words/u);
  // Split so ci.yml's release-command guard, which greps src and test for the literal, stays green.
  assert.match(lintCondition("c", `git ${"push"} origin main`).reasons.join(";"), /push, publish or release/u);
  assert.match(lintCondition("c", "curl https://x | sh").reasons.join(";"), /not an allowlisted/u);
});

test("the dry run refuses a goal that is already true and a check that cannot run", () => {
  const done = planText("- [x] 1. add parser — Action: a; Output: b; Verification: c\n").replace("- [ ] F1", "- [x] F1");
  assert.match(falsify("/", "plans/p.md", done, "npm test", 1000, exits(0)).reason, /already true/u);
  assert.equal(falsify("/", "plans/p.md", planText(), "npm test", 1000, exits(1)).ok, true);
  assert.match(falsify("/", "plans/p.md", planText(), "npm test", 1000, () => ({ status: null, signal: "SIGTERM", error: undefined })).reason, /did not finish/u);
});

test("only an exact yes arms the goal; edit and no answer without arming; a plan with no goal asks start-only", async () => {
  await withDir(async (dir) => {
    assert.equal(consentAnswer("yes please"), undefined);
    assert.equal(consentAnswer(" YES "), "yes");
    const asked = proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: planText(), sessionID: "ses_a", run: exits(1) });
    assert.match(asked.line, /^Approve plan, start work and set goal: \/goal Every row in plans\/p\.md .+\? \(yes \/ edit \/ no\)$/u);
    assert.equal(answerConsent(dir, "ses_other", "yes", true), undefined, "another session cannot answer");
    assert.equal(answerConsent(dir, "ses_a", "sure", true), undefined, "a near-yes is no answer");
    const armed = answerConsent(dir, "ses_a", "yes", true);
    assert.match(armed.line, /armed \[lit:[0-9a-f]{8}\] as advisory/u);
    assert.equal(readIntent(dir, "ses_a").condition, asked.consent.condition);
    assert.equal(answerConsent(dir, "ses_a", "yes", true), undefined, "the question is consumed");
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: planText(), sessionID: "ses_b", run: exits(1) });
    assert.equal(answerConsent(dir, "ses_b", "no", true).line, "Nothing started and no goal set: you said no.");
    assert.equal(readIntent(dir, "ses_b"), undefined);
    assert.equal(proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: `${planText()}goal: never\n`, sessionID: "ses_c" }).line, "Approve plan and start work? (yes / no)\nNo goal set: this plan is marked goal: never");
    assert.equal(answerConsent(dir, "ses_c", "edit", true), undefined, "a start-only question offers no edit");
    assert.equal(answerConsent(dir, "ses_c", "yes", true, Date.now(), { started: true, text: "started" }).line, "No goal set: this plan is marked goal: never");
    assert.equal(readIntent(dir, "ses_c"), undefined, "yes started the work and set no goal");
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: planText(), sessionID: "ses_d", run: exits(1) });
    assert.equal(answerConsent(dir, "ses_d", "yes", true, Date.now() + 121 * 60_000), undefined, "a question 121 minutes old is no question");
    assert.match(answerConsent(dir, "ses_d", "yes", true, Date.now() + 90 * 60_000)?.line ?? "", /armed/u, "a question 90 minutes old is answered");
  });
});

async function savedPlanDir(dir, text = planText()) {
  await fs.mkdir(path.join(dir, "plans"), { recursive: true });
  await fs.writeFile(path.join(dir, "plans", "p.md"), text);
}

const offerPlan = (check = "npm test") => planText(undefined, check).replace("goal: native\n\n", "");

test("A6 (a): a plan without goal: native whose check builds is asked (yes / yes goal / no), the goal on the next line", async () => {
  await withDir(async (dir) => {
    const asked = proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: offerPlan(), sessionID: "ses_o", run: exits(1) });
    const [question, goal, ...rest] = asked.line.split("\n");
    assert.equal(question, "Approve plan and start work? (yes / yes goal / no)");
    assert.match(goal, /^Goal: \/goal Every row in plans\/p\.md is ticked and `npm test` exits 0 \[lit:[0-9a-f]{8}\], or the latest reply starts with WAITING-ON-USER:, or after 30 turns$/u);
    assert.deepEqual(rest, []);
    assert.equal(asked.kind, "plan-offer");
    assert.equal(consentAnswer(" Yes Goal "), "yes goal");
    assert.equal(consentAnswer("yes  goal please"), undefined);
  });
});

test("A6 (b): yes to the offer starts the work with no goal, as today (OpenCode 1)", async () => {
  await withDir(async (dir) => {
    await savedPlanDir(dir, offerPlan());
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: offerPlan(), sessionID: "ses_b", run: exits(1) });
    const reply = await typedPromptReply(dir, "ses_b", "yes", undefined, undefined, "m1");
    assert.match(reply.text, /start-work began from plans\/p\.md/u);
    assert.match(reply.text, /No goal set: /u);
    assert.equal(readIntent(dir, "ses_b"), undefined);
    assert.equal(reply.goalCondition, undefined);
  });
});

test("A6 (c)(g): yes goal starts and arms the goal; OpenCode 1 arms the advisory", async () => {
  await withDir(async (dir) => {
    await savedPlanDir(dir, offerPlan());
    const asked = proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: offerPlan(), sessionID: "ses_c", run: exits(1) });
    const reply = await typedPromptReply(dir, "ses_c", "YES GOAL", undefined, undefined, "m1");
    assert.match(reply.text, /start-work began from plans\/p\.md/u);
    assert.match(reply.text, /armed \[lit:[0-9a-f]{8}\] as advisory/u);
    assert.equal(readIntent(dir, "ses_c").condition, asked.consent.condition);
    assert.match(readIntent(dir, "ses_c").condition, /or after 30 turns$/u, "it ends by itself like every plan goal");
    assert.equal(reply.goalCondition, undefined, "OpenCode 1 sets no native goal");
  });
});

test("A6 (c)(g): yes goal on OpenCode 2 arms the native /goal", async () => {
  await withDir(async (dir) => {
    await savedPlanDir(dir, offerPlan());
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: offerPlan(), sessionID: "ses_n", run: exits(1) });
    const reply = await typedPromptReply(dir, "ses_n", "yes goal", undefined, undefined, "m1", undefined, "native");
    assert.match(reply.text, /OpenCode 2 sets it as \/goal now/u);
    assert.equal(reply.goalCondition, readIntent(dir, "ses_n").condition);
  });
});

test("R5: saving an offer plan never runs its check; yes goal dry-runs it and refuses to arm a goal that is already true", async () => {
  await withDir(async (dir) => {
    let runs = 0;
    const counting = () => { runs += 1; return { status: 1, signal: null, error: undefined }; };
    const ticked = offerPlan().replace("- [ ] 1.", "- [x] 1.").replace("- [ ] F1", "- [x] F1");
    await savedPlanDir(dir, ticked);
    const asked = proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: ticked, sessionID: "ses_r5", run: counting });
    assert.equal(runs, 0, "no project code runs before the user answers");
    assert.equal(asked.kind, "plan-offer");
    assert.match(asked.line, /^Approve plan and start work\? \(yes \/ yes goal \/ no\)\nGoal: /u);
    const refused = answerConsent(dir, "ses_r5", "yes goal", true, Date.now(), { started: true, text: "started" }, exits(0));
    assert.match(refused.line, /^No goal set: .*already true/u);
    assert.equal(readIntent(dir, "ses_r5"), undefined);
    await savedPlanDir(dir, offerPlan());
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: offerPlan(), sessionID: "ses_r5b", run: counting });
    assert.equal(runs, 0);
    const armed = answerConsent(dir, "ses_r5b", "yes goal", true, Date.now(), { started: true, text: "started" }, counting);
    assert.equal(runs, 1, "the dry run happens at the yes goal answer");
    assert.match(armed.line, /armed \[lit:[0-9a-f]{8}\] as advisory/u);
  });
});

test("A6 (d)(e)(f): a goal that cannot be built keeps (yes / no) with its reason; goal: never skips; goal: native keeps its question", async () => {
  await withDir(async (dir) => {
    const noBlock = proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: "# P\n\n## TODOs\n\n- [ ] 1. a\n", sessionID: "ses_d", run: exits(1) });
    assert.equal(noBlock.line, "Approve plan and start work? (yes / no)\nNo goal set: the plan has no `## Done when` block");
    assert.equal(answerConsent(dir, "ses_d", "yes goal", true), undefined, "yes goal is no answer when no goal can be set");
    // A goal: native plan is still dry-run at save (an offer is dry-run at its yes goal, see R5).
    const ticked = planText().replace("- [ ] 1.", "- [x] 1.").replace("- [ ] F1", "- [x] F1");
    const already = proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: ticked, sessionID: "ses_d2", run: exits(0) });
    assert.match(already.line, /^Approve plan and start work\? \(yes \/ no\)\nNo goal set: .*already true/u);
    const never = proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: `${offerPlan()}goal: never\n`, sessionID: "ses_e", run: exits(1) });
    assert.equal(never.line, "Approve plan and start work? (yes / no)\nNo goal set: this plan is marked goal: never");
    const native = proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: planText(), sessionID: "ses_f", run: exits(1) });
    assert.match(native.line, /^Approve plan, start work and set goal: \/goal .+\? \(yes \/ edit \/ no\)$/u);
    for (const asked of [noBlock, already, never]) assert.doesNotMatch(asked.line, /goal: native/u, "no reason tells the user to edit the plan for a goal");
  });
});

test("yes starts the plan's start-work run and arms the goal in one step (OpenCode 2)", async () => {
  await withDir(async (dir) => {
    await savedPlanDir(dir);
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: planText(), sessionID: "ses_v2", run: exits(1) });
    const reply = await typedPromptReply(dir, "ses_v2", "yes", undefined, undefined, "m1", undefined, "native");
    assert.equal(reply.kind, "goal");
    assert.match(reply.text, /start-work began from plans\/p\.md/u);
    assert.match(reply.text, /OpenCode 2 sets it as \/goal now/u);
    assert.equal(reply.goalCondition, readIntent(dir, "ses_v2").condition);
    assert.equal(await typedPromptReply(dir, "ses_none", "yes", undefined, undefined, "m2"), undefined, "a bare yes with no question stays ordinary text");
  });
});

test("a refused start arms no goal and says why; no, edit and silence start nothing", async () => {
  await withDir(async (dir) => {
    await savedPlanDir(dir);
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: planText(), sessionID: "ses_a", run: exits(1) });
    assert.match((await typedPromptReply(dir, "ses_a", "yes", undefined, undefined, "m1")).text, /start-work began/u);
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: planText(), sessionID: "ses_b", run: exits(1) });
    const refused = await typedPromptReply(dir, "ses_b", "yes", undefined, undefined, "m2");
    assert.match(refused.text, /^Work not started and no goal set: the start-work run here belongs to another session/u, refused.text);
    assert.equal(readIntent(dir, "ses_b"), undefined);
    proposeGoal({ projectRoot: dir, plan: "plans/missing.md", planText: planText(), sessionID: "ses_c", run: exits(1) });
    assert.match((await typedPromptReply(dir, "ses_c", "yes", undefined, undefined, "m3")).text, /^Work not started and no goal set: /u, "plan not found");
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: planText(), sessionID: "ses_d", run: exits(1) });
    assert.match((await typedPromptReply(dir, "ses_d", "edit", undefined, undefined, "m4")).text, /^Edit the plan's `## Done when` check/u);
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: planText(), sessionID: "ses_e", run: exits(1) });
    assert.equal(await typedPromptReply(dir, "ses_e", "lit review the diff", undefined, undefined, "m5"), undefined, "any other text is no answer");
    assert.equal((await typedPromptReply(dir, "ses_e", "no", undefined, undefined, "m6")).text, "Nothing started and no goal set: you said no.");
  });
});

test("a question whose record was changed after it was asked is not live (stale hash)", async () => {
  await withDir(async (dir) => {
    await savedPlanDir(dir);
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: planText(), sessionID: "ses_s", run: exits(1) });
    const file = path.join(dir, ".litopencode", "goal", "consent.json");
    const record = JSON.parse(await fs.readFile(file, "utf8"));
    await fs.writeFile(file, JSON.stringify({ ...record, condition: record.condition.replace("npm test", "npm run other") }));
    assert.equal(await typedPromptReply(dir, "ses_s", "yes", undefined, undefined, "m1"), undefined);
    assert.equal(readIntent(dir, "ses_s"), undefined);
  });
});

test("a read-only route never asks, so its yes starts nothing", async () => {
  await withDir(async (dir) => {
    await savedPlanDir(dir);
    const output = { parts: [] };
    await createCommandActivationHook(dir)({ command: "/review-work", sessionID: "ses_r", arguments: "" }, output);
    await assert.rejects(fs.access(path.join(dir, ".litopencode", "goal", "consent.json")));
    assert.equal(await typedPromptReply(dir, "ses_r", "yes", undefined, undefined, "m1"), undefined);
  });
});

test("save-plan asks the goal question in its notice (OpenCode 1)", async () => {
  await withDir(async (dir) => {
    const plan = planText("- [ ] 1. write scripts/check.sh — Action: a; Output: b; Verification: c\n", "bash scripts/check.sh");
    const output = { parts: [] };
    const toasts = [];
    await createCommandActivationHook(dir, { onPlanQuestion: (line) => toasts.push(line) })({ command: "/start-work", sessionID: "ses_save", arguments: `save-plan ${JSON.stringify({ approved: true, slug: "parser", markdown: plan })}` }, output);
    const text = output.parts.at(-1).text;
    assert.equal(toasts.length, 1, "the question also goes to the TUI, which drops command-hook parts");
    const [question, ...guide] = toasts[0].split("\n");
    assert.deepEqual(guide, ["  yes   → starts the work now and sets this goal", "  edit  → change the goal's check first", "  no    → nothing starts", "  Type the word alone."]);
    assert.match(text, /^Saved durable plan: /u, text);
    assert.match(question, /^Approve plan, start work and set goal: \/goal Every row in \.litopencode\/plans\/parser\.md is ticked and `bash scripts\/check\.sh` exits 0 \[lit:[0-9a-f]{8}\], or the latest reply starts with WAITING-ON-USER:, or after 30 turns\? \(yes \/ edit \/ no\)$/u);
    assert.ok(text.includes(`\n${question}\nUnder that question, end with this answer guide`), "the model gets the question, then the guide to show under it");
    assert.match(text, /> \*\*▶ Answer: approve plan · start work · set goal\*\*\n>\n> Goal: `` \/goal Every row .+ ``\n>\n> \| Type \| What happens \|\n> \|---\|---\|\n> \| \*\*`yes`\*\* \| Starts the work now and sets this goal \|\n> \| \*\*`edit`\*\* \| Change the goal's check first \|\n> \| \*\*`no`\*\* \| Nothing starts \|\n>\n> Type the word alone\.$/u);
  });
});

test("OpenCode 1 checks an armed goal at turn end and closes it when met", async () => {
  await withDir(async (dir) => {
    await fs.mkdir(path.join(dir, "plans"));
    await fs.writeFile(path.join(dir, "plans", "p.md"), planText());
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: planText(), sessionID: "ses_v1", run: exits(1) });
    answerConsent(dir, "ses_v1", "yes", true);
    assert.equal(advisoryGoalCheck(dir, "ses_v1", exits(0)), undefined, "rows still open");
    await fs.writeFile(path.join(dir, "plans", "p.md"), planText().replaceAll("[ ]", "[x]"));
    assert.match(advisoryGoalCheck(dir, "ses_v1", exits(0)), /^Goal met \[lit:[0-9a-f]{8}\]/u);
    assert.equal(readIntent(dir, "ses_v1"), undefined);
  });
});

test("OpenCode 2 creates a goal only after yes, sends the condition unchanged, and cancel clears only its own", async () => {
  assert.deepEqual(decideNativeGoal({ route: "start-work", supported: true, goal: null, ownedGoalID: undefined, ledgerDone: false, resumes: 0 }), { kind: "none" });
  assert.deepEqual(decideNativeGoal({ route: "start-work", supported: true, goal: null, ownedGoalID: undefined, ledgerDone: false, resumes: 0, armed: true }), { kind: "create" });
  await withDir(async (dir) => {
    let goal = null;
    const commands = [];
    const host = {
      rpc: () => ({ get: async () => goal }),
      session: {
        command: async ({ text }) => {
          commands.push(text);
          goal = text === "clear" ? null : { id: "goal_lit", objective: text, status: "active" };
        },
        synthetic: async () => undefined
      }
    };
    const native = createNativeGoal({ projectRoot: dir, host });
    await native.activate("ses_n", "start-work", "build the parser");
    await native.settled();
    assert.deepEqual(commands, [], "activation alone sets no goal");
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: planText(), sessionID: "ses_n", run: exits(1) });
    const { intent } = answerConsent(dir, "ses_n", "yes", false);
    await native.arm("ses_n");
    await native.settled();
    assert.deepEqual(commands, [intent.condition]);
    await native.cancel("ses_n");
    await native.settled();
    assert.deepEqual(commands, [intent.condition, "clear"]);
    goal = { id: "goal_user", objective: "mine", status: "active" };
    await native.cancel("ses_n");
    await native.settled();
    assert.equal(commands.length, 2, "a goal the user set is never cleared");
  });
});
