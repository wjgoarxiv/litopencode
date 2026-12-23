import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createLitOpenCodePlugin } from "../src/server.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { extensionsNoticeLines, pendingExtensionsNoticeName, previousVersionLeftovers, writePendingExtensionsNotice } from "../src/extensions-notice.ts";
import { packageVersion, runCli } from "../test-support/cli-fixture.ts";
import { createFakeV2Context } from "../test-support/opencode-v2-fake.mjs";

// The nine file-making skills are LitFamily extensions now. The installer says so as it runs, and the first
// session after it relays the same notice once. Machine-readable output never carries it.
test("the notice is one line that names the pack and the one command, not the four manual lines", () => {
  const lines = extensionsNoticeLines();
  const text = lines.join("\n");
  assert.equal(text.replace(/\s+/gu, " "), "LitFamily extensions: optional skills for decks, documents, sheets, figures, design, video covers and 3D scenes. Add them: litopencode extensions install --all");
  assert.doesNotMatch(text, /\brm\b|cp -R|mkdir -p|printf/u);
  for (const line of lines) assert.ok(line.length <= 80, `${line.length}: ${line}`);
});

async function withHome(fn) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-extensions-")));
  const previous = { XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME, XDG_CACHE_HOME: process.env.XDG_CACHE_HOME };
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg-config");
  process.env.XDG_CACHE_HOME = path.join(dir, "xdg-cache");
  try {
    await fn(dir, {
      ...process.env,
      HOME: path.join(dir, "home"),
      XDG_CONFIG_HOME: path.join(dir, "xdg-config"),
      XDG_CACHE_HOME: path.join(dir, "xdg-cache")
    });
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("install tells the user about the LitFamily extensions and leaves the notice for the first session", async () => {
  await withHome(async (dir, env) => {
    const root = path.join(dir, "config");
    const result = runCli(["install", "--root", root], { env });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /LitFamily extensions/u);
    assert.match(result.stdout.replace(/\s+/gu, " "), /optional skills for decks, documents, sheets, figures, design, video covers and 3D scenes\. Add them: litopencode extensions install --all/u);
    assert.doesNotMatch(result.stdout, /cp -R|mkdir -p ~|git clone/u, "no command list is printed first");
    assert.doesNotMatch(result.stdout, /left these behind/u, "a fresh install has nothing to clean up");
    assert.doesNotMatch(result.stdout, /\u001b\[/u, "a non-TTY run stays plain");
    const pending = await fs.readFile(path.join(root, pendingExtensionsNoticeName), "utf8");
    assert.match(pending, /LitFamily extensions/u);
    assert.match(pending.replace(/\s+/gu, " "), /litopencode extensions install --all/u);
  });
});

test("an update names the caches the previous version left behind, by exact path", async () => {
  await withHome(async (dir, env) => {
    const root = path.join(dir, "config");
    const motion = path.join(env.XDG_CACHE_HOME, "litopencode", "motion-runtime");
    const office = path.join(env.XDG_CACHE_HOME, "litopencode", "office");
    const oldPlugin = path.join(env.XDG_CACHE_HOME, "opencode", "packages", "@litfamily", "litopencode@1.0.43");
    const currentPlugin = path.join(env.XDG_CACHE_HOME, "opencode", "packages", "@litfamily", `litopencode@${packageVersion}`);
    for (const directory of [motion, office, oldPlugin, currentPlugin]) await fs.mkdir(directory, { recursive: true });
    const result = runCli(["install", "--root", root], { env });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /left these behind/u);
    for (const leftover of [motion, office, oldPlugin]) assert.ok(result.stdout.includes(leftover), leftover);
    assert.ok(!result.stdout.includes(currentPlugin), "the version just installed is not a leftover");
    assert.match(result.stdout, /you can delete them/u);
    const pending = await fs.readFile(path.join(root, pendingExtensionsNoticeName), "utf8");
    assert.ok(pending.includes(motion));
  });
});

test("many old plugin folders are named as one pattern, oldest to newest by version", async () => {
  await withHome(async (dir, env) => {
    const packages = path.join(env.XDG_CACHE_HOME, "opencode", "packages", "@litfamily");
    for (const version of ["1.0.9", "1.0.38", "1.0.43", packageVersion]) await fs.mkdir(path.join(packages, `litopencode@${version}`), { recursive: true });
    assert.deepEqual(await previousVersionLeftovers(packageVersion, env), [`${packages}/litopencode@<version>\n    (3 old versions, 1.0.9 to 1.0.43)`]);
  });
});

test("the dry run is pure JSON: no notice text and no pending notice file", async () => {
  await withHome(async (dir, env) => {
    const root = path.join(dir, "config");
    const result = runCli(["install", "--root", root, "--dry-run"], { env });
    assert.equal(result.status, 0, result.stderr);
    JSON.parse(result.stdout);
    assert.doesNotMatch(result.stdout, /LitFamily extensions/u);
    await assert.rejects(fs.lstat(path.join(root, pendingExtensionsNoticeName)), { code: "ENOENT" });
    const doctor = runCli(["doctor", "--root", root, "--json"], { env });
    assert.doesNotMatch(doctor.stdout, /LitFamily extensions/u);
  });
});

test("v1 chat: the first root session after an install relays the notice once; a child session leaves it", async () => {
  await withHome(async (dir) => {
    const project = path.join(dir, "project");
    await fs.mkdir(project, { recursive: true });
    const configRoot = path.join(process.env.XDG_CONFIG_HOME, "opencode");
    await fs.mkdir(configRoot, { recursive: true });
    await writePendingExtensionsNotice(configRoot, extensionsNoticeLines().join("\n"));
    const sessions = { ses_root: {}, ses_child: { parentID: "ses_root" }, ses_next: {} };
    const client = { session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id, ...sessions[requestPath.id] } }) } };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: project, worktree: project, client });
    const send = async (sessionID, text, id) => {
      const output = { message: { id, sessionID, role: "user" }, parts: [{ id: `p_${id}`, sessionID, messageID: id, type: "text", text }] };
      await hooks["chat.message"]({ sessionID, messageID: id, agent: "build" }, output);
      return output.parts.slice(1).filter((part) => !part.id.startsWith("prt_litopencode_suggestion_"));
    };
    try {
      assert.doesNotMatch((await send("ses_child", "hello", "m1")).map((part) => part.text).join("\n"), /LitFamily extensions/u);
      const first = await send("ses_root", "hello", "m2");
      const notice = first.find((part) => /LitFamily extensions/u.test(part.text));
      assert.ok(notice, "the first root turn carries the notice");
      assert.equal(notice.synthetic, true, "the notice is not shown as the user's own words");
      assert.match(notice.text, /once/u);
      assert.equal(first.length, 1, "the skill names in the notice start no workflow of their own");
      assert.doesNotMatch((await send("ses_root", "again", "m3")).map((part) => part.text).join("\n"), /LitFamily extensions/u);
      assert.doesNotMatch((await send("ses_next", "new session", "m4")).map((part) => part.text).join("\n"), /LitFamily extensions/u);
      await assert.rejects(fs.lstat(path.join(configRoot, pendingExtensionsNoticeName)), { code: "ENOENT" });
    } finally {
      await hooks.dispose();
    }
  });
});

test("v2 prompt: the first root prompt after an install carries the notice into the request once", async () => {
  await withHome(async (dir) => {
    const project = path.join(dir, "project");
    await fs.mkdir(project, { recursive: true });
    const configRoot = path.join(process.env.XDG_CONFIG_HOME, "opencode");
    await fs.mkdir(configRoot, { recursive: true });
    await writePendingExtensionsNotice(configRoot, "LitFamily extensions\nLitOpenCode's core is complete and works on its own.");
    const sessions = { ses_root: { id: "ses_root", agent: "build" } };
    const fake = createFakeV2Context({ directory: project, sessions });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    const prompt = (sessionID, text, messageID) => fake.run("session", "prompt", { sessionID, messageID, prompt: { text }, delivery: "queue" });
    const system = async (sessionID) => (await fake.run("session", "context", { sessionID, agent: "build", model: { providerID: "openai", id: "gpt-test" }, system: [], messages: [], options: {}, tools: {} })).system.map((part) => part.text).join("\n");
    try {
      await prompt("ses_root", "hello", "v1");
      assert.match(await system("ses_root"), /LitFamily extensions/u);
      await prompt("ses_root", "again", "v2");
      assert.doesNotMatch(await system("ses_root"), /LitFamily extensions/u);
    } finally {
      await cleanup();
    }
  });
});
