import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import * as litOpenCode from "../src/index.ts";
import * as handoff from "../src/auto-handoff.ts";
import { defaultGlobalConfigFile, loadConfig, mergeConfigs } from "../src/config.ts";
import { runCli, withTempDir } from "../test-support/cli-fixture.ts";
import { applyTrustedStartWorkDirective } from "../src/bounded-authority-hooks.ts";
import { createLitOpenCodePlugin } from "../src/server.ts";

// The automatic handoff is ON by default (40% of the window). One setting turns it off: autoHandoff.enabled
// false in a LitOpenCode config file; the saved `lit-handoff auto off` and LITOPENCODE_AUTO_HANDOFF=0 still work.

const envNames = ["LITOPENCODE_AUTO_HANDOFF", "LITOPENCODE_AUTO_HANDOFF_PERCENT"];

async function withProject(fn, env = {}) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-auto-default-")));
  const previous = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const previousXdg = process.env.XDG_CONFIG_HOME;
  for (const name of envNames) delete process.env[name];
  Object.assign(process.env, env);
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg-config");
  try {
    await fn(dir);
  } finally {
    for (const name of envNames) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
    if (previousXdg === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previousXdg;
    await fs.rm(dir, { recursive: true, force: true });
  }
}

function recordingClient(window = 1000) {
  const calls = [];
  return {
    calls,
    client: {
      session: {
        get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }),
        promptAsync: async (request) => { calls.push({ kind: "promptAsync", request }); return { data: undefined }; },
        summarize: async (request) => { calls.push({ kind: "summarize", request }); return { data: true }; },
        status: async () => ({ data: { ses_w: { type: "idle" } } })
      },
      config: {
        providers: async () => ({
          data: { providers: [{ id: "prov", models: { mod: { id: "mod", limit: { context: window, output: 10 } } } }], default: {} }
        })
      },
      tui: { showToast: async (request) => { calls.push({ kind: "toast", body: request.body }); return { data: true }; } }
    }
  };
}

async function startPlugin(dir, client) {
  return litOpenCode.pluginModule.server({
    directory: dir,
    worktree: dir,
    project: {},
    client,
    experimental_workspace: { register() {} },
    serverUrl: new URL("http://localhost:4096"),
    $: {}
  });
}

const assistant = (total) => ({
  type: "message.updated",
  properties: {
    info: {
      id: "msg_a", sessionID: "ses_w", role: "assistant", providerID: "prov", modelID: "mod", mode: "lit-loop",
      parentID: "msg_u", path: { cwd: "/", root: "/" }, cost: 0, time: { created: Date.now(), completed: Date.now() },
      tokens: { input: total, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }
    }
  }
});
const idleEvent = { type: "session.idle", properties: { sessionID: "ses_w" } };

async function writeProjectConfig(dir, value) {
  await fs.mkdir(path.join(dir, ".litopencode"), { recursive: true });
  await fs.writeFile(path.join(dir, ".litopencode", "config.json"), JSON.stringify(value));
}

test("the shipped default is ON at 40 percent, and the config carries it", async () => {
  assert.deepEqual({ ...handoff.defaultAutoHandoff }, { enabled: true, percent: 40 });
  assert.deepEqual(defaultGlobalConfigFile().autoHandoff, { enabled: true, percent: 40 });
  await withProject(async (dir) => {
    assert.deepEqual((await loadConfig(dir)).config.autoHandoff, { enabled: true, percent: 40 });
  });
});

test("with no setting anywhere the resolution is ON at 40 and names the default as its source", () => {
  const resolved = handoff.resolveAutoHandoff({ config: defaultGlobalConfigFile().autoHandoff, state: undefined, env: {} });
  assert.equal(resolved.enabled, true);
  assert.equal(resolved.percent, 40);
  assert.deepEqual(resolved.sources, { enabled: "default", percent: "default" });
  assert.deepEqual(resolved.warnings, []);
});

test("an explicit enabled false in a config file names the config as its source", () => {
  const resolved = handoff.resolveAutoHandoff({ config: { enabled: false, percent: 40 }, state: undefined, env: {} });
  assert.equal(resolved.enabled, false);
  assert.equal(resolved.sources.enabled, "config");
});

test("the plugin saves a handoff before the compaction by default, and brings it back after", async () => {
  await withProject(async (dir) => {
    const { client, calls } = recordingClient();
    const hooks = await startPlugin(dir, client);
    await hooks.event({ event: assistant(400) });
    await hooks.event({ event: idleEvent });
    const prompt = calls.find((call) => call.kind === "promptAsync");
    assert.ok(prompt, "a handoff request is sent at 40% with no switch set");
    const marker = /Auto-handoff marker: (\S+ \S+)/.exec(prompt.request.body.parts[0].text)[1];
    await fs.writeFile(path.join(dir, "HANDOFF.md"), `# Handoff\nAuto-handoff marker: ${marker}\nNext step: row 3.\n`);
    await hooks.event({ event: { type: "session.status", properties: { sessionID: "ses_w", status: { type: "busy" } } } });
    await hooks.event({ event: idleEvent });
    assert.equal(calls.filter((call) => call.kind === "summarize").length, 1);
    await hooks.event({ event: { type: "session.compacted", properties: { sessionID: "ses_w" } } });
    const output = { system: [] };
    await hooks["experimental.chat.system.transform"]({ sessionID: "ses_w" }, output);
    assert.ok(output.system.some((entry) => entry.includes("Next step: row 3.")), "the digest reaches the model");
  });
});

test("below 40 percent nothing is sent", async () => {
  await withProject(async (dir) => {
    const { client, calls } = recordingClient();
    const hooks = await startPlugin(dir, client);
    await hooks.event({ event: assistant(399) });
    await hooks.event({ event: idleEvent });
    assert.deepEqual(calls, []);
  });
});

test("autoHandoff.enabled false in the project config turns it off and keeps the percent", async () => {
  await withProject(async (dir) => {
    await writeProjectConfig(dir, { autoHandoff: { enabled: false } });
    assert.deepEqual((await loadConfig(dir)).config.autoHandoff, { enabled: false, percent: 40 });
    const { client, calls } = recordingClient();
    const hooks = await startPlugin(dir, client);
    await hooks.event({ event: assistant(950) });
    await hooks.event({ event: idleEvent });
    assert.deepEqual(calls, []);
  });
});

test("the saved lit-handoff auto off and LITOPENCODE_AUTO_HANDOFF=0 still win over the default", async () => {
  await withProject(async (dir) => {
    await fs.mkdir(path.join(dir, ".litopencode"), { recursive: true });
    await fs.writeFile(path.join(dir, ".litopencode", "auto-handoff.json"), JSON.stringify({ enabled: false, percent: 40 }) + "\n");
    const { client, calls } = recordingClient();
    const hooks = await startPlugin(dir, client);
    await hooks.event({ event: assistant(950) });
    await hooks.event({ event: idleEvent });
    assert.deepEqual(calls, [], "the saved setting turns it off");
  });
  await withProject(async (dir) => {
    const { client, calls } = recordingClient();
    const hooks = await startPlugin(dir, client);
    await hooks.event({ event: assistant(950) });
    await hooks.event({ event: idleEvent });
    assert.deepEqual(calls, [], "the switch turns it off");
  }, { LITOPENCODE_AUTO_HANDOFF: "0" });
});

test("the old shipped block { enabled: false, percent: null } records no choice, so the default applies", async () => {
  await withProject(async (dir) => {
    const legacy = { enabled: false, percent: null };
    const merged = mergeConfigs(defaultGlobalConfigFile(), { autoHandoff: legacy });
    assert.deepEqual(merged.autoHandoff, { enabled: true, percent: 40 });
    // Earlier installs wrote that block into the global file; the project file can carry it too.
    await fs.mkdir(path.join(dir, "xdg-config", "opencode"), { recursive: true });
    await fs.writeFile(path.join(dir, "xdg-config", "opencode", "litopencode.json"), JSON.stringify({ autoHandoff: legacy }));
    assert.deepEqual((await loadConfig(dir)).config.autoHandoff, { enabled: true, percent: 40 });
    await writeProjectConfig(dir, { autoHandoff: legacy });
    assert.deepEqual((await loadConfig(dir)).config.autoHandoff, { enabled: true, percent: 40 });
    // A user who turned it off by name stays off.
    await writeProjectConfig(dir, { autoHandoff: { enabled: false, percent: 50 } });
    assert.deepEqual((await loadConfig(dir)).config.autoHandoff, { enabled: false, percent: 50 });
  });
});

// B-STALL on OpenCode 1: a live start-work run must neither stack the driver's continuation on the handoff turn nor
// sit idle after the compaction.
test("B-STALL: during a start-work run the handoff owns the turn ends, compacts, resumes once, then the driver continues", async () => {
  await withProject(async (dir) => {
    await fs.writeFile(path.join(dir, "PLAN.md"), "# Plan\n\n## Todos\n- [ ] 1. first row\n- [ ] 2. second row\n");
    await applyTrustedStartWorkDirective(dir, "ses_w", {
      action: "init",
      payload: { schemaVersion: 3, requestId: "init-1", expectedRevision: 0, planPath: "PLAN.md", worktree: null, authorized: true, authority: [{ action: "read", root: "." }] }
    });
    const { client, calls } = recordingClient();
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    const texts = () => calls.filter((call) => call.kind === "promptAsync").map((call) => call.request.body.parts.map((part) => part.text).join("\n"));
    const busy = { type: "session.status", properties: { sessionID: "ses_w", status: { type: "busy" } } };
    try {
      await hooks.event({ event: assistant(400) });
      await hooks.event({ event: idleEvent });
      assert.equal(texts().length, 1, "the crossing turn end sends the handoff request and no driver continuation");
      assert.match(texts()[0], /continues the start-work run from this handoff/u);
      assert.doesNotMatch(texts()[0], /Do not start any other work/u);
      const marker = /Auto-handoff marker: (\S+ \S+)/u.exec(texts()[0])[1];
      await fs.writeFile(path.join(dir, "HANDOFF.md"), `# Handoff\nAuto-handoff marker: ${marker}\nCurrent row: 1.\n`);
      await hooks.event({ event: busy });
      await hooks.event({ event: idleEvent });
      // The compaction and the resume after it run in the background; wait for the resume, then a little longer.
      for (const end = Date.now() + 3000; texts().length < 2 && Date.now() < end;) await new Promise((resolve) => setTimeout(resolve, 5));
      await new Promise((resolve) => setTimeout(resolve, 100));
      assert.equal(calls.filter((call) => call.kind === "summarize").length, 1, "the handoff reply's turn end compacts");
      assert.equal(texts().length, 2, `no driver continuation was stacked on the compaction: ${JSON.stringify(texts().map((t) => t.slice(0, 80)))}`);
      assert.equal(texts()[1], "Automatic handoff: the conversation was compacted. Read HANDOFF.md and continue the current row of the start-work run.");
      await hooks.event({ event: { type: "session.compacted", properties: { sessionID: "ses_w" } } });
      await hooks.event({ event: idleEvent });
      assert.equal(texts().length, 2, "the compaction's own turn end adds nothing");
      await hooks.event({ event: busy });
      await hooks.event({ event: idleEvent });
      assert.equal(texts().length, 3, "after the resume turn the start-work driver continues as before");
      assert.match(texts()[2], /^<litopencode-autopilot /u);
    } finally {
      await hooks.dispose();
    }
  });
});

test("B-STALL: without a run the plugin compacts and sends no resume prompt", async () => {
  await withProject(async (dir) => {
    const { client, calls } = recordingClient();
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
    try {
      await hooks.event({ event: assistant(400) });
      await hooks.event({ event: idleEvent });
      const prompts = () => calls.filter((call) => call.kind === "promptAsync");
      const marker = /Auto-handoff marker: (\S+ \S+)/u.exec(prompts()[0].request.body.parts[0].text)[1];
      await fs.writeFile(path.join(dir, "HANDOFF.md"), `# Handoff\nAuto-handoff marker: ${marker}\n`);
      await hooks.event({ event: { type: "session.status", properties: { sessionID: "ses_w", status: { type: "busy" } } } });
      await hooks.event({ event: idleEvent });
      await new Promise((resolve) => setTimeout(resolve, 150));
      await hooks.event({ event: { type: "session.compacted", properties: { sessionID: "ses_w" } } });
      assert.equal(calls.filter((call) => call.kind === "summarize").length, 1);
      assert.equal(prompts().length, 1, "only the handoff request");
    } finally {
      await hooks.dispose();
    }
  });
});

test("doctor reports ON at 40 from the default, with no warnings", async () => {
  await withTempDir(async (dir) => {
    const result = runCli(["doctor", "--root", dir, "--no-auto-update"], {
      cwd: dir,
      env: { ...process.env, XDG_CONFIG_HOME: path.join(dir, "xdg-config"), LITOPENCODE_AUTO_HANDOFF: "", LITOPENCODE_AUTO_HANDOFF_PERCENT: "" }
    });
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout).autoHandoff;
    assert.equal(report.enabled, true);
    assert.equal(report.percent, 40);
    assert.deepEqual(report.sources, { enabled: "default", percent: "default" });
    assert.deepEqual(report.warnings, []);
    assert.equal(report.resume, handoff.autoHandoffResumeNote, "doctor says what follows the compaction");
    assert.equal(report.hostSupport.compactOnRequest, true);
    assert.equal(report.hostSupport.submitPrompt, true);
    assert.match(report.hostSupport.how, /session\.summarize.*session\.promptAsync.*session\.compact.*session\.prompt/u, "with the host surface each answer rests on");
  });
});
