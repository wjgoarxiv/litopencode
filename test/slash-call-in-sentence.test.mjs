// A lit command named inside a sentence is no command for the host, which reads one only at the start. There a typed
// `lit` keeps working, and a closing `lit` runs the named skill. The home is a temp folder: rule discovery reads it.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createActivationMemory } from "../src/activation-reentry.ts";
import { detectChatActivationMode, promptForChatActivationMode } from "../src/activation-routing.ts";
import { createChatMessageActivationHook } from "../src/activation.ts";
import { litOpenCodeCommands } from "../src/commands.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { pinAsk } from "../test-support/ask-config-home.mjs";
import { createFakeV2Context } from "../test-support/opencode-v2-fake.mjs";

const long = "# 다음 해야 할 것 모음\n\n## 1. README\n- 조사하자. /litresearch\n- 그리고 crucible 하자.\n\n=====\n\nlit lit lit";

// The prompt and the route it takes in both hosts.
const lit = [
  ["조사하자 /litresearch 하고 lit", "lit-research"],
  ["고치자. /lit-team 이용해서 해줘 lit", "lit-team"],
  ["write it down with /lit-plan, lit", "lit-plan"],
  ["refactor the parser with /lit-team lit", "lit-team"],
  ["lit /lit-plan the login change", "lit-plan"],
  [long, "lit-research"]
];
const quoted = [
  "why does `/lit-team` not work?",
  'why does "/lit-team" not work?',
  "```\n/lit-team fix it lit\n```\nwhat is this?",
  "why does /lit-team not work?"
];

async function withHome(fn) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-slash-call-")));
  const previous = { HOME: process.env.HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME };
  process.env.HOME = path.join(dir, "home");
  process.env.XDG_CONFIG_HOME = pinAsk(path.join(dir, "xdg"));
  const project = path.join(dir, "project");
  fs.mkdirSync(project);
  try {
    await fn(project);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("a lit command named in the sentence no longer switches a typed lit off, and a closing lit runs the named skill", () => {
  for (const [prompt, mode] of lit) assert.equal(detectChatActivationMode(prompt), mode, prompt);
  // A `lit` with its own words keeps its own route.
  assert.equal(detectChatActivationMode("lit plan how /lit-team should split this"), "lit-plan");
  assert.equal(detectChatActivationMode("lit explain why /lit-team is slow"), "lit-loop");
  // Hangul joined to the name makes it no command for the host.
  assert.equal(detectChatActivationMode("/litresearch로 조사해줘 lit"), "lit-research");
  // A quoted part before the call does not put the call at the start.
  assert.equal(detectChatActivationMode("`a.ts` /lit-team fix it lit"), "lit-team");
  assert.equal(detectChatActivationMode("이거 정리하고 /lit-handoff 해줘 lit"), "lit-handoff");
});

test("a quoted name, a name without lit and a call at the start light nothing here", () => {
  for (const prompt of quoted) assert.equal(detectChatActivationMode(prompt), undefined, prompt);
  // Only the typed `lit` counts beside a quoted name.
  assert.equal(detectChatActivationMode("why does `/lit-team` not work? lit"), "lit-loop");
  assert.equal(detectChatActivationMode("please use /lit plan"), undefined);
  // The host runs these as commands.
  for (const prompt of ["/lit-team fix it", "/lit-team fix it lit", " /lit-plan then /lit-team lit"]) assert.equal(detectChatActivationMode(prompt), undefined, prompt);
});

test("a run start and the status words need their own line, so a closing lit after them is a plain task", () => {
  assert.equal(detectChatActivationMode("find out why /start-work stops early lit"), "lit-loop");
  assert.equal(detectChatActivationMode("the card of /lit-now is too wide lit"), "lit-loop");
});

test("a command body that names other commands stays silent, with and without a closing lit", () => {
  const naming = litOpenCodeCommands.filter((command) => ["lit-plan", "start-work", "litresearch", "refactor", "autoresearch"].includes(command.id));
  assert.equal(naming.length, 5);
  for (const command of naming) {
    assert.equal(detectChatActivationMode(command.activationText), undefined, command.id);
    assert.equal(detectChatActivationMode(`${command.activationText}\n\nfix it lit`), undefined, `${command.id} with a closing lit`);
  }
});

test("OpenCode 1: the named skill is marked once and its text is sent once; a quoted name leaves nothing", async () => {
  await withHome(async (project) => {
    const seen = [];
    const hook = createChatMessageActivationHook(project, {
      getSession: async (id) => ({ id }),
      activationMemory: createActivationMemory(),
      onSkillActivation: (_session, mode) => { seen.push(mode); }
    });
    const send = async (text, index) => {
      const sessionID = `ses_${index}`;
      const output = { message: { id: `msg_${index}`, sessionID, role: "user" }, parts: [{ id: `prt_${index}`, sessionID, messageID: `msg_${index}`, type: "text", text }] };
      await hook({ sessionID, messageID: `msg_${index}`, agent: "build" }, output);
      return output.parts.slice(1);
    };
    for (const [index, [prompt, mode]] of lit.entries()) {
      const added = await send(prompt, index);
      assert.deepEqual(added.filter((part) => part.metadata?.litopencode?.trigger === "lit").map((part) => part.metadata.litopencode.mode), [mode], prompt);
      assert.equal(added.filter((part) => part.text.includes(promptForChatActivationMode(mode, prompt))).length, 1, prompt);
    }
    assert.deepEqual(seen, lit.map(([, mode]) => mode));
    for (const [index, prompt] of quoted.entries()) assert.deepEqual(await send(prompt, `q${index}`), [], prompt);
  });
});

test("OpenCode 2: the named skill is marked and its text reaches a request once; a quoted name leaves nothing", async () => {
  await withHome(async (project) => {
    const ids = [...lit.keys(), ...quoted.map((_, index) => `q${index}`)].map((index) => `ses_${index}`);
    const fake = createFakeV2Context({ directory: project, sessions: Object.fromEntries(ids.map((id) => [id, { id, agent: "lit-loop" }])) });
    const cleanup = await setupLitOpenCodeServer(fake.context, async () => undefined);
    try {
      const send = async (text, index) => {
        const sessionID = `ses_${index}`;
        const admitted = await fake.run("session", "prompt", { sessionID, messageID: `msg_${index}`, prompt: { text }, delivery: "queue" });
        const request = await fake.run("session", "context", { sessionID, agent: "lit-loop", model: { providerID: "openai", id: "gpt-test" }, system: [], messages: [], options: {}, tools: {} });
        return { mark: admitted.metadata?.litopencode, system: request.system.map((part) => part.text) };
      };
      for (const [index, [prompt, mode]] of lit.entries()) {
        const { mark, system } = await send(prompt, index);
        assert.deepEqual(mark, { mode, trigger: "lit", source: "prompt" }, prompt);
        assert.equal(system.filter((text) => text.includes(promptForChatActivationMode(mode, prompt))).length, 1, prompt);
      }
      for (const [index, prompt] of quoted.entries()) assert.equal((await send(prompt, `q${index}`)).mark, undefined, prompt);
    } finally {
      await cleanup();
    }
  });
});
