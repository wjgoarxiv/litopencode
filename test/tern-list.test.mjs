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

// `prepare` gets the folder of the pane files, `change` a copy of the plugin; `homeName` is the variable that names the home.
function play(t, scenes, prepare = () => undefined, change = undefined, homeName = "HOME", more = () => ({})) {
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
  const other = path.join(dir, "other");
  const env = { ...process.env, HOME: other, USERPROFILE: other, [homeName]: home, XDG_CONFIG_HOME: path.join(home, ".config"), TERN_CONFIG_DIR: path.join(dir, "config"), TERN_DAEMON_SOCKET: path.join(dir, "d.sock"), ...more(dir) };
  for (const name of Object.keys(env)) if (/^TERN_(?!CONFIG_DIR$|DAEMON_SOCKET$)/u.test(name)) delete env[name];
  const plugin = change ? path.join(dir, "tern") : path.join(root, "tern");
  if (change) {
    fs.cpSync(path.join(root, "tern"), plugin, { recursive: true });
    change(plugin);
  }
  const run = spawnSync(tern, ["plugin", "test", plugin, path.join(dir, "scenes"), "--out", out], { encoding: "utf8", env, cwd: dir });
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
  const rows = (scene, shot) => JSON.parse(fs.readFileSync(path.join(out, scene, `${shot}.layout.json`), "utf8")).elements
    .filter((element) => element.visible && element.path.startsWith("aside#sidebar"))
    .map((element) => element.path.split(">").at(-1))
    .filter((name) => /^button.*\.chat\b/u.test(name));
  const boxes = (scene, shot, name) => JSON.parse(fs.readFileSync(path.join(out, scene, `${shot}.layout.json`), "utf8")).elements
    .filter(({ visible, path: where }) => visible && where.startsWith("aside#sidebar") && new RegExp(`>span\\.${name}[^>]*$`, "u").test(where))
    .map(({ rect: [left, top, wide, high] }) => ({ left, right: left + wide, top, bottom: top + high }));
  return { files, rows, boxes, moods: (scene, shot) => rows(scene, shot).map((name) => /\.(waiting|failed|done|working|idle)\b/u.exec(name)?.[1]) };
}

test("in Tern for Windows the list reads the files in WSL, and a WSL shell learns the number of its pane", { skip: missing ? "Tern is not installed" : false, timeout: 120_000 }, (t) => {
  const inWindows = (plugin) => fs.writeFileSync(path.join(plugin, "config.json"), JSON.stringify({ folder: path.join(plugin, "..", "home", ".litopencode", "tern"), wsl: true }));
  play(t, (chat) => ({ wsl: `size 1200 780
ready
tabs vertical
run "${chat(1, "ask")}"
expect "chat ask is up"
wait 2500
expect-node ".chat.waiting"
` }), undefined, inWindows, "NOT_THE_HOME");
  // Without a window Tern takes the shell of SHELL; this one notes what it was given. One shell stands ready before Tern has
  // read the plugin, so only some of them can know.
  const given = (shell, change = () => undefined) => {
    let note;
    play(t, () => ({ given: "size 1200 780\nready\ntab new\nready\n" }), undefined, change, "HOME", (dir) => {
      note = path.join(dir, "given");
      fs.writeFileSync(path.join(dir, shell), `#!/bin/sh\necho "$WSLENV" >> '${note}'\nexec /bin/sh "$@"\n`, { mode: 0o755 });
      return { SHELL: path.join(dir, shell), WSLENV: "COLORTERM/u" };
    });
    return fs.readFileSync(note, "utf8");
  };
  assert.match(given("wsl.exe", inWindows), /^TERN_PANE\/u:COLORTERM\/u\b/mu);
  for (const plain of [given("other.exe", inWindows), given("wsl.exe")]) assert.doesNotMatch(plain, /TERN_PANE/u);
});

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

test("a plan with blocked rows says how many behind its count, and a narrow list leaves that out first", { skip: missing ? "Tern is not installed" : false, timeout: 60_000 }, (t) => {
  const { boxes } = play(t, (chat) => ({
    stuck: `size 1200 780
ready
tabs vertical
run "${chat(1, "stuck")}"
expect "chat stuck is up"
tab new
ready
run "${chat(2, "wide")}"
expect "chat wide is up"
wait 2500
expect-node "button.working[title='Fill the shop works: start-work · work · 3/22 · 18 blocked']"
expect-node "button.working[title='Fill the store works: start-work · work · 3/22 · 3 helpers · 18 blocked']"
shot stuck
`
  }));
  const [lines, words, stuck] = ["line", "main", "stuck"].map((name) => boxes("stuck", "stuck", name));
  assert.ok(stuck[0].top === words[0].top && stuck[0].left >= words[0].right && stuck[0].right <= lines[0].right, "the blocked rows stand in the same line");
  assert.ok(stuck.length === 1 || stuck[1].top >= lines[1].bottom, "without room they are out of sight");
  assert.ok(words[1].right <= lines[1].right);
  assert.deepEqual(lines.map(({ top, bottom }) => bottom - top), [15, 15], "both rows are as high as before");
});

test("a chat in an agent block is in the list", { skip: missing ? "Tern is not installed" : false, timeout: 60_000 }, (t) => {
  const { moods } = play(t, (chat) => ({
    agent: `size 1200 780
ready
tabs vertical
agent-command "${chat(2, "work")}"
block agent
expect "chat work is up"
wait 2500
shot agent
`
  }));
  assert.deepEqual(moods("agent", "agent"), ["working"]);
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

// Puts `added` below the line `after` in a file of the plugin's copy.
function addTo(file, after, added) {
  const code = fs.readFileSync(file, "utf8");
  assert.ok(code.includes(after));
  fs.writeFileSync(file, code.replace(after, () => `${after}${added}`));
}

test("a list that cannot be drawn leaves, and is tried once more after a minute", { skip: missing ? "Tern is not installed" : false, timeout: 120_000 }, (t) => {
  // In this copy the list cannot be drawn while two chats are open.
  const second = (chat) => `run "${chat(2, "rest")}"\nexpect "chat rest is up"\nwait 2500\nkey Control+c\nready\n`;
  const { rows } = play(t, (chat) => ({
    broken: `size 1200 780
ready
tabs vertical
run "${chat(1, "work")}"
expect "chat work is up"
tab new
ready
wait 2500
shot whole
${second(chat)}wait 30000
shot gone
wait 35000
shot back
click ".fold"
wait 1500
shot folded
click ".fold"
wait 600000
${second(chat)}wait 30000
shot later
wait 35000
shot again
${second(chat)}wait 70000
shot away
`
  }), undefined, (plugin) => {
    // The drawing breaks off in the middle, as a real one would.
    addTo(path.join(plugin, "list.luau"), "for _, row in model.rows do\n", "\t\t\tif #model.rows == 2 then\n\t\t\t\terror(\"no picture\")\n\t\t\tend\n");
  });
  const count = (...shots) => shots.map((shot) => rows("broken", shot).length);
  assert.deepEqual(count("whole", "gone", "back"), [1, 0, 1]);
  assert.deepEqual(count("folded"), [0], "the new list still answers a click");
  assert.deepEqual(count("later", "again"), [0, 1], "after ten quiet minutes the first failure is forgotten");
  assert.deepEqual(count("away"), [0], "a second failure soon after the first one ends it");
});

const oneChat = (chat) => ({
  one: `size 1200 780\nready\ntabs vertical\nrun "${chat(1, "work")}"\nexpect "chat work is up"\nwait 2500\nshot list\nclick ".fold"\nwait 1500\nshot folded\n`
});

test("the list works when Tern's store cannot be read", { skip: missing ? "Tern is not installed" : false, timeout: 60_000 }, (t) => {
  const { rows } = play(t, oneChat, undefined, (plugin) => {
    addTo(path.join(plugin, "window.luau"), "--!strict\n", "tern.fs.write(tern.plugin.data .. \"/kv.json\", \"{\")\n");
  });
  assert.deepEqual(["list", "folded"].map((shot) => rows("one", shot).length), [1, 0]);
});

test("on Windows the list reads the home folder that OpenCode writes to", { skip: missing ? "Tern is not installed" : false, timeout: 60_000 }, (t) => {
  const { rows } = play(t, oneChat, undefined, (plugin) => {
    addTo(path.join(plugin, "panes.luau"), "--!strict\n", "local tern: any = setmetatable({ runtime = { os = \"windows\" } }, { __index = tern })\n");
  }, "USERPROFILE");
  assert.equal(rows("one", "list").length, 1);
});

test("without a chat there is no part in the sidebar", { skip: missing ? "Tern is not installed" : false, timeout: 60_000 }, (t) => {
  const { rows } = play(t, () => ({ none: "size 1000 700\nready\ntabs vertical\nwait 2500\nshot none\n" }));
  assert.deepEqual(rows("none", "none"), []);
});
