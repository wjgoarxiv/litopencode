// `lit now`, `lit adhd`, `lit rewind`, `lit 어디까지` and the plain questions ("현재 상황은?", "What should I do now?") are
// one question with one answer: what fires, what stays silent, which range each host's hook picks, and that a question about the work never changes the work.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { detectChatActivationMode } from "../src/activation-routing.ts";
import { ensureCommandAliases } from "../src/cli/command-aliases.ts";
import { findLitOpenCodeCommand, litOpenCodeCommands } from "../src/commands.ts";
import { liveConsent } from "../src/goal-pipeline.ts";
import { offerLoopGoal } from "../src/loop-goal.ts";
import { nowAskOf } from "../src/lit-now.ts";
import { createPlanDraftSaver } from "../src/plan-draft-save.ts";
import { createSkillPlanCheck } from "../src/skill-plan-check.ts";
import { createLitOpenCodePlugin } from "../src/server.ts";
import { setupLitOpenCodeServer } from "../src/v2/server.ts";
import { pinAsk } from "../test-support/ask-config-home.mjs";
import { createFakeV2Context, until } from "../test-support/opencode-v2-fake.mjs";

const phrases = JSON.parse(await fs.readFile(new URL("./fixtures/now-phrases.json", import.meta.url), "utf8"));
const root = "ses_root";
const here = /asks where this session stands/u;
const card = /this session has done nothing yet/u;
const board = /the user asks for the board of their recent sessions/u;
const nowCommands = ["lit-now", "lit-adhd", "lit-rewind"];
const probe = /🔥 \*\*LIT IGNITED · lit-now\*\* 🔥/u;
const bytes = (text) => Buffer.byteLength(text, "utf8");

async function workspace(run) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-now-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = pinAsk(path.join(dir, "xdg"));
  try {
    await run(dir, path.join(dir, "xdg", "opencode"));
  } finally {
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    await fs.rm(dir, { recursive: true, force: true });
  }
}

/** One interface over both hosts: `history` is the earlier typed prompts, `ask` returns the text the hook added for the model. */
const hosts = {
  "OpenCode 1": async (dir, history, run) => {
    const sent = [];
    const store = { history };
    const client = {
      session: {
        get: async ({ path: { id } }) => ({ data: { id, ...(id === "ses_child" ? { parentID: root } : {}) } }),
        messages: async () => {
          if (store.history === undefined) throw new Error("no store");
          return { data: store.history.map((text, index) => ({ info: { id: `old_${index}`, role: "user" }, parts: [{ type: "text", text }, { type: "text", text: "added by a plugin", synthetic: true }] })) };
        },
        promptAsync: async (input) => { sent.push(input.body.parts[0].text); return { data: {} }; }
      },
      tui: { showToast: async () => undefined }
    };
    const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped", reason: "ci" }), async () => undefined)({ directory: dir, worktree: dir, client });
    let turn = 0;
    const message = async (text, { sessionID = root, agent = "lit-loop", extra = [] } = {}) => {
      const messageID = `msg_${(turn += 1)}`;
      const parts = [{ id: "p", sessionID, messageID, type: "text", text }, ...extra];
      const output = { message: { id: messageID, sessionID, role: "user", agent }, parts };
      await hooks["chat.message"]({ sessionID, messageID, agent }, output);
      return output.parts.slice(1 + extra.length);
    };
    try {
      await run({
        store,
        sent: () => sent,
        ask: async (text, options) => (await message(text, options)).map((part) => part.text).join("\n"),
        mark: async (text) => (await message(text)).map((part) => part.metadata?.litopencode).filter(Boolean),
        command: async (id, args = "") => {
          const command = litOpenCodeCommands.find((entry) => entry.id === id);
          await hooks["command.execute.before"]({ command: id, sessionID: root, arguments: args }, { parts: [] });
          return (await message(`${command.activationText}${args === "" ? "" : `\n\n${args}`}`)).map((part) => part.text).join("\n");
        },
        endTurn: () => hooks.event({ event: { type: "session.idle", properties: { sessionID: root } } })
      });
    } finally {
      await hooks.dispose?.();
    }
  },
  "OpenCode 2": async (dir, history, run) => {
    const fake = createFakeV2Context({ directory: dir, sessions: { [root]: { id: root, agent: "lit-loop" }, ses_child: { id: "ses_child", parentID: root } } });
    const store = { history };
    fake.context.session.context = async () => {
      if (store.history === undefined) throw new Error("no store");
      return store.history.map((text, index) => ({ id: `old_${index}`, type: "user", text }));
    };
    const cleanup = await setupLitOpenCodeServer(fake.context, async () => undefined);
    let turn = 0;
    const system = async (sessionID = root) => (await fake.run("session", "context", { sessionID, agent: "lit-loop", model: { providerID: "x", id: "y" }, system: [], messages: [], options: {}, tools: {} })).system.map((part) => part.text);
    const admit = async (text, { sessionID = root, agent, extra = [], metadata } = {}) => {
      if (agent !== undefined) fake.sessions.get(sessionID).agent = agent;
      return fake.run("session", "prompt", { sessionID, messageID: `msg_${(turn += 1)}`, prompt: { text, ...(extra.length === 0 ? {} : { files: extra }) }, ...(metadata === undefined ? {} : { metadata }), delivery: "queue" });
    };
    const added = async (send, sessionID) => {
      // The same note twice in a row is a new note each time.
      const before = new Set((await system(sessionID)).filter((text) => !here.test(text) && !card.test(text) && !board.test(text)));
      await send();
      return (await system(sessionID)).filter((text) => !before.has(text)).join("\n");
    };
    try {
      await run({
        store,
        sent: () => fake.prompts.map((prompt) => prompt.text),
        ask: (text, options = {}) => added(() => admit(text, options), options.sessionID),
        mark: async (text) => [(await admit(text)).metadata?.litopencode].filter(Boolean),
        command: (id, args = "") => added(async () => {
          await fake.applyCommands().commands.find((entry) => entry.name === id).execute({ sessionID: root, prompt: { text: args }, delivery: "queue" });
          const last = fake.prompts.at(-1);
          await admit(last.text, { metadata: last.metadata });
        }),
        aliasBody: (id) => added(() => admit(litOpenCodeCommands.find((entry) => entry.id === id).activationText)),
        endTurn: async () => {
          fake.emit({ type: "session.execution.succeeded", data: { sessionID: root } });
          await until(() => fake.prompts.some((sent) => /Continue the start-work run/u.test(sent.text)));
        }
      });
    } finally {
      await cleanup();
    }
  }
};

for (const [host, open] of Object.entries(hosts)) {
  test(`${host}: every plain question adds one short note, and every other prompt adds none`, async () => {
    await workspace(async (dir) => {
      await open(dir, ["fix the login page"], async (session) => {
        for (const text of phrases.plain_fires) {
          const added = await session.ask(text);
          assert.match(added, here, text);
          assert.doesNotMatch(added, probe, `${text}: no banner`);
          assert.doesNotMatch(added, /--detail/u, `${text}: stays about this session`);
          assert.ok(bytes(added) < 700, `${text}: ${bytes(added)} B`);
        }
        for (const text of [...phrases.plain_stays_silent, ...phrases.route_does_not_fire]) assert.doesNotMatch(await session.ask(text), /asks where (?:this session|things) stands?|asks for the board/u, text);
        assert.equal(await session.ask("rename the parser file"), "", "a prompt that does not fire costs nothing");
      });
    });
  });

  test(`${host}: a fresh session gets the card command instead, also under 700 bytes`, async () => {
    await workspace(async (dir) => {
      await open(dir, [], async (session) => {
        for (const text of phrases.plain_fires) {
          const added = await session.ask(text);
          assert.match(added, card, text);
          assert.ok(bytes(added) < 700, `${text}: ${bytes(added)} B`);
        }
        const added = await session.ask("현재 상황은?");
        assert.match(added, /scripts\/rewind\.mjs" --brief --lang ko --write-next --write-cursor --session ses_root`/u);
        assert.match(await session.ask("현재 상황은? 영어로"), /--lang en /u);
        assert.match(await session.ask("What should I do now?"), /--lang <ko if you answer this user in Korean, else en>/u);
      });
    });
  });

  test(`${host}: lit now carries the answer's text and one banner line, and no skill body`, async () => {
    await workspace(async (dir) => {
      await open(dir, ["fix the login page"], async (session) => {
        for (const text of phrases.route_fires) {
          const added = await session.ask(text);
          assert.match(added, here, text);
          assert.equal(added.match(new RegExp(probe, "gu")).length, 1, text);
          assert.match(added, /What you do now/u, text);
          assert.doesNotMatch(added, /skill name: lit-adhd|Skill plan/u, text);
        }
        const answers = new Set();
        for (const id of nowCommands) {
          assert.match(await session.ask(`/${id}`), probe, "typed as text it has no command body, so the banner line comes with the note");
          const command = await session.command(id);
          assert.match(command, here, id);
          assert.match(command, /What you do now/u, id);
          assert.doesNotMatch(command, /skill name: lit-adhd/u, id);
          if (session.aliasBody !== undefined) assert.match(await session.aliasBody(id), here, "an installed alias file arrives as its body");
          answers.add(command);
        }
        for (const text of ["lit now", "lit adhd", "lit rewind", "$lit-adhd"]) answers.add(`route ${await session.ask(text)}`);
        assert.equal(answers.size, 2, "every command gives one text, and every typed word gives one text");
        for (const text of ["lit now", "lit adhd"]) assert.deepEqual(await session.mark(text).then((marks) => marks.map(({ mode, command: id }) => mode ?? id).filter(Boolean)), [], "the status card keeps showing the running work");
      });
    });
  });

  test(`${host}: a detail word after a status word opens the board from any session`, async () => {
    await workspace(async (dir) => {
      for (const history of [[], ["fix the login page"]]) {
        await open(dir, history, async (session) => {
          for (const text of phrases.detail_fires) {
            const added = await session.ask(text);
            assert.match(added, board, text);
            assert.match(added, /scripts\/rewind\.mjs" --brief --detail --lang [^`]+ --write-next --write-cursor --session ses_root`/u, text);
            assert.equal(added.match(new RegExp(probe, "gu")).length, 1, text);
            assert.doesNotMatch(added, /What you do now|Skill plan/u, text);
          }
          for (const id of nowCommands) {
            assert.match(await session.command(id, "자세히"), /--detail --lang ko /u, id);
            assert.match(await session.command(id, "detail --en"), /--detail --lang en /u, id);
          }
          assert.doesNotMatch(await session.command("lit-now", "fix the detail page"), board, "a word inside other words is no detail word");
          const planner = await session.ask("lit now detail", { agent: "lit-plan" });
          assert.doesNotMatch(planner, /rewind\.mjs/u);
        });
      }
    });
  });

  test(`${host}: the range follows the session's earlier prompts`, async () => {
    await workspace(async (dir) => {
      await open(dir, [], async (session) => {
        const bare = await session.ask("lit now");
        assert.match(bare, card);
        assert.match(bare, /--lang <ko if you answer this user in Korean, else en>/u, "a bare lit now shows no language of its own");
        assert.match(await session.ask("lit now in English"), /--lang en /u);
        assert.match(await session.ask("lit 지금"), /--lang ko /u);
        assert.match(await session.ask("lit adhd --en"), /--lang en /u);
        assert.match(await session.ask("lit adhd --ko"), /--lang ko /u);
        assert.match(await session.ask("lit adhd"), /--lang <ko if you answer this user in Korean, else en>/u);
        for (const id of nowCommands) assert.match(await session.command(id), card);
        // What an older release's /lit-adhd put into the session is a status question too.
        const oldBody = "🔥 LIT IGNITED · lit-adhd 🔥\n<lit-adhd-mode>\nActivate lit-adhd.\n</lit-adhd-mode>";
        session.store.history = ["lit now", "현재 상황은?", '"What should I do now?"', "lit adhd", "lit now 자세히", oldBody, litOpenCodeCommands.find((entry) => entry.id === "lit-now").activationText];
        assert.match(await session.ask("lit now"), card, "status questions are no work");
        session.store.history = ["lit recap"];
        assert.match(await session.ask("lit adhd"), here, "lit recap is an ordinary task");
        session.store.history = ["lit now", "fix it"];
        assert.match(await session.ask("lit now"), here);
        session.store.history = [""];
        assert.match(await session.ask("lit now"), here, "a compaction or an attachment alone counts as work");
        session.store.history = undefined;
        assert.match(await session.ask("lit now"), here, "history that cannot be read never claims a fresh session");
      });
    });
  });

  test(`${host}: the planner gets no shell command, a delegated session and an attachment get nothing`, async () => {
    await workspace(async (dir) => {
      await open(dir, [], async (session) => {
        assert.equal(await session.ask("lit now", { sessionID: "ses_child" }), "");
        assert.doesNotMatch(await session.ask("현재 상황은?", { extra: [{ type: "file", uri: "file:///x.png", url: "file:///x.png", mime: "image/png" }] }), /asks where/u);
        const planner = await session.ask("lit now", { agent: "lit-plan" });
        assert.match(planner, card);
        assert.doesNotMatch(planner, /rewind\.mjs/u);
      });
    });
  });

  test(`${host}: a waiting goal question outlives a status question`, async () => {
    await workspace(async (dir) => {
      await fs.writeFile(path.join(dir, "package.json"), JSON.stringify({ scripts: { test: "node --test" } }));
      await open(dir, ["lit loop fix the login page"], async (session) => {
        await offerLoopGoal({ projectRoot: dir, sessionID: root, mode: "lit-loop", text: "lit loop fix the login page" });
        const before = JSON.stringify(liveConsent(dir, root));
        assert.match(before, /"loop"/u);
        for (const text of ["현재 상황은?", "lit now", "기다려?"]) {
          await session.ask(text);
          assert.equal(JSON.stringify(liveConsent(dir, root)), before, text);
        }
        assert.match(await session.ask("yes"), /approved the lit-loop goal/u);
      });
    });
  });

  test(`${host}: a run in progress is left byte for byte as it was`, async () => {
    await workspace(async (dir) => {
      await fs.mkdir(path.join(dir, "plans"), { recursive: true });
      await fs.writeFile(path.join(dir, "plans", "p.md"), "# Demo\n\n- [ ] 1. write a.txt\n- [ ] 2. write b.txt\n");
      await open(dir, ["start-work plans/p.md"], async (session) => {
        assert.match(await session.ask("start-work plans/p.md"), /start-work began/u);
        const snapshot = async () => {
          const files = {};
          for (const entry of await fs.readdir(path.join(dir, ".litopencode"), { recursive: true, withFileTypes: true })) {
            const file = path.join(entry.parentPath, entry.name);
            // The host-side log and heartbeat files move with every turn, whatever was typed.
            if (entry.isFile() && !/\/(?:logs|liveness)\//u.test(file)) files[path.relative(dir, file)] = await fs.readFile(file, "utf8");
          }
          return files;
        };
        const before = await snapshot();
        assert.ok(Object.keys(before).length > 0);
        assert.match(await session.ask("현재 상황은?"), here);
        assert.match(await session.ask("lit now"), here);
        for (const text of ["lit adhd", "lit now 자세히"]) assert.match(await session.ask(text), probe);
        for (const id of nowCommands) assert.match(await session.command(id), here);
        assert.deepEqual(await snapshot(), before);
        await session.endTurn();
        assert.ok(session.sent().some((text) => /Continue the start-work run/u.test(text)), "the run goes on after the answer");
        assert.match(await session.ask("lit pause"), /Paused/u, "the run's own words still work");
      });
    });
  });
}

test("each status command has its installed file, and only whole-prompt status words take the route", async () => {
  await workspace(async (_dir, config) => {
    await ensureCommandAliases(config);
    for (const id of nowCommands) assert.match(await fs.readFile(path.join(config, "command", `${id}.md`), "utf8"), /where this session stands/iu);
  });
  for (const text of [...phrases.route_fires, ...phrases.detail_fires]) assert.equal(detectChatActivationMode(text), "lit-adhd", text);
  for (const text of phrases.route_does_not_fire) {
    assert.equal(nowAskOf(text), undefined, text);
    assert.notEqual(detectChatActivationMode(text), "lit-adhd", text);
  }
  for (const text of ["lit continue", "handoff", "go", "lit approve", "lit status", "lit check-back", "yes"]) assert.equal(nowAskOf(text), undefined, text);
  assert.equal(detectChatActivationMode("lit status"), "lit-loop", "lit status keeps its meaning");
  for (const text of ["lit recap", "lit adhd recap", "lit now recap", "lit 리캡", "lit now fix the login bug", "lit adhd fix the login bug", "lit 어디까지 구현할지 정해줘"]) assert.equal(detectChatActivationMode(text), "lit-loop", text);
  for (const text of ["recap", "리캡", "litrecap", "lit-recap", "$lit-recap", "/lit-recap", "adhd"]) assert.equal(detectChatActivationMode(text), undefined, text);
  assert.equal(findLitOpenCodeCommand("lit-recap"), undefined);
});

test("a plan that waits for approval is not dropped by the reply to a status question", async () => {
  await workspace(async (dir) => {
    const saver = createPlanDraftSaver({ projectRoot: dir });
    saver.prompt(root);
    saver.activated(root, "lit-plan");
    saver.text(root, "# Login plan\n\n- [ ] 1. Add the form\n\nApprove this plan?");
    assert.equal((await saver.turnEnd(root, "lit-plan")).kind, "saved");
    const waiting = JSON.stringify(liveConsent(dir, root));
    assert.notEqual(waiting, undefined);
    saver.statusAsk(root);
    saver.text(root, "The plan is ready and waits for you.");
    assert.equal((await saver.turnEnd(root, "lit-plan")).kind, "none");
    assert.equal(JSON.stringify(liveConsent(dir, root)), waiting);
    saver.prompt(root);
    saver.text(root, "Something else.");
    await saver.turnEnd(root, "lit-plan");
    assert.equal(liveConsent(dir, root), undefined, "any other reply still takes the question's place");
    // Asked while the planner is still writing: the plan that follows in the same turn is saved as usual.
    saver.prompt(root);
    saver.statusAsk(root);
    saver.text(root, "# Second plan\n\n- [ ] 1. Add the test\n");
    assert.equal((await saver.turnEnd(root, "lit-plan")).kind, "saved");
  });
});

test("a skill plan that waits on the user's answer keeps waiting through a status question", () => {
  const check = createSkillPlanCheck();
  const idle = { runActive: false };
  check.plan(root, ["debugging"]);
  check.text(root, "Which database is it?");
  assert.equal(check.turnEnd(root, idle), undefined);
  check.hold(root);
  check.text(root, "Nothing runs. It waits for your answer.");
  assert.equal(check.turnEnd(root, idle), undefined);
  check.text(root, "Done.");
  assert.match(check.turnEnd(root, idle), /debugging/u);
  check.plan(root, ["debugging"]);
  check.hold(root);
  check.text(root, "Done.");
  assert.match(check.turnEnd(root, idle), /debugging/u, "asked in the middle of the work, the turn end checks as usual");
});
