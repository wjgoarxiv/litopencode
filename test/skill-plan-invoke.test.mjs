// Real invocation of planned companions: a `lit` plan carries the working core of each cored companion and asks
// for one decision line (`Skills: <id> use | <id> skip: <reason>`); the turn-end check counts that line as
// settled; and the first file change of an undecided plan runs as usual with one reminder appended to its
// result. Nothing here ever refuses a call. Plain prompts gain nothing.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { skillPlanOf } from "../src/activation-routing.ts";
import { coreMaxBytes, coresFor, coresMaxBytes, skillCores } from "../src/skill-cores.ts";
import { changesFiles, createSkillPlanCheck, decidedSkills } from "../src/skill-plan-check.ts";
import { createLitOpenCodePlugin } from "../src/server.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { createFakeV2Context } from "../test-support/opencode-v2-fake.mjs";

const forced = "lit +debug +refactor the invoice total is wrong, fix it";

describe("skill cores", () => {
  test("each core stays within its limit and the inlined set within the total", () => {
    for (const [id, core] of Object.entries(skillCores)) assert.ok(Buffer.byteLength(core) <= coreMaxBytes, `${id} core is too long`);
    const all = coresFor(Object.keys(skillCores));
    assert.ok(Buffer.byteLength(all.join("\n")) <= coresMaxBytes);
    assert.ok(all.length >= 2);
    assert.deepEqual(Object.keys(skillCores).sort(), ["debugging", "lit-crucible", "lit-humanizer", "litresearch", "refactor", "review-work", "structural-search"]);
  });

  test("cores are factual steps without imperative system framing", () => {
    for (const core of Object.values(skillCores)) assert.doesNotMatch(core, /\b(MUST|ALWAYS|NEVER|IMPORTANT|SYSTEM)\b/u);
  });
});

describe("plan block", () => {
  test("a cored companion brings its core and the decision line; review-work rides along undecided", () => {
    const plan = skillPlanOf("lit-loop", forced);
    assert.ok(plan);
    assert.match(plan.text, /Core of debugging:\n1\. Find the smallest command/u);
    assert.match(plan.text, /Core of refactor:/u);
    assert.match(plan.text, /Before the first file change, write one line `Skills: debugging use \| refactor use`/u);
    assert.deepEqual(plan.decide, ["debugging", "refactor"]);
    const review = skillPlanOf("lit-loop", "lit +review +debug fix the parser");
    assert.match(review.text, /Core of review-work:/u);
    assert.deepEqual(review.decide, ["debugging"]);
  });

  test("a design ask brings lit-crucible's core; a read-only primary and a plan without cored companions get none", () => {
    const design = skillPlanOf("lit-loop", "lit redesign the storage architecture and migrate the old records");
    assert.match(design.text, /Core of lit-crucible:/u);
    assert.deepEqual(design.decide, ["lit-crucible"]);
    const readOnly = skillPlanOf("review-work", "lit review +research the diff");
    assert.doesNotMatch(readOnly?.text ?? "", /Core of /u);
    const deck = skillPlanOf("lit-loop", "lit +pptx +docx make the quarterly deck and report");
    assert.doesNotMatch(deck.text, /Core of |Before the first file change|Skills: [a-z]/u);
    assert.deepEqual(deck.decide, []);
  });
});

describe("decision line", () => {
  test("reads use and skip entries, with or without a plugin prefix or markdown", () => {
    assert.deepEqual(decidedSkills("Skills: debugging use | litopencode:refactor skip: nothing to restructure"), ["debugging", "refactor"]);
    assert.deepEqual(decidedSkills("Looking first.\n**Skills:** `debugging use`"), ["debugging"]);
    assert.deepEqual(decidedSkills("These skills: debugging might help"), []);
  });

  test("the turn-end check counts a `Skills: <id> use` line as settled", () => {
    const check = createSkillPlanCheck();
    check.plan("s", ["debugging", "refactor"], ["debugging", "refactor"]);
    check.text("s", "Skills: debugging use | refactor skip: one-line fix");
    assert.equal(check.turnEnd("s", { runActive: false }), undefined);
  });
});

describe("first-write reminder", () => {
  const write = ["write", { filePath: "x.py", content: "x = 1\n" }];

  test("the first undecided change gets a reminder naming the skills; it is quiet after a decision line", () => {
    const check = createSkillPlanCheck();
    check.plan("s", ["debugging", "refactor"], ["debugging", "refactor"]);
    const note = check.fileChange("s", ...write);
    assert.match(note, /went through/u);
    assert.match(note, /`Skills: debugging use \| refactor use`/u);
    const decided = createSkillPlanCheck();
    decided.plan("s", ["debugging"], ["debugging"]);
    decided.text("s", "Skills: debugging use");
    assert.equal(decided.fileChange("s", ...write), undefined);
  });

  test("a skill-tool load or a SKIP line also settles it, and the reminder names only what is open", () => {
    const check = createSkillPlanCheck();
    check.plan("s", ["debugging", "refactor"], ["debugging", "refactor"]);
    check.loaded("s", { name: "debugging" }, "# Debugging\nthe full skill");
    assert.doesNotMatch(check.fileChange("s", ...write), /debugging/u);
    const skipped = createSkillPlanCheck();
    skipped.plan("s", ["debugging"], ["debugging"]);
    skipped.text("s", "SKIP debugging: the cause is known");
    assert.equal(skipped.fileChange("s", ...write), undefined);
  });

  test("once per plan, and a new plan arms it again", () => {
    const check = createSkillPlanCheck();
    check.plan("s", ["debugging"], ["debugging"]);
    assert.deepEqual([check.fileChange("s", ...write) !== undefined, check.fileChange("s", ...write), check.fileChange("s", "edit", {})], [true, undefined, undefined]);
    check.plan("s", ["debugging"], ["debugging"]);
    assert.ok(check.fileChange("s", ...write));
  });

  test("reads, searches and read-only shell calls never count; sed -i, redirects, mv and rm do", () => {
    for (const [tool, args] of [["read", { filePath: "x" }], ["grep", { pattern: "x" }], ["glob", { pattern: "*" }], ["bash", { command: "npm test 2>&1" }], ["bash", { command: "git status > /dev/null" }], ["skill", { name: "debugging" }]]) {
      assert.equal(changesFiles(tool, args), false, `${tool} ${JSON.stringify(args)}`);
    }
    for (const command of ["sed -i 's/a/b/' x.py", "echo hi > notes.txt", "mv a b", "rm -f old.py", "cat x | tee y"]) assert.equal(changesFiles("bash", { command }), true, command);
    for (const tool of ["write", "edit", "multiedit", "patch", "apply_patch"]) assert.equal(changesFiles(tool, {}), true, tool);
    const check = createSkillPlanCheck();
    check.plan("s", ["debugging"], ["debugging"]);
    assert.equal(check.fileChange("s", "read", { filePath: "x" }), undefined);
    assert.ok(check.fileChange("s", "bash", { command: "sed -i 's/a/b/' x.py" }));
  });

  test("quoted `>` in a read-only command is not a write", () => {
    for (const command of ['grep -rn "=>" src', 'git log --format="%h -> %s"', "grep -n '>' x.py"]) assert.equal(changesFiles("bash", { command }), false, command);
    assert.equal(changesFiles("bash", { command: 'echo "x" > out.txt' }), true);
  });

  test("a coreless companion gets no reminder, and a `Skills: … use` line does not settle it at turn end", () => {
    const check = createSkillPlanCheck();
    check.plan("s", ["lit-pptx", "debugging", "review-work"], ["debugging"]);
    check.text("s", "Skills: lit-pptx use | review-work use");
    const note = check.fileChange("s", ...write);
    assert.match(note, /debugging/u);
    assert.doesNotMatch(note, /lit-pptx|review-work/u, "the reminder lists only cored, unsettled ids");
    const quiet = createSkillPlanCheck();
    quiet.plan("s", ["lit-pptx"], []);
    quiet.text("s", "Skills: lit-pptx use");
    assert.equal(quiet.fileChange("s", ...write), undefined, "no cored id open, no reminder");
    const nudge = quiet.turnEnd("s", { runActive: false }) ?? "";
    assert.match(nudge, /lit-pptx/u, "`use` does not settle a coreless companion");
    const skipped = createSkillPlanCheck();
    skipped.plan("s", ["lit-pptx"], []);
    skipped.text("s", "Skills: lit-pptx skip: the user wants Markdown");
    assert.equal(skipped.turnEnd("s", { runActive: false }), undefined, "a skip settles any companion");
  });

  test("after the reminder, the turn end asks for no cored companion, only for one that must be loaded", () => {
    const check = createSkillPlanCheck();
    check.plan("s", ["debugging"], ["debugging"]);
    assert.ok(check.fileChange("s", ...write));
    assert.equal(check.turnEnd("s", { runActive: false }), undefined, "its core was in the plan and the reminder named it");
    check.plan("s", ["debugging", "lit-pptx"], ["debugging"]);
    check.fileChange("s", ...write);
    const nudge = check.turnEnd("s", { runActive: false }) ?? "";
    assert.match(nudge, /lit-pptx/u);
    assert.doesNotMatch(nudge, /debugging/u);
  });

  test("a plain prompt after a nudged turn gets no first-write reminder from the stale plan", () => {
    const check = createSkillPlanCheck();
    check.plan("s", ["debugging"], ["debugging"]);
    assert.ok(check.turnEnd("s", { runActive: false }), "the lit turn ends with its one nudge");
    assert.equal(check.fileChange("s", ...write), undefined, "the plan's turn ended; the first edit of the next turn is not reminded");
    assert.equal(check.turnEnd("s", { runActive: false }), undefined);
    assert.equal(check.fileChange("s", ...write), undefined);
  });

  test("a plan without cored companions and a session without a plan stay quiet", () => {
    const check = createSkillPlanCheck();
    check.plan("s", ["lit-pptx"], []);
    assert.equal(check.fileChange("s", ...write), undefined);
    assert.equal(check.fileChange("none", ...write), undefined);
  });
});

async function withEnv(fn) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-skill-invoke-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
  try {
    await fn(dir);
  } finally {
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("v1 hooks: the plan carries the cores; a write runs and its result gets the reminder once; plain prompts gain nothing", async () => {
  await withEnv(async (dir) => {
    const client = {
      session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async () => ({ data: {} }) },
      tui: { showToast: async () => ({ data: true }) }
    };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    try {
      const send = async (sessionID, text) => {
        const output = { message: { id: `m_${sessionID}`, sessionID, role: "user" }, parts: [{ id: `p_${sessionID}`, sessionID, messageID: `m_${sessionID}`, type: "text", text }] };
        await hooks["chat.message"]({ sessionID, messageID: `m_${sessionID}`, agent: "build" }, output);
        return output.parts.slice(1).map((part) => part.text).join("\n");
      };
      const lit = await send("ses_a", forced);
      assert.match(lit, /Core of debugging:/u);
      assert.match(lit, /Skills: debugging use/u);
      const plain = await send("ses_b", "the invoice total is wrong, debug it");
      assert.doesNotMatch(plain, /Core of |Skills: /u);
      const writeOnce = async () => {
        const output = { title: "", output: "Wrote file successfully.", metadata: {} };
        await hooks["tool.execute.after"]({ tool: "write", sessionID: "ses_a", callID: "c1", args: { filePath: path.join(dir, "x.py"), content: "x = 1\n" } }, output);
        return output.output;
      };
      const first = await writeOnce();
      assert.match(first, /^Wrote file successfully\./u, "the call's own result stays first");
      assert.match(first, /`Skills: debugging use \| refactor use`/u);
      assert.doesNotMatch(await writeOnce(), /Skills: /u, "once per plan");
    } finally {
      await hooks.dispose();
    }
  });
});

test("v2 hooks: execute.after appends the reminder to a completed write once and leaves reads alone", async () => {
  await withEnv(async (dir) => {
    const fake = createFakeV2Context({ directory: dir, sessions: { ses_root: { id: "ses_root" } } });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    try {
      await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "msg_1", prompt: { text: forced }, delivery: "queue" });
      const call = (tool, input) => ({ tool, sessionID: "ses_root", agent: "lit-loop", messageID: "msg_1", id: `call_${tool}`, input, status: "completed", result: { content: "ok", metadata: {} } });
      const read = call("read", { path: "x.py" });
      await fake.run("tool", "execute.after", read);
      assert.equal(read.result.content, "ok");
      const write = call("write", { path: "x.py", content: "x = 1\n" });
      await fake.run("tool", "execute.after", write);
      assert.match(write.result.content, /^ok\n\nLitOpenCode skill plan: this first file change went through/u);
      const again = call("write", { path: "y.py", content: "y = 1\n" });
      await fake.run("tool", "execute.after", again);
      assert.equal(again.result.content, "ok");
    } finally {
      await cleanup();
    }
  });
});
