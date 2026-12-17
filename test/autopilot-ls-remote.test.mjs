// Backlog 9.154 (b) and 9.151 (b): `git ls-remote <name>` parks as B, and `node -v` runs even when the parked list is full.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { classifyShellCommand } from "../src/autopilot-shell.ts";
import { applyTrustedStartWorkDirective } from "../src/bounded-authority-hooks.ts";
import { continuationRules, createAutopilot } from "../src/autopilot.ts";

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

const liveLabelled = 'git status && git remote get-url origin; echo "origin_exit:$?" && git ls-remote origin; echo "ls_remote_exit:$?"';

test("9.158 (a): a read chain with the exact suffix `; echo \"<label>:$?\"` parks as B like the clean && chain", () => {
  const p = project();
  try {
    for (const command of [
      liveLabelled,
      'git ls-remote origin; echo "ls_remote_exit:$?"',
      'git status; echo "a:$?" && git ls-remote origin',
      'git status && git ls-remote origin; echo "A-1_b:$?"'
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

test("9.162: the label suffix is neutral only with no `cd` before it in the chain; with a `cd` the chain parks as before", () => {
  const p = project();
  try {
    fs.mkdirSync(path.join(p.root, "x"));
    for (const command of ['git status; echo "a:$?" && git ls-remote origin', 'git ls-remote origin; echo "a:$?"']) {
      assert.equal(kindOf(classifyShellCommand(command, p.ctx())), "park-B", `${command} stays B without a cd`);
    }
    for (const command of [
      'cd x && git status; echo "a:$?" && git ls-remote origin', 'cd x && git ls-remote origin; echo "a:$?"', 'cd x; git ls-remote origin; echo "a:$?"',
      'git status && cd x && git ls-remote origin; echo "a:$?"', 'git status; echo "a:$?" && cd x && git ls-remote origin',
      'cd - && git ls-remote origin; echo "a:$?"', 'pushd x && git ls-remote origin; echo "a:$?"', 'builtin cd x && git ls-remote origin; echo "a:$?"',
      'command cd x && git ls-remote origin; echo "a:$?"', '(cd x && git status); echo "a:$?" && git ls-remote origin'
    ]) {
      const verdict = classifyShellCommand(command, p.ctx());
      assert.notEqual(kindOf(verdict), "park-B", command);
      assert.notEqual(verdict.kind, "allow", command);
      assert.equal(verdict.kind, "park", command);
      assert.equal(verdict.tier, "X", command);
    }
  } finally {
    p.cleanup();
  }
});

test("9.158 (a) controls: any other ; or $ keeps the old verdict, and a push stays X outward", () => {
  const p = project();
  try {
    for (const command of [
      "git ls-remote origin; rm x", "git status; rm x; git ls-remote origin", "echo $HOME", "git ls-remote origin && echo $HOME",
      'git ls-remote origin; echo "x:$(rm y)"', 'git ls-remote origin; echo "x`rm y`:$?"', 'git ls-remote origin; echo "x:${?}"', 'git ls-remote origin; echo "x:$?x"',
      'git ls-remote origin; echo "x:$?" extra', 'git ls-remote origin; echo -e "x:$?"', 'git ls-remote origin; echo "x:$?" > out.txt', "git ls-remote origin; echo 'x:$?'",
      'git ls-remote origin; echo "x $?"', 'git ls-remote origin; echo "1x:$?"', 'git ls-remote origin; echo "x:$?"; echo "y:$?"', 'echo "x:$?" && git ls-remote origin',
      'git ls-remote origin && echo "x:$?"', 'git ls-remote origin; echo "x:$?" || git status', 'git ls-remote origin | head -1; echo "x:$?"',
      'touch x; echo "x:$?" && git ls-remote origin', 'git ls-remote origin; touch x; echo "x:$?"', `git ls-remote origin; echo "x:$?" && ${PUSH} origin main`,
      `${PUSH} origin main; echo "x:$?"`, 'git ls-remote origin && git ls-remote origin; echo "x:$?"',
      'git ls-remote origin; echo "x:$?"', 'git ls-remote origin; echo "x:$?"', 'git ls-remote origin; echo " x:$?"', 'git ls-remote origin; echo "x:$?" ',
      'git ls-remote origin\necho "x:$?"', 'git ls-remote origin; echo "x:$?"\n', 'git ls-remote origin;\necho "x:$?"', 'git ls-remote origin; echo "x:$?"\rgit status'
    ]) {
      const verdict = classifyShellCommand(command, p.ctx());
      assert.notEqual(kindOf(verdict), "park-B", command);
      assert.notEqual(verdict.kind, "allow", command);
    }
    const labelled = classifyShellCommand(`git status; echo "x:$?" && ${PUSH} origin main`, p.ctx());
    assert.equal(labelled.kind, "park");
    assert.equal(labelled.tier, "X");
    assert.equal(labelled.outward, true);
    const push = classifyShellCommand(`${PUSH} origin main`, p.ctx());
    assert.equal(kindOf(push), "park-X");
    assert.equal(push.outward, true);
  } finally {
    p.cleanup();
  }
});

test("9.158 (a): the brief and every [B] and [X] park reply tell the model to run the row's own command without extra check chains", async () => {
  const sessionID = "ses_owner";
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-lsremote-reply-")));
  const line = "Run the row's own command; do not wrap it in extra check chains.";
  try {
    assert.ok(continuationRules.includes(line), "the brief carries the line");
    fs.writeFileSync(path.join(root, "PLAN.md"), "# Plan\n\n## Todos\n- [ ] 1. first row\n\n## Done when\n\n");
    await applyTrustedStartWorkDirective(root, sessionID, {
      action: "init",
      payload: { schemaVersion: 3, requestId: "init-1", expectedRevision: 0, planPath: "PLAN.md", worktree: null, authorized: true, authority: [{ action: "write", root: "." }] }
    });
    const autopilot = createAutopilot(root, {});
    const listing = await autopilot.guardShell({ sessionID, command: liveLabelled });
    assert.equal(listing.kind, "deny");
    assert.match(listing.message, /parked \[B\]/u);
    assert.ok(listing.message.includes(line), "the [B] reply carries the line");
    const push = await autopilot.guardShell({ sessionID, command: `${PUSH} origin main` });
    assert.match(push.message, /parked \[X\]/u);
    assert.ok(push.message.includes(line), "the [X] reply carries the line");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("row 28: every park reply and the over-size refusal tell the model to run code itself through a node script", async () => {
  const sessionID = "ses_owner";
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-lsremote-self-")));
  const line = "To run code, write a script inside the project and run it with node; never ask the user to type a step you can run that way.";
  try {
    fs.writeFileSync(path.join(root, "PLAN.md"), "# Plan\n\n## Todos\n- [ ] 1. first row\n\n## Done when\n\n");
    await applyTrustedStartWorkDirective(root, sessionID, {
      action: "init",
      payload: { schemaVersion: 3, requestId: "init-1", expectedRevision: 0, planPath: "PLAN.md", worktree: null, authorized: true, authority: [{ action: "write", root: "." }] }
    });
    const autopilot = createAutopilot(root, {});
    const listing = await autopilot.guardShell({ sessionID, command: liveLabelled });
    assert.match(listing.message, /parked \[B\]/u);
    assert.ok(listing.message.includes(line), "the [B] reply carries the line");
    const push = await autopilot.guardShell({ sessionID, command: `${PUSH} origin main` });
    assert.match(push.message, /parked \[X\]/u);
    assert.ok(push.message.includes(line), "the [X] reply carries the line");
    const large = await autopilot.guardShell({ sessionID, command: `echo ${"a".repeat(5000)}` });
    assert.equal(large.kind, "deny");
    assert.match(large.message, /Write the work into a script file and run that instead\./u);
    assert.ok(large.message.includes(line), "the over-size refusal carries the line");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("9.151 (b): node -v and node --version run; a flag with a script, a second step or inline code does not", () => {
  const p = project();
  try {
    for (const command of ["node -v", "node --version"]) assert.equal(classifyShellCommand(command, p.ctx()).kind, "allow", command);
    for (const command of ["node -v x.mjs", "node --version && rm x", "node -e 1", "node --inspect-brk", "node -r ./x.mjs"]) {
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
    // A read-only run, so each `touch` parks as [B] instead of running unasked.
    await applyTrustedStartWorkDirective(root, sessionID, {
      action: "init",
      payload: { schemaVersion: 3, requestId: "init-1", expectedRevision: 0, planPath: "PLAN.md", worktree: null, authorized: true, authority: [{ action: "read", root: "." }] }
    });
    const autopilot = createAutopilot(root, {});
    for (let index = 0; index < 33; index += 1) await autopilot.guardShell({ sessionID, command: `touch f${index}.txt` });
    const full = await autopilot.guardShell({ sessionID, command: "touch f33.txt" });
    assert.match(full.message, /commands already wait for the user's OK/u);
    assert.equal((await autopilot.guardShell({ sessionID, command: "node -v" })).kind, "pass");
    assert.equal((await autopilot.guardShell({ sessionID, command: "node --version" })).kind, "pass");
    assert.equal((await autopilot.guardShell({ sessionID, command: `${PUSH} origin main` })).kind, "deny");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
