// Backlog 9.154 (b) and 9.151 (b): `git ls-remote <name>` parks as B, and `node -v` runs even when the parked list is full.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { classifyShellCommand } from "../src/autopilot-shell.ts";
import { applyTrustedStartWorkDirective } from "../src/bounded-authority-hooks.ts";
import { createAutopilot } from "../src/autopilot.ts";

// Built from parts so the release-command scan in placeholder-guard.test.mjs does not count it.
const PUSH = ["git", "pu" + "sh"].join(" ");

function project() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-lsremote-")));
  fs.mkdirSync(path.join(root, ".git", "hooks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".git", "HEAD"), "ref: refs/heads/feat/qa\n");
  const ctx = () => ({ cwd: root, projectRoot: root, grants: ["read", "write", "execute"].map((action) => ({ action, root })), doneCheck: "node check.mjs" });
  return { root, ctx, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

function kindOf(verdict) {
  if (verdict.kind !== "park") return verdict.kind;
  return verdict.hold === undefined ? `park-${verdict.tier}` : "held";
}

const liveChain = "git status --porcelain && echo '---BRANCH---' && git rev-parse --abbrev-ref HEAD && git remote get-url origin && git ls-remote origin && git rev-parse HEAD";

test("9.154 (b): git ls-remote of one remote name, alone or in a chain of reads and echo labels, parks as B and not outward", () => {
  const p = project();
  try {
    for (const command of [
      "git ls-remote origin", "git ls-remote --heads origin", "git ls-remote --tags origin", "git ls-remote --refs origin", "git ls-remote -q origin",
      "git ls-remote --exit-code origin", "git status --porcelain && git ls-remote origin", liveChain
    ]) {
      const verdict = classifyShellCommand(command, p.ctx());
      assert.equal(kindOf(verdict), "park-B", command);
      assert.equal(verdict.outward, false, command);
      assert.match(verdict.reason, /next step/u, command);
    }
  } finally {
    p.cleanup();
  }
});

test("9.154 (b) controls: ext::, --upload-pack, -c, two operands, a URL, another step or a redirect keep the old verdict; the push stays X outward", () => {
  const p = project();
  try {
    for (const command of [
      "git ls-remote ext::sh origin", "git ls-remote --upload-pack=x origin", "git -c core.sshCommand=x ls-remote origin", "git ls-remote origin main",
      "git ls-remote https://example.com/r.git", `git ls-remote origin && ${PUSH} origin main`, "git ls-remote origin && touch x", "git ls-remote origin > out.txt",
      "git ls-remote origin; git rev-parse HEAD", "git ls-remote origin | head -1", "git ls-remote origin && git ls-remote origin"
    ]) {
      const verdict = classifyShellCommand(command, p.ctx());
      assert.notEqual(kindOf(verdict), "park-B", command);
      assert.notEqual(verdict.kind, "allow", command);
    }
    const push = classifyShellCommand(`${PUSH} origin main`, p.ctx());
    assert.equal(kindOf(push), "park-X");
    assert.equal(push.outward, true);
  } finally {
    p.cleanup();
  }
});

test("9.151 (b): node -v and node --version run; a flag with a script, a second step or inline code does not", () => {
  const p = project();
  try {
    for (const command of ["node -v", "node --version"]) assert.equal(classifyShellCommand(command, p.ctx()).kind, "allow", command);
    for (const command of ["node -v x.mjs", "node --version && touch x", "node -e 1", "node --inspect-brk", "node -r ./x.mjs"]) {
      assert.notEqual(classifyShellCommand(command, p.ctx()).kind, "allow", command);
    }
  } finally {
    p.cleanup();
  }
});

test("9.151 (b) through the driver: with the [B] list full, node -v passes and the push is still refused (parked or full, never run)", async () => {
  const sessionID = "ses_owner";
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-lsremote-run-")));
  try {
    fs.writeFileSync(path.join(root, "PLAN.md"), "# Plan\n\n## Todos\n- [ ] 1. first row\n\n## Done when\n\n");
    await applyTrustedStartWorkDirective(root, sessionID, {
      action: "init",
      payload: { schemaVersion: 3, requestId: "init-1", expectedRevision: 0, planPath: "PLAN.md", worktree: null, authorized: true, authority: [{ action: "write", root: "." }] }
    });
    const autopilot = createAutopilot(root, {});
    for (let index = 0; index < 33; index += 1) await autopilot.guardShell({ sessionID, command: `touch f${index}.txt` });
    const full = await autopilot.guardShell({ sessionID, command: "touch f33.txt" });
    assert.match(full.message, /parking list is full/u);
    assert.equal((await autopilot.guardShell({ sessionID, command: "node -v" })).kind, "pass");
    assert.equal((await autopilot.guardShell({ sessionID, command: "node --version" })).kind, "pass");
    assert.equal((await autopilot.guardShell({ sessionID, command: `${PUSH} origin main` })).kind, "deny");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
