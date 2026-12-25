# LitOpenCode skills and commands

[README](../README.md) · [한국어](./skills-Ko-KR.md) · [Guide](./guide.md) · [Workflow reference](./reference.md)

Everything LitOpenCode installs, with a picture of what each skill makes. The README lists only the few that most people start with.

## Commands

Add `lit` to a prompt, or type a slash command. These are the ones you'll use most:

| Type | What happens |
| --- | --- |
| `lit` at the end of a prompt, `/lit`, or `/litwork` | Start a task with a clear scope, build it, and record what was checked. |
| `lit-plan` or `/lit-plan` (or Tab, then `lit-plan`) | Makes a plan before any code and waits for explicit user confirmation. The planner cannot edit files, run shell or delegate. |
| `/start-work <approved-plan>` | Execute an approved plan. A run you start asks nothing: it saves a restore point first, refuses only a short list and reports at the end ([guide](./guide.md#leaving-a-run-to-finish-by-itself)). |
| `/review-work` | Review a plan after `lit-plan`, or the finished work after `lit-loop` or `/start-work`. It picks from what exists; `/review-work plan` or `/review-work work` forces one. |
| `lit brainstorm …`, `lit ideation …`, `lit idea …` or `/lit-brainstorm` | Open an unsettled question into options, narrow them to a short list, and hand the pick to `deep-interview` or `lit-plan`. It never builds. |
| `lit hijack …`, `lit hijacking …` or `/lit-hijack` | Port the mechanism in someone else's published work (posts, articles, repos, PDFs, transcripts) into your own skill or system. It captures sources with provenance, gates the licence, writes a source-free spec, builds apart from the sources and proves the result on the real surface. |
| `lit now` or `/lit-now` | Where this session stands and what you do now, or "nothing, you can wait". A new session shows the `lit adhd` card. "What should I do now?" as the whole message does the same. |
| `lit adhd …`, `lit rewind …` or `/lit-adhd` | Pick up where you left off. A six-line card: what changed since you last looked, the one thing to do now and the exact text to type, why, what else waits, and which sessions it read. `go` follows the step; `lit adhd detail` shows the KPI board and `lit adhd recap` draws the whole project: finished plans, what is running, what waits for you, the distance to the goal and one next step. |
| `ultra-brainstorm …` or `/ultra-brainstorm` | Brainstorm with a hundred or more cheap idea lanes. It asks how many first, with a cost line, then shows a judged top list and lets you pick. It never builds. |
| `lit team …` or `/lit-team` | Hand the session a goal and it runs a small team for you: it splits the work, briefs each member, checks on them, merges and re-checks, and gives you one report. Members never commit or push. |
| `/litgoal` | Set and keep the finish line. `lit-loop` and `/start-work` run toward it. |
| `handoff` or `/lit-handoff` | Leave resumable context: the current result and the next step, for another session. |
| `/lit-recap` | Moved into lit-adhd; it opens the recap view. |
| `/litresearch` or `/lit-research` | Research with a source for each claim. Helpers work in parallel when OpenCode allows it, and one after another when it doesn't. |
| `/lit-code`, `/debugging`, `/refactor` | Get coding, debugging, or refactoring guidance. |
| `/lit-humanizer` | Rewrites stiff English or Korean prose, keeping the facts, the writer's voice and the qualifiers that matter. |
| `/review-plan` | Reviews a saved plan, including who runs each row. |
| `/rules` | Loads the repository rules, once per session and again for files you edit. |
| `/lit-korean` | Improve Korean prose without changing its meaning. |
| `/lit-scientific-visualization` | Say where the figure skill went and give its OpenCode install line. |

A bare `handoff`, typed on its own, works the same as `/lit-handoff`. To have the handoff written for you when the conversation fills up, see [Automatic handoff](./guide.md#automatic-handoff).

A route sets the work up; the model inside OpenCode does it. When the reply says a step ran or a visual check passed, open the file or the page and see for yourself before you rely on it.

Autoresearch, Autoconference, Wikify, UI/UX, and the two-lane repository rules engine are in the [full route and skill reference](./reference.md#core-commands). Old skill names keep working as aliases for one release; the [migration notes](./migration.md#skill-id-renames) list them.

## Skills at a glance

Each row shows what a skill produces, how to open it, and what you get.

<table>
<tr><th>What it looks like</th><th>Skill</th><th>What you get</th></tr>
<tr>
<td><img src="./assets/skills/litwork.webp" width="240" alt="Add lit to a request. The work goes Frame, Ground, Plan, Execute, Verify, Review, Recap." /></td>
<td><code>litwork</code> · <code>workflow-loop</code><br /><sub><code>lit</code> · <code>/litwork</code></sub></td>
<td>Add <code>lit</code> to a request. The work goes Frame, Ground, Plan, Execute, Verify, Review, Recap.</td>
</tr>
<tr>
<td><img src="./assets/skills/durable-litgoal.webp" width="240" alt="Sets and keeps the finish line: one goal with checkable criteria, kept on disk, and mirrored to OpenCode 2.2's native goal when the host has one. lit-loop and start-work run toward it." /></td>
<td><code>litgoal</code><br /><sub><code>/litgoal</code> · <code>/lit-goal</code></sub></td>
<td>Sets and keeps the finish line: one goal with checkable criteria, kept on disk, and mirrored to OpenCode 2.2's native goal when the host has one. <code>lit-loop</code> and <code>start-work</code> run toward it.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-plan.webp" width="240" alt="A checklist that stops at an approval gate. The lit-plan agent cannot edit files or run shell commands." /></td>
<td><code>lit-plan</code><br /><sub><code>/lit-plan</code></sub></td>
<td>A checklist that stops at an approval gate. The lit-plan agent cannot edit files or run shell commands.</td>
</tr>
<tr>
<td><img src="./assets/skills/start-work.webp" width="240" alt="Runs an approved plan one slice at a time, and stops if its approval or plan revision has gone out of date." /></td>
<td><code>start-work</code><br /><sub><code>/start-work</code></sub></td>
<td>Runs an approved plan one slice at a time, and stops if its approval or plan revision has gone out of date.</td>
</tr>
<tr>
<td><img src="./assets/skills/review-work.webp" width="240" alt="Reviews a plan before start-work, or the finished work from five angles; lists findings worst first and marks each angle pass, fail or not run." /></td>
<td><code>review-work</code><br /><sub><code>/review-work</code> · <code>/review-work plan</code> · <code>/review-work work</code></sub></td>
<td>Two modes, picked from what exists or forced by you: plan review before <code>start-work</code>, work review after it. Work review checks from five angles, lists findings worst first, and marks each angle pass, fail or not run.</td>
</tr>
<tr>
<td><img src="./assets/skills/litresearch.webp" width="240" alt="Researches in rounds and keeps a source for each claim, along with what is still uncertain." /></td>
<td><code>litresearch</code><br /><sub><code>lit research &lt;question&gt;</code> · <code>/litresearch</code></sub></td>
<td>Researches in rounds and keeps a source for each claim, along with what is still uncertain.</td>
</tr>
<tr>
<td><img src="./assets/skills/doctor-installer.webp" width="240" alt="Installs LitOpenCode into OpenCode. --dry-run previews the change and writes nothing." /></td>
<td><code>doctor-installer</code><br /><sub><code>litopencode install</code> · <code>litopencode doctor</code></sub></td>
<td>Installs LitOpenCode into OpenCode. <code>--dry-run</code> previews the change and writes nothing.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-fetch.webp" width="240" alt="Checks where the request can go, fetches the public page, then names the outcome, such as success, not found or paywall." /></td>
<td><code>lit-fetch</code><br /><sub><code>/lit-fetch</code> · <code>litopencode fetch-public &lt;url&gt; --json</code></sub></td>
<td>Checks where the request can go, fetches the public page, then names the outcome, such as success, not found or paywall.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-init.webp" width="240" alt="Writes sparse AGENTS.md guides, only where the code needs one." /></td>
<td><code>lit-init</code><br /><sub><code>/lit-init</code></sub></td>
<td>Writes sparse AGENTS.md guides, only where the code needs one.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-crucible.webp" width="240" alt="Pressure-tests a brief before planning. Only the risks that survive critique reach the plan." /></td>
<td><code>lit-crucible</code><br /><sub><code>/lit-crucible</code></sub></td>
<td>Pressure-tests a brief before planning. Only the risks that survive critique reach the plan.</td>
</tr>
<tr>
<td><img src="./assets/skills/refactor.webp" width="240" alt="Restructures code while tests pin its behavior before and after every step." /></td>
<td><code>refactor</code><br /><sub><code>/refactor</code></sub></td>
<td>Restructures code while tests pin its behavior before and after every step.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-burnoff.webp" width="240" alt="Cleans AI-written bloat out of a change set after tests lock what it does." /></td>
<td><code>lit-burnoff</code><br /><sub><code>/lit-burnoff</code></sub></td>
<td>Cleans AI-written bloat out of a change set after tests lock what it does.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-burnoff-file.webp" width="240" alt="Cleans one just-edited file against its own diff." /></td>
<td><code>lit-burnoff-file</code><br /><sub><code>/lit-burnoff-file</code></sub></td>
<td>Cleans one just-edited file against its own diff.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-code.webp" width="240" alt="Writes the smallest code that does the job, with Given/When/Then tests and a note of what it cleaned up." /></td>
<td><code>lit-code</code><br /><sub><code>/lit-code</code></sub></td>
<td>Writes the smallest code that does the job, with Given/When/Then tests and a note of what it cleaned up.</td>
</tr>
<tr>
<td><img src="./assets/skills/debugging.webp" width="240" alt="Reproduces the bug, tests at least three explanations, and fixes only the confirmed cause." /></td>
<td><code>debugging</code><br /><sub><code>/debugging</code></sub></td>
<td>Reproduces the bug, tests at least three explanations, and fixes only the confirmed cause.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-commit.webp" width="240" alt="Splits your changes into atomic commits in the repo's own style and leaves unrelated work alone." /></td>
<td><code>lit-commit</code><br /><sub><code>/lit-commit</code></sub></td>
<td>Splits your changes into atomic commits in the repo's own style and leaves unrelated work alone.</td>
</tr>
<tr>
<td><img src="./assets/skills/lsp.webp" width="240" alt="Reads errors and warnings from the language server OpenCode already runs; LitOpenCode brings none of its own." /></td>
<td><code>lsp</code><br /><sub><code>/lsp</code></sub></td>
<td>Reads errors and warnings from the language server OpenCode already runs; LitOpenCode brings none of its own.</td>
</tr>
<tr>
<td><img src="./assets/skills/lsp-setup.webp" width="240" alt="Proposes one install command when no server covers a file type, then waits for your approval." /></td>
<td><code>lsp-setup</code><br /><sub><code>/lsp-setup</code></sub></td>
<td>Proposes one install command when no server covers a file type, then waits for your approval.</td>
</tr>
<tr>
<td><img src="./assets/skills/rules.webp" width="240" alt="Loads repository rules in two lanes: once for the session, and again for files you edit." /></td>
<td><code>rules</code><br /><sub><code>/rules</code></sub></td>
<td>Loads repository rules in two lanes: once for the session, and again for files you edit.</td>
</tr>
<tr>
<td><img src="./assets/skills/deep-interview.webp" width="240" alt="Asks one question at a time until it's clear what the work won't touch and which calls need your approval." /></td>
<td><code>deep-interview</code><br /><sub><code>/deep-interview</code></sub></td>
<td>Asks one question at a time until it's clear what the work won't touch and which calls need your approval.</td>
</tr>
<tr>
<td><img src="./assets/skills/structural-search.webp" width="240" alt="Confirms the search engine works, then finds code by its syntax shape. Plain text matches are labelled TEXTUAL." /></td>
<td><code>structural-search</code><br /><sub><code>/structural-search</code></sub></td>
<td>Confirms the search engine works, then finds code by its syntax shape. Plain text matches are labelled TEXTUAL.</td>
</tr>
<tr>
<td><img src="./assets/skills/browser-drive.webp" width="240" alt="Checks that a browser driver is installed, then works a real page. Without one, it tells you." /></td>
<td><code>browser-drive</code><br /><sub><code>/browser-drive</code></sub></td>
<td>Checks that a browser driver is installed, then works a real page. Without one, it tells you.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-humanizer.webp" width="240" alt="Rewrites stiff model prose in English or Korean, keeping the facts and honest hedges and cutting the filler." /></td>
<td><code>lit-humanizer</code><br /><sub><code>/lit-humanizer</code></sub></td>
<td>Rewrites stiff model prose in English or Korean, keeping the facts and honest hedges and cutting the filler.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-recap.webp" width="240" alt="A read-only summary: done, in progress, blocked, where the evidence is, what comes next." /></td>
<td><code>lit-adhd recap</code><br /><sub><code>/lit-recap</code></sub></td>
<td>A read-only map of the project: finished plans, what is running, what waits for you, the distance to the goal, and one next step. With a session id it reads back that session. It used to be lit-recap and is now a view of lit-adhd.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-comprehend.webp" width="240" alt="An explainer page for agent-written work: intuition first, then the walkthrough, then a short quiz." /></td>
<td><code>lit-comprehend</code><br /><sub><code>/lit-comprehend</code></sub></td>
<td>An explainer page for agent-written work: intuition first, then the walkthrough, then a short quiz.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-handoff.webp" width="240" alt="Type handoff to get a continuation file the next session can read and resume from." /></td>
<td><code>lit-handoff</code><br /><sub><code>handoff</code> · <code>/lit-handoff</code></sub></td>
<td>Type <code>handoff</code> to get a continuation file the next session can read and resume from.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-scientific-visualization.webp" width="240" alt="A journal-sized figure with vector and 600 DPI exports. The chart type follows the data." /></td>
<td><code>lit-scientific-visualization</code><br /><sub>moved to wjgoarxiv-skills</sub></td>
<td>A journal-sized figure with vector and 600 DPI exports. The chart type follows the data.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-diagram-drawer.webp" width="240" alt="A checked, editable diagram for slides and documents, with PNG and Office-safe SVG exports." /></td>
<td><code>lit-diagram-drawer</code><br /><sub>moved to wjgoarxiv-skills</sub></td>
<td>A checked, editable diagram for slides and documents, with PNG and Office-safe SVG exports.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-schematic.webp" width="240" alt="A P&ID, apparatus figure or isometric cutaway of real equipment, drawn as editable SVG with PDF and 600 DPI PNG exports." /></td>
<td><code>lit-schematic</code><br /><sub>moved to wjgoarxiv-skills</sub></td>
<td>A P&amp;ID, apparatus figure or isometric cutaway of real equipment, drawn as editable SVG with PDF and 600 DPI PNG exports, checked by a QA gate and by looking at the render.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-pptx.webp" width="240" alt="Ask for slides with lit and get an editable PowerPoint deck from a Markdown source, drawn in one of thirteen design directions that the skill picks and names before building. A deck-wide QA gate and a rendered check follow. It is also in the skill picker." /></td>
<td><code>lit-pptx</code><br /><sub>moved to wjgoarxiv-skills</sub></td>
<td>Ask for slides with <code>lit</code> and get an editable PowerPoint deck from a Markdown source, drawn in one of thirteen design directions that the skill picks and names before building. A deck-wide QA gate and a rendered check follow. It is also in the skill picker.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-docx.webp" width="240" alt="Ask for a report with lit and get a quiet, print-ready Word file with its Markdown source, set in one of six document styles that the skill names before writing. Journal profiles stay available. A gate checks the rendered pages. It is also in the skill picker." /></td>
<td><code>lit-docx</code><br /><sub>moved to wjgoarxiv-skills</sub></td>
<td>Ask for a report with <code>lit</code> and get a quiet, print-ready Word file with its Markdown source, set in one of six document styles that the skill names before writing. Journal profiles stay available. A gate checks the rendered pages. It is also in the skill picker.</td>
</tr>
<tr>
<td><img src="./assets/skills/autoresearch.webp" width="240" alt="An approved, budgeted experiment loop. Each round changes one thing and keeps or reverts it." /></td>
<td><code>autoresearch</code><br /><sub><code>/autoresearch</code> · <code>/autoresearch-&lt;mode&gt;</code></sub></td>
<td>An approved, budgeted experiment loop. Each round changes one thing and keeps or reverts it.</td>
</tr>
<tr>
<td><img src="./assets/skills/autoconference.webp" width="240" alt="A budgeted research conference: separate researchers, reviewers, and a synthesis that keeps disagreement." /></td>
<td><code>autoconference</code><br /><sub><code>/autoconference</code> · <code>/autoconference-&lt;mode&gt;</code></sub></td>
<td>A budgeted research conference: separate researchers, reviewers, and a synthesis that keeps disagreement.</td>
</tr>
<tr>
<td><img src="./assets/skills/wikify.webp" width="240" alt="Keeps reviewed project knowledge on disk and answers later questions from it, with sources." /></td>
<td><code>wikify</code><br /><sub><code>/wikify-ingest</code> · <code>/wikify-query</code></sub></td>
<td>Keeps reviewed project knowledge on disk and answers later questions from it, with sources.</td>
</tr>
<tr>
<td><img src="./assets/skills/frontend-ui-ux.webp" width="240" alt="Builds a working interface and checks it with a measured probe in seven views: four widths, dark, reduced motion and 200% zoom. Open it from the skill picker." /></td>
<td><code>frontend-ui-ux</code><br /><sub>moved to wjgoarxiv-skills</sub></td>
<td>Builds a working interface and checks it with a measured probe in seven views: four widths, dark, reduced motion and 200% zoom. Open it from the skill picker.</td>
</tr>
<tr>
<td><img src="./assets/skills/readme-studio.webp" width="240" alt="A factual README with an inspected cover and outlined type. Open it from the skill picker." /></td>
<td><code>readme-studio</code><br /><sub>moved to wjgoarxiv-skills</sub></td>
<td>A factual README with an inspected cover and outlined type. Open it from the skill picker.</td>
</tr>
<tr>
<td><img src="./assets/skills/lit-typographic-motion.webp" width="240" alt="Ask for a video with lit. It asks one question for path, style, format and register, writes a treatment, then draws a stage page or sets the words in motion; films are rich by default, with their own layered score and an optional Blender 3D plate, and pass their checks and a look-over before you get them. It is also in the skill picker." /></td>
<td><code>lit-typographic-motion</code><br /><sub>moved to wjgoarxiv-skills</sub></td>
<td>Ask for a video with <code>lit</code>. It writes a treatment, then draws a stage page or sets the words in motion; the film passes its checks and a look-over before you get it. Ask for a README cover and you get a silent loop with no visible seam, checked on the WebP file itself. It is also in the skill picker.</td>
</tr>
<tr>
<td><img src="./assets/skills/visual-qa.webp" width="240" alt="Looks at the real screen and shows you what it saw; it gets no permission to change files. Open it from the skill picker." /></td>
<td><code>visual-qa</code><br /><sub>moved to wjgoarxiv-skills</sub></td>
<td>Looks at the real screen and shows you what it saw; it gets no permission to change files. Open it from the skill picker.</td>
</tr>
<tr>
<td><img src="./assets/skills/automatic-guards.webp" width="240" alt="Runs on its own: registers the LitOpenCode agents, checks comments after edits, and blocks unscoped “always better” claims." /></td>
<td><code>agent-roster</code> · <code>reference-benchmark-claims</code> · <code>native-goal-verdict</code> · <code>search-workflow-ideas</code> · <code>release-guardrails</code> · <code>comment-checker</code> · <code>tool-guards</code><br /><sub>runs on its own</sub></td>
<td>Runs on its own: registers the LitOpenCode agents, checks comments after edits, and blocks unscoped “always better” claims.</td>
</tr>
</table>

## How the plugin works

OpenCode loads the plugin when it reads its config. From then on, when you send a prompt or a command, LitOpenCode decides which workflow fits and which installed skills it needs. As the work moves along, its tools and hooks write down what happened in your project, and that record is what you read when you come back.

```mermaid
flowchart TD
    Config["OpenCode config: opencode.json / opencode.jsonc"] --> Plugin["LitOpenCode plugin"]
    Plugin --> Routes["Agents and chat / command routes"]
    Plugin --> Tools["lit / litwork / start-work tools"]
    Plugin --> Hooks["Message, tool and session hooks"]
    Routes --> Skills["Installed skills and canonical references"]
    Tools --> Records["Project records: .litopencode/litgoal/"]
    Hooks -->|Work lifecycle events| Records
    Records -->|Explicit recap| Routes
    classDef host fill:#080D14,stroke:#F2EFDF,color:#F2EFDF
    classDef lit fill:#080D14,stroke:#FF6337,color:#F2EFDF
    classDef local fill:#080D14,stroke:#D7F75B,color:#F2EFDF
    class Config host
    class Plugin,Routes,Tools,Hooks lit
    class Skills,Records local
```

Follow one prompt through. The activation hook sees `lit` and raises the LIT IGNITED mark, then hands the turn to an agent: `lit-loop` for a task you want done now, `lit-plan` when the job needs a plan first, `lit-implement` once a plan is approved. The planner can read but cannot edit files or run a shell. The agent works through the plugin's tools, writes its criteria and evidence into `.litopencode/litgoal/`, and sends the change to `/review-work`, which checks it in five lanes. Every turn also carries your repository rules and the reader contract, which the system-prompt hook adds before the model starts.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/lit-route.en.dark.png" /><source media="(prefers-color-scheme: light)" srcset="./assets/readme/lit-route.en.light.png" /><img src="./assets/readme/lit-route.en.light.png" width="900" alt="A prompt with lit or /lit reaches the activation hook, which shows the LIT IGNITED toast and passes the workflow to an agent (lit-loop, lit-plan or lit-implement; lit-plan cannot edit files or run shell). The agent calls the tools lit, litwork, start-work, review-work and wikify, with skills loaded from ~/.config/opencode/skills. It writes to your project's record in .litopencode/litgoal/ and .litopencode/plans/, which /lit-recap and the next session read back. /review-work returns a pass, fail or blocked verdict from five lanes: scope, tests, package, security and surface. A lower band shows the same route on two hosts: OpenCode 1 through chat.message, command.execute.before, experimental.chat.system.transform and tool.execute.before/after; OpenCode 2 through the session hooks prompt, context and compaction, the tool hooks execute.before/after and the permission hook evaluate." /></picture></p>

OpenCode 1 and OpenCode 2 can share a machine, and they load plugins in different ways. `litopencode install` reads the npm package behind `opencode` and `opencode2` to tell which you have, starting neither, and takes the path that suits each. The [guide](./guide.md#install) says what install changes on each.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/two-hosts.en.dark.png" /><source media="(prefers-color-scheme: light)" srcset="./assets/readme/two-hosts.en.light.png" /><img src="./assets/readme/two-hosts.en.light.png" width="900" alt="litopencode install finds each host by reading the npm package behind opencode and opencode2, starting neither, then asks which OpenCode is present (both, when both are there). OpenCode 1: register the plugin with opencode plugin --global, then add the TUI entry in tui.json. OpenCode 2: the host fetches the package, so install never runs opencode plugin there and clears duplicate entries from the plugins key and cli.json, keeping a backup. Both paths meet in one config folder, ~/.config/opencode, holding opencode.jsonc with one plugin entry, command/<id>.md, skills/<id>/, litopencode.json model routes and a marked AGENTS.md block it asks about first; permissions and policies are never written. A lower band compares what looks different: on OpenCode 1 the LIT IGNITED mark appears in the answer, toasts come from the server plugin and the ledger carries the work; on OpenCode 2 the mark is a line under the prompt, toasts come from the TUI plugin, and from 2.2 lit loop and /start-work set /goal."></picture></p>

If you think in process flow sheets, here is the loop drawn as one. Requests enter on the left, and the plan drum feeds the build reactor through `/start-work`, whose output passes the review column. A controller reads the lane verdicts and sets the diverter: passing changes leave, a failed lane returns to the build, and evidence collects in the ledger `lit adhd recap` reads later.

<p align="center"><picture><source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="./assets/readme/lit-plant.en.dark.png" /><source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/lit-plant.en.png" /><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/lit-plant-loop.en.dark.webp" /><source media="(prefers-color-scheme: light)" srcset="./assets/readme/lit-plant-loop.en.webp" /><img src="./assets/readme/lit-plant-loop.en.webp" width="900" alt="A process flow sheet of LitOpenCode. A lit prompt enters the activation hook. Stream 2 goes up to the plan drum (lit-plan, edit, shell and subagent denied), whose approved plan, stream 3, feeds the build reactor (lit-loop); a bare lit task goes straight in as stream 4. The reactor feeds the review column (/review-work, five lanes: scope, tests, package, security, surface). Controller AIC-101 reads the lane verdicts and sets a three-way diverter: stream 7 leaves as Done, stream 8 returns the failed lane to the build. Evidence streams 9 and 10 run to the ledger tank in your project's .litopencode/ folder, and stream 11 carries the record to /lit-recap. A stream table and a key for request, work in progress, passed, rework, evidence and lane verdicts sit below." /></picture></p>

## Moved to wjgoarxiv-skills

The skills that made files and pictures moved to wjgoarxiv-skills, a separate collection grouped into families, so you install only the ones you use and LitOpenCode stays light. Each old name stays behind as a short pointer; the seven 3D scenes skills (rendering needs Blender, which the pack does not install) are new and have no pointer, so `litopencode extensions` installs them from the pack question or `--family 3dscenes`. OpenCode's skill picker, a `lit` request for a deck, report, diagram, P&ID or film, interface requests in chat and `/lit-scientific-visualization` all still land on it, and it tells you where the skill went and how to put it back.

| Skill | Family in wjgoarxiv-skills |
| --- | --- |
| `lit-pptx` | `decks` |
| `lit-docx` | `documents` |
| `lit-xlsx` | `sheets` |
| `lit-diagram-drawer` | `figures` |
| `lit-schematic` | `figures` |
| `lit-scientific-visualization` | `figures` |
| `frontend-ui-ux` | `design` |
| `visual-qa` | `design` |
| `lit-typographic-motion` | `video-covers` |
| `readme-studio` | `video-covers` |
| `3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`, `3d-plant` | `3dscenes` |

LitOpenCode can install a copy for you. `litopencode extensions install lit-docx` checks for a same-name skill in the other folders OpenCode reads and stops if it finds one, then prints what it would do. In a terminal it asks `Install now? [y/N]` (Enter is No); a yes, or `--yes`, moves the pointer aside, copies the shelf's OpenCode edition in and writes the receipt. It fetches the shelf with git into its own cache, or uses `--from <clone>`. `update` and `remove` ask the same way, `prune-backups` writes only with `--yes`, and `--dry-run`, CI and piped runs never ask. When a pointer loads in a session, the agent asks one yes or no and runs this command itself on a yes. The steps below are the same work done by hand, and stay as the fallback.

| Command | What it does |
| --- | --- |
| `litopencode extensions list` | Shows each of the seventeen: installed, still a pointer, or your own folder |
| `litopencode extensions install lit-docx` | Prints its plan, asks in a terminal, then installs. Stops first when OpenCode's other skill folders hold a same-name skill, and names it |
| `litopencode extensions check` | Reports copies that need a look; writes nothing |
| `litopencode extensions update` | Reinstalls the ones whose source changed, and asks the same way |
| `litopencode extensions prune-backups` | Lists the backup folders, and deletes them only with `--yes` |
| `litopencode extensions remove lit-docx` | Moves the folder into the backups, only when it carries the receipt |

Without a global install, put `npm exec --package @litfamily/litopencode@latest --` in front. The end of `litopencode install` and of an interactive `litopencode update` offers the whole pack with one y/N: Enter is No, and a No is remembered. A run without a terminal prints one line, and the first session after it asks once. Start a new session after installing a skill. `litopencode doctor` prints an `EXTENSIONS` line that sums up `litopencode extensions check`. Updating from 1.0.43 or earlier? The [guide](./guide.md#updating-from-1043-or-earlier) says what the update backs up.

### Install one by hand

OpenCode keeps one skill per name and loads two same-name folders in no fixed order, so the copy replaces the pointer folder instead of sitting beside it. Clone the collection once from https://github.com/wjgoarxiv/wjgoarxiv-skills, then, for one skill, run four lines. The first only lists the same-name folders OpenCode reads (`~/.agents/skills` and `~/.claude/skills` too, and a project's `.opencode/`, `.agents/` and `.claude/` skills); move any copy outside `~/.config/opencode/skills` out of the way. The second moves the pointer folder whole into a dated folder under `~/.config/opencode/extension-backups/`, which neither OpenCode 1 nor OpenCode 2 reads skills from, so nothing is deleted. The third copies the extension in. The fourth writes `.litfamily-extension.json` inside it, a receipt naming the id, source, variant and install time that OpenCode ignores.

```sh
ls -d ~/.config/opencode/skills/lit-docx ~/.agents/skills/lit-docx ~/.claude/skills/lit-docx 2>/dev/null
d=~/.config/opencode/extension-backups/$(date +%Y%m%d-%H%M%S); [ ! -e ~/.config/opencode/skills/lit-docx ] || { mkdir -p "$d" && mv ~/.config/opencode/skills/lit-docx "$d/"; }
mkdir -p ~/.config/opencode/skills && cp -R "<path to your wjgoarxiv-skills clone>/variants/litopencode/lit-docx" ~/.config/opencode/skills/lit-docx
printf '{"id":"%s","source":"%s","variant":"litopencode","installed_at":"%s"}\n' lit-docx "<path to your wjgoarxiv-skills clone>/variants/litopencode/lit-docx" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > ~/.config/opencode/skills/lit-docx/.litfamily-extension.json
```

Use the same four lines with another skill's name, and run them again to update a copy. The film skill, `lit-typographic-motion`, then needs its fonts and pinned engine packages once, from a normal terminal: `node ~/.config/opencode/skills/lit-typographic-motion/runtime.mjs install`. `litopencode install` and its auto-update leave a folder they did not write alone, and `litopencode doctor` lists it as preserved. To remove a copy, run the second line alone; `litopencode install` then brings the pointer back.

## Writing and the browser

Use `/lit-humanizer` when a piece of writing needs a real rewrite or a careful read. It keeps the meaning, the writer's voice, and the qualifiers that matter. The older commands `/lit-korean`, `/text-naturalization`, `/text-neutralization` and `/korean-ai-slop-remover` still work and lead to the same place. It also watches what the agent writes. When the agent is about to save a supported text file with obvious drafting leftovers in it, the write is stopped; weaker style signals only come back as advice. Word and PowerPoint files, and PDFs whose text can be extracted, are checked right after they're created.

`browser-drive` needs the `agent-browser` engine from [vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser), which you install yourself: run `npm install -g agent-browser`, then `agent-browser install`, and check the result with `node skills/browser-drive/scripts/capability-probe.mjs`. The lowest version it has been checked with is 0.34.0. A newer, well-formed version is accepted and reported as newer than that.
