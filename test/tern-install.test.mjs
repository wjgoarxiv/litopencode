import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { offerTernList, removeTernList, runTernCommand, willOfferTernList } from "../src/cli/tern-list.ts";

// Putting the list into Tern and taking it out again, with a stand-in `tern`; the last test uses the real program on a
// throwaway home, config folder and socket.
const root = fileURLToPath(new URL("..", import.meta.url));
const windows = process.platform === "win32" ? "needs a POSIX shebang" : false;

function setup(t, over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-tern-install-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const home = path.join(dir, "home");
  const plugins = path.join(dir, "plugins");
  for (const made of [home, plugins]) fs.mkdirSync(made);
  const bin = path.join(dir, "tern");
  fs.writeFileSync(bin, `#!/bin/sh\nexec '${process.execPath}' '${path.join(root, "test", "fixtures", "fake-tern.mjs")}' "$@"\n`, { mode: 0o755 });
  const env = { PATH: process.env.PATH, LITOPENCODE_TERN_BIN: bin, FAKE_TERN_DIR: plugins, FAKE_TERN_LOG: path.join(dir, "log"), ...over };
  const questions = [];
  const io = (answer) => ({ interactive: true, ask: async (question) => { questions.push(question); return answer; } });
  const calls = () => (fs.existsSync(env.FAKE_TERN_LOG) ? fs.readFileSync(env.FAKE_TERN_LOG, "utf8").trim().split("\n") : []);
  const copy = path.join(plugins, "litopencode");
  const record = path.join(home, ".litopencode", "tern-list.json");
  const offer = (more = {}) => offerTernList({ env, home, assumeYes: false, ...more });
  const command = (...argv) => runTernCommand(argv, { env, home });
  return { dir, home, plugins, env, questions, io, calls, copy, record, offer, command };
}

test("a yes installs the list through Tern, and a second install changes and asks nothing", { skip: windows }, async (t) => {
  const { offer, io, questions, calls, copy, record } = setup(t);
  const lines = await offer({ io: io(true) });
  assert.match(lines.join("\n"), /list is in Tern's sidebar/u);
  assert.match(questions[0].title, /Tern/u);
  assert.deepEqual(fs.readdirSync(copy).sort(), fs.readdirSync(path.join(root, "tern")).sort());
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(record, "utf8")).files).sort(), fs.readdirSync(copy).sort());
  assert.deepEqual(await offer({ io: io(true) }), []);
  assert.equal(questions.length, 1);
  assert.equal(calls().filter((call) => call.startsWith("plugin install")).length, 1);
});

test("a No is remembered, and nobody is asked with --yes, without a terminal, without Tern or with the opt-out", { skip: windows }, async (t) => {
  const { offer, io, questions, calls, copy, env, home } = setup(t);
  await offer({ io: io(true), assumeYes: true });
  await offer({ io: { ...io(true), interactive: false } });
  await offer();
  await offerTernList({ env: { ...env, LITOPENCODE_TERN_BIN: path.join(home, "none") }, home, assumeYes: false, io: io(true) });
  await offerTernList({ env: { ...env, LITOPENCODE_NO_TERN: "1" }, home, assumeYes: false, io: io(true) });
  assert.deepEqual([questions.length, calls().length], [0, 0]);
  assert.match((await offer({ io: io(false) })).join("\n"), /litopencode tern install/u);
  assert.deepEqual(await offer({ io: io(true) }), []);
  assert.equal(questions.length, 1);
  assert.equal(fs.existsSync(copy), false);
});

test("an update renews its own copy without a question, also with --yes", { skip: windows }, async (t) => {
  const { offer, command, questions, copy, record } = setup(t);
  await command("install");
  // What an older release put there, and its record of it.
  fs.writeFileSync(path.join(copy, "list.css"), "older\n");
  const kept = JSON.parse(fs.readFileSync(record, "utf8"));
  kept.files["list.css"] = createHash("sha256").update("older\n").digest("hex");
  fs.writeFileSync(record, JSON.stringify(kept));
  assert.match((await command("status")).stdout, /older/u);
  assert.match((await offer({ assumeYes: true })).join("\n"), /renewed/u);
  assert.equal(fs.readFileSync(path.join(copy, "list.css"), "utf8"), fs.readFileSync(path.join(root, "tern", "list.css"), "utf8"));
  assert.equal(questions.length, 0);
});

test("a changed, foreign or linked plugin of the same name stays as it is, with a plain message", { skip: windows }, async (t) => {
  const { offer, command, io, questions, copy, plugins, env, home } = setup(t);
  await command("install");
  fs.appendFileSync(path.join(copy, "list.css"), "/* mine */\n");
  const mine = fs.readFileSync(path.join(copy, "list.css"), "utf8");
  assert.match((await offer({ io: io(true) })).join("\n"), /changed/u);
  for (const verb of ["install", "remove"]) {
    const result = await command(verb);
    assert.equal(result.exitCode, 1);
    assert.match(result.stderr, /changed.*stays/u);
  }
  assert.match(await removeTernList({ env, home, dryRun: false }), /stays/u);
  assert.equal(fs.readFileSync(path.join(copy, "list.css"), "utf8"), mine);

  const other = setup(t);
  fs.mkdirSync(other.copy);
  fs.writeFileSync(path.join(other.copy, "plugin.toml"), 'id = "litopencode"\n');
  assert.match((await other.offer({ io: other.io(true) })).join("\n"), /stays/u);
  assert.match((await other.command("install")).stderr, /not put there by LitOpenCode/u);
  assert.deepEqual(fs.readdirSync(other.copy), ["plugin.toml"]);

  const linked = setup(t);
  fs.writeFileSync(path.join(linked.plugins, "litopencode.path"), "/work/litopencode/tern\n");
  assert.match((await linked.command("install")).stderr, /linked/u);
  assert.match((await linked.command("remove")).stderr, /linked/u);
  assert.equal(questions.length + other.questions.length, 0);
  assert.deepEqual(fs.readdirSync(plugins), ["litopencode"]);
});

test("uninstall takes the list, its record and the pane files out; a dry run and a copy removed in Tern change nothing", { skip: windows }, async (t) => {
  const { offer, command, io, questions, copy, record, env, home } = setup(t);
  await command("install");
  const files = path.join(home, ".litopencode", "tern");
  fs.mkdirSync(files, { recursive: true });
  fs.writeFileSync(path.join(files, "7.json"), "{}");
  fs.writeFileSync(path.join(files, "note.txt"), "mine");
  assert.match(await removeTernList({ env, home, dryRun: true }), /would be removed/u);
  assert.ok(fs.existsSync(copy) && fs.existsSync(record) && fs.existsSync(path.join(files, "7.json")));
  fs.rmSync(copy, { recursive: true });
  assert.deepEqual(await offer({ io: io(true) }), [], "removed in Tern counts as a No");
  assert.equal(questions.length, 0);
  await command("install");
  assert.match(await removeTernList({ env, home, dryRun: false }), /removed/u);
  assert.deepEqual([fs.existsSync(copy), fs.existsSync(record)], [false, false]);
  assert.deepEqual(fs.readdirSync(files), ["note.txt"]);
  assert.match(await removeTernList({ env, home, dryRun: false }), /not installed/u);
});

test("the command installs, tells the state and removes; a failure of Tern is told and leaves no record", { skip: windows }, async (t) => {
  const { command, copy, record, env, home } = setup(t);
  assert.match((await command("status")).stdout, /not installed/u);
  assert.deepEqual(JSON.parse((await command("status", "--json")).stdout), { tern: true, state: "none" });
  assert.match((await command("install", "--dry-run")).stdout, /would be installed/u);
  assert.equal(fs.existsSync(copy), false);
  assert.equal((await command("install")).exitCode, 0);
  assert.deepEqual(JSON.parse((await command("status", "--json")).stdout), { tern: true, state: "installed" });
  assert.equal((await command("remove")).exitCode, 0);
  assert.equal(fs.existsSync(copy), false);
  assert.equal((await command("remove")).exitCode, 0, "nothing to remove is no error");
  assert.equal((await command("dance")).exitCode, 2);
  const failed = await runTernCommand(["install"], { env: { ...env, FAKE_TERN_FAIL: "install" }, home });
  assert.equal(failed.exitCode, 1);
  assert.match(failed.stderr, /install does not work/u);
  assert.equal(JSON.parse(fs.readFileSync(record, "utf8")).files, undefined);
  const without = await runTernCommand(["install"], { env: { ...env, LITOPENCODE_TERN_BIN: path.join(home, "none") }, home });
  assert.match(without.stderr, /Tern was not found/u);
});

// In WSL the window that shows the chats is Tern for Windows, which reads only the plugins of Windows. The stand-ins for
// `tern.exe` and `wslpath` take and give Windows paths as the real ones do.
function wsl(t, { own = true } = {}) {
  const box = setup(t);
  const bin = path.join(box.dir, "bin");
  const plugins = path.join(box.dir, "windows");
  const log = path.join(box.dir, "windows-log");
  for (const made of [bin, plugins]) fs.mkdirSync(made);
  const script = (name, text) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
  script("wslpath", `case "$1" in
  -w) [ -e "$2" ] || exit 1; printf '%s\\n' "//wsl.localhost/Test$2" | tr / '\\\\' ;;
  -u) printf '%s\\n' "$2" | sed 's/^C://' ;;
esac`);
  script("tern.exe", `export FAKE_TERN_DIR='${plugins}' FAKE_TERN_LOG='${log}' FAKE_TERN_FAIL="$FAKE_WINDOWS_FAIL"
if [ "$2" = install ]; then
  case "$3" in //wsl.localhost/Test/*) ;; *) echo 'no such folder in Windows' >&2; exit 1 ;; esac
  source="\${3#//wsl.localhost/Test}"; shift 3; set -- plugin install "$source" "$@"
fi
'${process.execPath}' '${path.join(root, "test", "fixtures", "fake-tern.mjs")}' "$@" | sed 's/"dir":"/"dir":"C:/'
exit "$(test -n "$FAKE_WINDOWS_FAIL" && [ "$2" = "$FAKE_WINDOWS_FAIL" ] && echo 1 || echo 0)"`);
  const env = { ...box.env, PATH: `${bin}:${box.env.PATH}`, ...(own ? {} : { LITOPENCODE_TERN_BIN: path.join(box.home, "none") }) };
  const input = { env, home: box.home, windows: { wsl: true, users: "/nowhere" } };
  const there = path.join(plugins, "litopencode");
  const isThere = () => {
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(there, "config.json"), "utf8")), { folder: `//wsl.localhost/Test${path.join(box.home, ".litopencode", "tern")}`, wsl: true });
    for (const name of fs.readdirSync(path.join(root, "tern"))) assert.equal(fs.readFileSync(path.join(there, name), "utf8"), fs.readFileSync(path.join(root, "tern", name), "utf8"), name);
  };
  return { ...box, env, input, there, isThere, offer: (more = {}) => offerTernList({ ...input, assumeYes: false, ...more }), command: (...argv) => runTernCommand(argv, input) };
}

test("in WSL one yes puts the list into Tern for Windows too, and remove and uninstall take it out of both", { skip: windows }, async (t) => {
  for (const own of [true, false]) {
    const box = wsl(t, { own });
    assert.equal(willOfferTernList(box.env, box.home, box.input.windows), true);
    const lines = (await box.offer({ io: box.io(true) })).join("\n");
    assert.match(lines, /Tern for Windows.*WSL tabs you open from now on/u);
    assert.equal(box.questions.length, 1);
    box.isThere();
    assert.equal(fs.existsSync(box.copy), own);
    assert.deepEqual(await box.offer({ io: box.io(true) }), []);
    assert.match((await box.command("status")).stdout, /Tern for Windows: installed/u);
    assert.equal((await box.command("remove")).exitCode, 0);
    assert.deepEqual([fs.existsSync(box.copy), fs.existsSync(box.there)], [false, false]);
    assert.deepEqual(await box.offer({ io: box.io(true) }), [], "taken out by hand is a No");
    assert.equal((await box.command("install")).exitCode, 0);
    box.isThere();
    assert.match(await removeTernList({ ...box.input, dryRun: false }), /removed/u);
    assert.deepEqual([fs.existsSync(box.copy), fs.existsSync(box.there), fs.existsSync(box.record)], [false, false, false]);
  }
});

test("an update brings the list to Tern for Windows, renews it there, and leaves it out once it was taken out", { skip: windows }, async (t) => {
  const box = wsl(t);
  await runTernCommand(["install"], { ...box.input, windows: { wsl: false } }); // as a release that did not look for Windows left it
  assert.equal(fs.existsSync(box.there), false);
  assert.match((await box.offer({ assumeYes: true })).join("\n"), /Tern for Windows/u);
  box.isThere();
  fs.writeFileSync(path.join(box.there, "list.css"), "older\n");
  const kept = JSON.parse(fs.readFileSync(box.record, "utf8"));
  kept.windows["list.css"] = createHash("sha256").update("older\n").digest("hex");
  fs.writeFileSync(box.record, JSON.stringify(kept));
  assert.match((await box.offer({ assumeYes: true })).join("\n"), /Tern for Windows was renewed/u);
  box.isThere();
  fs.rmSync(box.there, { recursive: true });
  assert.deepEqual(await box.offer({ assumeYes: true }), []);
  assert.deepEqual([fs.existsSync(box.there), fs.existsSync(box.copy)], [false, true]);
});

test("a plugin of someone else in Tern for Windows stays, and what Tern for Windows refuses is told", { skip: windows }, async (t) => {
  const foreign = wsl(t);
  fs.mkdirSync(foreign.there);
  fs.writeFileSync(path.join(foreign.there, "plugin.toml"), 'id = "litopencode"\n');
  const kept = await foreign.command("install");
  assert.equal(kept.exitCode, 1);
  assert.match(kept.stderr, /Tern for Windows has a plugin named litopencode.*stays/u);
  assert.deepEqual([fs.readdirSync(foreign.there), fs.existsSync(foreign.copy)], [["plugin.toml"], true]);
  const broken = wsl(t);
  const failed = await runTernCommand(["install"], { ...broken.input, env: { ...broken.env, FAKE_WINDOWS_FAIL: "install" } });
  assert.equal(failed.exitCode, 1);
  assert.match(failed.stderr, /Tern for Windows: .*install does not work/u);
  assert.equal(fs.existsSync(broken.copy), true);
});

const app = "/Applications/Tern.app/Contents/MacOS/tern";
test("the real Tern takes, keeps and gives back the folder on a throwaway config", { skip: windows || (fs.existsSync(app) ? false : "Tern is not installed") }, async (t) => {
  const dir = fs.mkdtempSync("/tmp/lo-tern-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const home = path.join(dir, "home");
  fs.mkdirSync(home);
  const env = { PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: path.join(home, ".config"), TERN_CONFIG_DIR: path.join(dir, "config"), TERN_DAEMON_SOCKET: path.join(dir, "d.sock"), LITOPENCODE_TERN_BIN: app };
  const command = (...argv) => runTernCommand(argv, { env, home });
  const installed = await command("install");
  assert.equal(installed.exitCode, 0, installed.stderr);
  assert.ok(fs.existsSync(path.join(dir, "config", "plugins", "litopencode", "plugin.toml")));
  assert.equal(JSON.parse((await command("status", "--json")).stdout).state, "installed");
  assert.equal((await command("remove")).exitCode, 0);
  assert.equal(fs.existsSync(path.join(dir, "config", "plugins", "litopencode")), false);
  assert.equal(spawnSync(app, ["plugin", "dir", "--json"], { encoding: "utf8", env }).status, 0);
});
