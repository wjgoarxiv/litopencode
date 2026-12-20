// lit-crucible's three jobs: the packet before a plan, a premortem of a plan, a check of a run under way.
// Each test drives the real plugin hooks in a throwaway project; the planted plans carry no faults, the modes
// are read from what exists in the project.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createAutopilot } from "../src/autopilot.ts";
import { applyTrustedStartWorkDirective } from "../src/bounded-authority-hooks.ts";
import { crucibleModeText, judgeCrucible, pointsAtPlan } from "../src/crucible-mode.ts";
import { hasPendingConsent } from "../src/goal-pipeline.ts";
import { createPlanDraftSaver } from "../src/plan-draft-save.ts";
import { createLitOpenCodePlugin } from "../src/server.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { createFakeV2Context } from "../test-support/opencode-v2-fake.mjs";

const root = path.resolve(import.meta.dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const bytes = (value) => Buffer.byteLength(value, "utf8");

const rows = (ticked = 0, total = 3) => Array.from({ length: total }, (_, index) => `- [${index < ticked ? "x" : " "}] ${index + 1}. Row ${index + 1} — Action: do it; Output: a file; Verification: node check.mjs`).join("\n");
const planText = (ticked = 0, total = 3) => `# Demo plan\n\n## TODOs\n${rows(ticked, total)}\n\n## Done when\n\ncheck: \`node check.mjs\`\n`;

function project(plans = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-crucible-")));
  fs.mkdirSync(path.join(dir, "plans"), { recursive: true });
  fs.writeFileSync(path.join(dir, "check.mjs"), "process.exit(0);\n");
  for (const [name, text] of Object.entries(plans)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

async function withPlugin(plans, run) {
  const p = project(plans);
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(p.dir, "xdg");
  const sent = [];
  const client = { session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async (request) => { sent.push(request.body.parts.map((part) => part.text).join("\n")); return {}; } } };
  const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: p.dir, worktree: p.dir, client });
  let counter = 0;
  const send = async (text, sessionID = "ses_a", agent = "lit-loop") => {
    counter += 1;
    const messageID = `msg_${counter}`;
    const output = { message: { id: messageID, sessionID, role: "user" }, parts: [{ id: `prt_${counter}`, sessionID, messageID, type: "text", text }] };
    await hooks["chat.message"]({ sessionID, messageID, agent }, output);
    return output.parts.slice(1).filter((part) => !part.id.startsWith("prt_litopencode_suggestion_")).map((part) => part.text).join("\n");
  };
  const idle = async (sessionID = "ses_a", reply = "") => {
    if (reply !== "") await hooks["experimental.text.complete"]({ sessionID, messageID: "m", partID: "p" }, { text: reply });
    await hooks.event({ event: { type: "session.idle", properties: { sessionID } } });
  };
  try {
    await run({ dir: p.dir, hooks, send, idle, sent });
  } finally {
    await hooks.dispose();
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    p.cleanup();
  }
}

const startRun = (dir, sessionID, plan) => applyTrustedStartWorkDirective(dir, sessionID, {
  action: "init",
  payload: { schemaVersion: 3, requestId: "init-1", expectedRevision: 0, planPath: plan, worktree: null, authorized: true, authority: [{ action: "read", root: "." }] }
});
const stackOf = (dir, sessionID) => JSON.parse(fs.readFileSync(path.join(dir, ".litopencode", "workflow-stack", `${sessionID}.json`), "utf8")).frames.map((frame) => `${frame.skill}:${frame.status}`);
const modeLine = (text) => /Crucible mode: [^\n]*/u.exec(text)?.[0];

test("the pointing words: bare, the plan, the run; a brief of its own is not", () => {
  for (const prompt of ["lit-crucible", "$lit-crucible", "lit-crucible the plan", "lit-crucible premortem", "hyperplan", "lit-crucible 이 계획 점검해줘", "lit 압박 테스트", "lit-crucible mid-run check", "lit crucible premortem please", "lit-crucible the premortem of the plan", "lit-crucible 사전 부검 해줘"]) {
    assert.equal(pointsAtPlan(prompt), true, prompt);
  }
  for (const prompt of ["lit-crucible a new billing export for the admin page", "lit-crucible stress-test moving sessions to redis", "lit-crucible 결제 내보내기 기능 새로 만들기", "lit crucible add a check-in screen to the gym app", "lit crucible a daily check-in feature for the mobile app", "lit crucible premortem for a new billing export", "lit-crucible mid-run notifications for the chat app"]) {
    assert.equal(pointsAtPlan(prompt), false, prompt);
  }
});

test("judgeCrucible: no plan and a brief of its own are the packet; one open plan is a premortem; ticked rows are a mid-run check", async () => {
  const p = project();
  try {
    const ask = (prompt, sessionID = "ses_a") => judgeCrucible({ projectRoot: p.dir, sessionID, prompt });
    assert.equal(await ask("lit-crucible"), undefined, "no plan at all");
    fs.writeFileSync(path.join(p.dir, "plans", "demo.md"), planText());
    assert.deepEqual(await ask("lit-crucible"), { mode: "premortem", plan: "plans/demo.md", ticked: 0, open: 3, running: false });
    assert.equal(await ask("lit-crucible a new billing export"), undefined, "a brief of its own, even with an open plan");
    fs.writeFileSync(path.join(p.dir, "plans", "demo.md"), planText(1));
    assert.deepEqual(await ask("lit-crucible"), { mode: "mid-run", plan: "plans/demo.md", ticked: 1, open: 2, running: false });
    fs.writeFileSync(path.join(p.dir, "plans", "demo.md"), planText(3));
    assert.equal(await ask("lit-crucible"), undefined, "a finished plan is not open");
  } finally {
    p.cleanup();
  }
});

test("judgeCrucible: a short hand-written checklist counts, as start-work counts it", async () => {
  const p = project({ "plans/short.md": "# Short\n\n- [ ] 1. First\n- [ ] 2. Second\n" });
  try {
    assert.equal((await judgeCrucible({ projectRoot: p.dir, sessionID: "s", prompt: "lit-crucible" }))?.plan, "plans/short.md");
  } finally {
    p.cleanup();
  }
});

test("judgeCrucible: a path in the prompt wins; several open plans and no path ask; a plan outside the project names nothing", async () => {
  const p = project({ "plans/alpha.md": planText(), "plans/beta.md": planText(1), ".litopencode/plans/drafts/2026-12-20-gamma.md": planText() });
  const outside = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-crucible-out-")));
  fs.mkdirSync(path.join(outside, "plans"));
  fs.writeFileSync(path.join(outside, "plans", "x.md"), planText());
  try {
    const ask = (prompt) => judgeCrucible({ projectRoot: p.dir, sessionID: "ses_a", prompt });
    const undecided = await ask("lit-crucible");
    assert.equal(undecided.mode, "ask");
    assert.equal(undecided.plans.length, 3);
    assert.equal((await ask("lit-crucible plans/alpha.md")).mode, "premortem");
    assert.equal((await ask("lit-crucible plans/beta.md before we go on")).mode, "mid-run");
    assert.equal((await ask("lit-crucible .litopencode/plans/drafts/2026-12-20-gamma.md")).plan, ".litopencode/plans/drafts/2026-12-20-gamma.md");
    assert.deepEqual(await ask("lit-crucible plans/gone.md"), { mode: "missing", plan: "plans/gone.md" }, "a path that is not there is said not to be found");
    assert.equal((await ask(`lit-crucible ${path.relative(p.dir, path.join(outside, "plans", "x.md"))}`)).mode, "missing", "a path outside the project");
    assert.equal((await ask(`lit-crucible ${path.join(outside, "plans", "x.md")}`)).mode, "missing", "an absolute path outside the project");
    assert.match(crucibleModeText(undecided, false), /^Crucible mode: undecided\. Several plans are open \(.*\); ask which one in one question and stop\./u);
  } finally {
    p.cleanup();
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test("judgeCrucible: this session's run comes before the draft waiting for a yes and before other open plans", async () => {
  const p = project({ "plans/run.md": planText(1), "plans/other.md": planText() });
  try {
    await startRun(p.dir, "ses_run", "plans/run.md");
    const own = await judgeCrucible({ projectRoot: p.dir, sessionID: "ses_run", prompt: "lit-crucible" });
    assert.deepEqual(own, { mode: "mid-run", plan: "plans/run.md", ticked: 1, open: 2, running: true });
    const elsewhere = await judgeCrucible({ projectRoot: p.dir, sessionID: "ses_other", prompt: "lit-crucible" });
    assert.equal(elsewhere.mode, "ask", "another session's run is not this session's run");
  } finally {
    p.cleanup();
  }
});

test("chat: a premortem names the mode and plan, carries the reference, pauses nothing and writes nothing", async () => {
  await withPlugin({ "plans/demo.md": planText() }, async ({ dir, send }) => {
    const text = await send("lit-crucible");
    assert.match(modeLine(text), /^Crucible mode: plan premortem \(plans\/demo\.md, 0 ticked and 3 open task row\(s\)\)\. Name it on the first reply line\./u);
    assert.match(text, /Likely to fail because/u);
    assert.match(text, /no lit-plan turn/u);
    assert.doesNotMatch(text, /is paused/u);
    assert.equal(fs.existsSync(path.join(dir, ".litopencode", "plans")), false, "no plan or draft written");
    assert.equal(fs.readFileSync(path.join(dir, "plans", "demo.md"), "utf8"), planText());
  });
});

test("chat: with no plan, or a brief of its own, the packet runs unchanged", async () => {
  await withPlugin({}, async ({ send }) => {
    const text = await send("lit-crucible");
    assert.match(text, /<lit-crucible-mode>/u);
    assert.equal(modeLine(text), undefined);
  });
  await withPlugin({ "plans/demo.md": planText() }, async ({ send }) => {
    const text = await send("lit-crucible a new billing export for the admin page");
    assert.equal(modeLine(text), undefined);
    assert.match(text, /READY FOR lit-plan/u);
  });
});

test("chat: a run under way is checked on the workflow stack's own frame, and a repeat names the plan again", async () => {
  await withPlugin({ "plans/run.md": planText(1), "plans/other.md": planText() }, async ({ dir, send }) => {
    await send("lit fix the thing", "ses_run");
    await startRun(dir, "ses_run", "plans/run.md");
    const first = await send("lit-crucible", "ses_run", "lit-implement");
    assert.match(modeLine(first), /mid-run check \(plans\/run\.md, 1 ticked and 2 open task row\(s\), run active in this session\)/u);
    assert.doesNotMatch(first, /is paused/u);
    assert.match(modeLine(await send("lit-crucible", "ses_run", "lit-implement")), /mid-run check \(plans\/run\.md/u);
    assert.doesNotMatch(stackOf(dir, "ses_run").join(","), /lit-crucible/u, "the check is not pushed over the run");
    assert.equal(stackOf(dir, "ses_run")[0].endsWith(":active"), true);
  });
});

test("chat: several open plans and no path ask one question; a later lit plan still gets its full contract", async () => {
  await withPlugin({ "plans/alpha.md": planText(), "plans/beta.md": planText() }, async ({ send }) => {
    const text = await send("lit-crucible");
    assert.match(modeLine(text), /undecided\. Several plans are open/u);
    assert.match(modeLine(await send("lit-crucible plans/alpha.md")), /plan premortem \(plans\/alpha\.md/u);
    const plan = await send("lit plan the rollout");
    assert.match(plan, /<lit-plan-mode>/u);
    assert.doesNotMatch(plan, /already active/u);
  });
});

test("chat: on the planning-only agent the turn judges itself and writes nothing; on another agent it does not say so", async () => {
  await withPlugin({ "plans/demo.md": planText() }, async ({ send }) => {
    assert.match(await send("lit-crucible", "ses_a", "lit-plan"), /planning-only agent: it can start no helper and edit nothing/u);
    assert.doesNotMatch(await send("lit-crucible", "ses_b", "lit-loop"), /planning-only agent: it can start no helper/u);
  });
});

test("a premortem or a check is no plan turn: its reply is not saved as a draft, even on the planning agent", async () => {
  const fixReply = "lit crucible · mid-run check · plans/demo.md\nFIX: row 2 names a script that is not there\n- [ ] 2. Row 2 — Action: run scripts/real.mjs; Output: a file; Verification: node check.mjs";
  await withPlugin({ "plans/demo.md": planText(1) }, async ({ dir, send, idle }) => {
    await send("lit-crucible", "ses_a", "lit-plan");
    await idle("ses_a", fixReply);
    assert.equal(fs.existsSync(path.join(dir, ".litopencode", "plans", "drafts")), false);
    assert.equal(fs.existsSync(path.join(dir, ".litopencode", "plan-drafts")), false);
  });
  await withPlugin({ "plans/demo.md": planText(1) }, async ({ dir, send, idle }) => {
    await send("lit plan a search page", "ses_b", "lit-plan");
    await idle("ses_b", `# Search page\n\n## TODOs\n${rows(0, 1)}\n\nApprove this plan?`);
    assert.equal(fs.existsSync(path.join(dir, ".litopencode", "plans", "drafts")), true, "a lit-plan turn still saves its plan");
  });
});

test("the plan saver: a judging turn keeps the session's draft, its approval question and its workflow as they were", async () => {
  const p = project();
  try {
    const saver = createPlanDraftSaver({ projectRoot: p.dir, now: () => new Date("2026-12-20T10:00:00Z") });
    saver.activated("ses", "lit-plan");
    saver.text("ses", `# Parser\n\n## TODOs\n${rows(0, 1)}\n`);
    const saved = await saver.turnEnd("ses", "lit-plan");
    assert.equal(saved.kind, "saved");
    saver.judging("ses");
    saver.activated("ses", "lit-crucible");
    saver.text("ses", `FIX\n${rows(0, 1)}`);
    assert.equal((await saver.turnEnd("ses", "lit-plan")).kind, "none");
    assert.equal(fs.readdirSync(path.join(p.dir, ".litopencode", "plans", "drafts")).length, 1);
    // A session that was not planning does not become one.
    saver.judging("fresh");
    saver.activated("fresh", "lit-crucible");
    assert.equal((await saver.turnEnd("fresh", "build")).kind, "none");
    saver.text("fresh", `Notes\n${rows(0, 1)}`);
    assert.equal((await saver.turnEnd("fresh", "build")).kind, "none", "a later plain reply is not a plan");
  } finally {
    p.cleanup();
  }
});

test("command: /lit-crucible names the mode too, and the plan it reads", async () => {
  await withPlugin({ "plans/demo.md": planText(1) }, async ({ hooks }) => {
    const output = { parts: [] };
    await hooks["command.execute.before"]({ command: "lit-crucible", sessionID: "ses_c", arguments: "plans/demo.md" }, output);
    const text = output.parts.map((part) => part.text).join("\n");
    assert.match(modeLine(text), /mid-run check \(plans\/demo\.md, 1 ticked and 2 open/u);
    assert.match(text, /planning-only agent: it can start no helper/u, "the command runs on the planning agent");
    const packet = { parts: [] };
    await hooks["command.execute.before"]({ command: "lit-crucible", sessionID: "ses_d", arguments: "move sessions to redis" }, packet);
    assert.equal(modeLine(packet.parts.map((part) => part.text).join("\n")), undefined);
  });
});

// The stuck-row offer: the start-work driver's second, last nudge for a row that did not move.
async function drive(planRows) {
  const p = project({ "PLAN.md": `# Run\n\n## Todos\n${planRows}\n\n## Done when\n\ncheck: \`node check.mjs\`\n` });
  await startRun(p.dir, "ses_owner", "PLAN.md");
  const autopilot = createAutopilot(p.dir, {});
  const end = async () => autopilot.turnEnd({ sessionID: "ses_owner" });
  const write = (planRowsNow) => fs.writeFileSync(path.join(p.dir, "PLAN.md"), `# Run\n\n## Todos\n${planRowsNow}\n\n## Done when\n\ncheck: \`node check.mjs\`\n`);
  return { p, end, write, state: () => JSON.parse(fs.readFileSync(autopilot.stateFile, "utf8")) };
}
const offer = /last reminder for this row.*load the `lit-crucible` skill with the skill tool/su;

test("the stuck-row offer: not at a new run's first nudge, once at the second, never again for that row", async () => {
  const run = await drive("- [ ] 1. first\n- [ ] 2. second");
  try {
    const first = await run.end();
    assert.equal(first.kind, "continue");
    assert.doesNotMatch(first.text, offer, "a new run's first nudge");
    const second = await run.end();
    assert.equal(second.kind, "continue");
    assert.match(second.text, /No row changed since the last stop/u);
    assert.match(second.text, offer);
    assert.match(second.text, /row 1/u);
    assert.equal((await run.end()).kind, "wrap-up", "the budget still ends the row with the inbox");
    // Another row ticked is a new state with a fresh budget, on a row that already had its offer.
    run.write("- [ ] 1. first\n- [x] 2. second");
    assert.doesNotMatch((await run.end()).text, offer, "first nudge of the new state");
    const again = await run.end();
    assert.match(again.text, /No row changed since the last stop/u);
    assert.doesNotMatch(again.text, offer, "the same row is not offered twice");
  } finally {
    run.p.cleanup();
  }
});

test("the stuck-row offer: silent while rows are being ticked, then once for the next stuck row", async () => {
  const run = await drive("- [ ] 1. first\n- [ ] 2. second\n- [ ] 3. third");
  try {
    assert.doesNotMatch((await run.end()).text, offer);
    run.write("- [x] 1. first\n- [ ] 2. second\n- [ ] 3. third");
    assert.doesNotMatch((await run.end()).text, offer, "a row was ticked");
    run.write("- [x] 1. first\n- [x] 2. second\n- [ ] 3. third");
    assert.doesNotMatch((await run.end()).text, offer, "another row was ticked");
    const stuck = await run.end();
    assert.match(stuck.text, offer, "row 3 did not move");
    assert.match(stuck.text, /row 3/u);
    assert.ok(bytes(stuck.text) < 1600, `${bytes(stuck.text)} bytes`);
  } finally {
    run.p.cleanup();
  }
});

test("the reference: three answers, the 25-line limit, the helper and its read-only brief, and the planning-only way out", () => {
  const reference = read("skills/lit-crucible/references/premortem.md").replace(/\s+/gu, " ");
  for (const word of ["CONTINUE", "FIX", "STOP", "BLOCKED:", "Nothing serious found", "lit-oracle", "git diff --stat", "Never tick a", "at most 25 lines"]) {
    assert.ok(reference.includes(word), word);
  }
  assert.match(reference, /planning-only/u);
  assert.match(reference, /Done when/u);
  assert.match(reference, /Run charter:/u);
});

test("the skill: a mode table, the reference by name, a description that did not grow", () => {
  const skill = read("skills/lit-crucible/SKILL.md");
  assert.match(skill, /## Pick the mode first/u);
  for (const mode of ["Pre-planning packet", "Plan premortem", "Mid-run check"]) assert.ok(skill.includes(mode), mode);
  assert.ok(skill.includes("references/premortem.md"));
  const description = /^description: "([^"]+)"/mu.exec(skill)?.[1];
  assert.equal(description, "Pressure-test competing approaches through adversarial planning before handing surviving insights to lit-plan.");
});

test("start-work names the two moments; lit-plan offers the premortem in one optional line", () => {
  const startWork = read("skills/start-work/SKILL.md").replace(/\s+/gu, " ");
  assert.match(startWork, /right before a step that is hard to undo/u);
  assert.match(startWork, /a fact the plan relied on proves wrong/u);
  assert.match(startWork, /Load the `lit-crucible` skill with the skill tool/u);
  assert.doesNotMatch(startWork, /Run `lit crucible`/u);
  for (const file of ["skills/lit-plan/SKILL.md", "src/activation-primary-prompts.ts", "src/agents/defaults.ts"]) {
    const text = read(file).replace(/\s+/gu, " ");
    assert.match(text, /eight or more rows/u, file);
    assert.match(text, /push, publish, migration or delete row/u, file);
    assert.match(text, /lit crucible/u, file);
  }
});

test("OpenCode 2: a typed lit-crucible names the mode and the plan, and pauses nothing", async () => {
  const p = project({ "plans/demo.md": planText(1) });
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(p.dir, "xdg");
  const fake = createFakeV2Context({ directory: p.dir, sessions: { ses_a: { id: "ses_a", agent: "lit-plan" } } });
  const cleanup = await setupLitOpenCodeServer(fake.context);
  try {
    await fake.run("session", "prompt", { sessionID: "ses_a", messageID: "msg_1", prompt: { text: "lit-crucible" }, delivery: "queue" });
    const event = await fake.run("session", "context", { sessionID: "ses_a", agent: "lit-plan", model: { providerID: "openai", id: "gpt-test" }, system: [], messages: [], options: {}, tools: {} });
    const system = event.system.map((part) => part.text).join("\n");
    assert.match(modeLine(system), /mid-run check \(plans\/demo\.md, 1 ticked and 2 open/u);
    assert.match(system, /planning-only agent: it can start no helper/u);
    assert.doesNotMatch(system, /is paused/u);
  } finally {
    await cleanup();
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    p.cleanup();
  }
});

test("lit crucible, with a space, is a spelling of the lit-crucible route; near misses keep their route", async () => {
  const { detectChatActivationMode } = await import("../src/activation-routing.ts");
  for (const text of ["lit crucible plans/x.md", "lit crucible premortem", "lit crucible 이 계획 점검해줘", "Lit Crucible", "lit crucible", "please lit crucible this release"]) {
    assert.equal(detectChatActivationMode(text), "lit-crucible", text);
  }
  assert.equal(detectChatActivationMode("lit-crucible plans/x.md"), "lit-crucible");
  assert.equal(detectChatActivationMode("lit fix the crucible test"), "lit-loop");
  assert.equal(detectChatActivationMode("lit plan the crucible rollout"), "lit-plan");
  assert.equal(detectChatActivationMode("lit crucibles are cheap"), "lit-loop");
  assert.equal(detectChatActivationMode("lit crucible-lab setup"), "lit-loop");
  assert.equal(detectChatActivationMode("lit debug the crucible"), "lit-loop");
  assert.equal(detectChatActivationMode("how hot does a crucible get"), undefined);
  assert.equal(detectChatActivationMode("`lit crucible plans/x.md`"), undefined);
  assert.equal(detectChatActivationMode("lit premortem plans/x.md"), "lit-loop");
});

test("chat: lit crucible <plan> names the mode and the plan, with the words after it kept", async () => {
  await withPlugin({ "plans/demo.md": planText(0), "plans/other.md": planText(0) }, async ({ send }) => {
    const first = await send("lit crucible plans/other.md");
    assert.match(modeLine(first), /plan premortem \(plans\/other\.md, 0 ticked and 3 open/u);
    const second = await send("lit crucible premortem plans/demo.md", "ses_b");
    assert.match(modeLine(second), /plan premortem \(plans\/demo\.md/u);
    const third = await send("lit crucible 이 계획 점검해줘", "ses_c");
    assert.match(modeLine(third), /Crucible mode: undecided/u);
    assert.doesNotMatch(first, /is paused/u);
  });
});

test("OpenCode 2: a typed lit crucible reaches the same route", async () => {
  const p = project({ "plans/demo.md": planText(1) });
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(p.dir, "xdg");
  const fake = createFakeV2Context({ directory: p.dir, sessions: { ses_a: { id: "ses_a", agent: "lit-plan" } } });
  const cleanup = await setupLitOpenCodeServer(fake.context);
  try {
    await fake.run("session", "prompt", { sessionID: "ses_a", messageID: "msg_1", prompt: { text: "lit crucible plans/demo.md" }, delivery: "queue" });
    const event = await fake.run("session", "context", { sessionID: "ses_a", agent: "lit-plan", model: { providerID: "openai", id: "gpt-test" }, system: [], messages: [], options: {}, tools: {} });
    assert.match(modeLine(event.system.map((part) => part.text).join("\n")), /mid-run check \(plans\/demo\.md, 1 ticked and 2 open/u);
  } finally {
    await cleanup();
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    p.cleanup();
  }
});


test("a plan path counts however it is written, and a plan that cannot be read is said not to be found", async () => {
  const p = project({ "plans/pay.md": planText(), ".litopencode/plans/ship.md": planText(1), "sub/keep.txt": "x\n" });
  try {
    const at = (prompt, directory) => judgeCrucible({ projectRoot: p.dir, ...(directory === undefined ? {} : { directory }), sessionID: "ses_p", prompt });
    for (const prompt of ["lit crucible `plans/pay.md`", "lit crucible @plans/pay.md", "lit crucible [plans/pay.md]", "lit crucible **plans/pay.md**", "lit crucible (plans/pay.md).", `lit crucible ${path.join(p.dir, "plans", "pay.md")}`, "lit crucible plans/pay.md를 점검해줘", "lit crucible ./plans/pay.md", "lit crucible \"plans/pay.md\""]) {
      assert.equal((await at(prompt))?.plan, "plans/pay.md", prompt);
    }
    assert.equal((await at("lit crucible @.litopencode/plans/ship.md"))?.plan, ".litopencode/plans/ship.md");
    assert.equal((await at("lit crucible ../plans/pay.md", path.join(p.dir, "sub")))?.plan, "plans/pay.md", "from a subfolder");
    const gone = await at("lit crucible `plans/nowhere.md` 점검해줘");
    assert.deepEqual(gone, { mode: "missing", plan: "plans/nowhere.md" }, "no other plan takes its place");
    const text = crucibleModeText(gone, false);
    assert.match(text, /^Crucible mode: plan not found \(plans\/nowhere\.md\)/u);
    assert.match(text, /Write no plan/u);
  } finally {
    p.cleanup();
  }
});

test("chat: a named plan that is not there is said not to be found, and nothing else is judged or saved", async () => {
  await withPlugin({ "plans/demo.md": planText() }, async ({ dir, send, idle }) => {
    const text = await send("lit crucible plans/nowhere.md", "ses_n", "lit-plan");
    assert.match(modeLine(text), /Crucible mode: plan not found \(plans\/nowhere\.md\)/u);
    assert.doesNotMatch(text, /Likely to fail because/u);
    assert.doesNotMatch(text, /is paused/u);
    await idle("ses_n", `Not found.\n${rows(0, 1)}`);
    assert.equal(fs.existsSync(path.join(dir, ".litopencode", "plans", "drafts")), false);
  });
});

test("judgeCrucible: a brief of its own that names a plan file not written yet is the packet", async () => {
  const p = project({ "plans/pay.md": planText() });
  try {
    const at = (prompt) => judgeCrucible({ projectRoot: p.dir, sessionID: "ses_p", prompt });
    assert.equal(await at("lit crucible a billing export, to be planned in plans/billing.md"), undefined);
    assert.equal(await at("lit crucible 결제 내보내기 기능을 `plans/billing.md`에 계획하기"), undefined);
    for (const prompt of ["lit crucible plans/gone.md를 점검해줘", "lit crucible **plans/gone.md**", "lit crucible @plans/gone.md now", "lit crucible [plans/gone.md]."]) {
      assert.deepEqual(await at(prompt), { mode: "missing", plan: "plans/gone.md" }, prompt);
    }
  } finally {
    p.cleanup();
  }
});

test("chat: a brief that only mentions check-in, or a premortem for something new, is the packet", async () => {
  await withPlugin({ "plans/demo.md": planText() }, async ({ send }) => {
    assert.equal(modeLine(await send("lit crucible add a check-in screen to the gym app")), undefined);
    assert.equal(modeLine(await send("lit crucible premortem for a new billing export", "ses_b")), undefined);
  });
});

test("F: a premortem leaves no frame or record behind: a packet, lit plan and lit continue after it behave as without it", async () => {
  await withPlugin({ "plans/demo.md": planText() }, async ({ dir, send, idle }) => {
    await send("lit-crucible a new retry design", "ses_f");
    assert.match(modeLine(await send("lit-crucible plans/demo.md", "ses_f")) ?? "", /plan premortem \(plans\/demo\.md/u, "after a packet turn of the same skill");
    await idle("ses_f", "lit-crucible · plan premortem · plans/demo.md\nNothing serious found.");
    if (fs.existsSync(path.join(dir, ".litopencode", "workflow-stack", "ses_f.json"))) assert.equal(stackOf(dir, "ses_f").some((frame) => /paused/u.test(frame)), false);
    const plan = await send("lit plan the rollout", "ses_f");
    assert.match(plan, /<lit-plan-mode>/u);
    assert.doesNotMatch(plan, /already active|is paused/u);
    const next = await send("lit continue", "ses_f");
    assert.doesNotMatch(next, /Crucible mode:/u);
  });
});

test("the plan saver: a follow-up the plugin sends after a judging turn keeps the open approval question", async () => {
  const p = project();
  try {
    const saver = createPlanDraftSaver({ projectRoot: p.dir });
    saver.activated("ses", "lit-plan");
    saver.text("ses", `# Parser\n\n## TODOs\n${rows(0, 1)}\n\n## Done when\n\ncheck: \`node check.mjs\`\n`);
    assert.equal((await saver.turnEnd("ses", "lit-plan")).kind, "saved");
    assert.equal(hasPendingConsent(p.dir), true, "the question is open");
    saver.judging("ses");
    saver.activated("ses", "lit-crucible");
    saver.text("ses", "lit-crucible · plan premortem · plans/x.md\nNothing serious found.");
    assert.equal((await saver.turnEnd("ses", "lit-plan")).kind, "none");
    // The receipt gate's "run the check" prompt is the plugin's own: it is the same turn for the saver.
    saver.text("ses", "The check ran and passed.");
    assert.equal((await saver.turnEnd("ses", "lit-plan")).kind, "none");
    assert.equal(hasPendingConsent(p.dir), true, "the plugin's own follow-up does not close the question");
    // The user's next typed prompt starts a turn of its own.
    saver.prompt("ses");
    saver.text("ses", "Which database do you use?");
    await saver.turnEnd("ses", "lit-plan");
    assert.equal(hasPendingConsent(p.dir), false, "an ordinary reply moves the talk on, as before");
  } finally {
    p.cleanup();
  }
});

test("the stuck-row offer: remembered by row number, for every offered row, through a reworded row", async () => {
  const run = await drive("- [ ] 1. first\n- [ ] 2. second\n- [ ] 3. third");
  try {
    await run.end();
    assert.match((await run.end()).text, offer, "row 1 is offered");
    run.write("- [ ] 1. first, reworded by a fix\n- [x] 2. second\n- [ ] 3. third");
    assert.doesNotMatch((await run.end()).text, offer, "first nudge of the new state");
    assert.doesNotMatch((await run.end()).text, offer, "a reworded row 1 is still row 1");
    run.write("- [x] 1. first\n- [x] 2. second\n- [ ] 3. third");
    await run.end();
    assert.match((await run.end()).text, offer, "row 3 is a new row");
    run.write("- [ ] 1. first\n- [x] 2. second\n- [x] 3. third");
    await run.end();
    assert.doesNotMatch((await run.end()).text, offer, "row 1 was offered before the last offer, and is not offered again");
  } finally {
    run.p.cleanup();
  }
});

test("the reference: the self-driving run, the open approval question, and CONTINUE only in this session's run", () => {
  const reference = read("skills/lit-crucible/references/premortem.md").replace(/\s+/gu, " ");
  assert.match(reference, /run that drives itself[^.]*other rows (?:go|carry) on[^.]*close[^.]*itself[^.]*final report/u, "D: STOP in a self-driving run");
  assert.match(reference, /needs the user's yes[^.]*`BLOCKED: <decision>`[^.]*instead of (?:ending the turn|asking)/u, "D: FIX that needs a yes");
  assert.match(reference, /`yes` starts the plan as it is now[^.]*need their own answer[^.]*`apply 1 and 2`/u, "E");
  assert.match(reference, /only when this session's run is active[^.]*otherwise[^.]*start nothing/u, "H");
});

test("F: a check of a run leaves the run's frame active, and lit continue and lit plan after it are their own turns", async () => {
  await withPlugin({ "plans/run.md": planText(1) }, async ({ dir, send, idle }) => {
    await send("lit fix the thing", "ses_run");
    await startRun(dir, "ses_run", "plans/run.md");
    await send("lit-crucible plans/run.md", "ses_run", "lit-implement");
    await idle("ses_run", "lit-crucible · mid-run check · plans/run.md\nCONTINUE: the goal holds.");
    assert.equal(stackOf(dir, "ses_run")[0].endsWith(":active"), true);
    const next = await send("lit continue", "ses_run", "lit-implement");
    assert.doesNotMatch(next, /Crucible mode:/u);
    assert.doesNotMatch(next, /lit-crucible is active|lit-crucible is paused/u);
    const plan = await send("lit plan the follow-up", "ses_run", "lit-plan");
    assert.match(plan, /<lit-plan-mode>/u);
    assert.doesNotMatch(plan, /already active/u);
  });
});

test("F, OpenCode 2: after a premortem a later lit plan gets its full contract and the turn leaves no pause", async () => {
  const p = project({ "plans/demo.md": planText() });
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(p.dir, "xdg");
  const fake = createFakeV2Context({ directory: p.dir, sessions: { ses_a: { id: "ses_a", agent: "lit-loop" } } });
  const cleanup = await setupLitOpenCodeServer(fake.context);
  const system = async () => {
    const event = await fake.run("session", "context", { sessionID: "ses_a", agent: "lit-loop", model: { providerID: "openai", id: "gpt-test" }, system: [], messages: [], options: {}, tools: {} });
    return event.system.map((part) => part.text).join("\n");
  };
  try {
    await fake.run("session", "prompt", { sessionID: "ses_a", messageID: "msg_1", prompt: { text: "lit crucible plans/demo.md" }, delivery: "queue" });
    assert.match(modeLine(await system()), /plan premortem \(plans\/demo\.md/u);
    await fake.run("session", "prompt", { sessionID: "ses_a", messageID: "msg_2", prompt: { text: "lit plan the rollout" }, delivery: "queue" });
    const plan = await system();
    assert.match(plan, /<lit-plan-mode>/u);
    assert.doesNotMatch(plan, /Crucible mode:|already active|is paused/u);
  } finally {
    await cleanup();
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    p.cleanup();
  }
});


test("1: a judging turn ends clean after a lit-plan turn that stopped on a question: no older plan reminder fires", async () => {
  await withPlugin({ "plans/p.md": planText(), "plans/q.md": planText() }, async ({ send, idle, sent }) => {
    // Control: an unanswered skill plan does send its reminder at the turn end.
    await send("lit +debugging plan a search page", "ses_c", "lit-plan");
    await idle("ses_c", "The plan is ready.");
    assert.equal(sent.length, 1, "the reminder of a planned skill fires when the turn does not end on a question");
    const verdict = "lit-crucible · plan premortem · plans/p.md\nNothing serious found.";
    for (const [index, prompt] of ["lit crucible plans/p.md", "lit crucible", "lit crucible plans/zz.md", "lit crucible plans/q.md"].entries()) {
      const session = `ses_s${index}`;
      await send("lit +debugging plan a search page", session, "lit-plan");
      await idle(session, "Which database does the search page read from?");
      sent.length = 0;
      await send(prompt, session, "lit-plan");
      await idle(session, prompt === "lit crucible" ? "Which plan: plans/p.md or plans/q.md?" : verdict);
      assert.deepEqual(sent, [], `${prompt}: the plugin sends nothing after the verdict`);
    }
  });
});

test("2: questions and checks about the plan or the run judge it; briefs that share a word stay the packet", () => {
  for (const prompt of ["lit crucible 문제없어?", "lit crucible 진행 상황이 어때요?", "lit crucible 이 계획 괜찮을까요?", "lit crucible check the plan for risks", "lit crucible is this plan any good?", "lit crucible how is the run going?", "lit crucible review the plan", "lit crucible is it ok to continue?", "lit crucible 이 계획 괜찮아?", "lit crucible 진행 상황 점검해줘", "lit crucible 현재 계획 검토해줘", "lit crucible 이 계획 문제점 있는지 봐줘", "lit crucible 이대로 시작해도 돼?", "lit-crucible is the plan safe to start?", "lit crucible what are the weaknesses of this plan"]) {
    assert.equal(pointsAtPlan(prompt), true, prompt);
  }
  for (const prompt of ["lit crucible plan a wedding", "lit crucible a daily check-in feature for the mobile app", "lit crucible premortem for a new billing export", "lit crucible this release", "lit crucible should we split billing", "lit crucible mid-run retries for the importer", "lit crucible 결제 내보내기 기능 새로 만들기", "lit crucible hotel check-in flow redesign", "lit crucible review workflow for new hires", "lit crucible a risk dashboard", `lit crucible ${"is the plan ok ".repeat(10)}`]) {
    assert.equal(pointsAtPlan(prompt), false, prompt);
  }
});

test("3: a named plan that is not there is not found in every spelling; an existing one is found", async () => {
  const p = project({ "plans/a.md": planText() });
  try {
    const at = (prompt) => judgeCrucible({ projectRoot: p.dir, sessionID: "ses_m", prompt });
    for (const prompt of ["lit crucible `plans/no.md`", 'lit crucible "plans/no.md"', "lit crucible 'plans/no.md'", "lit crucible <plans/no.md>", "lit crucible [plans/no.md]", "lit crucible **plans/no.md**", "lit crucible @plans/no.md", "lit crucible premortem of plans/no.md", "lit crucible check plans/no.md for risks", "lit crucible `plans/no.md`를 점검해줘", "lit crucible is plans/no.md ok?"]) {
      assert.deepEqual(await at(prompt), { mode: "missing", plan: "plans/no.md" }, prompt);
    }
    assert.equal(await at("lit crucible a design that writes plans/no.md with a retry queue"), undefined, "a brief that names a file to write stays the packet");
    assert.equal((await at("lit crucible plan:plans/a.md"))?.plan, "plans/a.md");
  } finally {
    p.cleanup();
  }
});

test("4: a pasted 200 KB blob after the route word is read in under 100 ms", async () => {
  const { detectChatActivationMode } = await import("../src/activation-routing.ts");
  const p = project({ "plans/a.md": planText() });
  try {
    const blob = Buffer.from(Array.from({ length: 150000 }, (_, i) => (i * 7919) % 251)).toString("base64").slice(0, 200000);
    for (const run of [
      () => pointsAtPlan(`lit crucible ${blob}`),
      () => judgeCrucible({ projectRoot: p.dir, sessionID: "ses_t", prompt: `lit crucible ${blob}` }),
      () => judgeCrucible({ projectRoot: p.dir, sessionID: "ses_t", prompt: `lit crucible ${blob.replace(/[+=]/gu, "/")}` }),
      () => detectChatActivationMode(`lit crucible ${blob}`)
    ]) {
      const started = performance.now();
      await run();
      const took = performance.now() - started;
      assert.ok(took < 100, `${took.toFixed(0)} ms`);
    }
  } finally {
    p.cleanup();
  }
});

test("5: BLOCKED and Changed mid-run are written as indented lines; a line at column zero is not read", () => {
  const reference = read("skills/lit-crucible/references/premortem.md").replace(/\s+/gu, " ");
  assert.match(reference, /`Changed mid-run: <why>`[^|]*indented/u);
  assert.match(reference, /`BLOCKED: <decision>`[^|]*indented|indented[^|]*`BLOCKED: <decision>`/u);
  assert.match(reference, /column zero[^|]*not read/u);
});

test("6: a note that forbids work on a judging turn holds only until the verdict is given", () => {
  const note = crucibleModeText({ mode: "premortem", plan: "plans/a.md", ticked: 0, open: 3, running: false }, false).split("\n")[1];
  assert.match(note, /until the verdict/u);
  const run = crucibleModeText({ mode: "mid-run", plan: "plans/a.md", ticked: 1, open: 2, running: true }, false);
  assert.match(run, /CONTINUE[^.]*work[^.]*same turn/u);
  const reference = read("skills/lit-crucible/references/premortem.md").replace(/\s+/gu, " ");
  assert.match(reference, /start no work (?:before|until)[^.]*verdict/u);
});
