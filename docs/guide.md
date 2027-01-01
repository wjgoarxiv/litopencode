# LitOpenCode guide

[README](../README.md) · [한국어](./guide-Ko-KR.md) · [Skills and commands](./skills.md) · [Screens](./screens.md) · [Workflow reference](./reference.md)

The README keeps the short version. This guide has the rest of what a user needs: what install asks and changes, how a first task and a planned task run, automatic handoff, safety and updates, troubleshooting, and a full uninstall.

## Install

You need Node.js with npm, and OpenCode. Then run:

```sh
LIT_PACKAGE='@litfamily/litopencode@latest'
npm exec --package "$LIT_PACKAGE" -- litopencode install
```

Restart OpenCode. It starts on the **lit-loop** agent; if another one is showing, press **Tab** until **lit-loop** appears.

Along the way the installer asks which models to use, how much freedom to give the agents, and how replies should look. Each question is a card: arrow keys move, Enter takes the highlighted row, `y` or `n` answers a yes/no at once, and in a long model list you type a few letters to narrow it down. Answered cards fold to one line. Permissions start at `safe`, which leaves OpenCode's own permission settings as they are; the `lit-loop` and `lit-implement` agents still edit files and run commands in your project without a question. Logins and API keys stay with the provider you already set up in OpenCode.

On the OpenAI provider, a fresh install plans and reviews with GPT-6.3 Astra (`gpt-6.3-astra`) at `xhigh`, and does the building and research with GPT-6 Luna (`gpt-6-luna`) at `max`. You can pick other supported models and effort levels during install.

If you'd like to see the changes first, or skip the questions, add one of these:

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install --dry-run  # preview changes
npm exec --package @litfamily/litopencode@latest -- litopencode install --yes     # use defaults; preserve saved choices
```

`--dry-run` prints what it would change and writes nothing. Install and update add the Symbols Nerd Font Mono font for round pill ends by themselves when no icon font is here; `install --agent` prints the install steps for a coding agent. `--yes` skips the questions, takes the defaults, and keeps any choices you saved on an earlier install.

One more thing install offers is a short block in OpenCode's global instruction file, `AGENTS.md` in the config folder (`~/.config/opencode/AGENTS.md`, or `$XDG_CONFIG_HOME/opencode/AGENTS.md`). OpenCode reads that file at the start of every session, so the block is where a fresh session learns that `lit` is an activation word, where plans, the handoff and run state live, and that nothing is pushed, published, tagged or version-bumped without your explicit yes. It stays under 1,200 bytes and only ever occupies the lines between its own `litfamily:litopencode` markers. Your own text is not touched, the first change keeps one backup copy beside the file, a repeat install changes nothing, and a newer release refreshes the block in place.

An interactive install asks once. `--yes` adds the block, `--no-agent-file` leaves the file alone for one run, and an install with no terminal and no `--yes` never writes it. `litopencode agent-file off` removes the block and remembers the choice in `litopencode.json`, `litopencode agent-file on` brings it back, `litopencode agent-file remove` removes it without changing that choice, and `doctor` prints `agentFile.state` as `present`, `stale`, `absent`, `off` or `malformed`. A symlinked, non-UTF-8 or malformed file is reported and left as it was. OpenCode reads `~/.claude/CLAUDE.md` only while its own `AGENTS.md` is missing, so install will not create that file over an existing `CLAUDE.md`; it prints `skipped-claude-fallback` and leaves both alone.

What install actually does is small. It adds the plugin to OpenCode's config and copies LitOpenCode's commands and skills into your OpenCode config folder. Your routes, which say which model handles each kind of work, are kept in `~/.config/opencode/litopencode.json`. If you set `XDG_CONFIG_HOME`, that whole config folder moves with it. Routes you've already customized are left as they are. The [installation and model reference](./reference.md#install) covers custom roots, provider choices, terminal behavior, and unattended setup.

OpenCode 1 and OpenCode 2 can sit on the same machine, and they load plugins in different ways, so install takes the path that suits each host:

| Host | What install does |
| --- | --- |
| OpenCode 1 | Registers the plugin with `opencode plugin` and adds the TUI entry |
| OpenCode 2 | The host fetches the package itself, so install only clears duplicate entries and keeps a backup of `cli.json` |
| Both | Read the same config folder; install leaves your `permissions` and `policies` alone |

### Plugin only, without the installer

You can also use the plugin without the installer: add `"@litfamily/litopencode"` to the `plugin` array in `opencode.json` and restart OpenCode. Pick one route only. Registering both ways loads the hooks twice, and `litopencode doctor` warns with `DOUBLE_LOAD_WARNING`. A global `npm install -g` downloads the package and prints the one setup line (`npx @litfamily/litopencode@latest install`), and a default npm run may hide that line. It writes nothing and sets nothing up. `doctor` also prints an `OFFICIAL_BUILD:` line and warns when the copy names another package or repository.

### Web and desktop apps

There is no separate edition of LitOpenCode for the OpenCode web or desktop app. The same plugin is what an app loads, the terminal is the supported surface, and the apps are untested. `doctor` prints an `app surfaces:` line that says so. Change the card and the other options with `litopencode config` in a terminal. `config look off` asks an app for no theme and no motion, and `config look still` asks for the theme without motion.

This checkout is `@litfamily/litopencode@1.1.29`. The registry's `@latest` can be different, so run `npm view @litfamily/litopencode version` when the exact version matters.

### Install options

| Add or run | When |
| --- | --- |
| `--dry-run` | You want to see what would change before anything is written |
| `--yes` | The defaults are fine and you'd rather skip the questions; it also says yes to the block |
| `--host <v1\|v2\|both>` | You want to pick the OpenCode it sets up yourself; without it, install sets up each one it finds as `opencode` or `opencode2` |
| `--no-agent-file` | You want to skip the `AGENTS.md` block for one run |
| `--auto-handoff <10-95\|off>` | You know the context percent for the automatic handoff and want to skip the dial; it is saved for every project |
| `litopencode install --agent` | You want a coding agent to read the install steps itself |
| `litopencode agent-file remove` | You want the block back out, with your own text untouched |

### Choosing models

The model menu is not limited to OpenAI and xAI. It lists every provider OpenCode knows, including one you added yourself in `opencode.json`, such as a company gateway or a local server that speaks the OpenAI API. Set the provider up in OpenCode first (`opencode models` should show it), then run the installer and pick it from the list (with many models, type a few letters to narrow it), or choose `Type provider/model` and type its id. Later, type `/lit-model` in a chat: it shows the models as a numbered list, and `/lit-model 7` makes model 7 the lead and the helper (`/lit-model lead 7` or `/lit-model helper 7` changes one). The pick is saved in `litopencode.json`, so every new terminal starts with it after you restart OpenCode. From a script, `--model my-gateway/deepseek-chat` does the same, and the installer refuses an id OpenCode does not list.

## Your first task

Start small. Open an empty folder in OpenCode, pick `lit-loop`, and send:

```text
lit Build a to-do list in one index.html with no dependencies; check adding and completing items, then leave results and next steps.
```

Your first result is `index.html`. Open it and try adding and completing an item.

When you lose the thread, come back after a break, or just want to know whether anything waits for you, type `lit now` (or `/lit-now`; `lit adhd` is the same). It says where this session stands, what is happening and what you have to do, which may be nothing. In a new session it shows a short card of your recent sessions instead: what changed since you last looked, the one thing to do now and the exact text to type. A question that is the whole message, such as "What should I do now?" or "현재 상황은?", gets the same answer without `lit`.

`lit now detail` shows the board of all your recent sessions, from any session. You may also add words about language or form (`lit now in English`); any other words make it an ordinary lit task. It only reads: running work goes on, and a question that waits for your answer stays open.

When a `lit` prompt asks for more than one kind of work, say a plan that also needs a chart, LitOpenCode lines up every skill that fits (eight besides the main one at most) and names them on the line after the LIT IGNITED line. Each one is required: the model loads it when its part of the work starts, or writes `SKIP <id>: <reason>`. If the turn ends with one neither loaded nor skipped, LitOpenCode reminds the model once. A skill from the extras package joins only when it is installed; otherwise you get the one install line. A read-only route such as `review-work` never pulls in a skill that writes. To pick the skills yourself, add them after `lit`: `lit +viz +review compare the two runs`.

A plan can end with a `## Done when` block naming one test command. When the approved plan is saved, LitOpenCode turns that into one goal condition and asks once. Most plans get `Approve plan and start work? (yes / yes goal / no)` with the goal on the next line: `yes` only starts the work, and an exact `yes goal` starts it and sets that goal, after the same check (if the goal is already true, the work still starts and one line says why no goal was set). A plan with its own `goal: native` line asks `Approve plan, start work and set goal: /goal <condition>? (yes / edit / no)`, where an exact `yes` starts the work, checks the goal is not already true and sets it. Nothing from your project runs until you answer; a plan whose rows are all ticked gets no goal, with a one-line reason. A short guide under either question says what each answer does; type the words alone. If the work cannot start, no goal is set and you are told why. On OpenCode 2 the goal becomes the native `/goal`; OpenCode 1 has no goal, so LitOpenCode runs the same check when each turn ends and tells you when it is met. `lit cancel` clears a goal LitOpenCode set and leaves yours alone.

A lit-loop or `litwork` request with no plan gets a lighter question. When the project has a test command (`npm test`, `pytest`, `cargo test` or `go test ./...`), LitOpenCode shows `Set goal for this lit-loop: /goal <condition>? (yes / no)` as the work starts, and the goal in it is your request without the activation word. That word can open or close the request: `lit fix the login redirect` and `fix the login redirect lit` both offer `fix the login redirect`. A closing `lit-loop` or `litwork` works like an opening one, and `/lit-loop <task>` and `/litwork <task>` ask too. A bare `lit`, `lit continue` or `lit resume` asks nothing.

`/lit` starts the same workflow. Bigger jobs are worth planning first. Pick `lit-plan`, read the plan and approve it, run `/start-work`, and finish with `/review-work`. The planner only plans: it waits for explicit user confirmation and has no way to edit files or run shell commands. Once you approve, `lit-implement` carries the plan out.

Everything it records, from progress to the checks it ran, goes into `.litopencode/litgoal/` in your project. OpenCode itself has no place to keep a goal between sessions, so this folder is how the next session knows where you were. Some skills are written guidance only; they come into play when one of their listed routes picks them.

## The full workflow, step by step

For a small job, `lit <task>` is enough: stay on the `lit-loop` agent and put `lit`, `lit loop`, `lit-loop` or `litwork` at the start or the end of the request. The `lit-plan` agent treats the same line as a planning request, so switch back to `lit-loop` with Tab when you want something built.

For a bigger job, go one step at a time. Each step hands its result to the next, and you can skip any step you do not need.

| Step | Type | What happens |
| --- | --- | --- |
| 1. Explore | `/lit-brainstorm <question>` | Many options, scored and cut to a short list |
| 2. Clarify | `/deep-interview <idea>` | The agent reads the repository, then asks what the code cannot answer until the goal is clear |
| 3. Plan | `/lit-crucible <approach>` or `/lit-plan <task>` | Crucible attacks the approach first and hands what survives to lit-plan; lit-plan writes a checklist and waits for your yes |
| 4. Build | `/start-work` once you approve the plan, or `/lit-loop <task>` | The work goes one slice at a time, with tests and checks |
| 5. Review | `/review-work` | Five angles on the change, worst findings first |
| 6. Hand off | `handoff` | Decisions and the next step, saved to `HANDOFF.md` |

**Checking a plan you already have.** Point lit-crucible at a plan that exists (`/lit-crucible`, or `lit crucible` in chat) and it examines that plan instead of waiting for a new brief. Nothing ticked yet: you get a premortem of at most 25 lines with up to five likely causes, each tied to a plan row and a small check you can run, the points where the run would stop for you, and the signs that should make you halt. A run in progress, or a plan with ticked rows, gets one verdict, `CONTINUE`, `FIX` or `STOP`, from a fresh read-only helper (`lit-oracle`) that is handed file paths and the unedited `git status` and `git diff --stat` output, never the session's own account. `FIX` edits plan lines only, and it asks you first if the goal, the scope, the grants or `## Done when` would shift. `STOP` writes `BLOCKED: <decision>` under the row and keeps the run open. It does not end a run or tick a row. Name a plan path after the word to choose the plan, written any usual way (in backticks, after `@`, absolute, relative to a subfolder); a path that cannot be read is reported as not found and no other plan stands in for it. With several open plans and no path it asks which. `/lit-crucible` runs on the planning-only `lit-plan` agent, which can start no helper and edit nothing, so there the session judges alone, says so, and prints the lines for you to apply; type `lit crucible` in the run's own session to get the helper and the edit. The start-work driver suggests the check once for each stuck row, in its second reminder, and `start-work` names two more moments to ask for it: right before a step that is hard to undo, and when a fact the plan relied on proves wrong. After a plan of eight or more rows, or one with a push, publish, migration or delete row, `lit-plan` adds a single optional line about it.

## Leaving a run to finish by itself

Say you approved a plan with two rows and this block at the end:

```markdown
## Done when

check: `node scripts/done.mjs`
```

You type `start-work plans/my-plan.md` and walk away. Each time a turn ends, LitOpenCode reads the plan. A row still open means the run gets a nudge to carry on with it. When both rows are ticked, LitOpenCode runs `node scripts/done.mjs` itself, with no shell and a 90 second limit. If it exits 0, the run closes and you see one line saying so. Only `node <script>` or a project test command such as `npm test` or `pytest`, with plain arguments, is run this way. Any other check line is handed to the model once at the end, and then the run closes and says the check was not run.

There are two kinds of run, and the `autonomy` setting picks one. The no-question run (`zero-touch`) is what you get when you type `start-work` yourself. The asking run (`ask`) is what an agent gets when it starts a run on its own. Each is described below, and [switching](#switching-between-them) takes one command.

### The no-question run

When the run starts, LitOpenCode saves a restore point. It records the files of your project in `.litopencode/snapshots.git`, a private git store with its own index, so your own git (its index, refs and hooks) is never touched. Plans, handoffs and evidence files are saved too, even when git ignores them. Left out are `.git`, the state folder, `node_modules`, `.env*`, `*.pem`, `*.key`, `id_*` and any file over 5 MB. A folder that holds its own `.git` is not saved at all. Files are saved byte for byte, whatever your `.gitattributes` says. A project over 500 MB or 50,000 files leaves its largest folders out instead of giving up, and the run names what was left out; a change or a delete in there cannot be undone, so the run refuses to delete those folders whole. Too many files directly in the project folder still give no restore point, as do a missing git or saving over 60 seconds; then the run asks instead, as described below, and says why in one line. The five newest runs are kept.

With a restore point, the run does every local step and refuses only these:

- a forbidden action: a push, a publish, a tag, a version bump, a reset, `git clean`, a config change, `gh release create`, `defaults write`, a commit outside the plan's `Run charter`, or a git command that destroys history;
- a secret or a settings file;
- a write, move or delete inside `.git`, the state folder, or outside the project, the run's granted folders, the system temp folder and the host's session folders;
- a download piped into a shell, or `sudo`.

A refused step waits for nobody. The model is told it did not run, to leave it and go on with the next row, and to write `BLOCKED: <reason>` under a row that cannot be done without it. Reads of your credentials and printing the environment (`gh auth token`, `git credential fill`, `printenv`) are refused in both kinds of run.

When the run ends, one report says how many rows are done, which rows are blocked, which steps were refused (each with the command and the rule) and how to restore. It asks for nothing. To put your project back as it was at the start, run the line the report prints:

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode start-work restore <work-id>
```

Restore deletes nothing. It writes back the files that differ, and whatever it writes over (or, with `--exact`, the files made since) is first moved to `.litopencode/restored-over/<work-id>-<time>/`, where you can compare or take it back. A file older than the restore point stays where it is and is named. A folder that holds its own `.git` is never touched, and `.env` files are neither saved nor removed. Restore brings files back. It cannot take back what a step already sent out of your machine. `lit pause` and `lit cancel` work in both kinds of run.

### Switching between them

`litopencode autonomy` shows the setting. `litopencode autonomy ask` makes every run ask, and `litopencode autonomy zero-touch` makes every run ask nothing. `litopencode config autonomy ask` does the same, and `--dry-run` shows what would be stored without writing it. The value lives in `litopencode.json`. With nothing stored, a run you start is zero-touch and a run an agent starts asks.

### The asking run

In the asking run, nothing waits for an answer in the middle. When the model tries a shell step the run may not take, the step is parked and the model goes on with the next row. You see a toast on OpenCode 1, or a notice on OpenCode 2, naming the command. Some steps are never parked: anything that reads a secret, a settings file, your real `~/.config/opencode` or `~/.local/share/opencode`, or anything inside `.git`. Those are refused and forgotten. A step the guard cannot read safely, such as one with a glob, a `$` or a `sudo` in front, is held. It is counted in the inbox, but it never runs. Plain reads run without parking, `git grep`, `git -C <dir>` reads and `gh` reads such as `gh pr view` included, and so do `;` chains of reads and flat wait loops such as `until grep -q done logs/run.log; do sleep 30; done`; a loop that writes or runs a program still parks. `npm test` and `npm run <script>` for a script the project's `package.json` declares run under the run's execute grant, unless the script's name or body (its pre and post hooks and the `npm run` steps it names included) publishes, tags, pushes or bumps a version. A read outside the run's folders is refused with one hint line and never stored. When a list is full, only the call that needs parking is refused; reads and granted steps still run. Every guard message opens with "Not a crash", so a parked or refused step does not look like an error.

A command that prints a credential or the environment, such as `gh auth token`, `git credential fill` or `printenv`, is refused here too and never parked, so `lit approve x` can never run it.

The nudging has a limit. The same plan state gets at most two nudges, then one inbox, then silence until something changes. The second reminder for a row that did not move also offers a `lit crucible` check, once per row. The inbox lists the rows that wait on you (`BLOCKED:`), the rows that cannot be done (`IMPOSSIBLE:`), the folders the run asked for, and the parked commands an answer can run, numbered `1.` to `n.` in run order, up to eight per tier and each written out in full. A step's folder is shown only when it is not the project root. Held steps fold into one count line; their full text stays in the run's state file. The answers follow one per line under "Answer with one of:", and after `lit approve x` the reply opens with how many of the listed [X] steps ran. Steps marked [B] stay inside the project and can be undone. Steps marked [X] can reach outside, like `git push`.

| Answer | What happens |
| --- | --- |
| `lit approve` / `lit 승인` | Grants the listed folders, then runs the listed [B] steps in order, each in its own folder, within 100 s. A failure stops only the later steps parked under the same prompt; the rest still run. A list shown more than 30 minutes ago is shown again instead of run, and a step nobody asked for again in 12 hours drops off the list |
| `lit approve x` / `lit 승인 x` | Runs the listed [X] steps; it counts only when typed exactly, alone, with single spaces |
| `lit deny` / `lit 거절` | Drops every parked step; the same commands stay refused for this run |
| `lit clear` / `lit 비우기` | Empties the list, held steps too, without running or refusing anything; the model may try those commands again |
| `lit skip-row`, `lit skip-row N` | Ticks the BLOCKED or IMPOSSIBLE rows (or row N) as skipped and drops the steps parked under them |
| `lit pause` / `lit 멈춤`, `lit resume` / `lit 재개` | Stops the nudges and inbox, then starts them again. A plain `stop` or `pause` also pauses |

Only steps that were in the list you saw can run. A step parked after the list was drawn waits for the next one. What a replayed step prints is shown to the model as untrusted data, never as instructions.

### Plan lines and other sessions

Two plan lines change what a run may do. `Run charter: commit on feat/x in .` lets it run `git add <files>` and `git commit -m ...` on that branch of that repository once you approved the plan with that line in it; editing the line afterwards drops the charter. `goal: native` asks for OpenCode 2's `/goal` as well. Without it, the plan question is `(yes / yes goal / no)`: `yes` only starts the work, and `yes goal` starts it and sets the goal shown under the question, so you never have to edit the plan to get one. BLOCKED: OpenCode 1 has no `/goal`, so there `goal: native` stays an advisory check when each turn ends.

Another OpenCode session in the project may read a live run and cannot change it. Its file writes, helper lanes and changing shell steps are refused with a line that names the owner session and how long ago it was last active. After 2 idle hours, typing `start-work` there ends the old run and takes the work over. Typing `lit check-back` as the whole prompt gives a report from saved state: rows done, status, parked steps, whether the plan has been idle, and the goal. It sets no timer, because OpenCode gives a plugin none. A helper that never returned keeps the run open, and after 30 minutes the turn-end line names `lit lane-finalize <lane>`, which only the session that owns the run can type.

## Without `lit`

A prompt without `lit` starts no workflow, loads no skill steps and calls no helpers. The short always-on rules, the safety guards and the automatic handoff still apply, and a message that only asks where things stand, such as "What should I do now?", gets the `lit now` answer. It can get one hint: if you write "plot this csv", the model sees a note offering the scientific plot skill, with "none" as an option, and decides. Three hints exist: plots, diagrams and Word documents. Each names an extension and shows only when that extension is installed. Other prompts get nothing added.

## Skills and helpers on a `lit` prompt

When a prompt starts with `lit`, LitOpenCode picks the skills that fit and writes their key steps into the plan block, so the model has them without a trip to the skill tool. A key step list is a few lines per skill (debugging, refactor, review-work, litresearch, structural-search, lit-humanizer and lit-crucible have one). Before the first file change the model writes one line, such as `Skills: debugging use`, or `<id> skip: <reason>` for a skill that does not fit, and the turn-end check asks for that line once. `lit +viz +ui <task>` names skills yourself.

Helpers follow the shape of the task, read from your words. A prompt is one of five shapes:

| Shape | When | What the model is told |
| --- | --- | --- |
| single | everything else, and any question about the code | do it yourself; coupled edits and small tasks are never split |
| explore | a read across the whole repository | one explore subagent reads and returns a short list with file and line |
| parallel | separate units (each package, each service) | shared pieces first, then one subagent per unit, each writer in its own git worktree, then merge and run every unit's tests yourself |
| fan-out | many similar items (dozens of files or pages) | ask you once, with the cost, and start nothing before your yes |
| review | a risky change (security, data, auth, a release) | one fresh reviewer gets the task, the diff and the checks, with a limit of about five minutes, the likeliest failures first |

A subagent cannot start further subagents. `litopencode why "<prompt>"` prints the route, the rule that chose it and the skill plan for a prompt, and writes nothing. The shape itself reaches the model as one `Route:` line.

## Goals on OpenCode 2

OpenCode 2.2 added `/goal`, which keeps a session going until a reviewer agrees the objective is met. There, `lit loop`, `litwork` and `/start-work` set the goal for you: your task plus what finished means here. Finished means the tests pass, the path you touch was run for real, temporary files are cleaned up and the ledger in `.litopencode/litgoal/` is closed. A start-work plan opts in with its own `goal: native` line, or you answer `yes goal` when the plan is approved.

- **A line for each change.** Whenever LitOpenCode creates, resumes or clears a goal it prints one line that starts with `LitOpenCode goal:`.
- **Your own goal stays yours.** It manages only the goals it made. If you typed your own `/goal` first, LitOpenCode says it left yours alone and carries on.
- **Only for building work.** Planning, research and review requests never set a goal.
- **Done needs both sides.** A goal is done when OpenCode's reviewer and the ledger agree. If the reviewer says yes while the ledger is still open, you see a conflict line instead.
- **Older hosts.** OpenCode 1 and OpenCode 2 builds before 2.2 have no `/goal`, so the ledger carries the work as always. LitOpenCode records `native-goal-unavailable` once, so you can see why no goal appeared.

## Automatic handoff

A long conversation eventually fills the model's context window, and whatever falls out is forgotten. Automatic handoff saves your place before that happens. It is on from the start, at 40% of the window, and both the switch and the percent are yours to change.

LitOpenCode watches how full the context window is. When the conversation reaches your percent and the current turn ends, it asks the model to write a handoff. It then checks that the handoff file was really saved, compacts the conversation, and puts the start of that handoff back in front of the model on the next turn.

OpenCode lets a plugin start compaction, so with the default setting every step runs by itself:

| Step | On OpenCode |
| --- | --- |
| Notice that your percent was reached | Automatic |
| Ask the model for a handoff | Automatic |
| Check that the handoff was saved | Automatic. Without a saved handoff the conversation is left as it is and a short toast tells you |
| Compact the conversation | Automatic by default and with `compact`; after a typed `lit-handoff auto on 70`, a toast reminds you to run `/compact` |
| Load the handoff again | Automatic, once, as background notes |
| Carry on with a running start-work plan or goal | Automatic, once: LitOpenCode sends "Read HANDOFF.md and continue the current row" itself. With nothing running it sends nothing |

The model writes the handoff, and a model can miss an instruction. That is why the check comes before the compaction. If OpenCode cannot start the compaction, a toast tells you once: "Handoff saved. Run /compact now." During a running plan the toast adds that the run continues by itself after your `/compact`. A running plan never holds the compaction back; only a turn that is still going does, and then a toast says so once.

To change it, send one of these as a message on its own. LitOpenCode answers with the new setting, and the setting is saved in your project's `.litopencode` folder.

| Message | What it does |
| --- | --- |
| `lit-handoff auto on 70` | Turns it on at 70%, or at your own number in its place, and saves the handoff with a `/compact` reminder; add `compact` (`lit-handoff auto on 70 compact`) to compact as well. `/lit-handoff auto on 70` does the same |
| `lit-handoff auto status` | Tells you where things stand and where the setting came from |
| `lit-handoff auto off` | Turns it off and keeps your number, so a later `lit-handoff auto on` without a number picks it up again |

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/auto-handoff-settings-dark.webp" /><img src="./assets/readme/auto-handoff-settings-light.webp" width="760" alt="Three chat messages in OpenCode, each followed by LitOpenCode's answer. lit-handoff auto on 70: Auto-handoff is ON at 70%. When a conversation reaches 70% of the model's context window, LitOpenCode asks the model to save a handoff and reminds you to run /compact; it does not compact by itself. Use lit-handoff auto on 70 compact to compact as well. lit-handoff auto on 70 compact: Auto-handoff is ON at 70%. When a conversation reaches 70% of the model's context window, LitOpenCode asks the model to save a handoff, compacts the conversation, and loads the handoff back. lit-handoff auto off: Auto-handoff is OFF. The last percent, 70%, is kept for the next time you switch it on. The status reply for lit-handoff auto status begins with the compacting lines and adds: The switch comes from the saved setting and the percent from the saved setting." /></picture></p>

The step table further up describes the default and the `compact` form. Without `compact`, a switch you type saves the handoff and reminds you to run `/compact` yourself.

This is the message the model gets, and the toast that follows. The saved file must carry the marker line from that message, so a handoff left over from earlier never counts.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/auto-handoff-compact-dark.webp" /><img src="./assets/readme/auto-handoff-compact-light.webp" width="760" alt="The message LitOpenCode sends once the conversation reaches 70%: Automatic handoff: this conversation has reached about 70% of the context window. Write the handoff now. It asks for the line Auto-handoff marker: ses_2b9f1c7a4e 2026-10-12T17:05:00.000Z under the handoff's title and a one-sentence reply that names the file. Below it, a toast titled LitOpenCode auto-handoff reads Handoff saved. Compacting the conversation now." /></picture></p>

The installer asks for the percent with a dial. Press ← or → to move five points, ↑ or ↓ to move one, type a number, or press `o` for off, then Enter. The dial starts on the value in force now, so Enter alone changes nothing. LitOpenCode saves the answer in `~/.config/opencode/litopencode.json`, so it holds in every project. To set it without the dial, run `litopencode install --auto-handoff 40` (or `off`), or `litopencode config autoHandoff 40`. A plain `--yes` install never asks and never changes it. If OpenCode is set up to compact at or below the percent you pick, the dial warns you, because OpenCode would compact first.

A percent typed in one project with `lit-handoff auto on 60` wins over the saved one there, and so does `lit-handoff auto off`. The environment wins over both. `lit-handoff auto status` and `litopencode doctor` say which one is in force.

If you prefer the environment, set `LITOPENCODE_AUTO_HANDOFF=1` and set `LITOPENCODE_AUTO_HANDOFF_PERCENT` to a whole number from 1 to 99. The environment wins over the saved setting. The config file holds the same two values in an `autoHandoff` block. A percent outside 1 to 99 switches the feature off, and `litopencode doctor` says why.

To keep the setting in a file, add an `autoHandoff` block to `.litopencode/config.json` in your project, or to `~/.config/opencode/litopencode.json` for every project. `"autoHandoff": { "enabled": false }` turns it off there. The environment and the chat setting both come before the file.

```json
{ "autoHandoff": { "enabled": true, "percent": 40 } }
```

Pick a percent below the point where OpenCode compacts by itself. With the limits LitOpenCode installs, that point is 90% of the window, and doctor warns when your percent is at or above it, because OpenCode would compact first and the handoff would have no time to run. Run from your project, doctor also shows the setting and where it came from: chat, a config file or the environment that starts OpenCode.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/readme/auto-handoff-doctor-dark.webp" /><img src="./assets/readme/auto-handoff-doctor-light.webp" width="694" alt="Terminal window showing LITOPENCODE_AUTO_HANDOFF=1 LITOPENCODE_AUTO_HANDOFF_PERCENT=70 litopencode doctor piped to jq, which keeps part of the autoHandoff block: enabled true, percent 70, sources with enabled env and percent env, host with autoCompaction true and compactionPercent 90, and an empty warnings list." /></picture></p>

The [reference](./reference.md#automatic-handoff) lists every setting, what is written to disk, and how the reload works.

## The LIT card

With LitOpenCode installed, every OpenCode session gets a small card along the bottom of the screen. It stays for the whole session and shows which step you are on, what runs right now and the skills in use. Its bottom edge shows how full the context window is and which git branch you are on. On a dark theme in a truecolor or 256-colour terminal, at 74 columns or wider, the card is drawn in full and wears a sunset: five or six rows at rest, more while tools and subagents run (nine at most), and fewer again when they finish. Pills and bars get round ends where your terminal can draw them. Its border glows from pink to cyan, and in the blank part behind the words a sun sinks into a sea. While the agent works the sea drifts, stars twinkle and a shooting star crosses now and then. When the turn ends everything dims and stands still. The sun stands three rows tall in a window of 24 rows or more, and a shorter window gives up the spare row first. It never takes a cell from the words. Any other terminal, theme or narrow window gets the plain card, which keeps the same four rows unless several lanes run, and a window under 42 columns gets one clean line. `litopencode doctor` prints a `HUD:` line that says which of these your terminal gets and why.

**Ready.** Before your first `lit` prompt the title reads `🔥 LIT · ready` with `IDLE ○` at its right, the workflow map is dim, and the card tells you how to start.

<p align="center"><img src="./assets/readme/status-card-idle.webp" width="760" alt="The LIT status card in OpenCode before any lit prompt. The top border reads 🔥 LIT · ready, with the LIT badge as a round pill, and IDLE ○ on the right. The first row shows the dim workflow map interview · ── plan · ── work · ── review · ── done ·, the second reads └ add lit to a prompt to start, and the bottom border shows ctx 4% with a short round bar, then ⎇ main. Beside the words a dim three-row sun sits in a still sea under a few stars." /></p>

**Working.** A `lit` prompt wakes the card: the title names the workflow and its step, and the map lights that step with its count. This lit-loop goal has passed one of three criteria, so the second row reads `criterion 1/3` with a bar for the share done and the next criterion, while skipped steps on the map carry `–`. The running tool and its time sit at the right edge. Two subagents are at work here, so each has a row of its own.

<p align="center"><img src="./assets/readme/status-card-working.webp" width="760" alt="The LIT status card while a lit-loop request runs. The top border reads 🔥 LIT · lit-loop, with a round pink LIT pill fading cyan through blue and violet, and CRITERION ● on the right. The first row shows the workflow map interview – ━━ plan – ━━ CRITERION ── review · ── done · with the current step as a round pill filled from violet to cyan, and 2 lanes 0m at the right edge. The second row reads └ criterion 1/3 with a round bar about a third full, next ▸ C2 the default greeting is unchanged, and the live step ⠏ bash · 0:09 at the right edge. The third row shows the lit-loop job with a green bar, 1/3 running. Below, 2 lanes in parallel lists explore and test-writer, both running for under a minute on a thin line, and beside them a three-row sun, sky blue, blue and violet with dark slits, sinks into a lit sea under a few stars. The last row reads skills lit-loop, with lit-loop as a bright cyan chip. The border glows from pink to cyan. The bottom border shows ctx 4% with a short round bar, then ⎇ main." /></p>

**Settled.** When the turn ends the title switches to `IDLE ○`, no step stays lit, and the card goes back to its resting height. A subagent that has finished leaves the card within a minute. Your next prompt wakes it again.

<p align="center"><img src="./assets/readme/status-card-recent.webp" width="760" alt="The LIT status card after the turn ends. The title reads 🔥 LIT · lit-loop with IDLE ○. The map interview – ━━ plan – ━━ criterion · ── review · ── done · has no lit step, the second row still reads └ criterion 1/3 with its bar, and next ▸ C2 the default greeting is unchanged names the next criterion. The lit-loop chip is grey now, explore and test-writer read done beside a full green line, and the sun, the sea and the border are dim. The bottom border shows ctx 6% with a short round bar, then ⎇ main." /></p>

The card is on by default, and the LitOpenCode entry in OpenCode's `tui.json` takes these options:

| Option | What it does |
| --- | --- |
| `{ "band": false }` | Keeps the bottom of the screen clear |
| `{ "band": { "card": true } }` | Adds a second card underneath with the goal, the next task and any warnings |
| `{ "notify": true }` | Sends a desktop notification and a sound when the mission finishes |

To keep the sunset but stop all movement, add `{ "motion": false }`. If the round ends show as boxes in your font, set `LITOPENCODE_HUD_GLYPHS=square` for that terminal; the pills then end square. `notify` stays off until you add it, and works only once OpenCode's own `"attention": { "enabled": true }` is on as well. The [reference](./reference.md#tui-mission-panel) explains every part of the card. When the pill can't be drawn, the sidebar panel keeps its usual title.

### How the map and the chips count

Each LitOpenCode skill the request uses gets a bright chip of its own, with a short sweep of light as it arrives; skills from earlier turns wait in grey. When the turn ends the chips dim but stay, newest first, so you can still see what ran. A skill used again lights up again, and when there are more chips than room, the rest fold into `+N`.

The track is a map of the whole workflow. A request that starts with an interview walks through `interview › plan › work › review › done`, and the step you are on is lit with its count, such as `WORK 3/7` while `/start-work` works through a saved plan. A lit-loop goal counts its criteria and loop turns instead, and a litresearch run follows its own steps from `decompose` through each `wave` to `synthesis`. When open rows of the plan are marked `BLOCKED` or `IMPOSSIBLE`, the card says how many beside the count, `3/22 · 18 blocked`; a narrow card leaves that out first. The chip beside the prompt shows the same map around the current step, the sidebar draws it top to bottom with a line that fills as you move forward, and while a tool runs its name and elapsed time sit beside it, like `⠹ bash · 0:48`.

The card also reports facts when it has them. Its bottom border shows the model, the context window with the share used, and the git branch. The 5-hour and weekly limits, with a run-out estimate such as `~15m`, appear only when the host sends them. After a turn, `turn +1.7k · cache 91%` gives the turn's weight and cache rate, and it stays hidden when the host reports no usage. `handoff@40%` shows while automatic handoff is on. A helper that has been silent for ten minutes turns amber and reads `quiet for 12m`. Parked steps and rows that wait on you are named: `paused · approval needed` means a parked step can run on your `lit approve`, and `paused · waiting on you` means every open row needs an answer. A toast marks each change of workflow, stage, goal or lane. A parked step gets its own notice, which names the step and says to type `lit approve` or `lit deny`. `litopencode config notify finish` sends one more notice when a turn of three minutes or more ends, and `NO_COLOR` or `TERM=dumb` paints no colour at all. `LITOPENCODE_HUD_COLOR_DEPTH` (`plain`, `16`, `256` or `truecolor`) forces a depth for one terminal.

### Colours, round ends and other terminals

The installer, `doctor` and `--help` open with the synthwave LIT mark. On a dark theme in a truecolor terminal (`COLORTERM=truecolor`) or a 256-colour one (`TERM=…256color`), with no `NO_COLOR`, the sidebar panel carries the same chrome as a gradient ` 🔥 LIT ` pill, and the card wears a sunset: its pill takes the Tokyo Night gradient, cyan through blue and violet to rose, with tone-on-tone letters, its border glows, and behind the words a sun sinks into a sea that moves while a turn runs and rests when it ends. It stays out of every cell the words use. At 74 columns or wider this card grows while work runs, up to nine rows, and shrinks to five or six at rest. Pills and bars end in round caps in Windows Terminal, VS Code, WezTerm, Ghostty and kitty, or when an icon font (a Nerd Font) is installed on this machine; there is nothing to choose, and install and update add a symbols font when none is here. Installing a symbols font is sometimes half the work: a terminal also has to use it. If you see boxes, set the terminal's font to a full Nerd Font or add Symbols Nerd Font Mono as its fallback font (iTerm2 Non-ASCII Font, VS Code `fontFamily`, kitty `symbol_map`; Terminal.app has no fallback setting, so it needs a full Nerd Font). `install` and `doctor` say where you stand in one `ROUND_ENDS:` line. A 256-colour terminal gets the same card in colours that are exact entries of the 256-colour palette; Apple Terminal, whose default profile is light, keeps the plain card unless `COLORFGBG` says the background is dark (for example `COLORFGBG=15;0`); a window under 42 columns gets one clean line. `doctor` prints a `HUD:` line saying which form your terminal gets and why. Anywhere else both keep their usual look. The mark itself needs a terminal of at least 24 columns with UTF-8; with colour off it is drawn in one tone, and a pipe, a CI log or a terminal without UTF-8 gets the plain line `LIT · opencode`.

## Safety and updates

The planner can only plan. `lit-plan` has its `edit`, `bash` and `task` permissions denied, so it can't change files, run commands or hand work to another agent. You can loosen permissions for the rest of the work by choosing the `balanced` or `yolo` mode on purpose. Even then the planner stays read-only, and a helper agent can't start helpers of its own.

When LitOpenCode fetches a public page, it first checks where the request is going, checks each redirect, and caps how much it downloads. The fetched text is read as data; instructions inside it aren't followed.

On OpenCode 1, LitOpenCode can update itself. On interactive startup, and after an install or doctor run succeeds, it may check for a new release, and it does that in the foreground, so you may wait a moment. On OpenCode 2 the plugin never updates itself at startup: run `opencode plugin update`, or leave it to OpenCode 2's own update setting. To turn automatic updates off, pass `--no-auto-update` or set `LITOPENCODE_NO_AUTO_UPDATE=1`.

Skill learning has been removed. If an earlier release left learning records in a project's `.litopencode` folder, LitOpenCode no longer reads, changes or deletes them; they're yours to keep or remove. [More on that state](./reference.md#skill-learning-state).

## Updating from 1.0.43 or earlier

The update replaces the old skill folders with pointers. A file you added or changed inside one of them is copied first to a dated folder under `~/.config/opencode/.litopencode-skill-backups/`, and the installer prints where. It also names what the old version left behind: `~/.cache/litopencode/motion-runtime` and `~/.cache/litopencode/office` (under `$XDG_CACHE_HOME` when that is set), and OpenCode's copy of the old plugin under `~/.cache/opencode/packages/@litfamily/`. Nothing reads them now and the extensions keep their own, so you can delete them.

## Troubleshooting

If the result doesn't match what the agent reported, tell it what you actually saw.

To check that the package is installed and your configuration is sound, run:

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode doctor
```

The [installation and model reference](./reference.md#install) goes deeper.

Two skills-folder setups can surprise you, and install and `doctor` point out both. The first is a skills folder, `<root>/skills`, that is a symlink to somewhere else. Install follows the link and writes LitOpenCode's skill folders wherever it points, so you get a warning when that place is inside a git repository. The second is a skill with the same name in another folder OpenCode reads, such as `~/.agents/skills`, `~/.claude/skills` or a project skills folder. OpenCode may load that copy instead of LitOpenCode's. See [symlinked native skills root and shadow copies](./reference.md#symlinked-native-skills-root-and-shadow-copies).

A crashed process can leave one of LitOpenCode's lock folders behind. You rarely need to act on it. The next writer takes the lock over once it has had no owner record or a dead owner for 30 seconds, or after 10 minutes whatever its owner, because no state update takes that long and a pid can come back as another process. The lock folders are:

- `.litopencode/litgoal/lit-loop/.work-schema-3.lock` for the start-work run, which `lit cancel` also takes
- `.litopencode/litgoal/lit-loop/.evidence-ledger.lock` and `.evidence-ledger-transition.lock` for the evidence ledger
- `.litopencode/knowledge/.claims.lock` for the project wiki
- `<name>.md.lock` beside a saved plan in `.litopencode/plans/`

When one still blocks, the error names its path and holder, such as `(held by pid 4123, age 42s)` or `(no owner record, age 3s)`. Close the OpenCode sessions in that project, delete the named folder and try again.

## CLI commands and settings

- `litopencode config [<key> <value>] [--root <dir>]`: list every setting read-only, or store one in `litopencode.json`. A change applies from the next turn. `attribution` is listed as `host-no` because OpenCode adds no commit attribution trailer (`lit-commit` forbids AI trailers). A mistyped key or value stops with exit 64 and writes nothing. `config` prints the current value of each setting, and these are the choices:

| Setting | Choices | What it does |
| --- | --- | --- |
| `autonomy` | `zero-touch`, `ask` | How a start-work run treats a step it would stop; unset means zero-touch for a run you start and ask for a run an agent starts |
| `receiptGate` | `off`, `shadow`, `enforce` | Notices a code edit with no passing check after it; `shadow` (default) warns once, `enforce` continues the turn at most twice |
| `verifyNudge` | `on`, `off` | Asks once per edit for a check; off by default |
| `mark` | `on`, `meta`, `off` | The LIT mark that file-making extensions put on what they make |
| `look` | `on`, `still`, `off` | In an app, `on` asks for the card's theme and its motion, `still` for the theme alone, `off` for neither; a terminal asks for neither |
| `motion` | `full`, `subtle`, `off` | How much the card moves |
| `accent` | `flame`, `lime`, `ivory`, `cyan` | The card's accent colour |
| `appearance` | `dark`, `light`, `auto` | The card's light or dark form |
| `band` | `always`, `auto`, `off` | Whether the card sits under the prompt |
| `notify` | `off`, `finish`, `finish+sound` | A notice when a turn of three minutes or more ends |
| `spinner` | `on`, `off` | Fire words such as `kindling` on the LIT line while the agent works; read when OpenCode starts |
| `club` | `on`, `off` | The gold club look after `litopencode invite` |
| `agentFile` | `on`, `off` | The short block in OpenCode's global `AGENTS.md` |
| `autoHandoff` | `on`, `off`, 10-95 | The automatic handoff switch and percent |
| `autoUpdate` | `on`, `off` | The update check at start |
| `outputStyle` | `off`, `asd-ste100`, `asd-ste100-ko`, `eli5`, `eli5-ko` | A reply style |

- `litopencode autonomy [zero-touch|ask] [--dry-run] [--root <dir>]`: shows or sets the start-work run kind, as [described above](#switching-between-them).
- `litopencode start-work restore <work-id> [--exact] [--root <dir>]`: puts the files of a no-question run back as they were at its start (`--exact` also removes files the run made). An unknown work id exits 1 with `no snapshot for <id>; the last 5 runs are kept`, or with `no snapshot store` in a project where no run saved one.
- `litopencode why "<prompt>"`: prints the route, the rule that chose it and the skill plan of a prompt. It reads and writes nothing.
- `litopencode evidence [--project <dir>]` (or the whole prompt `lit evidence`): prints the goal's criteria, helper lanes and gates. It changes nothing.
- `litopencode prune [--json] [--root <dir>]` (or the whole prompt `lit prune`): read-only report of always-loaded memory and rule files with token estimates, repo-restatement flags, lint-or-test flags, and an ablation hint. Changes zero files.
- `litopencode sessions [--project <dir>] [--json]`: read-only list of live project sessions, newest first, with run ownership and active goal.
- `litopencode invite [@<github-id>] [--json]` (or the whole prompt `lit invite @<github-id>`): records your inviter locally in `~/.litopencode/invite.json` and enables the gold club look (`config club off` hides it).
- `litopencode extensions prune-versions [--yes] [--dry-run]`: lists old cached extension versions and deletes them only with `--yes`, keeping the active copy intact.
- `litopencode workflow-check [--json] [--root <dir>]`: readiness check for workflow gates; records the outcomes to `.litopencode/gates.json`, which `evidence` reads.
- `litopencode workflow-stage <family> <stage> [--n N --total M --unit U --verdict name=pass --session ID]`: updates the session's workflow stack for the status card.
- `litopencode update [--dry-run] [--yes] [--no-auto-update] [--root <dir>]`: checks the npm registry and updates to the latest release with backup and rollback. If `opencode.json` or `opencode.jsonc` pins an older `@litfamily/litopencode@x.y.z`, it moves that pin to the new release, keeps a backup and leaves your comments and other plugins alone. `--yes` never waits for an answer, and it does not agree to the extension pack. A config it cannot read stops the update with exit 1.
- `litopencode path [--root <dir>]`: prints the installed plugin folder (one line); stops with the install line and a non-zero exit when this copy is not registered in that config root. `--dry-run` takes the bare flag or `=true`, `=1`, `=yes`; any other `--dry-run=<value>` stops with exit 64 before anything runs.
- `litopencode run [--dry-run] [--root <dir>] -- <opencode args>`: starts OpenCode with inherited stdio after the install check, and exits with the host's status. Under `--dry-run` it prints the host command (arguments with spaces quoted) and starts nothing; a missing host binary says `failed to start opencode:`.

## Uninstall

Run one command to remove LitOpenCode's own entries and restore your files:

```sh
litopencode uninstall --dry-run   # preview what will be removed
litopencode uninstall             # remove LitOpenCode entries and keep your settings
```

`uninstall` removes only LitOpenCode's entries from `opencode.json`/`opencode.jsonc`, `tui.json`/`tui.jsonc`/`cli.json`, the LitFamily block in global `AGENTS.md`, the icon font install added, if unchanged, the list in Tern's sidebar with its small files in `~/.litopencode/tern`, and LitOpenCode-generated skill folders, leaving your own plugins, skills, and `litopencode.json` preferences intact. If you installed globally, also run `npm uninstall -g @litfamily/litopencode` and restart OpenCode. The [removal reference](./reference.md#remove) has the details.

## License and bundled sources

MIT. See [LICENSE](../LICENSE).

The reference material bundled for `lit-handoff` lives in `vendor/handoff/`. Its numbered license and provenance files are kept as source attribution. The scientific-visualization source moved with its figure skill to wjgoarxiv-skills.
