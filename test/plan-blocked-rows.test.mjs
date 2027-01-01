import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { spineProgress } from "../src/activation-reentry.ts";
import { parsePlanRows } from "../src/autopilot-plan.ts";
import { createPaneReporter, readPaneChat } from "../src/tern-pane.ts";
import { statusCard } from "../src/tui/mission-band.ts";
import { missionCard } from "../src/tui/mission-card.ts";
import { buildMissionView, planChecklist } from "../src/tui/mission-model.ts";
import { restingFrameFor } from "../src/tui/mission-motion.ts";
import { createWorkReader, readThreadSources } from "../src/tui/mission-source.ts";
import { lineWidth, missionPanel, paletteFromTheme, panelInnerWidth } from "../src/tui/mission-text.ts";
import { threadsOf } from "../src/tui/mission-threads.ts";
import { emptyStack, pauseSpine, readStackSync, startSpine, writeStack } from "../src/workflow-stack.ts";

// `3/22 · 18 blocked`: the open rows of the running plan that carry BLOCKED: or IMPOSSIBLE:, beside the plan's count.
const now = Date.parse("2027-01-01T09:00:00.000Z");
const text = (line) => line.map((segment) => segment.text).join("");
const plain = paletteFromTheme({ background: "#0a0a0a", backgroundPanel: "#141414", backgroundElement: "#1e1e1e" }, "dark");
const neon = { ...plain, synthwave: true };
const note = " · 18 blocked";
const title = "Write the migration for the orders table";
const viewOf = (blocked, more = {}) => buildMissionView({
  marks: [{ at: now - 420_000, mode: "start-work" }], todos: [], now, sessionStatus: "busy",
  work: { status: "active", iterations: 0, plan: { done: 3, total: 22, next: title, ...(blocked > 0 ? { blocked } : {}) } }, ...more
});
const draw = (card, view, width, more = {}) => card({ view, frame: restingFrameFor(view, now), chips: [{ name: "start-work", current: true }], busy: true, motion: true, figures: { contextPercent: 10, branch: "main", inLane: false }, ...more }, more.scene === undefined ? plain : neon, width);

test("a plan counts its open marked rows, never a ticked one, and says nothing when none is marked", () => {
  const plan = `- [x] 1. Read the tests
  BLOCKED: waited for the key
- [ ] 2. Ask for the key — Action: x
  BLOCKED: needs the key
- [ ] 3. Draw the moon
  - IMPOSSIBLE: there is no moon
- [ ] 4. Explain the mark
  Write \`BLOCKED: <reason>\` under such a row.
- [ ] 5. ${title}
`;
  assert.deepEqual(planChecklist(plan), { done: 1, total: 5, blocked: 2, next: "2. Ask for the key" });
  assert.deepEqual(planChecklist("- [x] 1. a\n  BLOCKED: old\n- [ ] 2. b\n"), { done: 1, total: 2, next: "2. b" });
  assert.equal(planChecklist("# Plan\n\nBLOCKED: nothing here is a row\n"), undefined);
});

test("the card counts the rows the run counts: a checkbox inside a code fence is an example", () => {
  const plan = "- [x] 1. a\n\n```md\n- [x] 1. sample\n- [ ] 9. sample\n```\n\n~~~~\n- [ ] 8. sample\n~~~\n- [ ] 7. still inside\n~~~~\n- [ ] 2. b — Action: x\n";
  assert.equal(parsePlanRows(plan).length, 2);
  assert.deepEqual(planChecklist(plan), { done: 1, total: 2, next: "2. b" });
  assert.equal(planChecklist("```\n- [ ] 1. sample\n```\n"), undefined);
});

test("only the plan's own count carries the blocked rows, not a todo list's", () => {
  assert.deepEqual(viewOf(18).progress, { done: 3, total: 22, blocked: 18 });
  assert.deepEqual(viewOf(0).progress, { done: 3, total: 22 });
  assert.deepEqual(viewOf(18, { todos: [{ content: "a", status: "pending" }] }).progress, { done: 0, total: 1 });
});

test("both cards and the panel say it beside the count and keep their size", () => {
  const full = draw(missionCard, viewOf(18), 110, { scene: {} });
  assert.match(text(full[2]), /task 3\/22 +· 18 blocked · next ▸ Write the migration/u);
  assert.match(text(full[3]), /3\/22 running · 18 blocked/u);
  assert.equal(full.length, draw(missionCard, viewOf(0), 110, { scene: {} }).length);
  const card = draw(statusCard, viewOf(18), 120);
  assert.match(text(card[1]), /WORK\s+3\/22 · 18 blocked ─ review/u);
  assert.equal(card.length, 4);
  for (const [lines, width] of [[full, 110], [card, 120]]) for (const line of lines) assert.equal(lineWidth(line), width, text(line));
  const panel = missionPanel(viewOf(18), restingFrameFor(viewOf(18)), plain);
  assert.ok(panel.rows.some((row) => text(row) === "◉ work 3/22 · 18 blocked"));
  assert.equal(panel.bottomTitle, " 3/22 tasks · 18 blocked ");
  for (const row of panel.rows) assert.ok(lineWidth(row) <= panelInnerWidth, text(row));
});

test("in a narrow card it goes before anything the card said without it, and the title keeps 16 cells", () => {
  const live = { live: { tool: "bash", start: now - 48_000 } };
  // The sunset draws around the words, so only the words are compared.
  const words = (line) => text(line).replace(/[\s▁▂▃▄▅▆▇█─╌.*+]+/gu, " ");
  const seen = { full: new Set(), plain: new Set() };
  for (const more of [{}, live, { sessionStatus: "retry", retryMessage: "the provider is busy, trying again soon" }]) {
    for (let width = 24; width <= 150; width += 1) {
      for (const [name, card, extra] of [["full", missionCard, { scene: {} }], ["plain", statusCard, {}]]) {
        const bare = draw(card, viewOf(0, more), width, extra);
        const told = draw(card, viewOf(18, more), width, extra);
        assert.equal(told.length, bare.length);
        told.forEach((line, index) => {
          assert.equal(lineWidth(line), lineWidth(bare[index]), `${name} ${width}`);
          const said = text(line).includes("18 blocked");
          if (index < 3) seen[name].add(said);
          if (!said) return assert.equal(words(line), words(bare[index]), `${name} ${width}`);
          assert.ok(text(line).includes(note), text(line));
          const cut = /▸ (.*?)(?:…|\s{2,}| [│⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏])/u.exec(text(line))?.[1];
          if (text(bare[index]).includes("▸")) assert.ok(cut !== undefined && cut.length >= 15, `${name} ${width}: ${text(line)}`);
          else assert.equal(words([{ text: text(line).replace(note, "") }]), words(bare[index]), `${name} ${width}`);
          if (more.live !== undefined && text(bare[index]).includes("bash")) assert.match(text(line), /bash · 0:48/u);
        });
      }
    }
  }
  assert.deepEqual([[...seen.full].sort(), [...seen.plain].sort()], [[false, true], [false, true]]);
});

test("a paused run and another session's run keep the number in their lane row, and Tern's file has it", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-blocked-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const plan = path.join(root, ".litopencode", "plans", "p.md");
  const loop = path.join(root, ".litopencode", "litgoal", "lit-loop");
  await fs.mkdir(path.dirname(plan), { recursive: true });
  await fs.mkdir(loop, { recursive: true });
  await fs.writeFile(plan, "- [x] 1. a\n- [ ] 2. b\n  BLOCKED: the secret reason\n- [ ] 3. c\n");
  await fs.writeFile(path.join(loop, "work-schema-3.json"), JSON.stringify({ schemaVersion: 3, sessionID: "ses_a", status: "active", plan: { path: plan }, history: [] }));
  assert.deepEqual(createWorkReader()(root, "ses_a").plan, { done: 1, total: 3, blocked: 1, next: "2. b" });

  const progress = await spineProgress(root, "ses_a", "start-work");
  assert.deepEqual(progress, { phase: "work", done: 1, total: 3, blocked: 1 });
  const paused = pauseSpine(startSpine(emptyStack("ses_a"), "start-work", now), now, progress);
  await writeStack(root, paused);
  assert.deepEqual(readStackSync(root, "ses_a").frames, paused.frames);
  assert.doesNotMatch(JSON.stringify(paused), /secret/u);
  const settled = pauseSpine(paused, now, { phase: "work", done: 2, total: 3 });
  assert.equal("blocked" in settled.frames[0], false, "a newer count without blocked rows clears the number");

  const state = { path: { directory: root }, session: { messages: () => [], todo: () => [], status: () => undefined, permission: () => [], question: () => [] }, part: () => [], provider: [] };
  const shown = (blocked) => readPaneChat(state, "ses_b", { view: viewOf(blocked), card: { contextPercent: null }, waiting: false }, now);
  assert.equal(shown(18).blocked, 18);
  assert.equal("blocked" in shown(0), false);
  createPaneReporter({ env: { TERN_PANE: "7" }, home: root, now: () => now }).report(shown(18));
  const file = JSON.parse(await fs.readFile(path.join(root, ".litopencode", "tern", "7.json"), "utf8"));
  assert.deepEqual([file.done, file.total, file.blocked], [3, 22, 18]);

  const threads = threadsOf(readThreadSources(state, "ses_b", root, now), now);
  assert.deepEqual([threads[0].done, threads[0].total, threads[0].blocked], [1, 3, 1]);
  assert.match(text(draw(statusCard, viewOf(0), 100, { threads })[4]), /1\/3 · 1 blocked/u);
  assert.doesNotMatch(text(draw(statusCard, viewOf(0), 60, { threads })[4]), /blocked/u);
  assert.match(text(draw(missionCard, viewOf(0), 100, { threads, scene: {} })[5]), /1\/3 paused work · 1 blocked/u);
  const wrong = threadsOf([{ kind: "session", name: "x", status: "working", done: 2, total: 3, blocked: 9 }], now);
  assert.equal("blocked" in wrong[0], false, "never more than the open rows");
});
