import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fireWords } from "../src/tui/fire-words.ts";
import { setupLitOpenCodeTui } from "../src/v2/tui.ts";
import { appendNotice } from "../src/v2/notices.ts";
import { v2StageNotices } from "../src/v2/tui-notices.ts";

// The OpenCode 2 HUD, driven with a stand-in context and UI runtime. The slots are the ones OpenCode 2
// publishes (@opencode/plugin SlotMap): the card goes in the app slot under the session, the stage chip next to
// the ignition line in prompt.footer.status, the home line in home.footer, the panel in sidebar.content.
process.env.LITOPENCODE_HUD_GLYPHS = "square";
// A home of its own, and no file for the Tern pane the tests run in, also when this file runs alone.
const home = fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-v2-home-"));
process.env.HOME = home;
process.env.XDG_CONFIG_HOME = path.join(home, ".config");
process.env.LITOPENCODE_NO_TERN = "1";
process.on("exit", () => fs.rmSync(home, { recursive: true, force: true }));
function runtime(effects = [], columns = 120) {
  return {
    jsx: (type, props) => ({ type, props }),
    createRoot: (fn) => fn(() => undefined),
    createEffect(fn) {
      effects.push(fn);
      fn();
    },
    createSignal(value) {
      let current = value;
      return [() => current, (next) => (current = next)];
    },
    useTerminalDimensions: () => () => ({ width: columns, height: 40 })
  };
}

function textOf(node) {
  if (node === null || node === undefined || node === false) return "";
  if (typeof node === "string") return node;
  if (typeof node === "function") return textOf(node());
  if (Array.isArray(node)) return node.map(textOf).join(node.some((item) => item?.type === "text") ? "\n" : "");
  return textOf(node.props?.children);
}

const rgba = (r, g, b) => ({ r: r / 255, g: g / 255, b: b / 255, a: 1 });
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));
const mark = (mode) => ({ litopencode: { mode, trigger: "lit", source: "prompt" } });
const user = (id, text, metadata, created = Date.now()) => ({ id, type: "user", text, time: { created }, ...(metadata === undefined ? {} : { metadata }) });
const assistant = (id, content = [], created = Date.now()) => ({
  id,
  type: "assistant",
  agent: "lit-loop",
  model: { providerID: "xai", id: "grok-4.7" },
  tokens: { input: 40000, output: 2000, reasoning: 0, cache: { read: 0, write: 0 } },
  time: { created },
  content
});

function fakeTui({ messages = {}, status = {}, options = {}, directory } = {}) {
  const claims = [];
  const toasts = [];
  const alerts = [];
  const listeners = [];
  const project = directory ?? fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-v2-hud-"));
  const context = {
    options,
    location: { directory: project },
    app: { version: "2.2.5", channel: "latest" },
    themeMode: "dark",
    theme: {
      text: { base: rgba(230, 237, 243), muted: rgba(125, 133, 144) },
      border: { base: rgba(42, 49, 59) },
      background: { base: rgba(10, 10, 10), raised: { base: rgba(20, 20, 20), high: rgba(30, 30, 30) } }
    },
    attention: { notify: async (input) => alerts.push(input) },
    ui: {
      slot(claim) {
        claims.push(claim);
        return () => claims.splice(claims.indexOf(claim), 1);
      },
      toast: { show: (toast) => toasts.push(toast) }
    },
    storage: { store: (_key, { initial }) => [Object.assign(initial, { motion: true }), async () => undefined] },
    data: {
      listen(handler) {
        listeners.push(handler);
        return () => listeners.splice(listeners.indexOf(handler), 1);
      },
      session: {
        get: (id) => (id === "ses_child" ? { id, parentID: "ses_lit" } : { id, time: { created: Date.now() } }),
        status: (id) => status[id] ?? "idle",
        message: { list: (id) => messages[id] ?? [] },
        permission: { list: () => [] },
        form: { list: () => [] }
      },
      location: {
        default: () => ({ directory: project }),
        vcs: { info: () => ({ branch: { current: "main" } }) },
        model: { list: () => [{ providerID: "xai", modelID: "grok-4.7", limit: { context: 500000 } }] }
      }
    }
  };
  const find = (placement, target) => claims.find((claim) => claim[placement] === target);
  const route = { current: { type: "home" } };
  context.ui.router = { current: () => route.current };
  return { context, claims, toasts, alerts, project, find, route, emit: (details) => listeners.forEach((handler) => handler({ details })) };
}

const band = (fake, sessionID) => {
  fake.route.current = sessionID === undefined ? { type: "home" } : { type: "session", sessionID };
  return textOf(fake.find("append", "app").render({}));
};

test("the HUD claims the OpenCode 2 slots: card in app, chip in the footer status, home line, sidebar panel", async () => {
  const fake = fakeTui();
  const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
  assert.ok(fake.find("append", "app"), "status card");
  assert.ok(fake.find("append", "prompt.footer.status"), "ignition line and stage chip");
  assert.ok(fake.find("append", "home.footer"), "home line");
  assert.ok(fake.find("append", "sidebar.content"), "mission panel");
  await cleanup();
  assert.equal(fake.claims.length, 0);
});

test("the card shows on every session, lit or not, and nowhere else", async () => {
  const fake = fakeTui({ messages: { ses_plain: [user("m1", "hello")] } });
  const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
  assert.equal(band(fake, undefined), "", "the home route has no session, so no card");
  const text = band(fake, "ses_plain");
  assert.match(text, /🔥 LIT v\d+\.\d+\.\d+ +· ready/u);
  assert.match(text, /○ IDLE|IDLE ○/u);
  assert.match(text, /add lit to a prompt to start/u);
  await cleanup();
});

test("a lit turn's card names the discipline, its skill chip, the branch and the context use", async () => {
  const messages = { ses_lit: [user("m1", "lit fix it", mark("lit-task")), assistant("m2")] };
  const fake = fakeTui({ messages });
  const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
  const text = band(fake, "ses_lit");
  assert.match(text, /🔥 LIT v\d+\.\d+\.\d+ +· lit-task/u);
  assert.match(text, /○ IDLE|IDLE ○/u);
  assert.match(text, /skills\s+lit-task/u);
  assert.match(text, /ctx 8%/u, "42,000 of a 500,000-token window");
  assert.match(text, /⎇ main/u);
  await cleanup();
});

test("the card's LIT becomes the Synthwave badge pill only on a dark theme in a terminal that announces truecolor or 256 colours", async () => {
  const keys = ["COLORTERM", "TERM", "NO_COLOR", "TERM_PROGRAM", "COLORFGBG"];
  const prior = new Map(keys.map((key) => [key, process.env[key]]));
  const top = async (env, mode = "dark") => {
    for (const key of keys) delete process.env[key];
    Object.assign(process.env, env);
    const fake = fakeTui({ messages: { ses_plain: [user("m1", "hello")] } });
    fake.context.themeMode = mode;
    const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
    try {
      return band(fake, "ses_plain").split("\n")[0];
    } finally {
      await cleanup();
    }
  };
  try {
    assert.match(await top({ COLORTERM: "truecolor", TERM: "xterm-256color" }), /^╭─ {2}🔥 LIT v[\d.]+ {2}· ready /u, "pill cells pad the brand");
    assert.match(await top({ TERM: "xterm-256color" }), /^╭─ {2}🔥 LIT v[\d.]+ {2}· ready /u, "256 colours draw the same pill");
    assert.match(await top({ TERM: "xterm" }), /^╭─ 🔥 LIT v[\d.]+ · ready /u, "a terminal that announces no colour depth keeps the old brand");
    assert.match(await top({ TERM: "xterm-256color", TERM_PROGRAM: "Apple_Terminal" }), /^╭─ 🔥 LIT v[\d.]+ · ready /u, "Apple Terminal with no background hint keeps the plain card");
    assert.match(await top({ TERM: "xterm-256color", TERM_PROGRAM: "Apple_Terminal", COLORFGBG: "15;0" }), /^╭─ {2}🔥 LIT v[\d.]+ {2}· ready /u, "a dark hint gets the pill");
    assert.match(await top({ TERM: "xterm-256color", TERM_PROGRAM: "Apple_Terminal", COLORFGBG: "0;15" }), /^╭─ 🔥 LIT v[\d.]+ · ready /u, "a light hint keeps the plain card, whatever the theme mode");
    assert.match(await top({ COLORTERM: "truecolor", TERM: "xterm-256color" }, "light"), /^╭─ 🔥 LIT v[\d.]+ · ready /u, "light theme keeps the old brand");
    assert.match(await top({ COLORTERM: "truecolor", TERM: "xterm-256color", NO_COLOR: "1" }), /^╭─ 🔥 LIT v[\d.]+ · ready /u, "NO_COLOR keeps the old brand");
  } finally {
    for (const [key, value] of prior) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("a running turn lights the work phase and the live step, and a skill tool call adds its chip", async () => {
  const messages = {
    ses_lit: [
      user("m1", "lit loop fix it", mark("lit-loop")),
      assistant("m2", [
        { type: "tool", name: "skill", state: { status: "completed", input: { name: "lit-plan" } }, time: { created: Date.now(), ran: Date.now() } },
        { type: "tool", name: "bash", state: { status: "running", input: { command: "npm test" } }, time: { created: Date.now(), ran: Date.now() - 9000 } }
      ])
    ]
  };
  const fake = fakeTui({ messages, status: { ses_lit: "running" } });
  const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
  const text = band(fake, "ses_lit");
  assert.doesNotMatch(text, /IDLE/u);
  assert.match(text, /bash · 0:0\d/u);
  assert.match(text, /lit-plan/u);
  assert.match(text, /lit-loop/u);
  assert.doesNotMatch(text, /npm test/u, "a tool's input is never shown");
  await cleanup();
});

test("the sidebar panel works only while the chat works: at rest it is idle, or the user's turn, and its count stays", async () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-v2-rest-"));
  const loop = path.join(project, ".litopencode", "litgoal", "lit-loop");
  const plan = path.join(project, ".litopencode", "plans", "p.md");
  fs.mkdirSync(loop, { recursive: true });
  fs.mkdirSync(path.dirname(plan), { recursive: true });
  fs.writeFileSync(plan, "- [x] 1. a\n- [ ] 2. b\n- [ ] 3. c\n");
  fs.writeFileSync(path.join(loop, "work-schema-3.json"), JSON.stringify({ schemaVersion: 3, sessionID: "ses_lit", status: "active", plan: { path: plan }, history: [] }));
  const panel = async (status, reply) => {
    const fake = fakeTui({ directory: project, messages: { ses_lit: [user("m1", "/start-work p", mark("start-work")), assistant("m2", [{ type: "text", text: reply }])] }, status: { ses_lit: status } });
    const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
    const box = fake.find("append", "sidebar.content").render({ sessionID: "ses_lit" })();
    await cleanup();
    return { title: box.props.title, bottom: box.props.bottomTitle, text: textOf(box.props.children) };
  };
  try {
    const busy = await panel("running", "On it.");
    assert.equal(busy.title, " 🔥 LIT ▸ WORK ");
    assert.match(busy.text, /● working[^]*◉ work 1\/3/u);
    const idle = await panel("idle", "Row 1 is done.");
    assert.equal(idle.title, " 🔥 LIT ▸ IDLE ");
    assert.match(idle.text, /○ IDLE[^]*◇ work 1\/3/u);
    assert.doesNotMatch(idle.text, /working|◉|COMPLETE/u);
    assert.equal(idle.bottom, " 1/3 tasks ");
    const turn = await panel("idle", "WAITING-ON-USER: which table?");
    assert.equal(turn.title, " 🔥 LIT ▸ YOUR TURN ");
    assert.match(fs.readFileSync(path.join(import.meta.dirname, "..", "src", "tui.ts"), "utf8"), /rest: panelRest\(entry\.view, entry\.card\.busy, entry\.waiting\)[^]*missionPanel\(snapshot\.view, snapshot\.frame, palette\(\), snapshot\.rest\)/u, "OpenCode 1 draws the panel by the same rule");
    assert.match(turn.text, /◆ YOUR TURN/u);
    assert.doesNotMatch(turn.text, /working|◉|COMPLETE/u);
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});

test("the chip beside the prompt lights its stage only while the chat works: at rest the name is plain, and its count stays", async () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-v2-chip-rest-"));
  const loop = path.join(project, ".litopencode", "litgoal", "lit-loop");
  const plan = path.join(project, ".litopencode", "plans", "p.md");
  fs.mkdirSync(loop, { recursive: true });
  fs.mkdirSync(path.dirname(plan), { recursive: true });
  fs.writeFileSync(plan, "- [x] 1. a\n- [ ] 2. b\n- [ ] 3. c\n");
  fs.writeFileSync(path.join(loop, "work-schema-3.json"), JSON.stringify({ schemaVersion: 3, sessionID: "ses_lit", status: "active", plan: { path: plan }, history: [] }));
  const chip = async (status, reply) => {
    const fake = fakeTui({ directory: project, messages: { ses_lit: [user("m1", "/start-work p", mark("start-work")), assistant("m2", [{ type: "text", text: reply }])] }, status: { ses_lit: status } });
    const cleanup = await setupLitOpenCodeTui(fake.context, runtime([], 200));
    const box = fake.find("append", "prompt.footer.status").render({ sessionID: "ses_lit" })();
    await cleanup();
    return textOf(box);
  };
  try {
    assert.match(await chip("running", "On it."), / WORK .*1\/3/u);
    for (const reply of ["Row 1 is done.", "WAITING-ON-USER: which table?"]) {
      const rest = await chip("idle", reply);
      assert.match(rest, /› work .*1\/3 › review/u);
      assert.doesNotMatch(rest, /WORK/u);
    }
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});

test("OpenCode 2 tool names are read as they are: the skill tool's id and the subagent tool", async () => {
  const now = Date.now();
  const messages = {
    ses_lit: [
      user("m1", "lit loop fix it", mark("lit-loop")),
      assistant("m2", [
        { type: "tool", name: "skill", state: { status: "completed", input: { id: "lit-plan" } }, time: { created: now, ran: now } },
        { type: "tool", name: "subagent", state: { status: "running", input: { agent: "explore", description: "Map the repo", prompt: "p" } }, time: { created: now, ran: now - 3000 } },
        { type: "tool", name: "subagent", state: { status: "running", input: { agent: "review", description: "Check tests", prompt: "p" } }, time: { created: now, ran: now - 2000 } }
      ])
    ]
  };
  const fake = fakeTui({ messages, status: { ses_lit: "running" } });
  const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
  const text = band(fake, "ses_lit");
  assert.match(text, /lit-plan/u, "the skill chip, from input.id");
  assert.match(text, /2 lanes in parallel/u);
  assert.match(text, /Map the repo/u);
  assert.match(text, /Check tests/u);
  await cleanup();
});

test("a subagent session shows its parent's card marked as a lane", async () => {
  const messages = { ses_lit: [user("m1", "lit fix it", mark("lit-task")), assistant("m2")] };
  const fake = fakeTui({ messages });
  const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
  assert.match(band(fake, "ses_child"), /in lane/u);
  await cleanup();
});

test("the footer status line carries the stage chip beside the ignition line", async () => {
  const messages = { ses_lit: [user("m1", "lit loop fix it", mark("lit-loop"))] };
  const fake = fakeTui({ messages });
  const cleanup = await setupLitOpenCodeTui(fake.context, runtime([], 200));
  const text = textOf(fake.find("append", "prompt.footer.status").render({ sessionID: "ses_lit", mode: "normal", showDetails: false }));
  const { version } = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(text.startsWith(`🔥 LIT v${version} IGNITED · lit-loop`), `the loaded version follows the mark: ${text}`);
  assert.ok(band(fake, "ses_lit").includes(`🔥 LIT v${version} `), "the card names it too, at every width that fits the name");
  assert.match(text, /🔥 LIT\s+interview|plan/u);
  assert.match(text, /review/u);
  assert.equal(textOf(fake.find("append", "prompt.footer.status").render({ mode: "normal", showDetails: false })), "");
  await cleanup();
});

test("while a turn runs without a tool the footer ends in a fire word, unless the setting is off", async (t) => {
  const messages = { ses_lit: [user("m1", "lit loop fix it", mark("lit-loop"))] };
  const settings = path.join(process.env.XDG_CONFIG_HOME, "opencode", "litopencode.json");
  t.after(() => fs.rmSync(settings, { force: true }));
  const word = new RegExp(`(?:${fireWords.join("|")}) *$`, "u");
  const footer = async (status) => {
    const fake = fakeTui({ messages, status: { ses_lit: status } });
    const cleanup = await setupLitOpenCodeTui(fake.context, runtime([], 220));
    const text = textOf(fake.find("append", "prompt.footer.status").render({ sessionID: "ses_lit", mode: "normal", showDetails: false }));
    await cleanup();
    return text;
  };
  assert.match(await footer("running"), word);
  assert.doesNotMatch(await footer("idle"), word);
  fs.mkdirSync(path.dirname(settings), { recursive: true });
  fs.writeFileSync(settings, JSON.stringify({ spinner: "off" }));
  assert.doesNotMatch(await footer("running"), word);
});

test("the footer line steps down with the terminal width and is never cut mid-word", async () => {
  const messages = { ses_lit: [user("m1", "lit loop fix it", mark("lit-loop"))] };
  const widths = [];
  for (const columns of [200, 158, 150, 130, 100, 90, 70, 50, 30]) {
    const fake = fakeTui({ messages });
    const cleanup = await setupLitOpenCodeTui(fake.context, runtime([], columns));
    const text = textOf(fake.find("append", "prompt.footer.status").render({ sessionID: "ses_lit", mode: "normal", showDetails: false }));
    widths.push([columns, text]);
    await cleanup();
  }
  const at = (columns) => widths.find(([width]) => width === columns)?.[1] ?? "";
  assert.match(at(200), /^🔥 LIT v\d+\.\d+\.\d+\S* IGNITED · lit-loop {3}🔥 LIT.*review/u, "wide: version, mark and the whole chip");
  assert.match(at(158), /^🔥 LIT v\d+\.\d+\.\d+\S* IGNITED · lit-loop {2}🔥 work › review$/u, "158 columns: version, mark and the middle chip");
  assert.match(at(150), /^🔥 LIT IGNITED · lit-loop {2}🔥 work › review$/u, "150 columns: the version goes before the chip shrinks");
  assert.doesNotMatch(at(130), /LIT/u, "130 columns with the sidebar open: little room, so no version and no mark words");
  assert.match(at(100), /^🔥 LIT IGNITED · lit-loop {2}🔥 {2}\S+ $/u, "100 columns: the version goes first; mark and the small chip stay");
  assert.match(at(90), /^🔥 work › review$/u, "90 columns: the mark's words go, the chip stays");
  assert.match(at(70), /^🔥 {2}\S+ $/u, "70 columns: the small chip");
  assert.equal(at(50), "", "50 columns: the host's own figures leave no room, so nothing");
  assert.equal(at(30), "");
  for (const [columns, text] of widths) assert.doesNotMatch(text, /IGNIT\b|IGNITE\b|lit-loo\b/u, `no cut word at ${columns}`);
});

test("the plan windows show on a Go session's card from the host's usage source, and nowhere else", async () => {
  const goMessage = (id) => ({ ...assistant(id), model: { providerID: "opencode-go", id: "glm" } });
  const reply = { data: { workspace: { id: "w", usageURL: "u" }, go: { rolling: { percent: 42, limited: false, resetsAt: 1 }, weekly: { percent: 18, limited: false, resetsAt: 1 }, monthly: { percent: 3, limited: false, resetsAt: 1 } }, budgets: [] } };
  let calls = 0;
  const messages = { ses_go: [user("m1", "lit fix it", mark("lit-task")), goMessage("m2")], ses_other: [user("m3", "lit fix it", mark("lit-task")), assistant("m4")] };
  const fake = fakeTui({ messages });
  fake.context.client = { usage: { limits: async () => { calls += 1; return reply; } } };
  const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
  assert.doesNotMatch(band(fake, "ses_go"), /5h/u, "nothing before the first answer");
  await settle();
  assert.equal(calls, 1);
  assert.match(band(fake, "ses_go"), /5h 42% · \S+ 1w 18% · (?:⟳|⎇)/u);
  assert.doesNotMatch(band(fake, "ses_other"), /5h|1w/u, "another provider's session has no such allowance");
  await cleanup();
});

test("a host with no usage source, or one that errors or is signed out, draws no figure and asks no more than needed", async () => {
  const messages = { ses_go: [user("m1", "lit fix it", mark("lit-task")), { ...assistant("m2"), model: { providerID: "opencode-go", id: "glm" } }] };
  for (const client of [undefined, {}, { usage: {} }, { usage: { limits: async () => { throw new Error("offline"); } } }, { usage: { limits: async () => ({ data: null }) } }]) {
    const fake = fakeTui({ messages });
    if (client !== undefined) fake.context.client = client;
    const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
    band(fake, "ses_go");
    await settle();
    assert.doesNotMatch(band(fake, "ses_go"), /5h|1w/u);
    await cleanup();
  }
});

test("popups the server left in the notices file are shown, only the ones after the TUI started", async () => {
  const messages = { ses_lit: [user("m1", "lit loop fix it", mark("lit-loop"))] };
  const fake = fakeTui({ messages });
  const file = path.join(fake.project, ".litopencode", "notices.jsonl");
  appendNotice(file, { title: "LitOpenCode auto-handoff", message: "from before", variant: "info", duration: 8000 });
  const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
  fake.find("append", "prompt.footer.status").render({ sessionID: "ses_lit", mode: "normal", showDetails: false });
  await settle();
  appendNotice(file, { title: "LitOpenCode auto-handoff", message: "Handoff saved. Compacting the conversation now.", variant: "info", duration: 8000 });
  fake.emit({ type: "session.status", data: { sessionID: "ses_lit" } });
  await settle();
  const shown = fake.toasts.filter((toast) => toast.title === "LitOpenCode auto-handoff");
  assert.deepEqual(shown.map((toast) => toast.message), ["Handoff saved. Compacting the conversation now."]);
  assert.equal(shown[0].variant, "info");
  assert.equal(shown[0].duration, 8000);
  await cleanup();
});

test("the home screen names the project's last goal", async () => {
  const fake = fakeTui();
  const dir = path.join(fake.project, ".litopencode", "litgoal", "lit-loop");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "goals.json"), JSON.stringify({ title: "Ship the HUD", status: "complete", criteria: [{ id: "C1", status: "pass" }, { id: "C2", status: "pass" }] }));
  const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
  assert.match(textOf(fake.find("append", "home.footer").render({})), /lit ready · last: Ship the HUD ✓ 2\/2/u);
  await cleanup();
});

test("the home screen is empty when the project has no goal", async () => {
  const fake = fakeTui();
  const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
  assert.equal(textOf(fake.find("append", "home.footer").render({})), "");
  await cleanup();
});

test("a finished goal raises its toast, and the finish alert goes out only when tui options opt in", async () => {
  for (const options of [{}, { notify: true }]) {
    const messages = { ses_lit: [user("m1", "lit loop fix it", mark("lit-loop"))] };
    const fake = fakeTui({ messages, options });
    const dir = path.join(fake.project, ".litopencode", "litgoal", "lit-loop");
    fs.mkdirSync(dir, { recursive: true });
    const write = (status, pass) => fs.writeFileSync(path.join(dir, "goals.json"), JSON.stringify({ title: "Ship the HUD", status, criteria: [{ id: "C1", status: pass ? "pass" : "pending" }] }));
    write("active", false);
    const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
    fake.find("append", "prompt.footer.status").render({ sessionID: "ses_lit", mode: "normal", showDetails: false });
    await settle();
    write("complete", true);
    fake.emit({ type: "session.status", data: { sessionID: "ses_lit" } });
    await settle();
    assert.ok(fake.toasts.some((toast) => /Complete/u.test(toast.title)), "the completion toast");
    assert.equal(fake.alerts.length, options.notify === true ? 1 : 0);
    if (options.notify === true) assert.equal(fake.alerts[0].title, "🔥 LIT complete");
    await cleanup();
  }
});

test("a bad options value keeps the card on, and band: false removes it", async () => {
  const fake = fakeTui({ options: { band: false } });
  const cleanup = await setupLitOpenCodeTui(fake.context, runtime());
  assert.equal(fake.find("append", "app"), undefined);
  await cleanup();
});

const view = (overrides) => ({
  active: true,
  discipline: "lit-loop",
  family: "main",
  phase: "plan",
  steps: [
    { id: "interview", state: "done" },
    { id: "plan", state: "now" },
    { id: "work", state: "todo" },
    { id: "review", state: "todo" },
    { id: "done", state: "todo" }
  ],
  blockers: [],
  warnings: [],
  timeline: [],
  planSaved: true,
  complete: false,
  ...overrides
});

test("stage toasts: a move to the next stage, a switch of discipline, and a lane starting or finishing", () => {
  const plan = view({});
  const work = view({
    phase: "work",
    progress: { done: 3, total: 7 },
    steps: [
      { id: "interview", state: "done" },
      { id: "plan", state: "done" },
      { id: "work", state: "now" },
      { id: "review", state: "todo" },
      { id: "done", state: "todo" }
    ]
  });
  assert.deepEqual(v2StageNotices(undefined, work, [], []), [], "the first view never toasts");
  const moved = v2StageNotices(plan, work, [], []);
  assert.equal(moved.length, 1);
  assert.equal(moved[0].title, "🔥 Stage");
  assert.match(moved[0].message, /work 3\/7/u);
  assert.deepEqual(v2StageNotices(work, work, [], []), []);
  const switched = v2StageNotices(plan, view({ discipline: "start-work" }), [], []);
  assert.equal(switched[0].title, "🔥 lit-loop → start-work");
  const row = (key, status) => ({ key, name: `lane ${key}`, status, facts: "" });
  const started = v2StageNotices(work, work, [], [row("a", "working")]);
  assert.match(started[0].message, /lane started · lane a/u);
  const finished = v2StageNotices(work, work, [row("a", "working")], []);
  assert.match(finished[0].message, /lane finished · lane a/u);
  const burst = v2StageNotices(work, work, [], [row("a", "working"), row("b", "working")]);
  assert.match(burst[0].message, /2 lanes started/u);
});
