// Stands in for an OpenCode window in a Tern pane: reports one chat through the real writer, sets the terminal title as
// OpenCode does, and stays until it is stopped. Usage: tern-chat.mjs <home> <pane> <mood>
import { createPaneReporter } from "../../src/tern-pane.ts";

const [home, pane, mood] = process.argv.slice(2);
const now = Date.now();
const minutes = (count) => now - count * 60_000;
const chat = { session: `ses_${mood}`, name: "shop", busy: false, waiting: false, failed: false, stopped: false, helpers: [] };
const working = { ...chat, busy: true, promptAt: minutes(12), discipline: "start-work", stage: "work", done: 3, total: 7, context: 84, helpers: [{ name: "Read the tests", since: minutes(4) }, { name: "Check the forms", since: minutes(180) }] };
const moods = {
  work: [working],
  ask: [{ ...chat, lastAt: minutes(6), waiting: true, question: "Shall I also move the old orders to the new table?" }],
  done: [working, { ...chat, discipline: "start-work", stage: "done", done: 7, total: 7 }],
  failed: [working, { ...chat, failed: true }],
  stuck: [{ ...working, total: 22, blocked: 18, context: 20, helpers: [] }],
  wide: [{ ...working, discipline: "start-work", total: 22, blocked: 18, helpers: Array.from({ length: 3 }, () => ({ name: "Look", since: minutes(4) })) }],
  rest: [{ ...chat, lastAt: minutes(300) }]
};
const titles = { work: "OC | Sign-up form", ask: "OC | Move the orders", done: "OC | Tidy the tests", failed: "OC | Update the guide", stuck: "OC | Fill the shop", wide: "OC | Fill the store" };

const reporter = createPaneReporter({ env: { TERN_PANE: pane }, home });
if (titles[mood]) process.stdout.write(`\u001b]0;${titles[mood]}\u0007`);
reporter.report(moods[mood][0]);
// The cursor stays behind the mark of an input line, as in OpenCode. Tern then calls the pane one at the prompt although this still runs.
process.stdout.write(`chat ${mood} is up\n> `);
// A turn ends a little later, when another tab is in front.
setInterval(() => reporter.report(moods[mood].at(-1)), 1500);
