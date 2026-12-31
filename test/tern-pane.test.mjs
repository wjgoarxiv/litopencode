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
