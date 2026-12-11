# LitOpenCode guide

[README](../README.md) · [한국어](./guide-Ko-KR.md) · [Skills and commands](./skills.md) · [Screens](./screens.md) · [Workflow reference](./reference.md)

The README keeps the short version. This guide has the rest of what a user needs: what install asks and changes, how a first task and a planned task run, automatic handoff, safety and updates, troubleshooting, and a full uninstall.

## Install

You need Node.js with npm, and OpenCode. Then run:

```sh
LIT_PACKAGE='@litfamily/litopencode@latest'
npm exec --package "$LIT_PACKAGE" -- litopencode install
```

Restart OpenCode, press **Tab**, and pick **lit-loop**.

Along the way the installer asks which models to use, how much freedom to give the agents, and how replies should look. Each question is a card: arrow keys move, Enter takes the highlighted row, `y` or `n` answers a yes/no at once, and in a long model list you type a few letters to narrow it down. Answered cards fold to one line. Permissions start at `safe`, where OpenCode asks you before acting. Logins and API keys stay with the provider you already set up in OpenCode.

On the OpenAI provider, a fresh install plans and reviews with GPT-6.2 Astra (`gpt-6.2-astra`) at `xhigh`, and does the building and research with GPT-6 Luna (`gpt-6-luna`) at `max`. You can pick other supported models and effort levels during install.

If you'd like to see the changes first, or skip the questions, add one of these:

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install --dry-run  # preview changes
npm exec --package @litfamily/litopencode@latest -- litopencode install --yes     # use defaults; preserve saved choices
```

`--dry-run` prints what it would change and writes nothing. `--round` adds the Symbols Nerd Font Mono font for round pill ends when no icon font is here; `install --agent` prints the install steps for a coding agent. `--yes` skips the questions, takes the defaults, and keeps any choices you saved on an earlier install.

One more thing install offers is a short block in OpenCode's global instruction file, `AGENTS.md` in the config folder (`~/.config/opencode/AGENTS.md`, or `$XDG_CONFIG_HOME/opencode/AGENTS.md`). OpenCode reads that file at the start of every session, so the block is where a fresh session learns that `lit` is an activation word, where plans, the handoff and run state live, and that nothing is pushed, published, tagged or version-bumped without your explicit yes. It stays under 1,200 bytes and only ever occupies the lines between its own `litfamily:litopencode` markers. Your own text is not touched, the first change keeps one backup copy beside the file, a repeat install changes nothing, and a newer release refreshes the block in place.

An interactive install asks once. `--yes` adds the block, `--no-agent-file` leaves the file alone for one run, and an install with no terminal and no `--yes` never writes it. `litopencode agent-file off` removes the block and remembers the choice in `litopencode.json`, `litopencode agent-file on` brings it back, `litopencode agent-file remove` removes it without changing that choice, and `doctor` prints `agentFile.state` as `present`, `stale`, `absent`, `off` or `malformed`. A symlinked, non-UTF-8 or malformed file is reported and left as it was. OpenCode reads `~/.claude/CLAUDE.md` only while its own `AGENTS.md` is missing, so install will not create that file over an existing `CLAUDE.md`; it prints `skipped-claude-fallback` and leaves both alone.

What install actually does is small. It adds the plugin to OpenCode's config and copies LitOpenCode's commands and skills into your OpenCode config folder. Your routes, which say which model handles each kind of work, are kept in `~/.config/opencode/litopencode.json`. If you set `XDG_CONFIG_HOME`, that whole config folder moves with it. Routes you've already customized are left as they are. The [installation and model reference](./reference.md#install) covers custom roots, provider choices, terminal behavior, and unattended setup.

OpenCode 1 and OpenCode 2 can sit on the same machine, and they load plugins in different ways, so install takes the path that suits each host:

| Host | What install does |
| --- | --- |
| OpenCode 1 | Registers the plugin with `opencode plugin` and adds the TUI entry |
| OpenCode 2 | The host fetches the package itself, so install only clears duplicate entries and keeps a backup of `cli.json` |
| Both | Read the same config folder; install leaves your `permissions` and `policies` alone |

This checkout is `@litfamily/litopencode@1.0.68`. The registry's `@latest` can be different, so run `npm view @litfamily/litopencode version` when the exact version matters.

## Your first task

Start small. Open an empty folder in OpenCode, pick `lit-loop`, and send:

```text
lit Build a to-do list in one index.html with no dependencies; check adding and completing items, then leave results and next steps.
```

Your first result is `index.html`. Open it and try adding and completing an item.

When you come back later, `/lit-adhd` reads the record and shows a short card: what changed since you last looked, the one thing to do now and the exact text to type. `lit adhd recap` gives each session's recap, which is where `lit-recap` went; the old `/lit-recap` still opens it.

When a `lit` prompt asks for more than one kind of work, say a plan that also needs a chart, LitOpenCode lines up every skill that fits (eight besides the main one at most) and names them on the line after the LIT IGNITED line. Each one is required: the model loads it when its part of the work starts, or writes `SKIP <id>: <reason>`. If the turn ends with one neither loaded nor skipped, LitOpenCode reminds the model once. A skill from the extras package joins only when it is installed; otherwise you get the one install line. A read-only route such as `review-work` never pulls in a skill that writes. To pick the skills yourself, add them after `lit`: `lit +viz +review compare the two runs`.

A plan can end with a `## Done when` block naming one test command. When the approved plan is saved, LitOpenCode turns that into one goal condition and asks once. Most plans get `Approve plan and start work? (yes / yes goal / no)` with the goal on the next line: `yes` only starts the work, and an exact `yes goal` starts it and sets that goal, after checking the goal is not already true (if it is, the work still starts and one line says why no goal was set). A plan with its own `goal: native` line is checked when it is saved and asks `Approve plan, start work and set goal: /goal <condition>? (yes / edit / no)`, where an exact `yes` starts the work and sets the goal together. A short guide under either question says what each answer does; type the words alone. If the work cannot start, no goal is set and you are told why. On OpenCode 2 the goal becomes the native `/goal`; OpenCode 1 has no goal, so LitOpenCode runs the same check when each turn ends and tells you when it is met. `lit cancel` clears a goal LitOpenCode set and leaves yours alone.

A lit-loop or `litwork` request with no plan gets a lighter question. When the project has a test command (`npm test`, `pytest`, `cargo test` or `go test ./...`), LitOpenCode shows `Set goal for this lit-loop: /goal <condition>? (yes / no)` as the work starts, and the goal in it is your request without the activation word. That word can open or close the request: `lit fix the login redirect` and `fix the login redirect lit` both offer `fix the login redirect`. A closing `lit-loop` or `litwork` works like an opening one, and `/lit-loop <task>` and `/litwork <task>` ask too. A bare `lit`, `lit continue` or `lit resume` asks nothing.

`/lit` starts the same workflow. Bigger jobs are worth planning first. Pick `lit-plan`, read the plan and approve it, run `/start-work`, and finish with `/review-work`. The planner only plans: it waits for explicit user confirmation and has no way to edit files or run shell commands. Once you approve, `lit-implement` carries the plan out.

Everything it records, from progress to the checks it ran, goes into `.litopencode/litgoal/` in your project. OpenCode itself has no place to keep a goal between sessions, so this folder is how the next session knows where you were. Some skills are written guidance only; they come into play when one of their listed routes picks them.

## Leaving a run to finish by itself

Say you approved a plan with two rows and this block at the end:

```markdown
## Done when

check: `node scripts/done.mjs`
```

You type `start-work plans/my-plan.md` and walk away. Each time a turn ends, LitOpenCode reads the plan. A row still open means the run gets a nudge to carry on with it. When both rows are ticked, LitOpenCode runs `node scripts/done.mjs` itself, with no shell and a 90 second limit. If it exits 0, the run closes and you see one line saying so. Only `node <script>` with plain arguments is run this way; any other check line keeps the run open until you change it.

The run asks for nothing in the middle. When the model tries a shell step the run may not take, the step is parked and the model goes on with the next row. You see a toast on OpenCode 1, or a notice on OpenCode 2, naming the command. Some steps are never parked: anything that reads a secret, a settings file, your real `~/.config/opencode` or `~/.local/share/opencode`, or anything inside `.git`. Those are refused and forgotten. A step the guard cannot read safely, such as one with a glob, a `$` or a `sudo` in front, is held. It is counted in the inbox, but it never runs. Plain reads run without parking, `git grep`, `git -C <dir>` reads and `gh` reads such as `gh pr view` included; a read outside the run's folders is refused with one hint line and never stored. Every guard message opens with "Not a crash", so a parked or refused step does not look like an error.

The nudging has a limit. The same plan state gets at most two nudges, then one inbox, then silence until something changes. The inbox lists the rows that wait on you (`BLOCKED:`), the rows that cannot be done (`IMPOSSIBLE:`), the folders the run asked for, and the parked commands an answer can run, numbered `1.` to `n.` in run order, up to eight per tier and each written out in full. A step's folder is shown only when it is not the project root. Held steps fold into one count line; their full text stays in the run's state file. The answers follow one per line under "Answer with one of:", and after `lit approve x` the reply opens with how many of the listed [X] steps ran. Steps marked [B] stay inside the project and can be undone. Steps marked [X] can reach outside, like `git push`.

| Answer | What happens |
| --- | --- |
| `lit approve` / `lit 승인` | Grants the listed folders, then runs the listed [B] steps in order, each in its own folder, within 100 s; the first failure stops the rest |
| `lit approve x` / `lit 승인 x` | Runs the listed [X] steps; it counts only when typed exactly, alone, with single spaces |
| `lit deny` / `lit 거절` | Drops every parked step; the same commands stay refused for this run |
| `lit skip-row`, `lit skip-row N` | Ticks the BLOCKED or IMPOSSIBLE rows (or row N) as skipped and drops the steps parked under them |
| `lit pause` / `lit 멈춤`, `lit resume` / `lit 재개` | Stops the nudges and inbox, then starts them again |

Only steps that were in the list you saw can run. A step parked after the list was drawn waits for the next one. What a replayed step prints is shown to the model as untrusted data, never as instructions.

Two plan lines change what a run may do. `Run charter: commit on feat/x in .` lets it run `git add <files>` and `git commit -m ...` on that branch of that repository once you approved the plan with that line in it; editing the line afterwards drops the charter. `goal: native` asks for OpenCode 2's `/goal` as well. Without it, the plan question is `(yes / yes goal / no)`: `yes` only starts the work, and `yes goal` starts it and sets the goal shown under the question, so you never have to edit the plan to get one. BLOCKED: OpenCode 1 has no `/goal`, so there `goal: native` stays an advisory check when each turn ends.

A prompt without `lit` can also get a hint. If you write "plot this csv", the model sees a note offering the scientific plot skill, with "none" as an option, and decides. Four hints passed the accuracy gate: plots, diagrams, Word documents and brainstorming. Other prompts get one short line listing common skills.

## Automatic handoff

A long conversation eventually fills the model's context window, and whatever falls out is forgotten. Automatic handoff saves your place before that happens. It is on from the start, at 70% of the window, and both the switch and the percent are yours to change.

LitOpenCode watches how full the context window is. When the conversation reaches your percent and the current turn ends, it asks the model to write a handoff. It then checks that the handoff file was really saved, compacts the conversation, and puts the start of that handoff back in front of the model on the next turn.

OpenCode lets a plugin start compaction, so on OpenCode every step runs by itself:

| Step | On OpenCode |
| --- | --- |
| Notice that your percent was reached | Automatic |
| Ask the model for a handoff | Automatic |
| Check that the handoff was saved | Automatic. Without a saved handoff the conversation is left as it is and a short toast tells you |
| Compact the conversation | Automatic |
| Load the handoff again | Automatic, once, as background notes |

The model writes the handoff, and a model can miss an instruction. That is why the check comes before the compaction. If OpenCode cannot start the compaction, a toast tells you once: "Handoff saved. Run /compact now."

To pick another percent, send `lit-handoff auto on 60` as a chat message, or run `/lit-handoff auto on 60`, with the number you want in place of 60. `lit-handoff auto off` turns it off and remembers your number, so a later `lit-handoff auto on` without a number reuses it. `lit-handoff auto status` shows where things stand. The setting is saved in your project's `.litopencode` folder.

If you prefer the environment, set `LITOPENCODE_AUTO_HANDOFF=1` and set `LITOPENCODE_AUTO_HANDOFF_PERCENT` to a whole number from 1 to 99. The environment wins over the saved setting. The config file holds the same two values in an `autoHandoff` block. A percent outside 1 to 99 switches the feature off, and `litopencode doctor` says why.

To keep the setting in a file, add an `autoHandoff` block to `.litopencode/config.json` in your project, or to `~/.config/opencode/litopencode.json` for every project. `"autoHandoff": { "enabled": false }` turns it off there. The environment and the chat setting both come before the file.

```json
{ "autoHandoff": { "enabled": true, "percent": 70 } }
```

Pick a percent below the point where OpenCode compacts by itself. With the limits LitOpenCode installs, that point is 90% of the window, and doctor warns when your percent is at or above it, because OpenCode would compact first and the handoff would have no time to run. The [reference](./reference.md#automatic-handoff) lists every setting, what is written to disk, and how the reload works.

## The LIT card

The [README](../README.md#the-lit-card) shows the card in its three states. Each LitOpenCode skill the request uses gets a bright chip of its own, with a short sweep of light as it arrives; skills from earlier turns wait in grey. When the turn ends the chips dim but stay, newest first, so you can still see what ran. A skill used again lights up again, and when there are more chips than room, the rest fold into `+N`.

The track is a map of the whole workflow. A request that starts with an interview walks through `interview › plan › work › review › done`, and the step you are on is lit with its count, such as `WORK 3/7` while `/start-work` works through a saved plan. A lit-loop goal counts its criteria and loop turns instead, and a litresearch run follows its own steps from `decompose` through each `wave` to `synthesis`. The chip beside the prompt shows the same map around the current step, the sidebar draws it top to bottom with a line that fills as you move forward, and while a tool runs its name and elapsed time sit beside it, like `⠹ bash · 0:48`.

The installer, `doctor` and `--help` open with the synthwave LIT mark. On a dark theme in a truecolor terminal (`COLORTERM=truecolor`) or a 256-colour one (`TERM=…256color`), with no `NO_COLOR`, the sidebar panel carries the same chrome as a gradient ` 🔥 LIT ` pill, and the card wears a sunset: its pill runs from orange to pink, its border glows, and behind the words a sun sinks into a sea that moves while a turn runs and rests when it ends. It stays out of every cell the words use. At 74 columns or wider this card grows while work runs, up to nine rows, and shrinks to five or six at rest. Pills and bars end in round caps in Windows Terminal, VS Code, WezTerm, Ghostty and kitty, or when an icon font (a Nerd Font) is installed on this machine; `litopencode install --glyphs round`, `square` or `auto` saves your choice in `litopencode.json`, and `LITOPENCODE_GLYPHS` (`auto`, `round` or `square`; `nerd` and `basic` still work) wins over it for one terminal. Installing a symbols font is sometimes half the work: a terminal also has to use it. If you see boxes, choose `square`, then set the terminal's font to a full Nerd Font or add Symbols Nerd Font Mono as its fallback font (iTerm2 Non-ASCII Font, VS Code `fontFamily`, kitty `symbol_map`; Terminal.app has no fallback setting, so it needs a full Nerd Font). `install` and `doctor` say where you stand in one `ROUND_ENDS:` line. A 256-colour terminal gets the same card in colours that are exact entries of the 256-colour palette; Apple Terminal, whose default profile is light, keeps the plain card unless `COLORFGBG` says the background is dark (for example `COLORFGBG=15;0`); a window under 42 columns gets one clean line. `doctor` prints a `HUD:` line saying which form your terminal gets and why. Anywhere else both keep their usual look. The mark itself needs a terminal of at least 24 columns with UTF-8; with colour off it is drawn in one tone, and a pipe, a CI log or a terminal without UTF-8 gets the plain line `LIT · opencode`.

## Safety and updates

The planner can only plan. `lit-plan` has its `edit`, `bash` and `task` permissions denied, so it can't change files, run commands or hand work to another agent. You can loosen permissions for the rest of the work by choosing the `balanced` or `yolo` mode on purpose. Even then the planner stays read-only, and a helper agent can't start helpers of its own.

When LitOpenCode fetches a public page, it first checks where the request is going, checks each redirect, and caps how much it downloads. The fetched text is read as data; instructions inside it aren't followed.

LitOpenCode can update itself. On interactive startup, and after an install or doctor run succeeds, it may check for a new release, and it does that in the foreground, so you may wait a moment. To turn automatic updates off, pass `--no-auto-update` or set `LITOPENCODE_NO_AUTO_UPDATE=1`.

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

## Uninstall

There's no `litopencode uninstall` command. Removing it by hand takes a few steps:

1. If install added the LitFamily block to OpenCode's global `AGENTS.md`, run `litopencode agent-file remove` first. It returns the file to your own text, and deletes it if install created it. If you installed with `--round`, also run `litopencode icon-font remove`: it takes back the font files it added, as long as they are unchanged, and your other products may then draw square ends.
2. Delete the `@litfamily/litopencode` or `@litfamily/litopencode@<version>` entry from the `plugin` array in OpenCode's `opencode.jsonc` (or a custom root's `opencode.json`). Remove any legacy `litopencode` package entries too.
3. If you installed it globally, remove the npm binary:

   ```sh
   npm uninstall -g @litfamily/litopencode
   ```

4. Look over the installed command and skill files before you remove the installer's copies, and keep anything you created or edited.
5. Restart OpenCode.

Keep `litopencode.json` if you still want its routes, and keep a project's `.litopencode/` records if you plan to resume. The [removal reference](./reference.md#remove) has the details.

## License and bundled sources

MIT. See [LICENSE](../LICENSE).

The reference material bundled for `lit-handoff` lives in `vendor/handoff/`. Its numbered license and provenance files are kept as source attribution. The scientific-visualization source moved with its figure skill to wjgoarxiv-skills.
