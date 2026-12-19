import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createCommandActivationHook, findLitOpenCodeCommand } from "../src/commands.ts";
import { parsePlanSaveArgument, persistApprovedPlan, resolveLatestDurablePlan } from "../src/durable-plan.ts";
import { pluginModule } from "../src/index.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { createFakeV2Context } from "../test-support/opencode-v2-fake.mjs";

// `/start-work save-plan <JSON>` accepts what is clearly fine and names what is wrong otherwise, the same way
// through the OpenCode 1 command hook and the OpenCode 2 prompt hook.

const plan = "# Fix add\n\n## TODOs\n\n- [ ] 1. Fix add — Action: a; Output: b; Verification: c\n- [ ] 2. Fix sub — Action: a; Output: b; Verification: c\n";
const ticked = plan.replace("- [ ] 1.", "- [x] 1.");
const edited = `${plan}\nOne more line.\n`;
const request = (overrides = {}) => ({ slug: "fix-add", markdown: plan, approved: true, ...overrides });
const argument = (overrides) => `save-plan ${JSON.stringify(request(overrides))}`;
const plansOf = (dir) => path.join(dir, ".litopencode", "plans");
const fileOf = (dir) => path.join(plansOf(dir), "fix-add.md");

async function withDir(fn) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-save-again-")));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

function replies(value) {
  if (typeof value === "string") return /^(?:BLOCKED:|Saved durable plan|Durable plan already persisted)/u.test(value) ? [value] : [];
  return typeof value === "object" && value !== null ? Object.values(value).flatMap(replies) : [];
}

async function openCode1(dir, fn) {
  const hook = createCommandActivationHook(dir);
  await fn(async (args) => {
    const output = { parts: [] };
    await hook({ command: "/start-work", sessionID: "ses_root", arguments: args }, output);
    assert.equal(output.parts.length, 1);
    const { text, metadata } = output.parts[0];
    assert.equal(metadata.litopencode.operation, "save-plan");
    assert.equal(metadata.litopencode.authorityGranted, false);
    assert.equal(metadata.litopencode.blocked === true, text.startsWith("BLOCKED:"));
    return text;
  });
}

async function openCode2(dir, fn) {
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
  const fake = createFakeV2Context({ directory: dir, sessions: { ses_root: { id: "ses_root", agent: "lit-plan" } } });
  const cleanup = await setupLitOpenCodeServer(fake.context);
  try {
    await fn(async (args) => {
      const text = `${findLitOpenCodeCommand("start-work").activationText}\n\n${args}`;
      await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m1", prompt: { text }, delivery: "queue" });
      const event = await fake.run("session", "context", { sessionID: "ses_root", agent: "lit-plan", model: { providerID: "openai", id: "gpt-test" }, system: [], messages: [], options: {}, tools: {} });
      const found = replies(event);
      assert.equal(found.length, 1, JSON.stringify(found));
      return found[0];
    });
  } finally {
    await cleanup();
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
  }
}

function onBothHosts(name, fn) {
  for (const [host, run] of [["OpenCode 1", openCode1], ["OpenCode 2", openCode2]]) {
    test(`${host}: ${name}`, () => withDir((dir) => run(dir, (save) => fn(dir, save))));
  }
}

const keptCopies = async (dir) => (await fs.readdir(plansOf(dir))).filter((name) => name !== "fix-add.md").sort();

onBothHosts("an edited plan saves again with no revision, an identical repeat is a replay, an explicit old revision is stale", async (dir, save) => {
  assert.match(await save(argument()), /^Saved durable plan: \.litopencode\/plans\/fix-add\.md/u);
  assert.match(await save(argument()), /^Durable plan already persisted/u);
  assert.match(await save(argument({ markdown: edited })), /^Saved durable plan/u);
  const latest = await resolveLatestDurablePlan(dir);
  assert.equal(latest.revision, 2);
  assert.equal(latest.text, edited);
  assert.deepEqual(await keptCopies(dir), [], "an untouched saved plan needs no copy");
  const stale = await save(argument({ revision: 2 }));
  assert.match(stale, /^BLOCKED: .*revision 2/u);
  assert.match(stale, /Leave `revision` out/u);
  assert.equal((await resolveLatestDurablePlan(dir)).text, edited);
});

onBothHosts("the same plan after a ticked row keeps the ticks and reports it as already saved", async (dir, save) => {
  await save(argument());
  await fs.writeFile(fileOf(dir), (await fs.readFile(fileOf(dir), "utf8")).replace("- [ ] 1.", "- [x] 1."));
  for (let round = 0; round < 2; round += 1) {
    assert.match(await save(argument()), /^Durable plan already persisted: .*Its ticked rows are kept\./u);
    const latest = await resolveLatestDurablePlan(dir);
    assert.equal(latest?.text, ticked);
    assert.equal(latest.revision, 1);
  }
  assert.deepEqual(await keptCopies(dir), []);
  // A changed plan sets the ticked file aside, also when the header was refreshed around the ticks.
  const reply = await save(argument({ markdown: edited }));
  assert.match(reply, /^Saved durable plan/u);
  assert.match(reply, /\.litopencode\/plans\/fix-add\.md\.old-1/u);
  assert.match(await fs.readFile(`${fileOf(dir)}.old-1`, "utf8"), /- \[x\] 1\./u);
  assert.equal((await resolveLatestDurablePlan(dir)).revision, 2);
});

onBothHosts("an edited or plain file is kept aside and never overwrites an earlier copy", async (dir, save) => {
  await fs.mkdir(plansOf(dir), { recursive: true });
  await fs.writeFile(fileOf(dir), "# My own notes\n\n- [ ] 1. mine\n");
  assert.match(await save(argument()), /kept at \.litopencode\/plans\/fix-add\.md\.old-1/u);
  await fs.appendFile(fileOf(dir), "\nA note by hand.\n");
  assert.match(await save(argument({ markdown: edited })), /kept at \.litopencode\/plans\/fix-add\.md\.old-2/u);
  assert.equal(await fs.readFile(`${fileOf(dir)}.old-1`, "utf8"), "# My own notes\n\n- [ ] 1. mine\n");
  assert.match(await fs.readFile(`${fileOf(dir)}.old-2`, "utf8"), /A note by hand\./u);
  assert.deepEqual(await keptCopies(dir), ["fix-add.md.old-1", "fix-add.md.old-2"]);
  assert.equal((await resolveLatestDurablePlan(dir)).text, edited);
});

onBothHosts("a plain file with the same plan becomes the approved one", async (dir, save) => {
  await fs.mkdir(plansOf(dir), { recursive: true });
  await fs.writeFile(fileOf(dir), ticked);
  assert.match(await save(argument()), /^Durable plan already persisted/u);
  assert.equal((await resolveLatestDurablePlan(dir))?.text, ticked);
  assert.deepEqual(await keptCopies(dir), []);
});

onBothHosts("a link or a folder in the plan's place is refused and left alone", async (dir, save) => {
  await fs.mkdir(plansOf(dir), { recursive: true });
  const target = path.join(dir, "elsewhere.md");
  await fs.writeFile(target, plan);
  await fs.symlink(target, fileOf(dir));
  assert.match(await save(argument()), /^BLOCKED: .*fix-add\.md is a link or not a regular file/u);
  assert.equal(await fs.readFile(target, "utf8"), plan);
  await fs.rm(fileOf(dir));
  await fs.mkdir(fileOf(dir));
  assert.match(await save(argument()), /^BLOCKED: .*fix-add\.md is a link or not a regular file/u);
  assert.deepEqual(await keptCopies(dir), []);
});

const json = JSON.stringify(request());
const rawJson = json.replaceAll("\\n", "\n");
const accepted = [
  ["raw newlines", rawJson],
  ["a json fence", `\`\`\`json\n${json}\n\`\`\``],
  ["a fence with raw newlines", `\`\`\`\n${rawJson}\n\`\`\``],
  ["single quotes", `'${json}'`],
  ["double quotes", `"${json}"`],
  ["an escaped JSON string", JSON.stringify(json)],
  ["a title as slug", JSON.stringify(request({ slug: "Fix Add" }))]
];

onBothHosts("fenced, quoted and raw-newline JSON and a title slug all save the same plan", async (dir, save) => {
  for (const [name, text] of accepted) {
    await fs.rm(plansOf(dir), { recursive: true, force: true });
    assert.match(await save(`save-plan ${text}`), /^Saved durable plan: \.litopencode\/plans\/fix-add\.md/u, name);
    assert.equal((await resolveLatestDurablePlan(dir)).text, plan, name);
  }
});

const secret = "sk-live-0123456789abcdef0123456789";
const refused = [
  ["nothing given", "save-plan", /no plan was given/iu],
  ["not JSON", `save-plan ${secret}`, /not a JSON object/u],
  ["truncated", `save-plan ${JSON.stringify(request({ markdown: `# ${secret}` })).slice(0, -8)}`, /cut off/u],
  ["bad escape", `save-plan {"slug":"fix-add","approved":true,"markdown":"# ${secret} \\q"}`, /not valid JSON/u],
  ["backslash before a raw newline", 'save-plan {"slug":"fix-add","approved":true,"markdown":"# a \\\nb"}', /not valid JSON/u],
  ["no approval", `save-plan ${JSON.stringify({ slug: "fix-add", markdown: `# ${secret}` })}`, /"approved": true/u],
  ["several fields missing", "save-plan {}", /"approved": true.*`slug`.*`markdown`/su],
  ["approval as text", argument({ approved: "true" }), /"approved": true/u],
  ["path slug", argument({ slug: "../escape" }), /`slug`/u],
  ["empty plan", argument({ markdown: "  " }), /`markdown`/u],
  ["bad revision", argument({ revision: 0 }), /`revision`/u],
  ["expired", argument({ expiresAt: "2000-01-01T00:00:00.000Z" }), /`expiresAt`/u],
  ["large plan", argument({ markdown: "x".repeat(257 * 1024) }), /256 KB/u],
  ["large argument", argument({ markdown: "x".repeat(513 * 1024) }), /512 KB/u]
];

onBothHosts("every refusal names its reason, offers the plan file and echoes nothing", async (dir, save) => {
  for (const [name, text, reason] of refused) {
    const reply = await save(text);
    assert.match(reply, /^BLOCKED: the approved plan was not saved\. /u, name);
    assert.match(reply, reason, name);
    assert.match(reply, /`\/start-work <plan file>`/u, name);
    assert.ok(!reply.includes(secret) && reply.length < 600, `${name}: ${reply}`);
  }
  await assert.rejects(fs.access(plansOf(dir)));
});

onBothHosts("a held lock, a file in the way and a folder it may not write are named as such", async (dir, save) => {
  await fs.mkdir(`${fileOf(dir)}.lock`, { recursive: true });
  assert.match(await save(argument()), /^BLOCKED: .*another save .*fix-add\.md\.lock.*Wait/isu);
  await fs.rm(plansOf(dir), { recursive: true });
  await fs.writeFile(plansOf(dir), "a file");
  assert.match(await save(argument()), /^BLOCKED: .*\((?:EEXIST|ENOTDIR)\)/su);
  await fs.rm(plansOf(dir));
  await fs.mkdir(plansOf(dir));
  if (process.platform === "win32" || process.getuid?.() === 0) return;
  await fs.chmod(plansOf(dir), 0o500);
  try {
    assert.match(await save(argument()), /^BLOCKED: .*permission.*\(EACCES\)/su);
  } finally {
    await fs.chmod(plansOf(dir), 0o700);
  }
});

test("a full disk is named and the earlier plan stays in place", async (t) => {
  await withDir((dir) => openCode1(dir, async (save) => {
    await save(argument());
    const write = fs.writeFile;
    t.mock.method(fs, "writeFile", (file, ...rest) => String(file).endsWith(".tmp")
      ? Promise.reject(Object.assign(new Error("ENOSPC: no space left on device"), { code: "ENOSPC" }))
      : write(file, ...rest));
    assert.match(await save(argument({ markdown: edited })), /^BLOCKED: .*disk is full.*\(ENOSPC\)/su);
    t.mock.restoreAll();
    assert.equal((await resolveLatestDurablePlan(dir)).text, plan);
  }));
});

test("the functions: a request with no revision takes the next one; titles give distinct safe slugs", async () => {
  await withDir(async (dir) => {
    assert.equal((await persistApprovedPlan(dir, parsePlanSaveArgument(argument({ revision: 4 })))).revision, 4);
    const next = await persistApprovedPlan(dir, parsePlanSaveArgument(argument({ markdown: edited })));
    assert.equal(next.revision, 5);
    assert.equal(next.replayed, false);
    await assert.rejects(persistApprovedPlan(dir, parsePlanSaveArgument(argument({ revision: 5 }))), /revision 5/u);
  });
  const slug = (value) => parsePlanSaveArgument(argument({ slug: value }))?.slug;
  assert.equal(slug("fix-add"), "fix-add");
  assert.equal(slug(" Fix: Add (v2)! "), "fix-add-v2");
  assert.equal(slug("fix-add.md"), "fix-add");
  assert.equal(slug("Café menu"), "cafe-menu");
  for (const value of ["README 수정", "README 추가", "할 일 정리", "Long title ".repeat(12)]) assert.match(slug(value), /^[a-z0-9]+(?:-[a-z0-9]+)*$/u, value);
  assert.notEqual(slug("README 수정"), slug("README 추가"), "two titles never share a file because letters were dropped");
  assert.ok(slug("Long title ".repeat(12)).length <= 64);
  for (const value of ["../escape", "a/b", "a\\b", "..", "!!!", ""]) assert.equal(slug(value), undefined, value);
});

test("OpenCode 1: a refusal and a kept copy ride the command's chat turn", async () => {
  await withDir(async (dir) => {
    const client = { session: { get: async ({ path: at }) => ({ data: { id: at.id } }) } };
    const hooks = await pluginModule.server({ directory: dir, worktree: dir, project: {}, client, experimental_workspace: { register() {} }, serverUrl: new URL("http://localhost:4096"), $: {} });
    const turn = async (args) => {
      await hooks["command.execute.before"]({ command: "start-work", sessionID: "ses_w", arguments: args }, { parts: [] });
      const output = { message: { id: "msg_u" }, parts: [{ type: "text", text: `${findLitOpenCodeCommand("start-work").activationText}\n\n${args}` }] };
      await hooks["chat.message"]({ sessionID: "ses_w", messageID: "msg_u", agent: "lit-loop" }, output);
      return output.parts.find((part) => part.metadata?.litopencode?.operation === "save-plan")?.text;
    };
    try {
      assert.match(await turn("save-plan"), /^BLOCKED: .*No plan was given/u);
      await fs.mkdir(plansOf(dir), { recursive: true });
      await fs.writeFile(fileOf(dir), "# Mine\n");
      assert.match(await turn(`save-plan '${rawJson}'`), /^Saved durable plan: .*fix-add\.md\.old-1/u);
    } finally {
      await hooks.dispose();
    }
  });
});

test("OpenCode 2: the typed /start-work save-plan text takes raw newlines and saves again", async () => {
  await withDir(async (dir) => {
    const previous = process.env.XDG_CONFIG_HOME;
    process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
    const fake = createFakeV2Context({ directory: dir, sessions: { ses_root: { id: "ses_root", agent: "lit-plan" } } });
    const cleanup = await setupLitOpenCodeServer(fake.context);
    try {
      for (const markdown of [plan, edited]) {
        const text = `/start-work ${argument({ markdown }).replaceAll("\\n", "\n")}`;
        const admitted = await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m1", prompt: { text }, delivery: "queue" });
        assert.equal(admitted.metadata?.litopencode?.operation, "save-plan");
        assert.equal((await resolveLatestDurablePlan(dir)).text, markdown);
      }
    } finally {
      await cleanup();
      if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
      else process.env.XDG_CONFIG_HOME = previous;
    }
  });
});
