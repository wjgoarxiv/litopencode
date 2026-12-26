// The zero-touch guard trusts a script that is older than the run. A clock that is set back makes a script the run
// has just written look older, so from then on every script counts as the run's own, also after the clock has caught
// up. Both hosts reach the guard through their own before-tool hook, so each case runs on both. Only `Date` is faked.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { createAutopilotRuntime } from "../src/autopilot-hooks.ts";
import { createToolExecuteBeforeHook } from "../src/hooks.ts";
import { startTypedWork } from "../src/start-work-typed.ts";
import { createV2ToolHooks } from "../src/v2/hooks.ts";

const sessionID = "ses_owner";
// A push the verb scan does not see: an old script gets only that scan, one the run wrote is judged by what it starts.
const PUSH = "import { spawnSync } from 'node:child_process';\nconst verb = 'pu' + 'sh';\nspawnSync('git', [verb]);\n";
const MINUTE = 60_000;

let base;
let root;
let savedConfigHome;

beforeEach(() => {
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-clock-")));
  root = path.join(base, "project");
  savedConfigHome = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(base, "xdg");
  fs.mkdirSync(path.join(root, "plans", "old", "before"), { recursive: true });
  fs.writeFileSync(path.join(root, "old.mjs"), PUSH);
  fs.writeFileSync(path.join(root, "ok.mjs"), "process.exit(0);\n");
  fs.writeFileSync(path.join(root, ".gitignore"), "plans/\n");
  fs.writeFileSync(path.join(root, "plans", "p.md"), "# P\n\n## Todos\n\n- [ ] 1. First\n\n## Done when\n\ncheck: `node ok.mjs`\n");
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root });
  execFileSync("git", ["add", "-A"], { cwd: root });
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "base"], { cwd: root });
});

afterEach(() => {
  mock.timers.reset();
  if (savedConfigHome === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = savedConfigHome;
  fs.rmSync(base, { recursive: true, force: true });
});

/** A zero-touch run that starts at `startMs`, and the two calls the guard sees, as `host` sends them. */
async function zeroRun(host, startMs) {
  mock.timers.enable({ apis: ["Date"], now: startMs });
  const started = await startTypedWork({ projectRoot: root, sessionID, plan: "plans/p.md" });
  assert.equal(started.started, true, started.text);
  const autopilot = createAutopilotRuntime({ projectRoot: root, directory: root });
  const { stateFile } = autopilot.autopilot;
  const state = () => JSON.parse(fs.readFileSync(stateFile, "utf8"));
  assert.equal(state().autonomy, "zero-touch");
  const getSession = async () => undefined;
  if (host === "OpenCode 1") {
    const before = createToolExecuteBeforeHook({ projectRoot: root, getSession, autopilot });
    const call = (tool, args) => before({ tool, sessionID, callID: "c" }, { args });
    return { state, stateFile, run: (command) => call("bash", { command }), write: (file) => call("write", { filePath: path.join(root, file), content: "x" }) };
  }
  const { executeBefore } = createV2ToolHooks({ projectRoot: root, getSession, autopilot, knowledgeCaptureEnabled: false, deliverableHedgeGuard: { before: async () => undefined } });
  const call = (tool, input) => executeBefore({ tool, sessionID, agent: "build", messageID: "m", id: "c", input });
  return { state, stateFile, run: (command) => call("shell", { command }), write: (file) => call("write", { path: path.join(root, file), content: "x" }) };
}

for (const host of ["OpenCode 1", "OpenCode 2"]) {
  describe(`a clock that is set back during a zero-touch run, ${host}`, () => {
    it("a script written while the clock is behind is judged, not trusted by its age", async () => {
      const now = Date.now();
      const run = await zeroRun(host, now + MINUTE);
      mock.timers.setTime(now);
      fs.writeFileSync(path.join(root, "a.mjs"), PUSH);
      await assert.rejects(run.run("node a.mjs"), /did not run/u);
      assert.equal(run.state().skipped.length, 1);
    });

    it("it stays judged once the clock has passed the start again, when only a file tool saw the clock behind", async () => {
      const now = Date.now();
      const run = await zeroRun(host, now + MINUTE);
      mock.timers.setTime(now);
      await run.write("a.mjs");
      fs.writeFileSync(path.join(root, "a.mjs"), PUSH);
      mock.timers.setTime(now + 2 * MINUTE);
      await assert.rejects(run.run("node a.mjs"), /did not run/u);
    });

    it("with a steady clock a script from before the run is still trusted, and nothing is recorded", async () => {
      const now = Date.now();
      const run = await zeroRun(host, now + 1_000);
      mock.timers.setTime(now + 2_000);
      const before = fs.readFileSync(run.stateFile, "utf8");
      await run.write("b.mjs");
      await run.run("node old.mjs");
      assert.equal(fs.readFileSync(run.stateFile, "utf8"), before);
    });

    it("a state that cannot be written still judges the call the strict way, and an ordinary call goes on", async () => {
      const now = Date.now();
      const run = await zeroRun(host, now + MINUTE);
      mock.timers.setTime(now);
      fs.writeFileSync(path.join(root, "a.mjs"), PUSH);
      const rename = fs.promises.rename;
      const failing = mock.method(fs.promises, "rename", async (from, to) => {
        if (to === run.stateFile) throw new Error("disk full");
        return rename(from, to);
      });
      try {
        await run.run("node ok.mjs");
        await run.write("b.mjs");
        await assert.rejects(run.run("node a.mjs"));
      } finally {
        failing.mock.restore();
      }
    });

    it("a run record that cannot be read refuses the shell call, and one without a readable start counts nothing as old", async () => {
      const now = Date.now();
      const run = await zeroRun(host, now + MINUTE);
      const kept = run.state();
      mock.timers.setTime(now);
      fs.writeFileSync(run.stateFile, "{ damaged");
      await assert.rejects(run.run("node ok.mjs"), /could not read its parking state/u);
      for (const taken_at of ["not a time", undefined]) {
        fs.writeFileSync(run.stateFile, JSON.stringify({ ...kept, runSnapshot: { ...kept.runSnapshot, left_out: ["plans/old"], taken_at } }));
        await run.run("node ok.mjs");
        await assert.rejects(run.run("node old.mjs"), /did not run/u);
        await assert.rejects(run.run("rm -rf plans/old/before"), /restore point/u);
      }
    });

    it("a folder from before the run in a left-out folder still may not be deleted", async () => {
      const now = Date.now();
      const run = await zeroRun(host, now + MINUTE);
      const state = run.state();
      state.runSnapshot.left_out = ["plans/old"];
      fs.writeFileSync(run.stateFile, JSON.stringify(state));
      mock.timers.setTime(now);
      await assert.rejects(run.run("rm -rf plans/old/before"), /restore point/u);
      mock.timers.setTime(now + 2 * MINUTE);
      await assert.rejects(run.run("rm -rf plans/old/before"), /restore point/u);
    });
  });
}
