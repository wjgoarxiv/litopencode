// One contender of the next-step claim race: waits for each round's start time, then tries to take that round's record.
import { consumeNext } from "../src/adhd-next.ts";

const [root, rounds, start, spacing] = process.argv.slice(2);
const wins = [];
for (let round = 0; round < Number(rounds); round += 1) {
  const at = Number(start) + round * Number(spacing);
  while (Date.now() < at) {
    // Busy wait: every contender leaves the barrier within the same millisecond.
  }
  const record = await consumeNext(root, `ses_${round}`, Date.now());
  if (record !== undefined) wins.push(round);
}
process.stdout.write(JSON.stringify(wins));
