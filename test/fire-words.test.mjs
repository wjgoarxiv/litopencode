import assert from "node:assert/strict";
import { test } from "node:test";
import { fireWord, fireWords } from "../src/tui/fire-words.ts";
import { buildMissionView } from "../src/tui/mission-model.ts";
import { restingFrameFor } from "../src/tui/mission-motion.ts";
import { lineWidth, paletteFromTheme, promptSideLine } from "../src/tui/mission-text.ts";
import { footerStatus } from "../src/v2/tui-footer.ts";

// On our own line a fire word stands where the running tool's name stands, while the agent works between two tools.
const palette = paletteFromTheme(undefined);
const text = (line) => line.map((segment) => segment.text).join("");
const now = 1_800_000_000_000;
const mission = (extra = {}) => buildMissionView({ marks: [{ at: now - 60_000, mode: "lit-loop" }], todos: [{ content: "a", status: "completed" }, { content: "b", status: "in_progress" }], sessionStatus: "busy", now, ...extra });
const frame = (view, at = now) => restingFrameFor(view, at);
const lines = {
  "OpenCode 1": (view, budget, working, at) => promptSideLine(view, frame(view, at), palette, budget, "9.8.7", working),
  "OpenCode 2": (view, budget, working, at) => footerStatus({ name: "lit-loop", view, frame: frame(view, at), palette, budget, version: "9.8.7", working })
};
const word = new RegExp(`  (?:${fireWords.join("|")}) *$`, "u");

test("a word stays ten seconds, only words that fit are taken, and each takes the same room", () => {
  assert.equal(new Set(fireWords).size, fireWords.length);
  assert.equal(fireWord(0, 40).trim(), fireWords[0]);
  assert.equal(fireWord(9_999, 40), fireWord(0, 40));
  assert.equal(fireWord(10_000, 40).trim(), fireWords[1]);
  for (let room = 0; room <= 20; room += 1) {
    const drawn = fireWords.map((_, index) => fireWord(index * 10_000, room));
    assert.ok(drawn.every((one) => one.length <= room), String(room));
    assert.equal(new Set(drawn.map((one) => one.length)).size, 1, `the columns stay in place in ${room} cells`);
  }
  assert.equal(fireWord(0, 3), "");
});

for (const [host, draw] of Object.entries(lines)) {
  test(`${host}: the word shows while the agent works and no tool runs, and changes with the redraw alone`, () => {
    const view = mission();
    const line = draw(view, 200, true);
    assert.match(text(line), word);
    assert.equal(text(line).trimEnd(), `${text(draw(view, 200, false))}  ${fireWord(now, 40).trim()}`, "the rest of the line is as it was");
    assert.notEqual(text(draw(view, 200, true, now + 10_000)), text(line));
    assert.equal(lineWidth(draw(view, 200, true, now + 10_000)), lineWidth(line));
  });

  test(`${host}: a tool, a question, a failure, a hold, the end and a resting session keep the line without a word`, () => {
    const tool = mission({ live: { tool: "bash", start: now - 48_000 } });
    assert.match(text(draw(tool, 200, true)), /bash · 0:48$/u);
    const view = mission();
    const said = { ...view, warnings: [{ kind: "question", text: "question asked" }] };
    const failed = { ...view, warnings: [{ kind: "retry", text: "retrying" }] };
    for (const other of [said, failed, { ...view, hold: "user" }, { ...view, complete: true }]) assert.doesNotMatch(text(draw(other, 200, true)), word);
    assert.doesNotMatch(text(draw(view, 200, false)), word, "at rest, or switched off");
  });

  test(`${host}: the word takes only room that is left, so nothing else on the line goes for it`, () => {
    const view = mission();
    for (let budget = 0; budget <= 160; budget += 1) {
      const bare = draw(view, budget, false);
      const line = draw(view, budget, true);
      // The smallest chip of OpenCode 1 is wider than a row of a few cells, with or without a word.
      assert.ok(lineWidth(line) <= Math.max(budget, lineWidth(bare)), String(budget));
      assert.ok(text(line).startsWith(text(bare)), `budget ${budget}: ${text(line)}`);
    }
  });
}
