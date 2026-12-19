// A `lit` named inside a quote, in any quote style, is talk about the product and activates nothing; a prompt that
// starts with `lit` routes as before.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createActivationMemory } from "../src/activation-reentry.ts";
import { containsStandaloneLitTrigger } from "../src/activation-routing.ts";
import { createChatMessageActivationHook } from "../src/activation.ts";

test("a quoted lit mid-sentence activates nothing, in straight, smart and CJK-bracketed quotes", () => {
  const quoted = [
    "why does 'lit' turn on here?",
    'why does "lit" turn on here?',
    "why does `lit` turn on here?",
    "why does ‘lit’ turn on here?",
    "why does “lit” turn on here?",
    "왜 ‘lit’이 켜져?",
    "왜 「lit」이 켜져?",
    "왜 『lit』이 켜져?",
    "this is why 「lit」 fires"
  ];
  for (const prompt of quoted) assert.equal(containsStandaloneLitTrigger(prompt), false, prompt);
});

test("a prompt that starts with lit, or names it bare, still routes", () => {
  for (const prompt of ["lit fix the failing test", "fix the bug lit", "lit 수정한거 확인해줘"]) {
    assert.equal(containsStandaloneLitTrigger(prompt), true, prompt);
  }
});

test("R11: OpenCode 1: a host-made (synthetic) part carrying lit activates nothing; only the user's typed part counts", async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-r11-")));
  try {
    const hook = createChatMessageActivationHook(dir, { getSession: async (id) => ({ id }), activationMemory: createActivationMemory() });
    const part = (id, text, synthetic) => ({ id, sessionID: "ses_r11", messageID: `msg_${id}`, type: "text", text, ...(synthetic ? { synthetic: true } : {}) });
    const cases = [
      [part("a1", "lit fix the failing test", true)],
      [part("b1", "what changed in the parser?", false), part("b2", "lit fix the failing test", true)],
      [part("c1", "lit-loop rewrite the router", true), part("c2", "thanks, looks fine", false)]
    ];
    for (const [index, parts] of cases.entries()) {
      const output = { message: { id: `msg_${index}`, sessionID: "ses_r11", role: "user" }, parts: parts.map((entry) => ({ ...entry, messageID: `msg_${index}` })) };
      const before = output.parts.length;
      await hook({ sessionID: "ses_r11", messageID: `msg_${index}`, agent: "build" }, output);
      const marks = output.parts.slice(before).filter((entry) => entry.metadata?.litopencode?.trigger !== undefined || /LIT IGNITED|lit-loop/u.test(entry.text ?? ""));
      assert.deepEqual(marks, [], JSON.stringify(parts.map((entry) => entry.text)));
    }
    const typed = { message: { id: "msg_t", sessionID: "ses_r11", role: "user" }, parts: [part("t1", "lit fix the failing test", false)] };
    await hook({ sessionID: "ses_r11", messageID: "msg_t", agent: "build" }, typed);
    assert.ok(typed.parts.length > 1, "a typed lit still activates");
    // A host-made part cannot change a setting through the handoff route either.
    const routed = [];
    const settings = createChatMessageActivationHook(dir, { getSession: async (id) => ({ id }), activationMemory: createActivationMemory(), autoHandoffRoute: async (text) => { routed.push(text); return undefined; } });
    await settings({ sessionID: "ses_r11", messageID: "msg_h" }, { message: { id: "msg_h", sessionID: "ses_r11", role: "user" }, parts: [part("h1", "lit-handoff auto off", true)] });
    assert.deepEqual(routed, []);
    await settings({ sessionID: "ses_r11", messageID: "msg_i" }, { message: { id: "msg_i", sessionID: "ses_r11", role: "user" }, parts: [part("i1", "lit-handoff auto off", false)] });
    assert.deepEqual(routed, ["lit-handoff auto off"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a typed message that only reports lit test results does not activate; its first line still does", async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-report-")));
  try {
    const hook = createChatMessageActivationHook(dir, { getSession: async (id) => ({ id }), activationMemory: createActivationMemory() });
    const send = async (id, text) => {
      const output = { message: { id, sessionID: "ses_report", role: "user" }, parts: [{ id: `p_${id}`, sessionID: "ses_report", messageID: id, type: "text", text }] };
      await hook({ sessionID: "ses_report", messageID: id, agent: "build" }, output);
      return output.parts.length;
    };
    assert.equal(await send("m1", "# Results\n\nlit plan a weekend trip -> [Image #6]\nlit brainstorm names for a cafe -> [Image #7]\n\nJudge whether it works."), 1, "nothing was added");
    assert.ok((await send("m2", "lit plan a weekend trip -> [Image #6]")) > 1, "the first line is the request");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
