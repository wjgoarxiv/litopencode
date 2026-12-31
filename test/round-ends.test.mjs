import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { roundEndsLine } from "../src/cli/round-ends.ts";
import { fontFolders, iconFontInstalled } from "../src/round-glyphs.ts";
import { spawnSync } from "node:child_process";
import { agentCommands } from "../src/cli/agent-guide.ts";
import { runCli, withTempDir } from "../test-support/cli-fixture.ts";

// The rule itself (the escape, the terminal, the font) and the lines are in round-default.test.mjs; this file keeps the
// colour rules, the line lengths and what the real installer and the real cards do in a throwaway HOME.
const line = (facts = {}) => roundEndsLine({ surface: true, env: {}, platform: "darwin", iconFont: () => false, ...facts });
const noPty = process.platform === "win32" || spawnSync("python3", ["-c", "import pty, termios"]).status !== 0 ? "requires POSIX PTY and python3" : false;
// A throwaway HOME hides the user's own fonts; the machine's folders stay in sight.
const noRoom = process.platform === "win32" ? "Windows gets no font" : iconFontInstalled(fontFolders({}, process.platform)) ? "an icon font is installed for the whole machine" : false;
const colour = { COLORTERM: "truecolor", TERM: "xterm-256color" };

// The install line of the guide up to its flags: it works on a machine without a global litopencode.
const npmExec = agentCommands.install.replace(/ --yes$/u, "");

test("the colours of the terminal count only when stdout is one", () => {
  const cases = [[{ ...colour, NO_COLOR: "1" }, /NO_COLOR/u], [{ TERM: "dumb" }, /TERM=dumb/u], [{ ...colour, COLORFGBG: "0;15" }, /light ground/u], [{ TERM: "xterm-256color" }, /fewer colours/u]];
  for (const [env, reason] of cases) {
    const shown = line({ env: { ...env, TERM_PROGRAM: "vscode" }, stream: { isTTY: true } });
    assert.match(shown, /^ROUND_ENDS: square \([^;]+; [^)]+\)$/u);
    assert.match(shown, reason);
    assert.match(line({ env: { ...env, TERM_PROGRAM: "vscode" } }), /^ROUND_ENDS: ready in/u);
  }
});

test("every ROUND_ENDS line fits 80 columns beside a full command and claims nothing about how macOS finds fonts", () => {
  const all = [line(), line({ surface: false }), line({ iconFont: () => true }), line({ env: { SSH_CONNECTION: "a" } }), line({ platform: "win32" }), line({ env: { LITOPENCODE_HUD_GLYPHS: "square" } }),
    line({ failure: "that name is taken" }), line({ env: { WT_SESSION: "x" } }), ...[{ NO_COLOR: "1" }, { TERM: "dumb" }, { ...colour, COLORFGBG: "0;7" }, {}].map((env) => line({ env, stream: { isTTY: true } }))];
  for (const text of all) {
    assert.ok(text.replace(npmExec, "").length <= 80, `${text.length}: ${text}`);
    assert.doesNotMatch(text, /macos/iu);
    if (text.includes("litopencode install")) assert.ok(text.includes(npmExec), text);
  }
});

// The real installer on a custom root, in a throwaway HOME without a terminal.
function installer(dir) {
  const home = path.join(dir, "home");
  const root = path.join(dir, "config");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(root, { recursive: true });
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, "xdg"), XDG_DATA_HOME: path.join(home, "data"), LANG: "en_US.UTF-8", TERM: "xterm-256color", NO_UPDATE_NOTIFIER: "1", LITOPENCODE_NO_ICON_FONT: undefined };
  const run = (args, extra = {}) => runCli([...args, "--root", root], { cwd: home, env: { ...env, ...extra } });
  const roundEnds = (result) => result.stdout.split("\n").filter((text) => text.includes("ROUND_ENDS:"));
  return { home, root, run, roundEnds };
}

test("an old saved glyphs value is left where it is, never read, and doctor names no choice", () => withTempDir(async (dir) => {
  const { root, run, home } = installer(dir);
  const file = path.join(root, "litopencode.json");
  fs.writeFileSync(file, JSON.stringify({ glyphs: "square" }));
  const noFont = { LITOPENCODE_NO_ICON_FONT: "1" };
  const first = run(["install", "--yes", "--glyphs", "auto"], noFont);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).glyphs, "square", "an install does not rewrite the old value");
  const doctor = JSON.parse(run(["doctor"], noFont).stdout);
  assert.deepEqual(Object.keys(doctor.roundEnds).sort(), ["iconFont", "line"]);
  assert.equal(fs.existsSync(path.join(home, "Library", "Fonts")) || fs.existsSync(path.join(home, "data", "fonts")), false);
}));

const overSsh = (dir, config, more = {}) => ({ PATH: process.env.PATH, HOME: dir, USERPROFILE: dir, XDG_CONFIG_HOME: path.join(dir, config), SSH_CONNECTION: "a b c d", LANG: "en_US.UTF-8", TERM: "xterm-256color", COLORTERM: "truecolor", NO_UPDATE_NOTIFIER: "1", LITOPENCODE_NO_TERN: "1", ...more });

test("the installer's cards ignore a saved choice: round where the terminal draws the ends, square over SSH", { skip: noPty }, () => withTempDir(async (dir) => {
  for (const saved of ["auto", "round", "square"]) {
    const root = path.join(dir, "xdg", "opencode");
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, "litopencode.json"), JSON.stringify({ glyphs: saved }));
    // The default root needs a host before it draws a card, so the cards read a custom one.
    for (const [more, round] of [[{}, false], [{ WT_SESSION: "1" }, true]]) {
      const run = spawnSync("python3", [path.resolve("test-support/installed-tty.py")], { input: JSON.stringify({ argv: [process.execPath, path.resolve("bin/litopencode.cjs"), "install", "--root", root, "--no-model-prompt", "--no-auto-update"], cwd: dir, env: overSsh(dir, "other", more), steps: [["Permissions[\\s\\S]*?Ctrl\\+C stop", "\u0003"]], cols: 100, rows: 40 }), encoding: "utf8", maxBuffer: 1 << 24 });
      assert.equal(/[\ue0b4\ue0b6]/u.test(JSON.parse(run.stdout).output), round, `${saved} ${JSON.stringify(more)}`);
    }
  }
}));

const userFonts = (home) => process.platform === "darwin" ? path.join(home, "Library", "Fonts") : path.join(home, "data", "fonts");
const badArchive = (dir) => {
  const archive = path.join(dir, "bad.zip");
  fs.writeFileSync(archive, "not the pinned archive");
  return archive;
};

test("a bad archive still installs and says why no font came", { skip: noRoom }, () => withTempDir(async (dir) => {
  const { home, run, roundEnds } = installer(dir);
  const fonts = userFonts(home);
  const archive = badArchive(dir);
  const dry = run(["install", "--dry-run"], { LITOPENCODE_ICON_FONT_ARCHIVE: archive });
  const plan = JSON.parse(dry.stdout).roundEnds;
  assert.deepEqual([plan.iconFont.folder, plan.iconFont.files[0]], [fonts, "SymbolsNerdFontMono-Regular.ttf"]);
  const failed = run(["install", "--yes"], { LITOPENCODE_ICON_FONT_ARCHIVE: archive });
  assert.equal(failed.status, 0, failed.stderr);
  assert.match(failed.stdout, /ICON_FONT: not installed \(checksum differs\)/u);
  assert.deepEqual(roundEnds(failed), ["ROUND_ENDS: square (font not installed (checksum differs); rerun install)"]);
  assert.equal(fs.existsSync(fonts), false);
}));

test("an install with an icon font of the user's here adds nothing and prints no font line", { skip: noRoom }, () => withTempDir(async (dir) => {
  const { home, run, roundEnds } = installer(dir);
  const fonts = userFonts(home);
  const archive = badArchive(dir);
  fs.mkdirSync(fonts, { recursive: true });
  fs.writeFileSync(path.join(fonts, "HackNerdFont-Regular.ttf"), "mine");
  const here = run(["install", "--yes"], { LITOPENCODE_ICON_FONT_ARCHIVE: archive });
  assert.equal(here.status, 0, here.stderr);
  assert.doesNotMatch(here.stdout, /ICON_FONT:/u);
  if (process.platform === "darwin" || process.platform === "linux") assert.match(roundEnds(here)[0], /^ROUND_ENDS: check /u);
  assert.deepEqual(fs.readdirSync(fonts), ["HackNerdFont-Regular.ttf"]);
  for (const text of here.stdout.split("\n")) assert.ok(Array.from(text).length <= 80, text);
}));

test("doctor without an install says no surface is on", () => withTempDir(async (dir) => {
  const { run } = installer(dir);
  assert.match(JSON.parse(run(["doctor"]).stdout).roundEnds.line, /no surface enabled/u);
}));

test("the flags that went away are refused, the ones that stay are not", () => {
  for (const args of [["doctor", "--round"], ["doctor", "--glyphs", "auto"], ["install", "--glyphs"], ["install", "--glyphs", "nerd"], ["install", "--glyphs", "round"], ["install", "--glyphs", "square"], ["icon-font"], ["icon-font", "nope"]]) assert.equal(runCli(args).status, 2, args.join(" "));
  for (const args of [["install", "--dry-run", "--round"], ["install", "--dry-run", "--glyphs", "auto"]]) assert.equal(runCli(args, { env: { ...process.env, LITOPENCODE_NO_ICON_FONT: "1" } }).status, 0, args.join(" "));
});
