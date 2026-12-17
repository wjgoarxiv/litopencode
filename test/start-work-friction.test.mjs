// Start-work guard friction: wait loops and `;` read chains are read by meaning, a project's declared npm scripts run
// under the execute grant (release-shaped ones still park), `lit clear` empties the inbox without refusing anything,
// and full lists never stop a call that needs no parking.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { typedPromptReply } from "../src/adhd-next.ts";
import { applyTrustedStartWorkDirective } from "../src/bounded-authority-hooks.ts";
import { classifyShellCommand } from "../src/autopilot-shell.ts";
import { autopilotCaps, createAutopilot, looksLikeAutopilotAnswer } from "../src/autopilot.ts";

const scripts = {
  test: "node --test",
  "test:foo": "node --test",
  foo: "node foo.mjs",
  lint2: "npm run foo",
  pub: "npm publi\x73h",
  ship: "node build.mjs && git pu\x73h origin main",
  prehooked: "node a.mjs",
  postnext: "node b.mjs",
  next: "node c.mjs",
  chain: "npm run pub",
  deep0: "npm run deep1",
  deep1: "npm run deep2",
  deep2: "npm run deep3",
  deep3: "npm run deep4",
  deep4: "node d.mjs",
  lost: "npm run nowhere",
  release: "node r.mjs",
  stage: "node s.mjs",
  bumpit: "node b.mjs",
  tagger: "gh release create v1",
  cs: "changeset version",
  dt: "npm dist-tag add x@1 latest",
  ver: "npm version patch"
};

function project(grants = ["read", "write", "execute"]) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-friction-")));
  fs.mkdirSync(path.join(root, "logs"));
  fs.writeFileSync(path.join(root, "logs", "file.log"), "x\n");
  fs.mkdirSync(path.join(root, "sub", "foo-a"), { recursive: true });
  fs.mkdirSync(path.join(root, "packages", "x"), { recursive: true });
  fs.writeFileSync(path.join(root, "README.md"), "hi\n");
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ scripts: { ...scripts, preprehooked: "npm publi\x73h" } }));
  fs.writeFileSync(path.join(root, "packages", "x", "package.json"), JSON.stringify({ scripts: { test: "node --test", foo: "node f.mjs" } }));
  const ctx = (extra = {}) => ({ cwd: root, projectRoot: root, grants: grants.map((action) => ({ action, root })), ...extra });
  return { root, ctx, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

const verdict = (p, command, extra) => classifyShellCommand(command, p.ctx(extra)).kind;

test("(a) flat until/while wait loops and `;` read chains before a `cd` are read through the per-command readers", () => {
  const p = project();
  try {
    for (const command of [
      `until grep -qE "done x|# exit" ${p.root}/logs/file.log; do sleep 30; done`,
      "until grep -q done logs/file.log; do sleep 30; done",
      "until test -f logs/file.log; do sleep 5; done",
      "while test -f logs/missing.log; do sleep 5; done",
      "until grep -q done logs/file.log; do sleep 30; echo waiting; done",
      `date -u +%H:%M; cd ${p.root}/sub && ls -d foo-* 2>/dev/null`,
      `cd ${p.root}/sub && ls -d foo-* 2>/dev/null`,
      "cat README.md; ls; git status"
    ]) assert.equal(verdict(p, command), "allow", command);
  } finally {
    p.cleanup();
  }
});

test("(a) loops that write, run a program, redirect, substitute or nest are never allowed; protected paths stay refused", () => {
  const p = project();
  try {
    for (const command of [
      "until rm -rf x; do sleep 1; done",
      "until grep -q x $(cat f); do sleep 1; done",
      "until grep -q x `cat f`; do sleep 1; done",
      "until test -f x; do touch y; done",
      "until test -f x; do node foo.mjs; done",
      "until test -f x; do echo hi > out.txt; done",
      "until test -f x; do sleep 1; done &",
      "until test -f x; do for f in a b; do cat $f; done; done",
      "while test -f x; do until test -f y; do sleep 1; done; done",
      "until test -f x; do cd sub; done",
      "until test -f x; do npm test; done",
      "while ! grep -q done logs/file.log; do sleep 5; done",
      "npm run foo; rm -rf x",
      `ls; cd ${p.root}/sub; ls`,
      `ls || cd ${p.root}/sub && ls`,
      "until cat /etc/passwd; do sleep 1; done",
      "cd /tmp && ls"
    ]) assert.notEqual(verdict(p, command), "allow", command);
    assert.equal(verdict(p, "until grep -q x ~/.ssh/id_rsa; do sleep 1; done"), "refuse");
    assert.equal(verdict(p, "until test -f .env; do sleep 1; done"), "refuse");
  } finally {
    p.cleanup();
  }
});

test("(e) plain `date` with -u, -R or +format only reads; other flags still park", () => {
  const p = project();
  try {
    for (const command of ["date", "date -u", "date -R", "date +%Y-%m-%d", "date -u +%H:%M"]) assert.equal(verdict(p, command), "allow", command);
    for (const command of ["date -s 12:00", "date 0101", "date -f x"]) assert.notEqual(verdict(p, command), "allow", command);
  } finally {
    p.cleanup();
  }
});

test("(b) npm test, declared npm run scripts and npm --prefix inside the project run under the execute grant", () => {
  const p = project();
  try {
    for (const command of [
      "npm run test:foo -- --grep x",
      "npm test -- --watch=false",
      "npm run foo",
      "npm run-script foo",
      "npm run foo -- logs/file.log",
      "npm run lint2",
      "npm run next",
      "npm run deep1",
      "npm --prefix packages/x run foo",
      "npm --prefix packages/x test"
    ]) assert.equal(verdict(p, command), "allow", command);
  } finally {
    p.cleanup();
  }
});

test("(b) release-shaped, undeclared, unresolvable or out-of-grant npm forms still park", () => {
  const p = project();
  try {
    for (const command of [
      "npm run", "npm install", "npm ci", "npm exec x", "npm link", "npm publi\x73h", "npm version patch",
      "npm --prefix /tmp test",
      "npm run undeclared",
      "npm run release", "npm run stage", "npm run bumpit",
      "npm run pub", "npm run ship", "npm run tagger", "npm run cs", "npm run dt", "npm run ver",
      "npm run prehooked",
      "npm run chain",
      "npm run deep0",
      "npm run lost",
      "npm run foo -- /etc/passwd",
      "npm run --silent foo"
    ]) assert.equal(verdict(p, command), "park", command);
    const readOnly = project(["read"]);
    try {
      assert.equal(verdict(readOnly, "npm run foo"), "park", "no execute grant");
    } finally {
      readOnly.cleanup();
    }
  } finally {
    p.cleanup();
  }
});

test("(b) script bodies are read by package-manager subcommand: version checks run, releases and other packages park", () => {
  const p = project();
  try {
    const bodies = {
      v1: "npm --version", v2: "npm -v && node ok.mjs", v3: "npm run check:version", v4: "node tools/check-version-lockstep.mjs",
      v5: "npm run version:check", v6: "pnpm --version", v7: "npm-run-all lint c2",
      "check:version": "node tools/check.mjs", "version:check": "node tools/check.mjs", lint: "node lint.mjs", c2: "node c2.mjs",
      r1: "npm version patch", r2: "pnpm -r publish", r3: "yarn npm publi\x73h", r4: "npm dist-tag add x@1 latest", r5: "npm --silent publish",
      r6: "npm --registry https://registry.example.invalid publish", r7: "git commit -m x", r8: "npm --prefix ../outside run x",
      r9: "npm-run-all 'lint:*'", r10: "npm-run-all lint rel", rel: "git pu\x73h origin main", r11: "pnpm --filter app build", r12: "npm -w packages/x test",
      r13: "npm --foo bar publish", r14: "pnpm --weird x version", r15: "git reset --hard", r16: "git clean -fd", r17: "git config user.name x"
    };
    fs.writeFileSync(path.join(p.root, "package.json"), JSON.stringify({ scripts: bodies }));
    for (const name of ["v1", "v2", "v3", "v4", "v5", "v6", "v7"]) assert.equal(verdict(p, `npm run ${name}`), "allow", name);
    for (const name of ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8", "r9", "r10", "r11", "r12", "r13", "r14", "r15", "r16", "r17"]) assert.equal(verdict(p, `npm run ${name}`), "park", name);
  } finally {
    p.cleanup();
  }
});

const sessionID = "ses_owner";
const planText = ["# Plan", "", "## Todos", "- [ ] 1. waits", "  BLOCKED: needs the user", "", "## Done when", "", "check: `node check.mjs`", ""].join("\n");

async function start(authority = [{ action: "read", root: "." }]) {
  const p = project();
  fs.writeFileSync(path.join(p.root, "check.mjs"), "process.exit(0);\n");
  fs.writeFileSync(path.join(p.root, "ok.mjs"), "export {};\n");
  fs.writeFileSync(path.join(p.root, "PLAN.md"), planText);
  await applyTrustedStartWorkDirective(p.root, sessionID, {
    action: "init",
    payload: { schemaVersion: 3, requestId: "init-1", expectedRevision: 0, planPath: "PLAN.md", worktree: null, authorized: true, authority }
  });
  const autopilot = createAutopilot(p.root);
  const shell = (command) => autopilot.guardShell({ sessionID, command });
  const say = (text) => autopilot.answerPrompt({ sessionID, text, typed: true });
  const state = () => JSON.parse(fs.readFileSync(autopilot.stateFile, "utf8"));
  return { ...p, autopilot, shell, say, state };
}

test("(c) `lit clear` drops parked and held steps without refusing them; `lit deny` still refuses", async () => {
  const run = await start();
  try {
    assert.equal((await run.shell("touch a.txt")).kind, "deny");
    assert.equal((await run.shell("cat $(echo x)")).kind, "deny");
    assert.equal(run.state().parked.length, 2);
    assert.ok(run.state().parked.some((step) => step.hold !== undefined), "one step is held");
    const cleared = await run.say("lit clear");
    assert.equal(cleared.handled, true);
    assert.match(cleared.reply, /cleared 2 parked steps with `lit clear`; none ran and none is refused/u);
    assert.equal(run.state().parked.length, 0);
    assert.equal(run.state().refused.length, 0, "nothing was refused");
    assert.equal(run.state().overflow, 0);
    assert.ok(run.state().events.some((event) => event.type === "autopilot.cleared"));
    assert.equal(fs.existsSync(path.join(run.root, "a.txt")), false, "nothing ran");
    const again = await run.shell("touch a.txt");
    assert.doesNotMatch(again.message, /denied/u, "a cleared step may park again");
    assert.match(again.message, /parked/u);
    const nothing = await run.say("lit 비우기");
    assert.match(nothing.reply, /cleared 1 parked step with `lit clear`/u);
    const empty = await run.say("lit clear");
    assert.match(empty.reply, /nothing is parked, so `lit clear` cleared 0 parked steps/u);
    await run.shell("touch b.txt");
    await run.say("lit deny");
    assert.match((await run.shell("touch b.txt")).message, /The user denied/u, "`lit deny` is unchanged");
  } finally {
    run.cleanup();
  }
});

test("(c) `lit clear` is an answer word, is named next to `lit deny`, and with no run clears nothing", async () => {
  assert.equal(looksLikeAutopilotAnswer("lit clear"), true);
  assert.equal(looksLikeAutopilotAnswer("lit 비우기"), true);
  const run = await start();
  try {
    await run.shell("touch a.txt");
    const decision = await run.autopilot.turnEnd({ sessionID });
    const text = "text" in decision ? decision.text : "";
    assert.match(text, /`lit deny`[^\n]*\n\s*`lit clear`   empties the list without refusing anything/u, text);
    const noRun = await typedPromptReply(run.root, "ses_other", "lit clear", undefined, undefined, "m1");
    assert.match(noRun?.text ?? "", /no run is open in this session, so `lit clear` cleared 0 parked steps/u);
  } finally {
    run.cleanup();
  }
});

test("(c)(d) with every list full, covered reads and in-grant steps run; the list-full refusal names `lit clear`", async () => {
  const run = await start([{ action: "read", root: "." }, { action: "write", root: "." }, { action: "execute", root: "." }]);
  try {
    await run.shell("npm publi\x73h");
    const base = run.state();
    const step = (index, tier, hold) => ({ id: `s${tier}${hold ? "h" : ""}${index}`, command: `node gen-${tier}-${hold ? "h" : ""}${index}.mjs`, cwd: run.root, tier, outward: tier === "X", ...(hold ? { hold: "a glob is not expanded" } : {}), asked: 1, parkedAt: new Date().toISOString() });
    const parked = [
      ...Array.from({ length: autopilotCaps.tierB }, (_, index) => step(index, "B", false)),
      ...Array.from({ length: autopilotCaps.tierX }, (_, index) => step(index, "X", false)),
      ...Array.from({ length: autopilotCaps.held }, (_, index) => step(index, "X", true))
    ];
    fs.writeFileSync(run.autopilot.stateFile, JSON.stringify({ ...base, parked }, null, 2));
    for (const command of [
      "cat README.md",
      "ls",
      "git status",
      "node ok.mjs",
      "npm test",
      "npm run foo",
      "until test -f logs/file.log; do sleep 1; done",
      "cat README.md; ls"
    ]) assert.equal((await run.shell(command)).kind, "pass", command);
    const full = await run.shell("npm run pub");
    assert.equal(full.kind, "deny");
    assert.match(full.message, /`lit clear` empties the list without refusing/u);
  } finally {
    run.cleanup();
  }
});
