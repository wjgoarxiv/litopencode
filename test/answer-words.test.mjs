// The answer words the user types to a start-work run or its plan question: `go`, `lit approve`,
// `lit approve x`, `lit deny` and `lit cancel`. Each one does what it says, through the OpenCode 1 chat hook,
// the OpenCode 2 prompt hook or the shared typed-prompt path, and never runs a step the user was not shown
// nor starts a run the user did not answer with `go` or `yes`.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { typedPromptReply } from "../src/adhd-next.ts";
import { createAutopilot } from "../src/autopilot.ts";
import { applyTrustedStartWorkDirective } from "../src/bounded-authority-hooks.ts";
import { createBoundedAuthorityLifecycle } from "../src/bounded-authority.ts";
import { answerConsent, proposeGoal, readIntent } from "../src/goal-pipeline.ts";
import { createLitOpenCodePlugin } from "../src/server.ts";
import { createRuntimePaths } from "../src/state.ts";
import { cancelTypedWork } from "../src/start-work-typed.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { createFakeV2Context } from "../test-support/opencode-v2-fake.mjs";

const offerPlan = "# P\n\n## TODOs\n\n- [ ] 1. a — Action: a; Output: b; Verification: c\n\n## Done when\n\n- check: `npm test`\n";
const nativePlan = offerPlan.replace("# P\n\n", "# P\n\ngoal: native\n\n");
const exits = (status) => () => ({ status, signal: null, error: undefined });

async function workspace(run) {
  const dir = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), "litopencode-answer-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
  try {
    await fsp.mkdir(path.join(dir, "plans"));
    await fsp.writeFile(path.join(dir, "plans", "p.md"), offerPlan);
    await run(dir);
  } finally {
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

async function withPlugin(input, run) {
  const client = { session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }) } };
  const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ ...input, client });
  let n = 0;
  const send = async (text, sessionID = "ses_a") => {
    n += 1;
    const id = `msg_${n}`;
    const output = { message: { id, sessionID, role: "user" }, parts: [{ id: `prt_${n}`, sessionID, messageID: id, type: "text", text }] };
    await hooks["chat.message"]({ sessionID, messageID: id, agent: "build" }, output);
    return output.parts.slice(1).map((part) => part.text).join("\n");
  };
  try {
    await run(send, hooks);
  } finally {
    await hooks.dispose();
  }
}

const runState = (dir) => createBoundedAuthorityLifecycle(dir).read().catch(() => undefined);

// ---------------------------------------------------------------------------------------------- go

test("go answers the plan question as yes does: same record, it starts the run, and the question is spent", async () => {
  await workspace(async (dir) => {
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: offerPlan, sessionID: "ses_a", run: exits(1) });
    const reply = await typedPromptReply(dir, "ses_a", "go", undefined, undefined, "m1");
    assert.equal(reply?.kind, "goal", reply?.text);
    assert.match(reply.text, /start-work began from plans\/p\.md/u);
    assert.equal((await runState(dir))?.status, "active");
    assert.equal(await typedPromptReply(dir, "ses_a", "yes", undefined, undefined, "m2"), undefined, "the question was answered once");
  });
});

test("go never answers another session's question, an expired one, or a lit-loop goal question", async () => {
  await workspace(async (dir) => {
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: offerPlan, sessionID: "ses_a", run: exits(1) });
    const other = await typedPromptReply(dir, "ses_b", "go", undefined, undefined, "m1");
    assert.doesNotMatch(other?.text ?? "", /start-work began/u);
    assert.equal(await runState(dir), undefined, "another session's go starts nothing");
    const consent = path.join(dir, ".litopencode", "goal", "consent.json");
    const record = JSON.parse(await fsp.readFile(consent, "utf8"));
    await fsp.writeFile(consent, JSON.stringify({ ...record, askedAt: new Date(Date.now() - 121 * 60_000).toISOString() }));
    assert.doesNotMatch((await typedPromptReply(dir, "ses_a", "go", undefined, undefined, "m2"))?.text ?? "", /start-work began/u);
    assert.equal(await runState(dir), undefined, "an expired question is not answered");
  });
});

test("a refused start keeps the question: go works again once the other run is gone", async () => {
  await workspace(async (dir) => {
    await fsp.writeFile(path.join(dir, "plans", "other.md"), offerPlan);
    const blocker = await createBoundedAuthorityLifecycle(dir).init({
      schemaVersion: 3, requestId: "init-x", sessionID: "ses_x", trustedUser: true, expectedRevision: 0, planPath: "plans/other.md", worktree: null, authorized: true,
      authority: [{ action: "read", root: "." }]
    });
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: offerPlan, sessionID: "ses_a", run: exits(1) });
    const refused = await typedPromptReply(dir, "ses_a", "go", undefined, undefined, "m1");
    assert.match(refused?.text ?? "", /^Work not started and no goal set: .*belongs to another session/u);
    await createBoundedAuthorityLifecycle(dir).cancel({ schemaVersion: 3, requestId: "c", workId: blocker.state.workId, sessionID: "ses_x", expectedRevision: blocker.state.revision, trustedUser: true });
    const again = await typedPromptReply(dir, "ses_a", "go", undefined, undefined, "m2");
    assert.match(again?.text ?? "", /start-work began from plans\/p\.md/u, "the question survived the refusal");
  });
});

test("go with nothing waiting starts nothing and gives one line naming the plan to type", async () => {
  await workspace(async (dir) => {
    await withPlugin({ directory: dir, worktree: dir }, async (send) => {
      const text = await send("go");
      assert.match(text, /LitOpenCode go: no plan is waiting for approval in this session; type `start-work plans\/p\.md` to start it\./u, text);
      assert.equal(await runState(dir), undefined);
    });
    await fsp.rm(path.join(dir, "plans"), { recursive: true });
    const none = await typedPromptReply(dir, "ses_a", "go", undefined, undefined, "m9");
    assert.match(none?.text ?? "", /no plan is waiting for approval in this session; write one with `lit plan <task>`/u);
  });
});

test("OpenCode 1: go after a compaction and from a nested folder of the project still answers the question", async () => {
  await workspace(async (dir) => {
    await fsp.mkdir(path.join(dir, "packages", "inner"), { recursive: true });
    await withPlugin({ directory: path.join(dir, "packages", "inner"), worktree: dir }, async (send, hooks) => {
      proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: offerPlan, sessionID: "ses_a", run: exits(1) });
      await hooks["experimental.session.compacting"]({ sessionID: "ses_a" }, { context: [] });
      const text = await send("go");
      assert.match(text, /start-work began from plans\/p\.md/u, text);
      assert.equal((await runState(dir))?.status, "active");
    });
  });
});

test("OpenCode 2: go answers the question a typed save-plan asked (no next-step record is written there)", async () => {
  await workspace(async (dir) => {
    const fake = createFakeV2Context({ directory: dir, sessions: { ses_root: { id: "ses_root", agent: "build" } } });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    const prompt = (text, messageID) => fake.run("session", "prompt", { sessionID: "ses_root", messageID, prompt: { text }, delivery: "queue" });
    try {
      const saved = await prompt(`/start-work save-plan ${JSON.stringify({ approved: true, slug: "q", markdown: offerPlan })}`, "m1");
      assert.equal(saved.metadata?.litopencode?.operation, "save-plan");
      const go = await prompt("go", "m2");
      assert.equal(go.metadata?.litopencode?.typed, "goal");
      assert.equal((await runState(dir))?.status, "active");
      assert.match((await runState(dir)).plan.path, /q\.md$/u);
    } finally {
      await cleanup();
    }
  });
});

// ------------------------------------------------------------------------------------ lit approve

async function startRun(dir) {
  fs.writeFileSync(path.join(dir, "PLAN.md"), "# Plan\n\n## Todos\n- [ ] 1. waits\n  BLOCKED: user\n");
  fs.writeFileSync(path.join(dir, "append.mjs"), "import fs from 'node:fs'; fs.appendFileSync('log.txt', process.argv[2] + '\\n');\n");
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "a.mjs"), "export {};\n");
  await applyTrustedStartWorkDirective(dir, "ses_owner", {
    action: "init",
    payload: { schemaVersion: 3, requestId: "init-1", expectedRevision: 0, planPath: "PLAN.md", worktree: null, authorized: true, authority: [{ action: "read", root: "." }] }
  });
  const autopilot = createAutopilot(dir, {});
  return {
    autopilot,
    park: (command) => autopilot.guardShell({ sessionID: "ses_owner", command }),
    end: () => autopilot.turnEnd({ sessionID: "ses_owner" }),
    say: (text) => autopilot.answerPrompt({ sessionID: "ses_owner", text, typed: true }),
    state: () => JSON.parse(fs.readFileSync(autopilot.stateFile, "utf8"))
  };
}

const stepLines = (text, tier) => text.split("\n").filter((line) => new RegExp(`^\\d+\\. \\[${tier}\\] `, "u").test(line));
const tierWord = (tier) => (tier === "X" ? "lit approve x" : "lit approve");

test("the inbox lists parked steps newest first; lit approve runs them in the order they were parked", async () => {
  await workspace(async (dir) => {
    const run = await startRun(dir);
    for (const word of ["one", "two", "three"]) await run.park(`node append.mjs ${word}`);
    const tier = run.state().parked[0].tier;
    const inbox = await run.end();
    const lines = stepLines(inbox.text, tier);
    assert.deepEqual(lines.map((line) => /append\.mjs (\w+)/u.exec(line)?.[1]), ["three", "two", "one"], inbox.text);
    assert.match(inbox.text, /newest first/u);
    assert.match(inbox.text, /in the order they were parked/u);
    const answer = await run.say(tierWord(tier));
    assert.equal(answer.handled, true);
    assert.equal(fs.readFileSync(path.join(dir, "log.txt"), "utf8"), "one\ntwo\nthree\n", answer.reply);
  });
});

test("lit approve runs nothing when a step was parked after the list the user answered, and shows the list again", async () => {
  await workspace(async (dir) => {
    const run = await startRun(dir);
    await run.park("node append.mjs one");
    const tier = run.state().parked[0].tier;
    await run.end();
    await run.park("node append.mjs late");
    const answer = await run.say(tierWord(tier));
    assert.equal(fs.existsSync(path.join(dir, "log.txt")), false, "nothing ran");
    assert.match(answer.reply, /ran nothing: 1 \[[BX]\] step was parked after the list you answered \(`node append\.mjs late`\)/u, answer.reply);
    assert.deepEqual(stepLines(answer.reply, tier).map((line) => /append\.mjs (\w+)/u.exec(line)?.[1]), ["late", "one"], "the list as it is now");
    const second = await run.say(tierWord(tier));
    assert.equal(second.handled, true);
    assert.equal(fs.readFileSync(path.join(dir, "log.txt"), "utf8"), "one\nlate\n", second.reply);
  });
});

test("lit approve drops a step whose named file changed since it was parked, names it and the file, and runs the rest", async () => {
  await workspace(async (dir) => {
    const run = await startRun(dir);
    await run.park("cp src/a.mjs copy.mjs");
    const tier = run.state().parked[0].tier;
    await run.end();
    fs.writeFileSync(path.join(dir, "src", "a.mjs"), "export const changed = true;\n");
    const answer = await run.say(tierWord(tier));
    assert.equal(fs.existsSync(path.join(dir, "copy.mjs")), false, "the stale step did not run");
    assert.match(answer.reply, /dropped 1 stale step, not run, because a file it names changed after it was parked: `cp src\/a\.mjs copy\.mjs` \(`src\/a\.mjs`\)/u, answer.reply);
    assert.equal(run.state().parked.length, 0, "the stale step left the queue");
  });
});

test("a destination that appeared after parking also makes the step stale", async () => {
  await workspace(async (dir) => {
    const run = await startRun(dir);
    await run.park("cp src/a.mjs copy.mjs");
    const tier = run.state().parked[0].tier;
    await run.end();
    fs.writeFileSync(path.join(dir, "copy.mjs"), "mine\n");
    const answer = await run.say(tierWord(tier));
    assert.equal(fs.readFileSync(path.join(dir, "copy.mjs"), "utf8"), "mine\n", "the user's new file was not overwritten");
    assert.match(answer.reply, /dropped 1 stale step/u, answer.reply);
  });
});

test("with no run open, lit approve, lit approve x and lit deny start nothing and say so in one line (OpenCode 1)", async () => {
  await workspace(async (dir) => {
    await withPlugin({ directory: dir, worktree: dir }, async (send) => {
      assert.match(await send("lit approve"), /LitOpenCode start-work: no run is open in this session, so `lit approve` ran nothing: nothing is parked\./u);
      assert.match(await send("lit approve x"), /LitOpenCode start-work: no run is open in this session, so `lit approve x` ran nothing: nothing is parked\./u);
      assert.match(await send("lit deny"), /LitOpenCode start-work: no run is open in this session, so `lit deny` cleared 0 parked steps\./u);
      assert.equal(await runState(dir), undefined, "no answer word starts a run");
    });
  });
});

test("with no run open, lit deny says it cleared 0 (OpenCode 2)", async () => {
  await workspace(async (dir) => {
    const fake = createFakeV2Context({ directory: dir, sessions: { ses_root: { id: "ses_root", agent: "build" } } });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    try {
      await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m1", prompt: { text: "lit deny" }, delivery: "queue" });
      const event = await fake.run("session", "context", { sessionID: "ses_root", agent: "build", model: { providerID: "openai", id: "gpt-test" }, system: [], messages: [], options: {}, tools: {} });
      assert.match(event.system.map((part) => part.text).join("\n"), /`lit deny` cleared 0 parked steps/u);
      assert.equal(await runState(dir), undefined);
    } finally {
      await cleanup();
    }
  });
});

test("lit deny in a run says how many it cleared, 0 too", async () => {
  await workspace(async (dir) => {
    const run = await startRun(dir);
    assert.match((await run.say("lit deny")).reply, /Dropped 0 parked steps/u);
    await run.park("node append.mjs one");
    await run.park("node append.mjs two");
    assert.match((await run.say("lit deny")).reply, /Dropped 2 parked steps/u);
  });
});

// ------------------------------------------------------------------------------------- lit cancel

async function lifecycleRun(root, sessionID = "ses_owner") {
  await fsp.writeFile(path.join(root, "PLAN.md"), "# p\n\n- [ ] 1. a\n");
  return (await createBoundedAuthorityLifecycle(root).init({
    schemaVersion: 3, requestId: `init-${sessionID}`, sessionID, trustedUser: true, expectedRevision: 0, planPath: "PLAN.md", worktree: null, authorized: true,
    authority: [{ action: "read", root: "." }]
  })).state;
}

test("lit cancel from a nested checkout closes the run above it, lifts the guard and clears the inbox", async () => {
  await workspace(async (dir) => {
    await lifecycleRun(dir);
    const autopilot = createAutopilot(dir, {});
    await autopilot.attach("ses_owner");
    await autopilot.guardShell({ sessionID: "ses_owner", command: "touch one.txt" });
    await autopilot.guardShell({ sessionID: "ses_owner", command: "touch two.txt" });
    const nested = path.join(dir, "vendor", "lib");
    await fsp.mkdir(path.join(nested, ".git"), { recursive: true });
    const reply = await cancelTypedWork({ projectRoot: nested, directory: nested, sessionID: "ses_other", messageID: "m1" });
    assert.match(reply, /LitOpenCode start-work cancelled the run on PLAN\.md: its guard is off and 2 parked steps were cleared, none ran\./u, reply);
    assert.equal((await runState(dir)).status, "cancelled");
    assert.equal((await autopilot.guardShell({ sessionID: "ses_owner", command: "touch three.txt" })).kind, "pass", "the guard is off");
    assert.deepEqual(JSON.parse(await fsp.readFile(autopilot.stateFile, "utf8")).parked, [], "the inbox is cleared");
  });
});

test("lit cancel closes the goal LitOpenCode armed for the run's owner", async () => {
  await workspace(async (dir) => {
    proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: nativePlan, sessionID: "ses_owner", run: exits(1) });
    assert.ok(answerConsent(dir, "ses_owner", "yes", true, Date.now(), { started: true, text: "started" }).intent);
    await lifecycleRun(dir);
    const nested = path.join(dir, "sub");
    await fsp.mkdir(nested);
    const reply = await typedPromptReply(nested, "ses_other", "lit cancel", undefined, undefined, "m1", nested);
    assert.equal(reply?.kind, "cancel");
    assert.match(reply.text, /cancelled the run on PLAN\.md/u);
    assert.equal(readIntent(dir, "ses_owner"), undefined, "the armed goal is closed");
  });
});

test("lit cancel takes over a lock whose holder died moments ago instead of answering busy", async () => {
  await workspace(async (dir) => {
    await lifecycleRun(dir);
    const dead = spawnSync(process.execPath, ["-e", ""]).pid;
    const paths = createRuntimePaths(dir);
    await fsp.mkdir(paths.lifecycleLockDir, { recursive: true });
    await fsp.writeFile(path.join(paths.lifecycleLockDir, "owner.json"), JSON.stringify({ token: "gone", pid: dead }));
    const reply = await cancelTypedWork({ projectRoot: dir, sessionID: "ses_owner", messageID: "m1" });
    assert.doesNotMatch(reply, /busy/u, reply);
    assert.equal((await runState(dir)).status, "cancelled");
  });
});

test("lit cancel with no run says in one line where it looked", async () => {
  await workspace(async (dir) => {
    const reply = await cancelTypedWork({ projectRoot: dir, sessionID: "ses_a", messageID: "m1" });
    assert.match(reply, /no start-work run is active here \(looked in [^)]*litopencode-answer-[^)]*and the folders above it\), so lit cancel changed nothing/u, reply);
  });
});
