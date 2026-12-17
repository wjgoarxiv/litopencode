// C05: `lit invite @<github-id>` and `litopencode invite [@<github-id>] [--json]` + club look.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runCli } from "../src/cli.ts";
import { clubActive, parseInvitePrompt, readInviteRecord, recordInvite } from "../src/invite.ts";
import { createAutopilotRuntime } from "../src/autopilot-hooks.ts";

function tempHome() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-invite-")));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("C05 case 1 & 2 (must never): invite @alice records and activates club; invite @bob returns kept with bytes unchanged", async () => {
  const t = tempHome();
  try {
    const first = await runCli(["invite", "@alice", "--json", "--home", t.dir]);
    assert.equal(first.exitCode, 0, first.stderr);
    const r1 = JSON.parse(first.stdout ?? "");
    assert.equal(r1.status, "recorded");
    assert.equal(r1.inviter, "alice");

    const file = path.join(t.dir, ".litopencode", "invite.json");
    const bytesAfterFirst = fs.readFileSync(file);
    assert.equal(readInviteRecord(t.dir)?.inviter, "alice");
    assert.equal(clubActive({ homeDir: t.dir, clubSetting: "on" }), true);
    assert.equal(clubActive({ homeDir: t.dir, clubSetting: "off" }), false);

    const same = await runCli(["invite", "@alice", "--json", "--home", t.dir]);
    assert.equal(same.exitCode, 0);
    assert.equal(JSON.parse(same.stdout ?? "").status, "same");

    const second = await runCli(["invite", "@bob", "--json", "--home", t.dir]);
    assert.equal(second.exitCode, 0, second.stderr);
    const r2 = JSON.parse(second.stdout ?? "");
    assert.equal(r2.status, "kept");
    assert.equal(r2.inviter, "alice");
    assert.deepEqual(fs.readFileSync(file), bytesAfterFirst, "existing inviter must never be overwritten");
  } finally {
    t.cleanup();
  }
});

test("C05 case 3: invalid github id exits 2 and writes nothing; bare invite prints share line", async () => {
  const t = tempHome();
  try {
    const bare = await runCli(["invite", "--home", t.dir]);
    assert.equal(bare.exitCode, 0, bare.stderr);
    assert.match(bare.stdout ?? "", /lit invite @/u);

    const bad = await runCli(["invite", "@not a valid id!", "--home", t.dir]);
    assert.equal(bad.exitCode, 2);
    assert.equal(fs.existsSync(path.join(t.dir, ".litopencode", "invite.json")), false);
  } finally {
    t.cleanup();
  }
});

test("C05 case 4: whole prompt `lit invite @alice` records; quoted mention does not", async () => {
  const t = tempHome();
  try {
    assert.equal(parseInvitePrompt('my friend said "lit invite @carol"'), undefined);
    assert.equal(parseInvitePrompt("lit invite @carol"), "carol");

    const rt = createAutopilotRuntime({ projectRoot: t.dir, homeDir: t.dir });
    const quoted = await rt.answer("s1", 'my friend said "lit invite @carol"', true);
    assert.equal(quoted.handled, false);
    assert.equal(readInviteRecord(t.dir), undefined);

    const direct = await rt.answer("s1", "lit invite @carol", true);
    assert.equal(direct.handled, true);
    assert.equal(direct.word, "invite");
    assert.equal(readInviteRecord(t.dir)?.inviter, "carol");
  } finally {
    t.cleanup();
  }
});

test("C05 case 5: symlinked home folder returns status failed and writes nothing", () => {
  const t = tempHome();
  try {
    const real = path.join(t.dir, "real-home");
    const link = path.join(t.dir, "link-home");
    fs.mkdirSync(real);
    fs.symlinkSync(real, link);

    const res = recordInvite("@alice", { homeDir: link });
    assert.equal(res.status, "failed");
    assert.equal(fs.existsSync(path.join(real, ".litopencode")), false);
  } finally {
    t.cleanup();
  }
});
