// A plan lit-plan shows is saved as a draft at the turn end. A bare /start-work, a typed start-work and go start
// that plan, on both hosts, with no JSON save in between.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { test } from "node:test";
import { litOpenCodeDefaultAgents } from "../src/agents/defaults.ts";
import { promptForChatActivationMode } from "../src/activation-routing.ts";
import { createBoundedAuthorityLifecycle } from "../src/bounded-authority.ts";
import { findLitOpenCodeCommand } from "../src/commands.ts";
import { persistApprovedPlan } from "../src/durable-plan.ts";
import { liveConsent, readIntent } from "../src/goal-pipeline.ts";
import { createRuntimePaths } from "../src/state.ts";
import { createPlanNotice } from "../src/plan-notice.ts";
import { createPlanDraftSaver } from "../src/plan-draft-save.ts";
import { createLitOpenCodePlugin } from "../src/server.ts";
import { startTypedWork } from "../src/start-work-typed.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { pinAsk } from "../test-support/ask-config-home.mjs";
import { createFakeV2Context, until } from "../test-support/opencode-v2-fake.mjs";

const planOf = (title) => `# ${title}\n\n## TODOs\n\n- [ ] 1. First step of ${title}\n- [ ] 2. Second step\n\n## Final verification\n\n- [ ] F1. Test\n\nApprove this plan?`;
const today = () => new Date().toISOString().slice(0, 10);
const draftPath = (slug) => path.join(".litopencode", "plans", "drafts", `${today()}-${slug}.md`);
const runPath = (slug) => path.join(".litopencode", "plans", `${today()}-${slug}.md`);
const wait = () => new Promise((resolve) => setTimeout(resolve, 15));

async function project(run, pin = (dir) => path.join(dir, "xdg")) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-draft-start-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = pin(dir);
  try {
    await run(dir);
  } finally {
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function draft(dir, title, sessionID = "ses_a") {
  await wait();
  const saver = createPlanDraftSaver({ projectRoot: dir });
  saver.text(sessionID, planOf(title));
  const saved = await saver.turnEnd(sessionID, "lit-plan");
  assert.equal(saved.kind, "saved");
  await wait();
  return saved;
}

const save = (dir, slug) => persistApprovedPlan(dir, { schemaVersion: 1, requestId: `req-${slug}`, revision: 1, slug, approved: true, markdown: planOf(slug) });
const state = (dir) => createBoundedAuthorityLifecycle(dir).read();
const planOfRun = async (dir) => path.relative(dir, (await state(dir)).plan.path);

async function endRun(dir) {
  const run = await state(dir);
  await createBoundedAuthorityLifecycle(dir).userCancel({ schemaVersion: 3, requestId: `cancel-${run.workId}`, sessionID: run.sessionID, trustedUser: true });
}

async function withV1(dir, run) {
  const toasts = [];
  const prompts = [];
  const client = {
    session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async (request) => { prompts.push(request); return { data: {} }; }, status: async () => ({ data: {} }) },
    config: { providers: async () => ({ data: { providers: [] } }) },
    tui: { showToast: async (request) => { toasts.push(request.body.message); return { data: true }; } }
  };
  const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
  let turn = 0;
  const chat = async (text, agent = "lit-plan", sessionID = "ses_a") => {
    const messageID = `m${(turn += 1)}`;
    const output = { message: { id: messageID, sessionID, role: "user", agent }, parts: [{ id: `p${turn}`, sessionID, messageID, type: "text", text }] };
    await hooks["chat.message"]({ sessionID, messageID, agent }, output);
    return { agent: output.message.agent, text: output.parts.slice(1).map((part) => part.text).join("\n") };
  };
  const reply = async (text, sessionID = "ses_a") => {
    await hooks["experimental.text.complete"]({ sessionID, messageID: "r1", partID: "t1" }, { text });
    await hooks.event({ event: { type: "session.idle", properties: { sessionID } } });
  };
  const command = async (argumentsText = "", sessionID = "ses_a", name = "start-work") => {
    const output = { parts: [] };
    await hooks["command.execute.before"]({ command: name, sessionID, arguments: argumentsText }, output);
    return output.parts.map((part) => part.text).join("\n");
  };
  const tool = async (name, args, sessionID = "ses_a") => hooks["tool.execute.after"]({ tool: name, sessionID, callID: "c", args }, { title: "", output: "ok", metadata: {} });
  try {
    await run({ chat, reply, command, tool, toasts, prompts, hooks });
  } finally {
    await hooks.dispose();
  }
}

async function withV2(dir, run, agent = "lit-plan") {
  const sessions = { ses_a: { id: "ses_a", agent } };
  const fake = createFakeV2Context({ directory: dir, sessions });
  const cleanup = await setupLitOpenCodeServer(fake.context);
  let turn = 0;
  const prompt = (text) => fake.run("session", "prompt", { sessionID: "ses_a", messageID: `m${(turn += 1)}`, prompt: { text }, delivery: "queue" });
  const context = async () => {
    const event = { sessionID: "ses_a", agent: "lit-implement", model: { providerID: "openai", id: "gpt-test" }, system: [], messages: [], options: {}, tools: {} };
    await fake.run("session", "context", event);
    return event.system.map((part) => part.text).join("\n");
  };
  try {
    await run({ prompt, context, fake, sessions });
  } finally {
    await cleanup();
  }
}

test("a bare start-work runs this session's draft from .litopencode/plans and names that file", async () => {
  await project(async (dir) => {
    const saved = await draft(dir, "Fix add");
    assert.equal(saved.relativePath, draftPath("fix-add"));
    assert.match(saved.text, /Type \/start-work or yes to approve and start it/u);
    assert.doesNotMatch(saved.text, /save-plan/u);
    const started = await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.equal(started.started, true, started.text);
    assert.ok(started.text.includes(`Plan to work: ${runPath("fix-add")}`), started.text);
    assert.equal(await planOfRun(dir), runPath("fix-add"));
    assert.equal(fs.existsSync(path.join(dir, draftPath("fix-add"))), false, "one copy of the plan");
    assert.equal(fs.readFileSync(path.join(dir, runPath("fix-add")), "utf8"), `${planOf("Fix add")}\n`);
  });
});

test("save-plan retires the draft it came from, so a finished plan is not run again; another plan's draft stays", async () => {
  await project(async (dir) => {
    const argument = (slug, title) => `save-plan ${JSON.stringify({ schemaVersion: 1, requestId: `req-${slug}`, slug, approved: true, markdown: planOf(title) })}`;
    await draft(dir, "Fix add");
    await withV1(dir, async ({ command }) => {
      await command(argument("other-work", "Other work"));
      assert.equal(fs.existsSync(path.join(dir, draftPath("fix-add"))), true, "a save of other work leaves the draft");
      fs.rmSync(path.join(dir, ".litopencode", "plans", "other-work.md"));
      const saved = await command(argument("adder", "Fix add"));
      assert.match(saved, /adder\.md/u);
    });
    assert.equal(fs.existsSync(path.join(dir, draftPath("fix-add"))), false);
    assert.equal(fs.readFileSync(path.join(dir, `${draftPath("fix-add")}.old-1`), "utf8"), `${planOf("Fix add")}\n`, "the draft is kept, not deleted");
    const started = await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.ok(started.text.includes(path.join(".litopencode", "plans", "adder.md")), started.text);
    const file = path.join(dir, ".litopencode", "plans", "adder.md");
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll("- [ ]", "- [x]"));
    await endRun(dir);
    assert.equal((await startTypedWork({ projectRoot: dir, sessionID: "ses_a" })).started, false, "nothing is left to run");
  });
});

test("OpenCode 2: save-plan retires the draft it came from", async () => {
  await project(async (dir) => {
    await draft(dir, "Fix add");
    await withV2(dir, async ({ prompt }) => {
      await prompt(`/start-work save-plan ${JSON.stringify({ schemaVersion: 1, requestId: "req-adder", slug: "adder", approved: true, markdown: planOf("Fix add") })}`);
    });
    assert.equal(fs.existsSync(path.join(dir, ".litopencode", "plans", "adder.md")), true);
    assert.deepEqual(drafts(dir), [`${path.basename(draftPath("fix-add"))}.old-1`]);
  });
});

test("the newer of this session's draft and the newest saved plan starts", async () => {
  await project(async (dir) => {
    await save(dir, "old-plan");
    await draft(dir, "New plan");
    await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.equal(await planOfRun(dir), runPath("new-plan"));
  });
  await project(async (dir) => {
    await draft(dir, "Old draft");
    await save(dir, "saved-later");
    await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.equal(await planOfRun(dir), path.join(".litopencode", "plans", "saved-later.md"));
  });
});

test("a replaced draft of the same session is no choice, in this session or in a new one", async () => {
  for (const sessionID of ["ses_a", "ses_new"]) {
    await project(async (dir) => {
      await draft(dir, "First try");
      await draft(dir, "Second try");
      const started = await startTypedWork({ projectRoot: dir, sessionID });
      assert.equal(started.started, true, started.text);
      assert.equal(await planOfRun(dir), runPath("second-try"));
    });
  }
});

test("a draft of another session: started alone and named, asked about among several, never instead of a saved plan", async () => {
  await project(async (dir) => {
    await draft(dir, "Theirs", "ses_b");
    const started = await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.ok(started.text.includes(runPath("theirs")));
  });
  await project(async (dir) => {
    await draft(dir, "Theirs", "ses_b");
    fs.mkdirSync(path.join(dir, "plans"));
    fs.writeFileSync(path.join(dir, "plans", "one.md"), planOf("One"));
    const asked = await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.equal(asked.started, false);
    assert.notEqual(asked.quiet, true);
    assert.ok(asked.text.includes(path.join("plans", "one.md")) && asked.text.includes(draftPath("theirs")), asked.text);
  });
  await project(async (dir) => {
    await save(dir, "saved");
    await draft(dir, "Theirs", "ses_b");
    const started = await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.equal(await planOfRun(dir), path.join(".litopencode", "plans", "saved.md"));
    assert.ok(started.text.includes(`/start-work ${draftPath("theirs")}`), "the newer draft is named, not started");
  });
});

test("a start after some rows are ticked resumes the same plan: drafted or saved, run open or ended", async () => {
  const tick = (dir, plan) => {
    const file = path.join(dir, plan);
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("- [ ] 1.", "- [x] 1.").replace("- [ ] 2.", "- [x] 2."));
  };
  await project(async (dir) => {
    await save(dir, "older");
    await draft(dir, "Fix add");
    await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    tick(dir, runPath("fix-add"));
    const open = await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.equal(open.resumed, true);
    assert.ok(open.text.includes(`Plan to work: ${runPath("fix-add")}`), open.text);
    await endRun(dir);
    assert.equal((await startTypedWork({ projectRoot: dir, sessionID: "ses_a" })).started, true);
    assert.equal(await planOfRun(dir), runPath("fix-add"));
    await endRun(dir);
    const byDraftName = await startTypedWork({ projectRoot: dir, sessionID: "ses_a", plan: draftPath("fix-add") });
    assert.equal(byDraftName.started, true, "the name in the draft notice still works");
    assert.equal(await planOfRun(dir), runPath("fix-add"));
  });
  await project(async (dir) => {
    await save(dir, "older");
    await wait();
    await save(dir, "newer");
    const newer = path.join(".litopencode", "plans", "newer.md");
    await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.equal(await planOfRun(dir), newer);
    tick(dir, newer);
    await endRun(dir);
    await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.equal(await planOfRun(dir), newer, "an older untouched saved plan does not start instead");
  });
});

test("a newer draft never replaces the run that is still open; the reply names the way on", async () => {
  await project(async (dir) => {
    await draft(dir, "Running");
    await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    await draft(dir, "Next one");
    const held = await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.equal(held.started, false);
    assert.match(held.text, /lit cancel/u);
    assert.equal(await planOfRun(dir), runPath("running"));
    await endRun(dir);
    await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.equal(await planOfRun(dir), runPath("next-one"));
  });
});

test("a run left open after its last row does not hold back the next plan, in its own session or another", async () => {
  for (const next of ["ses_a", "ses_b"]) {
    await project(async (dir) => {
      await draft(dir, "First one");
      await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
      const file = path.join(dir, runPath("first-one"));
      fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll("- [ ]", "- [x]"));
      assert.equal((await startTypedWork({ projectRoot: dir, sessionID: "ses_a" })).resumed, true, "with no other plan the run goes on to its close");
      await draft(dir, "Next one", next);
      const started = await startTypedWork({ projectRoot: dir, sessionID: next });
      assert.equal(started.started, true, started.text);
      assert.equal(await planOfRun(dir), runPath("next-one"));
    });
  }
});

test("a finished plan with a parked step still holds the workspace", async () => {
  await project(async (dir) => {
    await draft(dir, "First one");
    await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    const file = path.join(dir, runPath("first-one"));
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll("- [ ]", "- [x]"));
    const parking = path.join(dir, ".litopencode", "litgoal", "lit-loop", "autopilot.json");
    fs.writeFileSync(parking, JSON.stringify({ ...JSON.parse(fs.readFileSync(parking, "utf8")), parked: [{ id: "p1" }] }));
    await draft(dir, "Next one");
    assert.equal((await startTypedWork({ projectRoot: dir, sessionID: "ses_a" })).started, false);
  });
});

test("OpenCode 1: lit-plan reply, restart, then /start-work starts the draft without the text of an older saved plan", async () => {
  await project(async (dir) => {
    await save(dir, "older");
    await wait();
    await withV1(dir, async ({ chat, reply, toasts }) => {
      await chat("plan the fix");
      await reply(planOf("Fix add"));
      assert.ok(toasts.some((text) => /Type \/start-work/u.test(text)), JSON.stringify(toasts));
    });
    await withV1(dir, async ({ command }) => {
      const text = await command();
      assert.ok(text.includes(`start-work began from ${runPath("fix-add")}`), text.slice(0, 400));
      assert.doesNotMatch(text, /<durable-plan>/u);
      assert.doesNotMatch(text, /save-plan <JSON>/u);
    });
  });
});

for (const word of ["start-work", "go", "yes"]) {
  test(`OpenCode 1: a typed ${word} in lit-plan starts the draft and hands the turn to lit-implement`, async () => {
    await project(async (dir) => {
      await withV1(dir, async ({ chat, reply }) => {
        await chat("plan the fix");
        await reply(planOf("Fix add"));
        const started = await chat(word);
        assert.ok(started.text.includes(`start-work began from ${runPath("fix-add")}`), started.text.slice(0, 400));
        assert.doesNotMatch(started.text, /BLOCKED: Natural-language/u);
        assert.equal(started.agent, "lit-implement");
        await reply(planOf("Echo of the plan"));
        assert.equal(fs.existsSync(path.join(dir, draftPath("echo-of-the-plan"))), false, "the run's reply is no new draft");
      });
    });
  });

  test(`OpenCode 2: a typed ${word} in lit-plan starts the draft and switches the session to lit-implement`, async () => {
    await project(async (dir) => {
      await draft(dir, "Fix add");
      await withV2(dir, async ({ prompt, context, sessions }) => {
        await prompt(word);
        assert.equal(await planOfRun(dir), runPath("fix-add"));
        assert.equal(sessions.ses_a.agent, "lit-implement");
        assert.ok((await context()).includes(`start-work began from ${runPath("fix-add")}`));
      });
    });
  });
}

test("OpenCode 1: a second typed start in the same session still names the plan", async () => {
  await project(async (dir) => {
    await withV1(dir, async ({ chat, reply }) => {
      await chat("plan the fix");
      await reply(planOf("Fix add"));
      await chat("start-work");
      const again = await chat("start-work", "lit-implement");
      assert.ok(again.text.includes(`Plan to work: ${runPath("fix-add")}`), again.text.slice(0, 400));
    });
  });
});

test("OpenCode 2: /start-work starts the draft from its alias file, as one-shot text and as a plugin command", async () => {
  const body = findLitOpenCodeCommand("start-work").activationText;
  for (const text of [body, "/start-work"]) {
    await project(async (dir) => {
      await draft(dir, "Fix add");
      await withV2(dir, async ({ prompt, context }) => {
        await prompt(text);
        assert.equal(await planOfRun(dir), runPath("fix-add"));
        assert.ok((await context()).includes(`Plan to work: ${runPath("fix-add")}`));
      }, "lit-implement");
    });
  }
  await project(async (dir) => {
    await draft(dir, "Fix add");
    await withV2(dir, async ({ context, fake }) => {
      const command = fake.applyCommands().commands.find((entry) => entry.name === "start-work");
      await command.execute({ sessionID: "ses_a", prompt: { text: "" }, delivery: "queue" });
      const sent = fake.prompts.at(-1);
      await fake.run("session", "prompt", { sessionID: "ses_a", messageID: "m9", prompt: { text: sent.text }, metadata: sent.metadata, delivery: "queue" });
      assert.equal(await planOfRun(dir), runPath("fix-add"));
      assert.ok((await context()).includes(`Plan to work: ${runPath("fix-add")}`));
    });
  });
});

test("the run may tick its plan file, in ask mode and in zero-touch", async () => {
  for (const pin of [(dir) => path.join(dir, "xdg"), (dir) => pinAsk(path.join(dir, "xdg"))]) {
    await project(async (dir) => {
      await withV1(dir, async ({ chat, reply, command, hooks, prompts }) => {
        await chat("plan the fix");
        await reply(planOf("Fix add"));
        await command();
        await chat("continue", "lit-implement");
        const file = path.join(dir, runPath("fix-add"));
        await hooks["tool.execute.before"]({ tool: "edit", sessionID: "ses_a", callID: "c1" }, { args: { filePath: file, oldString: "- [ ] 1.", newString: "- [x] 1." } });
        fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("- [ ] 1.", "- [x] 1."));
        await reply("Row 1 is done.");
        await until(() => prompts.length > 0);
        const sent = prompts.at(-1).body.parts[0].text;
        assert.match(sent, /Continue the start-work run/u);
        assert.match(sent, /Second step/u, "the continuation names the next open row of the moved file");
        assert.equal((await state(dir)).parkedBoundaries.length, 0);
      });
    }, pin);
  }
});

test("OpenCode 2: a lit-plan reply at the turn end leaves the notice, and yes after a restart starts it", async () => {
  await project(async (dir) => {
    await withV2(dir, async ({ fake }) => {
      fake.emit({ type: "session.text.ended", data: { sessionID: "ses_a", assistantMessageID: "r1", text: planOf("Fix add") } });
      fake.emit({ type: "session.execution.succeeded", data: { sessionID: "ses_a" } });
      const notices = path.join(dir, ".litopencode", "notices.jsonl");
      await until(() => fs.existsSync(notices) && /Type \/start-work or yes/u.test(fs.readFileSync(notices, "utf8")));
    });
    await withV2(dir, async ({ prompt, sessions }) => {
      await prompt("yes");
      assert.equal(await planOfRun(dir), runPath("fix-add"));
      assert.equal(sessions.ses_a.agent, "lit-implement");
    });
  });
});

test("a yes starts the plan just shown; after another reply, in another session or as part of a sentence it starts nothing", async () => {
  await project(async (dir) => {
    await withV1(dir, async ({ chat, reply }) => {
      await chat("plan the fix");
      await reply(planOf("Fix add"));
      for (const [text, sessionID] of [["yes", "ses_b"], ["yes please", "ses_a"]]) assert.doesNotMatch((await chat(text, "lit-plan", sessionID)).text, /start-work began/u, text);
      await reply("Q1. Should the fix cover floats?");
      assert.doesNotMatch((await chat("yes")).text, /start-work began/u, "that yes answers the question just asked");
      await assert.rejects(() => state(dir));
    });
  });
});

test("the draft question names the goal words, runs no project check, and only they set a goal", async () => {
  const withCheck = (line) => `${planOf("Fix add")}\n${line}\n## Done when\n\n- check: \`node check.mjs\`\n`;
  for (const [line, words, hint] of [["", "yes", /`yes goal` also sets the goal: \/goal /u], ["", "yes goal", /`yes goal` also/u], ["goal: native\n", "yes", /`yes` also sets the goal/u]]) {
    await project(async (dir) => {
      fs.writeFileSync(path.join(dir, "check.mjs"), 'import fs from "node:fs"; fs.writeFileSync("ran", ""); process.exit(1);\n');
      await withV1(dir, async ({ chat, reply, toasts }) => {
        await chat("plan the fix");
        await reply(withCheck(line));
        assert.ok(toasts.some((text) => hint.test(text)), JSON.stringify(toasts));
        assert.equal(fs.existsSync(path.join(dir, "ran")), false, "no check runs before the yes");
        assert.match((await chat(words)).text, /start-work began/u);
        const intent = readIntent(dir, "ses_a");
        assert.equal(intent !== undefined, words === "yes goal" || line !== "", `${line}${words}`);
        if (intent !== undefined) assert.equal(intent.plan, runPath("fix-add"));
      });
    });
  }
});

test("a typed start settles the open plan question, so a later yes is not an answer to it", async () => {
  await project(async (dir) => {
    await draft(dir, "Fix add");
    assert.notEqual(liveConsent(dir, "ses_a"), undefined);
    await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.equal(liveConsent(dir, "ses_a"), undefined);
  });
});

test("the first turn names the newer draft instead of an older saved plan", async () => {
  await project(async (dir) => {
    await save(dir, "older");
    await draft(dir, "Fix add");
    const [line] = await createPlanNotice({ projectRoot: dir, ownerOf: async () => undefined }).systemText("ses_a");
    assert.ok(line.includes(`/start-work ${draftPath("fix-add")}`), line);
  });
});

// The same planning turns on either host, with the default lit-loop agent.
const hosts = {
  "OpenCode 1": async (dir, run) => withV1(dir, async ({ chat, reply, command, tool }) => run({
    say: (text) => chat(text, "lit-loop"),
    slash: async (id, work) => {
      await command(work, "ses_a", id);
      await chat(`${findLitOpenCodeCommand(id).activationText}\n\n${work}`, "lit-loop");
    },
    reply,
    tool
  })),
  "OpenCode 2": async (dir, run) => withV2(dir, async ({ prompt, fake }) => run({
    say: prompt,
    slash: (id, work) => prompt(`${findLitOpenCodeCommand(id).activationText}\n\n${work}`),
    reply: async (text) => {
      const notices = path.join(dir, ".litopencode", "notices.jsonl");
      const size = () => fs.existsSync(notices) ? fs.statSync(notices).size : 0;
      const before = size();
      fake.emit({ type: "session.text.ended", data: { sessionID: "ses_a", assistantMessageID: "r1", text } });
      fake.emit({ type: "session.execution.succeeded", data: { sessionID: "ses_a" } });
      // A reply that saves nothing leaves no event to wait for, so the wait is bounded.
      await until(() => size() > before, 400).catch(() => undefined);
    },
    tool: (name, args) => fake.run("tool", "execute.after", { tool: name, sessionID: "ses_a", agent: "lit-loop", messageID: "r1", id: "c", input: args, status: "completed", result: { content: "ok" } })
  }), "lit-loop")
};
const drafts = (dir) => fs.existsSync(path.join(dir, ".litopencode", "plans", "drafts")) ? fs.readdirSync(path.join(dir, ".litopencode", "plans", "drafts")) : [];

for (const [host, open] of Object.entries(hosts)) {
  for (const [route, begin] of [
    ["lit plan <task>", ({ say }) => say("lit plan the add fix")],
    ["/lit-plan <task>", ({ slash }) => slash("lit-plan", "the add fix")],
    ["a lit-crucible hand-off", async ({ slash, say, reply }) => {
      await slash("lit-crucible", "the add fix");
      await reply("READY FOR lit-plan");
      await say("good, write the plan");
    }]
  ]) {
    test(`${host}: ${route} on lit-loop saves the draft; each word starts it`, async () => {
      for (const word of ["yes", "go", "start-work"]) {
        await project(async (dir) => {
          await open(dir, async (session) => {
            await begin(session);
            await session.reply(planOf("Fix add"));
            assert.deepEqual(drafts(dir), [path.basename(draftPath("fix-add"))]);
            await session.say(word);
            assert.equal(await planOfRun(dir), runPath("fix-add"), word);
          });
        });
      }
    });
  }

  test(`${host}: a follow-up that shows the plan again replaces the draft, also after a restart or a lit prompt`, async () => {
    await project(async (dir) => {
      await open(dir, async ({ say, reply }) => {
        await say("lit plan the add fix");
        await reply(planOf("Fix add"));
        await say("change row 2");
        await reply(planOf("Fix add").replace("Second step", "Better step"));
        assert.equal(drafts(dir).length, 2);
      });
      await open(dir, async ({ say, reply, slash }) => {
        await say("lit change row 2 once more");
        await reply(planOf("Fix add").replace("Second step", "Best step"));
        await slash("start-work", "");
        assert.match(fs.readFileSync(path.join(dir, await planOfRun(dir)), "utf8"), /Best step/u);
      });
    });
  });

  test(`${host}: task rows in a lit-loop, start-work, review or code-changing turn are no draft and arm no yes`, async () => {
    const code = { filePath: "src/add.js", content: "x" };
    for (const turn of [
      async ({ say }) => say("lit fix the add bug"),
      async ({ say }) => say("fix the add bug"),
      async ({ say }) => { await say("lit plan the add fix"); await say("lit loop the add fix"); },
      async ({ say, tool }) => { await say("lit plan the add fix"); await tool("write", code); },
      async ({ say, reply, tool }) => { await say("lit plan the add fix"); await say("now just do it"); await tool("write", code); await reply("Done."); await say("what is left?"); },
      async ({ slash }) => { await slash("lit-plan", "the add fix"); await slash("review-work", "plan"); }
    ]) {
      await project(async (dir) => {
        await open(dir, async (session) => {
          await turn(session);
          await session.reply(planOf("Fix add"));
          assert.deepEqual(drafts(dir), [], turn.toString());
          assert.equal(liveConsent(dir, "ses_a"), undefined, turn.toString());
        });
      });
    }
    await project(async (dir) => {
      await open(dir, async ({ say, reply }) => {
        await say("lit plan the add fix");
        await reply(planOf("Fix add"));
        await say("yes");
        await reply(planOf("Fix add"));
        await reply(planOf("Rows left"));
        assert.deepEqual(drafts(dir), [], "the run's replies are no drafts");
        assert.equal(liveConsent(dir, "ses_a"), undefined);
      });
    });
  });

  test(`${host}: a plan file the model wrote in the planning turn is the plan, with no second copy`, async () => {
    const file = path.join("plans", "add.md");
    for (const [tool, args] of [["write", { filePath: file, content: "" }], ["bash", { command: `cat > ${file} <<'EOF'` }]]) {
      await project(async (dir) => {
        await save(dir, "older");
        await open(dir, async (session) => {
          await session.say("lit plan the add fix");
          fs.mkdirSync(path.join(dir, "plans"));
          fs.writeFileSync(path.join(dir, file), planOf("Fix add"));
          await session.tool(tool, args);
          await session.reply(planOf("Fix add"));
          assert.deepEqual(drafts(dir), []);
          assert.equal(liveConsent(dir, "ses_a")?.plan, file);
          await session.say("yes");
          assert.equal(await planOfRun(dir), file);
        });
      });
    }
    await project(async (dir) => {
      fs.mkdirSync(path.join(dir, "plans"));
      fs.writeFileSync(path.join(dir, file), planOf("Old one"));
      await wait();
      await open(dir, async (session) => {
        await session.say("lit plan the add fix");
        await session.tool("bash", { command: `cat ${file}` });
        await session.reply(planOf("Fix add"));
        assert.equal(drafts(dir).length, 1, "a plan file that was only read is not this plan");
      });
    });
    await project(async (dir) => {
      await open(dir, async (session) => {
        await session.say("lit plan the add fix");
        fs.mkdirSync(path.join(dir, "plans"));
        fs.writeFileSync(path.join(dir, file), planOf("Fix add"));
        await session.tool("write", { filePath: file, content: "" });
        await session.reply("Q1. Should add() accept strings?");
        assert.equal(liveConsent(dir, "ses_a"), undefined, "a yes answers the open interview question, not the plan");
      });
    });
  });
}

test("no model text asks for a JSON save or prints BLOCKED over a plan that is in chat", () => {
  const texts = [
    findLitOpenCodeCommand("start-work").activationText,
    promptForChatActivationMode("lit-plan", "lit plan the fix"),
    litOpenCodeDefaultAgents.find((agent) => agent.id === "lit-plan").prompt
  ];
  for (const text of texts) {
    assert.doesNotMatch(text, /save-plan <JSON>|Once \/start-work save-plan|After \/start-work save-plan|must include the approved plan text/u);
    assert.match(text, /\/start-work/u);
  }
});

// A run whose every row is ticked and whose own Done-when check never failed is recorded as finished when the user starts the next plan.
// These go through the prompt hook the user types into (and the tool guard for a lane), from the run's session and from a new one.
const parkingFile = (dir) => path.join(dir, ".litopencode", "litgoal", "lit-loop", "autopilot.json");
const tickAll = (dir, plan) => {
  const file = path.join(dir, plan);
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll("- [ ]", "- [x]"));
};
const editParking = (dir, change) => fs.writeFileSync(parkingFile(dir), JSON.stringify({ ...JSON.parse(fs.readFileSync(parkingFile(dir), "utf8")), ...change }));
async function finishedRun(dir) {
  await draft(dir, "First one");
  await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
  tickAll(dir, runPath("first-one"));
  await draft(dir, "Next one", "ses_b");
}
const runStatus = async (dir) => ({ plan: await planOfRun(dir), status: (await state(dir)).status });

for (const sessionID of ["ses_a", "ses_b"]) {
  test(`OpenCode 1: a typed start of the next plan from ${sessionID} records the finished run and says its check was not run`, async () => {
    await project(async (dir) => {
      await finishedRun(dir);
      await withV1(dir, async ({ chat }) => {
        const started = await chat(`start-work ${draftPath("next-one")}`, "lit-implement", sessionID);
        assert.ok(started.text.includes(`start-work began from ${runPath("next-one")}`), started.text.slice(0, 500));
        assert.match(started.text, new RegExp(`The earlier start-work run on ${runPath("first-one").replaceAll(".", "\\.")} was recorded as finished\\. Its Done when check was not run at that moment`, "u"));
      });
      assert.deepEqual(await runStatus(dir), { plan: runPath("next-one"), status: "active" });
    });
  });

  test(`OpenCode 1: a run whose own check failed stays live when ${sessionID} starts the next plan`, async () => {
    for (const status of ["fail", "timeout"]) {
      await project(async (dir) => {
        await finishedRun(dir);
        editParking(dir, { check: { command: "npm test", promptSeq: 1, status, ...(status === "fail" ? { exit: 1 } : {}) } });
        await withV1(dir, async ({ chat }) => {
          const refused = await chat(`start-work ${draftPath("next-one")}`, "lit-implement", sessionID);
          assert.doesNotMatch(refused.text, /start-work began from/u, status);
          assert.doesNotMatch(refused.text, /recorded as finished/u, status);
        });
        assert.deepEqual(await runStatus(dir), { plan: runPath("first-one"), status: "active" }, status);
      });
    }
  });

  test(`OpenCode 1: a lane still at work keeps the run live when ${sessionID} starts the next plan, and its return frees it`, async () => {
    await project(async (dir) => {
      await finishedRun(dir);
      await withV1(dir, async ({ chat, hooks }) => {
        await hooks["tool.execute.before"]({ tool: "task", sessionID: "ses_a", callID: "lane1" }, { args: { description: "x", prompt: "x", subagent_type: "general" } });
        const refused = await chat(`start-work ${draftPath("next-one")}`, "lit-implement", sessionID);
        assert.doesNotMatch(refused.text, /start-work began from/u);
        assert.deepEqual(await runStatus(dir), { plan: runPath("first-one"), status: "active" });
        await hooks["tool.execute.after"]({ tool: "task", sessionID: "ses_a", callID: "lane1", args: {} }, { title: "", output: "ok", metadata: {} });
        const started = await chat(`start-work ${draftPath("next-one")}`, "lit-implement", sessionID);
        assert.ok(started.text.includes(`start-work began from ${runPath("next-one")}`), started.text.slice(0, 500));
      });
    });
  });

  test(`OpenCode 1: a typed start of a plan that does not exist closes nothing, from ${sessionID}`, async () => {
    await project(async (dir) => {
      await finishedRun(dir);
      await withV1(dir, async ({ chat }) => {
        const refused = await chat("start-work plans/does-not-exist.md", "lit-implement", sessionID);
        assert.doesNotMatch(refused.text, /start-work began from|recorded as finished/u);
      });
      assert.deepEqual(await runStatus(dir), { plan: runPath("first-one"), status: "active" });
    });
  });
}

test("OpenCode 2: a typed start of the next plan records the finished run; a failed check or a missing plan closes nothing", async () => {
  const sessions = { ses_a: { id: "ses_a", agent: "lit-implement" }, ses_b: { id: "ses_b", agent: "lit-implement" } };
  for (const [sessionID, setup, expectNext] of [["ses_a", () => {}, true], ["ses_b", () => {}, true], ["ses_a", (dir) => editParking(dir, { check: { command: "npm test", promptSeq: 1, status: "fail", exit: 1 } }), false], ["ses_b", (dir) => editParking(dir, { check: { command: "npm test", promptSeq: 1, status: "timeout" } }), false]]) {
    await project(async (dir) => {
      await finishedRun(dir);
      setup(dir);
      const fake = createFakeV2Context({ directory: dir, sessions: { ...sessions } });
      const cleanup = await setupLitOpenCodeServer(fake.context);
      try {
        await fake.run("session", "prompt", { sessionID, messageID: "m1", prompt: { text: `start-work ${draftPath("next-one")}` }, delivery: "queue" });
        const event = { sessionID, agent: "lit-implement", model: { providerID: "openai", id: "gpt-test" }, system: [], messages: [], options: {}, tools: {} };
        await fake.run("session", "context", event);
        const context = event.system.map((part) => part.text).join("\n");
        assert.equal(context.includes(`start-work began from ${runPath("next-one")}`), expectNext, `${sessionID} ${expectNext}`);
        if (expectNext) assert.match(context, /was recorded as finished\. Its Done when check was not run at that moment/u);
        assert.deepEqual(await runStatus(dir), { plan: expectNext ? runPath("next-one") : runPath("first-one"), status: "active" });
      } finally {
        await cleanup();
      }
    });
  }
});

// A start the lifecycle refuses leaves the earlier finished run exactly as it was: its state, its journal, its autopilot record and its plan.
// The run's lifecycle state and journal, its shown record and its plan, byte for byte; the autopilot record too, except the prompt counter
// that every prompt of the run's own session advances.
const snapshotOf = (dir) => {
  const paths = createRuntimePaths(dir);
  const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file).toString("base64") : null);
  const parking = JSON.parse(fs.readFileSync(parkingFile(dir), "utf8"));
  return { state: read(paths.lifecycleStateFile), journal: read(paths.lifecycleEventsFile), shown: read(paths.shownFile), plan: read(path.join(dir, runPath("first-one"))), autopilot: { ...parking, promptSeq: 0 } };
};

const refusedPlans = {
  "a plan over the bounded read limit": (file) => fs.writeFileSync(file, `${planOf("Next one")}\n${"filler line\n".repeat(7000)}`),
  "a plan that is not UTF-8 text": (file) => fs.writeFileSync(file, Buffer.concat([Buffer.from(planOf("Next one")), Buffer.from([0xff, 0xfe, 0xfd])])),
  "a plan that is a link": (file) => {
    fs.rmSync(file);
    fs.writeFileSync(`${file}.target`, planOf("Next one"));
    fs.symlinkSync(`${file}.target`, file);
  }
};

for (const [what, make] of Object.entries(refusedPlans)) {
  for (const sessionID of ["ses_a", "ses_b"]) {
    test(`OpenCode 1: a refused start (${what}) leaves the finished run byte for byte as it was, from ${sessionID}`, async () => {
      await project(async (dir) => {
        await finishedRun(dir);
        const next = path.join(dir, draftPath("next-one"));
        make(next);
        const before = snapshotOf(dir);
        await withV1(dir, async ({ chat }) => {
          const refused = await chat(`start-work ${draftPath("next-one")}`, "lit-implement", sessionID);
          assert.match(refused.text, /was not started/u, refused.text.slice(0, 300));
          assert.doesNotMatch(refused.text, /recorded as finished|start-work began from/u);
        });
        assert.deepEqual(snapshotOf(dir), before);
        assert.deepEqual(await runStatus(dir), { plan: runPath("first-one"), status: "active" });
      });
    });
  }
}

test("OpenCode 2: a refused start leaves the finished run byte for byte as it was", async () => {
  await project(async (dir) => {
    await finishedRun(dir);
    refusedPlans["a plan over the bounded read limit"](path.join(dir, draftPath("next-one")));
    const before = snapshotOf(dir);
    const fake = createFakeV2Context({ directory: dir, sessions: { ses_b: { id: "ses_b", agent: "lit-implement" } } });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    try {
      await fake.run("session", "prompt", { sessionID: "ses_b", messageID: "m1", prompt: { text: `start-work ${draftPath("next-one")}` }, delivery: "queue" });
      const event = { sessionID: "ses_b", agent: "lit-implement", model: { providerID: "openai", id: "gpt-test" }, system: [], messages: [], options: {}, tools: {} };
      await fake.run("session", "context", event);
      assert.match(event.system.map((part) => part.text).join("\n"), /was not started/u);
    } finally {
      await cleanup();
    }
    assert.deepEqual(snapshotOf(dir), before);
  });
});

for (const word of ["lit approve", "lit deny"]) {
  test(`OpenCode 1: a failed check stays on record after a parked path boundary is settled by "${word}", so the next start does not close the run`, async () => {
    await project(async (dir) => {
      await finishedRun(dir);
      editParking(dir, { check: { command: "npm test", promptSeq: 1, status: "fail", exit: 1 } });
      const outside = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-boundary-")));
      try {
        const live = await state(dir);
        await createBoundedAuthorityLifecycle(dir).pause({ schemaVersion: 3, requestId: "park-1", workId: live.workId, sessionID: "ses_a", expectedRevision: live.revision, boundary: { action: "write", root: outside } });
        await withV1(dir, async ({ chat }) => {
          const settled = await chat(word, "lit-implement", "ses_a");
          assert.match(settled.text, /path boundaries/iu, settled.text.slice(0, 300));
          const refused = await chat(`start-work ${draftPath("next-one")}`, "lit-implement", "ses_b");
          assert.doesNotMatch(refused.text, /start-work began from|recorded as finished/u);
        });
        assert.equal(JSON.parse(fs.readFileSync(parkingFile(dir), "utf8")).check.status, "fail");
        assert.deepEqual(await runStatus(dir), { plan: runPath("first-one"), status: "active" });
      } finally {
        fs.rmSync(outside, { recursive: true, force: true });
      }
    });
  });
}

// W1: any check result that is not a pass keeps the run open. The record comes from the run's own turn end (session.idle), not from a hand-written file.
const planWithCheck = (check) => `${planOf("Checked")}\n\n## Done when\n\n- check: \`${check}\`\n`;
async function runWithRecordedCheck(dir, check, edit) {
  fs.mkdirSync(path.join(dir, "plans"), { recursive: true });
  fs.writeFileSync(path.join(dir, "ok.mjs"), "process.exit(0);\n");
  fs.writeFileSync(path.join(dir, "bad.mjs"), "process.exit(0);\n");
  fs.writeFileSync(path.join(dir, "plans", "checked.md"), planWithCheck(check));
  await draft(dir, "Next one", "ses_b");
  await withV1(dir, async ({ chat, reply }) => {
    await chat("start-work plans/checked.md", "lit-implement", "ses_a");
    edit?.();
    tickAll(dir, path.join("plans", "checked.md"));
    await reply("every row is done", "ses_a");
  });
}
for (const [status, check, edit] of [
  ["refused", "curl http://x.invalid/ok", undefined],
  ["unpinned", "node bad.mjs", (dir) => fs.writeFileSync(path.join(dir, "bad.mjs"), "process.exit(0); // edited after the start\n")]
]) {
  for (const sessionID of ["ses_a", "ses_b"]) {
    test(`OpenCode 1: a run whose own turn end recorded a ${status} check stays open when ${sessionID} starts the next plan`, async () => {
      await project(async (dir) => {
        await runWithRecordedCheck(dir, check, edit === undefined ? undefined : () => edit(dir));
        assert.equal(JSON.parse(fs.readFileSync(parkingFile(dir), "utf8")).check?.status, status, "the turn end recorded the check");
        await withV1(dir, async ({ chat }) => {
          const refused = await chat(`start-work ${draftPath("next-one")}`, "lit-implement", sessionID);
          assert.doesNotMatch(refused.text, /start-work began from|recorded as finished/u, refused.text.slice(0, 300));
        });
        assert.deepEqual(await runStatus(dir), { plan: path.join("plans", "checked.md"), status: "active" });
      });
    });
  }
}

// W2: a lane working in another OpenCode process of the same project holds the run too. The other process is a real child that records its lane
// through the same module the guard uses; the lane is seen while that process lives and is gone when it exits.
async function otherProcessWithLane(dir, owner) {
  const source = `import { laneStarted } from ${JSON.stringify(new URL("../src/open-lanes.ts", import.meta.url).href)};
    laneStarted(${JSON.stringify(dir)}, "lane-other", ${JSON.stringify(owner)});
    console.log("ready");
    process.stdin.resume();`;
  const child = spawn(process.execPath, ["--input-type=module", "-e", source], { stdio: ["pipe", "pipe", "inherit"] });
  await new Promise((resolve, reject) => {
    child.stdout.once("data", resolve);
    child.once("error", reject);
    child.once("exit", () => reject(new Error("the other process exited early")));
  });
  const stop = () => new Promise((resolve) => { child.once("exit", resolve); child.stdin.end(); });
  return { stop };
}

for (const sessionID of ["ses_a", "ses_b"]) {
  test(`OpenCode 1: a lane at work in another process keeps the run open when ${sessionID} starts the next plan, and its exit frees it`, async () => {
    await project(async (dir) => {
      await finishedRun(dir);
      const other = await otherProcessWithLane(dir, "ses_a");
      let stopped = false;
      try {
        await withV1(dir, async ({ chat }) => {
          const refused = await chat(`start-work ${draftPath("next-one")}`, "lit-implement", sessionID);
          assert.doesNotMatch(refused.text, /start-work began from|recorded as finished/u, refused.text.slice(0, 300));
          assert.deepEqual(await runStatus(dir), { plan: runPath("first-one"), status: "active" });
          await other.stop();
          stopped = true;
          const started = await chat(`start-work ${draftPath("next-one")}`, "lit-implement", sessionID);
          assert.ok(started.text.includes(`start-work began from ${runPath("next-one")}`), started.text.slice(0, 300));
        });
      } finally {
        if (!stopped) await other.stop();
      }
    });
  });
}
