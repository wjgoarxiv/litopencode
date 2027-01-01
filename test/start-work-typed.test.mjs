import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { litOpenCodeDefaultAgents } from "../src/agents/defaults.ts";
import { createBoundedAuthorityLifecycle, parseFencedProgress } from "../src/bounded-authority.ts";
import { answerBoundary, boundaryVerdict, startTypedWork, typedCancel, typedStartArgument } from "../src/start-work-typed.ts";
import { createLitOpenCodePlugin } from "../src/server.ts";
import { pinAsk } from "../test-support/ask-config-home.mjs";

async function workspace(run) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-typed-")));
  try {
    await fs.mkdir(path.join(dir, "plans"), { recursive: true });
    await fs.writeFile(path.join(dir, "plans", "one.md"), "# plan\n\n- [ ] 1. first\n- [ ] 2. second\n");
    await run(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const pauseOn = (lifecycle, state, action) =>
  lifecycle.pause({ schemaVersion: 3, requestId: `pause-${action}`, workId: state.workId, sessionID: state.sessionID, expectedRevision: state.revision, boundary: { action, root: "." } });

test("typed prompts: only whole-prompt start-work, lit approve, lit deny and lit cancel are recognized", () => {
  assert.equal(typedStartArgument("start-work"), "");
  assert.equal(typedStartArgument("/start-work plans/one.md"), "plans/one.md");
  assert.equal(typedStartArgument("lit start work"), "");
  assert.equal(typedStartArgument("start-work init {\"schemaVersion\":3}"), undefined);
  assert.equal(typedStartArgument("start-work and then commit everything"), undefined);
  assert.equal(typedStartArgument("/start-work order-page"), "order-page");
  assert.equal(typedStartArgument("lit start work order-page."), "order-page");
  for (const verb of ["init", "resume", "cancel", "complete", "status"]) assert.equal(typedStartArgument(`start-work ${verb}`), undefined, verb);
  assert.equal(typedStartArgument("please start-work"), undefined);
  assert.equal(boundaryVerdict("lit approve"), "approve");
  assert.equal(boundaryVerdict("Lit deny."), "deny");
  assert.equal(boundaryVerdict("lit approve the push to main"), undefined);
  assert.equal(boundaryVerdict("I will lit approve later"), undefined);
  for (const text of ["lit cancel", "LIT CANCEL", "lit\tcancel", "  lit cancel!  ", "lit 취소", "lit 취소."]) assert.equal(typedCancel(text), true, text);
  for (const text of ["lit cancel the push", "please lit cancel", "lit-cancel", "litcancel", "cancel", "lit cancel?!x", `lit cancel${" ".repeat(600)}`]) assert.equal(typedCancel(text), false, text);
});

test("typed start-work resolves the only open plan and inits a bounded run with read, write and execute", async () => {
  await workspace(async (dir) => {
    const result = await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.equal(result.started, true);
    assert.match(result.text, /start-work began from plans\/one\.md/u);
    const state = await createBoundedAuthorityLifecycle(dir).read();
    assert.equal(state.status, "active");
    assert.equal(state.sessionID, "ses_a");
    assert.deepEqual(state.authority.grants.map((grant) => grant.action).sort(), ["execute", "read", "write"]);
    for (const grant of state.authority.grants) assert.equal(grant.root, dir);
    const again = await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.equal(again.started, false);
    assert.match(again.text, /already active/u);
  });
});

test("typed start-work names its plan, refuses an ambiguous or missing one and a path outside the workspace", async () => {
  await workspace(async (dir) => {
    await fs.writeFile(path.join(dir, "plans", "two.md"), "# plan\n\n- [ ] 1. other\n");
    const ambiguous = await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    assert.equal(ambiguous.started, false);
    assert.match(ambiguous.text, /no approved plan was found/u);
    const outside = await startTypedWork({ projectRoot: dir, sessionID: "ses_a", plan: "../escape.md" });
    assert.equal(outside.started, false);
    const named = await startTypedWork({ projectRoot: dir, sessionID: "ses_a", plan: "plans/two.md" });
    assert.equal(named.started, true);
  });
});

test("typed start-work finds an open plan by its name alone, with or without the date and .md", async () => {
  const body = "# plan\n\n- [ ] 1. other\n";
  for (const [file, typed] of [
    ["plans/order-page.md", "order-page"],
    ["plans/order-page.md", "order-page.md"],
    ["plans/2027-01-01-order-page.md", "order-page"],
    ["plans/2027-01-01-order-page.md", "2027-01-01-order-page"],
    [".litopencode/plans/order-page.md", "order-page"],
    ["plans/order-page.md", "plans/order-page"]
  ]) {
    await workspace(async (dir) => {
      await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
      await fs.writeFile(path.join(dir, file), body);
      const named = await startTypedWork({ projectRoot: dir, sessionID: "ses_a", plan: typed });
      assert.equal(named.started, true, `${typed}: ${named.text}`);
      assert.equal(named.plan, file);
      const again = await startTypedWork({ projectRoot: dir, sessionID: "ses_a", plan: typed });
      assert.equal(again.resumed, true, again.text);
    });
  }
});

test("a name that fits no open plan, or two, starts nothing and says what to type", async () => {
  await workspace(async (dir) => {
    const none = await startTypedWork({ projectRoot: dir, sessionID: "ses_a", plan: "order-page" });
    assert.equal(none.started, false);
    assert.match(none.text, /no plan with an open row is named order-page\. These plans have open rows: plans\/one\.md\./u);
    assert.match(none.text, /\/start-work <plan>/u);
    await fs.writeFile(path.join(dir, "plans", "2027-01-01-one.md"), "# plan\n\n- [ ] 1. other\n");
    const exact = await startTypedWork({ projectRoot: dir, sessionID: "ses_a", plan: "one" });
    assert.equal(exact.plan, "plans/one.md");
  });
  await workspace(async (dir) => {
    for (const day of ["01", "02"]) await fs.writeFile(path.join(dir, "plans", `2027-01-${day}-page.md`), "# plan\n\n- [ ] 1. other\n");
    const two = await startTypedWork({ projectRoot: dir, sessionID: "ses_a", plan: "page" });
    assert.equal(two.started, false);
    assert.match(two.text, /more than one open plan is named page: plans\/2027-01-01-page\.md, plans\/2027-01-02-page\.md\./u);
  });
});

test("lit approve resumes with exactly the pending boundary and widens nothing else", async () => {
  await workspace(async (dir) => {
    await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    const lifecycle = createBoundedAuthorityLifecycle(dir);
    // A grant names one exact root, so a boundary on a nested directory is outside the grants and pauses the run.
    await fs.mkdir(path.join(dir, "nested"));
    const state = await lifecycle.read();
    const paused = await lifecycle.pause({
      schemaVersion: 3, requestId: "pause-nested", workId: state.workId, sessionID: "ses_a", expectedRevision: state.revision, boundary: { action: "write", root: "nested" }
    });
    assert.equal(paused.outcome, "applied");
    const reply = await answerBoundary({ projectRoot: dir, sessionID: "ses_a", verdict: "approve" });
    assert.match(reply, /approved write on/u);
    const after = await lifecycle.read();
    assert.equal(after.status, "active");
    assert.equal(after.pendingBoundary, null);
  });
});

test("lit deny refuses the parked step and the run keeps going without pointing at lit cancel", async () => {
  await workspace(async (dir) => {
    await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    const lifecycle = createBoundedAuthorityLifecycle(dir);
    const state = await lifecycle.read();
    await fs.mkdir(path.join(dir, "nested"));
    const paused = await lifecycle.pause({
      schemaVersion: 3, requestId: "pause-nested", workId: state.workId, sessionID: "ses_a", expectedRevision: state.revision, boundary: { action: "write", root: "nested" }
    });
    assert.equal(paused.outcome, "applied");
    const reply = await answerBoundary({ projectRoot: dir, sessionID: "ses_a", verdict: "deny" });
    assert.match(reply, /refused 1 parked step/u);
    assert.match(reply, /keeps going/u);
    assert.doesNotMatch(reply, /lit cancel/u);
    const after = await lifecycle.read();
    assert.equal(after.status, "active");
    assert.equal(after.parkedBoundaries.length, 0);
    assert.equal(after.deniedBoundaries.length, 1);
  });
});

test("approve and deny change nothing when no root is pending, for another session, or after the run ended", async () => {
  await workspace(async (dir) => {
    assert.match(await answerBoundary({ projectRoot: dir, sessionID: "ses_a", verdict: "approve" }), /no run is open in this session, so `lit approve` ran nothing: nothing is parked/u);
    assert.match(await answerBoundary({ projectRoot: dir, sessionID: "ses_a", verdict: "deny" }), /no run is open in this session, so `lit deny` cleared 0 parked steps/u);
    await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    const before = await createBoundedAuthorityLifecycle(dir).read();
    assert.match(await answerBoundary({ projectRoot: dir, sessionID: "ses_a", verdict: "approve" }), /nothing is parked, so `lit approve` ran nothing/u);
    assert.match(await answerBoundary({ projectRoot: dir, sessionID: "ses_a", verdict: "deny" }), /nothing is parked, so `lit deny` cleared 0 parked steps/u);
    assert.equal((await createBoundedAuthorityLifecycle(dir).read()).revision, before.revision);
  });
});

test("a forbidden action can never become a pending boundary, so approve cannot grant it", async () => {
  await workspace(async (dir) => {
    await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    const lifecycle = createBoundedAuthorityLifecycle(dir);
    const state = await lifecycle.read();
    for (const action of ["commit", "push", "publish", "release", "version-bump", "host-config", "destructive"]) {
      await assert.rejects(() => pauseOn(lifecycle, state, action), /forbidden/u, action);
    }
    assert.equal((await lifecycle.read()).pendingBoundary, null);
    assert.match(await answerBoundary({ projectRoot: dir, sessionID: "ses_a", verdict: "approve" }), /nothing is parked/u);
  });
});

test("a stale approve is rejected: the run moved on between the read and the answer", async () => {
  await workspace(async (dir) => {
    await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    const lifecycle = createBoundedAuthorityLifecycle(dir);
    const state = await lifecycle.read();
    await fs.mkdir(path.join(dir, "nested"));
    const paused = await lifecycle.pause({
      schemaVersion: 3, requestId: "pause-nested", workId: state.workId, sessionID: "ses_a", expectedRevision: state.revision, boundary: { action: "write", root: "nested" }
    });
    assert.equal(paused.outcome, "applied");
    const first = await answerBoundary({ projectRoot: dir, sessionID: "ses_a", verdict: "approve" });
    assert.match(first, /approved/u);
    assert.match(await answerBoundary({ projectRoot: dir, sessionID: "ses_a", verdict: "approve" }), /nothing is parked/u);
  });
});

test("typed start-work through the chat hook and the command hook inits the run; the strict JSON path still works", async () => {
  await workspace(async (dir) => {
    const previous = process.env.XDG_CONFIG_HOME;
    process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
    const client = { session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }) } };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    try {
      const output = { message: { id: "msg_1", sessionID: "ses_a", role: "user" }, parts: [{ id: "prt_1", sessionID: "ses_a", messageID: "msg_1", type: "text", text: "start-work" }] };
      await hooks["chat.message"]({ sessionID: "ses_a", messageID: "msg_1", agent: "build" }, output);
      const text = output.parts.slice(1).map((part) => part.text).join("\n");
      assert.match(text, /start-work began from plans\/one\.md/u);
      assert.match(text, /<start-work-mode>/u);
      assert.doesNotMatch(text, /BLOCKED: Natural-language start-work activation/u, "a started run is not also called blocked");
      assert.equal((await createBoundedAuthorityLifecycle(dir).read()).status, "active");
      const planOutput = { message: { id: "msg_2", sessionID: "ses_b", role: "user" }, parts: [{ id: "prt_2", sessionID: "ses_b", messageID: "msg_2", type: "text", text: "start-work" }] };
      await hooks["chat.message"]({ sessionID: "ses_b", messageID: "msg_2", agent: "lit-plan" }, planOutput);
      assert.doesNotMatch(planOutput.parts.slice(1).map((part) => part.text).join("\n"), /began from/u);
      assert.match(planOutput.parts.slice(1).map((part) => part.text).join("\n"), /BLOCKED: Natural-language start-work activation/u);
    } finally {
      await hooks.dispose();
      if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
      else process.env.XDG_CONFIG_HOME = previous;
    }
  });
});

test("/start-work with a plan path inits the run through the command hook", async () => {
  await workspace(async (dir) => {
    const previous = process.env.XDG_CONFIG_HOME;
    process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client: {} });
    try {
      const output = { parts: [] };
      await hooks["command.execute.before"]({ command: "start-work", sessionID: "ses_a", arguments: "plans/one.md" }, output);
      assert.match(output.parts.map((part) => part.text).join("\n"), /start-work began from plans\/one\.md/u);
      assert.equal((await createBoundedAuthorityLifecycle(dir).read()).status, "active");
    } finally {
      await hooks.dispose();
      if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
      else process.env.XDG_CONFIG_HOME = previous;
    }
  });
});

// D-X1: the text the model gets and the guard must say one thing about a push row: make the call, the guard
// parks it as an [X] step, the run goes on. No line may tell the model to leave it uncalled or to write BLOCKED.
test("the start text tells the model to make a push, tag, publish or bump call so the guard parks it", async () => {
  await workspace(async (dir) => {
    const previous = process.env.XDG_CONFIG_HOME;
    process.env.XDG_CONFIG_HOME = pinAsk(path.join(dir, "xdg"));
    try {
      await fs.writeFile(path.join(dir, "plans", "one.md"), "# plan\n\nRun charter: commit on feat/x in .\n\n- [ ] 1. first\n- [ ] 2. publish with git pu" + "sh origin main\n");
      const result = await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
      assert.equal(result.started, true);
      assert.match(result.text, /push, tag, publish, release or version[^.]*make the shell call[^.]*guard parks it/u);
      assert.match(result.text, /do not write `BLOCKED:` for it/u);
      assert.doesNotMatch(result.text, /need a separate yes from the user/u);
      assert.doesNotMatch(result.text, /never push, tag, publish, reset or a version bump/u);
    } finally {
      if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
      else process.env.XDG_CONFIG_HOME = previous;
    }
  });
});

// D-X2: the model must not read the plugin's installed code to learn the progress fence. The fields live in the
// skill, the implementation agents' prompts and the start text, and the skill's own example must parse.
test("the progress fence fields are in the start text, the agent prompts and a skill example that parses", async () => {
  const fields = ["schemaVersion", "workId", "revision", "progressId", "summary", "boundary", "litopencode-progress"];
  await workspace(async (dir) => {
    const started = await startTypedWork({ projectRoot: dir, sessionID: "ses_a" });
    for (const field of fields) assert.ok(started.text.includes(field), `start text names ${field}`);
  });
  for (const id of ["lit-implement", "lit-loop"]) {
    const prompt = litOpenCodeDefaultAgents.find((agent) => agent.id === id).prompt;
    for (const field of fields) assert.ok(prompt.includes(field), `${id} prompt names ${field}`);
  }
  const skill = await fs.readFile(path.join(import.meta.dirname, "..", "skills", "start-work", "SKILL.md"), "utf8");
  const example = /```json\n(\{[^`]*"progressId"[^`]*\})\n```/u.exec(skill);
  assert.ok(example !== null, "the skill carries the progress JSON example");
  const parsed = parseFencedProgress(`LIT\n\n\`\`\`litopencode-progress\n${example[1]}\n\`\`\`\n`);
  assert.ok(parsed !== undefined, "the skill example is a valid progress fence");
  assert.deepEqual(Object.keys(parsed).sort(), ["boundary", "progressId", "revision", "schemaVersion", "summary", "workId"]);
});

test("the start-work skill says a push row is a shell call the guard parks, never a step left uncalled", async () => {
  const skill = await fs.readFile(path.join(import.meta.dirname, "..", "skills", "start-work", "SKILL.md"), "utf8");
  assert.match(skill, /make the shell call[^.]*the guard parks it as tier X/u);
  assert.doesNotMatch(skill, /so they are never parked and never granted/u);
  assert.doesNotMatch(skill, /^- Do not publish, tag, push, commit, version-bump, write host config, or relax permissions without explicit user approval\.$/mu);
});
