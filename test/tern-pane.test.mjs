import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createPaneReporter, readPaneChat, ternPaneOf } from "../src/tern-pane.ts";
import { missionStateFromV2 } from "../src/tui/mission-source-v2.ts";
import { setupLitOpenCodeTui } from "../src/v2/tui.ts";

// The file one OpenCode window writes for the list in Tern's sidebar, from start to end.
const temp = (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-tern-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  return home;
};
const folder = (home) => path.join(home, ".litopencode", "tern");
const read = (home, pane = "7") => JSON.parse(fs.readFileSync(path.join(folder(home), `${pane}.json`), "utf8"));
const exists = (home, pane = "7") => fs.existsSync(path.join(folder(home), `${pane}.json`));
const chat = (over = {}) => ({ session: "ses_a", name: "shop", busy: false, waiting: false, failed: false, stopped: false, helpers: [], ...over });
const noon = Date.UTC(2027, 0, 1, 12);

function reporter(home, over = {}) {
  let now = noon;
  const made = createPaneReporter({ env: { TERN_PANE: "7" }, home, now: () => now, pid: process.pid, ...over });
  return { ...made, at: (ms) => { now = noon + ms; } };
}

test("only a plain pane id outside another multiplexer names a pane", () => {
  assert.equal(ternPaneOf({ TERN_PANE: "7" }), "7");
  for (const env of [{}, { TERN_PANE: "" }, { TERN_PANE: "../x" }, { TERN_PANE: "7 8" }, { TERN_PANE: "1".repeat(40) }, { TERN_PANE: "7", TMUX: "/tmp/x,1,0" }, { TERN_PANE: "7", HERDR_ENV: "1" }, { TERN_PANE: "7", LITOPENCODE_NO_TERN: "1" }]) {
    assert.equal(ternPaneOf(env), undefined);
  }
});

test("without TERN_PANE there is no reporter and no folder", (t) => {
  const home = temp(t);
  assert.equal(createPaneReporter({ env: {}, home }), undefined);
  assert.deepEqual(fs.readdirSync(home), []);
});

test("start, work, question, answer, finish and end are told in one private file", (t) => {
  const home = temp(t);
  const pane = reporter(home);
  pane.report(chat({ lastAt: noon - 60_000 }));
  assert.deepEqual([read(home).v, read(home).pane, read(home).session, read(home).name, read(home).state, read(home).since], [1, "7", "ses_a", "shop", "idle", noon - 60_000]);

  pane.at(1000);
  pane.report(chat({ busy: true, promptAt: noon + 900, discipline: "start-work", stage: "work", done: 2, total: 5, context: 81.4, helpers: [{ name: "Read the tests", since: noon + 950 }] }));
  const working = read(home);
  assert.deepEqual([working.state, working.since, working.discipline, working.stage, working.done, working.total, working.context], ["working", noon + 900, "start-work", "work", 2, 5, 81]);
  assert.deepEqual(working.helpers, [{ name: "Read the tests", since: noon + 950 }]);

  pane.at(5000);
  pane.report(chat({ busy: true, waiting: true, question: "Which database?" }));
  pane.at(9000);
  pane.report(chat({ busy: true, waiting: true, question: "Which database?" }));
  assert.deepEqual([read(home).state, read(home).since, read(home).question], ["waiting", noon + 5000, "Which database?"]);

  pane.at(12_000);
  pane.report(chat({ busy: true, promptAt: noon + 900 }));
  assert.equal(read(home).question, undefined);
  pane.at(20_000);
  pane.report(chat());
  assert.deepEqual([read(home).state, read(home).since], ["done", noon + 20_000]);

  if (process.platform !== "win32") {
    assert.equal(fs.statSync(path.join(folder(home), "7.json")).mode & 0o777, 0o600);
    assert.equal(fs.statSync(folder(home)).mode & 0o777, 0o700);
  }
  assert.deepEqual(fs.readdirSync(folder(home)), ["7.json"]);
  pane.close();
  assert.equal(exists(home), false);
});

test("a stopped turn rests, a failed one says so, and a closing question waits only after work here", (t) => {
  const home = temp(t);
  const pane = reporter(home);
  pane.report(chat({ asks: "Shall I go on?" }));
  assert.equal(read(home).state, "idle");
  pane.report(chat({ busy: true }));
  pane.report(chat({ failed: true }));
  assert.equal(read(home).state, "failed");
  pane.report(chat({ busy: true }));
  pane.report(chat({ stopped: true }));
  assert.equal(read(home).state, "idle");
  pane.report(chat({ busy: true }));
  pane.report(chat({ asks: "Shall I go on?" }));
  assert.deepEqual([read(home).state, read(home).question], ["waiting", "Shall I go on?"]);
});

test("the question is one line of 80 letters without a secret, and the file stays below 4 KB", (t) => {
  const home = temp(t);
  const pane = reporter(home);
  pane.report(chat({ waiting: true, question: `First line\n\u001b[31msecond ${"x".repeat(200)}` }));
  const { question } = read(home);
  assert.equal([...question].length, 80);
  assert.match(question, /^First line second x+…$/u);
  pane.report(chat({ waiting: true, question: `Use password=hunter2hunter2 here?` }));
  assert.equal(read(home).state, "waiting");
  assert.equal(read(home).question, undefined);
  const long = "가".repeat(500);
  pane.report(chat({ name: long, waiting: true, question: long, discipline: long, stage: long, helpers: Array.from({ length: 40 }, () => ({ name: long, since: noon })) }));
  assert.ok(fs.statSync(path.join(folder(home), "7.json")).size < 4096);
});

test("the newer of two chats in one pane wins, and the end of the older one leaves its file", (t) => {
  const home = temp(t);
  const older = reporter(home);
  older.report(chat({ session: "ses_old" }));
  const newer = createPaneReporter({ env: { TERN_PANE: "7" }, home, now: () => noon + 5000, pid: process.pid });
  newer.report(chat({ session: "ses_new" }));
  older.at(8000);
  older.report(chat({ session: "ses_old", busy: true }));
  assert.equal(read(home).session, "ses_new");
  older.close();
  assert.equal(read(home).session, "ses_new");
  newer.close();
  assert.equal(exists(home), false);
});

test("a file of a program that is gone is taken over, and a file that was removed comes back", (t) => {
  const home = temp(t);
  fs.mkdirSync(folder(home), { recursive: true });
  fs.writeFileSync(path.join(folder(home), "7.json"), JSON.stringify({ v: 1, pane: "7", session: "ses_gone", pid: 2 ** 30, started: noon + 60_000 }));
  const pane = reporter(home);
  pane.report(chat());
  assert.equal(read(home).session, "ses_a");
  fs.rmSync(path.join(folder(home), "7.json"));
  pane.report(chat());
  assert.equal(read(home).session, "ses_a");
  pane.report(undefined);
  assert.equal(exists(home), false, "the home screen has no chat");
});

test("a chat that starts takes away what a broken-off one left more than a day ago, and nothing else", (t) => {
  const home = temp(t);
  fs.mkdirSync(folder(home), { recursive: true });
  const put = (name, hours) => {
    const file = path.join(folder(home), name);
    fs.writeFileSync(file, "{}");
    fs.utimesSync(file, (noon - hours * 3_600_000) / 1000, (noon - hours * 3_600_000) / 1000);
  };
  for (const name of ["3.json", ".3.4711.part"]) put(name, 25);
  const stay = { "4.json": 23, ".4.4711.part": 23, "notes.txt": 99, "two words.json": 99, ".hidden.json": 99, ".5.part": 99, ".5.x.part": 99, [`${"1".repeat(33)}.json`]: 99 };
  for (const [name, hours] of Object.entries(stay)) put(name, hours);
  fs.mkdirSync(path.join(folder(home), "6.json"));
  fs.utimesSync(path.join(folder(home), "6.json"), 1, 1);
  const kept = [...Object.keys(stay), "6.json"];
  if (process.platform !== "win32") {
    fs.symlinkSync(path.join(home, "nowhere"), path.join(folder(home), "8.json"));
    fs.lutimesSync(path.join(folder(home), "8.json"), 1, 1);
    kept.push("8.json");
  }
  reporter(home);
  assert.deepEqual(fs.readdirSync(folder(home)).sort(), kept.sort());
});

test("a pane folder that is a link is not tidied", { skip: process.platform === "win32" }, (t) => {
  for (const linked of [[".litopencode", "tern"], [".litopencode"]]) {
    const home = temp(t);
    const place = path.join(home, ...linked);
    const real = path.join(home, "real");
    const old = path.join(linked.length === 1 ? path.join(real, "tern") : real, "3.json");
    fs.mkdirSync(path.dirname(old), { recursive: true });
    fs.mkdirSync(path.dirname(place), { recursive: true });
    fs.writeFileSync(old, "{}");
    fs.utimesSync(old, 1, 1);
    fs.symlinkSync(real, place);
    reporter(home);
    assert.ok(fs.existsSync(old));
  }
});

test("a folder that cannot be written changes nothing for OpenCode", (t) => {
  const home = temp(t);
  fs.writeFileSync(path.join(home, ".litopencode"), "a file");
  const pane = reporter(home);
  assert.doesNotThrow(() => pane.report(chat()));
  assert.doesNotThrow(() => pane.close());
  assert.equal(fs.readFileSync(path.join(home, ".litopencode"), "utf8"), "a file");
});

// The slice of OpenCode 1's state the reader takes.
function stateV1({ messages = [], parts = {}, question = [], permission = [], status = "idle" }) {
  return {
    path: { directory: "/work/shop" },
    provider: [],
    session: { messages: () => messages, todo: () => [], status: () => ({ type: status }), permission: () => permission, question: () => question },
    part: (id) => parts[id] ?? []
  };
}
const idleView = { active: false, warnings: [], steps: [] };
const facts = (source, card = {}, view = idleView) => readPaneChat(source, "ses_a", { view, card: { busy: false, contextPercent: null, ...card }, waiting: card.asked === true }, noon);
const reply = (id, over = {}) => ({ id, role: "assistant", time: { created: noon - 5000 }, ...over });

test("OpenCode 1: questions, permissions, errors, helpers and the closing question are read from its state", () => {
  assert.equal(facts(stateV1({ question: [{ questions: [{ question: "Postgres or SQLite?" }] }] }), { asked: true }).question, "Postgres or SQLite?");
  assert.equal(facts(stateV1({ permission: [{ permission: "bash", patterns: ["npm test"] }] }), { asked: true }).question, "Allow bash: npm test");
  assert.equal(facts(stateV1({ permission: [{ permission: "bash", patterns: ["login --token=abcdef123456"] }] }), { asked: true }).question, "Allow bash");
  assert.equal(facts(stateV1({ messages: [reply("m", { error: { name: "UnknownError" } })] })).failed, true);
  const stopped = facts(stateV1({ messages: [reply("m", { error: { name: "MessageAbortedError" } })] }));
  assert.deepEqual([stopped.failed, stopped.stopped], [false, true]);
  const asks = (text) => facts(stateV1({ messages: [reply("m")], parts: { m: [{ type: "text", text }] } })).asks;
  assert.equal(asks("All green.\n\n**Shall I also update the docs?**"), "Shall I also update the docs?");
  assert.equal(asks("문서도 고칠까요? 답을 기다립니다."), "문서도 고칠까요?");
  assert.equal(asks("BLOCKED: the key is missing\n\nMore."), "the key is missing");
  assert.equal(asks("Done. Everything passes."), undefined);
  const running = { type: "tool", tool: "task", state: { status: "running", input: { description: "Read the tests" }, time: { start: noon - 4000 } } };
  const working = facts(stateV1({ messages: [reply("m")], parts: { m: [running] } }), { busy: true, contextPercent: 80 }, { ...idleView, active: true, discipline: "start-work", phase: "work", family: "work", progress: { done: 1, total: 4 } });
  assert.deepEqual(working.helpers, [{ name: "Read the tests", since: noon - 4000 }]);
  assert.deepEqual([working.name, working.discipline, working.stage, working.done, working.total, working.context], ["shop", "start-work", "work", 1, 4, 80]);
});

test("OpenCode 2: forms, permission requests and a failed answer are read from its state", () => {
  const data = (over) => ({
    session: { status: () => "idle", message: { list: () => over.messages ?? [] }, permission: { list: () => over.permission ?? [] }, form: { list: () => over.form ?? [] } }
  });
  const read2 = (over, card) => facts(missionStateFromV2(data(over), "/work/shop"), card);
  assert.equal(read2({ form: [{ title: "Questions", fields: [{ key: "a", type: "string", title: "Which database?" }] }] }, { asked: true }).question, "Which database?");
  assert.equal(read2({ form: [{ title: "Sign in to the shop", fields: [{ key: "a", type: "string", title: "Name" }] }] }, { asked: true }).question, "Sign in to the shop");
  assert.equal(read2({ permission: [{ action: "bash", resources: ["npm test"] }] }, { asked: true }).question, "Allow bash: npm test");
  const answer = (over) => ({ id: "m", type: "assistant", time: { created: noon }, content: [], ...over });
  assert.equal(read2({ messages: [answer({ finish: "error", error: { type: "provider", message: "x" } })] }).failed, true);
  assert.equal(read2({ messages: [answer({ finish: "stop" })] }).failed, false);
  const ended = (outcome) => read2({ messages: [answer({}), { id: "i", type: "idle", time: { created: noon }, outcome }] });
  assert.deepEqual([ended("failed").failed, ended("interrupted").stopped, ended("succeeded").failed], [true, true, false]);
});

test("a long chat is read from its end while nothing new came, and tells the same as a whole reading, on OpenCode 1 and 2", () => {
  const tool = (status) => ({ type: "tool", tool: "task", state: { status, input: { description: "Read the tests" }, time: { start: noon - 4000 } } });
  const call = (status) => ({ type: "tool", name: "subagent", state: { status, input: { description: "Read the tests" } }, time: { created: noon - 4000, ran: noon - 4000 } });
  const hosts = {
    1: { message: (id, role, created) => ({ id, role, time: { created } }), list: (chat) => ({ ...stateV1({ ...chat, messages: chat.seen }), part: (id) => chat.parts[id] ?? [] }), run: tool, text: (text) => ({ type: "text", text }) },
    2: {
      message: (id, type, created, chat) => ({ id, type, time: { created }, get content() { return chat.parts[id] ?? []; } }),
      list: (chat) => missionStateFromV2({ session: { status: () => (chat.status === "busy" ? "running" : "idle"), message: { list: () => chat.seen }, permission: { list: () => [] }, form: { list: () => [] } } }, "/work/shop"),
      run: call, text: (text) => ({ type: "text", text })
    }
  };
  for (const [host, { message, list, run, text }] of Object.entries(hosts)) {
    const touched = new Set();
    const chat = { status: "idle", parts: {}, seen: [] };
    const add = (id, role, created) => chat.seen.push(new Proxy(message(id, role, created, chat), { get(target, key) { touched.add(id); return Reflect.get(target, key); } }));
    for (let turn = 0; turn < 200; turn += 1) {
      add(`u${turn}`, "user", noon - 1_000_000 + turn * 2000);
      add(`a${turn}`, "assistant", noon - 999_000 + turn * 2000);
    }
    const memory = {};
    const shown = { view: idleView, card: { busy: false, contextPercent: null }, waiting: false };
    const look = (what, helpers, most) => {
      const whole = readPaneChat(list(chat), "ses_a", shown, noon);
      touched.clear();
      assert.deepEqual(readPaneChat(list(chat), "ses_a", shown, noon, memory), whole, `OpenCode ${host}: ${what}`);
      assert.equal(whole.helpers.length, helpers, `OpenCode ${host}: ${what}`);
      assert.ok(touched.size <= most, `OpenCode ${host}: ${what}: ${touched.size} messages were read`);
    };
    chat.parts.a199 = [text("Done. Shall I go on?")];
    look("first look", 0, 400);
    look("at rest", 0, 2);
    add("u200", "user", noon - 3000);
    chat.status = "busy";
    look("a new prompt", 0, 401);
    add("a200", "assistant", noon - 2000);
    look("a new reply", 0, 402);
    chat.parts.a200 = [run("running")];
    look("a helper in the newest reply", 1, 2);
    add("u201", "user", noon - 1000);
    look("a prompt while the helper works", 1, 403);
    look("the helper goes on", 1, 3);
    chat.parts.a200 = [run("completed")];
    look("the helper is back", 0, 3);
    chat.parts.a100 = [run("running")];
    add("a201", "assistant", noon - 500);
    look("an old reply with a helper that never ended", 1, 404);
    chat.parts.a100 = [run("error")];
    look("the old helper is gone", 0, 404);
    chat.status = "idle";
    look("at rest again", 0, 2);
    chat.seen.shift();
    look("the host let go of the oldest message", 0, 403);
  }
});

test("the OpenCode 2 screen half writes the chat on screen, follows it home and cleans up", async (t) => {
  const home = temp(t);
  const signal = (value) => { let current = value; return [() => current, (next) => (current = next)]; };
  const ui = { jsx: (type, props) => ({ type, props }), createRoot: (fn) => fn(() => undefined), createEffect: (fn) => fn(), createSignal: signal };
  let route = { type: "session", sessionID: "ses_child" };
  let form = [];
  const claims = [];
  const context = {
    options: {}, location: { directory: path.join(home, "shop") }, themeMode: "dark", theme: {},
    ui: { slot: (claim) => { claims.push(claim); return () => undefined; }, router: { current: () => route }, toast: { show: () => undefined } },
    storage: { store: (_key, { initial }) => [initial, async () => undefined] },
    data: {
      listen: () => () => undefined,
      session: { get: (id) => (id === "ses_child" ? { id, parentID: "ses_root" } : { id }), status: () => "running", message: { list: () => [] }, permission: { list: () => [] }, form: { list: () => form } },
      location: { default: () => ({ directory: home }) }
    }
  };
  const cleanup = await setupLitOpenCodeTui(context, ui, { env: { TERN_PANE: "7" }, home, everyMs: 10 });
  const until = async (check) => { for (let left = 300; left > 0 && !check(); left -= 1) await new Promise((resolve) => setTimeout(resolve, 10)); assert.ok(check()); };
  claims.find((claim) => claim.append === "app").render({})();
  await until(() => exists(home));
  assert.deepEqual([read(home).session, read(home).name, read(home).state], ["ses_root", "shop", "working"]);
  form = [{ title: "Which database?", fields: [] }];
  await until(() => read(home).state === "waiting");
  assert.equal(read(home).question, "Which database?");
  route = { type: "home" };
  await until(() => !exists(home));
  route = { type: "session", sessionID: "ses_root" };
  await until(() => exists(home));
  await cleanup();
  assert.equal(exists(home), false);
});
