import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { litRouteReferenceLine, litRouteReferencePath } from "../src/activation-prompt-utils.ts";
import { ensureCommandAliases } from "../src/cli/command-aliases.ts";
import { createCommandActivationHook } from "../src/commands.ts";
import { answerConsent, proposeGoal } from "../src/goal-pipeline.ts";
import { createRuntimePaths } from "../src/state.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { createFakeV2Context, until } from "../test-support/opencode-v2-fake.mjs";

// The command files outlive the copy of the package that wrote them: an update installs from a folder it
// removes afterwards, and npm may clear its npx cache. So no file names a path inside that copy, and the running
// plugin, which knows its own place, names the reference for the turn.
const loopCommands = ["lit", "lit-loop", "lit-work", "litwork"];
const packageRoot = path.dirname(path.dirname(litRouteReferencePath));

async function withInstalledFiles(fn) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-route-path-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
  const configRoot = path.join(dir, "xdg", "opencode");
  await fs.mkdir(configRoot, { recursive: true });
  await ensureCommandAliases(configRoot);
  // OpenCode sends what stands below the frontmatter, then what the user typed.
  const body = async (id) => (await fs.readFile(path.join(configRoot, "command", `${id}.md`), "utf8")).replace(/^---\n[\s\S]*?\n---\n/u, "").trim();
  try {
    await fn({ dir, configRoot, body });
  } finally {
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    await fs.rm(dir, { recursive: true, force: true });
  }
}

// What an update up to 1.1.30 left behind: the same text with a path into the removed folder.
function fromRemovedCopy(text) {
  const old = text.replace(/(a workflow or a subagent lane, read ).*?\. It holds/u, '$1"/home/me/.litopencode/.auto-update-stage-1/node_modules/@litfamily/litopencode/references/lit-route.md". It holds');
  assert.ok(old.includes(".auto-update-stage-1"));
  return old;
}

function arm(dir) {
  const plan = "# P\n\ngoal: native\n\n## TODOs\n\n- [ ] 1. a — Action: a; Output: b; Verification: c\n\n## Done when\n\n- check: `npm test`\n";
  mkdirSync(path.join(dir, "plans"), { recursive: true });
  writeFileSync(path.join(dir, "plans", "p.md"), plan);
  proposeGoal({ projectRoot: dir, plan: "plans/p.md", planText: plan, sessionID: "ses_root" });
  answerConsent(dir, "ses_root", "yes", false, Date.now(), undefined, () => ({ status: 1, signal: null, error: undefined }));
}

async function onOpenCode2(dir, text, check) {
  const fake = createFakeV2Context({ directory: dir, sessions: { ses_root: { id: "ses_root", agent: "build" } } });
  const cleanup = await setupLitOpenCodeServer(fake.context);
  try {
    await fake.run("session", "prompt", { sessionID: "ses_root", messageID: "m1", prompt: { text }, delivery: "queue" });
    const event = await fake.run("session", "context", { sessionID: "ses_root", agent: "build", model: { providerID: "openai", id: "gpt-test" }, system: [], messages: [], options: {}, tools: {} });
    await check(fake, event.system.map((entry) => entry.text ?? entry).join("\n"));
  } finally {
    await cleanup();
  }
}

test("no installed command file names a path inside the copy of the package that wrote it", async () => {
  await withInstalledFiles(async ({ configRoot }) => {
    for (const name of await fs.readdir(path.join(configRoot, "command"))) {
      const content = await fs.readFile(path.join(configRoot, "command", name), "utf8");
      assert.equal(content.includes(packageRoot), false, name);
    }
  });
});

test("OpenCode 1: the command names the reference of the running package", async () => {
  await withInstalledFiles(async ({ dir, configRoot, body }) => {
    const hook = createCommandActivationHook(dir, { commandAliasRoot: configRoot });
    for (const id of loopCommands) {
      const output = { parts: [{ type: "text", text: await body(id) }] };
      await hook({ command: id, sessionID: "ses_root", arguments: "" }, output);
      const texts = output.parts.map((part) => part.text).join("\n");
      assert.ok(texts.includes(litRouteReferenceLine), id);
    }
  });
});

test("OpenCode 2: an installed command file names the reference of the running package for its turn", async () => {
  await withInstalledFiles(async ({ dir, body }) => {
    for (const id of loopCommands) {
      await onOpenCode2(dir, `${await body(id)}\n\ntidy the logger`, async (_fake, system) => {
        assert.ok(system.includes(litRouteReferenceLine), id);
      });
    }
    await onOpenCode2(dir, `${await body("lit-now")}`, async (_fake, system) => {
      assert.equal(system.includes(litRouteReferenceLine), false, "a command without the line gets none");
    });
  });
});

test("OpenCode 2: the goal question after a command file names the task, never the text of the command", async () => {
  await withInstalledFiles(async ({ dir, body }) => {
    for (const id of loopCommands) {
      const current = await body(id);
      for (const [name, text] of [["current", current], ["old", fromRemovedCopy(current)]]) {
        const asked = async (typed) => {
          const project = await fs.mkdtemp(path.join(dir, `${id}-${name}-`));
          await fs.writeFile(path.join(project, "package.json"), JSON.stringify({ scripts: { test: "node --test" } }));
          await onOpenCode2(project, `${text}${typed}`, async () => undefined);
          const raw = await fs.readFile(createRuntimePaths(project).noticesFile, "utf8").catch(() => "");
          return raw.split("\n").filter(Boolean).map((line) => JSON.parse(line).message.split("\n")[0]);
        };
        assert.match((await asked("\n\ntidy the logger"))[0] ?? "", /this is done: tidy the logger \[/u, `${id}, ${name}`);
        assert.deepEqual(await asked(""), [], `${id}, ${name}: no task, no question`);
      }
    }
  });
});

test("OpenCode 2: a command file is known whatever copy of the package wrote it", async () => {
  await withInstalledFiles(async ({ dir, body }) => {
    const current = await body("lit-loop");
    for (const [name, text] of [["current", current], ["old", fromRemovedCopy(current)]]) {
      const project = path.join(dir, name);
      arm(project);
      await onOpenCode2(project, `${text}\n\ntidy the logger`, async (fake, system) => {
        await until(() => fake.goals.has("ses_root"));
        assert.ok(system.includes(litRouteReferenceLine), name);
      });
    }
  });
});
