# What LitOpenCode looks like

[README](../README.md) · [한국어](./screens-Ko-KR.md)

This page shows what LitOpenCode prints and draws, so a healthy install looks familiar by the time you get there.

## What you will see on screen

Here is what LitOpenCode prints. Five pictures follow, and each is labelled as a capture or a sample. Every picture comes in a dark and a light version with the same text; your browser shows the one that matches its theme.

**The installer's questions.** Run `litopencode install` in a terminal and each question is a card. A long model list scrolls inside the card, and typing a few letters narrows it. Answered questions fold to one line above.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/install-question-dark.webp" /><img src="./assets/readme/install-question-light.webp" width="694" alt="Terminal window showing litopencode install. Five answered questions are folded to one line each with a green check mark. Below them a card tagged LIT 5/9 and titled Helper model says: Spawned and delegated agents run on this model; Enter takes the highlighted row. Its Filter line reads coder 1 and counts 28 of 260. Twelve model names follow with the third one highlighted, above the key hints: up and down move, Enter choose, Esc clear filter, Ctrl+C stop." /></picture></p>

*Captured from the real `litopencode install` in an isolated shell. The provider and its models are invented for the picture.*

**The finished install.** With `--yes`, `litopencode install` asks nothing. It lists five numbered steps, ticks each one off as it finishes, and ends with a green box. The box says the install is ready and what to do next: restart OpenCode, press Tab and choose lit-loop. Installing with the question cards shows the same five steps and the same next action in cards.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/install-output-dark.webp" /><img src="./assets/readme/install-output-light.webp" width="694" alt="Terminal window showing litopencode install --yes. A list of five numbered steps (01 Resolve, 02 Read, 03 Write, 04 Register, 05 Verify) is followed by each step ticked off, then a green box titled INSTALL READY that reads: Plugin, routes, commands, and skills are ready. Next Restart OpenCode · press Tab · choose lit-loop." /></picture></p>

*Captured from the real `litopencode install --yes` in an isolated shell with an empty config folder. The command also prints a large logo banner above the steps, which the picture leaves out. The last line reports the machine the command ran on.*

**A health check.** `litopencode doctor` prints a long JSON report. Its install block answers the first question, whether everything is wired up, so the picture picks out three lines with `jq`. Three true values mean the plugin and its skills check out.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/doctor-output-dark.webp" /><img src="./assets/readme/doctor-output-light.webp" width="694" alt="Terminal window showing litopencode doctor with its error output discarded, piped to jq with three fields picked out. The output is: ok true, plugin true, skills true." /></picture></p>

*Captured from the real `litopencode doctor` in the same isolated shell, with three fields picked out by `jq`.*

**The first prompt.** When a Lit workflow picks up your prompt, OpenCode shows a toast in the top-right corner for six seconds. It carries the LIT sunset mark down to its horizon line (six rows), the words LIT IGNITED and the name of the workflow that started. It is the quickest sign that the route began; check the result yourself once the work finishes. [What you see when a route starts](#what-you-see-when-a-route-starts) has more.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/ignition-toast-dark.webp" /><img src="./assets/readme/ignition-toast-light.webp" width="694" alt="OpenCode home screen with an amber-edged toast in the top-right corner. Its title reads 🔥 LIT IGNITED, a small LIT mark follows, and its last line reads 🔥 LIT IGNITED · lit-loop 🔥. The prompt box below shows Lit-Loop." /></picture></p>

*Sample output: the toast text comes from the plugin's own activation function, and OpenCode drew it. No model ran. The workflow here is lit-loop; the toast names whichever workflow started.*

**The planner.** `lit-plan` plans and only reads. You can ask OpenCode which permissions it has: `opencode debug agent lit-plan` prints the agent as OpenCode sees it, and `jq` keeps the denied ones. Edit, bash and task are on the list, so the planner cannot change files, run shell commands or hand work to a helper agent. The list names question, plan_enter and plan_exit as well.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/planner-permissions-dark.webp" /><img src="./assets/readme/planner-permissions-light.webp" width="694" alt="Terminal window showing opencode debug agent lit-plan piped to jq. It prints the denied permissions, one per line: question, plan_enter, plan_exit, edit, bash, task." /></picture></p>

*Captured from the real `opencode debug agent lit-plan` in the same isolated shell, with LitOpenCode installed into an empty config folder. `jq` keeps the denied permissions.*

## Watch it in motion

Twenty-two seconds, one word. The film opens on `lit` set huge, shrinks it into a prompt, and follows what LitOpenCode does with it: a toast announces the workflow, the planner shows edit, bash and task locked, each step lands in a record, and a fresh session reads that record and carries on. The windows in the film are drawings of what the README describes, and nothing in it was captured from a live session. The type is [Pretendard](./assets/readme/promo-source/Pretendard-OFL.txt), used under its open font license.

<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/promo-still.webp" /><img src="./assets/readme/promo-preview.webp" width="100%" alt="LitOpenCode promo film: a giant lit with an ember dot shrinks into an OpenCode prompt, and a toast announces the lit-loop workflow. The lit-plan card shows edit, bash and task locking with deny labels. Four nodes, Plan, Build, Verify and Next, fill in beside the litgoal folder. A new session runs /lit-recap and lists Done, Checked and Next step. The closing line reads Keep the work lit." /></picture></p>

[Watch the film as an MP4](./assets/readme/promo.mp4)

## What you see when a route starts

You can tell when a Lit route has started. On OpenCode 1 every reply opens with the LIT sunset mark, drawn down to its horizon line, and OpenCode pops up a warning-style toast for six seconds. If your terminal can draw the mark's glyphs, the toast shows the same six rows above `🔥 LIT IGNITED · <discipline> 🔥`; if it can't, the reply opens with `LIT` and the toast shows just that line. Either way, that's your sign the workflow is under way; check the result yourself once it's done.

<p align="center"><img src="./assets/litopencode-ignition-1600.webp" width="48%" alt="LitOpenCode ignition apparatus" /><img src="./assets/litopencode-continuity-1600.webp" width="48%" alt="LitOpenCode continuity apparatus" /></p>

<p align="center"><a href="./assets/readme/ignition-film.mp4"><img src="./assets/readme/poster.png" width="720" alt="Ignition motion poster" /></a></p>

The poster opens the optional film, so the video only plays when you choose it. The [brand page](./brand.md#ignition-motion) has the film, its GIF and the other artwork.
