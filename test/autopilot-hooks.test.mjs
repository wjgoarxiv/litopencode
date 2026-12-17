// Host wiring of the start-work autopilot: patch bodies are guarded file by file, and no autopilot message
// adds more than its cap to the model's context (scenarios.md C-4 and C-6).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { applyTrustedStartWorkDirective } from "../src/bounded-authority-hooks.ts";
import { autopilotContextCap, createAutopilotRuntime, patchTargets } from "../src/autopilot-hooks.ts";
import { lifecyclePaths } from "../src/bounded-authority.ts";
import { createLitOpenCodePlugin } from "../src/server.ts";
import { pinAsk } from "../test-support/ask-config-home.mjs";

const sessionID = "ses_owner";

async function started(rows, doneCheck) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-autopilot-hooks-")));
  fs.writeFileSync(path.join(root, "PLAN.md"), ["# Plan", "", "## Todos", ...rows, "", ...(doneCheck === undefined ? [] : ["## Done when", "", `check: \`${doneCheck}\``]), ""].join("\n"));
  await applyTrustedStartWorkDirective(root, sessionID, {
    action: "init",
    // A read-only run, so a file step such as `touch fresh.txt` parks as [B] instead of running unasked.
    payload: { schemaVersion: 3, requestId: "init-1", expectedRevision: 0, planPath: "PLAN.md", worktree: null, authorized: true, authority: [{ action: "read", root: "." }] }
  });
  const runtime = createAutopilotRuntime({ projectRoot: root, directory: root });
  return { root, runtime, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test("patchTargets reads every file a patch body names", () => {
  const body = [
    "*** Begin Patch", "*** Add File: src/new.mjs", "+x", "*** Update File: src/a.mjs", "*** Move to: src/b.mjs", "*** Delete File: old.txt", "*** End Patch",
    "--- a/docs/x.md", "+++ b/docs/x.md", "--- /dev/null", "+++ b/created.md"
  ].join("\n");
  assert.deepEqual([...patchTargets(body)].sort(), ["created.md", "docs/x.md", "old.txt", "src/a.mjs", "src/b.mjs", "src/new.mjs"].sort());
});

test("C-4: a patch that touches the run's state or .git is refused, and a patch naming no file is refused", async () => {
  const run = await started(["- [ ] 1. row"]);
  try {
    const call = (tool) => ({ tool, sessionID, callID: `c-${tool}` });
    await assert.rejects(run.runtime.beforeTool(call("apply_patch"), { patchText: "*** Begin Patch\n*** Add File: .litopencode/litgoal/lit-loop/autopilot.json.digest\n+0\n*** End Patch" }), /refused/u);
    await assert.rejects(run.runtime.beforeTool(call("patch"), { patchText: "--- a/.git/hooks/pre-commit\n+++ b/.git/hooks/pre-commit\n" }), /refused/u);
    await assert.rejects(run.runtime.beforeTool(call("apply_patch"), { patchText: "nothing a guard can read" }), /names no file/u);
    await run.runtime.beforeTool(call("apply_patch"), { patchText: "*** Begin Patch\n*** Add File: src/ok.mjs\n+0\n*** End Patch" });
  } finally {
    run.cleanup();
  }
});

test("while a run is live the goal-propose check goes through the shell guard: what it would park is refused, anything else is not its business", async () => {
  const run = await started(["- [ ] 1. row"]);
  try {
    const call = (id) => ({ tool: "litwork", sessionID, callID: id });
    const propose = (check) => ({ action: "goal-propose", check, objective: "make it pass" });
    await assert.rejects(run.runtime.beforeTool(call("g1"), propose("npm run release")), /parked \[X\]/u);
    await assert.rejects(run.runtime.beforeTool(call("g2"), propose("node ../../outside/tool.mjs --out=/tmp/x")), /parked|refused/u);
    const state = JSON.parse(fs.readFileSync(run.runtime.autopilot.stateFile, "utf8"));
    assert.equal(state.parked.some((step) => step.command === "npm run release"), true, "the refused check is listed for the user like any parked step");
    await run.runtime.beforeTool(call("g3"), { action: "status" });
    await run.runtime.beforeTool(call("g4"), { action: "goal-propose", objective: "no check given" });
    await run.runtime.beforeTool({ tool: "litwork", sessionID: "ses_unrelated", callID: "g5" }, propose("npm run release"));
  } finally {
    run.cleanup();
  }
});

test("9.157: the goal-propose check runs during a run only when it would itself run under the guard", async () => {
  const call = (id) => ({ tool: "litwork", sessionID, callID: id });
  const propose = (check) => ({ action: "goal-propose", check, objective: "make it pass" });
  const outward = `${["git", "pu" + "sh"].join(" ")} origin HEAD`;
  const bad = await started(["- [ ] 1. row"], outward);
  try {
    await assert.rejects(bad.runtime.beforeTool(call("h1"), propose(outward)), /parked \[X\]/u, "a plan whose check is an outward step parks the goal check like any call");
    const state = JSON.parse(fs.readFileSync(bad.runtime.autopilot.stateFile, "utf8"));
    assert.equal(state.parked.some((step) => step.command === outward), true, "the refused check is listed for the user");
  } finally {
    bad.cleanup();
  }
  for (const check of ["node check.mjs; rm -rf data", "node check.mjs && echo $HOME"]) {
    const chained = await started(["- [ ] 1. row"], check);
    try {
      await assert.rejects(chained.runtime.beforeTool(call("h2"), propose(check)), /parked|refused/u, `a plan whose check is \`${check}\` parks the goal check`);
    } finally {
      chained.cleanup();
    }
  }
  const good = await started(["- [ ] 1. row"], "node check.mjs");
  try {
    fs.writeFileSync(path.join(good.root, "check.mjs"), "process.exit(0);\n");
    await good.runtime.beforeTool(call("h3"), propose("node check.mjs"));
    await assert.rejects(good.runtime.beforeTool(call("h4"), propose(outward)), /parked \[X\]/u, "another check than the plan's still faces the guard");
  } finally {
    good.cleanup();
  }
});

async function inboxOf(runtime) {
  for (let turn = 0; turn < 4; turn += 1) {
    const decision = await runtime.turnEnd(sessionID);
    if (decision.kind === "wrap-up") return decision;
  }
  throw new Error("no inbox");
}

test("C-6: the inbox fits the context cap by construction; long rows are clipped", async () => {
  const run = await started([`- [ ] 1. ${"x".repeat(9000)}`, "  BLOCKED: waits for the user"]);
  try {
    const decision = await inboxOf(run.runtime);
    assert.ok(Buffer.byteLength(decision.text, "utf8") <= autopilotContextCap, `${Buffer.byteLength(decision.text, "utf8")} bytes`);
    assert.match(decision.text, /x…/u);
  } finally {
    run.cleanup();
  }
});

test("the snapshot holds only the steps the inbox shows, so lit approve x never runs an unseen step", async () => {
  const run = await started(["- [ ] 1. row", "  BLOCKED: waits for the user"]);
  try {
    const call = (id) => ({ tool: "bash", sessionID, callID: id });
    const long = (n) => `git pu${"sh"} origin ${"b".repeat(1400)}${n}`;
    for (const n of [1, 2, 3, 4, 5, 6]) await assert.rejects(run.runtime.beforeTool(call(`c${n}`), { command: long(n) }), /parked \[X\]/u);
    const inbox = await inboxOf(run.runtime);
    assert.ok(Buffer.byteLength(inbox.text, "utf8") <= autopilotContextCap);
    const state = JSON.parse(fs.readFileSync(run.runtime.autopilot.stateFile, "utf8"));
    assert.equal(state.parked.length, 6);
    assert.ok(state.snapshot.steps.length >= 1 && state.snapshot.steps.length < 6, `${state.snapshot.steps.length} shown`);
    for (const step of state.snapshot.steps) assert.ok(inbox.text.includes(step.command), "every snapshot step is in the shown text in full");
    const unseen = state.parked.filter((step) => !state.snapshot.steps.some((shown) => shown.id === step.id));
    for (const step of unseen) assert.equal(inbox.text.includes(step.command), false, "an unseen step is not in the text");
    assert.match(inbox.text, /\(\d+ more \[X\] steps? (?:is|are) parked and not in this list; they stay parked for the next one\.\)/u);
  } finally {
    run.cleanup();
  }
});

test("a plain prompt or a side lit route mid-run does not switch the guard off", async () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-autopilot-side-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = pinAsk(path.join(root, "xdg"));
  const { createLitOpenCodePlugin } = await import("../src/server.ts");
  fs.mkdirSync(path.join(root, "plans"));
  fs.writeFileSync(path.join(root, "plans", "p.md"), "# p\n\n## Todos\n\n- [ ] 1. a\n");
  const client = { session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async () => ({ data: {} }) } };
  const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: root, worktree: root, client });
  const send = async (text, id) => {
    const output = { message: { id, sessionID, role: "user" }, parts: [{ id: `p_${id}`, sessionID, messageID: id, type: "text", text }] };
    await hooks["chat.message"]({ sessionID, messageID: id, agent: "build" }, output);
  };
  const push = (id) => hooks["tool.execute.before"]({ tool: "bash", sessionID, callID: id }, { args: { command: "git pu" + "sh origin main" } });
  try {
    await send("start-work plans/p.md", "m1");
    await assert.rejects(push("c1"), /parked \[X\]/u);
    for (const [index, text] of ["thanks, carry on", "lit fix the typo in the readme", "lit loop tidy the tests", "lit-handoff", "lit plan the next step"].entries()) {
      await send(text, `m${index + 2}`);
      await assert.rejects(push(`c${index + 2}`), /already parked|parked \[X\]/u, text);
    }
  } finally {
    await hooks.dispose();
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the guard fails closed: an unreadable run file, a state write error or a failed parent lookup refuses the call", async () => {
  const bash = (id, command = "git pu" + "sh origin main") => [{ tool: "bash", sessionID, callID: id }, { command }];
  const corrupt = await started(["- [ ] 1. row"]);
  try {
    fs.writeFileSync(lifecyclePaths(corrupt.root).lifecycleStateFile, "{not json");
    await assert.rejects(corrupt.runtime.beforeTool(...bash("c1", "cat PLAN.md")), /could not read the run state/u);
  } finally {
    corrupt.cleanup();
  }
  const stuck = await started(["- [ ] 1. row"]);
  try {
    fs.rmSync(stuck.runtime.autopilot.stateFile, { force: true });
    fs.mkdirSync(path.join(stuck.runtime.autopilot.stateFile, "blocker"), { recursive: true });
    await assert.rejects(stuck.runtime.beforeTool(...bash("c2")));
  } finally {
    stuck.cleanup();
  }
  const lane = await started(["- [ ] 1. row"]);
  try {
    const runtime = createAutopilotRuntime({ projectRoot: lane.root, directory: lane.root, getSession: async () => { throw new Error("lookup failed"); } });
    await assert.rejects(runtime.beforeTool({ tool: "bash", sessionID: "ses_child", callID: "c3" }, { command: "git pu" + "sh origin main" }), /could not check which run/u);
    await assert.rejects(runtime.beforeTool({ tool: "write", sessionID: "ses_child", callID: "c4" }, { filePath: "x.txt" }), /could not check which run/u);
  } finally {
    lane.cleanup();
  }
});

test("B8: every guard refusal opens with Not a crash, then gives its reason", async () => {
  const run = await started(["- [ ] 1. row"]);
  const lead = "Not a crash: LitOpenCode's start-work guard stopped this call on purpose. ";
  const message = async (tool, args) => {
    try {
      await run.runtime.beforeTool({ tool, sessionID, callID: `c${Math.random()}` }, args);
    } catch (error) {
      return error.message;
    }
    assert.fail(`${tool} ${JSON.stringify(args)} was not refused`);
  };
  try {
    const cases = [
      ["park", await message("bash", { command: "touch fresh.txt" }), /parked \[B\] `touch fresh\.txt`/u],
      ["already parked", await message("bash", { command: "touch fresh.txt" }), /already parked for the user/u],
      ["refuse", await message("bash", { command: "cat ~/.ssh/config" }), /refused `cat ~\/\.ssh\/config`/u],
      ["split", await message("bash", { command: "cat PLAN.md; echo \"exit=$?\"" }), /refused only for its shape/u],
      ["too long", await message("bash", { command: `git pu${"sh"} ${"a".repeat(5000)}` }), /the limit is 4096/u],
      ["write", await message("write", { filePath: ".git/config" }), /refused this write/u],
      ["patch", await message("apply_patch", { patchText: "nothing a guard can read" }), /names no file/u]
    ];
    for (let index = 0; index < 16; index += 1) await message("bash", { command: `git ta${"g"} v${index}` });
    cases.push(["full list", await message("bash", { command: "git ta" + "g v16" }), /irreversible commands already wait for the user's OK/u]);
    await run.runtime.autopilot.turnEnd({ sessionID });
    await run.runtime.autopilot.answerPrompt({ sessionID, text: "lit deny", typed: true });
    cases.push(["denied", await message("bash", { command: "touch fresh.txt" }), /The user denied/u]);
    for (const [name, text, reason] of cases) {
      assert.ok(text.startsWith(lead), `${name}: ${text}`);
      assert.match(text.slice(lead.length), reason, name);
    }
  } finally {
    run.cleanup();
  }
});

test("a shell command over 4 KB is refused and never stored", async () => {
  const run = await started(["- [ ] 1. row"]);
  try {
    await assert.rejects(run.runtime.beforeTool({ tool: "bash", sessionID, callID: "c1" }, { command: `git pu${"sh"} origin ${"a".repeat(5000)}` }), /the limit is 4096\. Nothing was stored/u);
    const state = fs.existsSync(run.runtime.autopilot.stateFile) ? JSON.parse(fs.readFileSync(run.runtime.autopilot.stateFile, "utf8")) : { parked: [] };
    assert.equal(state.parked.length, 0);
  } finally {
    run.cleanup();
  }
});

test("after a replay the redrawn inbox is budgeted after the replay lines, and fits with only shown steps listed", async () => {
  const run = await started(["- [ ] 1. row", "  BLOCKED: waits for the user"]);
  try {
    const long = (n) => `git pu${"sh"} origin ${"b".repeat(1300)}${n}`;
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) await assert.rejects(run.runtime.beforeTool({ tool: "bash", sessionID, callID: `c${n}` }, { command: long(n) }), /parked \[X\]/u);
    await inboxOf(run.runtime);
    const answer = await run.runtime.answer(sessionID, "lit approve x", true);
    assert.equal(answer.handled, true);
    assert.match(answer.reply, /Replayed the \[X\] steps/u);
    assert.match(answer.reply, /Still parked:/u);
    assert.ok(Buffer.byteLength(answer.reply, "utf8") <= autopilotContextCap, `${Buffer.byteLength(answer.reply, "utf8")} bytes`);
    assert.doesNotMatch(answer.reply, /\[cut at/u, "nothing was cut by the backstop");
    const state = JSON.parse(fs.readFileSync(run.runtime.autopilot.stateFile, "utf8"));
    const redrawn = answer.reply.slice(answer.reply.indexOf("Still parked:"));
    for (const step of state.snapshot.steps) assert.ok(redrawn.includes(step.command), "every step of the new list is shown in full");
  } finally {
    run.cleanup();
  }
});

// B2: the driver's own prompts come back through chat.message. Echoed row text must not start a route.
const routedRow = "lit plan the refactor, then run review-work on it";
const routedPlan = `# p\n\n## Todos\n\n- [ ] 1. ${routedRow}\n\n## Done when\n\ncheck: \`node check.mjs\`\n`;

async function withPlugin(fn) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-autopilot-own-text-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = pinAsk(path.join(dir, "xdg"));
  fs.mkdirSync(path.join(dir, "plans"));
  fs.writeFileSync(path.join(dir, "plans", "p.md"), routedPlan);
  fs.writeFileSync(path.join(dir, "check.mjs"), "process.exit(0);\n");
  const prompts = [];
  const client = {
    session: {
      get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }),
      promptAsync: async (input) => { prompts.push(input); return { data: {} }; }
    },
    tui: { showToast: async () => ({ data: true }) }
  };
  const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
  const send = async (text, id, synthetic = false) => {
    const output = { message: { id, sessionID, role: "user" }, parts: [{ id: `p_${id}`, sessionID, messageID: id, type: "text", text, ...(synthetic ? { synthetic: true } : {}) }] };
    await hooks["chat.message"]({ sessionID, messageID: id, agent: "build" }, output);
    return output.parts.slice(1);
  };
  const idle = () => hooks.event({ event: { type: "session.idle", properties: { sessionID } } });
  try {
    await fn({ dir, prompts, send, idle, hooks });
  } finally {
    await hooks.dispose();
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("OpenCode 1: a turn the user stopped is not driven on until their next prompt", async () => {
  await withPlugin(async ({ prompts, send, idle, hooks }) => {
    await send("start-work plans/p.md", "m1");
    await hooks.event({ event: { type: "session.error", properties: { sessionID, error: { name: "MessageAbortedError", data: { message: "aborted" } } } } });
    await idle();
    assert.equal(prompts.length, 0, "the stop is not answered with another turn");
    await send("use the second parser instead", "m2");
    await idle();
    assert.equal(prompts.length, 1, "the next turn end drives the run again");
  });
});

/** A part that starts a route: an activation mark (which carries any skill plan) or a suggestion note. */
function routeParts(parts) {
  return parts.filter((part) => {
    const mark = part.metadata?.litopencode;
    return mark?.typed === "suggestion" || (mark?.trigger !== undefined && mark.typed === undefined);
  });
}

test("v1 B2: a continuation that echoes a row naming refactor, review-work and lit plan starts no route", async () => {
  await withPlugin(async ({ prompts, send, idle }) => {
    assert.ok((await send("start-work plans/p.md", "m1")).length > 0);
    await idle();
    const continuation = prompts.at(-1).body;
    assert.equal(continuation.noReply, undefined);
    assert.ok(continuation.parts[0].text.includes(routedRow), "the continuation echoes the row");
    assert.deepEqual(routeParts(await send(continuation.parts[0].text, "m2")), []);
    assert.deepEqual(routeParts(await send(continuation.parts[0].text, "m3", true)), [], "the same text as a synthetic part");
  });
});

test("v1 B2: a noReply inbox that names the same words starts no route", async () => {
  await withPlugin(async ({ dir, prompts, send, idle, hooks }) => {
    await send("start-work plans/p.md", "m1");
    await assert.rejects(hooks["tool.execute.before"]({ tool: "bash", sessionID, callID: "c1" }, { args: { command: "git pu" + "sh origin main" } }), /parked \[X\]/u);
    fs.writeFileSync(path.join(dir, "plans", "p.md"), routedPlan.replace("- [ ]", "- [x]"));
    await idle();
    const inbox = prompts.at(-1).body;
    assert.equal(inbox.noReply, true);
    const text = `${inbox.parts[0].text}\n${routedRow}`;
    assert.deepEqual(routeParts(await send(text, "m2")), []);
  });
});

test("v1 B2: a user prompt with the same words still routes", async () => {
  await withPlugin(async ({ send }) => {
    const added = await send(routedRow, "m1");
    assert.ok(added.some((part) => part.metadata?.litopencode?.trigger === "lit"), JSON.stringify(added.map((part) => part.metadata)));
  });
});

test("S13: a running lane holds completion, a 30-minute lane names lit lane-finalize, only the owner session closes it", async () => {
  const run = await started(["- [x] 1. row"]);
  try {
    await run.runtime.beforeTool({ tool: "task", sessionID, callID: "call_slow" }, { prompt: "x" });
    const held = await run.runtime.turnEnd(sessionID);
    assert.equal(held.kind, "continue", "a running lane keeps the run open");
    const old = await run.runtime.autopilot.turnEnd({ sessionID, lanes: [{ id: "call_slow", startedAt: Date.now() - 31 * 60_000 }] });
    assert.match(old.text, /lit lane-finalize call_slow/u, "the 30-minute note names the close command");
    const other = await run.runtime.answer("ses_other", "lit lane-finalize call_slow", true);
    assert.equal(other.handled, true);
    assert.match(other.reply, /only the session that owns the run/u);
    assert.equal((await run.runtime.turnEnd(sessionID)).kind !== "done", true, "another session closed nothing");
    const relayed = await run.runtime.answer(sessionID, "lit lane-finalize call_slow", false);
    assert.equal(relayed.handled === true && /Closed lane/u.test(relayed.reply), false, "only a typed answer closes a lane");
    const unknown = await run.runtime.answer(sessionID, "lit lane-finalize call_none", true);
    assert.match(unknown.reply, /No running lane call_none/u);
    const closed = await run.runtime.answer(sessionID, "lit lane-finalize call_slow", true);
    assert.match(closed.reply, /Closed lane call_slow/u);
    assert.equal((await run.runtime.turnEnd(sessionID)).kind, "done");
  } finally {
    run.cleanup();
  }
});

test("S15: another session may read but not change the project while the owner is active; after 2 idle hours it is not limited", async () => {
  const run = await started(["- [ ] 1. row"]);
  try {
    const other = { tool: "edit", sessionID: "ses_other", callID: "o1" };
    await assert.rejects(run.runtime.beforeTool(other, { filePath: path.join(run.root, "x.txt") }), /belongs to another session \(last activity \d+m ago\)[\s\S]*idle for 2 hours/u);
    await assert.rejects(run.runtime.beforeTool({ tool: "bash", sessionID: "ses_other", callID: "o2" }, { command: "touch x.txt" }), /belongs to another session/u);
    await run.runtime.beforeTool({ tool: "bash", sessionID: "ses_other", callID: "o3" }, { command: "cat PLAN.md" });
    const later = createAutopilotRuntime({ projectRoot: run.root, directory: run.root, now: () => Date.now() + 2 * 60 * 60_000 + 5 * 60_000 });
    await later.beforeTool(other, { filePath: path.join(run.root, "x.txt") });
  } finally {
    run.cleanup();
  }
});

test("S15: start-work in another session takes the run over only once it has been idle for 2 hours", async () => {
  const { startTypedWork } = await import("../src/start-work-typed.ts");
  const { createBoundedAuthorityLifecycle } = await import("../src/bounded-authority.ts");
  const run = await started(["- [ ] 1. row"]);
  try {
    const refused = await startTypedWork({ projectRoot: run.root, sessionID: "ses_other", plan: "PLAN.md" });
    assert.equal(refused.started, false);
    assert.match(refused.text, /belongs to another session \(last activity \d+m ago\)/u);
    assert.equal((await createBoundedAuthorityLifecycle(run.root).read()).sessionID, sessionID, "a live run is never taken over");
    const later = () => new Date(Date.now() + 2 * 60 * 60_000 + 5 * 60_000);
    const taken = await startTypedWork({ projectRoot: run.root, sessionID: "ses_other", plan: "PLAN.md", options: { now: later } });
    assert.equal(taken.started, true, taken.text);
    assert.match(taken.text, /Took over the start-work run of another session, idle for 2h 0\dm/u);
    const state = await createBoundedAuthorityLifecycle(run.root).read();
    assert.equal(state.sessionID, "ses_other");
    assert.equal(state.status, "active");
  } finally {
    run.cleanup();
  }
});

test("S17: lit check-back is a report-only turn from saved state, quiet when nothing changed; nothing is ever scheduled", async () => {
  const run = await started(["- [x] 1. first", "- [ ] 2. second"]);
  try {
    const first = await run.runtime.answer(sessionID, "lit check-back", true);
    assert.equal(first.handled, true);
    assert.match(first.reply, /^LitOpenCode check-back \(report only\)/u);
    assert.match(first.reply, /start-work: 1 of 2 rows done/u);
    assert.doesNotMatch(first.reply, /\d{1,2}:\d{2}/u, "no clock values, so the same state gives the same words");
    await assert.rejects(run.runtime.beforeTool({ tool: "edit", sessionID, callID: "cb1" }, { filePath: path.join(run.root, "x.txt") }), /check-back turn is report-only/u);
    await assert.rejects(run.runtime.beforeTool({ tool: "bash", sessionID, callID: "cb2" }, { command: "touch x.txt" }), /check-back turn is report-only/u);
    await assert.rejects(run.runtime.beforeTool({ tool: "task", sessionID, callID: "cb3" }, { prompt: "x" }), /check-back turn is report-only/u);
    await run.runtime.beforeTool({ tool: "bash", sessionID, callID: "cb4" }, { command: "cat PLAN.md" });
    const same = await run.runtime.answer(sessionID, "lit check-back", true);
    assert.match(same.reply, /Nothing changed since the last check-back/u);
    fs.writeFileSync(path.join(run.root, "PLAN.md"), fs.readFileSync(path.join(run.root, "PLAN.md"), "utf8").replace("- [ ] 2.", "- [x] 2."));
    const changed = await run.runtime.answer(sessionID, "lit check-back", true);
    assert.match(changed.reply, /2 of 2 rows done/u);
    // Any other typed prompt ends the report-only turn.
    await run.runtime.answer(sessionID, "thanks, carry on", true);
    await run.runtime.beforeTool({ tool: "bash", sessionID, callID: "cb5" }, { command: "cat PLAN.md" });
    const relayed = await run.runtime.answer(sessionID, "lit check-back", false);
    assert.equal(relayed.handled === true && /check-back/u.test(relayed.reply), false, "only a typed check-back counts");
  } finally {
    run.cleanup();
  }
});
