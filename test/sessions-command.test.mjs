// C04: `litopencode sessions` — read-only list of live sessions of this project, newest first.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runCli } from "../src/cli.ts";
import { markLiveness } from "../src/session-liveness.ts";

function tempProject() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-sessions-")));
  fs.mkdirSync(path.join(dir, ".litopencode", "litgoal", "lit-loop"), { recursive: true });
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

function mtimes(dir) {
  const map = new Map();
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else map.set(p, fs.lstatSync(p).mtimeMs);
    }
  };
  walk(dir);
  return map;
}

test("C04: sessions lists three live sessions newest first with run ownership and goal, read-only", async () => {
  const t = tempProject();
  try {
    const now = Date.now();
    await markLiveness(t.dir, "ses-old", "idle", { now: now - 60_000 });
    await markLiveness(t.dir, "ses-mid", "alive", { now: now - 30_000 });
    await markLiveness(t.dir, "ses-new", "alive", { now: now - 5_000 });
    await markLiveness(t.dir, "ses-ended", "ended", { now: now - 1_000 });

    fs.writeFileSync(
      path.join(t.dir, ".litopencode", "litgoal", "lit-loop", "work-schema-3.json"),
      JSON.stringify({ sessionID: "ses-mid", status: "active" })
    );
    fs.writeFileSync(
      path.join(t.dir, ".litopencode", "litgoal", "lit-loop", "goals.json"),
      JSON.stringify({ sessionId: "ses-new", status: "active", objective: "Ship parity commands" })
    );

    const before = mtimes(t.dir);
    const res = await runCli(["sessions", "--project", t.dir, "--json"]);
    assert.equal(res.exitCode, 0, res.stderr);
    const parsed = JSON.parse(res.stdout ?? "");
    assert.deepEqual(
      parsed.sessions.map((s) => s.sessionId),
      ["ses-new", "ses-mid", "ses-old"],
      "live sessions must be sorted newest first and exclude ended sessions"
    );
    assert.equal(parsed.sessions[0].goal, "Ship parity commands");
    assert.equal(parsed.sessions[1].ownsRun, true);
    assert.equal(parsed.sessions[2].ownsRun, false);

    const text = await runCli(["sessions", "--project", t.dir]);
    assert.equal(text.exitCode, 0, text.stderr);
    assert.match(text.stdout ?? "", /ses-new/u);
    assert.match(text.stdout ?? "", /ses-mid/u);
    assert.match(text.stdout ?? "", /ses-old/u);
    assert.doesNotMatch(text.stdout ?? "", /ses-ended/u);

    assert.deepEqual(mtimes(t.dir), before, "sessions command must be read-only");
  } finally {
    t.cleanup();
  }
});

test("C04: sessions on an empty project reports no live sessions and writes nothing", async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-sessions-empty-")));
  try {
    const res = await runCli(["sessions", "--project", dir]);
    assert.equal(res.exitCode, 0, res.stderr);
    assert.match(res.stdout ?? "", /no live sessions/iu);
    assert.equal(fs.existsSync(path.join(dir, ".litopencode")), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
