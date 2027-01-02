# Changelog

Notable user-visible changes are recorded here. Registry and Git release operations
are tracked separately from this product history.

## 1.1.31 - 2027-01-02

- On OpenCode 2, the goal question after `/lit-loop <task>` now names your task. Before, it could quote LitOpenCode's own text in its place, and it came even when you typed `/lit-loop` without a task. The same holds for `/lit`, `/lit-work` and `/litwork`.
- The command files in `~/.config/opencode/command` no longer name a folder that an update removes afterwards. `/lit`, `/lit-loop`, `/lit-work` and `/litwork` carried such a path after `litopencode update`; the running plugin now names the guide from its own place. The files are written anew with the update, and files of older versions are understood as well.

## 1.1.30 - 2027-01-02

- Updates now work when `~/.config/opencode/skills` or `command` is a symbolic link to a folder of your own. Before, `litopencode update` stopped there with an internal error, and on OpenCode 1 the plugin did not load at all once a newer version was out. **If you have such a link, run `npx @litfamily/litopencode@latest install` once by hand**: version 1.1.29 and older cannot update themselves there.
- A failed update no longer loses what you saved while it ran. When only the download failed, nothing in your config folder is touched. When a later step failed, the old files come back, and what they replaced is kept in `before-restore` in the backup folder under `~/.litopencode`; `litopencode update` names that folder. On OpenCode 1 the plugin then loads with the old version and waits a day before it tries again; before, it did not load. Behind a linked folder only the entries LitOpenCode wrote are put back.
- When an update takes too long or fails, the steps it started are ended with it. Before, OpenCode's own plugin step could go on and write the new version into your settings after the old ones had been put back.
- When a settings file such as `opencode.json` is a symbolic link, the update is left out and OpenCode starts with the version you have. `litopencode update` says so in one sentence and names the command that updates anyway. For a linked config folder, and for a link that leads to no folder, it says what to put right. `doctor` names the cause of an update left out at the start of OpenCode 1. An update that could not begin no longer leaves a backup folder behind.

## 1.1.29 - 2027-01-02

- The line beside the prompt no longer highlights `WORK` while the chat rests, on OpenCode 1 and 2. It now shows the stage by its plain name, with the plan's count as before, as the card and the sidebar already did. The stage lights up again when the chat works.
- In WSL the list of chats now also goes into Tern for Windows. That program draws the WSL tabs but loads only the plugins of Windows, so the list never showed there, and a chat in WSL did not learn which pane it is in. Now one yes puts it into both, and an update brings it to those who already have the list. Open a new WSL tab to see it. `litopencode tern status`, `tern remove` and `uninstall` cover both places.

## 1.1.28 - 2027-01-01

- On OpenCode 1, a chat you stop with Esc now stays stopped until your next message. Before, a `start-work` run went on by itself a moment later, because OpenCode reports one stop twice and LitOpenCode heeded only the first report. The goal check, the receipt check and the automatic handoff now wait for you in the same way.
- On OpenCode 2, Esc now also holds back two more things that started a stopped chat again. A chat above the handoff percent (40 by default) worked once more to write its handoff; it now does so when your next turn ends. A start-work reply that had already reported its progress was told to go on; it no longer is.

## 1.1.27 - 2027-01-01

- The LIT panel in the sidebar now rests when the chat rests: `○ IDLE`, or `◆ YOUR TURN` while it waits for you, with no stage lit and the plan's count still there. Before, it kept saying `● working` after the turn had ended, on OpenCode 1 and 2.
- The status card and the sidebar count a plan's rows as the run does. Before, a checkbox inside a code block of the plan, shown only as an example, was counted as a row, so the card could say `2/5` for a plan of three rows.

## 1.1.26 - 2027-01-01

- `/start-work order-page` now finds the plan by its name alone, such as `plans/order-page.md` or `plans/2027-01-01-order-page.md`, in `plans/` and `.litopencode/plans/`. Before, only a path ending in `.md` started the run. When no open plan has that name, or two have it, nothing starts and the reply lists the plans to choose from.

## 1.1.25 - 2027-01-01

- When a running plan has open rows marked `BLOCKED` or `IMPOSSIBLE`, the status card and the sidebar now say how many beside the count: `3/22 · 18 blocked`. Before, a run that had tried every row could look as if it had hardly begun. The list in Tern says it behind the count and the helpers. Where a line has no room, this goes first; a plan without such rows looks as before.
- The report at the end of a run without questions now gives the restore command with `npm exec` in front, so it also works when `litopencode` was never installed globally.
- `lit` now also works when your sentence names a command such as `/lit-team`. Before, such a name anywhere in the message switched a typed `lit` off, with no card and no skill. End the message with `lit` and the skill you named runs (`compare the two parsers with /litresearch lit`). A name in quotes, backticks or a code block still starts nothing, and a command at the start of the message works as before. `/start-work` and `/lit-now` still need to start the message; inside a sentence they are plain words.
- In the terminal app Tern, the sidebar can now list the OpenCode chats of the window, on OpenCode 1 and 2. The chat that asks you something comes first, with its question and how long it has waited; the others show whether they work, failed, finished or rest, their stage, plan count and helpers. A click leads to the chat, and `Next OpenCode chat that needs me` in Tern's command palette goes from one to the next. Install and update ask once where Tern is found, with No as the default; `litopencode tern install`, `tern remove` and `tern status` do it by hand, and `litopencode uninstall` takes the list out. Inside Tern, OpenCode keeps a small file per pane in `~/.litopencode/tern`, readable by you alone and removed when the chat closes. While the chat waits for you, the file also holds the question or the command or path it asks permission for, 80 letters at most. It is written also when you answered No to the list; `LITOPENCODE_NO_TERN=1` stops it. A file left by a crash is removed by a later OpenCode in Tern once it is more than a day old. The list is for Tern on this computer only: no phones, and no Tern on Windows from WSL.
- While the agent works between two tools, the LIT line beside the prompt now shows a fire word such as `kindling` or `forging`, on OpenCode 1 and 2. `litopencode config spinner off` hides the words.

## 1.1.24 - 2026-12-28

- `lit now` now also sees a question the assistant wrote at the end of its reply, in plain text, bold or italics, and says that session waits for you. Before, only a question asked with the question tool counted. The skill check at the end of a turn lets such a question pass too.

## 1.1.23 - 2026-12-28

- `lit now` in a new session no longer names a question from days ago as the one thing to do. After a day without an answer the question moves to the "next waiting" line with its age, and its session no longer counts as waiting. For a fresh question the card now shows the question itself; before, it only named the session.

## 1.1.22 - 2026-12-27

- On Windows, when a step you approved or the check that ends a run reaches its time limit, the programs it started through Git's `sh`, such as those of `npm test`, are ended too. Before, they could go on running although the run said "timed out".
- Saving or searching a note no longer fails now and then with "Knowledge file changed" when another session saves a note at that same moment. It waits its turn and reads again.

## 1.1.21 - 2026-12-27

- On Windows, a run without questions now reads a script it wrote also when `PATH` leads to it, when it carries a known program's name (`own/node`), and when its path is written as Git Bash writes it (`/c/work/ship`). A push or publish inside it used to go through there. `find ~ -delete` is refused there too.
- A run without questions no longer refuses harmless commands such as `own/make all` as "outside the project" when the project folder's name holds a space or, in some commands, a letter outside A-Z.
- A run without questions no longer stumbles over a script or program called `constructor`, `toString` or another name that every JavaScript object has. The guard stopped with an error there, so a harmless command was refused.
- A run without questions now also reads a script the run wrote when a `cd` before it does not last, such as `(cd src); own/ship`, and when the same command gives it a new path with `ln`, or by copying or moving its folder. Before, a push or publish inside it could pass.
- A run without questions no longer stumbles over an unusual bracket in a command, such as `gh run view --jq '.jobs[]|…'`. The guard stopped with an error there.
- On Windows, the check that ends a run now works when it is `npm test` or another npm, pnpm or yarn script. Before, it could not start there, so a finished run stayed open.
- On Windows, a step you approved with `lit approve` or `lit approve x` now runs, in the `sh` that comes with Git for Windows. Before, it ended with "exit 127" and stayed on the list. Without Git for Windows it still stays there, and the answer says why.
- On Windows with some Node versions (seen on 22.15), the update check remembers its last answer and the knowledge store opens. Before, both took their own file for a changed one, because that Node describes one file in two ways.

## 1.1.20 - 2026-12-26

- `lit plan` now asks which of your data a new command could overwrite or delete, the program's own data file included, and plans a check that tries it. A backup or question you did not ask for is offered, not planned. Plan review sends a plan back when this is missing.
- `lit review` keeps a problem at its full severity when you or the author already knew about it. It is listed as `known` until the code prevents it or you say to leave it, and lost data always blocks completion until then.
- One word asks where things stand: type `lit now`. `lit 지금`, `lit 현황`, `lit adhd`, `lit 어디까지`, `lit rewind`, their commands and a plain question such as "What should I do now?" all give the same answer. A session with work answers about itself; a new one shows the card of your recent sessions. Add `detail` or `자세히` (`lit now detail`) to get the board of all recent sessions from anywhere.
- `lit recap`, `/lit-recap` and the drawn project map are gone. Type `lit now` instead of `lit recap`. An update removes the old command file; one you changed yourself is kept. `lit recap <words>` is now an ordinary task.
- A status word is read only when it is the whole message, so `lit adhd fix the login bug` is now a task, not a card. A bare word is answered in the language you use; `--en` and `--ko` still choose.
- The security mode of `/autoresearch` no longer counts a threat as handled because the agent called the risk accepted. Only your own yes does that; until then the threat stays open and is listed.
- When the computer's clock is set back during a run without questions, the guard no longer takes a script the run has just written for an old one: from then on it judges every script by the programs it starts. Before, a `git push` hidden inside such a script could pass.
- The restore point a run takes at its start stays when older ones carry a later time, from a clock that ran ahead and was put right. Before, with five such older ones, the new one was deleted at once and the run still said it had one.
- A run without questions no longer refuses a command only because one of its steps lists or reads something outside the project (`npm test; ls ..`). It still refuses when another step could use the names from that list, and secret files stay closed.
- A run without questions refuses to read outside the project after a command points `PATH` at a folder the run can fill (`PATH=$PWD/bin:$PATH ls ~/notes`), since `ls` may then be the run's own program. Folders of the system, of tool installers and `node_modules/.bin` stay fine.
- In a run without questions, a script the run wrote is read before it runs when `PATH` or `hash` leads to it by name (`PATH=$PWD/bin:$PATH ship`), as it is when called by its path. A push or publish inside it stops the command.
- A script the run wrote is also read when it carries the name of a known program and is called by its path (`bin/npm test`, `bin/git status`). It used to be taken for the real program.
- A run without questions no longer stops `export PATH="/opt/homebrew/bin:$PATH"; npm test`. Setting PATH to program folders writes to none of them.
- `node $PWD/x.mjs` is read like `node ./x.mjs`: it runs when the script is harmless and stops when the script pushes or publishes.

## 1.1.19 - 2026-12-25

- `lit now` (or `lit 지금`, `lit 현황`, `/lit-now`) says where this session stands: the stages, what is happening, and what you have to do, which may be nothing. In a new session it shows the `lit adhd` card of your recent sessions instead. `lit adhd` and `lit recap` work as before. A plain question such as "What should I do now?" or "현재 상황은?" gets the same answer without `lit`, when it is the whole message. It only reads: running work goes on, and a question that waits for your answer stays open. It works on OpenCode 1 and 2.

## 1.1.18 - 2026-12-25

- A run without questions is stopped less often by mistake. Writing or editing text that mentions `git push` is no push, a name set to a plain value is read as that value, and a Node or Python script the run wrote is judged by the programs it starts. What was refused for a reason stays refused, and several ways around the guard that used to work are now refused too.
- A project over 500 MB or 50,000 files now gets a restore point: it leaves out the largest folders. The run names them at the start and in the report, because changes in there cannot be undone, and it refuses to delete them whole.
- A restore deletes nothing. What it replaces or removes is moved to `.litopencode/restored-over/` and named. It writes only the files that differ, byte for byte, and `--exact` leaves files older than the restore point alone. Before, `--exact` could remove saved files in folders with Korean names on a Mac.
- In an asking run, a shown list of only `git push` and `git tag` steps still counts after 30 minutes when nothing they send has changed. A step whose file changed after it parked is shown once more and then runs. A held step and a plain `git fetch` or `npm view` no longer keep a finished run open.
- In an asking run, one file you name by its full path in your prompt may be read without a question. A secret file or a folder is never opened this way.

## 1.1.17 - 2026-12-23

- The extension pack now carries the 3D scenes family: `3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review` and `3d-plant`, 17 skills in all. They have no pointer folder, so they install, update and remove without one, and the install question names them (rendering needs Blender, which the pack does not install). Someone who has the ten and never said no is asked only about the seven; a No stays a No.
- `install --agent` lists the pack as a question for the user: default No, no answer means No, and only an explicit yes, after the install, runs `npm exec --yes --package @litfamily/litopencode@latest -- litopencode extensions install --all --yes`.
- `extensions install --yes` now fetches the shelf first, so a cached copy older than the newest editions cannot hide them; it goes on with the cache only when it cannot fetch and the cache already holds every skill asked for. A dry run with an old cache no longer fails on a skill the cache lacks. `update --all` means every installed extension and no longer stops on one that is not installed.

## 1.1.16 - 2026-12-23

- `install` stops when the copy that runs is older than the installed LitOpenCode, says so and changes nothing. Before, `npx` could pick an old global copy and put it over a newer install. `--allow-downgrade` installs the older one on purpose.

## 1.1.15 - 2026-12-23

- Knowledge captures at the same moment no longer make one another fail, also the first ones in a project: each waits while another writes or frees the lock, and notes added in between are kept.

## 1.1.14 - 2026-12-22

- An abandoned lock is taken over by one waiting process only, so two sessions no longer write the run record, the plan or the knowledge store at the same time.
- A step you approve with `lit approve` or `lit approve x` runs once at most: it leaves the list before it runs, and nothing runs when the run state cannot be saved. An answer that could not be saved says so.
- When the run is cancelled from another window while an approved step runs, no later step starts and none comes back to the list.

## 1.1.13 - 2026-12-22

- A parked step that timed out on an earlier answer is held with that reason instead of running again, and the steps after it still run.
- A finished run whose `## Done when` check timed out at the stop says so once. At the next stop in the same state the run closes and asks you to run the check yourself, so it no longer stays open.

## 1.1.12 - 2026-12-21

- Round ends are the default, and nothing is left to choose. `install` and `litopencode update` add the pinned symbols font on macOS and Linux when no icon font is here, with no question and no `--round`; a failed or offline download prints one `ICON_FONT:` line and the install still exits 0, and Windows is unchanged. A session start with no icon font hands one detached `icon-font add` (60 s, at most once a day, throttle file `icon-font-check.json` in `~/.litopencode`) to a child and does not wait for it; the automatic update never downloads. `litopencode icon-font add` adds the font by hand, and `LITOPENCODE_NO_ICON_FONT=1` keeps every automatic download away.
- `install --glyphs round|square` is gone and the `glyphs` setting with it: `--glyphs auto` is accepted and does nothing, `--round` is accepted and does nothing, and a `glyphs` value saved by an older install is read as `auto`. The only escape for a terminal that shows boxes is `LITOPENCODE_HUD_GLYPHS=square`; `LITOPENCODE_GLYPHS` is no longer read. `ROUND_ENDS: shown` is gone; `install` and `doctor` print `ready`, `check` or `square` with the reason.
- The lane gauge in the card is drawn without brackets: `▉▉░░░░░░ 3/10` where the caps are not drawn, and the same cells with a round end on each side where they are.

## 1.1.11 - 2026-12-20

- A route word such as `recap`, `review-work` or `comprehend` counts only as a word of its own. Inside a path, a file name, a URL or a joined name (`lit continue .../2026-12-19-recap-readme/RESUME.md`, `recap-oc2닫아줘`, `lit fix docs/review-notes.md`) it no longer picks a route (a dot joins a name only before a letter, digit, `_` or `-`; hyphen compounds such as `plan-only` and `review-and-fix` keep their route); `recap해줘`, `recap을 보여줘` and `recap.` still open the recap, `recap컴포넌트` does not.
- `lit adhd recap en`, `english`, `ko`, `korean`, `영어로`, `한국어로` (and `--ko`) pick the language of the recap, never a session id; a real session id after it still opens that session. The language counts only when nothing but language words and one id follow `recap`.
- The lit-loop goal question runs nothing from your project before you answer: the `litwork` action `goal-propose` no longer runs the check, and a finished piece of work asks no goal question. Without a test command the model runs its own failing check first, as ordinary work.
- Typing the next plan's start no longer closes the earlier run when its own Done-when check has failed or timed out, a lane of it is still at work, or the plan you named does not exist. When it does close a finished run, the start says so and that the check was not run at that moment.
- `litopencode doctor` no longer advises an update that an older receipt describes once a newer version is installed or running.

## 1.1.10 - 2026-12-20

- `lit crucible` (also `lit-crucible`) can now be pointed at a plan that exists. Before anything is ticked it writes a premortem: how the plan would probably break, each cause tied to a row, the points where the run needs you, and what to watch for as a reason to halt. Once a run is going it replies `CONTINUE`, `FIX` or `STOP`, decided by a new read-only `lit-oracle` helper; on the planning-only `lit-plan` agent behind `/lit-crucible` the session decides alone, says so, and prints the plan lines instead of writing them. Without a plan you get the planning packet as before, and with several open plans it asks which one you mean. It never ends a run or ticks a row.
- The start-work driver brings the check up once for each stuck row, on its second reminder. `lit-plan` mentions it under a plan with eight or more rows, or one that pushes, publishes, migrates or deletes.
- Automatic handoff now starts at 40% of the context window, down from 70%. It is still on from the start, and a saved percent, the environment and a project setting still win in the same order. To get 70% back, run `litopencode install --auto-handoff 70` (or `litopencode config autoHandoff 70`).

## 1.1.9 - 2026-12-20

- **An ultra-brainstorm launch needs a bare count.** `100`, `40 agents` or an offered label starts the run; `No, not 100 agents` stops it and a number inside a sentence asks again.
- **Nothing from your project runs until you answer a plan question.** Saving a plan, `goal: native` included, runs no check; the `yes` runs it once, and a plan with no open row gets no goal.

## 1.1.8 - 2026-12-20

- **The installer asks at what context percent the automatic handoff runs.** One dial card (← → five points, ↑ ↓ one point, a typed number, `o` for off, Enter) saves the answer as your default for every project. It starts on the value in force, so Enter alone changes nothing, and it warns when OpenCode would compact first. `--auto-handoff <10-95|off>` answers it for scripts and agents; a plain `--yes` install, a dry run, CI and pipes never ask and never change it. A percent or an off typed in a project with `lit-handoff auto` and the environment still win, and the HUD card now follows the same sources.
- The demo film in the README is new, in English and Korean: one real request from the first word to the finished card.

## 1.1.7 - 2026-12-19

- **The HUD card shows the version inside its LIT badge** (`🔥 LIT v<version>`), on OpenCode 1 and 2. It was only on the prompt row or the line under the prompt, where it is the first thing to go on a normal window width.
- **`lit adhd recap` stays right after a plan closes.** A closed plan that `HANDOFF.md` still points to no longer supplies the north star, finished goals leave the roadmap, and the "Running now" part names the agents it found.
- **`litopencode update` moves an older pin.** When `opencode.json` or `opencode.jsonc` names an older `@litfamily/litopencode@x.y.z`, the update moves it to the new release with a backup. `--yes` never waits for an answer and is not consent to the extension pack.
- **A shorter README.** Install, one first request, what you can type and what you see. The LIT card, goals on OpenCode 2, the handoff messages and the full workflow moved to the guide, the gallery to the screens page, and the diagrams and extension commands to the skills page.

## 1.1.6 - 2026-12-19

- **`/start-work` starts the plan you were just shown.** A plan is kept as a draft also when you type `lit plan <task>` in chat and the agent stays `lit-loop`. A bare `/start-work`, `start-work`, `go` or `yes` then starts it, with no JSON to save first. After some rows are ticked, the same line goes on with the same plan. Several open plans are listed instead of guessed.
- **Every command message reaches its own conversation on OpenCode 1.** Command text used the same internal id each time, so from the second use on a machine it replaced the text of an older conversation and the model never saw the plan or the reason a save was refused. This affected every LitOpenCode command.
- **`/start-work save-plan` accepts an edited plan.** Without a revision number it takes the next one. A plan file that was ticked or edited is kept beside the new one as `<name>.md.old-1`. The draft it came from is kept the same way, so a finished plan is not run again. JSON in a code fence, in quotes or with real line breaks is read, and a refusal says why and what to do next. The plan still needs `"approved": true`.
- **A finished run closes on OpenCode 1, and one left open no longer blocks the next plan.** A run could stay open after its last row when the model reported progress in the same turn. `/start-work` then held back the next plan, in other sessions for up to 2 hours. Such a run now closes by itself, and a finished run left by an older version gives way to the next plan.
- **Two sessions opened at the same moment no longer fail with `EEXIST`.**
- **`/start-work` starts a run on OpenCode 2.** The command printed its text and began nothing.

## 1.1.5 - 2026-12-19

- **`lit adhd recap` is a journey map.** Without a session id the recap draws five sections: a header with a one-line summary; the road, which is the last week's finished plans as stations on one route in date order with k/n bars, then what runs now, the next plan and a star; what runs now; what waits on you (unpushed local commits, parked steps, HANDOFF asks, a cancelled run to start again, a session that asks); the distance to the north star, with bars passed read from the plan's own north-star table and the roadmap total, only from recorded facts; and one next step in a heavy frame. A footer lists what could not be read. `--lang ko` or `en`, 100 columns that fall back to a vertical route, colour only on a terminal (truecolor or 256, never with `NO_COLOR`), `--glyphs ascii` for terminals without UTF-8, and `--format md` for the chat reply, which the model prints exactly. `lit adhd recap <session>` and `lit adhd detail` stay as they were. A plan whose first lines say `Status: dropped` is not open work, a `Summary-ko:` line names a plan in the Korean map, and ⏳ ✅ ⭐ now count two columns.
- **A `WAITING-ON-USER` reply ends the continuation.** The start-work continuation stops after a reply that says `WAITING-ON-USER`, also while a row is blocked, a step is parked, or only a path boundary is parked.
- **Lit words in test-result lines do not route.** A `lit` word inside a quoted or listed test-result line no longer starts a workflow.
- **The OpenCode 2 footer shows the version.**
- **Patched development dependencies.** The OpenCode 2 plugin types move to 2.6.4 and `cross-spawn`, `effect`, `glob` and `tar` are pinned to patched releases, so `npm audit` reports no vulnerability. Nothing changes in the packed runtime.

## 1.1.4 - 2026-12-19

- **Extensions install from one yes or no.** A moved-skill pointer, the skill-plan "not installed" hint, the interface hand-off and the next-session notice now tell the agent to ask the user one y/N (default No, in the user's language). On a yes the agent runs `litopencode extensions install <id> --yes` itself and carries on with the installed skill; on no or unclear it installs nothing and does not ask again that session. Several missing extensions are asked about once.
- **`extensions install`, `update` and `remove` ask in a terminal.** Without `--yes` they print the plan, then ask `Install now? [y/N]` (`Update now?`, `Remove now?`); Enter is No. `--yes`, `--dry-run`, CI and piped runs never wait.
- **The end of `litopencode install` and of an interactive `update` offers the extension pack once.** One y/N replaces the command list. Enter is No and a No is remembered (`extensionsOffer` in `litopencode.json`); the product's own `--yes` is not consent. Without a terminal it prints one line. A failed install shows the real error and is never reported as installed.
- The ten pointer stubs keep the four manual lines in `docs/skills.md` as a fallback and link to them.

## 1.1.3 - 2026-12-18

- **`git add <folder>` on the charter branch is checked file by file.** start-work lists what git would stage and refuses the whole add when the folder holds a credential file, instead of parking every folder add.
- **A `BLOCKED:` note after a finished sentence marks the row.** Under a plan row, `BLOCKED:` after a finished sentence (or after `- `) now counts, not only at the start of the line.

## 1.1.2 - 2026-12-17

- **A missing interface skill gets one install line.** When lit-loop builds a web interface and `frontend-ui-ux` is not installed, the reply now gives `litopencode extensions install frontend-ui-ux --yes`, the same line the skill's pointer gives, instead of a copy line that needed a clone of wjgoarxiv-skills.

## 1.1.1 - 2026-12-17

- **The ctx readout follows your handoff percent.** With `lit-handoff auto on <N>`, the status card's ctx percent and gauge turn yellow from N-10 and red from N. With auto-handoff off, nothing changes.
- **A narrow card keeps ctx.** On a 30-column card with auto-handoff on, ctx and the handoff badge both disappeared. Now the badge gives way first and ctx stays.

## 1.1.0 - 2026-12-16

LitOpenCode 1.1.0 asks fewer questions, helps more by itself when you type `lit`, and stays quiet when you do not.

- **A plan run asks nothing.** Type `start-work <plan>` and walk away. LitOpenCode first saves a restore point of the project, then runs every local step and refuses only a short list: a push, a publish, a tag, a version bump, a reset, a commit outside the plan's `Run charter`, a secret or settings file, a write outside the project, a download piped into a shell, and any command that asks for administrator rights. Refused steps wait for nobody. One report at the end lists what was done, what was refused and the command that restores the project.
- **A restore point.** `litopencode start-work restore <work-id>` puts the files of a run back as they were at its start. Add `--exact` to remove the files the run made.
- **A switch.** `litopencode autonomy ask` brings back the asking run, where a step the guard would stop waits for `lit approve`. `litopencode autonomy zero-touch` sets the no-question run again, and `litopencode autonomy` shows the setting. A run an agent starts on its own still asks.
- **Skills carry their key steps.** A `lit` prompt gives the model the few steps that decide the result for each skill that fits (debugging, refactor, review, research, structural search, humanizer, crucible), and the model names its choice in one line, such as `Skills: debugging use`.
- **Helpers when the task needs them.** A `lit` prompt reads as one of five shapes: single, explore, parallel, fan-out or review. A wide read gets one explore helper, separate units get one helper each in their own git worktree, a risky change gets a fresh reviewer with a five-minute limit, and dozens of similar items wait for your yes. `litopencode why "<prompt>"` prints the route and skill plan a prompt gets and writes nothing.
- **Quiet without `lit`.** A prompt without `lit` starts no workflow, loads no skill steps and calls no helpers. The only addition is a short hint for a plot, a diagram or a Word document, and only when that extension is installed. The one-line skill list is gone.
- **More commands.** `litopencode config` lists and sets every setting. `evidence`, `prune`, `sessions`, `invite`, `workflow-check`, `workflow-stage`, `update`, `uninstall`, `path` and `run` are new, and `extensions prune-versions` joins the extension commands. `lit check-back` gives a report of a run from saved state. The guide lists each one.
- **A lighter always-on context.** The rules, agent text and references that every session reads are shorter, and the detail they used to carry now loads only when a task needs it.

### Added

- `litopencode start-work restore <work-id> [--exact] [--root <dir>]` and the restore point behind it. At the start of a run LitOpenCode records the project in a private store, `.litopencode/snapshots.git`, through its own index, so the project's own git is never touched. Left out are `.git`, the state folder, `node_modules`, `.env*`, `*.pem`, `*.key`, `id_*` and any file over 5 MB. The last five runs are kept. A project over 500 MB or 50,000 files, a missing git or a snapshot that takes more than 20 seconds gives no restore point, and the run then asks as before, with one line saying why.
- `litopencode autonomy [zero-touch|ask] [--dry-run] [--root <dir>]`, also reachable as `litopencode config autonomy <value>`.
- `lit clear` empties the list of parked steps without running or refusing anything. Typing only `stop`, `pause` or `멈춰` pauses a run.
- `lit-handoff auto on <percent>` saves the handoff and reminds you to run `/compact`; add `compact` (`lit-handoff auto on 70 compact`) to compact as well. The default setting and the environment variables still compact on their own.
- `litopencode config [<key> <value>]` lists and stores every setting in `litopencode.json`: `autonomy`, `receiptGate`, `verifyNudge`, `mark`, `look`, `motion`, `glyphs`, `accent`, `appearance`, `band`, `notify`, `club`, `agentFile`, `autoHandoff`, `autoUpdate` and `outputStyle`. A mistyped key or value stops with exit 64 and writes nothing. `attribution` is listed as `host-no`, since OpenCode adds no commit trailer.
- `litopencode evidence` (or the whole prompt `lit evidence`) prints the goal's criteria, helper lanes and gates. `litopencode prune` (or `lit prune`) reports which always-loaded memory and rule text could be shorter and changes nothing. `litopencode sessions` lists the live sessions of a project. `litopencode invite @<id>` records your inviter on this machine and turns on the club look. `litopencode workflow-check` and `workflow-stage` feed the status card.
- `litopencode update` checks npm and updates with a backup and a rollback, and `litopencode uninstall` removes LitOpenCode's entries and restores your files. `--dry-run` shows every write and makes none, and a mistyped `--dry-run=<value>` stops with exit 64 before anything runs.
- `litopencode path` prints the installed plugin folder, and `litopencode run -- <args>` starts OpenCode after the install. `litopencode extensions prune-versions` lists old cached extension versions and deletes them only with `--yes`.
- `litopencode doctor` prints an `OFFICIAL_BUILD:` line and warns when the copy names another package or repository. It also warns with `DOUBLE_LOAD_WARNING` when the plugin is registered twice.
- A global `npm install -g` only prints the one setup line. It sets nothing up by itself, and npm may hide the line unless you pass `--foreground-scripts`.
- `lit check-back` gives a report-only turn from saved state: rows done, status, parked steps, whether the plan has been idle, and the goal. OpenCode gives a plugin no timer, so nothing runs by itself. While another session owns a live run it can read the run and cannot change it, and `lit lane-finalize <lane>` closes a helper that never returned.
- Quality checks, off or advisory by default. `receiptGate` (`off`, `shadow` by default, `enforce`) notices a code edit with no passing check after it. `verifyNudge` (off by default) asks once for a check. A `lit` turn that edits an interface file waits for a clean browser probe or a line `Interface limitation: <why>`. An edit that adds whole-line comments hands those lines to the comment checker.
- The litgoal ledger gains a register of open questions (`litopencode unknown add|resolve|list`), evidence tied to files by hash (`record-evidence --inputs`) that reopens a criterion when a file changes, a capped continuation on OpenCode 1 while criteria stay open (8 turns or 30 minutes), and `litopencode native-worker`, which prints or starts a separate worker session.
- A finished `lit-plan` reply with task rows is saved as a draft under `.litopencode/plans/drafts/`, and a new session names the newest saved plan. `lit workflow` and `lit ultracode` propose a team split and start nothing before your yes. A request that refuses a deliverable ("not a deck") or points at one already made is not run as a skill. On Windows a bundled rule explains how Git Bash paths differ.
- The status card shows the model, the context window, the 5-hour and weekly limits when the host sends them, a run-out estimate, the git branch, the weight and cache rate of the last turn, `handoff@70%` while automatic handoff is on, and `quiet for 12m` on a helper that went silent. Parked steps and waiting rows are named. A toast marks each change of workflow, stage, goal or lane. `config notify finish` sends a notice when a long turn ends. `NO_COLOR` and `TERM=dumb` paint no colour, and `LITOPENCODE_HUD_COLOR_DEPTH` forces a depth.
- Five Korean prose agents (`lit-korean-prose-editor`, `lit-korean-style-analyzer`, `lit-meaning-preservation-auditor`, `lit-native-flow-reviewer`, `lit-polish-orchestrator`) join the read-only specialists, and a `lit-fetch` tool reads a public page with the same checks as `fetch-public`.
- Each session keeps its own folder under `.litopencode/sessions/`, one idle for 7 days moves whole to `.litopencode/archive/sessions/`, and `.litopencode/` ignores itself in Git.
- The model picker, `--model` and `/lit-model` offer `gpt-6.3-astra` (frontier reasoning; `low` to `max`, `xhigh` recommended) and the GPT-6.2 models `gpt-6.2-astra` and `gpt-6.2-sol` (coding lead). A fresh install plans and reviews with `gpt-6.3-astra` at `xhigh`, and `momus` and `litwork-reviewer` follow it. Helpers stay on `gpt-6-luna` at `max`. `gpt-6.2-astra`, `gpt-6-astra` and `gpt-6.1-sol` stay in the menu as earlier generations; a saved route that names them keeps working, and every Astra id refuses `none`.
- `lit-code`, `debugging` and `lsp-setup` install their reference files. Before, an install copied each `SKILL.md` and nothing else, and the links inside led nowhere.

### Changed

- A start-work run refuses a command that prints a credential or the environment (`gh auth token`, `git credential fill`, `git var -l`, `printenv`, a bare `env`) in both modes. Before, the asking run parked it as an [X] step, so `lit approve x` could have run it.
- The start-work guard reads Bash by meaning. Quoted dollar text, reader globs, flat reader loops, a `cd` joined by `&&`, and a new-path `touch`, `mkdir`, `cp` or `mv` inside the grants run without asking and are logged. `npm --prefix <folder> run <script>` is judged as the same call made from that folder, and `bash`, `sh` or `zsh` with a script file runs like a granted node script. Secrets, host homes and the steps that reach outside the project still stop.
- A `## Done when` check that is a project test command such as `npm test` or `pytest` now closes the run. A check LitOpenCode does not run is handed to the model once when every row is ticked, and at the next stop the run closes and says the check was not run.
- `go` answers the plan approval question as `yes` does, from the same record and 2-hour window (kept on disk, so it survives compaction and works from a nested folder), on OpenCode 1 and OpenCode 2; with nothing waiting it names the plan to type. `lit approve` shows the newest eight per tier, runs them in parked order, and drops a step whose named file changed since parking. With no run open, `lit approve` and `lit deny` start nothing and say nothing is parked. `lit cancel` finds the run from a nested folder, takes over a dead holder's lock after a second, empties the inbox, closes the goal armed for the run and says in one line what it closed.
- A read-only request (explain, review, research, plan) gets no goal question. A `lit` run no longer writes a check script just to have a goal, and when a check command cannot become a goal the refusal names commands that can.
- A prompt without `lit` gets nothing added when no hint fits, and hints name only installed extensions. A part OpenCode adds to a message no longer activates `lit` or changes the handoff setting; only the words you typed count.
- Every compaction, `/compact` included, leaves `.litopencode/handoff/precompact-<session>.md` with the start-work plan, its progress and the current row, and asks the summary to keep them. A HANDOFF.md written in the two hours before is named first.
- A code task gets `lit-docx` only when it names a Word file. `lit` as the object of a Korean "applied or switched on" modifier is product talk and no longer activates `lit-loop`. Without `lit`, an English build verb routes to `frontend-ui-ux` only when the page word follows within three words or the request says design, audit or harden.
- The reviewer a risky `lit` task asks for gets a limit in its brief: about five minutes, the likeliest failures first, no exhaustive sweeps.
- Every runtime skill's description opens with its trigger and stays short; the long text moved into the skill body.
- The status pill takes the Tokyo Night gradient with tone-on-tone letters, cards carry no version and skill chips no bolt, and the installer palette moves to Tokyo Night.
- The status card and the automatic handoff count context the same way. On OpenCode 2 the handoff left reasoning tokens out, so it fired late or never; on OpenCode 1 the card counted them twice.
- A repeated `lit <task>` in one session shows its own skill plan and route line. A bare `lit` or `lit continue` keeps the running plan.
- `lit` no longer makes OpenCode ask for permission to read its own route notes, which live outside your project; `opencode run` stopped there. A permission rule you wrote still wins.

### Fixed

- A start-work run closes when its pinned check passes; before, the plan question accepted a project test command and the run never closed.
- A typed `start-work <plan>` that starts the run no longer also says `BLOCKED:`.
- On OpenCode 1 a continued start-work run and the skill-plan reminder stay on the agent and model of the session's last turn, and the driver waits for the resume turn after an automatic handoff's compaction, so the two no longer send a prompt each. On OpenCode 2 a small `lit <task>` no longer writes the project's lit-loop ledger.
- Pressing Esc on OpenCode 1 no longer gets an immediate nudge to go on.
- A `yes` to another question the model asked no longer sets the waiting `lit-loop` goal. The `lit-loop` prompt asks for the goal question only when LitOpenCode has not already shown it.
- A start-work run can no longer commit outside its `Run charter` through `merge`, `cherry-pick`, `revert`, `rebase`, `am`, `pull`, a shell string or a branch switch on the same line.
- The end-of-turn skill check no longer asks for a skill whose steps were already in the plan.
- `lit-handoff` no longer tells the model to load the skill it already pasted, and the automatic handoff request no longer passes through the `lit` prompt router as if you had typed it.
- The autoresearch, autoconference and wikify routes and the `lit-comprehend` verifier point into the installed skill. Before, they pointed at a `skills/` folder your project does not have. The shipped skills no longer tell a model working in your project to run LitOpenCode's own tests and scans.
- Listing words such as `users, admins, guests` after `lit` no longer asks for one subagent per word.
- The humanizer and document guards no longer ask the model to rewrite text you wrote and it did not change.
- Prompt and skill text that named a removed mode, an old route, a word-count target or a rule the guidance below it contradicts was corrected.

## 1.0.69 - 2026-12-13

- `lit-xlsx` (Excel workbooks, family `sheets` in wjgoarxiv-skills) joins the moved-skill pointers, so there are ten. The skill picker, a bounded `lit` spreadsheet request and `litopencode extensions install lit-xlsx --yes` all reach it, and its pointer gives the OpenCode install line and builds no workbook.

## 1.0.68 - 2026-12-11

- The model picker, `--model` and `/lit-model` now offer the GPT-6.2 models: `gpt-6.2-astra` (frontier reasoning) and `gpt-6.2-sol` (coding lead), each with `low` to `max` and `xhigh` recommended, as OpenCode 1.19.5 lists them. A fresh install now plans and reviews with `gpt-6.2-astra` at `xhigh`, and `momus` and `litwork-reviewer` follow it; `gpt-6.2-sol` is the coding-lead alternative. Helpers stay on `gpt-6-luna` at `max`, since there is no GPT-6.2 Luna.
- `gpt-6-astra` and `gpt-6.1-sol` stay in the menu as the previous generation. A saved route that names them keeps working and is not rewritten; `doctor` still checks their efforts, and a saved `gpt-6-astra` route still gets OpenCode's native `reasoningEffort`.
- GPT-6.2 ids, like the other GPT-6 ids, have no inferred `-fast` alias, and `gpt-6.2-astra` refuses `none`.

## 1.0.67 - 2026-12-04

## 1.0.66 - 2026-12-04

- A read chain with one `git ls-remote <remote>` may carry the exit-code label some models add, `; echo "<label>:$?"` (a word label, `$?` the only `$`, after a step that is not itself a label); it parks as a [B] step like the same chain joined by `&&`. Any other `;` or `$` parks as before. The brief and every [B] and [X] park reply now add: "Run the row's own command; do not wrap it in extra check chains."

## 1.0.65 - 2026-12-03

- A session whose folder is inside one of LitOpenCode's own installed skill folders (`~/.config/opencode/skills/<id>`) or its npm package folder now runs without LitOpenCode, on OpenCode 1 and OpenCode 2, instead of writing `.litopencode` there. Before, that folder made the next install stop at "contains modified, missing, foreign, or unsafe files".
- `litopencode --version` and `litopencode -v` now print the package version and exit 0. Before, both stopped with "Unknown command".
- A step the start-work guard parks is now filed under the open row whose text names its command (`git push` under the row about the push), not always under the first open row, so `lit skip-row N` drops the right steps. `lit skip-row N` also drops the steps parked under a row that was ticked early, and the continuation rules tell the model to tick a row whose step was parked only after your `lit approve x` ran it.
- The consent for a start-work plan binds only its `Run charter:` and `Scope roots:` lines; the start-work skill now says so, and that a plan with neither stores the digest of empty text on purpose.
- The "Evidence references" line of `review-work` and nine other skills sends a reviewer to the project's own tests and checks and a real-surface probe, no longer to this package's own test files.
- The nine moved-skill pointers (`lit-docx`, `lit-pptx` and the rest) now answer with where the skill went, the one line `litopencode extensions install <id> --yes` and the shelf URL; the four manual lines come only when you ask for them.
- The help text, the doctor-installer skill and the stale-pointer fix of `extensions check` now name `@latest`, so a copy of LitOpenCode cached by an older run is not used for the install. When `opencode.json` pins a newer LitOpenCode than the running package, `doctor` adds a note under `install.plugin` saying which version is which and the command to run.
- During a start-work run, `ultra-brainstorm`'s `estimate.mjs` and `lit-humanizer`'s `detect.mjs` also run from the installed skills folder under an execute grant. A test proves each reads only (no write, network or extra process, and its folders stay byte-identical after a run). `browser-drive`'s probe stays an ordinary script because it starts your own browser driver.
- The LIT card (OpenCode 1 and OpenCode 2) reads the mission files every 2 s only while a turn, a tool, a waiting prompt, a lane or the rewind look can move it, and within 10 s after a host event. A quiet session reads them every 15 s, and after a slow read the next one waits four times as long (30 s at most). Host events still refresh at once, and the card looks the same. A goals.json written from a terminal while the session sits idle shows within 15 s.

## 1.0.64 - 2026-12-02

- During a start-work run, the helper scripts that LitOpenCode's own skills ask the model to run (the `lit-adhd` board `rewind.mjs`, `lit-team`'s `team.mjs`, `lit-hijack`'s `hijack.mjs` and `lit-plan`'s `scaffold-plan.mjs`) now run from the installed skills folder on OpenCode 1 and OpenCode 2, as long as the run holds an execute grant. Before, the shell guard parked them as tier X, so a run stalled at the first step that needs the board, the team packet, the hijack gate or the plan scaffold. Only those four files at that exact place are covered; a copy anywhere else, another file in the skills folder, or a link in their place still parks or is refused, and every path in the arguments still has to sit inside the grants.

## 1.0.63 - 2026-12-02

- For maintainers only, not packed: the real-host QA script takes `--sign-in-data <folder>`, a data folder in the system temp folder that you signed in to once (for example `opencode2 auth login --standalone xai` with `XDG_DATA_HOME` pointing there). The host then uses that folder instead of a link to your own `auth.json`, and the provider key variables of your shell (`*_API_KEY`) are left out, so only that sign-in is used. OpenCode 2 keeps some sign-ins outside `auth.json`, which the old link could not reach. A folder outside the temp folder or inside your home is refused.
- A start-work plan row that needs a push, tag, publish, release or version step is no longer left undone or marked `BLOCKED:` by the model. The start text, the continuation, the charter note and the skill now all say the same thing: make the shell call, the guard parks it with its command and folder as an `[X]` step for your `lit approve x`, and the run goes on with the next row.
- The start text, the implementation agents and the start-work skill now spell out the `litopencode-progress` fence (`schemaVersion`, `workId`, `revision`, `progressId`, `summary` and an optional `boundary`), with an example that the tests parse, so the model no longer reads the plugin's installed code to find the format.
- On OpenCode 2 a prompt without `lit` that fires a suggestion rule now leaves a record, as it already did on OpenCode 1: the prompt carries `typed: "suggestion"` and the ledger gets one `suggestion.offered` line with the rule names (never your text).
- On both hosts the `litwork` action `goal-propose` and the `review-work` action `lane` are no longer refused by the tool guard as invalid, and keep their `check`, `objective`, `lane` and `result` arguments (only strings pass). Because `goal-propose` runs its check once to see it fail, that run is now limited: only the `lit-loop` agent may ask (never `lit-plan`), a package manager runs only the repository's own `test`, `check`, `lint`, `build` or `typecheck` script, no word may name a path with `..` or outside the project, and during a start-work run the check takes the same shell verdict as a `bash` call and is refused, and listed for you, when that verdict would park it.
- For maintainers only, not packed: the real-host QA script (`npm run qa:host`) no longer reports what the host did not do. A live run needs `--budget` (model turns; a scenario past it is NOT-RUN budget); it runs the host in a private HOME and XDG folders with only a private copy of this checkout's packed payload as plugin, and refuses folders inside your real home; a turn with no reply text, a prompt the host never took, or a provider block (which also stops that host's later scenarios as NOT-RUN) never passes; the verdict reads the saved copy of the state; plan-start-park says NOT-RUN blocked when a one-shot host ended before the turn-end driver ran; new scenario `loop-no-test`, and bare-lit and litgoal fail when the model read the plugin's own code.
- The lit-loop goal question (asked by the model when the project has no detectable test command) no longer replaces the work: the prompt and the two skills now say to carry on with the change and show the question at the end of the final reply, so a one-shot run still finishes the task.

## 1.0.62 - 2026-12-01

- The two primary agents, `lit-loop` and `lit-implement`, no longer have a step limit. You watch these two and can stop them yourself, and a limit of any size cut a long task off in the middle. The background specialists `lit-forge` and `lit-persistence-runner` keep their limit of 200, so one that runs in circles out of sight still stops.

## 1.0.61 - 2026-12-01

- The `lit-loop`, `lit-implement`, `lit-forge` and `lit-persistence-runner` agents now get 200 steps in one request, up from 24. OpenCode stops an agent at its step limit and asks it for a summary, so a longer task was cut off in the middle. The limit is still there to stop an agent that runs in circles.

## 1.0.60 - 2026-12-01

- The hint after an edit that names the interface skills now reads a file's path inside the project. A project that lives at `/app`, or under a folder named `ui`, `pages`, `styles`, `components` or `app`, no longer gets that hint for every file it edits; a folder with one of those names inside the project still does.
- The humanizer now judges which files are internal (plans, evidence, ledgers, handoff files, `.lit…` state folders) from the project root down. A project that lives under a folder with one of those names used to be skipped silently, with no scan and no block; it is scanned now, while its own `plans/` and state folders stay skipped. A `.git` placed inside `plans/`, `evidence/` or a `.lit…` folder does not make that folder a project root. Without a `.git` above the file the whole path counts, as before.
- The one-time next step that the lit-adhd brief leaves for `go` is now taken by exactly one caller. Two prompts arriving at the same moment could both read it and both act on it.
- For maintainers only, not packed: `npm test` now runs the CI placeholder guard scan, so a release command spelled in one piece fails locally, and the CI step fails when a scanned folder is missing; new tests cover OpenCode 2 compaction after a marked handoff.

## 1.0.59 - 2026-12-01

- The LIT card now looks the same on a 256-colour terminal as on a truecolor one: the same sunset, badge and bars, drawn in colours that are exact entries of the 256-colour palette on every surface, instead of the plain card. A terminal that announces no colour depth keeps the theme's own colours, as before.
- Apple Terminal announces 256 colours but its default profile is light, so it keeps the plain card unless the terminal says its background is dark. If yours is dark, set `COLORFGBG=15;0`; a light `COLORFGBG` keeps the plain card. `NO_COLOR` and a light theme still give the plain card too.
- The narrow card no longer keeps a stray fragment of the sea after its last word. Below 42 columns the card is one clean line (badge, stage, count) instead of a clipped frame.
- `litopencode doctor` prints a `HUD:` line with the form of the card your terminal gets and why (colours, Apple Terminal, window width), and under OpenCode 2 a note on where the card is claimed and that the prompt footer line draws nothing below about 70 columns.
- For maintainers only, not packed: a real-host QA script (`npm run qa:host`) drives the signed-in OpenCode 1 and OpenCode 2 and judges the lit scenarios from host and plugin records; its `--hud` mode draws every card, chip, panel and home line in three colour modes with no host and no model turn.

## 1.0.58 - 2026-11-30

- A bare `lit` request for a plot or chart of measured data can now plan `lit-scientific-visualization` as a normal companion, and the model may load it the same way as the other moved skills. The plan line no longer says "user types /…".
- A bare `lit <task>` now runs `lit-loop` as the base and lines up every skill that fits, up to eight besides the base. Each planned skill is required: the model loads it with the `skill` tool or writes `SKIP <id>: <reason>`. When a turn ends with a planned skill still open, LitOpenCode reminds the model once, on OpenCode 1 and on OpenCode 2 builds with `experimental.idle`. A moved skill counts as loaded only when the real skill loaded; its pointer stub does not count.
- That reminder waits while the plan question waits for your answer, and it is skipped after you stop the turn or once a start-work run is active; a run that starts drops the earlier skill plan, also when your `yes` starts a run that finishes in that same turn.
- Only your own last `lit +…` picks skills, and it is taken out of the request text, also in the lit-loop goal question. A quoted or pasted `lit +x` is ignored.
- The start-work driver's own messages (nudges and the inbox) start no route, skill plan or skill hint, even when a row's text says `refactor` or `lit plan`.
- Every start-work guard message now opens with "Not a crash: LitOpenCode's start-work guard stopped this call on purpose."
- Plain reads run during a start-work run without parking: `git grep`, reads through `git -C <dir>`, and `gh` reads (`gh api` as a GET, `gh pr list`, `gh pr view`, `gh run view`). A read outside the run's folders is refused with one hint line that names the plan's `Scope roots:` line, and it is dropped.
- A `Run charter` now commits with `git -C <repo>` in its own repository, including files of that repository outside the project. `git add ':/'` stays refused, and `commit -F <file>` takes a file only from the repository or the run's own folders.
- Held steps have their own ceiling of 32 and leave the parking caps to runnable steps. The inbox lists runnable steps first, and a full list tells the model to add a `BLOCKED: <reason>` line and go on.
- The inbox is shorter. It numbers the steps an answer can run, names a step's folder when it differs from the project root, folds held steps into one count line and puts each answer on its own line. It opens with "LitOpenCode start-work is waiting on you" (or "is done"), `lit approve x` replies with how many of the listed [X] steps ran, and the closing line of a finished run is one sentence.
- The plan question is now `Approve plan and start work? (yes / yes goal / no)` with the offered goal under it: `yes` starts the work, `yes goal` starts it and sets that goal. Saving a plan runs no check; the offered check is tried when you answer `yes goal`, and when it already passes the work starts with one `No goal set:` line. A plan with its own `goal: native` line still asks `(yes / edit / no)`.
- A plan with a `## Orchestration` section or a dependency matrix says who runs each row, and `/start-work save-plan` refuses it while a part is missing. Only those headings declare lanes, and `Orchestration: single lane` always saves. `/review-plan` (also `lit review plan`) reviews a saved plan by name and audits who runs each row.
- The context gauge on the LIT card now moves at every percent.
- This session's running lanes come first on the card, so a running lane stays in view ahead of `+N more`.
- On OpenCode 1 every reply opens with the LIT sunset mark down to its horizon line, and the LIT IGNITED toasts on both hosts show the same rows.
- For maintainers: routine dependency-update pull requests are switched off; security updates are not affected.

## 1.0.57 - 2026-11-27

- A start-work run can now finish while you are away, on OpenCode 1 and 2. When a turn ends with a row still open, LitOpenCode nudges the run on, at most twice for the same plan state. Once every row is ticked it runs the plan's `## Done when` check itself (`node <script>`, no shell, 90 s cap) and closes the run when it passes. You do not have to type anything.
- A shell call the run may not make is now parked instead of stopping the turn. Local steps that can be undone are tier B, everything else (push, publish, package scripts, network calls) is tier X. Secrets, settings files, real host homes and `.git` internals are still refused and never stored. A step the guard cannot read, such as one with a glob, `$` or a `sudo` prefix, is held and never replayed. Readers run only in their read-only forms, and the repo's own `npm test`, `npm run test|check|lint|build|typecheck` and `node --test` run without parking. Writes into the run's own state folder, `.git/hooks` or `.git/config` are refused, also through a patch body or a chain of links. The inbox shows a digest of its list, and a list edited after it was shown never replays. The Done-when check and replayed steps are killed with their whole process group, and each autopilot message is cut at 6000 bytes. The inbox is built to fit that size, and only the steps it shows can be replayed. The Done-when check is pinned at start (command and script digest) and never runs once its pin is missing or no longer matches. A plain prompt or a side `lit` route in the middle of a run leaves the guard on. The guard fails closed when it cannot read the run, save its state or check a lane's parent, and a shell command over 4096 bytes is refused without being stored. A command that would remove or move a folder holding the run's state or `.git` is refused, and the edit and write tools get the shell's protected-path check. The protected check follows `cd`, writes inside the git folder are refused, `sort` reads only with its ordering flags, and a damaged run or parking state refuses the call instead of resetting. A set-aside `git remote`, `git remote -v` or `git remote get-url` no longer keeps a finished run open; `git remote show` and `git fetch` still do. Copies and moves into a folder are checked by where the file lands, `git stash -u` (also as `--incl` or `--al`) and a state-holding `git clean` are refused, `jq -L` is refused and `import` is not a reader, glob operands are expanded for the protected check, the recursive check is made per command in a chain with `-a` recursive only for `cp`, and typed `lit cancel` ends a run whose state file cannot be read or fails its schema.
- When a run cannot finish, you get one inbox at the end. It lists the waiting and impossible rows, the parked folders, and up to eight parked commands written out in full. You answer with `lit approve` (folders and [B] steps), `lit approve x` typed exactly (the [X] steps listed), `lit deny`, `lit skip-row [N]`, `lit pause` or `lit resume`. Korean words work too: `lit 승인`, `lit 거절`, `lit 멈춤`, `lit 재개`.
- Each parked call now shows a notice by default: a toast on OpenCode 1, a TUI notice on OpenCode 2. The notice only tells you; it approves nothing.
- A plan line `Run charter: commit on <branch> in <repo>` lets the run commit on that branch after your `yes`. If the plan changes after the question, the charter is dropped. A charter never allows push, tag, publish, reset or a version bump.
- A plan now gets a native goal only when it has its own `goal: native` line. That goal always ends with ", or the latest reply starts with WAITING-ON-USER:, or after 30 turns". OpenCode 1 has no `/goal`, so there it stays an advisory check.
- Run messages no longer tell you to type `lit cancel`. It still works.
- A prompt without `lit` may now get a short note naming LitOpenCode skills that fit, with "none" as an option, and the model decides. Rules ship only when they reach recall ≥ 0.85 with near-miss false positives ≤ 0.10 on a sealed held-out fixture. Four rules passed: scientific plots, diagrams, Word documents and brainstorming. Any other prompt gets one short catalog line.

## 1.0.56 - 2026-11-26

- `litopencode install --agent` prints the install steps for a coding agent and writes nothing. Help, the first card and a run without a person at the terminal point to it.
- `install --round` adds the Symbols Nerd Font Mono font for round pill ends when no icon font is here; `litopencode icon-font remove` takes back the files it added while they are unchanged.
- `install --glyphs auto|round|square` saves the ends in `litopencode.json`; `LITOPENCODE_GLYPHS` (`auto`, `round` or `square`; `nerd` and `basic` still work) wins over it for one terminal.
- `install`, `update` and `doctor` end with one `ROUND_ENDS:` line: `shown`, `ready`, `check` or `square`, with the reason and one fix.

## 1.0.55 - 2026-11-25

- The status card is rebuilt for a dark theme in a truecolor terminal, at 74 columns or wider. One frame carries the LIT pill, the discipline and the state; inside are the stage map, the task with its bar, the running job, the lanes and the skills; the context use and the plan limits sit on the bottom edge. The card grows while work runs, nine rows at most, and goes back to five or six at rest, so the prompt moves when work starts and stops. Other terminals and themes keep the four-row card.
- Pills, bars and lane lines get round ends on the card, the sidebar panel, the prompt chip and the installer. They appear in Windows Terminal, VS Code, WezTerm, Ghostty and kitty, or where an icon font is installed; `LITOPENCODE_GLYPHS=round` forces them and `LITOPENCODE_GLYPHS=basic` turns them off.
- The sun in the sunset stands three rows tall in every state when the window has 24 rows or more. A session at rest keeps a dim sun beside its last goal.
- The installer's cards are redrawn: the LIT mark is centred and sized to the window, values line up in one column, buttons carry an outline, each question counts as a step (`LIT 3/10`), and a failed step adds an `INSTALL STOPPED` card with the stage, the reason and the next action. The closing card says the version is installed. Cards now appear from 12 rows instead of 16.
- Pipes, CI, `--yes`, `TERM=dumb`, small windows and runs with a `LITOPENCODE_*_PROMPT` variable print the same bytes as before. The questions, their order, defaults and stored values are unchanged.
- The README cover is a new loop: a terminal in the sunset look framed by the LIT card, a pixel LITFAMILY wordmark and a striped half-sunk sun, in place of the seven robot panels. The still for reduced motion is its first frame.
- The README demo is a new silent loop of one request with the LIT card, its toast, the todo-driven bar, two lanes and the completion moment, with a Korean copy for the Korean page; the OpenCode screen around the card is redrawn.
- The installer asks its questions as cards: provider, model, effort, the route to look over, permissions, output style and the LitFamily block. The default is marked and highlighted, arrow keys and Enter choose, `y` or `n` answers a yes/no, and each answered card folds to one line. The install steps and a closing summary are cards too, and warnings stay on screen.
- A provider with many models gets a scrolling list that filters as you type, and `Type provider/model` is checked inside its card.
- The questions, their order, their defaults and what is stored are unchanged. `--yes`, CI, pipes, `TERM=dumb`, windows under 40 columns or 16 rows, and runs with a `LITOPENCODE_*_PROMPT` variable keep the numbered prompts and the same output. `NO_COLOR` on a terminal now draws the cards without colour, so it moves the cursor; `TERM=dumb` avoids that.

## 1.0.54 - 2026-11-25

- The LIT card wears a synthwave sunset on a dark theme in a truecolor terminal, on OpenCode 1 and 2. Its border glows from pink through violet to cyan, the LIT pill runs from orange to pink, and in the blank end of the rows a sun sinks into a sea under stars. The scene moves six times a second while a turn runs, then dims and stops. It is drawn only where no word is, so the card keeps its four rows, its words and its widths; the sun is three, two or one row tall by the free space, and a narrow card has none.
- `"motion": false` keeps the sunset still. `NO_COLOR`, a light theme or a terminal without truecolor keeps the plain card.
- In Windows Terminal and the VS Code terminal the card's gauges get round ends.
- The README pictures of the card are redrawn with the sunset, and the guide and reference explain it in both languages.

## 1.0.53 - 2026-11-24

- The installer's model menu lists every provider OpenCode knows, including one you added yourself in `opencode.json` (OpenCode 1 `provider` or OpenCode 2 `providers`), plus a "Type provider/model" entry. `--model my-gateway/deepseek-chat` works the same way. A custom model gets no effort step, and an id OpenCode does not list is refused with the close matches.
- New `/lit-model` in chat: it lists the models by number and saves your pick as the lead and helper model in `litopencode.json`, so every new terminal starts with it after OpenCode restarts.
- A model you set for a LitOpenCode agent in `opencode.json` is no longer replaced by the category route.

## 1.0.52 - 2026-11-24

- A start-work lock folder that has no owner record yet is left alone for at least 5 seconds, so a process that has just created it can finish writing its owner record. A creator whose new folder was moved aside before that tries again.
- The README and the guide now explain the synthwave LIT mark and its plain fallbacks, a request that ends with `lit` and the goal question it asks, and how a lock left by a crashed process is recovered, with the list of lock folders and what to do if one still blocks.

## 1.0.51 - 2026-11-24

- The install, `doctor` and `--help` output now opens with the synthwave LIT mark, and the TUI panel shows a gradient LIT pill.
- The goal question now also comes when the request ends with the activation word, as in `fix the date parser lit` or `… 부탁해 lit`: the words before it become the goal. Plain `lit <task>` and `<task> lit` ask it now (bare `lit`, `lit continue`, `lit resume` and `lit.` still ask nothing), and so do `/lit-loop <task>` and `/litwork <task>` on both hosts. The 1.0.48 notes that bare `lit` and slash commands do not ask are out of date.
- A hyphenated `lit-loop` as the first or last word of a request now routes like `lit loop`. A mention inside a sentence or a question such as `what does lit-loop do?` still routes nowhere.
- A state lock left by a process that crashed no longer blocks for good. The start-work, evidence-ledger, knowledge and plan-save locks take over a lock with no owner record, a dead owner, or an unreadable claim after 30 seconds, and any lock older than ten minutes even when its pid now belongs to another process. `lit cancel` gets through such a lock instead of repeating "send lit cancel again", and a lock timeout now names the lock path and its holder.

## 1.0.50 - 2026-11-22

- `ultra-brainstorm` now runs every lane you approved. A long run used to stop early once ideas started to repeat, or lose its place after a context compaction. The run now writes each batch of ten lanes to `lanes.jsonl` and each reducer's clusters to `clusters.jsonl` under `.litopencode/brainstorm/<slug>/`, reduces each slice of 30 lanes as soon as it is in, and picks up at the next lane after a compaction. The plugin also counts the lanes itself: if the session goes idle with lanes still owed, it sends one `LitOpenCode ultra-brainstorm guard:` message naming the next lane, and after two idles in a row with no new lane it pauses until you type `continue` (or `계속`).
- The goal question now comes with a short answer guide. Under `Approve plan, start work and set goal: /goal <condition>? (yes / edit / no)`, and under the lit-loop `Set goal for this lit-loop` question, a small table says what each answer word (`yes`, `edit`, `no`; the lit-loop question has only `yes` and `no`) does, ending `Type the word alone.` The TUI toast shows the same guide as plain lines, and the model shows it in your language with the answer words kept in English.

## 1.0.49 - 2026-11-22

- `ultra-brainstorm` idea lanes return their ideas again. `lit-ideator` ran with one step, and OpenCode adds a "maximum steps reached" instruction to an agent's last step that overrides the brief and asks for a status summary, so every lane answered with that summary instead of its JSON. The agent now has three steps; with every tool off it still ends after its first reply.

## 1.0.48 - 2026-11-21

- A lit-loop or litwork run with no plan can now get a native `/goal` too. When the prompt names an objective and the project has a test command (`npm test`, `pytest`, `cargo test` or `go test ./...`), LitOpenCode itself shows `Set goal for this lit-loop: /goal <cond>? (yes / no)` as the loop first starts (a toast in the TUI), where the condition is that command exiting 0 with the objective done, so it never depends on the model asking. An exact `yes` on a later prompt arms the goal the way a plan's goal is armed and starts no start-work run; any other prompt drops the question. With no test command, the model asks through the `litwork` tool's new `goal-propose` action after a failing check. A check that already passes, cannot run or is not an allowlisted test command asks nothing. On OpenCode 2 the armed condition becomes the native `/goal`; OpenCode 1 checks it when each turn ends and says once when the check passes and the ledger is complete. Slash commands (`/lit-loop`, `/litwork`) do not ask the hook question yet; they use `goal-propose`.

## 1.0.47 - 2026-11-18

- A `lit` prompt that asks for more than one kind of work now gets up to three skills at once. LitOpenCode names them on the line after the LIT IGNITED line, picks a companion only for what you asked (a chart, a diagram, a deck, a review, a risky design) and never adds a write-capable skill to a read-only route. A skill from the extras package is used only when it is installed; otherwise you get its one install line. `lit +viz +review …` picks the skills yourself.
- `ultra-brainstorm` (`/ultra-brainstorm`, or `ultra-brainstorm …` in chat) brainstorms at a scale one context cannot hold. It asks once how many idea lanes to launch (100, 300 or a number) and shows a token range calibrated from a real 100-lane OpenCode 2 run (about 3.5–6.7M tokens for 100 lanes, most of it the session dispatching the lanes; per-lane figures count only the lanes that answered), then sends the lanes through OpenCode's `task` tool to a new `lit-ideator` agent that uses no tools and the lowest effort its model accepts. One reducer per 30 lanes folds the ideas and one judge scores them; you get a sorted top list and pick. Notes go to `.litopencode/brainstorm/<slug>/`. Without the `task` tool it says BLOCKED.
- `lit-team` is new in LitOpenCode. Type `lit team <goal>` (or `/lit-team`) and this session becomes the orchestrator: it splits the goal, says in one line how the members will run (subagents through OpenCode's `task` tool for two to six separate slices, batches of task calls for many similar items, git worktrees when slices edit the same files, herdr panes only when the session runs inside herdr), writes one brief per member with its own scratch folder under `.litopencode/team/<slug>/`, wakes a stalled member once, merges, re-runs every check on the merged tree and answers with one report. No member commits or pushes. The bundled `team.mjs` keeps the packet and archives it with a receipt.
- Approving a plan now starts it and sets its goal with one `yes`. A plan can end with a `## Done when` block naming one test command; when `/start-work save-plan` saves it, LitOpenCode builds one condition from it (at most 500 characters), refuses judgment words, push-only success and commands it does not allow, dry-runs it to make sure it is not already true, and asks `Approve plan, start work and set goal: /goal <condition>? (yes / edit / no)`, on OpenCode 1 and OpenCode 2 alike. On OpenCode 2 the question also goes to the notice row, and in a one-shot run the reply ends with it instead of starting the plan. An exact `yes` starts the start-work run for that plan and sets the goal: on OpenCode 2 as the native `/goal`, on OpenCode 1, which has no goal, as a check LitOpenCode runs when each turn ends. A refused start sets no goal and says why; `no` starts nothing. When no goal can be set the question is `Approve plan and start work? (yes / no)` with the reason. `lit-loop`, `start-work` and `litwork` no longer create a goal by themselves, and `lit cancel` clears a goal only when LitOpenCode created it.
- `lit adhd` now answers with a six-line card by default: what changed since your last look, the one thing to do now with a short fingerprint, the exact text to type, why, at most two more waiting items, and which sessions it could read. A fixed rule table picks the action; only commits, finished runs and fully ticked plans count as done, a push or release only ever appears as a question, and an action whose records moved is withdrawn on the next look. The last look is kept in `.litopencode/adhd/cursor.json`. The card is in Korean, even for a prompt written in English; LitOpenCode itself picks English only when you add `--en`, "in English" or 영어로. `lit adhd detail` shows the KPI board as before.
- `lit-recap` moved into `lit-adhd` as its recap view, `lit adhd recap [session]`. The `lit-recap` skill is gone; `lit recap`, `litrecap` and `/lit-recap` still work, open the recap view and say once that it moved. An install removes the old `lit-recap` skill folder it wrote earlier and keeps one you changed.

## 1.0.46 - 2026-11-16

- Automatic handoff is now on by default at 70% of the context window, so a long conversation saves its place, compacts and loads the handoff back without you switching anything on. `"autoHandoff": { "enabled": false }` in `~/.config/opencode/litopencode.json` or `.litopencode/config.json` turns it off; `lit-handoff auto off` and `LITOPENCODE_AUTO_HANDOFF=0` still work. The block earlier installs wrote into `litopencode.json`, `{"enabled": false, "percent": null}`, is read as no choice, so it does not hold the new default off.
- LitOpenCode now remembers what it already showed you. The install's extensions notice prints and is relayed once per config folder until its text changes, and the "Earlier work here" suggestion appears at most once a day per project, across OpenCode launches. The record is an append-only `shown.jsonl` (a hash and a time per notice) in the project's `.litopencode` folder, or `.litopencode-shown.jsonl` in the OpenCode config folder for the install notice; a missing or damaged record shows the notice as before. Each start-work run's end is written there too: `sent` when it completes, `nothing` when it is cancelled, `waiting` when it parks a step for you.

## 1.0.45 - 2026-11-14

- LitOpenCode can now install and manage the extensions itself. `litopencode extensions list` shows each of the nine as installed (with the receipt's variant, install time and source), not installed, still a pointer, or a folder of your own, and names any same-name skill OpenCode also reads from `~/.agents/skills`, `~/.claude/skills` or the project. `litopencode extensions install <skill>` (or `--family <name>`, `--all`) does the four lines in code: it stops and names a competing same-name skill unless you pass `--allow-shadow`, moves the existing folder whole into `extension-backups/`, copies the shelf's OpenCode edition in and writes the receipt, now with a content hash. `update` reinstalls only what changed on the shelf and reports the rest as current, `remove` moves only folders that carry the receipt and refuses one of your own, and `prune-backups` lists the backups with their sizes. Every one of them is a dry run until `--yes`, and only `prune-backups --yes` deletes anything, inside `extension-backups/` alone. The shelf is fetched with git into `~/.cache/litopencode/extensions-src`, or taken from your own clone with `--from`; without git or a network the command stops and installs nothing. `litopencode extensions check` reports what needs a look with one fix line each, doctor prints the same as one `EXTENSIONS` line, and the install notice points at it once when it finds something. The four manual lines stay in the pointers, the READMEs and the notice.
- A few edges of `litopencode extensions` are now handled. A dry run of `update` fetches nothing: it says it compared with the cached copy and that `--yes` fetches first, so the result may differ, and with no cached copy yet it says the comparison happens after the fetch instead of listing every extension as an update. Git variables such as `GIT_DIR` that a git hook or an editor task sets no longer reach the cache's `fetch` and `reset`, so they cannot act on your own repository. A same-name skill is named once when you run the command from your home folder. A receipt counts only when LitOpenCode wrote it, and rewriting its source keeps the other fields. A move between two disks stops with a plain reason, and `check` lists a half-made copy that an interrupted run left in the skills folder. The help now shows `--root`.
- The extension install lines no longer delete anything. Each pointer, both READMEs and the install notice now give four lines: one that lists any same-name skill folder OpenCode also reads (`~/.agents/skills`, `~/.claude/skills`), one that moves the pointer folder whole, with any file you added to it, into a dated folder under `~/.config/opencode/extension-backups/`, which OpenCode never reads skills from, one that copies the extension in, and one that writes a small receipt, `.litfamily-extension.json`, inside the copy. Run the same lines again to update an extension; the move line alone removes one. `litopencode install` and its updates leave the copy and its receipt alone.
- The READMEs are shorter. Both landing pages now open with a short lead and scannable tables, and the long walkthroughs moved to the guide and the skills pages or sit in collapsed sections.

## 1.0.44 - 2026-11-11

- LitOpenCode's core is complete and works on its own, and the nine skills that make files are now LitFamily extensions, kept on the extension shelf wjgoarxiv-skills. Install the ones you use alongside LitOpenCode to get the full LitFamily experience. `litopencode install` says so when it runs, with the two install lines, and the first session after an install or update tells you once more. The README has a new Extensions section, and each pointer now calls its skill a LitFamily extension.
- An update no longer deletes files you added or changed inside a skill folder it replaces. They are copied first to a dated folder under `.litopencode-skill-backups/` in the OpenCode config folder, the installer prints where, and `litopencode install --dry-run` lists them under `nativeSkills.preserveFiles`. Before, both 1.0.43 and this release removed them without a word.
- Skill folders are replaced only after OpenCode has registered the plugin. When `opencode plugin` fails, the installed skills stay exactly as they were. While it runs, OpenCode loads the LitOpenCode version you are updating from, and that version used to update itself there first, replacing the skill folders before this release could copy your files out. The installer now turns that self-update off for the registration.
- Nine content skills moved to wjgoarxiv-skills (https://github.com/wjgoarxiv/wjgoarxiv-skills), a separate public collection where you install only the skills you want: `lit-pptx` (decks), `lit-docx` (documents), `lit-diagram-drawer`, `lit-schematic` and `lit-scientific-visualization` (figures), `frontend-ui-ux` and `visual-qa` (design), and `lit-typographic-motion` and `readme-studio` (video-covers). Each name stays as a short pointer, so the skill picker, the `lit` deck, report, diagram, P&ID and film requests, interface requests and `/lit-scientific-visualization` still land on it. The pointer says where the skill went and gives the two lines that copy its OpenCode version into `~/.config/opencode/skills/<id>`; `litopencode install` leaves that copy alone and `litopencode doctor` lists it as preserved.
- To get one back, clone the collection once and copy that skill's OpenCode version over its pointer, for example `rm -r ~/.config/opencode/skills/lit-docx` and then `cp -R <your wjgoarxiv-skills clone>/variants/litopencode/lit-docx ~/.config/opencode/skills/lit-docx` (under `$XDG_CONFIG_HOME/opencode/skills/` when that is set). The film skill then needs `node ~/.config/opencode/skills/lit-typographic-motion/runtime.mjs install` once. Start a new session afterwards.
- `litopencode motion-runtime` is gone, and install no longer pre-warms the motion runtime. Doctor no longer reports motion, Office or plotting dependencies. The vendored scientific-visualization source moved with its skill.
- The package drops from 1,615 files to 659.
- After updating, you can delete `~/.cache/litopencode/office` and `~/.cache/litopencode/motion-runtime` (under `$XDG_CACHE_HOME` when that is set), and OpenCode's copy of the old plugin under `~/.cache/opencode/packages/@litfamily/`. Nothing in LitOpenCode reads them any more, and the copies from wjgoarxiv-skills keep their own caches. The installer names the ones it finds. No other step is needed: `litopencode install`, or the automatic update, replaces the old skill folders it wrote with the pointers.

## 1.0.43 - 2026-11-11

- `lit adhd` now opens with a KPI board: the one thing to do now and exactly what to type, four counts (done, in progress, waiting on you, left) with an overall bar, milestones with their own bars, what was done lately, what is still to do, and up to five reminders shaped "thing → what to do" (a session waiting on you, lanes still working, uncommitted changes, unpushed commits, plans untouched for a week, the handoff's next item). The collector computes every figure and writes the board in Korean with `--lang ko`. The per-session cards are still there with `lit adhd detail` or `lit adhd 자세히`, under the board.
- Typing `lit cancel` (or `lit 취소`) as the whole message ends the project's start-work run from any window, including one opened in a nested folder or a linked worktree, with no JSON to paste. The session that owned the run is told on its next message.
- A step outside the run's grants no longer stops the run. It is parked (up to 16), the run keeps working on the rest, and a run with nothing else left ends its turn with one list. `lit approve` grants every parked step and `lit deny` refuses them; both are optional, and `lit deny` no longer ends the run. A run with parked steps cannot be marked complete until the queue is empty.
- Secret files (`.env` files, SSH keys, `.pem` files, OpenCode's `auth.json`) and settings files are refused for the whole run without a pause. `.env.example`, `.sample` and `.template` files stay readable.
- Reads of OpenCode's own skills and `AGENTS.md` no longer need a boundary.
- Older run records that were paused on one boundary open as an active run with that step parked.
- A progress block is now read when it shares its message part with the LIT ignition block or other text, as long as it is the only progress block and stands on its own lines. Before, the ignition block in front of it made OpenCode runs ignore every progress block. A progress block inside another code block, a quote or a list still counts for nothing.

## 1.0.42 - 2026-11-10

- Development dependencies move to TypeScript 7 and @types/node 26, and CI uses actions/checkout 7 and actions/setup-node 7. The installed plugin behaves the same.

## 1.0.41 - 2026-11-09

- TypeScript language-server install hints pin `typescript@6`. TypeScript 7 ships no `lib/tsserver.js`, which typescript-language-server loads.

## 1.0.40 - 2026-11-04

- On OpenCode 2 the reader contract is no longer sent twice when the agent prompt already carries it. Each request is about 710 tokens smaller, and the cached share of input rises from about 91% to about 96%.
- Dependency alerts cleared: minimatch is held at 11.0.4 across the development tree, and zod 4.6.7, yaml 2.9.1 and the OpenCode plugin types 1.19.5 are picked up.

## 1.0.39 - 2026-11-03

- On OpenCode 1 the repository rules block now reaches the model on every call, written the same way each time. Before, the first call of a session (the title call) used it up, so the main model missed the rules on turn one and lost them from the second step of later turns, which also changed the prompt and broke the provider cache.
- The reader contract is no longer added a second time when the agent prompt already carries it.
- The LIT mark at the top of a reply stays on screen but is left out of the history sent back to the model, so it no longer costs input tokens on every later request.
- Together these raise the cached share of input on OpenCode 1 from about 40% to about 60%, slightly above the plugin turned off.

## 1.0.38 - 2026-11-02

- Dependency alerts cleared: zod 4.6.6 (the runtime dependency and the Remotion cover template), the audio runtime's msgpack 1.2.3, @hono/node-server 2.1.5 in the HyperFrames cover template, and toml 5.0.1 in the development tree.
- Releases are faster: the publish workflow no longer repeats the test suite and the QA probes. It checks with GitHub that CI already passed on the exact commit being released and stops if it did not. A publish from your own machine still runs the full suite first.
- On OpenCode 2 the footer line beside the prompt now steps down with the terminal width instead of being clipped by the host: the ignition mark with the whole stage chip, the mark with a smaller chip, the chip alone, `🔥 1/3`, the bare flame, then nothing. Before, a narrow terminal cut the mark mid-word and mangled the host's own figures next to it.
- On OpenCode 2 the status card shows the OpenCode Go plan windows (`5h 42% · 1w 18%`) for sessions on the `opencode-go` provider, read from the host's usage source and asked at most once a minute. Other providers and signed-out hosts show nothing, because OpenCode 2 gives a plugin no other usage data.
- The automatic-handoff notices now reach the screen on OpenCode 2. The server plugin cannot raise a toast there, so it leaves each notice in `.litopencode/notices.jsonl` and the TUI plugin shows it.
- Automatic handoff now fires on OpenCode 2. The plugin waited for a `session.status` or `session.idle` event that OpenCode 2 never publishes, so a turn that crossed the percent was never followed by the handoff request. It now reads the end of a turn from `session.execution.succeeded`, `failed` and `interrupted` (and the start from `session.execution.started`), which also records the session as idle for the status card.
- A flaky test of the alias goal path now waits for the ledger event instead of only the goal in the fake host, so slow runners no longer fail it.

## 1.0.37 - 2026-11-01

- `lit-typographic-motion` films can now carry real keyed footage, such as a reaction clip or a spinning-cat loop shot on a green screen. Key it outside the renderer into 8-bit RGBA PNG frames, put them in `stage/clips/<folder>/` and list them in `stage/clips/clips.json` (`id`, `dir`, `count`, `fps`). The page loads `/lit/clips.js`, registers a clip once with `LitStage.clip({ parent, id, box })` and shows it from `render(t)`; the frame is picked from film time, so a cue is plain arithmetic and the determinism replay holds. A declared clip is checked against its bytes (12 clips, 360 frames each and 1500 in all, 40 MB each and 128 MB in all, 720 px on the long side, up to 30 fps, real transparency) and is exempt from the flipbook rule; any frame sequence you did not declare is still refused with exit 17. A cover takes no clips. The flash audit and the text checks run on the final pixels, and the report lists each clip. `LitStage.clip.circle`, `wipe` and `iris` keep working.
- On OpenCode 2 the lit HUD is as complete as on OpenCode 1. The status card (discipline, workflow map, bar, live step, skill chips, lanes in parallel, context use and branch) now sits under every session, the stage chip appears beside the ignition line under the prompt, and the home screen shows the last goal. Until now only the ignition line and the sidebar panel were drawn there. The card reads OpenCode 2's own tool names, so a `skill` call (`id`) lights its chip and `subagent` calls show as lanes.
- OpenCode 2 also gets pop-ups for the workflow stage moving, a discipline switching and a lane starting or finishing, next to the plan, goal, blocker and completion pop-ups it already had. The restart notice, the `lit adhd` suggestion and the opt-in finish alert (`notify` in the plugin options) work there too.

## 1.0.36 - 2026-10-31

- On OpenCode 2.2 and later, `lit loop`, `litwork` and `/start-work` set OpenCode's native `/goal` for you. The goal carries your task plus what done means here (tests pass, a real-surface check ran, temporary files are cleaned up, the ledger is closed), and each change prints one `LitOpenCode goal:` line. LitOpenCode manages only goals it created: it resumes one that a server restart paused, clears one after OpenCode's verdict and the ledger both say done, and reports a goal you made as left alone without touching it. When OpenCode says the goal is met but the ledger is open, you get a conflict line and no done. Planning, research, review and bare `lit` never set a goal. OpenCode 1 and older OpenCode 2 builds have no `/goal`, so the ledger carries the work and `native-goal-unavailable` is recorded once.

## 1.0.35 - 2026-10-31

- `lit adhd` counts the other lanes before it offers to resume this session's own work. A session that had started herdr lanes (or sat beside other running sessions) was still told to continue its paused discipline with `go` while they worked; now the box says to wait for them, arms nothing and ends with "Do not type `go` until they finish." A pending approval is still offered, and without lanes the paused discipline is offered as before.

- OpenCode reads one global instruction file at the start of every session, `AGENTS.md` in its config folder, and until now LitOpenCode never put anything there. The installer can now add a short block to it that says what `lit` means, where plans, the handoff and run state live, and that nothing is pushed, published, tagged or version-bumped without your yes. An interactive install asks once, `--yes` adds it, `--no-agent-file` skips it for a run, and an install with no terminal and no `--yes` never writes it. Your own text stays byte for byte, the first change keeps one backup copy, and `litopencode agent-file remove` takes the block out and returns the file to what it was. `litopencode agent-file off` removes it and keeps the choice in `litopencode.json`; `on` brings it back; `doctor` prints the block's state. OpenCode falls back to `~/.claude/CLAUDE.md` only while its own `AGENTS.md` is missing, so the installer never creates that file over an existing `CLAUDE.md`. `litopencode agent-file project` writes the matching project block into a repo's `AGENTS.md`, and `lit-init` points to it.

- `lit adhd` no longer offers `go` while other lanes work: other running sessions and, under `HERDR_ENV=1`, herdr agents in this workspace or repo make the box say to wait for them. Its HANDOFF step skips items already marked done and reads the newest handoff file first, another session's running start-work is never a `go` step here, and `go` re-checks that the recorded run is still this session's before it says keep working.

## 1.0.34 - 2026-10-29

- Releases are now built and published from GitHub Actions with npm provenance. The npm page shows a green check that links each version to this repository and the commit it was built from.

- The motion gate test builds its fixture on the Chrome rung the host actually has, and the scoping test asks its child run for TAP output, so both pass on Linux and Node 24.

## 1.0.33 - 2026-10-28

- After `/start-work save-plan` saves an approved plan, typing `go` in the same session within 30 minutes starts the work. A `go` from another session, or later, is an ordinary word.

- A plan that names a folder outside the project needs a `Scope roots: <folder> (<actions>)` line. Saving the plan without one is refused with the exact line to add. When the work starts, each line becomes a permission for that run, so it no longer stops to ask about folders the plan already named.

- The status card shows other sessions more honestly. One other session is already enough for a row, working sessions come first, and a finished session shows `done` for one minute before it leaves. Each session keeps a small record in `.litopencode/liveness/`, so idle and ended come from the session itself instead of a five-minute guess. A session in a herdr pane is named after that pane.

- When a newer LitOpenCode is installed than the one this OpenCode start loaded, the card shows `restart to <version>` and one toast says the same. Nothing restarts on its own.

- The `lit-adhd` brief opens with three lines: done so far, doing now, next. Finished plans and completed runs count as done, plans older than seven days stay out, the next step never repeats a finished one, and the worktree's `HANDOFF.md` next item is used when nothing else is armed.

- The repository has a `TRADEMARK.md`: the code stays MIT, and the LitOpenCode and LitFamily names and artwork are kept for the official project.

## 1.0.32 - 2026-10-27

- `lit-hijack` takes the technique from someone else's published work (posts, articles, repos, PDFs, transcripts) and ports it into your own skill. It records each source's author, date and licence, keeps none of the wording, writes a spec, has a separate subagent build from that spec in its own git worktree, and checks that the new skill behaves differently before reporting what was taken. Use `lit hijack <url> into skills/<name>` or `/lit-hijack`.

- `lit-adhd` (also `lit-rewind`) picks the work back up after a break. It reads the earlier sessions of this worktree read-only and prints one brief: a badge per session, what is done and next, a roadmap and one recommended step that a bare `go` follows. Nothing in the brief shows a placeholder count, and secrets are redacted. The band suggests `lit adhd` after a 30-minute break and shows its colour look on every route that opens it.

- A lit discipline interrupted by another lit command now pauses and resumes with `lit continue` or `go`. Typed `start-work`, `lit approve` and `lit deny` drive a bounded run without pasted JSON.

- The status card shows parallel lanes (workflow frames, running subagents, other sessions here), a breathing `◆ YOUR TURN` while the session waits on you, and the five `review-work` lanes as they report. A subagent that is still working no longer reads as idle after five minutes.

- `lit-schematic` draws real equipment: P&IDs with ISA-5.1 tags, PFDs, journal apparatus figures and isometric cutaways, as editable SVG, PDF and 600 DPI PNG, checked by a QA script and a look at the render.

- `lit-pptx` has thirteen design directions, five of them new (computational brutalism, neo-brutalism, Bauhaus, riso, newsroom), all on one slide grid so changing the style never moves the content. Decks are richer by default, and `run.mjs render` turns a deck into PDF and page images through LibreOffice. A deck asked for by slide count and style alone now reaches the skill.

- `frontend-ui-ux` locks a house style, layout and tokens before it builds a page, and checks the rendered page against that lock. Diagrams and scientific figures are denser by default; ask for minimal and you get it.

- The design skills (`lit-pptx`, `lit-docx`, `frontend-ui-ux`, `lit-schematic`, `lit-diagram-drawer`, `readme-studio`, `lit-typographic-motion`) ask which look you want before they build, unless the prompt names one or says "you choose".

- `lit-typographic-motion` films take one of four house styles, check a storyboard before any frame is encoded, carry a story and the product's own images from a link, get a layered score and can use three.js or an optional Blender pass.

- Security fixes from an independent review: `lit-hijack` captures and motion asset fetches check every redirect hop for a public host, connect only to the address that check approved (no DNS rebinding), and stop reading at the size cap. GitHub tree links stay inside the clone, the redactors catch quoted-JSON and URL-encoded secrets, the status card drops terminal control sequences, and the brief file is replaced through a rename.

- The GitHub README has a "What you can make" gallery with real renders; those images stay out of the npm package.

## 1.0.31 - 2026-10-26

- The motion and README cover tools pick up upstream fixes in their pinned dependencies: `certifi` 2026.10.19 for motion audio, and newer `hono` and `fast-uri` in the HyperFrames and Remotion template lockfiles. A fresh setup installs these versions; nothing else about how the skills run changes.

## 1.0.30 - 2026-10-22

- OpenCode 2 is supported alongside OpenCode 1. The installer detects either host, and sessions started without a model use the agent’s configured route. Missing routed OpenAI models are added to the catalog. Knowledge notes, resume receipts and handoff replies arrive as user context, and the server and TUI type exports work without importing a host plugin package.

- Repeating `lit` continues the active workflow and keeps its progress. `lit new` and `lit restart` start fresh; a bare `lit` resumes an approved plan or active work. Repeated activations use a short reminder instead of loading the full instructions again.

- `lit-brainstorm` explores an open question, groups and scores options, and asks you to choose before handing the result to an interview or plan. Use `lit brainstorm`, `lit ideation` or `/lit-brainstorm`.

- `litgoal` sets the finish line for `lit-loop` and `start-work`; the old `durable-litgoal` name redirects for one release. `review-work` distinguishes plan review from work review, and either mode can be selected explicitly.

- The motion skill makes seamless animated WebP covers for READMEs and banners, with recipes for relit artwork, moving type and orbiting objects. It checks the decoded animation for motion, seams, contrast and size, supports any machine as the hero, and reports a broken cover page immediately.

- Office setup selects Python 3.10–3.14, and motion audio selects 3.12–3.13, matching their pinned wheels. A newer `python3`, such as 3.15, is skipped. Explicit interpreter overrides are checked on their own, and an unsupported host gets an error naming the interpreters tried.

- Windows command launches handle npm shims, executable extensions, CRLF output and venv paths, and preserve child exit codes. Tool lookup finds `ffmpeg.exe`; PDF profiles check required fonts and load support for long tables.

- The README covers and family artwork now show all seven LitFamily products, with matching text and reduced-motion stills.

## 1.0.29 - 2026-10-19

- The write guard now catches a paragraph that keeps defining a figure by negation. Two Korean definitional negations in one paragraph, list or table column, or three in any language, are refused, and reworded forms such as `~로 읽을 수 없음`, `~와는 다름`, `does not mean` or `must not be read as` count too; exactly two, unless both are Korean, draw a warning. The refusal carries the fix: say what the figure is first, then give the caveat once, for example "18,420 visits in total, including repeat visits". A limitation stated once, short table cells such as `해당 아님`, plain comparisons such as `~와 다르다`, code and quoted examples still pass. The lit-humanizer skill and its bundled rule teach the same habit.

- Editing a line that sits between two repeated pledges in a document no longer re-raises the pledge that was already there; adding another one is still refused.

- When OpenCode is started from a subfolder of the project, the write guard now resolves relative paths such as `../report.md` against that folder, so those deliverables are checked and internal folders such as `plans/` stay exempt.

- A flood of warnings can no longer push a refusal out of the guard's output: refusals are listed first and the list is capped.

## 1.0.28 - 2026-10-18

- The README gets you started sooner and says who LitOpenCode is for: people who give OpenCode work that spans more than one sitting, such as a feature over a few sessions, a planned refactor, research they come back to, or a report or deck built from their notes. A short evening-and-morning sketch shows a session picked up the next day, and the requirements now name OpenCode 1.18 or 1.19, because OpenCode 2 loads plugins differently and is not supported yet. The images are unchanged.

- Leftover notes about the retired skill-hint feature are gone from the release checklist and the privacy page.

## 1.0.27 - 2026-10-18

- When a startup update fails and the rollback leaves the old setup working, OpenCode no longer reruns the snapshot and npm install on every start. Startup leaves that same version alone for a day; an explicit install still runs it, and a newer release is tried at once. The receipt names the failed step, a timeout or a missing command, without command output. `litopencode doctor` now reports the update state, its cause, what the next start will run ("installed X, running Y") and a remedy for each cause, and says it cannot see inside a running OpenCode.

- The optional Jev skill hint is gone. In testing it improved skill choice by no more than run-to-run noise, and in real use the model followed none of the 45 hints it received. LitOpenCode no longer contacts TypeSafe, adds no hint line or toast, and `litopencode doctor` no longer reports it. `LITOPENCODE_JEV`, the other `LITOPENCODE_JEV_*` variables and `TYPESAFE_API_KEY` are now ignored and can be deleted, and so can an old debug trace at `.litopencode/logs/jev-skill-hint.jsonl`.

- lit-loop now loads the skill that matches a request before it inspects the workspace; plain questions and requests no listed skill covers still load none. The review-work trigger now names reviewing a patch, diff, PR or open changes, with Korean cues, and the workflow-loop trigger names carrying one feature, fix or ticket through build, tests, real-surface checks and cleanup.

- A request whose deliverable is a Markdown or plain-text file, such as `report.md` or `slides.md`, now gets ordinary Markdown. lit-docx and lit-pptx no longer write their converter source (YAML front matter and `:::` blocks) into those files or start a DOCX or PPTX build; they keep that source format only for files they render.

## 1.0.26 - 2026-10-16

- The write guard now refuses more of the lines that tell a reader what a document is not for, such as `This table is not a ranking.` or `이 문서는 제품을 비교하려는 것이 아닙니다.` These forms came from real sessions. Bold-label callouts such as `> **주의:** ...` are now read too, while ordinary quoted text is still skipped, and lines from manuals and lab reports that only look similar stay allowed. Files saved through `apply_patch` are now checked before they land, the same way the write and edit tools already were.

## 1.0.25 - 2026-10-15

- The write guard now refuses sentences that say what a document is not for, such as `동일 조건의 독립 성능 비교로 쓰지 않음.` or an English line saying a result is not a benchmark. When the model writes one with the write or edit tool, the call is refused and the model rewrites it. Three new rules cover Korean pledges, a Korean pledge repeated through a document, and the English forms, and the status-negation warning now also reads `쓰지 않음`, the polite endings and bold-wrapped endings. Legal and financial notices, safety warnings, operating rules, method lines and real negative findings stay untouched, and the rules still finish in milliseconds on very long runs of spaces. The lit-docx and lit-pptx skills now ask for a real limit once, as a fact beside the number it affects, and keep anything about what the document is not for in the reply.

## 1.0.24 - 2026-10-14

- The LIT card, the chip beside the prompt, the sidebar panel and the home line now wear the LIT colours in every OpenCode theme: the `🔥 LIT` pill runs from pink to flame, the workflow map ramps from flame through pink to the LIT accent, the running stage and the current skills are accent pills, and warnings and the finished state use LIT amber and green. Text, panels and borders still follow your theme, and on a light theme the LIT colours deepen so they stay readable. The README pictures of the card show the new look.

## 1.0.23 - 2026-10-13

- The README demo on GitHub is a new film of one real OpenCode turn with the workflow map. A numbered label names each part as it appears: the `lit` word, the LIT IGNITED toast, the card's map skipping interview and plan to light WORK, the new test, the running tool and its time beside the map (`bash · 0:00` while `npm test` runs), the passing test run and the card settling to IDLE when the turn ends. It still plays without music.

## 1.0.22 - 2026-10-13

- The LIT card, the chip beside the prompt and the sidebar now show where you are in the workflow, not only which skill ran. A map runs `interview › plan › work › review › done` and lights the step you are on with its count, such as `WORK 3/7` while `/start-work` works through a saved plan. A lit-loop goal counts its criteria instead (`CRITERION 1/3`), and a litresearch run follows its own steps from `decompose` through each `wave` to `synthesis`. A step the request went past without doing shows `–`. The sidebar draws the map top to bottom with a line that fills as you move forward.
- While a tool runs, its name and running time sit beside the map, like `⠹ bash · 0:48`. Only the tool's name and start time are read, never its command or arguments, and the step disappears when the turn ends.
- A finished mission can now tell you so. Add `{ "notify": true }` to the LitOpenCode entry in `tui.json` for a desktop notification and the `done` sound, or turn either one off with `{ "notify": { "sound": false } }` or `{ "notify": { "desktop": false } }`. It is off until you add it, and OpenCode plays nothing unless its own `"attention": { "enabled": true }` is set too.
- The README pictures of the status card are new captures from OpenCode showing the workflow map, the live tool step and the card after the turn, in English and Korean.
- A lit-loop turn shows its criteria even when the agent writes `goals.json` by hand, as one goal at the top or nested under `goal`, with `completed` or `done` counted as passed. A goal marked complete by hand passed no gate, so review stays at `–`; only a goal completed through the ledger, whose gate includes review, marks it done. In the criterion view the card leaves out the separate criteria count, so the live step keeps its room on the row.

## 1.0.21 - 2026-10-12

- The README demo on GitHub is a new film of one real OpenCode turn. It plays without music, and a numbered label names each part LitOpenCode adds as it appears: the `lit` word, the status card switching to WORK, the light mode for a small fix, the reply that reads before editing, the fix with its test, the real test run and the closing summary.
- The README now shows the LIT status card as it looks in OpenCode: quiet before the first lit prompt, bright skill chips while a request runs, and dimmed recent chips after the turn. It also walks through automatic handoff with pictures of the `lit-handoff auto` messages, the message and toast when the handoff runs, and the doctor block, in English and Korean.
- The quick start has a short prompt to paste into a coding agent so it installs LitOpenCode for you. The agent checks the requirements, shows a dry run and asks before installing, runs `litopencode doctor`, and reminds you to restart OpenCode.
- The LIT card along the bottom of the screen no longer stays on WORK after the agent has finished. When the session's turn ends it settles to `○ IDLE`, no step stays lit and the skill chips dim to the recent list; a subagent finishing does not change the main card, and your next prompt brings WORK back.
- Install now asks for a reasoning effort after each model, for the lead and the helpers, and lists every effort OpenCode offers for that model with the recommended one marked as the default. GPT-6 Astra and GPT-6.1 Sol offer low to max; GPT-6 Luna, GPT-6 Sol and the GPT-5.6 models offer none to max, so GPT-5.6 Luna can now use xhigh. OpenCode offers `ultra` for no model, so it is no longer offered either. A route you saved with `ultra` keeps working as `max`, `litopencode doctor` warns about it, and the next install changes it to `max` with a one-line notice after backing up `litopencode.json`.
- `litopencode doctor` now reads the automatic handoff setting from your project, the same place LitOpenCode itself uses, so a `lit-handoff auto on 70` sent in chat shows up in doctor. Run it from the project folder.
- lit-pptx now installs sharp 0.35.5, and the readme-studio motion templates use sharp 0.35.5 and source-map-js 1.2.2.

## 1.0.20 - 2026-10-12

- The band along the bottom of OpenCode's main screen is now a small card that stays on screen for the whole session. The top edge shows LIT, the current workflow and its phase. The first row shows PLAN ━ WORK ━ REVIEW with the goal and the next task. The second row shows a chip for each LitOpenCode skill that ran: skills used by the current request are bright and get a short shine as they appear, then dim into a recent list when the answer is done, and extra chips fold into `+N`. The bottom edge shows context use, elapsed time and the git branch. Before you use lit in a session, the card shows the project's last goal. `band: false` still hides it and `band: { card: true }` still adds the detail card.

## 1.0.19 - 2026-10-11

- The README is shorter for first-time readers. It says what LitOpenCode does, how to install it and what to type first, and the detail now lives in docs pages (guide, skills, screens and brand) in English and Korean. The GitHub page also plays a short film of a real session.
- A lit mission now shows in OpenCode's TUI. A pill chip sits by the prompt, a rounded sidebar panel carries the phase and a smooth progress bar, a band runs along the bottom of the main screen, the home screen shows a line for the last mission, and a finished mission gets a short completion moment. In the plugin's `tui.json` options, `band: false` turns the band off and `band: { card: true }` adds a card under it with the warnings, the next task and the goal.
- Install adds the TUI plugin to `tui.json` or `tui.jsonc` and backs the file up first, and `litopencode tui remove` takes it out again. Auto-update backs up these files with the rest of the install and puts them back when an update fails.
- Install and doctor read a commented `opencode.jsonc` safely. They accept comments, trailing commas, a BOM and CRLF line endings, and an edit keeps every comment. When a comment sits inside an entry that has to change, install stops before writing anything and prints the entry to add by hand. A second install from a local checkout no longer adds a duplicate plugin entry.
- A prompt such as "lit turn notes.md into a 10-slide deck" now loads the office skills: lit-pptx for a deck and lit-docx for a Word report. The dot in a file name no longer breaks the match.
- The prose check that runs before a write now skips YAML, JSON and CSV files, so a line such as `source:` in a config file no longer blocks the write.
- `--dry-run` writes nothing. Loop commands that change the ledger list the files they would touch, and `motion-runtime` refuses an unknown option before it downloads anything.

## 1.0.18 - 2026-10-09

- The prose check that runs before a file is written now works inside OpenCode. It used to start under OpenCode's own program instead of Node and to look for the new text in the wrong place, so it never saw a write. It now stops an added line such as an unrequested source label before the file is saved, adds a short note after the write when the wording only needs a second look, and checks the text of the Word, PowerPoint and PDF files a session creates.
- The eight deck looks and six document looks no longer list settings the engines never applied, such as tabular figures, chart annotation, picture bleed and crop, and page-fill targets, and their reference pages no longer promise them. Decks and documents come out exactly as before.
- The deck check treats a one-word placeholder term such as "todo", "tbd", "fixme" or "placeholder" as a word. A word like "Mastodon" no longer fails a deck, while "TODO:", "TODOs" and "(TBD)" still do.

## 1.0.17 - 2026-10-08

- `lit-pptx` now decides how a deck should look before it builds anything. It reads what the deck is for and who will see it, then picks one of eight looks: one for dense reviews that are read closely, one for pitches, one for decks led by pictures, one for teaching, one for research talks, one for Korean briefing pages, one for editorial portfolios and one for data talks on a dark screen. The reply names the look, says why it fits and offers two alternatives. A bare request gets no style questions.
- `lit-docx` does the same for documents with six looks: Report, Brief, Manual, Proposal, Memo and Journal. Each is built its own way, from what stands on the first page to how sections are numbered, and all six share one quiet page with near-black headings and thin-ruled tables. The reply names the look, the reason and two alternatives. Journal manuscripts keep their publisher profiles.
- New checks read every slide and every page and fail the build until the layout is fixed. They catch an empty area beside a full one, a column much shorter than the one next to it, a heading left alone at the foot of a column or page, a short list split across pages, and a last page whose columns end at different depths. The page checks for documents need LibreOffice to render the pages.
- Decks now ship the official Pretendard Regular and Bold files, unchanged; earlier releases carried a renamed subset. Word documents are set in Pretendard too, so install it on the computer that opens them to see the intended look.

## 1.0.16 - 2026-10-01

- Automatic handoff now finds the handoff it asked for after compaction even when the model formats the marker line, for example as a bullet, in backticks or in bold. A handoff written by another session is still ignored.

## 1.0.15 - 2026-09-30

- `gpt-6.1-sol` is now the recommended coding-lead alternative, because OpenAI lists `gpt-6-sol` as the previous generation. The installer model menu offers it as the coding lead and keeps `gpt-6-sol` listed as the previous generation, and the reference describes both. Routes that already use `gpt-6-sol` keep working, and `litopencode doctor` still accepts them.

## 1.0.14 - 2026-09-30

- Add an optional automatic handoff. It is off until you turn it on, and you choose the context percent; LitOpenCode has no default percent. When the conversation reaches your percent and the turn ends, LitOpenCode asks the model to write a handoff, checks that the file was saved, compacts the conversation, and puts the start of the handoff back in front of the model once. On OpenCode every one of those steps runs by itself. If OpenCode cannot start the compaction, a toast says "Handoff saved. Run /compact now."
- Turn automatic handoff on with `lit-handoff auto on 70` (use your own number), or with `LITOPENCODE_AUTO_HANDOFF=1` and `LITOPENCODE_AUTO_HANDOFF_PERCENT`. `lit-handoff auto status` shows where it stands, and `litopencode doctor` warns when your percent is at or above the point where OpenCode compacts on its own.
- The README no longer shows the A/B comparison; one run per side was too little to support its verdicts. The same section is gone from the npm page.
- The GitHub pages (English and Korean) now show terminal pictures of what LitOpenCode prints, and the motion film was remade in Pretendard with a Korean version.

## 1.0.13 - 2026-09-30

- The GitHub pages (English and Korean) now show what Jev looks like: the `litopencode doctor` line and the toasts when Jev is off, on, or missing its key. Jev stays off unless you turn it on, and the reference lists what each toast says.
- The GitHub pages gained a short motion film that follows one `lit` prompt from request to record.
- The package no longer carries the Jev pictures and the film, which only the GitHub pages show, so the download is about 1.8 MB smaller.

## 1.0.12 - 2026-09-29

- The npm page is a short install card that links to the full guide on GitHub.
- The English and Korean READMEs and the npm card were rewritten in plainer language, with the reason given before each switch.

## 1.0.11 - 2026-09-29

- The motion skill's runtime now installs `ws` 8.22.0 instead of 8.18.3, which fixes a memory-exhaustion denial of service and an uninitialized-memory disclosure in that package. After upgrading, run `litopencode motion-runtime install` again so the cache picks up the new version.
- Two Wikify captures running at the same moment no longer fail with a blocked store error when one of them releases its lock while the other is checking it. The waiting capture now retries.
- A Lit slash command now shows the `🔥 LIT IGNITED` toast once. Before, the same toast appeared twice, with the second one replacing the first.
- The Jev debug trace (`LITOPENCODE_JEV_TRACE=1`) now also refuses a symlinked `.litopencode` or `.litopencode/logs` folder. It writes nothing and the turn continues normally.

## 1.0.10 - 2026-09-28

- Add an optional Jev skill hint. It is off by default. With `LITOPENCODE_JEV=1` and your own `TYPESAFE_API_KEY` set, an eligible chat turn gets one advisory line naming a LitOpenCode skill. The model still decides whether to load it.
- When the hint is on, each eligible prompt is sent to TypeSafe. Home paths, e-mail addresses, `password=`-style assignments and other token-shaped strings are replaced first, and the prompt is then cut to 2,000 characters. Files, tool output and earlier turns are not sent. Slash commands and child sessions are skipped.
- While the hint is on, a `✦ Jev skill hint is ON` toast shows once per session, and a turn that gets a hint shows a short toast such as `Jev → lit-humanizer (0.27s)`. `litopencode doctor` reports whether the hint is off, on, or missing its key.
- The hint reaches the model but is not shown or copied as your own words. A redirected Jev request is refused, and the debug trace never writes through a symlink.
- A skill started with a slash command now stays active in a running OpenCode. Before, it was cleared when the command's message arrived.

## 1.0.9 - 2026-09-28

- The repository no longer carries maintainer-only release tooling, and the package no longer ships it.

## 1.0.8 - 2026-09-28

- Add `lit-humanizer`, which replaces `lit-korean`. It brings an always-on writing rule, a packaged detector, and a pre-write guard for new reader-facing text. `/lit-korean` and the other former Korean prose routes keep working as aliases.
- Add `lit-pptx` for editable PowerPoint decks built from a Markdown slide source, and `lit-docx` for styled Word reports and manuscripts. A bare `lit` request for slides or a report loads the matching skill. Decks are checked against measured slide rules, and reports get a line-length and number-alignment audit.
- Add `lit-diagram-drawer` with 61 type guides, 183 templates, local verification, bounded diagram import, and export checks that need no installs. A bounded diagram request with `lit` loads it before drawing; ordinary work, UI requests, quoted text, and planning are unchanged.
- Give `frontend-ui-ux` build, polish, audit, and harden modes, a craft floor, a list of common interface faults, and a measured interface probe that checks the finished page in a browser. Motion guidance is now part of its routed references.
- Add `lit-typographic-motion`, which directs a film from a written treatment. Films that show things render a stage page frame by frame; films made of words take the type path. Each film gets a generated sound bed and is not done until its look rounds are recorded on the final frames.
- `browser-drive` accepts `agent-browser` 0.34.0 and newer, and shows the manual setup and a first-run check when the driver is missing.
- Replace the two README covers with one looping motion cover: the five robots power on in turn and the LitOpenCode robot wakes. The reduced-motion still shows the fully lit frame.
- Show the README A/B results as final verdicts for ten tasks with pictures of both sides, and add a skill table with a snapshot, routes, and a one-line summary for each user-facing skill, in English and Korean.
- A plain `lit` request for a self-contained task now works on it directly, without a durable plan, goal ledger, or delegation. `lit loop` or a request for long, multi-turn work still starts the full loop.
- `lit` prompts sent through `opencode run` now activate the same way as typed ones.
- `litresearch` version comparisons pair each dimension across the named versions and state a concrete migration effect.

## 1.0.7

- Run the automatic update's staged installer on Node instead of the OpenCode host binary, so a new release no longer rolls back and leaves the plugin unloaded.
- Keep `~/.litopencode/` owner-only instead of refusing a directory created world-readable by earlier state writers, and load the current install when the state directory is unusable.

## 1.0.6

- Ask about competing visual directions the brief leaves open instead of silently applying an announced default.
- Show the link target, its resolved directory, and any same-named shadowing skill for the shared native skills root in install and doctor output.
- Show the robot cover as a visible image under the motion hero in both READMEs instead of behind a hidden link, and remove the duplicate copy that repeated near the LITFAMILY illustration.

## 1.0.5

- Add README Studio decoration patterns and the bounded multi-round design interview.
- Default fresh OpenAI-provider installs to GPT-6 Astra for planning and review and GPT-6 Luna for execution and research, with GPT-6 Sol available as a coding-lead option.
- Align the bilingual READMEs with the family layout and pin npm-rendered package links and images to this release.

## 1.0.4

- Remove the repeated discipline label from completion marks so the model's bold ignition line appears once.

## 1.0.3

- Replace the activation probe with a bold LIT ignition line; show a color-free six-second warning toast with the micro mark and discipline label when mark glyphs are supported, and use the label alone otherwise.

## 1.0.2

- Add an animated README cover with a static image for reduced-motion settings.
- Remove automatic skill review because it never completed a review in practice. Existing `.lit*/pending-review.json` and `skill-loop-state.json` files are inert and may be deleted; no other state is affected.
- Make `npm publish` refuse to proceed when the test suite fails.
- Remove private checkout paths from the `lit-plan` example and two contract examples.

## 1.0.1

- Remove the runtime host-plugin dependency chain from consumer installs. LitOpenCode now ships
  its own `zod@4.1.8` tool schema helper, so Node 22.22.0 installs no longer warn or fail strict
  engine checks on transitive `effect`/`ini` packages while OpenCode tool registration remains intact.

## 1.0.0

- Prepare `@litfamily/litopencode` for independent OpenCode installation. The executable,
  native plugin ID, configuration paths, and ownership markers remain `litopencode`.
- Migrate published-package and prior package registrations while preserving tuple
  options, authored routes, and user-owned files. Update checks validate the exact scoped
  package identity before suggesting or staging a newer stable version.
- Keep planning agents read-only, permission changes explicit, and workflow evidence local.
  Ship the reader-facing communication contract and canonical skill routes with compatibility aliases.
- Align bilingual installation, safety, removal, community, and privacy guidance with the
  scoped package. Apply the Ignition vector cover and keep installation commands as editable
  README text. Align the terminal mark with the approved interlocking Ignition symbol
  and its orange, lime, and ivory palette.
- Preserve unattended installer behavior and terminal fallbacks. Covers and maintainer-only
  materials remain outside the npm payload; native runtime and managed skill resources stay packaged.

## 0.2.7 - 2026-09-03

- Add one advisory reader-facing communication contract to the effective OpenCode system,
  activation, and agent prompts so routine operational metadata stays out of default replies while
  material failures, risks, and required actions remain visible.
- Keep `reader`, `technical`, and `audit` request-scoped, and require parent agents to filter child
  reports without reducing internal DoneClaims, verification, evidence, ledgers, or handoff detail.
- Add regression and package-parity coverage for prompt injection, compaction, delegation, handoff,
  structured output, and explicit-detail overrides.
- Make JSON version lockstep count only the package identity fields, so dependency metadata that
  happens to match the release version cannot block a valid bump.

## 0.2.6 - 2026-09-02

- Move vendored handoff and scientific-visualization corpora to `vendor/` with
  thin skill wrappers remaining in the skill paths.
- Count vendor license, provenance, and NOTICE companions in family
  payload-parity so packed skills keep the material they name.
- This is a local release candidate only; no publish, tag, or push was performed.

## 0.2.5 - 2026-09-02

- Hardened inode-reuse checks across skill-loop roots, runtime and anchored-worker file operations,
  knowledge state, observer logs/locks, and Autoresearch/Autoconference publication. Stable stat
  identity now carries device/inode plus ctime and birthtime (directory checks use birthtime), with
  regular-file link-count checks at descriptor and cleanup boundaries.
- Bound trusted review launchers and shebang interpreters to SHA-256 bytes read through `O_NOFOLLOW`
  descriptors and verified before and after use; failed observer lock creation now retires and
  rechecks the lock before removal, and only cooperative parent races are retried.
- Added eight inode-reuse simulations covering launcher, directory/file, anchored worker, knowledge,
  lock, observer cleanup, and publication paths; regenerated managed-skill hashes.
- This is a local release candidate only; no publish, tag, or push was performed.

## 0.2.4 - 2026-09-01

- Added the stacked LitFamily ASCII wordmark to the LitOpenCode CLI and both English and Korean
  README landing pages; the wordmark remains version-free.
- Made interactive terminal installs show the model route picker by default, with the current
  managed lead and helper routes pre-selected. `--yes`, `--no-model-prompt`, dry-run, and
  non-interactive paths retain their existing behavior.
- Extended version lockstep coverage to every registered version-bearing file, counting both
  literal and escaped-regex spellings, and added repository registry tests.
- Wired the credential-free behavior-replacement, installed-resource-tamper, negative-gate,
  rules-glob-differential, and Wikify surface QA layers into CI with named exclusions for the
  composite probe to avoid duplicate work.
- Kept local OpenCode runtime state out of tracked files. This is a local release candidate only;
  no publish, tag, or push was performed.

## 0.2.3 - 2026-08-31

- Added packed-payload substance, cross-product parity, and referenced-path checks
  so installed OpenCode skills retain the material they name.
- Refreshed the canonical legal attribution metadata without changing the four
  upstream attributions it records. This is a local release candidate only; no
  publish, tag, or push was performed.

## 0.2.2 - 2026-08-30

- Added installer model/provider choice with separate lead and helper routes,
  including `-fast` model-id normalisation so the lead upgrade applies to
  `lit-loop`, `momus`, and `litwork-reviewer` defaults.
- Routed the review child through the configured provider credential descriptor,
  added a symlink-safe host auth-store read, and retained bounded proposal-only
  review behavior.
- Kept the plan-file gate and Windows fail-closed learning-loop boundary visible
  in the OpenCode docs and runtime surfaces.
- This is a local release candidate only; no publish, tag, or push was performed.

## 0.2.1 - 2026-08-29

- Added the OpenCode-native skill learning loop: user-invoked review or validated proposal import
  creates pending records, and only an explicit foreground `skill-loop apply` can write an
  agent-marked skill under the OpenCode user skill root. Shipped, installer-managed, unmarked,
  symlinked, secret-bearing, and non-portable targets fail closed.
- Added strict proposal and decision-ledger readers, content-addressed apply/rollback receipts, a
  usage sidecar, deterministic user-invoked curator transitions, and bounded `tool.execute.after`
  counter/noticing without hook-triggered model calls or automatic application.
- Enrolled the expanded Skill Observer and its byte-pinned review contract in the managed install
  and package surfaces. Prepared package, lockfile, README, release-checklist, and release-fixture
  version surfaces at `0.2.1`; this entry does not imply publication, tagging, or a remote release.
- Hardened review-host pinning, bounded current-skill context, transaction recovery, and root-anchored
  mutations. Review, user-skill mutation, rollback, and curator operations now fail closed on Windows
  with `WINDOWS_SKILL_LOOP_UNSUPPORTED` until native handle and ACL support is available; passive and
  project-local proposal surfaces remain available.

## 0.2.0 - 2026-08-27

- Added a standalone output-channel declaration across the 41-skill corpus, with the two
  activation-byte-budgeted UI/UX contracts declaring from their reachable
  `references/complete-contract.md` files. A structural documentation gate now rejects missing
  declarations, unknown artifact genres, and genre/channel mismatches.
- Added a deliverable hedge guard to OpenCode's `tool.execute.after` surface. That event can inspect
  bounded text carried by native `write` and `edit` inputs, so the guard appends a
  model-visible, genre-aware advisory without reopening an artifact path or replacing the successful
  tool result. Unknown, path-only, and oversized input shapes fail open. The guard reads the active
  skill's declaration rather than hardcoding an artifact genre.
- Kept the behavioral claim narrow: two isolated A/B runs found no measurable improvement from the
  contract prose alone. The declaration is machine-readable metadata consumed by the guard; this
  release claims that the guard flags qualifying hedges, not that the prose makes the model write a
  cleaner document.
- Bumped to `0.2.0` because the corpus-wide contract and new runtime hook are a new product surface,
  rather than another maintenance increment within the `0.1.x` line.

## 0.1.70 - 2026-08-26

- Aligned the package, lockfile, README surfaces, release checklist, and
  release fixtures at `0.1.70` for G20 slice 19.

## 0.1.69 - 2026-08-23

- Added the `frontend-ui-ux` taste dials, `browser-drive`, and `skill-observer`
  workflow surfaces with managed package coverage.
- Kept package, lockfile, README surfaces, and release-fixture versions aligned at `0.1.69`.

## 0.1.68 - 2026-08-15

- Simplified the English and Korean README surfaces and pinned the packaged
  cover link to the exact release version.
- Kept package, lockfile, and release-fixture versions aligned at `0.1.68`.

## 0.1.67 - 2026-08-14

- Added provider-free activation and cache measurement contracts with packed
  consumer coverage and deterministic lock-race handling.

## 0.1.66 - 2026-08-12

- Added advisory evidence review guidance to the `frontend-ui-ux` skill.
- Added managed-skill manifest and documentation coverage for the guidance.

## 0.1.65 - 2026-08-11

- Added project-local Wikify knowledge capture, review, save, query, and status flows. Structured
  events remain `review-needed` until an explicit review changes their state. Queries return only
  accepted records with bounded deterministic output, provenance, and `claims.jsonl` as the sole authority.
- Hardened the knowledge store against lock and publication races. Concurrent duplicate writers converge
  on one record. Lock-owner disappearance, authority replacement, staged writes, atomic renames, and
  recovery boundaries fail closed without false success results.

## 0.1.64 - 2026-08-09

- Added a default-on foreground update barrier at plugin startup for eligible
  interactive lifecycle paths. It pins an exact stable package, uses a
  credential-free npm environment and transaction lock, verifies with doctor,
  and records rollback/unknown-state receipts before exposing hooks.
- Kept the detached notifier cache-only and added explicit opt-outs for users
  who want advisory checks without automatic installation.

## 0.1.63 - 2026-08-06

- Added `outputStyle` config field (`off | asd-ste100 | asd-ste100-ko | eli5 | eli5-ko`) that injects
  a style instruction into the system prompt after repository rules. The install prompt offers a
  five-choice menu (default: keep current / off). Validated in the config parser; fails open with no
  push when the file is missing or the style is `off`.

## 0.1.62 - 2026-08-05

- Re-routed the shipped agent default from `gpt-5.6-sol`/`high` (with `gpt-5.6-terra`/`xhigh` for
  `lit-explorer` and `lit-librarian`) to `gpt-5.6-luna`/`max` for every shipped agent, following
  price/performance data showing Luna at max effort matches Sol at high effort on pass rate at
  roughly a quarter of the cost. The interactive picker now offers only LUNA, and the effort floor
  moved with it: below-high Luna effort is rejected the same way below-high TERRA effort was
  before.

## 0.1.61 - 2026-08-04

- Added one exact chat-safe checklist grammar for `lit-plan`: consecutive column-zero rows under
  `## TODOs` carry concrete Action, Output, and Verification fields, and rows under
  `## Final verification` carry concrete Verification fields. The planning agent, `/lit-plan`
  command hook, installed skill, and optional scaffolder expose that shape, while `/start-work`
  remains separately routed to `lit-implement` and `lit-plan` retains its edit, bash, task, and write
  denials.
- Made the optional file-backed checker require active concrete rows, reject placeholder, blank,
  malformed-marker, misnumbered, and completed-only handoffs, including exact case-insensitive
  `TBD`/`TODO` and ellipsis-only fields, and exclude fenced, nested, indented, and incidental decoys.
  `managed-skill-manifest.json` coverage and the focused regression were updated with the contract.

## 0.1.60 - 2026-08-02

- Fixed the `frontend-ui-ux` CLI entrypoint guard, which compared an unresolved `process.argv[1]`
  against `import.meta.url`. Reached through a symlink — which is how an installed skills root
  reaches it — the CLI never ran: an invalid design contract and an unknown subcommand both exited 0
  with empty output, voiding the 0/1/2 contract the file's own header declares. Both sides are now
  resolved with `realpathSync`.
- Gave the `frontend-ui-ux` JSON trust layer machine-readable error codes. `strict-json`,
  `bounded-json`, `stdin-json`, and `uiux` threw bare `Error`/`TypeError`, so a caller could not tell
  a malformed payload from an unusable file from a bad argument without matching on prose. They now
  raise a `ContractError` carrying `JSON_INVALID`, `FILE_INVALID`, or `ARGUMENT_INVALID`, with
  `DESIGN_CONTRACT_INVALID` available to callers. Exit codes are unchanged.
- Added a language server catalog to `lsp-setup`. The skill's method asks which extension is
  unserved but shipped nothing that could answer it. `references/` now maps 20 languages to their
  server, install cost, alternatives, the failure modes that produce confidently wrong diagnostics,
  and the fallback to use while a file stays unserved.
- Added runtime, escalation, and tool references to `debugging`: how to obtain a real observation in
  Node, Python, Go, Rust, a compiled binary without source, and a bundled JS executable; the
  two-dead-rounds reframe; and the specialist tools for symptoms ordinary instrumentation cannot see.
- Added per-language references to `programming` for Go, Python, Rust, and TypeScript, covering type
  patterns, failure handling, concurrency, testing, and strict tooling configuration. These are
  defaults for new code — the surrounding project's conventions still win.

## 0.1.59 - 2026-08-02

- Added the `lit-comprehend` runtime skill and `/lit-comprehend` command for when understanding,
  not status, is the bottleneck: after a long agent session it builds one self-contained explainer
  artifact a person can reason with, rather than the chronology `lit-recap` already provides. It
  anchors on what the reader already knew, orders the walkthrough conceptually instead of by file,
  ships an interactive micro-world, discloses what is not verified, and closes with a quiz framed
  as a speed regulator.
- Gated execution rather than narrowing activation: being invoked is not permission to build. An
  invocation naming a path or git range proceeds; a bare invocation or a prose question gets a
  one-screen scope proposal (target, exclusions, estimate) and waits for approval, with the
  cheaper one-sentence answer offered when the request deserves it. The proposal is derived from
  `git status`, `git diff --stat`, and durable state, never by reading the tree.
- Bundled `scripts/verify-explainer.ts`, an HTML scaffold, and authoring references. The verifier
  fails an artifact for a phantom code quote, a quote attributed to a missing file, code quoted
  with no attribution, an external resource reference, a missing canonical section, an artifact
  written inside the worktree, a quiz option without feedback, a positional tell, collapsed code
  blocks, and ASCII-art diagrams.
- Routing accepts `lit-comprehend`, bare `comprehend`, and `lit comprehend`; `comprehension`,
  `incomprehensible`, `설명해줘`, `이해가 안 돼요`, and `explain this function to me` are proven
  by negative-control tests not to activate.

## 0.1.58 - 2026-07-30

- Fixed `lit`/`litwork`/`start-work`/`review-work` status reads crashing with a ledger parse error
  when the workspace's append-only ledger contains legacy events (for example an `event` key
  instead of `type`). Status now uses a lenient read that skips invalid lines and reports a bounded
  diagnostic; strict parsing is unchanged for writes, recovery, and the bounded-authority lifecycle.
- Moved the CI dry-pack report outside the package root so the guard never scans its own report,
  and rejected non-finite `run_with_deadline.py` seconds as typed CLI input errors.

## 0.1.57 - 2026-07-29

- Added the exact verified 167-file canonical frontend reference library as an inert, separately
  managed corpus while preserving the existing normalized retrieval dataset.
- Added one managed Autoresearch family with ten nested modes, one managed Autoconference family with
  seven nested modes and fail-closed task capability, and one managed Wikify family with five nested
  modes and five templates.
- Added hyphen-native family command aliases and bounded leading chat activation without adding tools,
  agents, MCP servers, daemons, publication actions, or live-profile mutation.
- Replaced cumulative README release chronology with current supported behavior and replayable gates.

For earlier versions, use the repository tags and commit history together with the release checklist;
those are authoritative for the exact source and verification state of each release.
