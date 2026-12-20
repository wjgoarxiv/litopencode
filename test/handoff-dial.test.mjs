import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { test } from "node:test";
import { fakeTerminal, keys, pause, utf8 } from "../test-support/card-terminal.mjs";
import { runCli, withTempDir } from "../test-support/cli-fixture.ts";
import { parseArgs } from "../src/cli/args.ts";
import { loadConfig } from "../src/config.ts";
import { createAutoHandoffSettings } from "../src/auto-handoff.ts";
import { readHandoffMark } from "../src/tui/screen-status.ts";
import { cellWidth } from "../src/tui/mission-text.ts";
import * as litOpenCode from "../src/index.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { createFakeV2Context, until } from "../test-support/opencode-v2-fake.mjs";
import {
  dialLabel,
  hostCompactionPercent,
  parseDialValue,
  readAutoHandoffDefault,
  storeAutoHandoffDefault
} from "../src/cli/handoff-dial.ts";

const card = { title: "Auto handoff", note: "When the chat fills up, LIT writes a handoff note so nothing is lost. At how much context?", min: 10, max: 95, goodStart: 40 };
const settings = async (root) => JSON.parse(await fs.readFile(path.join(root, "litopencode.json"), "utf8"));

async function drive(initial, presses, over = {}, options) {
  const term = fakeTerminal(options);
  const answer = term.cards.dial({ ...card, initial, ...over });
  await term.press(...presses);
  return { term, value: await answer };
}

test("the dial: ←/→ move to the next five, ↑/↓ by one, digits type a value, o turns it off, Enter keeps it", async () => {
  for (const [initial, presses, want] of [
    [70, [keys.enter], 70], [70, [keys.right, keys.enter], 75], [70, [keys.left, keys.enter], 65],
    [70, [keys.up, keys.enter], 71], [70, [keys.down, keys.enter], 69], [73, [keys.right, keys.enter], 75], [73, [keys.left, keys.enter], 70],
    [70, ["8", "0", keys.enter], 80], [70, ["3", "0", keys.enter], 30], [70, ["9", "9", keys.enter], 95], [70, ["5", keys.enter], 10],
    [70, ["8", "0", "5", keys.enter], 10], [70, ["8", keys.right, "5", keys.enter], 10],
    [70, ["o", keys.enter], null], [null, [keys.enter], null], [null, [keys.right, keys.enter], 10], [null, [keys.up, keys.enter], 10],
    [null, [keys.left, keys.down, keys.enter], null], [10, [keys.left, keys.enter], null], [10, [keys.down, keys.enter], null],
    [95, [keys.right, keys.up, keys.enter], 95], [10, [keys.up, keys.enter], 11], [null, ["o", "6", "5", keys.enter], 65]
  ]) {
    const { term, value } = await drive(initial, presses);
    assert.equal(value, want, `${initial} ${JSON.stringify(presses)}`);
    assert.deepEqual(term.lines().filter((line) => line !== ""), [` ✓ Auto handoff         ${dialLabel(want === null ? "off" : want)}`], "the card folds to one line");
  }
});

test("clamps at both ends and never wraps", async () => {
  const many = (key, count) => Array.from({ length: count }, () => key);
  assert.equal((await drive(70, [...many(keys.right, 40), keys.enter])).value, 95);
  assert.equal((await drive(70, [...many(keys.left, 40), keys.enter])).value, null);
  assert.equal((await drive(70, [...many(keys.up, 100), keys.enter])).value, 95);
  assert.equal((await drive(70, [...many(keys.down, 100), keys.enter])).value, null);
});

test("the card shows the track, the knob, the value under it and the keys", async () => {
  const term = fakeTerminal();
  const answer = term.cards.dial({ ...card, initial: 70 });
  await pause();
  const text = term.text();
  assert.match(text, /Auto handoff/u);
  assert.match(text, /At how much context\?/u);
  assert.match(text, /◂ +off [━─]*●[─]* 95 +▸/u);
  assert.match(text, /\b70%/u);
  assert.match(text, /← → 5 points +↑ ↓ 1 point +type a number +o off +Enter keeps this +Ctrl\+C stop/u);
  const row = term.lines().find((line) => line.includes("●"));
  const before = row.indexOf("●");
  await term.press(keys.right, keys.right, keys.right);
  assert.ok(term.lines().find((line) => line.includes("●")).indexOf("●") > before, "the knob moves right");
  assert.match(term.text(), /\b85%/u);
  await term.press("o");
  assert.equal(term.lines().find((line) => line.includes("●")).indexOf("●") < before, true);
  assert.match(term.text(), /\boff\b/u);
  await term.press(keys.enter);
  assert.equal(await answer, null);
});

test("the track fills up to the knob and the knob sits at the ends for off and 95", async () => {
  const at = async (value) => {
    const term = fakeTerminal();
    const answer = term.cards.dial({ ...card, initial: value });
    await pause();
    const row = term.lines().find((line) => line.includes("●"));
    term.stdin.write(keys.enter);
    await answer;
    const track = row.slice(row.indexOf("off") + 4, row.lastIndexOf("95") - 1);
    return { track, knob: track.indexOf("●"), filled: [...track.slice(0, track.indexOf("●"))].filter((c) => c === "━").length };
  };
  const off = await at(null);
  const mid = await at(70);
  const top = await at(95);
  assert.equal(off.knob, 0);
  assert.equal(off.filled, 0);
  assert.equal(top.knob, top.track.length - 1);
  assert.ok(mid.knob > 0 && mid.knob < top.knob);
  assert.equal(mid.filled, mid.knob, "everything left of the knob is filled");
});

test("a start at off says which value is a good start", async () => {
  const term = fakeTerminal();
  const answer = term.cards.dial({ ...card, initial: null });
  await pause();
  assert.match(term.text(), /40 is a good start/u);
  term.stdin.write(keys.enter);
  await answer;
  const on = fakeTerminal();
  const second = on.cards.dial({ ...card, initial: 70 });
  await pause();
  assert.doesNotMatch(on.text(), /good start/u);
  on.stdin.write(keys.enter);
  await second;
});

test("a warning shows while the value is at or above the host's own compaction point", async () => {
  const warn = (value) => (value !== null && value >= 90 ? "OpenCode compacts by itself at about 90%." : undefined);
  const term = fakeTerminal();
  const answer = term.cards.dial({ ...card, initial: 70, warn });
  await pause();
  assert.doesNotMatch(term.text(), /compacts by itself/u);
  await term.press("9", "0");
  assert.match(term.text(), /! OpenCode compacts by itself at about 90%\./u);
  await term.press(keys.left, keys.left);
  assert.doesNotMatch(term.text(), /compacts by itself/u);
  await term.press(keys.enter);
  assert.equal(await answer, 80);
});

test("ASCII terminals and colour off keep the same words in plain characters", async () => {
  const ascii = fakeTerminal({ env: { LANG: "C", TERM: "xterm-256color", COLORTERM: "truecolor" } });
  const first = ascii.cards.dial({ ...card, initial: 70 });
  await pause();
  assert.doesNotMatch(ascii.text(), /[^\x20-\x7e\n]/u);
  assert.match(ascii.text(), /< +off [=-]*O[-]* 95 +>/u);
  assert.match(ascii.text(), /Left Right 5 points +Up Down 1 point/u);
  ascii.stdin.write(keys.enter);
  await first;

  const plain = fakeTerminal({ env: { ...utf8, NO_COLOR: "1" }, depth: 1 });
  const second = plain.cards.dial({ ...card, initial: 70 });
  await pause();
  assert.doesNotMatch(plain.written(), /\u001b\[[0-9;]*m/u, "no colour codes");
  assert.match(plain.text(), /\[70%\]/u);
  plain.stdin.write(keys.enter);
  await second;
});

test("narrow and short windows still show the dial, the value and the stop key inside the window", async () => {
  for (const [cols, rows] of [[40, 12], [40, 24], [50, 14], [80, 24], [120, 60]]) {
    const term = fakeTerminal({ cols, rows });
    const answer = term.cards.dial({ ...card, initial: 70, warn: () => "OpenCode compacts by itself at about 90%, so the note has no time to be written." });
    await pause();
    const lines = term.lines().filter((line) => line !== "");
    for (const line of lines) assert.ok(cellWidth(line) <= cols, `${cols}x${rows}: ${line}`);
    assert.ok(lines.length <= rows - 1, `${cols}x${rows}: ${lines.length} rows`);
    assert.match(term.text(), /●/u);
    assert.match(term.text(), /\b70%/u);
    assert.match(term.text(), /Ctrl\+C stop/u);
    term.stdin.write(keys.enter);
    assert.equal(await answer, 70);
  }
});

test("Ctrl+C aborts, restores the terminal and folds the card", async () => {
  const term = fakeTerminal();
  const answer = term.cards.dial({ ...card, initial: 70 });
  const settled = assert.rejects(answer, { message: "Aborted with Ctrl+C" });
  await term.press(keys.ctrlC);
  await settled;
  assert.deepEqual(term.raw, [true, false]);
  assert.match(term.text(), /✗ Auto handoff +stopped/u);
});

test("the value as typed: 10 to 95 or off, with or without a percent sign", () => {
  for (const [text, want] of [["80", 80], ["80%", 80], [" 10 ", 10], ["95", 95], ["off", "off"], ["OFF", "off"]]) assert.equal(parseDialValue(text), want, text);
  for (const text of ["", "9", "96", "100", "0", "-5", "7.5", "abc", "on", "80 %", "08x", "٨٠"]) assert.equal(parseDialValue(text), undefined, JSON.stringify(text));
  assert.equal(dialLabel(80), "80%");
  assert.equal(dialLabel("off"), "off");
});

test("--auto-handoff takes 10 to 95 or off on install and fails like the other bad flags", () => {
  assert.equal(parseArgs(["install", "--auto-handoff", "80"]).autoHandoff, 80);
  assert.equal(parseArgs(["install", "--auto-handoff", "80%"]).autoHandoff, 80);
  assert.equal(parseArgs(["install", "--auto-handoff", "off"]).autoHandoff, "off");
  assert.equal(parseArgs(["install", "--yes"]).autoHandoff, undefined);
  for (const bad of [["--auto-handoff"], ["--auto-handoff", "9"], ["--auto-handoff", "96"], ["--auto-handoff", "lots"], ["--auto-handoff", ""], ["--auto-handoff", "--yes"]]) {
    assert.throws(() => parseArgs(["install", ...bad]), /--auto-handoff/u, JSON.stringify(bad));
  }
  assert.throws(() => parseArgs(["doctor", "--auto-handoff", "80"]), /Unknown argument/u);
});

test("an invalid --auto-handoff exits 2 before any change, and a valid one is listed in the help", async () => {
  await withTempDir(async (dir) => {
    const root = path.join(dir, "config");
    const bad = runCli(["install", "--root", root, "--yes", "--auto-handoff", "250"]);
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /--auto-handoff/u);
    await assert.rejects(fs.access(root), { code: "ENOENT" });
    const help = runCli(["--help"]);
    assert.match(help.stdout, /--auto-handoff <10-95\|off>/u);
  });
});

test("the flag stores the user default; --yes alone never touches it", async () => {
  await withTempDir(async (dir) => {
    const root = path.join(dir, "config");
    const plain = runCli(["install", "--root", root, "--yes", "--no-agent-file", "--no-auto-update"]);
    assert.equal(plain.status, 0, plain.stderr);
    assert.deepEqual((await settings(root)).autoHandoff, { enabled: true, percent: 40 }, "--yes alone leaves the shipped default as the install always wrote it");
    const set = runCli(["install", "--root", root, "--yes", "--no-agent-file", "--no-auto-update", "--auto-handoff", "80"]);
    assert.equal(set.status, 0, set.stderr);
    assert.deepEqual((await settings(root)).autoHandoff, { enabled: true, percent: 80 });
    assert.match(set.stdout, /Auto handoff +80%/u);
    const again = runCli(["install", "--root", root, "--yes", "--no-agent-file", "--no-auto-update"]);
    assert.equal(again.status, 0, again.stderr);
    assert.deepEqual((await settings(root)).autoHandoff, { enabled: true, percent: 80 }, "a later plain install keeps it");
    const off = runCli(["install", "--root", root, "--yes", "--no-agent-file", "--no-auto-update", "--auto-handoff", "off"]);
    assert.equal(off.status, 0, off.stderr);
    assert.deepEqual((await settings(root)).autoHandoff, { enabled: false, percent: 80 }, "off keeps the last percent for a later switch on");
    assert.match(off.stdout, /Auto handoff +off/u);
  });
});

test("a dry run with the flag shows the plan and writes nothing", async () => {
  await withTempDir(async (dir) => {
    const root = path.join(dir, "config");
    const run = runCli(["install", "--root", root, "--dry-run", "--auto-handoff", "85"]);
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout).autoHandoff, { value: "85%", changed: true });
    await assert.rejects(fs.access(path.join(root, "litopencode.json")), { code: "ENOENT" });
    const none = JSON.parse(runCli(["install", "--root", root, "--dry-run"]).stdout);
    assert.equal(none.autoHandoff, undefined, "a dry run without the flag says nothing about it");
  });
});

test("the stored value: read, store, keep the other keys, and fall back to the shipped 40 on anything unusable", async () => {
  await withTempDir(async (dir) => {
    const root = path.join(dir, "config");
    await fs.mkdir(root, { recursive: true });
    const file = path.join(root, "litopencode.json");
    assert.equal(await readAutoHandoffDefault(root), 40, "no file: the shipped default");
    await fs.writeFile(file, JSON.stringify({ outputStyle: "eli5" }));
    assert.equal(await readAutoHandoffDefault(root), 40);
    await storeAutoHandoffDefault(root, 85);
    assert.deepEqual(await settings(root), { outputStyle: "eli5", autoHandoff: { enabled: true, percent: 85 } });
    assert.equal(await readAutoHandoffDefault(root), 85);
    await storeAutoHandoffDefault(root, "off");
    assert.deepEqual((await settings(root)).autoHandoff, { enabled: false, percent: 85 });
    assert.equal(await readAutoHandoffDefault(root), "off");
    for (const text of ["{not json", "[]", JSON.stringify({ autoHandoff: "yes" }), JSON.stringify({ autoHandoff: { enabled: true, percent: "x" } }), JSON.stringify({ autoHandoff: { enabled: false, percent: null } })]) {
      await fs.writeFile(file, text);
      assert.equal(await readAutoHandoffDefault(root), 40, text);
    }
    await fs.writeFile(file, JSON.stringify({ autoHandoff: { enabled: true, percent: 99 } }));
    assert.equal(await readAutoHandoffDefault(root), 95, "a stored 99 starts the dial at its top stop");
    await fs.rm(file);
    await fs.symlink(path.join(dir, "elsewhere.json"), file);
    assert.equal(await readAutoHandoffDefault(root), 40, "a dangling link is ignored");
  });
});

test("the host's own compaction point is known only for the window LitOpenCode configures", () => {
  assert.equal(hostCompactionPercent(null, true), 90);
  assert.equal(hostCompactionPercent({}, false), null, "an unconfigured host: no number is claimed");
  assert.equal(hostCompactionPercent({ compaction: { auto: false } }, false), null);
  assert.equal(hostCompactionPercent({ provider: 7 }, true), null, "a malformed host config claims nothing");
});

test("precedence: environment, then the project's typed setting, then the user default, then the shipped default", async () => {
  await withTempDir(async (dir) => {
    const home = path.join(dir, "xdg-config", "opencode");
    const project = path.join(dir, "project");
    await fs.mkdir(home, { recursive: true });
    await fs.mkdir(project, { recursive: true });
    await storeAutoHandoffDefault(home, 80);
    const settingsFor = async (env = {}) => {
      const loaded = await loadConfig(project);
      return createAutoHandoffSettings({ stateFile: loaded.paths.autoHandoffFile, config: loaded.config.autoHandoff, env }).resolve();
    };
    const user = await settingsFor();
    assert.equal(user.enabled, true);
    assert.equal(user.percent, 80, "the user default holds in a project that never set anything");
    assert.equal(user.sources.percent, "config");

    const loaded = await loadConfig(project);
    const reply = await createAutoHandoffSettings({ stateFile: loaded.paths.autoHandoffFile, config: loaded.config.autoHandoff, env: {} }).route("auto off", "command");
    assert.match(reply, /OFF/u);
    const off = await settingsFor();
    assert.equal(off.enabled, false, "an explicit off in the project wins over the user default");
    assert.equal(off.sources.enabled, "command");
    assert.equal(off.percent, 80);

    await createAutoHandoffSettings({ stateFile: loaded.paths.autoHandoffFile, config: loaded.config.autoHandoff, env: {} }).route("auto on 60", "command");
    const typed = await settingsFor();
    assert.equal(typed.percent, 60, "a typed percent beats the user default");

    const env = await settingsFor({ LITOPENCODE_AUTO_HANDOFF_PERCENT: "55" });
    assert.equal(env.percent, 55, "the environment beats a typed percent");

    await storeAutoHandoffDefault(home, "off");
    await fs.rm(loaded.paths.autoHandoffFile);
    const userOff = await settingsFor();
    assert.equal(userOff.enabled, false, "an off chosen at install holds with nothing typed");
  });
});

test("the HUD mark follows the same sources: the user default when the project typed nothing, the typed file when it did", async () => {
  await withTempDir(async (dir) => {
    const missing = path.join(dir, "auto-handoff.json");
    assert.equal(readHandoffMark(missing), undefined, "no config given: nothing to show, as before");
    assert.equal(readHandoffMark(missing, { enabled: true, percent: 80 }, {}), "handoff@80%");
    assert.equal(readHandoffMark(missing, { enabled: false, percent: 80 }, {}), undefined);
    assert.equal(readHandoffMark(missing, { enabled: true, percent: 80 }, { LITOPENCODE_AUTO_HANDOFF_PERCENT: "55" }), "handoff@55%");
    assert.equal(readHandoffMark(missing, { enabled: true, percent: 80 }, { LITOPENCODE_AUTO_HANDOFF: "0" }), undefined);
    await fs.writeFile(missing, JSON.stringify({ enabled: false, percent: 80 }));
    assert.equal(readHandoffMark(missing, { enabled: true, percent: 80 }, {}), undefined, "an explicit project off wins");
    await fs.writeFile(missing, JSON.stringify({ enabled: true, percent: 60 }));
    assert.equal(readHandoffMark(missing, { enabled: true, percent: 80 }, {}), "handoff@60%");
    await fs.writeFile(missing, "{nope");
    assert.equal(readHandoffMark(missing, { enabled: true, percent: 80 }, {}), "handoff ⚠");
  });
});

test("uninstall leaves the stored default with the other user settings", async () => {
  await withTempDir(async (dir) => {
    const root = path.join(dir, "config");
    const installed = runCli(["install", "--root", root, "--yes", "--no-agent-file", "--no-auto-update", "--auto-handoff", "80"]);
    assert.equal(installed.status, 0, installed.stderr);
    const removed = runCli(["uninstall", "--root", root]);
    assert.equal(removed.status, 0, removed.stderr);
    assert.match(removed.stdout, /SETTINGS_KEPT: .*litopencode\.json/u);
    assert.deepEqual((await settings(root)).autoHandoff, { enabled: true, percent: 80 });
  });
});

// ---- the user default reaches both plugin entries

async function withUserDefault(value, run) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-dial-entry-")));
  const saved = { xdg: process.env.XDG_CONFIG_HOME, on: process.env.LITOPENCODE_AUTO_HANDOFF, percent: process.env.LITOPENCODE_AUTO_HANDOFF_PERCENT };
  delete process.env.LITOPENCODE_AUTO_HANDOFF;
  delete process.env.LITOPENCODE_AUTO_HANDOFF_PERCENT;
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
  try {
    await storeAutoHandoffDefault(path.join(dir, "xdg", "opencode"), value);
    await run(dir);
  } finally {
    for (const [name, key] of [["XDG_CONFIG_HOME", "xdg"], ["LITOPENCODE_AUTO_HANDOFF", "on"], ["LITOPENCODE_AUTO_HANDOFF_PERCENT", "percent"]]) {
      if (saved[key] === undefined) delete process.env[name];
      else process.env[name] = saved[key];
    }
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function openCodeOneAsks(dir, total) {
  const calls = [];
  const client = {
    session: {
      get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }),
      promptAsync: async (request) => { calls.push(request); return { data: undefined }; },
      summarize: async () => ({ data: true }),
      status: async () => ({ data: { ses_w: { type: "idle" } } })
    },
    config: { providers: async () => ({ data: { providers: [{ id: "prov", models: { mod: { id: "mod", limit: { context: 1000, output: 10 } } } }], default: {} } }) },
    tui: { showToast: async () => ({ data: true }) }
  };
  const hooks = await litOpenCode.pluginModule.server({ directory: dir, worktree: dir, project: {}, client, experimental_workspace: { register() {} }, serverUrl: new URL("http://localhost:4096"), $: {} });
  try {
    await hooks.event({ event: { type: "message.updated", properties: { info: {
      id: "msg_a", sessionID: "ses_w", role: "assistant", providerID: "prov", modelID: "mod", mode: "lit-loop", parentID: "msg_u", path: { cwd: "/", root: "/" }, cost: 0,
      time: { created: Date.now(), completed: Date.now() }, tokens: { input: total, output: 0, reasoning: 0, cache: { read: 0, write: 0 } } } } } });
    await hooks.event({ event: { type: "session.idle", properties: { sessionID: "ses_w" } } });
  } finally {
    await hooks.dispose?.();
  }
  return calls.length > 0;
}

async function openCodeTwoAsks(dir, total) {
  const fake = createFakeV2Context({
    directory: dir,
    sessions: { ses_root: { id: "ses_root", agent: "lit-loop" } },
    models: [{ id: "openai/gpt-test", modelID: "gpt-test", providerID: "openai", name: "test", limit: { context: 1000 } }]
  });
  const cleanup = await setupLitOpenCodeServer(fake.context);
  try {
    const at = (type, data) => ({ id: `evt_${type}`, created: Date.now(), type, data });
    fake.emit(at("session.step.started", { sessionID: "ses_root", assistantMessageID: "msg_a1", agent: "lit-loop", model: { providerID: "openai", id: "gpt-test" }, started: Date.now() }));
    fake.emit(at("session.step.ended", { sessionID: "ses_root", assistantMessageID: "msg_a1", finish: "stop", cost: 0, tokens: { input: total, output: 0, reasoning: 0, cache: { read: 0, write: 0 } } }));
    fake.emit(at("session.status", { sessionID: "ses_root", status: { type: "idle" } }));
    await until(() => fake.prompts.length > 0).catch(() => undefined);
    return fake.prompts.length > 0;
  } finally {
    await cleanup();
  }
}

test("OpenCode 1 and OpenCode 2 both run the handoff at the user default, in a project that set nothing", async () => {
  for (const [name, asks] of [["OpenCode 1", openCodeOneAsks], ["OpenCode 2", openCodeTwoAsks]]) {
    await withUserDefault(50, async (dir) => {
      assert.equal(await asks(dir, 600), true, `${name}: 60% is past a stored 50`);
    });
    await withUserDefault(80, async (dir) => {
      assert.equal(await asks(dir, 600), false, `${name}: 60% is under a stored 80`);
      assert.equal(await asks(dir, 850), true, `${name}: 85% is past a stored 80`);
    });
    await withUserDefault("off", async (dir) => {
      assert.equal(await asks(dir, 950), false, `${name}: a stored off keeps it quiet`);
    });
  }
});
