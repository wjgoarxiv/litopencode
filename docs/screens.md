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

## What you can make

Most of what LitOpenCode makes, it makes inside OpenCode while you work: a card under the prompt that tracks the run, toasts at the moments that matter, questions that tell you what each answer does, and one report at the end for the steps it refused to take on its own. Every picture down to the last row is that output, taken from the package on one Mac in a throwaway home and project, with a made-up csv-kit task as the subject (the `lit adhd` cards follow a made-up payments-api project, and the recap a made-up csv-tools one).

It starts with the installer. It draws the mark and the five steps it will take, ticks each one off, and ends by telling you what to do next: restart OpenCode, press Tab, choose lit-loop.

<table>
<tr><td width="50%" valign="top"><img src="./assets/readme/showcase-install-banner.webp" width="400" alt="The installer in a terminal: the LIT mark over a sunset and a pink grid, the version, and a boxed plan of five steps with writes beginning at step three." /><br /><b>The installer opens with the mark</b><br /><sub>The sunset LIT mark, the version, and the five steps it will take.</sub></td><td width="50%" valign="top"><img src="./assets/readme/showcase-install-steps.webp" width="400" alt="The five installer steps, each ticked, and a green INSTALL READY box that ends with Restart OpenCode, press Tab, choose lit-loop." /><br /><b>Five steps, five ticks</b><br /><sub>Each step names what it did; the ready box says what comes next.</sub></td></tr>
</table>

Start a request with `lit` and a toast announces the discipline it started. As the work moves, more toasts mark the gates: a goal set, a criterion passed, the work complete, lanes started.

<img src="./assets/readme/showcase-toast-ignition.webp" width="400" alt="An OpenCode toast headed LIT IGNITED with the LIT mark and the line LIT IGNITED, lit-loop." />
<img src="./assets/readme/showcase-toast-gates.webp" width="400" alt="Five toasts: Goal set with three criteria, C1 passed at one of three, Complete at three of three, Lane with two lanes started, and the nudge toward earlier work." />

Before a plan runs, it asks one question and says what each answer does. The goal's check is written out, so you know what "done" will mean.

<img src="./assets/readme/showcase-goal-question.webp" width="800" alt="The plan approval question: Approve plan and start work? (yes / yes goal / no), the goal's check, and one line for each answer saying what it does." />

While it works, the LIT card sits under the prompt. It shows the stage track, the task it is on and the next one, the lanes running in parallel, how full the context window and the plan-usage windows (5h, 1w) are, and a sunset behind the words. It turns amber when the run is waiting for you.

<img src="./assets/readme/showcase-card-lanes.webp" width="800" alt="The LIT card mid-run: stage track at work, task one of three with the next task named, three lanes in parallel, the context window and the plan-usage windows, and a sunset." />
<img src="./assets/readme/showcase-card-loop.webp" width="800" alt="The LIT card for lit-loop at criterion one of three, with the next criterion named." />
<img src="./assets/readme/showcase-card-turn.webp" width="800" alt="The LIT card in amber, headed YOUR TURN, saying it is waiting for your answer." />

Walk away and the run finishes without asking. When you type `start-work <plan>`, LitOpenCode first saves a restore point of your files, then runs every local step and refuses only a short list: a push, a publish, a tag, a version bump, a reset, a commit outside the plan's `Run charter`, a secret or settings file, a write outside the project, a download piped into a shell, and any command that asks for administrator rights. The plan's own check ends the run, and one report says what was done, what was refused and how to restore: `litopencode start-work restore <work-id>` puts your files back as they were, and `--exact` also removes the files the run made. If no restore point can be saved (no git, or a project over 500 MB), the run asks instead. To make it ask every time, run `litopencode autonomy ask`; `litopencode autonomy zero-touch` switches back and `litopencode autonomy` shows the setting. In the asking run, which is also the one an agent starts on its own, steps that reach outside the project wait in one inbox at the end, each shown in full, with the answers that settle them; the next picture shows that inbox.

<img src="./assets/readme/showcase-inbox.webp" width="800" alt="The end-of-run inbox of the asking run, newest first: four parked steps (git push, npm publish, git tag, npm version patch), and the answers lit approve x, lit deny, lit clear, lit skip-row and lit pause." /> <img src="./assets/readme/showcase-end-report.webp" width="800" alt="The end report of a no-question run: three of four rows done, the publish row blocked, four steps skipped and not run (npm version patch, git tag, npm publish, git push), and the restore command litopencode start-work restore 2026-10-13-quoted-commas. Nothing waits for an answer." />
<img src="./assets/readme/showcase-card-done.webp" width="800" alt="The LIT card at COMPLETE, three of three criteria, with the sunset dimmed." />

Coming back from a break, `lit adhd` answers in about six lines: what changed, the one thing to do now, and what to type. It answers in Korean by default; add `--en` (or say "in English") for the English card.

<img src="./assets/readme/showcase-adhd-en.webp" width="400" alt="The English lit adhd card, from `lit adhd --en`: since 09:10 one finished and one waiting on you; do now answer the question in the Refund webhook retries session; nothing to type, you answer in that session." />
<img src="./assets/readme/showcase-adhd-ko.webp" width="400" alt="The same card in Korean, which plain `lit adhd` gives: what changed, the one thing to do now, and what to type." />

`lit adhd recap` draws the whole project, for when you have been away longer. The picture is the drawing a terminal gets; in the chat the same five parts arrive as Markdown.

<img src="./assets/readme/showcase-recap-en.webp" width="800" alt="lit adhd recap for a made-up csv-tools project: a one-line summary, a road with three finished plans and the next one before the north star, nothing running, one question waiting for you, two gauges (2 of 3 bars with a pass, 4 of 7 roadmap rows) and one next step, start-work plans/release-1-0.md." />

Decks, Word documents, drawings, interface pages and 3D scenes come from the extension pack, [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills); the four pictures below were made with it, on made-up example data. To add the pack, see [Extensions](../README.md#extensions).

<table>
<tr><td width="33%" valign="top"><img src="./assets/readme/showcase-deck.webp" width="260" alt="Contact sheet of a nine-slide computational-brutalism deck on a hydrate rig: a dark cover, a KPI row, a native line chart of pressure drop for three runs, a results table, a two-column comparison, four numbered steps, a dark statement slide, an approval box and an appendix." /><br /><b>lit-pptx</b> · nine slides, computational brutalism</td><td width="33%" valign="top"><img src="./assets/readme/showcase-ui.webp" width="260" alt="A run monitor page for a hydrate rig: a side menu, four figure cards for reactor pressure, liquid temperature, gas uptake and induction time, a line chart of pressure drop with an induction marker at 30 minutes, an alarms list with coloured status dots and a control loop panel." /><br /><b>frontend-ui-ux</b> · a run monitor page</td><td width="33%" valign="top"><img src="./assets/readme/showcase-pid-reactor-feed.webp" width="260" alt="An A2 P&amp;ID of a reactor feed train with the equipment drawn in its real shapes: feed tank TK-101, pump P-101, heater E-101, stirred reactor R-101, control valves TV-201 and LV-101, relief valve PSV-101, a legend and a title block." /><br /><b>lit-schematic</b> · pack example, a P&amp;ID on one A2 sheet</td></tr>
<tr><td colspan="3" valign="top"><img src="./assets/readme/showcase-lab-rig-render.webp" width="780" alt="Photoreal render of a gas hydrate lab rig: a bench with a syringe pump, a gas chromatograph and a view cell in a glass water bath, a red gas cylinder at one end and a chiller joined to the bath by two black hoses." /><br /><b>3d-plant</b> · pack example, a 3D render of a lab rig built from its P&amp;ID. Rendering needs Blender, which the pack does not install</td></tr>
</table>

## Watch it in motion

Twenty-two seconds, one word. The film opens on `lit` set huge, shrinks it into a prompt, and follows what LitOpenCode does with it: a toast announces the workflow, the planner shows edit, bash and task locked, each step lands in a record, and a fresh session reads that record and carries on. The windows in the film are drawings of what the README describes, and nothing in it was captured from a live session. The type is [Pretendard](./assets/readme/promo-source/Pretendard-OFL.txt), used under its open font license.

<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/promo-still.webp" /><img src="./assets/readme/promo-preview.webp" width="100%" alt="LitOpenCode promo film: a giant lit with an ember dot shrinks into an OpenCode prompt, and a toast announces the lit-loop workflow. The lit-plan card shows edit, bash and task locking with deny labels. Four nodes, Plan, Build, Verify and Next, fill in beside the litgoal folder. A new session runs /lit-recap and lists Done, Checked and Next step. The closing line reads Keep the work lit." /></picture></p>

[Watch the film as an MP4](./assets/readme/promo.mp4)

## What you see when a route starts

You can tell when a Lit route has started. On OpenCode 1 every reply opens with the LIT sunset mark, drawn down to its horizon line, and OpenCode pops up a warning-style toast for six seconds. If your terminal can draw the mark's glyphs, the toast shows the same six rows above `🔥 LIT IGNITED · <discipline> 🔥`; if it can't, the reply opens with `LIT` and the toast shows just that line. Either way, that's your sign the workflow is under way; check the result yourself once it's done.

<p align="center"><img src="./assets/readme/showcase-toast-ignition.webp" width="400" alt="An OpenCode toast headed LIT IGNITED with the LIT mark and the line LIT IGNITED, lit-loop." /></p>

The [brand page](./brand.md) has the cover, the social preview and the other artwork.
