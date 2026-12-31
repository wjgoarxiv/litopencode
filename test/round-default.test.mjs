// Round ends by default: auto is the only choice, the icon font comes with install and update, a gauge has no brackets.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parseArgs } from "../src/cli/args.ts";
import { allConfigKeys } from "../src/cli/config-command.ts";
import { fontAtSessionStart } from "../src/cli/icon-font-session.ts";
import { roundEndsLine } from "../src/cli/round-ends.ts";
import { runUpdateCommand } from "../src/cli/update-uninstall.ts";
import { roundCaps } from "../src/round-glyphs.ts";
import { createLitOpenCodePlugin } from "../src/server.ts";
import { paletteFromTheme } from "../src/tui/mission-text.ts";
import { threadGauge, threadLines } from "../src/tui/mission-threads.ts";
import { runCli } from "../src/cli.ts";
import { withTempDir } from "../test-support/cli-fixture.ts";
import { fixtureArchive, fixturePins } from "../test-support/font-fixture.mjs";
import { createFakeV2Context } from "../test-support/opencode-v2-fake.mjs";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";

const never = () => assert.fail("the fonts are not looked at");
const capGlyphs = /[\ue0b4\ue0b6]/u;
const colour = { COLORTERM: "truecolor", TERM: "xterm-256color" };
const line = (facts = {}) => roundEndsLine({ surface: true, env: {}, platform: "darwin", iconFont: () => false, ...facts });

// ---- R2: auto is the only choice -------------------------------------------------------------------------------

test("auto is the rule: a terminal that draws the ends, else an icon font here and no SSH", () => {
  assert.equal(roundCaps({ WT_SESSION: "x" }, never), true);
  assert.equal(roundCaps({}, () => true), true);
  assert.equal(roundCaps({}, () => false), false);
  assert.equal(roundCaps({ SSH_CONNECTION: "a b c d" }, never), false);
});

test("only LITOPENCODE_HUD_GLYPHS=square is an escape; round, basic and the old name are no setting", () => {
  for (const env of [{}, { WT_SESSION: "x" }, { TERM_PROGRAM: "vscode" }]) {
    assert.equal(roundCaps({ ...env, LITOPENCODE_HUD_GLYPHS: "square" }, () => true), false, JSON.stringify(env));
    assert.equal(roundCaps({ ...env, LITOPENCODE_HUD_GLYPHS: "SQUARE" }, () => true), false);
  }
  for (const value of ["round", "nerd", "basic", "auto", "unknown", ""]) {
    assert.equal(roundCaps({ LITOPENCODE_HUD_GLYPHS: value }, () => false), false, `${value} does not force round`);
    assert.equal(roundCaps({ LITOPENCODE_HUD_GLYPHS: value }, () => true), true, `${value} does not force square`);
  }
  assert.equal(roundCaps({ LITOPENCODE_GLYPHS: "square" }, () => true), true, "the old variable is gone");
});

/** Runs `fn` with these variables set (undefined removes one), then puts every one back. */
async function withEnv(vars, fn) {
  const before = Object.fromEntries(Object.keys(vars).map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries(vars)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("a saved glyphs value from an old install is read as auto, whatever it says", () => withTempDir(async (dir) => {
  const home = path.join(dir, "home");
  const config = path.join(home, "xdg", "opencode");
  fs.mkdirSync(config, { recursive: true });
  let turn = 0;
  for (const saved of ["square", "round", "nerd", "auto"]) {
    fs.writeFileSync(path.join(config, "litopencode.json"), JSON.stringify({ glyphs: saved }));
    // The answer lasts for the process, so each turn loads its own copy of the module.
    const drawsRound = async (caps) => withEnv({ HOME: home, XDG_CONFIG_HOME: path.join(home, "xdg"), XDG_DATA_HOME: path.join(home, "data"), LITOPENCODE_HUD_GLYPHS: undefined, LITOPENCODE_GLYPHS: undefined, SSH_CONNECTION: undefined, WT_SESSION: undefined, TERM: undefined, TERM_PROGRAM: undefined, KITTY_WINDOW_ID: undefined, ...caps }, async () => (await import(`../src/round-glyphs.ts?saved-${(turn += 1)}`)).roundGlyphs());
    assert.equal(await drawsRound({ WT_SESSION: "x" }), true, `${saved}: a terminal that draws the ends wins over a saved choice`);
    assert.equal(await drawsRound({ SSH_CONNECTION: "a b c d" }), false, `${saved}: nothing saved forces round over SSH`);
  }
}));

test("--glyphs takes only auto; --round is accepted and does nothing; the settings list has no glyphs", async () => {
  assert.equal(parseArgs(["install", "--glyphs", "auto"]).glyphs, undefined);
  for (const value of ["square", "round", "nerd"]) assert.throws(() => parseArgs(["install", "--glyphs", value]), /glyphs/u, value);
  assert.throws(() => parseArgs(["install", "--glyphs"]), /glyphs/u);
  assert.notEqual((await runCli(["install", "--glyphs", "square"])).exitCode, 0);
  assert.equal(parseArgs(["install", "--round"]).command, "install");
  assert.equal(parseArgs(["icon-font", "add"]).iconFontAction, "add");
  assert.equal(parseArgs(["icon-font", "remove"]).iconFontAction, "remove");
  assert.equal(allConfigKeys.includes("glyphs"), false);
});

// ---- R3: no brackets, no caps without a font --------------------------------------------------------------------

const rows = [{ name: "start-work", status: "paused", done: 3, total: 10, kind: "stack" }, { name: "build", status: "working", done: 4, total: 4, kind: "stack" }];
const options = { now: Date.parse("2026-12-21T12:00:00Z"), motion: false };
const drawn = (palette) => threadLines(rows, palette, 100, options).map((row) => row.map((segment) => segment.text).join(""));

test("a thread gauge keeps its cells and loses its brackets", () => {
  assert.equal(threadGauge(3, 10, 8), "▉▉░░░░░░ 3/10");
  assert.equal(threadGauge(10, 10, 4), "▉▉▉▉ 10/10");
  assert.equal(threadGauge(undefined, 10, 8), "");
});

test("no font: the lane gauge has no bracket and no cap glyph; with a font it draws the round ends", () => {
  const plain = drawn(paletteFromTheme(undefined)).join("\n");
  assert.match(plain, /▉▉░░░░░░ 3\/10/u);
  assert.doesNotMatch(plain, /[\[\]]/u);
  assert.doesNotMatch(plain, capGlyphs);
  const round = drawn({ ...paletteFromTheme(undefined), round: true }).join("\n");
  assert.match(round, capGlyphs);
  assert.doesNotMatch(round, /[\[\]]/u);
});

// ---- R4: the ROUND_ENDS line -------------------------------------------------------------------------------------

test("ROUND_ENDS: ready for a terminal that draws the ends, check for an icon font, else one reason and one fix", () => {
  for (const env of [{ TERM_PROGRAM: "vscode" }, { TERM_PROGRAM: "ghostty" }, { WT_SESSION: "x" }, { KITTY_WINDOW_ID: "1" }]) {
    assert.equal(line({ env }), "ROUND_ENDS: ready in a dark full-colour terminal", JSON.stringify(env));
    assert.equal(line({ env: { ...env, ...colour }, stream: { isTTY: true } }), "ROUND_ENDS: ready");
  }
  assert.equal(line({ iconFont: () => true }), "ROUND_ENDS: check (icon font is here; show your user step 8 of install --agent)");
  assert.equal(line(), "ROUND_ENDS: square (no icon font; rerun install)");
  assert.equal(line({ failure: "download failed" }), "ROUND_ENDS: square (font not installed (download failed); rerun install)");
  assert.equal(line({ surface: false }).startsWith("ROUND_ENDS: square (no surface enabled; run "), true);
  assert.match(line({ env: { SSH_CONNECTION: "a" }, iconFont: never }), /^ROUND_ENDS: square \(SSH; /u);
  assert.match(line({ platform: "win32" }), /^ROUND_ENDS: square \(Windows console; /u);
  assert.equal(line({ env: { LITOPENCODE_HUD_GLYPHS: "square", WT_SESSION: "x" } }), "ROUND_ENDS: square (LITOPENCODE_HUD_GLYPHS=square; unset it)");
  for (const text of [line(), line({ failure: "that name is taken" }), line({ env: { SSH_CONNECTION: "a" } }), line({ env: { LITOPENCODE_HUD_GLYPHS: "square" } })]) {
    assert.doesNotMatch(text, /--round|--glyphs/u, text);
    assert.ok(text.length <= 90, text);
  }
});

// ---- R1: the font comes along ----------------------------------------------------------------------------------

/** The real installer, in this process, on a custom root in a throwaway HOME, with a fixture archive. */
function installer(dir, { platform, offline = false, extra = {} } = {}) {
  const home = path.join(dir, "home");
  const root = path.join(dir, "config");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(root, { recursive: true });
  const archive = path.join(dir, "fixture.zip");
  fs.writeFileSync(archive, fixtureArchive);
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, "xdg"), XDG_DATA_HOME: path.join(home, "data"), LANG: "en_US.UTF-8", TERM: "xterm-256color", NO_UPDATE_NOTIFIER: "1", LITOPENCODE_ICON_FONT_ARCHIVE: archive, ...extra };
  const iconFont = { pins: fixturePins, systemFolders: [], ...(platform === undefined ? {} : { platform }), ...(offline ? { fetch: async () => { throw new Error("offline"); } } : {}) };
  // The installer runs in this process, with this process's environment swapped for a throwaway one.
  const blank = Object.fromEntries(Object.keys(process.env).filter((key) => /^(LITOPENCODE_|CI$|NO_COLOR$|SSH_|TERM_PROGRAM$|WT_SESSION$|KITTY_WINDOW_ID$)/u.test(key)).map((key) => [key, undefined]));
  const run = (args, more = {}) => withEnv({ ...blank, ...env, ...(offline ? { LITOPENCODE_ICON_FONT_ARCHIVE: undefined } : {}), ...more }, () => runCli([...args, "--root", root], { iconFont }));
  const fonts = process.platform === "darwin" ? path.join(home, "Library", "Fonts") : path.join(home, "data", "fonts");
  return { home, root, run, fonts };
}

test("a fresh install with no font adds the pinned font with no question", { skip: process.platform === "win32" }, () => withTempDir(async (dir) => {
  const { run, fonts, home } = installer(dir, { platform: process.platform === "darwin" ? "darwin" : "linux" });
  const result = await run(["install", "--yes"]);
  assert.equal(result.exitCode, 0, result.stderr);
  assert.match(result.stdout, /ICON_FONT: added SymbolsNerdFontMono-Regular\.ttf/u);
  assert.deepEqual(fs.readdirSync(fonts).sort(), ["SymbolsNerdFontMono-LICENSE.txt", "SymbolsNerdFontMono-Regular.ttf"]);
  assert.equal(fs.existsSync(path.join(home, ".litopencode", "icon-font.json")), true);
  assert.doesNotMatch(result.stdout, /\?\s*\[y\/n\]|Install the font|--round/iu, "no question and no flag to find");
  const again = await run(["install", "--yes"]);
  assert.doesNotMatch(again.stdout, /ICON_FONT: added/u, "a second install adds nothing");
  assert.equal(fs.readdirSync(fonts).length, 2);
}));

test("an offline download prints one line and the install still exits 0", { skip: process.platform === "win32" }, () => withTempDir(async (dir) => {
  const { run, fonts } = installer(dir, { platform: process.platform === "darwin" ? "darwin" : "linux", offline: true });
  const result = await run(["install", "--yes"]);
  assert.equal(result.exitCode, 0, result.stderr);
  const lines = result.stdout.split("\n").filter((text) => text.includes("ICON_FONT:"));
  assert.deepEqual(lines, ["ICON_FONT: not installed (download failed)"]);
  assert.match(result.stdout, /ROUND_ENDS: square \(font not installed \(download failed\); rerun install\)/u);
  assert.equal(fs.existsSync(fonts), false);
}));

test("Windows is unchanged: no font and no font line", () => withTempDir(async (dir) => {
  const { run, fonts } = installer(dir, { platform: "win32" });
  const result = await run(["install", "--yes"]);
  assert.equal(result.exitCode, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /ICON_FONT:/u);
  assert.equal(fs.existsSync(fonts), false);
}));

test("an icon font of the user's is left alone and says nothing; LITOPENCODE_NO_ICON_FONT and the update's own install add none", { skip: process.platform === "win32" }, () => withTempDir(async (dir) => {
  const platform = process.platform === "darwin" ? "darwin" : "linux";
  const { run, fonts } = installer(dir, { platform });
  const skipped = await run(["install", "--yes"], { LITOPENCODE_NO_ICON_FONT: "1" });
  assert.deepEqual([skipped.exitCode, /ICON_FONT:/u.test(skipped.stdout), fs.existsSync(fonts)], [0, false, false]);
  const inUpdate = await run(["install", "--yes"], { LITOPENCODE_AUTO_UPDATE_IN_PROGRESS: "1" });
  assert.deepEqual([inUpdate.exitCode, /ICON_FONT:/u.test(inUpdate.stdout), fs.existsSync(fonts)], [0, false, false], "the automatic update never downloads");
  fs.mkdirSync(fonts, { recursive: true });
  fs.writeFileSync(path.join(fonts, "HackNerdFont-Regular.ttf"), "mine");
  const here = await run(["install", "--yes"]);
  assert.equal(here.exitCode, 0);
  assert.doesNotMatch(here.stdout, /ICON_FONT:/u);
  assert.deepEqual(fs.readdirSync(fonts), ["HackNerdFont-Regular.ttf"]);
}));

test("a dry run names the font and downloads nothing; the flag --round is still accepted", { skip: process.platform === "win32" }, () => withTempDir(async (dir) => {
  const { run, fonts } = installer(dir, { platform: process.platform === "darwin" ? "darwin" : "linux" });
  for (const args of [["install", "--dry-run"], ["install", "--dry-run", "--round"]]) {
    const plan = JSON.parse((await run(args)).stdout).roundEnds;
    assert.deepEqual([plan.iconFont.state, plan.iconFont.files[0], "choice" in plan], ["add", "SymbolsNerdFontMono-Regular.ttf", false]);
  }
  assert.equal(fs.existsSync(fonts), false);
  assert.equal((await run(["install", "--yes", "--round", "--glyphs", "auto"])).exitCode, 0);
}));

test("icon-font add puts the font in place, quietly when one is here", { skip: process.platform === "win32" }, () => withTempDir(async (dir) => {
  const { run, fonts } = installer(dir, { platform: process.platform === "darwin" ? "darwin" : "linux" });
  const first = await run(["icon-font", "add"]);
  assert.equal(first.exitCode, 0, first.stderr);
  assert.match(first.stdout, /^ICON_FONT: added /u);
  assert.equal(fs.readdirSync(fonts).length, 2);
  assert.match((await run(["icon-font", "add"])).stdout, /ICON_FONT: an icon font is already here/u);
}));

test("litopencode update adds the font after a finished update, with no question", { skip: process.platform === "win32" }, () => withTempDir(async (dir) => {
  const platform = process.platform === "darwin" ? "darwin" : "linux";
  const { fonts, root } = installer(dir, { platform });
  const home = path.join(dir, "home");
  const archive = path.join(dir, "fixture.zip");
  const blank = Object.fromEntries(Object.keys(process.env).filter((key) => /^(LITOPENCODE_|CI$)/u.test(key)).map((key) => [key, undefined]));
  const vars = { ...blank, HOME: home, XDG_CONFIG_HOME: path.join(home, "xdg"), XDG_DATA_HOME: path.join(home, "data"), LITOPENCODE_ICON_FONT_ARCHIVE: archive };
  const deps = { currentVersion: "1.0.0", fetchLatestVersion: async () => "1.1.0", runUpdate: async () => ({ status: "updated" }), iconFont: { pins: fixturePins, systemFolders: [], platform } };
  const result = await withEnv(vars, () => runUpdateCommand(["--root", root], deps));
  assert.equal(result.exitCode, 0, result.stderr);
  assert.match(result.stdout, /^UPDATED: /u);
  assert.match(result.stdout, /ICON_FONT: added SymbolsNerdFontMono-Regular\.ttf/u);
  assert.equal(fs.readdirSync(fonts).length, 2);
  const again = await withEnv(vars, () => runUpdateCommand(["--root", root], deps));
  assert.doesNotMatch(again.stdout, /ICON_FONT:/u, "a font is here, so nothing is said");
}));

// ---- R1: the session start ----------------------------------------------------------------------------------------

function sessionFixture(dir, extra = {}) {
  const calls = [];
  const input = {
    homeDir: path.join(dir, "home"),
    env: {},
    platform: "linux",
    entry: "/pkg/bin/litopencode.cjs",
    hasFont: () => false,
    now: () => Date.parse("2026-12-21T09:00:00Z"),
    launch: (file, args, options) => {
      calls.push({ file, args, options });
      return { unref() {}, on() {} };
    },
    ...extra
  };
  fs.mkdirSync(input.homeDir, { recursive: true });
  return { calls, input };
}

test("a session start with no font starts one detached install a day and returns at once", () => withTempDir(async (dir) => {
  const { calls, input } = sessionFixture(dir);
  const began = performance.now();
  assert.equal(await fontAtSessionStart(input), "started");
  assert.ok(performance.now() - began < 200, "the session start waits for nothing");
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args, ["/pkg/bin/litopencode.cjs", "icon-font", "add"]);
  assert.equal(calls[0].options.detached, true);
  assert.equal(calls[0].options.stdio, "ignore");
  assert.equal(calls[0].options.timeout, 60_000);
  assert.equal(calls[0].options.env.LITOPENCODE_AUTO_UPDATE_IN_PROGRESS, undefined);
  assert.equal(fs.existsSync(path.join(input.homeDir, ".litopencode", "icon-font-check.json")), true, "the throttle lives in the state folder");
  assert.equal(await fontAtSessionStart({ ...input, now: () => Date.parse("2026-12-21T20:00:00Z") }), "throttled");
  assert.equal(await fontAtSessionStart({ ...input, now: () => Date.parse("2026-12-22T08:00:00Z") }), "throttled", "23 hours later");
  assert.equal(calls.length, 1);
  assert.equal(await fontAtSessionStart({ ...input, now: () => Date.parse("2026-12-22T09:00:01Z") }), "started", "a day later");
  assert.equal(calls.length, 2);
}));

test("a session start starts nothing with a font here, on Windows, with the opt-out, in CI, or when it cannot start the install", () => withTempDir(async (dir) => {
  for (const [label, extra] of [["font", { hasFont: () => true }], ["win32", { platform: "win32" }], ["opt-out", { env: { LITOPENCODE_NO_ICON_FONT: "1" } }], ["ci", { env: { CI: "1" } }]]) {
    const { calls, input } = sessionFixture(path.join(dir, label), extra);
    assert.match(await fontAtSessionStart(input), /^(present|unsupported|disabled)$/u, label);
    assert.equal(calls.length, 0, label);
    assert.equal(fs.existsSync(path.join(input.homeDir, ".litopencode", "icon-font-check.json")), false, `${label} leaves no throttle`);
  }
  const { input } = sessionFixture(path.join(dir, "throws"), { launch: () => { throw new Error("no install"); } });
  assert.equal(await fontAtSessionStart(input), "failed", "a refused start never reaches the session");
}));

test("the plugin starts the font step without waiting for it, on OpenCode 1", async () => {
  let started = 0;
  const never = new Promise(() => {});
  const plugin = createLitOpenCodePlugin(async () => ({ status: "skipped" }), () => { started += 1; return never; });
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/private/tmp", "round-default-plugin-"));
  try {
    const began = performance.now();
    const hooks = await plugin({ directory: dir, worktree: dir });
    assert.equal(typeof hooks, "object");
    assert.equal(started, 1);
    assert.ok(performance.now() - began < 5000);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("OpenCode 2 starts the font step too, without waiting for it", async () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/private/tmp", "round-default-v2-"));
  let started = 0;
  try {
    const fake = createFakeV2Context({ directory: dir, sessions: {} });
    const cleanup = await setupLitOpenCodeServer(fake.context, () => { started += 1; return new Promise(() => {}); });
    assert.equal(started, 1);
    await cleanup();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
