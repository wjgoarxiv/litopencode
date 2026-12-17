// F1 audit failures (plan family-parity-v110): C08 the stored `mark` reaches the programs a session runs; X34 the
// colour depth and plain-terminal settings reach the card; X29 lane toasts and the spinner caption on OpenCode 1.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runCli } from "../src/cli.ts";
import { createLitOpenCodePlugin } from "../src/server.ts";

const client = {
  session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async () => ({ data: undefined }), summarize: async () => ({ data: true }), status: async () => ({ data: {} }) },
  config: { providers: async () => ({ data: { providers: [], default: {} } }) },
  tui: { showToast: async () => ({ data: true }) }
};

async function withXdg(fn) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-f1-")));
  const saved = Object.fromEntries(["XDG_CONFIG_HOME", "LITOPENCODE_MARK", "LITFAMILY_MARK"].map((name) => [name, process.env[name]]));
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
  delete process.env.LITOPENCODE_MARK;
  delete process.env.LITFAMILY_MARK;
  try {
    await fn(dir, path.join(dir, "xdg", "opencode"));
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("C08: `config mark off|meta` reaches every shell the session runs (shell.env), read fresh each call", async () => {
  await withXdg(async (dir, configRoot) => {
    fs.mkdirSync(configRoot, { recursive: true });
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    assert.equal(typeof hooks["shell.env"], "function", "the plugin registers shell.env");
    const envFor = async () => {
      const output = { env: {} };
      await hooks["shell.env"]({ cwd: dir }, output);
      return output.env;
    };
    assert.equal((await envFor()).LITCLAUDE_MARK, "on");
    assert.equal((await runCli(["config", "mark", "off", "--root", configRoot])).exitCode, 0);
    assert.deepEqual(await envFor(), { LITOPENCODE_MARK: "off", LITFAMILY_MARK: "off", LITCLAUDE_MARK: "off" });
    assert.equal((await runCli(["config", "mark", "meta", "--root", configRoot])).exitCode, 0);
    assert.equal((await envFor()).LITCLAUDE_MARK, "meta");
    await hooks.dispose?.();
  });
});

test("X34: the card follows LITOPENCODE_HUD_COLOR_DEPTH and a non-UTF-8 locale on a truecolor terminal", async () => {
  const { hudLook } = await import("../src/tui/mission-text.ts");
  const rich = { TERM: "xterm-256color", COLORTERM: "truecolor", LANG: "en_US.UTF-8" };
  assert.equal(hudLook(rich, "dark").synthwave, true);
  const sixteen = hudLook({ ...rich, LITOPENCODE_HUD_COLOR_DEPTH: "16" }, "dark");
  assert.equal(sixteen.synthwave, false);
  assert.equal(sixteen.palette256, true, "16 snaps every colour to the palette");
  const plain = hudLook({ ...rich, LITOPENCODE_HUD_COLOR_DEPTH: "plain" }, "dark");
  assert.equal(plain.synthwave, false);
  assert.equal(plain.palette256, false);
  assert.match(plain.plain ?? "", /LITOPENCODE_HUD_COLOR_DEPTH=plain/u);
  assert.equal(hudLook({ ...rich, LANG: "C" }, "dark").synthwave, false);
  assert.equal(hudLook({ ...rich, LC_ALL: "C", LANG: "en_US.UTF-8" }, "dark").synthwave, false);
  assert.equal(hudLook({ ...rich, LITOPENCODE_HUD_COLOR_DEPTH: "256" }, "dark").palette256, true);
  assert.equal(hudLook({ TERM: "xterm", LITOPENCODE_HUD_COLOR_DEPTH: "truecolor", LANG: "en_US.UTF-8" }, "dark").synthwave, true);
});

test("X29: OpenCode 1 toasts a lane change and leads its prompt-side line with the workflow and its count", async () => {
  const { oneToast, screenChanges, screenSnapOf } = await import("../src/tui/screen-status.ts");
  const { promptSideLine, paletteFromTheme, lineWidth } = await import("../src/tui/mission-text.ts");
  const view = { active: true, discipline: "lit-loop", phase: "work", progress: { done: 2, total: 5 } };
  const before = screenSnapOf(view, [{ name: "review", status: "working" }]);
  const after = screenSnapOf(view, [{ name: "review", status: "done" }, { name: "tests", status: "working" }]);
  assert.equal(oneToast(screenChanges(before, after)), "lane review done · +1 more");
  assert.equal(oneToast(screenChanges(screenSnapOf(view), screenSnapOf(view))), undefined);
  const src = fs.readFileSync(new URL("../src/tui.ts", import.meta.url), "utf8");
  assert.match(src, /screenSnapOf\(next, threads/u, "OpenCode 1 builds its snap with the lane rows");
  assert.match(src, /promptSideLine\(/u, "OpenCode 1 draws the prompt-side line with the caption");
  const palette = paletteFromTheme({}, "dark");
  const line = promptSideLine({ ...view, steps: [], family: "lit-loop", elapsedMinutes: 1 }, { now: 0 }, palette, 200);
  assert.equal(line[0].text, "lit-loop 2/5");
  assert.ok(lineWidth(line) <= 200);
  assert.deepEqual(promptSideLine({ ...view, active: false, steps: [], family: "lit-loop" }, { now: 0 }, palette, 200), []);
});

// OpenCode 2 has no `shell.env` hook, so the stored mark rides in the system text the model reads each turn; it tells
// the model which variable the extension engines read and the value to put on their command line.
test("C08 OpenCode 2: `config mark off|meta` reaches the model as the engine variable; the default `on` adds nothing", async () => {
  const { setupLitOpenCodeServer } = await import("../src/v2/server.ts");
  const { createFakeV2Context } = await import("../test-support/opencode-v2-fake.mjs");
  await withXdg(async (dir, configRoot) => {
    fs.mkdirSync(configRoot, { recursive: true });
    const fake = createFakeV2Context({ directory: dir, sessions: { ses_root: { id: "ses_root", agent: "lit-loop" } } });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    try {
      const markLines = async () => (await fake.run("session", "context", { sessionID: "ses_root", agent: "lit-loop", system: [], messages: [], options: {}, tools: {} }))
        .system.map((part) => part.text).filter((text) => text.includes("LITCLAUDE_MARK"));
      assert.deepEqual(await markLines(), [], "the default adds no always-on text");
      assert.equal((await runCli(["config", "mark", "off", "--root", configRoot])).exitCode, 0);
      const off = await markLines();
      assert.equal(off.length, 1);
      assert.match(off[0], /`LITCLAUDE_MARK=off`/);
      assert.equal((await runCli(["config", "mark", "meta", "--root", configRoot])).exitCode, 0);
      assert.match((await markLines())[0], /`LITCLAUDE_MARK=meta`/, "read fresh each turn");
    } finally {
      await cleanup();
    }
  });
});
