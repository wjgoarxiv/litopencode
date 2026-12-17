// The ctx figure follows the automatic handoff: warning ink from ten points under its percent, error ink from the
// percent. Off, the card keeps its 75 % warning. A narrow card drops the handoff mark before it drops ctx.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMissionView } from "../src/tui/mission-model.ts";
import { statusCard } from "../src/tui/mission-band.ts";
import { missionCard } from "../src/tui/mission-card.ts";
import { paletteFromTheme } from "../src/tui/mission-text.ts";
import { idleMotion, sampleMotion } from "../src/tui/mission-motion.ts";
import { handoffPercentOf } from "../src/tui/screen-status.ts";

const palette = paletteFromTheme(undefined);
const now = 1_700_000_000_000;
const view = buildMissionView({ marks: [{ at: now - 1000, mode: "lit-loop" }], todos: [], now });
const frame = sampleMotion(idleMotion, now);
const figures = (contextPercent, handoff) => ({ contextPercent, inLane: false, branch: "main", ...(handoff === undefined ? {} : { handoff }) });

/** The ink of the `ctx N%` words on the card's bottom edge. */
function ctxInk(lines, percent) {
  for (const line of lines) {
    const segment = line.find((part) => part.text.startsWith(`ctx ${percent}%`) || part.text.startsWith(`${percent}%`));
    if (segment !== undefined) return segment.fg;
  }
  return undefined;
}

for (const [name, draw] of [
  ["status card", (input) => statusCard(input, palette, 100)],
  ["sunset card", (input) => missionCard({ ...input, scene: { t: 0 } }, { ...palette, synthwave: true }, 120)]
]) {
  test(`${name}: ON at 40 turns ctx 35% warning and 45% error`, () => {
    assert.equal(ctxInk(draw({ view, frame, chips: [], figures: figures(35, "handoff@40%") }), 35), palette.warning);
    assert.equal(ctxInk(draw({ view, frame, chips: [], figures: figures(45, "handoff@40%") }), 45), palette.error);
  });

  test(`${name}: OFF or invalid keeps 35% and 45% calm and 80% warning`, () => {
    for (const handoff of [undefined, "handoff ⚠"]) {
      const calm = ctxInk(draw({ view, frame, chips: [], figures: figures(35, handoff) }), 35);
      assert.notEqual(calm, palette.warning);
      assert.notEqual(calm, palette.error);
      assert.equal(ctxInk(draw({ view, frame, chips: [], figures: figures(45, handoff) }), 45), calm);
      assert.equal(ctxInk(draw({ view, frame, chips: [], figures: figures(80, handoff) }), 80), palette.warning);
    }
  });
}

test("a 30-column card with the handoff on still shows ctx, as it does with the handoff off", () => {
  const text = (handoff) => missionCard({ view, frame, chips: [], figures: figures(45, handoff) }, palette, 30).map((line) => line.map((part) => part.text).join("")).join("\n");
  assert.match(text(undefined), /ctx 45%/u);
  assert.match(text("handoff@40%"), /ctx 45%/u);
});

test("reads the percent only from a valid handoff@N% mark", () => {
  assert.equal(handoffPercentOf("handoff@40%"), 40);
  for (const mark of [undefined, "", "handoff ⚠", "handoff@0%", "handoff@100%", "handoff@4.5%"]) assert.equal(handoffPercentOf(mark), undefined);
});
