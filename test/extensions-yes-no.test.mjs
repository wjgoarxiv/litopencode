import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { extensionsTerminal } from "../src/cli/extensions-consent.ts";
import { offerExtensionsPack } from "../src/cli/extensions-offer.ts";

// Extensions install from one y/N answer. In a terminal `extensions install|update|remove` shows its plan and asks
// `Install now? [y/N]` (Enter is No); `--yes`, `--dry-run`, `--json`, CI and runs without a terminal never wait. At
// the end of `install` one y/N offers the whole pack, a No is remembered in litopencode.json, and the product's own
// `--yes` is not consent. The tests drive the built CLI. LITOPENCODE_EXTENSIONS_PROMPT=1 is the test hook that makes a
// piped stdin count as a person's terminal, the way LITOPENCODE_AGENT_FILE_PROMPT does for the AGENTS.md question.
const repo = path.resolve(import.meta.dirname, "..");
const bin = path.join(repo, "bin", "litopencode.cjs");
const python = spawnSync("python3", ["-c", "import pty, termios"], { encoding: "utf8" });
const skipPty = process.platform === "win32" || python.status !== 0 ? "requires POSIX PTY and python3" : false;
const ids = ["lit-pptx", "lit-docx", "lit-xlsx", "lit-diagram-drawer", "lit-schematic", "lit-scientific-visualization", "frontend-ui-ux", "visual-qa", "lit-typographic-motion", "readme-studio"];
const threeD = ["3d-director", "3d-build", "3d-lookdev", "3d-assets", "3d-web", "3d-review", "3d-plant"];
const pack = [...ids, ...threeD];
const installFlags = ["--no-model-prompt", "--no-permission-prompt", "--no-agent-file", "--no-auto-update"];

function sandbox(fn, { shelf = pack } = {}) {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), "litopencode-yesno-")));
  try {
    const home = path.join(dir, "home");
    const project = path.join(dir, "project");
    mkdirSync(home, { recursive: true });
    mkdirSync(project, { recursive: true });
    const root = path.join(home, ".config", "opencode");
    const clone = path.join(dir, "clone");
    for (const id of shelf) {
      const variant = path.join(clone, "variants", "litopencode", id);
      mkdirSync(path.join(variant, "scripts"), { recursive: true });
      writeFileSync(path.join(variant, "SKILL.md"), `---\nname: ${id}\ndescription: Shelf copy of ${id}.\n---\n\n# ${id}\n`);
      writeFileSync(path.join(variant, "scripts", "run.py"), "print('run')\n");
    }
    // The shelf as the installer finds it: a cache that is a real clone of a local shelf repository, so a real
    // `--yes` run fetches from it the way it fetches from GitHub.
    const cache = path.join(dir, "cache");
    const cached = path.join(cache, "litopencode", "extensions-src");
    const shelfRepo = path.join(dir, "shelf");
    cpSync(clone, shelfRepo, { recursive: true });
    const git = (cwd, ...args) => {
      const result = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8", env: { PATH: process.env.PATH, HOME: dir } });
      assert.equal(result.status, 0, result.stderr);
    };
    git(shelfRepo, "init", "-q", "-b", "main");
    git(shelfRepo, "add", "-A");
    git(shelfRepo, "commit", "-q", "-m", "shelf");
    mkdirSync(path.dirname(cached), { recursive: true });
    git(dir, "clone", "-q", shelfRepo, cached);
    // A stand-in `opencode` on PATH, so the end-of-install tests run on a machine without OpenCode (CI).
    const fakeBin = path.join(dir, "bin");
    const fakeJs = path.join(dir, "fake-opencode.mjs");
    mkdirSync(fakeBin, { recursive: true });
    writeFileSync(fakeJs, [
      "import fs from 'node:fs';",
      "import path from 'node:path';",
      "if (process.argv[2] === '--version') { console.log('1.0.0'); process.exit(0); }",
      "if (process.argv[2] !== 'plugin') process.exit(2);",
      "const dir = path.join(process.env.XDG_CONFIG_HOME, 'opencode');",
      // Like OpenCode: an existing opencode.json is kept, otherwise it writes opencode.jsonc.
      "const file = fs.existsSync(path.join(dir, 'opencode.json')) ? path.join(dir, 'opencode.json') : path.join(dir, 'opencode.jsonc');",
      "let parsed = {};",
      "try { parsed = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}",
      "const plugins = Array.isArray(parsed.plugin) ? parsed.plugin : [];",
      "if (!plugins.includes(process.argv[3])) plugins.push(process.argv[3]);",
      "fs.mkdirSync(path.dirname(file), { recursive: true });",
      "fs.writeFileSync(file, JSON.stringify({ ...parsed, plugin: plugins }, null, 2) + '\\n');"
    ].join("\n"));
    writeFileSync(path.join(fakeBin, "opencode"), "#!/bin/sh\nexec " + JSON.stringify(process.execPath) + " " + JSON.stringify(fakeJs) + ' "$@"\n', { mode: 0o755 });
    const env = {
      PATH: `${fakeBin}${path.delimiter}${process.env.PATH}`, HOME: home, XDG_CONFIG_HOME: path.join(home, ".config"), XDG_CACHE_HOME: cache,
      NO_UPDATE_NOTIFIER: "1", LITOPENCODE_NO_UPDATE_CHECK: "1", LITOPENCODE_NO_AUTO_UPDATE: "1", LITOPENCODE_NO_TERN: "1"
    };
    const run = (args, { input, extra = {} } = {}) => spawnSync(process.execPath, [bin, ...args], { cwd: project, env: { ...env, ...extra }, input, encoding: "utf8", timeout: 60_000 });
    const asked = { LITOPENCODE_EXTENSIONS_PROMPT: "1" };
    fn({ dir, home, root, clone, cache, cached, env, run, asked, target: (id) => path.join(root, "skills", id), backups: path.join(root, "extension-backups"), settings: () => JSON.parse(readFileSync(path.join(root, "litopencode.json"), "utf8")) });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const receipt = (folder) => existsSync(path.join(folder, ".litfamily-extension.json"));

// ------------------------------------------------------------ B: the terminal verbs

test("B yes: install shows the plan, asks Install now? [y/N] and a single y installs with no second command", () => {
  sandbox(({ run, asked, clone, target }) => {
    const result = run(["extensions", "install", "lit-docx", "--from", clone], { input: "y\n", extra: asked });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /would install/u, "the plan comes first");
    assert.match(result.stdout, /Install now\? \[y\/N\] /u);
    assert.doesNotMatch(result.stdout, /dry run|Run again with --yes/u, "the plan is not a dead end when it asks");
    assert.match(result.stdout, /lit-docx: installed from /u);
    assert.ok(receipt(target("lit-docx")));
    assert.ok(result.stdout.indexOf("would install") < result.stdout.indexOf("Install now?") && result.stdout.indexOf("Install now?") < result.stdout.indexOf("lit-docx: installed"));
  });
});

test("B yes: Y and yes count; the installed folder is named so the agent can read its SKILL.md", () => {
  sandbox(({ run, asked, clone, target }) => {
    for (const [answer, id] of [["Y\n", "lit-docx"], ["yes\n", "lit-pptx"]]) {
      const result = run(["extensions", "install", id, "--from", clone], { input: answer, extra: asked });
      assert.equal(result.status, 0, result.stderr);
      assert.ok(receipt(target(id)), answer);
      assert.ok(result.stdout.includes(path.join(target(id), "SKILL.md")), "names the installed SKILL.md");
    }
  });
});

test("B no: n, Enter, end of input and any other answer install nothing and exit 0", () => {
  sandbox(({ run, asked, clone, target }) => {
    for (const input of ["n\n", "\n", "", "maybe\n", "yy\n", "ye\n"]) {
      const result = run(["extensions", "install", "lit-docx", "--from", clone], { input, extra: asked });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Install now\? \[y\/N\] /u);
      assert.match(result.stdout, /Nothing was installed/u);
      assert.equal(existsSync(target("lit-docx")), false, JSON.stringify(input));
    }
  });
});

test("B non-TTY: without a terminal the plan is printed as before, nothing is asked and nothing is written", () => {
  sandbox(({ run, clone, target }) => {
    const result = run(["extensions", "install", "lit-docx", "--from", clone], { input: "y\n" });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /Install now/u);
    assert.match(result.stdout, /dry run/u);
    assert.match(result.stdout, /Run again with --yes to do it\./u);
    assert.equal(existsSync(target("lit-docx")), false);
  });
});

test("B --yes never waits: it installs although the piped answer is n", () => {
  sandbox(({ run, asked, clone, target }) => {
    const result = run(["extensions", "install", "lit-docx", "--from", clone, "--yes"], { input: "n\n", extra: asked });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /Install now/u);
    assert.ok(receipt(target("lit-docx")));
  });
});

test("B --dry-run never asks, even in a terminal, and writes nothing", () => {
  sandbox(({ run, asked, clone, target }) => {
    const result = run(["extensions", "install", "lit-docx", "--from", clone, "--dry-run"], { input: "y\n", extra: asked });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /Install now/u);
    assert.match(result.stdout, /would install/u);
    assert.equal(existsSync(target("lit-docx")), false);
  });
});

test("B --json never asks: list and check print JSON alone, and install --json stays a usage error", () => {
  sandbox(({ run, asked, clone, target }) => {
    for (const verb of ["list", "check"]) {
      const result = run(["extensions", verb, "--json"], { input: "y\n", extra: asked });
      assert.equal(result.status, 0, result.stderr);
      assert.doesNotMatch(result.stdout, /\[y\/N\]/u);
      assert.equal(JSON.parse(result.stdout).extensions.length, 17);
    }
    const install = run(["extensions", "install", "lit-docx", "--from", clone, "--json"], { input: "y\n", extra: asked });
    assert.equal(install.status, 2);
    assert.doesNotMatch(install.stdout, /\[y\/N\]/u);
    assert.equal(existsSync(target("lit-docx")), false);
  });
});

test("B CI: with CI set a real terminal is not asked (the hook is for tests; CI wins over a terminal)", () => {
  const tty = { isTTY: true };
  assert.equal(extensionsTerminal({}, tty, tty), true);
  assert.equal(extensionsTerminal({ CI: "1" }, tty, tty), false);
  assert.equal(extensionsTerminal({}, { isTTY: false }, tty), false);
  assert.equal(extensionsTerminal({}, tty, { isTTY: false }), false);
  assert.equal(extensionsTerminal({ LITOPENCODE_EXTENSIONS_PROMPT: "1" }, { isTTY: false }, { isTTY: false }), true);
  assert.equal(extensionsTerminal({ LITOPENCODE_EXTENSIONS_PROMPT: "0" }, tty, tty), false);
});

test("B failed install: a yes that hits an error shows the real error, exits 1 and installs nothing", () => {
  sandbox(({ run, asked, env, target }) => {
    // No cached shelf and no git on PATH: the fetch after the yes cannot work.
    const bare = path.join(path.dirname(env.XDG_CACHE_HOME), "bare-cache");
    const result = run(["extensions", "install", "lit-docx"], { input: "y\n", extra: { ...asked, XDG_CACHE_HOME: bare, PATH: path.dirname(process.execPath) } });
    assert.equal(result.status, 1);
    assert.match(result.stdout, /Install now\? \[y\/N\] /u);
    assert.match(result.stderr, /git is not installed|git clone failed/u);
    assert.match(result.stderr, /Nothing was installed/u);
    assert.doesNotMatch(result.stdout, /lit-docx: installed/u);
    assert.equal(existsSync(target("lit-docx")), false);
  });
});

test("B failed install: an error found before the plan asks nothing", () => {
  sandbox(({ run, asked, dir, target }) => {
    const empty = path.join(dir, "empty-clone");
    mkdirSync(path.join(empty, "variants", "litopencode"), { recursive: true });
    const result = run(["extensions", "install", "lit-docx", "--from", empty], { input: "y\n", extra: asked });
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stdout, /\[y\/N\]/u);
    assert.match(result.stderr, /Nothing was installed/u);
    assert.equal(existsSync(target("lit-docx")), false);
  });
});

test("B a same-name personal skill still stops the install; no yes adds --allow-shadow", () => {
  sandbox(({ run, asked, clone, home, target }) => {
    const personal = path.join(home, ".agents", "skills", "lit-docx");
    mkdirSync(personal, { recursive: true });
    writeFileSync(path.join(personal, "SKILL.md"), "---\nname: lit-docx\ndescription: mine\n---\n");
    const result = run(["extensions", "install", "lit-docx", "--from", clone], { input: "y\n", extra: asked });
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stdout, /\[y\/N\]/u);
    assert.match(result.stderr, /--allow-shadow/u);
    assert.equal(existsSync(target("lit-docx")), false);
    assert.equal(readFileSync(path.join(personal, "SKILL.md"), "utf8"), "---\nname: lit-docx\ndescription: mine\n---\n");
  });
});

test("B a folder in the way moves aside whole and the plan says so before the question", () => {
  sandbox(({ run, asked, clone, target, backups }) => {
    mkdirSync(target("lit-docx"), { recursive: true });
    writeFileSync(path.join(target("lit-docx"), "notes.md"), "mine\n");
    const result = run(["extensions", "install", "lit-docx", "--from", clone], { input: "y\n", extra: asked });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.indexOf("move ") !== -1 && result.stdout.indexOf("move ") < result.stdout.indexOf("Install now?"), "the move is announced first");
    const [stamp] = readdirSync(backups);
    assert.equal(readFileSync(path.join(backups, stamp, "lit-docx", "notes.md"), "utf8"), "mine\n");
  });
});

test("B update asks Update now? [y/N] and remove asks Remove now? [y/N], Enter is No for both", () => {
  sandbox(({ run, asked, clone, target, backups }) => {
    assert.equal(run(["extensions", "install", "lit-docx", "--from", clone, "--yes"]).status, 0);
    writeFileSync(path.join(clone, "variants", "litopencode", "lit-docx", "SKILL.md"), "---\nname: lit-docx\ndescription: newer\n---\n");

    const kept = run(["extensions", "update", "lit-docx", "--from", clone], { input: "\n", extra: asked });
    assert.match(kept.stdout, /Update now\? \[y\/N\] /u);
    assert.match(readFileSync(path.join(target("lit-docx"), "SKILL.md"), "utf8"), /Shelf copy/u, "Enter left the old copy");
    const updated = run(["extensions", "update", "lit-docx", "--from", clone], { input: "y\n", extra: asked });
    assert.equal(updated.status, 0, updated.stderr);
    assert.match(readFileSync(path.join(target("lit-docx"), "SKILL.md"), "utf8"), /newer/u);

    const stays = run(["extensions", "remove", "lit-docx"], { input: "\n", extra: asked });
    assert.match(stays.stdout, /Remove now\? \[y\/N\] /u);
    assert.ok(receipt(target("lit-docx")), "Enter kept it");
    const removed = run(["extensions", "remove", "lit-docx"], { input: "y\n", extra: asked });
    assert.equal(removed.status, 0, removed.stderr);
    assert.equal(existsSync(target("lit-docx")), false);
    assert.equal(readdirSync(backups).length, 2, "one backup from the update, one from the remove");
  });
});

test("B update with nothing to do and remove of a missing extension ask nothing", () => {
  sandbox(({ run, asked, clone }) => {
    assert.equal(run(["extensions", "install", "lit-docx", "--from", clone, "--yes"]).status, 0);
    const same = run(["extensions", "update", "lit-docx", "--from", clone], { input: "y\n", extra: asked });
    assert.doesNotMatch(same.stdout, /\[y\/N\]/u);
    const none = run(["extensions", "remove", "lit-pptx"], { input: "y\n", extra: asked });
    assert.doesNotMatch(none.stdout, /\[y\/N\]/u);
  });
});

// ------------------------------------------------------------ C: the end of install

const installArgs = (root, ...more) => ["install", "--root", root, ...installFlags, ...more];

test("C yes: the end of install offers the pack once and a single y installs every extension", () => {
  sandbox(({ run, asked, root, target }) => {
    const result = run(installArgs(root), { input: "y\n", extra: asked });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Install the LitFamily extension pack now\?/u);
    assert.match(result.stdout, /\[y\/N\] /u);
    for (const id of pack) assert.ok(receipt(target(id)), id);
    assert.match(result.stdout, /Extensions installed/u);
    assert.equal(existsSync(path.join(root, ".litopencode-extensions-notice")), false, "an answered offer leaves no relay for the next session");
  });
});

test("C Tern: the question comes after the pack, a y adds the list and uninstall takes it out", { skip: process.platform === "win32" ? "needs a POSIX shebang" : false }, () => {
  sandbox(({ run, asked, root, dir }) => {
    const bin = path.join(dir, "bin", "tern-stand-in");
    const plugins = path.join(dir, "plugins");
    mkdirSync(plugins);
    writeFileSync(bin, `#!/bin/sh\nexec '${process.execPath}' '${path.join(repo, "test", "fixtures", "fake-tern.mjs")}' "$@"\n`, { mode: 0o755 });
    const extra = { ...asked, LITOPENCODE_NO_TERN: "", LITOPENCODE_TERN_BIN: bin, FAKE_TERN_DIR: plugins, FAKE_TERN_LOG: path.join(dir, "tern.log") };
    const result = run(installArgs(root), { input: "n\ny\n", extra });
    assert.equal(result.status, 0, result.stderr);
    const pack = result.stdout.indexOf("Install the LitFamily extension pack now?");
    const list = result.stdout.indexOf("Add the LitOpenCode list to Tern's sidebar? [y/N] ");
    assert.ok(pack >= 0 && list > pack, result.stdout);
    assert.ok(existsSync(path.join(plugins, "litopencode", "plugin.toml")));
    const out = run(["uninstall", "--root", root], { extra });
    assert.match(out.stdout, /TERN_LIST: removed from /u);
    assert.equal(existsSync(path.join(plugins, "litopencode")), false);
  });
});

test("C question says what it adds, what is installed and from where, and that your own folders stay", () => {
  sandbox(({ run, asked, root }) => {
    const result = run(installArgs(root), { input: "\n", extra: asked });
    const out = result.stdout.replace(/\s+/gu, " ");
    assert.match(out, /17 skills \(decks, documents, sheets, figures, design, video covers and 3D scenes\)/u);
    assert.match(out, /rendering the 3D scenes needs Blender, which the pack does not install/iu);
    assert.match(out, /https:\/\/github\.com\/wjgoarxiv\/wjgoarxiv-skills/u);
    assert.match(out, /skills\b/u);
    assert.match(out, /your own same-name folders? stay/iu);
  });
});

test("C someone who has the ten and never said no is offered only the missing seven", () => {
  sandbox(({ run, asked, root, clone, target }) => {
    assert.equal(run(["extensions", "install", ...ids, "--from", clone, "--yes"]).status, 0);
    const result = run(installArgs(root), { input: "y\n", extra: asked });
    assert.equal(result.status, 0, result.stderr);
    const out = result.stdout.replace(/\s+/gu, " ");
    assert.match(out, /It adds 7 skills \(3D scenes\)/u);
    assert.doesNotMatch(out, /decks, documents/u);
    assert.match(out, /Extensions installed: 3d-director, 3d-build, 3d-lookdev, 3d-assets, 3d-web, 3d-review, 3d-plant\./u);
    for (const id of pack) assert.ok(receipt(target(id)), id);
  });
});

test("C someone who said No before is not asked about the 3D family either", () => {
  sandbox(({ run, asked, root, clone, target }) => {
    assert.equal(run(["extensions", "install", ...ids, "--from", clone, "--yes"]).status, 0);
    mkdirSync(root, { recursive: true });
    writeFileSync(path.join(root, "litopencode.json"), `${JSON.stringify({ extensionsOffer: "declined" })}\n`);
    const result = run(installArgs(root), { input: "y\n", extra: asked });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /\[y\/N\]|3D scenes/u);
    for (const id of threeD) assert.equal(receipt(target(id)), false, id);
  });
});

test("C the line for someone not asked names the 3D scenes and the one command", () => {
  sandbox(({ run, root }) => {
    const result = run(installArgs(root), { input: "y\n" });
    assert.match(result.stdout.replace(/\s+/gu, " "), /optional skills for decks, documents, sheets, figures, design, video covers and 3D scenes\. Add them: litopencode extensions install --all/u);
  });
});

test("C no: Enter skips, leaves one line on how to add it later and remembers the No", () => {
  sandbox(({ run, asked, root, target, settings }) => {
    const first = run(installArgs(root), { input: "\n", extra: asked });
    assert.equal(first.status, 0, first.stderr);
    for (const id of pack) assert.equal(receipt(target(id)), false, id);
    assert.match(first.stdout, /litopencode extensions install --all/u);
    assert.equal(settings().extensionsOffer, "declined");
    assert.equal(existsSync(path.join(root, ".litopencode-extensions-notice")), false, "a No is not relayed as a question next session");
  });
});

test("C a remembered No is not asked again: the next install or update stays quiet and installs nothing", async () => {
  // A second full install in one root takes over a minute, so this calls the offer step itself.
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), "litopencode-yesno-remember-")));
  try {
    const root = path.join(dir, "config");
    mkdirSync(root, { recursive: true });
    writeFileSync(path.join(root, "litopencode.json"), `${JSON.stringify({ extensionsOffer: "declined" })}\n`);
    let asked = 0;
    const io = { interactive: true, ask: async () => { asked += 1; return true; } };
    const outcome = await withProcessHome(dir, () => offerExtensionsPack({ root, env: {}, assumeYes: false, dryRun: false, io }));
    assert.equal(asked, 0);
    assert.deepEqual(outcome, { state: "none", lines: [] });
    // Without the saved No the same call asks exactly once.
    writeFileSync(path.join(root, "litopencode.json"), "{}\n");
    await withProcessHome(dir, () => offerExtensionsPack({ root, env: {}, assumeYes: false, dryRun: false, io: { interactive: true, ask: async () => { asked += 1; return false; } } }));
    assert.equal(asked, 1);
    assert.equal(JSON.parse(readFileSync(path.join(root, "litopencode.json"), "utf8")).extensionsOffer, "declined");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("C the product's --yes is not consent to the pack: one line, nothing asked, nothing installed", () => {
  sandbox(({ run, asked, root, target }) => {
    const result = run(installArgs(root, "--yes"), { input: "y\n", extra: asked });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /\[y\/N\]/u);
    assert.match(result.stdout, /litopencode extensions install --all/u);
    for (const id of pack) assert.equal(receipt(target(id)), false, id);
    assert.ok(existsSync(path.join(root, ".litopencode-extensions-notice")), "the next session relays it as a question for the agent");
  });
});

test("C non-interactive install prints one extensions line, asks nothing and installs nothing", () => {
  sandbox(({ run, root, target }) => {
    const result = run(installArgs(root), { input: "y\n" });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /\[y\/N\]/u);
    const lines = result.stdout.split("\n").filter((line) => /LitFamily extensions/u.test(line));
    assert.equal(lines.length, 1, result.stdout);
    assert.match(result.stdout, /litopencode extensions install --all/u);
    assert.doesNotMatch(result.stdout, /cp -R|mkdir -p ~/u, "the manual lines are no longer the first thing printed");
    for (const id of pack) assert.equal(receipt(target(id)), false, id);
  });
});

test("C dry run neither asks nor remembers", () => {
  sandbox(({ run, asked, root, target }) => {
    const result = run(installArgs(root, "--dry-run"), { input: "y\n", extra: asked });
    assert.doesNotMatch(result.stdout, /\[y\/N\]/u);
    for (const id of pack) assert.equal(receipt(target(id)), false, id);
    assert.equal(existsSync(path.join(root, "litopencode.json")), false);
  });
});

test("C failed offer: the real error is shown, nothing is reported installed and the install itself still succeeds", () => {
  // The shelf lacks lit-pptx, so the whole set stops before any copy.
  sandbox(({ run, asked, root, target, settings }) => {
    const result = run(installArgs(root), { input: "y\n", extra: asked });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout.replace(/\s+/gu, " "), /the shelf has no variants\/litopencode\/lit-pptx/u);
    assert.match(result.stdout, /Extensions not installed/u);
    assert.doesNotMatch(result.stdout, /Extensions installed/u);
    for (const id of pack) assert.equal(receipt(target(id)), false, id);
    assert.equal(settings().extensionsOffer, undefined, "a failure is not a No");
  }, { shelf: pack.filter((id) => id !== "lit-pptx") });
});

test("C a user's own same-name folder is left alone and the rest of the pack installs", () => {
  sandbox(({ run, asked, root, target }) => {
    mkdirSync(target("lit-docx"), { recursive: true });
    writeFileSync(path.join(target("lit-docx"), "SKILL.md"), "---\nname: lit-docx\ndescription: mine\n---\n");
    const result = run(installArgs(root), { input: "y\n", extra: asked });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(path.join(target("lit-docx"), "SKILL.md"), "utf8"), "---\nname: lit-docx\ndescription: mine\n---\n");
    assert.equal(receipt(target("lit-docx")), false);
    assert.ok(receipt(target("lit-pptx")));
    assert.match(result.stdout, /lit-docx/u);
    assert.match(result.stdout, /left (?:it )?alone|left as it is/iu);
  });
});

test("C with every extension installed there is nothing to offer", () => {
  sandbox(({ run, asked, root, clone }) => {
    assert.equal(run(["extensions", "install", "--all", "--from", clone, "--yes"]).status, 0);
    const result = run(installArgs(root), { input: "y\n", extra: asked });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /\[y\/N\]|LitFamily extensions/u);
  });
});

async function withProcessHome(dir, fn) {
  const keep = { HOME: process.env.HOME, XDG_CACHE_HOME: process.env.XDG_CACHE_HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME };
  Object.assign(process.env, { HOME: path.join(dir, "home"), XDG_CACHE_HOME: path.join(dir, "cache"), XDG_CONFIG_HOME: path.join(dir, "home", ".config") });
  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(keep)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("C update: a finished update at a terminal offers the pack once; y installs it, Enter is No and remembered, no terminal asks nothing", async () => {
  const done = async () => ({ status: "updated" });
  const deps = (io) => ({ currentVersion: "1.0.0", fetchLatestVersion: async () => "1.0.1", runUpdate: done, ...(io === undefined ? {} : { extensionsIo: io }) });
  const answer = (value, log) => ({ interactive: true, ask: async (shown, question) => { log.push([shown, question]); return value; } });
  for (const mode of ["yes", "no", "none"]) {
    const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), "litopencode-yesno-update-")));
    try {
      const home = path.join(dir, "home");
      mkdirSync(home, { recursive: true });
      const cached = path.join(dir, "cache", "litopencode", "extensions-src");
      mkdirSync(path.join(cached, ".git"), { recursive: true });
      for (const id of pack) {
        mkdirSync(path.join(cached, "variants", "litopencode", id), { recursive: true });
        writeFileSync(path.join(cached, "variants", "litopencode", id, "SKILL.md"), `---\nname: ${id}\ndescription: Shelf copy of ${id}.\n---\n`);
      }
      const root = path.join(home, ".config", "opencode");
      const { runUpdateCommand } = await import("../src/cli/update-uninstall.ts");
      const log = [];
      const result = await withProcessHome(dir, () => runUpdateCommand(["--root", root], deps(mode === "none" ? undefined : answer(mode === "yes", log))));
      assert.equal(result.exitCode, 0, result.stderr);
      assert.match(result.stdout, /^UPDATED: /u);
      const installed = pack.filter((id) => receipt(path.join(root, "skills", id)));
      if (mode === "yes") {
        assert.equal(log.length, 1);
        assert.match(log[0][1], /Install the LitFamily extension pack now\? \[y\/N\] $/u);
        assert.deepEqual(installed, pack);
        assert.match(result.stdout, /Extensions installed/u);
      } else if (mode === "no") {
        assert.equal(log.length, 1);
        assert.deepEqual(installed, []);
        assert.match(result.stdout, /litopencode extensions install --all/u);
        assert.equal(JSON.parse(readFileSync(path.join(root, "litopencode.json"), "utf8")).extensionsOffer, "declined");
      } else {
        assert.deepEqual(installed, []);
        assert.match(result.stdout, /litopencode extensions install --all/u, "one line, nothing asked");
        assert.equal(result.stdout.split("\n").length, 2);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

// ------------------------------------------------------------ a real terminal (pseudo-terminal)

function pty(env, argv, steps, { cols = 110, rows = 40 } = {}) {
  const result = spawnSync("python3", [path.join(repo, "test-support", "installed-tty.py")], {
    input: JSON.stringify({ argv: [process.execPath, bin, ...argv], cwd: env.HOME, env, steps, cols, rows }),
    encoding: "utf8", timeout: 100_000, maxBuffer: 16 * 1024 * 1024
  });
  assert.equal(result.status, 0, result.stderr);
  const run = JSON.parse(result.stdout);
  assert.equal(run.timedOut, false, run.output.slice(-2000));
  return { ...run, text: run.output.replace(/\u001b\[[0-9;?]*[A-Za-z]/gu, "").replace(/\r+\n/gu, "\n") };
}
// Install asks its output-style question first as a card; Enter keeps the current style.
const outputStyleCard = ["Output style[\\s\\S]*?Ctrl\\+C stop", "\r"];
// Then the auto-handoff dial; Enter keeps its value.
const handoffDialCard = ["Auto handoff[\\s\\S]*?Ctrl\\+C stop", "\r"];
const ptyEnv = (env) => ({ ...env, TERM: "xterm-256color", LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8", LITOPENCODE_HUD_GLYPHS: "square" });

test("PTY: one y at the terminal installs one extension and no second command is needed", { skip: skipPty, timeout: 200_000 }, () => {
  sandbox(({ env, clone, target }) => {
    const run = pty(ptyEnv(env), ["extensions", "install", "lit-pptx", "--from", clone], [["Install now\\? \\[y/N\\] ", "y\r"]]);
    assert.equal(run.exit, 0, run.text);
    assert.equal(run.stepsSent, 1);
    assert.match(run.text, /lit-pptx: installed from /u);
    assert.ok(receipt(target("lit-pptx")));
  });
});

test("PTY: Enter at the terminal is No", { skip: skipPty, timeout: 200_000 }, () => {
  sandbox(({ env, clone, target }) => {
    const run = pty(ptyEnv(env), ["extensions", "install", "lit-pptx", "--from", clone], [["Install now\\? \\[y/N\\] ", "\r"]]);
    assert.equal(run.exit, 0, run.text);
    assert.match(run.text, /Nothing was installed/u);
    assert.equal(existsSync(target("lit-pptx")), false);
  });
});

test("PTY: CI set means no question even at a terminal", { skip: skipPty, timeout: 200_000 }, () => {
  sandbox(({ env, clone, target }) => {
    const run = pty({ ...ptyEnv(env), CI: "1" }, ["extensions", "install", "lit-pptx", "--from", clone], []);
    assert.equal(run.exit, 0, run.text);
    assert.doesNotMatch(run.text, /\[y\/N\]/u);
    assert.match(run.text, /Run again with --yes/u);
    assert.equal(existsSync(target("lit-pptx")), false);
  });
});

test("PTY: the install cards end with one yes/no card for the pack and a y installs it", { skip: skipPty, timeout: 300_000 }, () => {
  sandbox(({ env, root, target }) => {
    const run = pty(ptyEnv(env), installArgs(root), [outputStyleCard, handoffDialCard, ["LitFamily extensions[\\s\\S]*?Ctrl\\+C stop", "y"]]);
    assert.equal(run.exit, 0, run.text);
    assert.equal(run.stepsSent, 3, run.text);
    assert.match(run.text, /LIT 3\/3/u, "the pack question is counted with the other cards");
    for (const id of pack) assert.ok(receipt(target(id)), id);
  });
});

test("PTY: the install cards' pack question answered with Enter is No and is remembered", { skip: skipPty, timeout: 300_000 }, () => {
  sandbox(({ env, root, target, settings }) => {
    const run = pty(ptyEnv(env), installArgs(root), [outputStyleCard, handoffDialCard, ["LitFamily extensions[\\s\\S]*?Ctrl\\+C stop", "\r"]]);
    assert.equal(run.exit, 0, run.text);
    assert.equal(receipt(target("lit-pptx")), false, "the pointer stays; no extension was copied");
    assert.equal(settings().extensionsOffer, "declined");
  });
});
