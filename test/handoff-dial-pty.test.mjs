import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

// The real installer on a pseudo-terminal with a throwaway HOME: the dial card is driven with keys, then the
// plugin's own reader (run from a project folder) and doctor show that the chosen percent is in force.
const repo = path.resolve(import.meta.dirname, "..");
const bin = path.join(repo, "bin", "litopencode.cjs");
const python = spawnSync("python3", ["-c", "import pty, termios"], { encoding: "utf8" });
const skip = process.platform === "win32" || python.status !== 0 ? "requires POSIX PTY and python3" : false;
const strip = (text) => text.replace(/\u001b\[[0-9;?]*[A-Za-z]/gu, "").replace(/\r+\n/gu, "\n");
const card = (title, send) => [`${title}[\\s\\S]*?Ctrl\\+C stop`, send];
// The value sits in a gradient pill, so colour codes may fall between its characters.
const shown = (text) => [...text].join("(?:\\x1b\\[[0-9;]*m)*");
const right = "\u001b[C";
const pack = card("LitFamily extensions", "n");
const bareArgs = ["--no-model-prompt", "--no-permission-prompt", "--no-agent-file"];

async function withHome(run) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-dial-"));
  try {
    const xdg = path.join(home, "xdg");
    const root = path.join(xdg, "opencode");
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(path.join(root, "opencode.json"), "{}");
    const project = path.join(home, "project");
    await fs.mkdir(path.join(project, ".git"), { recursive: true });
    // A stand-in `opencode` first on PATH, so this runs on a machine without OpenCode (CI) and starts no real host.
    const bins = path.join(home, "bin");
    await fs.mkdir(bins);
    await fs.writeFile(path.join(home, "fake-opencode.mjs"), [
      "import fs from 'node:fs';",
      "if (process.argv[2] === '--version') { console.log('1.18.35'); process.exit(0); }",
      "if (process.argv[2] !== 'plugin') process.exit(2);",
      `const file = ${JSON.stringify(path.join(root, "opencode.json"))};`,
      "const config = JSON.parse(fs.readFileSync(file, 'utf8'));",
      "config.plugin = [...new Set([...(config.plugin ?? []), process.argv[3]])];",
      "fs.writeFileSync(file, JSON.stringify(config));"
    ].join("\n"));
    await fs.writeFile(path.join(bins, "opencode"), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(path.join(home, "fake-opencode.mjs"))} "$@"\n`, { mode: 0o755 });
    const env = { ...process.env, PATH: `${bins}${path.delimiter}${process.env.PATH}`, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: xdg, XDG_DATA_HOME: path.join(home, "data"), XDG_CACHE_HOME: path.join(home, "cache"),
      LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8", TERM: "xterm-256color", COLORTERM: "truecolor", NO_UPDATE_NOTIFIER: "1", LITOPENCODE_HUD_GLYPHS: "square" };
    for (const key of ["CI", "NO_COLOR", "FORCE_COLOR", "LC_CTYPE", "OPENAI_API_KEY", "XAI_API_KEY", "LITOPENCODE_AGENT_FILE_PROMPT", "LITOPENCODE_AGENT_FILE", "COLORFGBG", "LITOPENCODE_AUTO_HANDOFF", "LITOPENCODE_AUTO_HANDOFF_PERCENT"]) delete env[key];
    return await run({ root, env, home, project });
  } finally {
    await fs.rm(home, { recursive: true, force: true });
  }
}

function tty({ root, env, home }, steps, { args = bareArgs, answers = [], cols = 100, rows = 40, extraEnv = {} } = {}) {
  const result = spawnSync("python3", [path.join(repo, "test-support", "installed-tty.py")], {
    input: JSON.stringify({ argv: [process.execPath, bin, "install", "--root", root, "--no-auto-update", ...args], cwd: home, env: { ...env, ...extraEnv }, steps, answers, cols, rows }),
    encoding: "utf8", timeout: 100_000, maxBuffer: 16 * 1024 * 1024
  });
  assert.equal(result.status, 0, result.stderr);
  const receipt = JSON.parse(result.stdout);
  assert.equal(receipt.timedOut, false, strip(receipt.output).slice(-3000));
  return receipt;
}
const stored = async (root) => JSON.parse(await fs.readFile(path.join(root, "litopencode.json"), "utf8")).autoHandoff;

/** What the plugin's own reader says from a project folder, in a child process with the same environment. */
function inForce({ env, project }, extra = {}) {
  const script = `
    import { loadConfig } from ${JSON.stringify(path.join(repo, "src", "config.ts"))};
    import { createAutoHandoffSettings } from ${JSON.stringify(path.join(repo, "src", "auto-handoff.ts"))};
    const loaded = await loadConfig(process.cwd());
    const now = await createAutoHandoffSettings({ stateFile: loaded.paths.autoHandoffFile, config: loaded.config.autoHandoff }).resolve();
    console.log(JSON.stringify({ enabled: now.enabled, percent: now.percent, sources: now.sources }));
  `;
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], { cwd: project, env: { ...env, ...extra }, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout);
}

function doctorHandoff({ root, env, project }) {
  const run = spawnSync(process.execPath, [bin, "doctor", "--root", root, "--json", "--no-auto-update"], { cwd: project, env, encoding: "utf8", timeout: 60_000 });
  const start = run.stdout.indexOf("{");
  return JSON.parse(run.stdout.slice(start)).autoHandoff ?? JSON.parse(run.stdout.slice(start)).checks?.autoHandoff;
}

test("the real installer: the dial card moves with keys, folds to one line, and the chosen percent is in force from a project", { skip, timeout: 300_000 }, async () => {
  await withHome(async (place) => {
    const receipt = tty(place, [
      card("Output style", "\r"),
      card("Auto handoff", `${right}${right}`),
      // A redraw writes only the rows that changed, so a step waits for the changed value, not for the key hints.
      [shown("50%"), "o"],
      ["\\boff", "8"],
      [shown("10%"), "5\r"],
      pack
    ]);
    const text = strip(receipt.output);
    assert.equal(receipt.exit, 0, text);
    assert.equal(receipt.stepsSent, 6, text);
    assert.match(text, /Auto handoff +85%/u, "the card folds to the chosen value");
    assert.match(text, /LitOpenCode \S+ is installed[\s\S]*Auto handoff +85%/u, "the receipt shows the same line");
    assert.deepEqual(await stored(place.root), { enabled: true, percent: 85 });
    assert.deepEqual(inForce(place), { enabled: true, percent: 85, sources: { enabled: "config", percent: "config" } });
    const doctor = doctorHandoff(place);
    assert.equal(doctor.percent, 85);
    assert.equal(doctor.enabled, true);
  });
});

test("the real installer: off chosen at the card holds in a project, and a typed percent in that project still wins", { skip, timeout: 300_000 }, async () => {
  await withHome(async (place) => {
    const receipt = tty(place, [card("Output style", "\r"), card("Auto handoff", "o\r"), pack]);
    assert.equal(receipt.exit, 0, strip(receipt.output));
    assert.match(strip(receipt.output), /Auto handoff +off/u);
    assert.deepEqual(await stored(place.root), { enabled: false, percent: 40 });
    assert.equal(inForce(place).enabled, false);
    assert.equal(inForce(place, { LITOPENCODE_AUTO_HANDOFF_PERCENT: "60", LITOPENCODE_AUTO_HANDOFF: "1" }).percent, 60, "the environment wins");
    const typed = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import { loadConfig } from ${JSON.stringify(path.join(repo, "src", "config.ts"))};
      import { createAutoHandoffSettings } from ${JSON.stringify(path.join(repo, "src", "auto-handoff.ts"))};
      const loaded = await loadConfig(process.cwd());
      console.log(await createAutoHandoffSettings({ stateFile: loaded.paths.autoHandoffFile, config: loaded.config.autoHandoff }).route("auto on 55", "command"));
    `], { cwd: place.project, env: place.env, encoding: "utf8" });
    assert.equal(typed.status, 0, typed.stderr);
    assert.match(typed.stdout, /ON at 55%/u);
    assert.equal(inForce(place).percent, 55, "a percent typed in the project beats the user default");
  });
});

test("the real installer: a saved value is where the dial starts, and Enter on the untouched card keeps it", { skip, timeout: 300_000 }, async () => {
  await withHome(async (place) => {
    await fs.writeFile(path.join(place.root, "litopencode.json"), JSON.stringify({ autoHandoff: { enabled: true, percent: 80 } }));
    const receipt = tty(place, [card("Output style", "\r"), card("Auto handoff", "\r"), pack]);
    const text = strip(receipt.output);
    assert.equal(receipt.exit, 0, text);
    assert.match(text, /Auto handoff[\s\S]*80%[\s\S]*✓ Auto handoff +80%/u, "the card started on the saved 80 and Enter kept it");
    assert.deepEqual(await stored(place.root), { enabled: true, percent: 80 });
  });
});

test("the real installer: --yes with --auto-handoff stores it and draws no card; a later dial starts there", { skip, timeout: 300_000 }, async () => {
  await withHome(async (place) => {
    const flagged = tty(place, [], { args: [...bareArgs, "--yes", "--auto-handoff", "90"] });
    assert.equal(flagged.exit, 0, strip(flagged.output));
    assert.doesNotMatch(flagged.output, /\u001b\[\?25l/u, "a flag draws no card");
    assert.deepEqual(await stored(place.root), { enabled: true, percent: 90 });
    const later = tty(place, [card("Output style", "\r"), card("Auto handoff", "\u0003")], { args: [...bareArgs, "--provider", "xai", "--model", "grok-4.3"] });
    assert.equal(later.exit, 1);
    const dialText = strip(later.output).slice(strip(later.output).indexOf("Auto handoff"));
    assert.match(dialText, /90%/u, "the dial starts on the stored 90");
    assert.match(dialText, /OpenCode compacts by itself at about 90%/u, "and warns, since a model route makes this install set the host to compact at 90");
  });
});

test("the real installer: a terminal without cards asks one plain question with the default in brackets", { skip, timeout: 300_000 }, async () => {
  await withHome(async (place) => {
    const extraEnv = { TERM: "dumb", LITOPENCODE_EXTENSIONS_PROMPT: "0" };
    const receipt = tty(place, undefined, { answers: ["", "85"], extraEnv });
    const text = strip(receipt.output);
    assert.equal(receipt.exit, 0, text);
    assert.deepEqual(receipt.answers, ["", "85"]);
    assert.match(text, /At what context percent \(10-95\) or off \[40%\]: /u);
    assert.deepEqual(await stored(place.root), { enabled: true, percent: 85 });
  });
  await withHome(async (place) => {
    const receipt = tty(place, undefined, { answers: ["", "off"], extraEnv: { TERM: "dumb", LITOPENCODE_EXTENSIONS_PROMPT: "0" } });
    assert.equal(receipt.exit, 0, strip(receipt.output));
    assert.deepEqual(await stored(place.root), { enabled: false, percent: 40 });
  });
  await withHome(async (place) => {
    const receipt = tty(place, undefined, { answers: ["", "lots"], extraEnv: { TERM: "dumb", LITOPENCODE_EXTENSIONS_PROMPT: "0" } });
    const text = strip(receipt.output);
    assert.equal(receipt.exit, 1, text);
    assert.match(text, /Invalid auto handoff: lots\. Use 10-95 or off\./u);
    assert.deepEqual((await fs.readdir(place.root)).sort(), ["opencode.json"], "nothing was written");
  });
});

test("the real installer: Ctrl+C at the dial stops with exit 1 and nothing written", { skip, timeout: 300_000 }, async () => {
  await withHome(async (place) => {
    const receipt = tty(place, [card("Output style", "\r"), card("Auto handoff", "\u0003")]);
    const text = strip(receipt.output);
    assert.equal(receipt.exit, 1, text);
    assert.match(text, /✗ Auto handoff +stopped/u);
    assert.match(text, /ERROR: Aborted with Ctrl\+C/u);
    assert.deepEqual((await fs.readdir(place.root)).sort(), ["opencode.json"]);
  });
});
