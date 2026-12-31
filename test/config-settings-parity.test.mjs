// C15 (one settings command), C08 (mark on/meta/off), C07 (attribution host-no).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runCli } from "../src/cli.ts";
import { readOutputMark, outputMarkFlags, outputMarkEnv } from "../src/output-mark.ts";
import { readLitOpenCodeConfigFile } from "../src/config.ts";
import { readSavedScreen } from "../src/tui/screen-status.ts";

function tempRoot() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-cfg-")));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("C15 case 1: bare config on a fresh root lists every key with defaults and writes no files", async () => {
  const t = tempRoot();
  try {
    const before = fs.readdirSync(t.dir);
    const res = await runCli(["config", "--root", t.dir]);
    assert.equal(res.exitCode, 0, res.stderr);
    const out = res.stdout ?? "";
    for (const key of [
      "autonomy",
      "mark",
      "look",
      "motion",
      "band",
      "notify",
      "club",
      "agentFile",
      "attribution",
      "autoHandoff",
      "receiptGate",
      "verifyNudge",
      "autoUpdate",
      "outputStyle"
    ]) {
      assert.match(out, new RegExp(`^${key}\\s+`, "mu"), `missing key ${key} in:\n${out}`);
    }
    assert.match(out, /litopencode config <key> <value>/u);
    assert.deepEqual(fs.readdirSync(t.dir), before, "bare config must be read-only");
  } finally {
    t.cleanup();
  }
});

test("C15 case 2 & 3: config autonomy ask stores it; invalid value exits 64 and leaves bytes identical", async () => {
  const t = tempRoot();
  try {
    const set = await runCli(["config", "autonomy", "ask", "--root", t.dir]);
    assert.equal(set.exitCode, 0, set.stderr);
    assert.match(set.stdout ?? "", /^AUTONOMY: ask$/mu);
    const cfgPath = path.join(t.dir, "litopencode.json");
    const beforeBytes = fs.readFileSync(cfgPath);

    const bad = await runCli(["config", "autonomy", "maybe", "--root", t.dir]);
    assert.equal(bad.exitCode, 64);
    assert.match(bad.stderr ?? "", /zero-touch, ask/u);
    assert.deepEqual(fs.readFileSync(cfgPath), beforeBytes, "config file must be byte-identical after invalid value");
  } finally {
    t.cleanup();
  }
});

test("C15 case 4: config notify/look/motion/band/club/autoUpdate/autoHandoff/outputStyle round-trip and parse cleanly", async () => {
  const t = tempRoot();
  try {
    const pairs = [
      ["notify", "finish", "NOTIFY: finish"],
      ["look", "still", "LOOK: still"],
      ["motion", "subtle", "MOTION: subtle"],
      ["band", "auto", "BAND: auto"],
      ["club", "off", "CLUB: off"],
      ["autoUpdate", "off", "AUTOUPDATE: off"],
      ["autoHandoff", "65", "AUTOHANDOFF: 65"],
      ["outputStyle", "eli5", "OUTPUTSTYLE: eli5"]
    ];
    for (const [k, v, expectLine] of pairs) {
      const r = await runCli(["config", k, v, "--root", t.dir]);
      assert.equal(r.exitCode, 0, `${k}=${v}: ${r.stderr}`);
      assert.match(r.stdout ?? "", new RegExp(`^${expectLine}$`, "mu"));
    }
    const list = await runCli(["config", "--root", t.dir]);
    assert.equal(list.exitCode, 0);
    assert.match(list.stdout ?? "", /notify\s+finish/u);
    assert.match(list.stdout ?? "", /look\s+still/u);
    assert.match(list.stdout ?? "", /autoHandoff\s+65%/u);

    const parsed = await readLitOpenCodeConfigFile(path.join(t.dir, "litopencode.json"));
    assert.equal(parsed?.outputStyle, "eli5");
    assert.equal(parsed?.autoHandoff?.enabled, true);
    assert.equal(parsed?.autoHandoff?.percent, 65);
  } finally {
    t.cleanup();
  }
});

test("config spinner: on without a setting, off is stored and read by the screen, another value exits 64", async () => {
  const t = tempRoot();
  try {
    assert.match((await runCli(["config", "--root", t.dir])).stdout ?? "", /^spinner\s+on\s+\(on, off\)$/mu);
    assert.equal(readSavedScreen(t.dir).spinner, undefined);
    assert.match((await runCli(["config", "spinner", "off", "--root", t.dir])).stdout ?? "", /^SPINNER: off$/mu);
    assert.equal(readSavedScreen(t.dir).spinner, "off");
    assert.equal((await runCli(["config", "spinner", "loud", "--root", t.dir])).exitCode, 64);
  } finally {
    t.cleanup();
  }
});

test("C15 case 5: unknown key exits 64 and lists every valid key including autonomy", async () => {
  const t = tempRoot();
  try {
    const bad = await runCli(["config", "frobnicate", "on", "--root", t.dir]);
    assert.equal(bad.exitCode, 64);
    assert.match(bad.stderr ?? "", /\bautonomy\b/u);
    assert.match(bad.stderr ?? "", /\bmark\b/u);
    assert.match(bad.stderr ?? "", /\blook\b/u);
    assert.match(bad.stderr ?? "", /\bnotify\b/u);
  } finally {
    t.cleanup();
  }
});

test("C15 agentFile: config agentFile on/off writes and removes global AGENTS.md block with result line", async () => {
  const t = tempRoot();
  try {
    const on = await runCli(["config", "agentFile", "on", "--root", t.dir]);
    assert.equal(on.exitCode, 0, on.stderr);
    assert.match(on.stdout ?? "", /^AGENTFILE: on$/mu);
    assert.match(on.stdout ?? "", /AGENT_FILE:/u);
    assert.ok(fs.existsSync(path.join(t.dir, "AGENTS.md")));

    const off = await runCli(["config", "agentFile", "off", "--root", t.dir]);
    assert.equal(off.exitCode, 0, off.stderr);
    assert.match(off.stdout ?? "", /^AGENTFILE: off$/mu);
    assert.match(off.stdout ?? "", /AGENT_FILE: removed/u);
  } finally {
    t.cleanup();
  }
});

test("C08 mark: on/meta/off stored in litopencode.json, read by helper, invalid exits 64, read-only fails cleanly", async () => {
  const t = tempRoot();
  try {
    assert.equal(readOutputMark(t.dir, {}), "on");
    assert.deepEqual(outputMarkFlags("on"), { visible: true, metadata: true });

    const off = await runCli(["config", "mark", "off", "--root", t.dir]);
    assert.equal(off.exitCode, 0, off.stderr);
    assert.match(off.stdout ?? "", /^MARK: off$/mu);
    assert.equal(readOutputMark(t.dir, {}), "off");
    assert.deepEqual(outputMarkFlags("off"), { visible: false, metadata: false });
    assert.deepEqual(outputMarkEnv("off"), { LITOPENCODE_MARK: "off", LITFAMILY_MARK: "off", LITCLAUDE_MARK: "off" });

    const meta = await runCli(["config", "mark", "meta", "--root", t.dir]);
    assert.equal(meta.exitCode, 0, meta.stderr);
    assert.match(meta.stdout ?? "", /^MARK: meta$/mu);
    assert.equal(readOutputMark(t.dir, {}), "meta");
    assert.deepEqual(outputMarkFlags("meta"), { visible: false, metadata: true });

    const bad = await runCli(["config", "mark", "yes", "--root", t.dir]);
    assert.equal(bad.exitCode, 64);
    assert.equal(readOutputMark(t.dir, {}), "meta", "invalid value must leave stored mark unchanged");

    // Env override wins
    assert.equal(readOutputMark(t.dir, { LITOPENCODE_MARK: "off" }), "off");
  } finally {
    t.cleanup();
  }
});

test("C07 attribution: listed as host-no in config; setting it exits 64 and writes nothing", async () => {
  const t = tempRoot();
  try {
    const list = await runCli(["config", "--root", t.dir]);
    assert.equal(list.exitCode, 0);
    assert.match(list.stdout ?? "", /attribution\s+host-no\s+\(host-no:/u);

    const attempt = await runCli(["config", "attribution", "off", "--root", t.dir]);
    assert.equal(attempt.exitCode, 64);
    assert.match(attempt.stderr ?? "", /host-no/u);
    assert.equal(fs.existsSync(path.join(t.dir, "litopencode.json")), false);
  } finally {
    t.cleanup();
  }
});
