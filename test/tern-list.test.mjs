import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// The list in a headless Tern (`tern plugin test`: no window, no daemon, no installed plugin) with its own home, config and
// socket; skipped where Tern is not installed. LITOPENCODE_TERN_SHOTS=<dir> keeps the pictures.
const root = fileURLToPath(new URL("..", import.meta.url));
const app = "/Applications/Tern.app/Contents/MacOS/tern";
const tern = fs.existsSync(app) ? app : "tern";
const missing = process.platform === "win32" || spawnSync(tern, ["--version"]).status !== 0;
const day = 86_400_000;

function play(t, scenes, prepare = () => undefined) {
  // A socket path has to stay short, so the folder is right below /tmp.
  const dir = fs.mkdtempSync("/tmp/lo-tern-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const home = path.join(dir, "home");
  const files = path.join(home, ".litopencode", "tern");
  for (const made of [files, path.join(dir, "config"), path.join(dir, "scenes")]) fs.mkdirSync(made, { recursive: true });
  prepare(files);
  // The headless Tern names no pane to its programs. It numbers the first pane of each new tab 2, 4, 6 and so on.
  const chat = (tab, mood) => [process.execPath, path.join(root, "test", "fixtures", "tern-chat.mjs"), home, tab * 2, mood].map((word) => `'${word}'`).join(" ");
  for (const [name, scene] of Object.entries(scenes(chat))) fs.writeFileSync(path.join(dir, "scenes", `${name}.txt`), scene);
  const out = process.env.LITOPENCODE_TERN_SHOTS || path.join(dir, "shots");
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, ".config"), TERN_CONFIG_DIR: path.join(dir, "config"), TERN_DAEMON_SOCKET: path.join(dir, "d.sock") };
  for (const name of Object.keys(env)) if (/^TERN_(?!CONFIG_DIR$|DAEMON_SOCKET$)/u.test(name)) delete env[name];
  const run = spawnSync(tern, ["plugin", "test", path.join(root, "tern"), path.join(dir, "scenes"), "--out", out], { encoding: "utf8", env, cwd: dir });
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
  const rows = (scene, shot) => JSON.parse(fs.readFileSync(path.join(out, scene, `${shot}.layout.json`), "utf8")).elements
    .filter((element) => element.visible && element.path.startsWith("aside#sidebar"))
    .map((element) => element.path.split(">").at(-1))
    .filter((name) => /^button.*\.chat\b/u.test(name));
  return { files, rows, moods: (scene, shot) => rows(scene, shot).map((name) => /\.(waiting|failed|done|working|idle)\b/u.exec(name)?.[1]) };
}

test("the list shows every chat of the window in order, leads to them, folds and forgets the ones that ended", { skip: missing ? "Tern is not installed" : false, timeout: 120_000 }, (t) => {
  const scene = (chat) => ({
    chats: `size 1200 780
ready
tabs vertical
run "${chat(1, "done")}"
expect "chat done is up"
tab new
ready
run "${chat(2, "work")}"
expect "chat work is up"
tab new
ready
run "${chat(3, "ask")}"
expect "chat ask is up"
tab new
ready
run "${chat(4, "rest")}"
expect "chat rest is up"
tab new
ready
run "${chat(5, "failed")}"
expect "chat failed is up"
tab new
ready
run "sleep 3; expr 40 + 2"
expect "42"
wait 2500
expect-node "button.waiting[title='Move the orders waits for you: Shall I also move the old orders to the new table?']"
expect-node "button.working[title='Sign-up form works: start-work · work · 3/7 · 1 helper']"
expect-node "button.idle[title='shop rests']"
shot list
plugins run plugin.litopencode.next
wait 1500
shot next
plugins run plugin.litopencode.next
wait 1500
shot after
click ".fold"
wait 1500
shot folded
palette "Reload plugins"
key Enter
wait 4000
shot reloaded
click ".fold"
wait 1500
shot open
size 760 780
wait 1500
shot narrow
key Control+c
ready
run "expr 50 + 8"
expect "58"
wait 2500
shot left
`
  });
  const old = JSON.stringify({ v: 1, pane: "99", session: "ses_x", name: "shop", state: "idle", since: 1, helpers: [], at: Date.now() - 2 * day });
  const { files, rows, moods } = play(t, scene, (folder) => {
    fs.writeFileSync(path.join(folder, "99.json"), old);
    fs.writeFileSync(path.join(folder, "98.json"), old.replace(/"at":\d+/u, `"at":${Date.now()}`));
    fs.writeFileSync(path.join(folder, "97.json"), old.replace('"v":1', '"v":2').replace(/"at":\d+/u, `"at":${Date.now()}`));
  });
  assert.deepEqual(moods("chats", "list"), ["waiting", "failed", "done", "working", "idle"]);
  assert.match(rows("chats", "next")[0], /\.here\b/u, "the command leads to the chat that asks");
  assert.deepEqual(moods("chats", "after"), ["waiting", "done", "working", "idle", "idle"], "a failed chat that was looked at rests");
  assert.deepEqual(moods("chats", "folded"), []);
  assert.deepEqual(moods("chats", "reloaded"), [], "folded stays folded over a reload");
  assert.deepEqual(moods("chats", "open"), ["waiting", "done", "working", "idle", "idle"], "what was seen stays seen over a reload");
  assert.deepEqual(moods("chats", "left"), ["waiting", "done", "working", "idle"], "a chat that was killed leaves the list");
  assert.deepEqual(fs.readdirSync(files).filter((name) => name === "99.json"), [], "an old file is removed");
  assert.ok(fs.existsSync(path.join(files, "98.json")), "a fresh file of another window stays");
  assert.ok(fs.existsSync(path.join(files, "97.json")), "a fresh file of a newer LitOpenCode stays");
});

test("the command goes round every chat that waits", { skip: missing ? "Tern is not installed" : false, timeout: 60_000 }, (t) => {
  const { rows } = play(t, (chat) => ({
    round: `size 1200 780
ready
tabs vertical
run "${chat(1, "ask")}"
expect "chat ask is up"
tab new
ready
run "${chat(2, "ask")}"
expect "chat ask is up"
tab new
ready
run "${chat(3, "ask")}"
expect "chat ask is up"
wait 2500
${[1, 2, 3].map((step) => `plugins run plugin.litopencode.next\nwait 1500\nshot step${step}\n`).join("")}`
  }));
  const fronts = [1, 2, 3].map((step) => rows("round", `step${step}`).findIndex((name) => /\.here\b/u.test(name)));
  assert.deepEqual([...fronts].sort(), [0, 1, 2]);
});

test("without a chat there is no part in the sidebar", { skip: missing ? "Tern is not installed" : false, timeout: 60_000 }, (t) => {
  const { rows } = play(t, () => ({ none: "size 1000 700\nready\ntabs vertical\nwait 2500\nshot none\n" }));
  assert.deepEqual(rows("none", "none"), []);
});
