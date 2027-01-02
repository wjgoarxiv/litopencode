# LitOpenCode workflow reference

[Quick start](../README.md) · [한국어](reference-Ko-KR.md)

**On this page:** [Install](#install) · [First use](#first-use) · [Core commands](#core-commands) · [Skill learning state](#skill-learning-state) · [Runtime Skills](#runtime-skills) · [Release Readiness](#release-readiness) · [Verify](#verify) · [Remove](#remove) · [OpenCode 2](#opencode-2) · [TUI mission panel](#tui-mission-panel) · [Automatic handoff](#automatic-handoff) · [Start-work autopilot](#start-work-autopilot) · [Safety and updates](#safety-and-updates) · [Package surface](#package-surface) · [Documentation](#documentation) · [Installed canonical skill assets](#installed-canonical-skill-assets) · [Symlinked native skills root and shadow copies](#symlinked-native-skills-root-and-shadow-copies) · [Moved content skills](#moved-content-skills)

*Workflow discipline in one view: a plan earns approval only with binary checks, and a slice closes only after the real surface, evidence, and cleanup are complete. Tests alone do not close the slice.*

```mermaid
flowchart TD
    R["a request<br/>make it better"] --> DI["<b>deep-interview</b><br/>turn it into a decision-complete brief"]
    DI --> P["<b>lit-plan</b><br/>objective · non-goals<br/>action / output / <b>binary verification</b>"]
    P --> GATE{"user approves?"}
    GATE -->|no| P
    GATE -->|yes| SW["<b>start-work</b><br/>execute one slice"]

    subgraph LOOP["each slice: RED to GREEN to SURFACE to CLEAN"]
        SW --> RED["failing test first"]
        RED --> GREEN["smallest change that passes"]
        GREEN --> SURF["exercise the <b>real surface</b><br/>not just the test"]
        SURF --> CLEAN["tear down · cleanup receipt"]
    end

    CLEAN --> EV{"evidence complete?"}
    EV -->|"tests only"| SW
    EV -->|"artifact + receipt"| RW["<b>review-work</b><br/>scope · evidence · payload<br/>security · real surface"]
    RW -->|findings| SW
    RW -->|clean| HO["<b>lit-handoff</b><br/>resumable packet"]

    style GATE fill:#fff3cd,stroke:#856404
    style EV fill:#fff3cd,stroke:#856404
    style SURF fill:#d4edda,stroke:#155724
    style RW fill:#d1ecf1,stroke:#0c5460
```

## Install

The command uses an explicit npm package and the preserved executable:

The scoped package is the npm install target. See [package migration](migration.md#scoped-npm-package-migration).

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install
```

Preview the config changes without writing them, or inspect an installed setup:

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install --dry-run
npm exec --package @litfamily/litopencode@latest -- litopencode doctor
```

The installer registers the plugin through OpenCode's plugin installer. It creates
`~/.config/opencode/litopencode.json` only when that route file is missing. Existing
routes remain user-owned. The default OpenCode config is
`~/.config/opencode/opencode.jsonc`, or `$XDG_CONFIG_HOME/opencode/opencode.jsonc`
when `XDG_CONFIG_HOME` is set.

### Global AGENTS.md block

OpenCode's Rules page names `~/.config/opencode/AGENTS.md` as the global rules file, and OpenCode builds that
folder from `$XDG_CONFIG_HOME` (`OPENCODE_CONFIG_DIR` does not move it; `opencode debug paths` prints it). The
installer writes to `<root>/AGENTS.md` for the same root it uses everywhere else, so `--root` and
`XDG_CONFIG_HOME` carry over. Only the lines between `<!-- litfamily:litopencode:start v=<version> -->` and
`<!-- litfamily:litopencode:end -->` are written. The start marker also records what was added in front of the
block, so removing it restores the original bytes under LF and CRLF alike. Writes use a temporary file and a
rename; a second install changes nothing and makes no new backup.

| Command | Effect |
| --- | --- |
| `install` (interactive) | Asks once, default yes; No stores `"agentFile": "off"` in `litopencode.json`. |
| `install --yes` | Adds or refreshes the block, unless `agentFile` is `off`. |
| `install --no-agent-file` | Leaves the file alone for that run and stores nothing. |
| `install` (no terminal, no `--yes`) | Never adds a block; an older block is refreshed in place. |
| `agent-file on` / `off` | Stores the setting and adds or removes the block at once. |
| `agent-file remove` | Removes the block and, when install created the file, the file; the stored setting is untouched. |
| `agent-file project [--dir <path>]` | Writes the project block into that folder's `AGENTS.md`, with no backup copy. |
| `doctor` | `agentFile.state` is `present v=<x>`, `stale v=<x>`, `absent`, `off`, `malformed`, `symlink`, `not-file` or `not-utf8`. |

`LITOPENCODE_AGENT_FILE=on|off` overrides the stored setting. A malformed marker pair, a symlink, a folder or a
file that is not UTF-8 is reported as `refused-*` and left untouched. When `<root>/AGENTS.md` does not exist and
`~/.claude/CLAUDE.md` does, nothing is created (`skipped-claude-fallback`), because OpenCode reads that Claude file
only while its own global file is missing; `OPENCODE_DISABLE_CLAUDE_CODE_PROMPT=1` lifts the guard.

*OpenCode provides the event surfaces; LitOpenCode turns them into bounded routes and guards, then records the durable ledger. This is the host connection behind the commands above.*

```mermaid
flowchart LR
    subgraph OC["OpenCode"]
        E1["chat.message"]; E2["command.execute.before"]
        E3["tool.execute.before"]; E4["tool.execute.after"]; E5["event"]
    end
    subgraph LO["LitOpenCode plugin"]
        RT["TypeScript runtime<br/>routing · bounded authority"]
        GUARD["tool guards"]
        LEDGER[("durable ledger")]
    end
    E1 --> RT; E2 --> RT; E3 --> GUARD; E4 --> GUARD; E5 --> RT
    RT --> LEDGER; GUARD --> LEDGER
    LO --> S["41 core skills<br/>10 pointers"]
```

Optional permission and model choices are explicit:

```sh
npm exec --package @litfamily/litopencode@latest -- litopencode install --permission-prompt
npm exec --package @litfamily/litopencode@latest -- litopencode install --permission-mode balanced
npm exec --package @litfamily/litopencode@latest -- litopencode install --yolo
npm exec --package @litfamily/litopencode@latest -- litopencode install --provider openai --model gpt-6.3-astra --effort xhigh
npm exec --package @litfamily/litopencode@latest -- litopencode install --provider openai --model gpt-5.6-luna --effort max
npm exec --package @litfamily/litopencode@latest -- litopencode install --provider xai --model grok-4.6 --effort xhigh
npm exec --package @litfamily/litopencode@latest -- litopencode install --model-prompt
```

The interactive picker (`--model-prompt`, or a fresh TTY install) asks for a provider
(the OpenAI GPT-6 family or the previous GPT-5.6 generation, or xAI Grok), a LEAD model for the
planning/review categories, and a HELPER model for the execution/research categories; the helper
may use a different provider. New installs default to GPT-6.3 Astra/xhigh (`gpt-6.3-astra`, 1.05M context, 128K output) for lead, planning, and
review roles; GPT-6.2 Sol/xhigh (`gpt-6.2-sol`) is the coding-lead alternative, and GPT-6 Luna/max is the helper
default for execution, research, and ordinary workers (there is no newer Luna). `gpt-6.2-astra`, `gpt-6-astra`, `gpt-6.1-sol` and
`gpt-6-sol` stay selectable as earlier generations, so existing configs that name them keep working and are never
rewritten; none of the GPT-6 ids has a `-fast` alias.
Each model offers exactly the reasoning efforts OpenCode lists for it (the model's `variants` in
`opencode models openai --verbose`, checked on OpenCode 1.18.35 and, for the GPT-6.2 rows, 1.19.5; GPT-6.3 Astra takes OpenAI's published list).
GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol, GPT-6 Astra and GPT-6.1 Sol accept `low`, `medium`, `high`, `xhigh`, and `max`. GPT-6 Luna, GPT-6 Sol, and the GPT-5.6 rows accept `none`,
`low`, `medium`, `high`, `xhigh`, and `max`. No model accepts `ultra`; a saved `ultra` route runs as `max`,
doctor lists it under `retiredEfforts`, and the next install rewrites it to `max` after a backup. After each model the picker
asks for that role's effort, lists every effort the model accepts, marks the recommended one, and
defaults to it, or to the current route's effort when that is still offered. The previous-generation
`gpt-5.6-sol`, `gpt-5.6-terra`, and `gpt-5.6-luna` remain selectable, and the current host catalog
has no retirement metadata for them.
xAI rows are the reasoning-capable Grok models from the host catalog, `grok-4.6` first.
`--subagent-model <provider/id>` and `--subagent-effort <e>` set the helper route from flags.
Legacy OpenAI `<id>-fast` aliases remain accepted and policy-checked as their base ids;
`gpt-6.3-astra-fast`, `gpt-6.2-astra-fast` and `gpt-6-astra-fast` are not invented or accepted. Choosing Grok
without an xAI credential prints a warning naming `XAI_API_KEY` and still writes the route.
An ordinary install or update preserves any already configured model. `--no-model-prompt` and
`--yes` also preserve existing routes; the explicit `--model-prompt` option rewrites managed keys
only.

`install --yes` skips every picker and keeps the saved output style. CI and non-TTY
installs skip automatic prompts; explicit prompt flags still work. Dumb terminals
and non-UTF-8 locales use the plain `LIT` wordmark without ANSI decoration.

In a terminal of at least 40 columns and 12 rows the questions are cards. The marked row or button is the
default (or the saved choice, marked `current`) and Enter takes whatever is highlighted:

| Question | Keys |
|---|---|
| A list of up to ten | Up and Down or `j` and `k` move, a digit jumps to that row |
| A longer list, such as a provider with hundreds of models | Type to filter (every word must match), Up, Down, PgUp and PgDn move, Esc or Ctrl+U clears the filter |
| Yes or no | `y` or `n` answers at once, Left, Right or Tab switches |
| `Type provider/model` | Type the id; three tries, then the install stops and nothing is written |

The tag on each card counts the questions this run asks (`LIT 3/10`). In truecolor, on a dark background and in UTF-8 the
pills, the highlighted row and the buttons end in round caps by the same rule as the status card
(see below); otherwise they are square in the same cells. A failed step leaves the work card on
screen and adds an `INSTALL STOPPED` card with the stage, the reason and the next action.

Each answered card folds to one line, and warnings stay on screen. Ctrl+C or Ctrl+D stops with exit 1; before the
install steps start nothing is written apart from the `ultra` rewrite above. `NO_COLOR` draws the same cards without colour, a non-UTF-8 locale draws
them in ASCII. Everything else gets the numbered prompts and the same output as before: pipes, CI, `--yes`,
`TERM=dumb`, a terminal without raw mode, a smaller window, and any run with a `LITOPENCODE_*_PROMPT` variable set.

**Rounded ends.** `install` and `update` add the pinned symbols-only Nerd Font v3.5.1 (`SymbolsNerdFontMono-Regular.ttf` and
its licence) when no icon font is on the machine: in `~/Library/Fonts` on macOS, in `${XDG_DATA_HOME:-~/.local/share}/fonts`
on Linux, and nothing on Windows. The archive and both files are checked against their SHA-256, an existing file is never
replaced, no link is followed, and the files it added are listed in `~/.litopencode/icon-font.json`. The download stops after
60 seconds or 8 MiB. Whatever fails, the install goes on and an `ICON_FONT:` line says why.
`LITOPENCODE_ICON_FONT_ARCHIVE` names a local copy of the archive. `litopencode icon-font remove [--dry-run]` takes back the
files that are still unchanged. The automatic update at session start never downloads: it is unseen and on a short clock. A session start with no icon font hands one detached `icon-font add` to a child at most once a day (60 seconds, a throttle file `icon-font-check.json` in `~/.litopencode`) and does not wait for it. `LITOPENCODE_NO_ICON_FONT=1` and `CI` keep every automatic download away; `litopencode icon-font add` adds the font by hand.

The last line of `install`, and `roundEnds.line` in `doctor`, is one of these:

| Line | Meaning |
| --- | --- |
| `ROUND_ENDS: ready` | The card is on and this terminal is known to draw the ends itself |
| `ROUND_ENDS: check (...)` | An icon font is here; look at the pill in step 8 of `install --agent` to see whether your terminal uses it |
| `ROUND_ENDS: square (...)` | The ends are square; the brackets hold the reason and one fix |

**The list in Tern's sidebar.** In the terminal app Tern, a list shows the OpenCode chats of the window, on OpenCode 1 and 2. A
chat that asks you something comes first, with its question and how long it has waited. Then come failed and finished chats you have
not looked at, working chats with their stage, plan count and helpers, and resting ones. A percent sign beside a name means the
context is nearly full. A click leads to the chat, the heading folds the list, and `Next OpenCode chat that needs me` in Tern's command
palette goes from one to the next.

An interactive `install` or `update` asks once, with No as the default, and only where Tern is found. A No is remembered, and `--yes`,
CI and runs without a terminal are never asked. `litopencode tern install`, `litopencode tern remove [--dry-run]` and
`litopencode tern status [--json]` do it by hand. Tern itself copies and removes the plugin, and no Tern setting changes. An update renews
the copy without a question. A plugin named `litopencode` that you linked, changed or got elsewhere stays as it is.
`~/.litopencode/tern-list.json` holds the hashes of what was put there, or your No. The list is for Tern on this computer only: it has
no part for phones.

A WSL tab of Tern for Windows is drawn by Tern for Windows, which loads only the plugins of Windows. So in WSL the same answer puts the list
there too, and an update brings it to those who already have it. OpenCode in the WSL tabs you open from then on is in the list. `tern
status`, `tern remove` and `uninstall` cover both places. If you take the list out in Tern for Windows, updates leave it out until you run
`litopencode tern install` again.

The list reads one small file per pane, `~/.litopencode/tern/<pane>.json`. OpenCode's screen plugin writes it only inside a Tern pane
(`TERN_PANE` is set, and no tmux, screen, Zellij or herdr in between), readable by you alone, and removes it when the chat closes. It
holds the session id, the folder's name, the state and since when, the stage, the plan count, the helpers' names, the context percent
and, in one line of 80 letters at most, what the chat waits for: its question, or for a permission request the kind and the first
command or path (`Allow bash: npm test`). A question, command or path that may hold a secret is left out. The file is written also when
you answered No to the list. After a crash it stays until a later OpenCode in a Tern pane finds it more than a day old, or a chat in the
same pane writes over it. `LITOPENCODE_NO_TERN=1` keeps the install question and the files away. [Privacy](privacy.md#the-pane-file-inside-tern)
says more.

**Coding agents.** `install --agent` (or `--agent`) prints the install steps for an agent and its user as plain text and does
nothing else. An install with no person at the terminal prints one line that points to it, and the first card shows the
same line. An install for OpenCode 1 on the default root stops before it writes anything when there is no `opencode` command.

The OpenCode config hook routes the lead categories and `lit-loop` to
`openai/gpt-6.3-astra` with native `reasoningEffort` (fresh/reset default `xhigh`); a saved
`openai/gpt-6.2-astra` or `openai/gpt-6-astra` route gets the same native `reasoningEffort`.
Execution and research helpers use the fresh default `openai/gpt-6-luna`/`max`.
The hook registers only missing native Astra and Sol model metadata
(`reasoning`, no `temperature`, and tool calls); existing provider/model fields and host
agent overrides are preserved. `momus` and `litwork-reviewer` are never force-overwritten.
Unsupported or conflicting model/effort pairs fail validation before install success is reported.

### Refreshing the model catalog

`src/cli/model-catalog.ts` is the single catalog for OpenAI ids, role defaults, picker rows, and
effort bounds. After changing it, run `npm run build` to regenerate packaged JavaScript, then run
`node --test test/gpt6-astra-routing.test.mjs` to check the picker, defaults, and route behavior.

The default is `safe`: LitOpenCode leaves OpenCode's own permission settings as they are. `balanced` and `yolo` are opt-in. A global
installation is also supported:

```sh
npm install -g @litfamily/litopencode
litopencode install
```

## First use

Restart OpenCode after installation and press Tab. The visible agent switcher should contain:

| Agent | Use it for |
| --- | --- |
| `lit-loop` | Implement, verify, delegate safely, and record durable progress. |
| `lit-plan` | Produce an evidence-backed plan. `edit`, `bash`, and `task` stay denied. |
| `lit-implement` | Execute an approved plan after `/start-work`. |

The normal workflow is:

1. Ask `lit-plan` for one bounded, verifiable plan.
2. Approve it, then run `/start-work`.
3. Run `/review-work` before making a completion claim.

The OpenCode-native workflow contract keeps practical delivery discipline: plans are
objective-achievable, use adaptive detail, and allow maximum safe subagent delegation.
`lit-plan` waits for explicit user confirmation; `/start-work` is an execution-only handoff
for an approved plan; `/review-work` checks the `DoneClaim` through a five-lane review.

## Core commands

| Route | Purpose |
| --- | --- |
| `/lit` | Start the normal `lit-loop` workflow. |
| `/litwork` | Enter the bounded work loop. |
| `/lit-plan` | Create a read-only implementation plan. |
| `/start-work` | Execute an approved plan through `lit-implement`. A run you start yourself asks nothing: it saves a restore point and refuses only a short list (see [Start-work autopilot](#start-work-autopilot)). |
| `/review-work` | Plan review after `lit-plan` or work review after `lit-loop` or `/start-work`, picked from what exists; `/review-work plan` or `/review-work work` forces one. |
| `/review-plan` | Read-only plan review by name, the same as `/review-work plan`, `lit review plan` or `review-plan <path>`. It also audits who runs each row (the Orchestration section) and returns `PASS`, `ITERATE` or `NEEDS-CONTEXT`. |
| `/litgoal` | Set and keep the finish line: one goal with checkable criteria on durable state. `lit-loop` and `/start-work` run toward it. |
| `/lit-brainstorm` | Open a question into options, narrow them to a short list, and hand the pick to `deep-interview` or `lit-plan`. Chat: `lit brainstorm`, `lit brainstorming`, `lit ideation`, `lit ideate`, `lit idea`, `lit ideas`. It never builds. |
| `/ultra-brainstorm` | Brainstorm at a scale one context cannot hold. It asks once how many cheap idea lanes to launch (100, 300 or a number), with a cost line, then fans them out through OpenCode's `task` tool to `lit-ideator` (helper route, lowest effort, no tools, at most five ideas each), folds them with one reducer per 30 lanes and scores the clusters with one judge. Notes go to `.litopencode/brainstorm/<slug>/`. Without the `task` tool it says BLOCKED. It never builds. Chat: `ultra-brainstorm …`, `lit ultra-brainstorm …`. |
| `/lit-team` | Run a small team from this session. Type `lit team <goal>`; the session splits the goal and picks how the members run: task-tool subagents for two to six separate slices, batches of task calls for many similar items, git worktrees when slices edit the same files, herdr panes only when `HERDR_ENV=1` and `herdr` is on PATH. It writes one TASK/DELIVERABLE/SCOPE/VERIFY brief per member with its own scratch folder under `.litopencode/team/<slug>/`, checks for stalled members, merges, re-runs every check on the merged tree and answers with one report. No member commits or pushes. A bundled `team.mjs` keeps the packet. |
| `/lit-hijack` | Port the mechanism in someone else's published work into your own skill or system: capture with provenance, licence gate, gap, source-free spec, separate build, parity proof and report. A bundled `hijack.mjs` decides when each phase is done. Chat: `lit hijack`, `lit hijacking`, `lit 하이재킹`, `lit 하이잭`. |
| `/lit-now` | Where this session stands and what you do now. `/lit-adhd` and `/lit-rewind` are the same command under older names. In chat: `lit now`, `lit 지금`, `lit 현황`, `lit adhd`, `lit rewind`, `lit 어디까지`, or a question about it that is the whole message. The prompt hook (`chat.message` on OpenCode 1, `prompt` on OpenCode 2) reads the session's earlier messages through the host and adds one note for the model: a session with work answers from `references/lit-now.md`, a new one prints the card below, in the language the model answers you in unless you name one. If the earlier messages cannot be read, it answers about the session. In `lit-plan`, which has no shell, a new session says so in one line instead of the card. No workflow starts, nothing is recorded, and an open approval stays open; the card in a new session saves its last look and the step `go` takes. |
| The card and the board | In a new session, a six-line verdict card: what changed since your last look, the one thing to do now with a short fingerprint, the exact text to type, why and what it costs to skip it, at most two more waiting items (a push or release only ever as a question), and which sessions were read. A fixed rule table picks the action, and only commits, finished runs and fully ticked plans count as done. When the records behind the last action move, the card says it is withdrawn. A detail word after any of these words (`lit now detail`, `lit now 자세히`, also `with details`, `per session`) shows the KPI board with the per-session cards, from any session. `--en` and `--ko` choose the language. A bundled `rewind.mjs` and `verdict.mjs` collect and draw it. After the card, `go` follows the armed step for 2 hours. `lit approve` and `lit deny` settle a run's parked steps and are optional; `lit cancel` (or `lit 취소`) ends the run from any window. |
| `/lit-model` | Choose the lead (planning, review) and helper (execution, research) models. With no words it lists, by number, the OpenAI and xAI menu rows and every other model `opencode models` reports, plus the providers declared in the global `opencode.json` (OpenCode 1 `provider`, OpenCode 2 `providers`). `/lit-model <number or provider/model>` sets both roles, `/lit-model lead …` or `/lit-model helper …` one. It calls the `lit-model` tool, which saves only models on that list into the four categories of `litopencode.json` (other keys untouched, atomic write), so every new session starts with the pick after OpenCode restarts. A model id with its own slash is stored qualified (`openrouter/anthropic/…`). A model `opencode.json` sets for a LitOpenCode agent still wins for that agent, and the reply says so. Anything not listed goes through `install --model provider/model`. |
| `/litresearch` or `/lit-research` | Run evidence-backed research with a sequential fallback. |
| `/lit-handoff` | Create a resumable handoff; exact bare `handoff` also routes here. |
| `/lit-scientific-visualization` | Say where the figure skill went and give its OpenCode install line. |
| `/lit-korean` | Review prose for natural phrasing without changing meaning. |
| `/text-neutralization` | Review prose with the neutralization contract. |

Additional static routes include `/refactor`, `/lit-burnoff`, `/lit-code`,
`/debugging`, `/lit-commit`, `/lsp`, `/lsp-setup`, `/rules`, `/deep-interview`,
`/structural-search`, the `/autoresearch` and `/autoconference` families, and the
`/wikify-*` routes. The Autoresearch, Autoconference, and Wikify families add guidance or
bounded local behavior; they do not silently grant new host authority. Frontend UI/UX also
ships a canonical frontend library for its offline, read-only design references.

`lit-crucible` (typed in chat as `lit-crucible`, `lit crucible`, `hyperplan` or `/lit-crucible`; the spaced form is read only as the word right after the first `lit`, by `startsCrucibleRoute` in `src/activation-routing.ts`, for OpenCode 1 and 2, so `lit fix the crucible test` stays with lit-loop) has three modes in one skill, named on the first reply line and picked from what exists (`src/crucible-mode.ts`): the pre-planning packet when there is no plan or the prompt brings its own brief, a plan premortem for a plan with no ticked row, and a mid-run check for this session's run or a plan with ticked rows. The plan is taken in this order: a path in the prompt, this session's run, the draft waiting for a yes, the only open plan (the open-plan list a bare `start-work` uses, so a short checklist counts); several open plans and no path ask which one. The two judging modes inject `skills/lit-crucible/references/premortem.md` after the packet text, write no plan, keep a running run on the workflow stack, and are skipped by the plan saver (`createPlanDraftSaver().judging`), so a reply that quotes task rows is not saved as a draft and an open approval question stays open. The mid-run helper is `lit-oracle` through the task tool; the planning-only `lit-plan` agent has no task tool and no edit, which is also the agent `/lit-crucible` runs on, so there the reply says the session judged itself and prints the `FIX` or `STOP` lines instead of writing them. The driver's offer is one sentence added to the second and final reminder for an open row that did not move (`crucibleOffered` in `.litopencode/litgoal/lit-loop/autopilot.json`, once per row number, so a fix that rewords the row brings no second offer). A path named in the prompt is read in backticks, brackets, bold, after `@`, absolute or relative to the launch folder, with a Korean particle after it; it must resolve inside the project, and one that cannot be read gives `Crucible mode: plan not found` instead of falling back to another plan or to the packet. Only pointing words (premortem, mid-run, the plan, the run, filler) select a plan; any other word, `check-in` included, makes the prompt a brief of its own.

The renamed routes are `/lit-crucible`, `/lit-init`, `/lit-commit`, `/lit-burnoff`,
`/lit-burnoff-file`, `/lit-korean`, `/lit-fetch`, `/lit-code`, and `/litgoal` (formerly
`durable-litgoal`). Previous names remain
compatibility redirects for one release and print one deprecation note. Install/update
removes installer-owned old skill directories after verifying their replacements; user-owned
files are preserved. See [migration notes](migration.md#skill-id-renames).

### Repeating `lit`

Typing `lit` on every message is safe. The first `lit` of a session sends the full activation. Another `lit`
for the same discipline, such as a second `lit fix ...` while the first is running, sends a short "already
active, continuing" note instead and leaves the existing plan, criteria and ledger alone. A different
discipline (`lit plan ...` during a loop) sends that discipline's full activation once. `lit new ...` and
`lit restart ...` start fresh. A bare `lit` or `lit continue` over an approved plan or an active `/start-work`
record resumes it and never writes a new plan; a bare `lit` with no task and nothing in progress asks what to
work on. A compaction, a new session or a restart of OpenCode forgets the active discipline, so the next `lit`
is full again. `lit-loop`, `lit-plan` and `lit-humanizer` point to their installed skill instead of pasting it.

### Skill cores and the helper ladder

On a typed `lit` work prompt, `src/skill-plan.ts` writes the skill plan block: each planned skill is required and either loaded with OpenCode's skill tool when its part starts or skipped on one `Skills: <id> skip: <reason>` line, and a skill that has a core (`src/skill-cores.ts`: debugging, refactor, review-work, litresearch, structural-search, lit-humanizer, lit-crucible) carries its few decisive steps inside the block, so the model needs no tool round trip. The model writes `Skills: <id> use` before the first file change, and `src/skill-plan-check.ts` asks for that line once at turn end. `lit +viz +ui <task>` names the plan outright.

`src/route-ladder.ts` adds one `Route:` line to the work routes of a typed `lit` prompt only: a plain prompt, the planning-only `lit-plan` agent and every non-work route get none, and a question about the code gets `single`. The rung comes from the prompt's words: `explore` for a read across the repository (one explore subagent), `parallel` for separate units (one general subagent per unit through the `task` tool on OpenCode 1 and `subagent` on OpenCode 2, each writer in a git worktree the main session creates), `fan-out` for many similar items (one question to you first, no subagent before yes), `review` for a risky change (one fresh-context reviewer with a limit of about five minutes), and `single` for everything else. Typing `lit` is the user's request for the routing, subagents included. A subagent cannot start further subagents (`src/tool-guards.ts`). `litopencode why "<prompt>"` prints route, rule, runner-up and plan without writing state.

### Command line

| Command | What it does |
| --- | --- |
| `litopencode config [<key> <value>] [--root <dir>]` | Lists every setting with its choices, or stores one in `litopencode.json`. A mistyped key or value exits 64 and writes nothing. The guide lists each key. |
| `litopencode autonomy [zero-touch\|ask] [--dry-run] [--root <dir>]` | Shows or stores the start-work run kind. `--dry-run` writes nothing. |
| `litopencode start-work restore <work-id> [--exact] [--root <dir>]` | Puts a no-question run's files back. Exit 1 for an unknown id, 2 for a usage error. |
| `litopencode why "<prompt>"` | Route, rule, runner-up and skill plan of a prompt. An empty prompt exits 2. |
| `litopencode evidence [--project <dir>]` | The goal's criteria, helper lanes and gates; writes nothing. |
| `litopencode prune [--json] [--root <dir>]` | A read-only report on the always-loaded memory and rule files; changes no file. |
| `litopencode sessions [--project <dir>] [--json]` | The live sessions of a project, newest first, with run ownership and active goal. |
| `litopencode invite [@<github-id>] [--json]` | Records your inviter in `~/.litopencode/invite.json` on this machine, with no network, and enables the club look. |
| `litopencode workflow-check [--json]`, `workflow-stage <family> <stage> ...` | Gate readiness (outcomes go to `.litopencode/gates.json`) and the stage the status card shows (`.litopencode/workflow-stack/<session>.json`). An unknown family exits 2 and lists the valid ones. |
| `litopencode update [--dry-run] [--yes] [--no-auto-update] [--root <dir>]`, `uninstall [--dry-run]` | Update from npm with a backup and rollback, and move an older `@litfamily/litopencode@x.y.z` pin in `opencode.json` or `opencode.jsonc` to the new release (`--yes` never waits, and is not consent to the extension pack); remove LitOpenCode's entries and restore your files. A `--dry-run=<value>` other than `true`, `1` or `yes` exits 64 before anything runs. |
| `litopencode path`, `litopencode run [--dry-run] -- <args>` | Print the installed plugin folder (exit 1 with the install line when not installed); start OpenCode after the install check. |
| `litopencode tern install`, `tern remove [--dry-run]`, `tern status [--json]` | Adds, removes or checks the list of OpenCode chats in Tern's sidebar. Exit 1 without Tern, or when another plugin holds the name `litopencode`. |
| `litopencode extensions prune-versions [--yes] [--dry-run]` | Lists old cached extension versions and deletes them only with `--yes`. |
| `litopencode unknown add\|resolve\|list`, `record-evidence --inputs`, `native-worker --condition "<line>"` | The litgoal register of open questions, evidence bound to file hashes, and a separate worker session that is only printed unless `--execute` is given. |

Whole-prompt words, typed as the entire message: `lit approve`, `lit approve x`, `lit deny`, `lit clear`, `lit skip-row [N]`, `lit pause`, `lit resume`, `lit cancel`, `lit check-back`, `lit lane-finalize <lane>`, `lit evidence`, `lit prune`, `lit invite @<id>` and the Korean forms of the first few. `lit workflow` and `lit ultracode` propose lit-team's split and start nothing before your yes.

### Durable loop state

LitOpenCode owns durable goal state under `.litopencode/litgoal/lit-loop/`. The append-only
ledger records progress and evidence. The CLI can inspect and update that ledger:

```sh
litopencode status
litopencode create-goals --session-id <id> --objective <text>
litopencode record-evidence --criterion-id <id> --kind <red|green|scenario|cleanup|note> --ref <ref>
litopencode checkpoint --summary <text>
litopencode complete-goals
```

`/start-work init|resume|cancel|complete|status <schema-3 JSON>` is the bounded-authority
surface for approved execution. Resume requires the trusted user route and matching work,
session, revision, and a grant equal to one parked step; copied or quoted text is inert.

In the asking run (`autonomy` set to `ask`, or no restore point), a step outside the run's grants does not stop the run. It is parked (up to 16, a repeat counts as a
hit on the same entry), the run keeps working on the tasks its grants cover, and a run with nothing
else left ends its turn with one line naming the parked steps. The user may type `lit approve` to
grant every parked step at once (64 grants in all at most; any rest stays parked) or `lit deny` to
refuse them for the rest of the run. Both are optional, and the run keeps going after either; `complete`
waits until the queue is empty. Typing `lit cancel` (or `lit 취소`) as the whole message ends the run
from any window of the project, including a nested launch folder, a nested checkout or a linked worktree
of the checkout that holds the run; it empties the run's inbox, closes the goal LitOpenCode armed for it,
and says in one line what it closed or where it looked. The session that owned the run is told on its
next message. A lock left by a holder that died is taken over after a second, so a cancel does not
answer "busy" for one. The autopilot inbox lists parked commands newest first and an answer runs them
in the order they were parked; it runs nothing when a step was parked after the list was shown, and
drops (and names) a step whose named file changed since it parked. A bare `go` answers the session's
plan approval question as `yes` does; a `go` with nothing waiting names the plan to type. An older run record
that was paused on one boundary opens as an active run with that step parked.

While a run is live, direct reads and writes of secret files (`.env` files, SSH and other private
keys, `.pem` files, `~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.npmrc`, `~/.netrc`, OpenCode's `auth.json`) and
of OpenCode's settings files are refused for the owner session and its direct children, whatever the
grants say. `.env.example`, `.sample` and `.template` files stay readable. Writes are also refused for
OpenCode's plugin, agent and command folders, the project's `opencode.json` and `.opencode/`, the run's
own state files, git hooks and config, shell start-up files and other hosts' settings. Reads of
OpenCode's own skills and `AGENTS.md` need no boundary. The check covers the paths a tool call names;
a folder-wide search, a script or a variable other than `$HOME` can still reach a secret, and Bash is not
otherwise restricted. When the host itself asks before a read outside the project, that prompt is
OpenCode's own; in `safe` mode reads of its skill folders may still show it.

A plan `lit-plan` shows is saved as a draft under `.litopencode/plans/drafts/`. A bare `/start-work` approves
and starts the newest of this session's draft, the newest saved plan and the last run's plan; with none of
them it starts the only open plan, or lists the open ones. A started draft moves to `.litopencode/plans/`,
and the reply names the file. `go`, or `yes` right after the plan, starts it too. Saving a plan is optional.

`/start-work save-plan <JSON>` can save the same plan again: the revision counts up by itself, and a file you
ticked or edited is kept as `<name>.md.old-1`. When it saves an approved plan, the saved-plan notice arms a one-word start:
typing `go` in that same session within 2 hours starts the typed start-work run on that plan. A `go`
from another session, or later, is an ordinary word. A plan whose checklist names an absolute path
outside the project must carry a `Scope roots: <folder> (<actions>)` line (actions from `read`, `write`,
`execute`); save-plan refuses an uncovered outside folder and replies with the exact line to add, or
asks for a narrower existing folder when only the filesystem root, a top-level folder or the home
folder would cover it. Paths in code fences and commands quoted in an inline code span do not count.
When typed start-work begins, each valid `Scope roots:` line becomes a grant of the run, so it does
not park a step for a folder the approved plan named; the folder must exist then.

Native goal verdict: OpenCode 2.2 and later has a native `/goal`, and LitOpenCode sets, resumes and
clears one only for lit-loop, start-work and litwork, only for goals it created; a goal you made is
reported and left alone. OpenCode 1 and older OpenCode 2 hosts record `native-goal-unavailable`.
The ledger under `.litopencode/litgoal` is the evidence record on every host, and done needs both
OpenCode's verdict and the ledger. Static skills are installed under
`skills/*/SKILL.md` and remain documentation unless a documented OpenCode route selects them.

## Skill learning state

Earlier releases wrote observation, review, and mutation records under project `.litopencode`
directories. Current LitOpenCode does not read, modify, or remove those legacy files; they are inert
and remain under the project owner's control. Other project-local state such as the goal ledger and
knowledge store continues to work independently.

## Runtime Skills

*What matters at install time is the packed payload, not a source-tree listing: every declared skill must resolve its own references before it can be trusted on a fresh machine.*

```mermaid
flowchart LR
    SK["a skill"] --> Q{"does it declare<br/>a capability?"}
    Q -->|"self-contained<br/>procedure"| AL["explicit allowlist entry<br/>with a written reason"]
    Q -->|"needs a corpus"| C["corpus must resolve<br/>inside the <b>packed payload</b>"]
    AL --> G1
    C --> G1["<b>payload-substance</b>"]
    G1 --> G2["<b>cross-product parity</b><br/>one product cannot ship a stub<br/>where the family ships substance"]
    G2 --> G3["<b>referenced-path resolution</b><br/>every path in a SKILL.md<br/>must exist in the tarball"]
    G3 --> OK["installs and works<br/>on a machine that has<br/>nothing else"]
    style C fill:#d4edda,stroke:#155724
    style OK fill:#d4edda,stroke:#155724
```

<details>
<summary>Static skills available for native discovery</summary>

- <code>agent-roster</code>
- <code>lit-burnoff-file</code>
- <code>autoconference</code>
- <code>autoresearch</code>
- <code>browser-drive</code>
- <code>comment-checker</code>
- <code>debugging</code>
- <code>deep-interview</code>
- <code>doctor-installer</code>
- <code>frontend-ui-ux</code>
- <code>readme-studio</code>
- <code>lit-commit</code>
- <code>lit-crucible</code>
- <code>lit-brainstorm</code>
- <code>ultra-brainstorm</code>
- <code>lit-team</code>
- <code>lit-hijack</code>
- <code>lit-adhd</code>
- <code>lit-init</code>
- <code>lit-comprehend</code>
- <code>lit-handoff</code>
- <code>lit-plan</code>
- <code>lit-scientific-visualization</code>
- <code>lit-diagram-drawer</code>
- <code>lit-schematic</code>
- <code>lit-pptx</code>
- <code>lit-docx</code>
- <code>lit-xlsx</code>
- <code>lit-typographic-motion</code>
- <code>litgoal</code>
- <code>litresearch</code>
- <code>litwork</code>
- <code>lsp</code>
- <code>lsp-setup</code>
- <code>native-goal-verdict</code>
- <code>lit-code</code>
- <code>lit-fetch</code>
- <code>refactor</code>
- <code>reference-benchmark-claims</code>
- <code>release-guardrails</code>
- <code>lit-burnoff</code>
- <code>review-work</code>
- <code>rules</code>
- <code>search-workflow-ideas</code>
- <code>start-work</code>
- <code>structural-search</code>
- <code>lit-humanizer</code>
- <code>tool-guards</code>
- <code>visual-qa</code>
- <code>wikify</code>
- <code>workflow-loop</code>

</details>

### UI and Visual QA pointers

`frontend-ui-ux` and `visual-qa` are pointers to skills that moved to wjgoarxiv-skills.
They ship no helper scripts and add no workflow-family scaffold or status helpers.

### Managed workflow families

Autoresearch and Autoconference provide the scaffold/status helpers for their
bounded local workflows. Wikify owns templates and contracts, but provides no scaffold or status
helper. Wikify probe checks five surfaces: `tool.execute.after`,
`chat.message`, `command.execute.before`, and the remaining host hook surfaces
listed in the Wikify contract. Wikify additionally owns one bounded `wikify`
tool on `tool.execute.after`; it does not expose Autoresearch or Autoconference
tools.

## Release Readiness

Use [`release-checklist.md`](release-checklist.md) for maintainer-only
release gates; this README documents the current installed behavior.

## Verify

From a LitOpenCode checkout, run the focused package and source gates:

```sh
npm install
npm run build
npm test
npm run typecheck
npm run check:managed-skill-manifest
npm run scan:legacy-tokens
npm run check:version
npm run check:pack-payload
npm run qa:real-surface
npm pack --dry-run --json --ignore-scripts
```

The no-write local probes are:

```sh
node bin/litopencode.cjs doctor --root .
node bin/litopencode.cjs install --dry-run --root .
```

`doctor` reports package, route, command, skill, and local-state health without writing.
The pack check proves that the compiled plugin, CLI, types, public skills, README, and
required docs are present while local state and source-only files stay out of the payload.
These checks are reproducible from a checkout.

## Remove

`litopencode uninstall [--dry-run] [--root <dir>]` does the steps below in one go, takes out the skill folders install made, and keeps `litopencode.json`. For a global install, remove the npm binary after it:

```sh
npm uninstall -g @litfamily/litopencode
```

By hand, run `litopencode agent-file remove` before that if install added the LitFamily block to the global
`AGENTS.md`, `litopencode icon-font remove` if install added the icon font, and `litopencode tern remove` if the list is in Tern's sidebar
(`litopencode uninstall` takes the list and its pane files out too). Then remove the `@litfamily/litopencode` or `@litfamily/litopencode@<version>` entry from the `plugin` array in
OpenCode's managed `opencode.jsonc` (or the custom root's `opencode.json`). Remove
`~/.config/opencode/litopencode.json` only when you no longer need its user-owned routes.
Project `.litopencode/` state is separate; preserve it for later resume or remove it only
when discarding that project's ledger and receipts is intentional.

The TUI panel entry lives in `tui.json` or `tui.jsonc`, and on OpenCode 2 a pinned entry can also sit
in `cli.json`. `litopencode tui remove [--root <dir>]` deletes LitOpenCode's own entry from all three
files, keeps every other plugin and every comment, and copies each changed file to
`<file>.litopencode-backup` first. It reads and checks every file before it writes any, so a malformed
file or a comment that would be lost stops it with nothing changed. `--host v1` leaves `cli.json` alone.
`--dry-run` prints the same receipt and writes nothing.

## OpenCode 2

LitOpenCode runs on OpenCode 1 (1.18.29 or later; the package declares `engines.opencode >=1.18.29`,
which OpenCode 1 checks) and on OpenCode 2. The two can be installed side by side: OpenCode 1 keeps the
`opencode` command, and OpenCode 2 (npm `@opencode/cli`) is run as `opencode2`. Both read the same
`~/.config/opencode`, so one install serves both.

**Install.** `litopencode install` looks for each host before it writes anything, without starting
either one. It reads the npm package behind `opencode` and `opencode2` (`opencode-ai` is OpenCode 1,
`@opencode/cli` is OpenCode 2; on Windows it reads the npm `.cmd` shim as text). An `opencode` with no npm
package behind it (the curl installer, Homebrew, mise) is taken for OpenCode 1, so OpenCode 1 keeps its
setup however it was installed; an `opencode` that is the same file as `opencode2` counts as OpenCode 2.
Any `opencode2` counts as OpenCode 2, since OpenCode 1 has no `opencode2`. Before a real install runs
`opencode plugin` on an `opencode` it only took for OpenCode 1, it asks `opencode --version`; a 2.x answer
gives that host the OpenCode 2 setup instead (a dry run starts nothing, so it shows the first guess). When neither command is on PATH, it takes `tui.json`
(OpenCode 1) and `cli.json` (OpenCode 2) as evidence, and with neither it keeps the OpenCode 1 setup.
`--host v1` or `--host both` stops before anything runs when the only `opencode` is OpenCode 2, because
`opencode plugin` would then change OpenCode 2's config. With `--host auto`, the default, it sets up
every host it found; `--host v1`, `--host v2` or `--host both` overrides that. The dry-run receipt shows the
result under `host`. For OpenCode 1 nothing changes: `opencode plugin` registers the package and the TUI
entry goes into `tui.json`. For OpenCode 2 the installer:

- keeps the single entry in the `plugin` list of `opencode.json(c)`, which both hosts read, and never
  runs `opencode plugin` with the OpenCode 2 binary (OpenCode 2 installs the package itself the first
  time it loads it);
- removes any LitOpenCode entry from OpenCode 2's own `plugins` key, because OpenCode 2 refuses a second
  plugin with the same id;
- removes any LitOpenCode entry from `cli.json`, with a `cli.json.litopencode-backup` copy, because
  OpenCode 2 loads the TUI of an active server plugin on its own and a pinned entry there would shadow it;
- never writes the OpenCode 2 keys `permissions` or `policies` into the shared config: OpenCode 1 stops
  at startup when it finds `permissions` there.

After an install for both hosts, the first `opencode2` TUI start copies the `tui.json` plugin list into a
new `cli.json`, LitOpenCode's entry included. The installer cannot stop that copy; doctor flags the
entry, and running `litopencode install` or `litopencode tui remove` again takes it out.

**Doctor.** `litopencode doctor` adds a `host` block (hosts found, the evidence files, and OpenCode 2's
plugin update policy, read from the shared `autoupdate` setting), counts LitOpenCode entries across
`plugin` and `plugins`, flags a stale `cli.json` entry, and warns when `permissions` sits in a config that
OpenCode 1 also reads. Doctor never starts a host. On OpenCode 2 the `lsp` block adds that OpenCode 2
accepts the `lsp` settings but does not run language servers.

**What works the same.** The agents (with `lit-loop` as the default, and `build` and `plan` hidden), the
five tools, bare `lit` activation, the static rules and the reader contract, the tool guards, the
planner lock, bounded-authority progress, the automatic handoff and the skills under
`~/.config/opencode/skills` all run on OpenCode 2. OpenCode 2 renamed two tools, so the permission rules
it gets say `shell` for `bash` and `subagent` for `task`, and `write` and `patch` fall under `edit`. The
last matching rule wins there, so `lit-plan` ends with denials for `edit`, `shell`, `subagent` and
`execute` in every permission mode, and a permission hook denies them again whatever other rules say.
`execute` is OpenCode 2's Code Mode tool, which runs model-written JavaScript with `fetch` and other
tools; OpenCode 1 had nothing like it, and a planning agent must not get it. A tool denied that way is left
out of the request. The five LitOpenCode tools sit on the model's own tool list, outside Code Mode, as
they did on OpenCode 1, so `lit-plan` keeps them. Balanced and yolo
modes, which widen the global permission on OpenCode 1, lead each LitOpenCode agent's own rules on
OpenCode 2, because a plugin cannot change the global rules there. Per-agent request settings such as the
reasoning effort are sent with each model request, since OpenCode 2 keeps an agent's own request
settings but does not send them yet.

**What is different on OpenCode 2.**

- *Slash commands.* The installer writes the same `command/<id>.md` files on both hosts, and on OpenCode 2
  such a file replaces a plugin command of the same name. So every lit command comes from its file and is
  listed once. The plugin adds a command only when no file covers it (for example after
  `opencode plugin add` without the installer). A command turn from a file carries no LitOpenCode mark on
  OpenCode 2; one the plugin itself sends carries a mark with a one-time check that a typed prompt cannot
  copy. A plugin command with an agent route, such as `/lit-crucible` or `/deep-interview` (`lit-plan`) or
  `/start-work` (`lit-implement`), first switches the session to that agent, as the `agent:` line of
  the command file does.
- *Model routes.* OpenCode 2 runs a session that has no model of its own on the host's default model;
  only a client that creates the session reads the agent's model, and the TUI does while
  `opencode2 run` does not. So the first prompt of such a session switches it to its agent's route
  (`lit-loop` when it names none), once that model is in the catalog. A model you picked, and a
  delegated child, which the host already starts on its agent's model, stay as they are. As on OpenCode 1,
  the OpenAI rows LitOpenCode routes to are added to the `openai` catalog when the host lacks one.
- *Project data in the user message.* Local knowledge records, a start-work resume receipt and an
  auto-handoff setting reply are added to the latest user message of the request, where OpenCode 1 had
  them as parts of the user message. OpenCode 2's system parts are for instructions, so only LitOpenCode's
  own activation text, the rules and the reader contract go there.
- *Quoted prompts.* `opencode2 run "lit fix it"` sends the words inside double quotes, so a message that
  is exactly one quoted string is read without the quotes. The server cannot tell that from a TUI prompt
  typed entirely in quotes, which therefore activates too; on OpenCode 1 it stayed inert.
- *Ignition mark.* OpenCode 2 has no hook that edits the finished answer, so the mark moves into the
  TUI: the line under the prompt (`prompt.footer.status`) reads `🔥 LIT IGNITED · <discipline>` while the
  latest prompt of the session is a lit prompt. With room it also carries the version this start loaded
  (`🔥 LIT v<version> IGNITED · <discipline>`), which is the first thing to go when the line is short. The status card carries the version inside its LIT badge (`🔥 LIT v<version>`). On OpenCode 1 the mark stays where it was.
- *Toasts.* The server cannot show toasts on OpenCode 2. The TUI raises the ignition toast itself when a
  user message arrives with the lit mark the server writes into its metadata, and it raises the same gate
  toasts as OpenCode 1 (plan saved, goal set, criterion passed, blockers, complete) plus three more that
  only OpenCode 2 has: the workflow stage moving (`🔥 Stage`, `work 3/7`), a switch of discipline
  (`🔥 lit-loop → start-work`) and a lane starting or finishing. A burst folds into one toast with a
  `+N more` tail. The restart notice, the `lit now` suggestion and the opt-in finish alert work as on
  OpenCode 1. The automatic-handoff notices, which only the server knew about, reach the screen through
  `.litopencode/notices.jsonl`: the OpenCode 2 server plugin can only subscribe to events and has no way to
  raise a toast, so it appends each notice there and the TUI plugin shows the lines that appear after it
  started (the file is capped and never follows a symbolic link). The one popup the server raised besides
  those, the ignition toast, is already the TUI's own, so there is no separate skill hint left to port.
- *TUI.* The HUD is placed in the slots OpenCode 2 publishes: the status card is claimed in `app`, under
  the session and the sidebar, and keeps its four rows idle or working; the stage chip shares
  `prompt.footer.status` with the ignition line, because there is no slot right of the agent and model
  row; the home line is in `home.footer`; the mission panel sits in `sidebar.content`, so it shows when
  the sidebar is open. The card, chip, panel and home line use the same text builders as OpenCode 1. The
  `band` and `notify` options of the plugin entry are read from the options OpenCode 2 hands over. The footer
  line steps down with the terminal width instead of being clipped by the host: mark plus the whole chip,
  mark plus a smaller chip, the chip alone, the chip as `🔥 1/3`, the bare flame, then nothing; the room is the
  width less the sidebar (assumed open above 120 columns) and the host's own spinner and figures. OpenCode 2
  keeps no todo list, so mission progress comes from the ledger, the work record and the plan. It names
  its tools differently (`shell`, `subagent`, a `skill` tool that takes `id`), and the card reads those
  names. OpenCode 2 gives plugins one usage source, `client.usage.limits()`: the OpenCode Go allowance of the
  Console workspace the location is signed in to (a rolling five-hour window, a weekly one and a monthly
  one). For a session whose latest answer came from the `opencode-go` provider the card's bottom border shows
  `◑ 5h 42% · ◔ 1w 18%` after the context figure, each window led by a quarter ring of its share used (the monthly window only from 90%, and a window the host reports
  as refusing requests reads `limited`). It asks at most once a minute. For any other provider, a signed-out
  host (the reply is `null`) or an error, nothing is drawn; OpenCode 2 exposes no provider rate-limit headers or
  events to a plugin, so there is no 5-hour or weekly figure for the Anthropic or OpenAI plans.
- *Updates.* There is no automatic self-update inside the plugin on OpenCode 2. Run
  `opencode plugin update`, or let OpenCode 2's own update policy handle it.

## TUI mission panel

OpenCode 1.18 loads TUI plugins listed in the `plugin` array of `tui.json` or `tui.jsonc`. The
package exports its TUI module as `@litfamily/litopencode/tui` (`dist/host/tui.js`, plugin id
`litopencode`), separate from the server plugin, as OpenCode requires. OpenCode 2 loads the same module
by itself for the active server plugin (see OpenCode 2 above). The type declarations of `./server` and
`./tui` describe each entry by its shape, so they resolve without either host's plugin package.

What it draws:

- A workflow map, so the session shows where it is in the LIT workflow and not only which skill
  fired. Each session follows one stage table:
  - the main chain `interview › plan › work n/m › review › done`;
  - lit-loop's criterion loop, the same stages with the work stage reading `criterion n/m`, when a
    lit-loop or litgoal session counts goal criteria rather than tasks;
  - a litresearch run, `decompose › wave n › expand › verify › synthesis`, while the session runs
    litresearch or a run folder it wrote is still open.

  A stage the session moved past without doing reads `–`: a bounded `lit-task` makes no plan, so its
  plan stage is skipped, never claimed, and finishing every todo without `review-work` leaves review
  at `–`. A review command, a review blocker or a goal completed through the ledger CLI (whose gate
  includes review) marks it done; a goal the agent marks complete in a hand-written `goals.json`
  passed no gate and leaves review at `–`. Stages behind the running one take their place on a colour
  ramp from LIT flame through pink to the LIT accent; stages ahead are muted.
- A map chip on the right of the prompt's agent/model row: a `🔥 LIT` pill and the breadcrumb around
  the running stage, `plan ✓ › WORK ▰▰▰▱▱▱▱ 3/7 › review`, with the running stage as a filled pill and a
  seven-cell bar. Once the turn has ended that stage is its plain name (`work ▰▰▰▱▱▱▱ 3/7`) until the chat works again.
  When the row has room the live step follows (`⠹ bash · 0:48`). Narrower, it drops
  the live step, then the brand and the stage behind (`🔥` with the running and next stage and a
  five-cell bar), then everything but `🔥` and the count. The room comes from OpenCode's stored
  sidebar setting and the session kind (a child session has no sidebar); when the setting cannot be
  read yet, the chip assumes the sidebar is open and stays narrower.
- A mission panel at the top of the session sidebar, in a 36-cell rounded box titled
  `🔥 LIT ▸ <STAGE>` with `n/m criteria` in the bottom border. The border carries the state: the
  LIT accent while working, LIT amber on a warning, LIT green when complete. Between turns no stage is lit and the
  title and the status say `IDLE`, or `YOUR TURN` while the session waits for you; the count stays.
  Inside: a two-row `LIT` with the discipline and a status beside it, the goal title in bold, the
  vertical stage map (`◆` behind, `◉` running in bold, `⚑` flagged, `◇` ahead, joined by `┃`
  connectors in the ramp colour up to the running stage and dotted `┆` after it, with the saved
  plan's task count beside plan and `iter k` beside work), a gradient bar drawn in eighth-cell
  blocks over a thin rule, the detail line `└ task 3 · next ▸ <item>` (a research run shows its claim
  and verified counts instead), the live step, the criteria, warnings, and the last four evidence
  events.
- The live step: the name of the tool the session is running and how long it has run, read from the
  running tool part's name and start time. Its input (commands, paths, arguments) is never read or
  shown. It appears only while the turn runs.
- A fire word (`src/tui/fire-words.ts`): between two tools the prompt line shows one in the live step's place, where it fits; `litopencode config spinner off` hides it.
- A band: a status card along the bottom of the screen (OpenCode's `app_bottom` slot), under the
  session and the sidebar alike. It is on screen for the whole session, lit or not. On a dark
  theme in a terminal that announces truecolor or 256 colours (no `NO_COLOR`), at 74 columns or wider, it is
  drawn in full (`src/tui/mission-card.ts`); everywhere else it is the plain card, which keeps the same four rows
  idle or working, and in a window under 42 columns it is one line (the LIT badge, the stage and the task count)
  so no word is clipped. Apple Terminal announces 256 colours but its default profile is light, so unless
  `COLORFGBG` says the background is dark (for example `COLORFGBG=15;0`) it keeps the plain card. A terminal
  that announces 256 colours and no more gets only colours that are entries of the 256-colour palette, the same card
  in the same places (`depthLine` in `src/tui/mission-text.ts`); a terminal that announces nothing keeps the
  theme's own colours. The escape that paints them is OpenCode's. `litopencode doctor` prints one `HUD:` line, in its
  `hud.line` field, saying which form this terminal gets and why (the same `hudLook` answer the card uses), and under
  OpenCode 2 a `hud.openCode2` note (the card sits in slot `app`, and a build that does not draw that slot shows no
  card and no message). The full card:
  - top edge: the LIT pill, the discipline, and the state word with its mark after it (`WORK ●`, `IDLE ○`,
    `COMPLETE ✓`, `REVIEW 2/5 ◇`, `YOUR TURN ◆`);
  - row one: the stage map `interview – ━━ plan ✓ ━━ WORK ── review · ── done ·`, with the running lanes and the
    elapsed time at the right edge;
  - row two: `└` and the task count with its bar, the goal's criteria, the next item or the open warning, and the
    live step at the right edge. At rest the next item moves to a row of its own; an idle session names the last goal;
  - then the running job with its own bar, the fork `┬ 2 lanes in parallel` and up to three lanes (`+N more` after
    that), the skill chips, and one blank row when the sun would otherwise be short and the window has 24 rows or more;
  - bottom edge: the context use with a short bar, the plan limits where OpenCode reports them, and the branch. `restart to
    <version>` comes first when an update waits.

  It is five or six rows at rest and nine at most, and takes a taller form only while work runs. The plain card
  keeps the rows below:
  - the top border carries `🔥 LIT · <discipline>` on the left and the phase on the right
    (`● WORK`, `⚑ review blocked`, `✓ COMPLETE`, or `○ IDLE` before any lit turn and whenever the
    session is not running a turn, read from OpenCode's own `session.status`; at rest no step is lit);
  - row one is the whole stage map as a breadcrumb, `interview – ━ plan ✓ ━ WORK 3/7 ─ review ─ done`,
    an eighth-block bar, `n/m criteria` for the goal (left out in the criterion loop, whose stage
    already counts them), the live step and the next task. Open plan rows marked `BLOCKED` or
    `IMPOSSIBLE` stand behind the count (`3/7 · 2 blocked`), here, in the full card, in the lane rows and in
    the sidebar, and are the first to go where room is short. While a
    warning is open, `⚑ <text>` takes the place of the live step and `▸ next`. An idle session shows
    the dim map with the project's last goal, or `add lit to a prompt to start`;
  - row two holds the skill chips: every LitOpenCode skill that fired in the session, several at
    once. Skills fired by the current request are bright LIT accent pills while it runs, and a new one
    gets a short light sweep as it arrives; when the turn ends they dim and stay as the recent list,
    newest first, and firing one again brightens it. Chips that do not fit collapse into `+N`;
  - the bottom border holds the context use (amber from 75%; its bar moves at every percent), the time since the first lit turn
    (`⟳ 7m`) and the git branch;
  - lanes of parallel work add rows under the skill row while two or more exist: `┬ 3 lanes in
    parallel`, then one `├─`/`└─` row per lane (this session's workflow-stack frames, running `task`
    calls and other sessions in the workspace whose stack moved in the last 15 minutes), four at
    most and `+N more` for the rest. Each row has the lane name, a status word (`working`,
    `paused`, `done`, `failed`, `idle`) and a gauge only when the lane has a real total
    (`▉▉░░░░░░ 3/10`); otherwise it says what is known (the stage, how long it has run) and a
    working lane shows a small pulse, never a question mark. The card keeps its tallest height while
    lanes are live and drops back to four rows once everything has settled. This session's own lanes
    come first, working ones at the top, so a running lane never hides behind `+N more`. Other sessions follow
    this session's own lanes, working first, then paused, done and idle, and one other session is
    already a row. Each session's hooks keep a small record in `.litopencode/liveness/<session>.json`
    (`alive` after a tool, `idle` on `session.idle`, `ended` when the session is deleted); when a
    record exists it decides idle and ended instead of the five-minute guess, a session running in
    a herdr pane is named `<skill> · <pane>`, and an ended session or another session's completed
    start-work run shows `done` for one minute and then leaves;
  - while `lit now` (skill `lit-adhd`) answers, the border, the LIT word and the gauges cycle through
    the colour wheel at one fixed lightness, four small colour steps a second (three while the sunset moves) with no flashing. It
    is off under `motion: false` and `NO_COLOR`. An idle session in a workspace with earlier work
    says `lit now to see where you left off`, and the first fresh session there raises one
    toast that says the same (OpenCode 1 and 2).
  - one look at a time, picked from a small registry in `src/tui/mission-looks.ts`. Every route that runs
    lit-adhd wears the rewind look: `lit now` and its other names in chat, `/lit-now`/`/lit-adhd`/`/lit-rewind` (also from an
    installed v2 alias file) and a native `skill` load. While the session waits on you (a permission or a
    question, or an idle turn that ended on a goal decision, a reply opening with `BLOCKED:`, or an older
    start-work record paused on a boundary) the border turns amber and the corner says `◆ YOUR TURN`; the
    amber eases over a 3 s breath with no flashing, holds still under `motion: false` and `NO_COLOR`, and
    stops once you type. While `review-work` runs, the top border splits into its five lanes (scope, tests,
    package, security, surface) and the corner counts them, `◇ REVIEW 2/5`. A lane lights only after the
    agent reports it with the `review-work` tool (`action: "lane"`, a lane and `pass`, `fail` or
    `blocked`); a failed lane turns the error colour and an unreported one stays dim. When a goal reaches
    done the completion sparks play once and the card settles; a routine turn never replays them. A
    published release has no signal on the card, so it raises no burst;
  - on a dark theme with a truecolor terminal (`COLORTERM=truecolor` or `24bit`) or a 256-colour one
    (`TERM=…256color`) and `NO_COLOR` unset, a
    sunset sits behind the words (`src/tui/mission-sunset.ts`): a half-sunk sun, stars, a shooting star every
    9 s and a sea of `~ - .` on the last row over the skills or the lanes. It is drawn only in blank cells of
    the last three rows, three cells clear of every word, so no word, row or width changes. The sun stands at one
    place, three rows tall in a window of 24 rows or more, and shorter only where words need its rows; it is absent
    behind a long last row and during the completion moment. The
    border runs from pink through violet to the accent with sunset light on the rule under the sun, the LIT pill
    on the Tokyo Night stops, breathing lighter, and the running stage from violet to the accent; a warning, a finished goal, the amber
    look, the review lanes and the rewind look keep their own border. The sea moves six times a second while the
    session's turn runs and the glow of the sun, the stars and the rule three times, in blocks of four cells, so few
    cells change. With no turn running, the amber and rewind looks move it four times a second. It runs on the band's one timer, which
    reads no session state, and stands still with no timer at rest and under `motion: false`. Other terminals, light
    themes and windows under 74 columns keep the plain card;
  - pills, gauges and the bar of a working lane end in round caps (U+E0B6, U+E0B4) in the same cells, on the card, the
    sidebar panel, the prompt chip and the installer, where the terminal draws them: Windows Terminal (`WT_SESSION`), VS Code, WezTerm
    and Ghostty (`TERM_PROGRAM`), kitty (`TERM=xterm-kitty` or `KITTY_WINDOW_ID`), or any other terminal, except over
    SSH, on a machine with an icon font (a file named Nerd Font, found by name in the font folders; no font file is opened).
    There is nothing to choose: `LITOPENCODE_HUD_GLYPHS=square` is the one escape that forbids the caps, and a `glyphs` value saved
    by an older install is read as `auto`. It is read once when OpenCode starts;

  A subagent session shows its parent's card with `· in lane`; the home screen has no band. When the
  card is narrow each row drops its own low-priority parts: the track drops the live step and
  next-task text, bar width, the bar, the criteria count and then every stage but the running one; the bottom border drops the branch,
  then the time, then the context use. It never wraps. When an installed LitOpenCode is newer than the
  code this OpenCode start loaded (the automatic update's receipt or the package on disk says so), the
  bottom border starts with `restart to <version>` in the warning colour, the last figure to go, and one
  toast says the same; nothing restarts on its own. The completion moment plays here too.
- A line under the home prompt, after OpenCode's tips: `🔥 lit ready · last: <goal> ✓ n/m`. It
  appears only when the project ledger holds a goal.
- Warnings always carry `⚑` and words, not colour alone, so they read the same without colour.
  Theme surfaces with alpha 0 (the system and lucent-orng themes) are left
  unfilled rather than painted black.
- One toast per refresh for a gate event: plan saved or not saved, goal set, criterion passed,
  review blocker opened or resolved, and completion. Several events at once collapse into the most
  urgent one.
- A completion moment of at most 1.2 seconds when the goal completes, every todo is done or a
  research run writes its report: the border turns green, the bar fills, the stage that was running
  and each stage after it turn done 60 ms apart, a light sweep crosses the brand, embers rise
  through the panel and `COMPLETE` pops in with a small overshoot before it settles.
- An opt-in finish alert at that same moment, through OpenCode's `attention.notify`: a desktop
  notification and the host's `done` sound. It is off by default; see the options below. OpenCode's
  own `attention` setting still decides whether anything plays, and it is off until tui.json turns
  it on (`"attention": { "enabled": true }`); without it OpenCode answers `attention_disabled`.

Where the data comes from, with nothing new written for the TUI:

- The skill chips come from three places OpenCode already stores: the built-in `skill` tool's calls
  whose name is a skill LitOpenCode ships (other skills are left out, and a failed load or a status
  read is not a firing), this plugin's own `lit`, `litwork`, `start-work`, `review-work` and `wikify`
  tool calls, and the `metadata.litopencode` marks below for bare `lit` routing and slash commands.
  "Current" means fired since the latest user message while the session is busy.
- The `metadata.litopencode` marks this plugin already attaches to user-message parts when `lit`
  activates a mode or a command runs (`save-plan` included). A session with no mark is idle and the
  chip and panel stay hidden, even on the default `lit-loop` agent. Slash commands such as
  `/litresearch` mark the map through OpenCode's command hook, so they need the command files
  `litopencode install` writes; with only a `plugin` entry OpenCode sends them as plain text, which
  marks nothing.
- OpenCode's todo list for the session (progress and next item), its status (retry), pending
  permissions and questions, and context use from the last assistant message (amber at 75%).
- `.litopencode/litgoal/lit-loop/goals.json` under the project root. Symbolic links and files over
  1 MiB are ignored. Besides the ledger shape the CLI writes (`goals` with `activeGoalId`), it reads
  what an agent writes by hand: one goal at the top, a goal under `goal`, or the last entry of a
  `goals` list, with `completed` or `done` counted as a passed criterion or a complete goal. A goal
  last updated before the session's first lit turn is treated as earlier work and left out. Its
  checkpoints are the loop family's iterations.
- `.litopencode/litgoal/lit-loop/work-schema-3.json`, the bounded work record `/start-work` keeps,
  when it belongs to this session and is not cancelled: its `work.progressed` turns are the work
  stage's iterations, and the plan file it names gives the task count and next item from its
  column-zero `- [ ]` / `- [x]` rows. The plan is read only when it is a regular file inside the
  project root.
- The most recently written run folder under `.litopencode/litgoal/lit-loop/research/`: a
  `report.md` means synthesis, a claim in `claim-graph.jsonl` with a gate result (`verified`,
  `abstained`, `unresolved`, `refuted`) means verify, a `journal.md` whose last heading starts with
  `EXPAND` means expand, claims mean a wave (numbered by the highest `wave` field or `## Wave`
  heading), and nothing yet means decompose. A folder last written before the session's first lit
  turn is earlier work.
- The running tool part of the session's latest assistant message, for the live step: its tool name
  and `time.start` only.

Motion runs on a short frame timer only while a transition plays and stops afterwards: new rows
and pills slide in with ease-out-back, 160 ms each and 60 ms apart; the bar fills in 300 ms; a
warning row slides in over 220 ms and colours cross-fade in 140 ms; the light sweep takes 400 ms.
When the map moves forward, the connectors between the old and new stage fill top to bottom 60 ms
apart and the running pill flashes once. Only the card's sunset, its looks and a working lane's bar or pulse loop, and
only while they have something to show. The live step changes in place without a
slide-in, and while a tool runs its elapsed time ticks once a second; a session at rest has no timer
for either. While a lit session is open the panel re-reads the goal ledger, the bounded work
record and the research folder every two seconds; an idle session does not.

The LIT parts wear the LIT colours in every theme: the `🔥 LIT` pill runs the Tokyo Night stops `#7dcfff`,
`#7aa2f7`, `#bb9af7`, `#f7768e`, and each letter takes its own cell's hue, deepened until it reads at 4.5:1 or
better. On the prompt row it also carries `v<version>` once the host has loaded one, and so does the badge of the status card while the whole title fits.
The stage ramp runs flame, pink, then the LIT accent (`#5fd7ff`), the running stage
and the current skill chips are accent pills, the bar runs flame to accent, and the state colours are
LIT amber (`#ffaf3c`), green (`#6bdb8f`) and red (`#ff5f5f`). The other pills use dark ink (`#0b0f14`). Text, muted
text, the panel and element fills, the borders and transparent surfaces still come from the active
OpenCode theme. On a light theme the pill fills stay bright, and the LIT colours drawn as text
deepen within the same hue (flame `#e2521f`, pink `#d81b78`, accent `#0a87b8`, green `#1f9d55`, amber
`#b86e00`, red `#d93a3a`) so they stay readable on a white background. Set
`["@litfamily/litopencode@<version>", { "motion": false }]` in `tui.json` to turn the motion off, or turn the plugin off by id `litopencode` in OpenCode's plugin
manager or with `plugin_enabled`.

Band options go in the same options object:

- `{ "band": false }` removes the band and leaves the chip, the panel and the home line.
- `{ "band": { "card": true } }` adds a rounded detail card under the status card with the warnings,
  the next task and the goal. While a goal exists the card keeps a fixed four rows, so a warning arriving or
  clearing never moves the prompt. The card is off by default.

The finish alert goes in the same object and is off unless set:

- `{ "notify": true }` sends a desktop notification and plays the `done` sound when a mission
  completes.
- `{ "notify": { "sound": false } }` keeps only the notification; `{ "notify": { "desktop": false } }`
  keeps only the sound.

A ledger written from another terminal (for example `litopencode record-evidence`) raises no
OpenCode event, so the shared two-second ledger check picks it up; the chip, the panel and the band
then change on the same frame clock.

Install writes the entry. On the default root `opencode plugin` adds it from the `./tui` export and
LitOpenCode then removes duplicates and stale versions; on a custom root LitOpenCode writes it. The
file that already holds a LitOpenCode entry is edited, otherwise the first of `tui.json` and
`tui.jsonc` that exists, otherwise a new `tui.json`, matching OpenCode's own choice. Other entries
such as `./herdr-tui-session.js` and all comments stay; an edit that would delete a comment inside
the `plugin` list stops the install before anything is written. `doctor` reports the entry under
`install.tui` without changing `install.ok`.

## Automatic handoff

Automatic handoff is ON by default at 40% of the context window. `"autoHandoff": { "enabled": false }` in a LitOpenCode config file turns it off. `litopencode install` asks for the percent with a dial and stores it as `autoHandoff` in the user's `litopencode.json`; `--auto-handoff <10-95|off>` answers it in advance. Order: the environment, then a percent typed in the project, then the config files, then the default. It works in the plugin's `event` hook and its `experimental.chat.system.transform` hook, and it reads nothing from the conversation except each assistant message's token counts.

### How one cycle runs

1. Each completed assistant message in a root session carries token counts. The plugin adds input, output, reasoning, cache read and cache write (or uses the host's total when it is present) and compares the sum with the model's context window from `config.providers`. A compaction summary, a failed call, and a message from a child session are ignored.
2. When the sum reaches the user's percent, the plugin waits for the turn to end. It never sends anything during a turn or a tool call.
3. At the idle event it sends one `promptAsync` request to the same agent and model. The request text asks for a handoff and names a marker line, `Auto-handoff marker: <session id> <ISO time>`. The complete lit-handoff contract travels in the request's system field, so the visible message stays short.
4. The model writes the handoff at the destination the lit-handoff contract resolves: root `HANDOFF.md` when it exists, otherwise `.handoff/HANDOFF.md` in a git project. It puts the marker line directly under the title.
5. When the session is idle again after the reply, the plugin checks that the session is idle (`session.status`) and reads both candidate files. A handoff counts only if it contains this session's marker and was written after the request. Without one the plugin does not compact and shows a toast.
6. The plugin then calls `session.summarize` with the model of the last assistant message, in the background, and shows "Handoff saved. Compacting the conversation now." If that call fails it shows "Handoff saved. Run /compact now." once.
7. After `session.compacted` (from the plugin, from the user's own `/compact`, or from OpenCode's automatic compaction), the next system prompt carries `<auto-handoff-digest>`: a pointer to the file plus the first 6144 bytes, framed as data. It is added once. A missing, stale or foreign handoff adds nothing.
8. Usage must fall below the percent before the session can fire again, so a crossing produces one request, and a compaction that happens before the request cancels a pending crossing.
9. When the session's own start-work run is active (not paused with `lit pause`), or it has an armed goal, the request says so: write the handoff, reply with its path and end the turn, because the plugin compacts and then continues the work. After the first compaction that follows the crossing (the plugin's own, or the user's `/compact` after a refused one), the plugin sends exactly one `promptAsync` (OpenCode 2: `session.prompt`): `Automatic handoff: the conversation was compacted. Read <path> and continue the current row of the start-work run.` (for a loop goal: `the current step of the session's goal`). It shows "Compacted. Continuing the start-work run from <path>." With no run or goal active, or without a handoff carrying the marker, it sends nothing; the second case shows a toast instead.
10. From the request until the resume turn has started, the turn ends belong to the handoff: the start-work driver and the skill-plan reminder send nothing of their own, so no continuation is queued on top of the handoff turn or the compaction. Only this session's own busy turn delays compaction; a start-work run by itself never does. If the session is still busy after the handoff reply, the plugin says once: "Handoff saved. Compaction waits until the current turn of this session ends; /compact works by hand." If `summarize` fails during a run, the one reminder reads "Handoff saved, but OpenCode did not start the compaction. Run /compact now; the run continues by itself after it."

OpenCode queues a `summarize` call made while a session is busy and answers it only after the running turn ends (checked on OpenCode 1.18.33: a call made during a six-second turn returned after six and a half seconds and compacted afterwards). The plugin therefore calls it only at idle.

### Settings

| Where | What | Notes |
| --- | --- | --- |
| Chat `lit-handoff auto on <percent>`, `lit-handoff auto off`, `lit-handoff auto status` | Saved setting | The whole message must be that one line. `/lit-handoff auto ...` does the same. `on` without a number reuses the last percent and asks for one when none exists. `on <percent>` saves the handoff and reminds you to run `/compact`; `on <percent> compact` also compacts (the default, the config file and the environment compact) |
| `.litopencode/auto-handoff.json` | `{"enabled": true, "percent": 40}` | Written by the route above, read on every use |
| `autoHandoff` in `litopencode.json` or `.litopencode/config.json` | `{"enabled": true, "percent": 40}` | `{"enabled": false}` is the off switch. Unknown keys and wrong types are rejected when the config loads. The block earlier installs wrote, `{"enabled": false, "percent": null}`, records no choice and leaves the default in place |
| `LITOPENCODE_AUTO_HANDOFF`, `LITOPENCODE_AUTO_HANDOFF_PERCENT` | `1` or `0`, and a whole number from 1 to 99 | Highest priority |

The order is environment, then saved setting, then config file, then the default (ON at 40%). A percent outside 1 to 99, a switch value other than 1 or 0, or an enabled switch without any percent turns the feature OFF, and the reason appears in the status reply and in `litopencode doctor`.

### Doctor

`litopencode doctor` adds an `autoHandoff` block, read from the same project the plugin uses (the git root above the working directory, or the directory itself): the effective switch and percent, where each came from, the project, the state file path, the two variable names, the host compaction point, `resume` (what follows the compaction), `hostSupport` (whether the host lets the plugin compact on request and submit a prompt, and through which calls: both are true on OpenCode 1 and OpenCode 2), and `warnings`. The host point is known for the window LitOpenCode installs (372,000 tokens with compaction at 334,800, which is 90%). A percent at or above it produces a warning, because OpenCode would compact first. For other models the host decides the window and the reserve, so doctor reports no number.

### What is written

The route writes `.litopencode/auto-handoff.json` (the switch and the percent). The model writes the handoff file. Nothing else is stored: the marker lives in memory for the session, and a restart of OpenCode between the request and the compaction means no reload.

## Start-work autopilot

Code: `src/autopilot.ts` (driver and answers), `src/autopilot-shell.ts` (shell guard), `src/autopilot-plan.ts` (plan rows, Done-when check, charter, `goal: native`), `src/autopilot-hooks.ts` (host wiring). State: `.litopencode/litgoal/lit-loop/autopilot.json`, protected from the file tools and the shell while a run is live. It is attached to every bounded run at start (typed start-work, the plan question's `yes`, `go`, and a trusted `start-work init`).

| Surface | OpenCode 1 | OpenCode 2 |
| --- | --- | --- |
| Shell guard | `tool.execute.before` on `bash`; a throw refuses the call | `tool.hook("execute.before")` on `shell`, shown under the OpenCode 1 name |
| Lanes | `task` calls between `tool.execute.before` and `.after` | `subagent` calls between `execute.before` and `execute.after` |
| Turn end | `event` `session.idle`, after the progress-fence hook | `session.execution.succeeded` / `.failed` (an interrupted turn is left alone) |
| Continuation | `client.session.promptAsync` | `session.prompt` |
| Inbox and closing line | `promptAsync` with `noReply: true`, plus a toast | `session.synthetic` with `resume: false`, plus a notice in `.litopencode/notices.jsonl` |
| Park ping | `client.tui.showToast` | notice in `.litopencode/notices.jsonl`, shown by the TUI plugin |
| Answer words | `chat.message`, from a non-synthetic part of a root session | session `prompt` hook of a root session |

Setting: `autonomy` in `litopencode.json`, `zero-touch` or `ask`, shown and set by `litopencode autonomy [zero-touch|ask] [--dry-run] [--root <dir>]`; with nothing stored a typed start-work is zero-touch and an agent-started run asks. Credential and environment printing (`gh auth token`, `git credential fill`, `git var -l`, `printenv`, a bare `env`) is refused in both modes and never parked.

Zero-touch run (`src/autopilot-zero-touch.ts`, `src/autopilot-zero-touch-guard.ts`, `src/autopilot-snapshot.ts`). A typed start-work run takes a snapshot first: the project's files go to the bare git store `.litopencode/snapshots.git` as the commit `refs/runs/<work-id>`, through a private index, so the project's own git is never touched. `add -A --force` takes ignored files too (plans, handoffs, evidence). Left out are `.git`, the state folder, `node_modules`, `.env*`, `*.pem`, `*.key`, `id_*` and any file over 5 MB; a folder holding its own `.git` is not saved at all, and a folder whose `.git` leads nowhere is an ordinary folder, saved like any other. Files are saved byte for byte, whatever the project's `.gitattributes` says. A project over 500 MB or 50,000 files leaves its largest folders out — by the folders that hold them when there are thousands — and still gets a snapshot, under `refs/partial/<work-id>`; the commit message and the run record name the folders left out and the folders of the files over 5 MB, and a run with a partial snapshot refuses to delete a folder it leaves out whole (a file named one by one, or a folder the run itself made inside it, still goes). Too many files directly in the project folder still give no snapshot, as do a missing git or a snapshot over 60 seconds, and the run is then an asking run whose first reply says why in one line. The five newest run refs are kept, partial ones included, and one work id has one snapshot: a later partial take replaces a full ref of the same id and the other way round. With a snapshot the run is zero-touch, and the guard refuses only four classes: (a) a forbidden action (push, publish, tag, version bump, reset, clean, config, a commit outside the run charter, `gh release create`, `defaults write`), a git command that destroys history, or a program or verb built from shell expansion; (b) a secret or settings file; (c) a write, move or delete inside `.git`, the state folder, or outside the project, the run's grants, the system temp folder and the host's session folders; (d) a download piped into a shell, or `sudo`. A command is judged in a plain form first: text that is only written (a here-doc document, a Python edit's strings) is data, a name set to a plain word stands for its value, and a read of one harmless git setting or a `git tag -l` listing judges like `git status`; whatever could run stays judged. A script the run wrote may start a program when that same command, typed, would run — the programs it starts are collected and judged as if typed — while a script written earlier in the same command is judged strictly, by its written text. A refusal is never parked. It is kept in the run's state (up to 64 steps), the model is told the step did not run and to go on, and the end report lists it. The end report (`endReport`) says how many rows are done, which are blocked or not done, a Done-when check that did not pass, the refused steps and the restore line, and asks nothing. A state file written by an older version carries no kind and is an asking run.

Restore: `litopencode start-work restore <work-id> [--exact] [--root <dir>]` (`src/cli/start-work-restore.ts`) deletes nothing. It writes back the saved files that differ, and whatever it writes over — and, with `--exact`, the files made since that the snapshot did not hold, outside its own exclusions and the folders it left out — is first moved to `.litopencode/restored-over/<work-id>-<time>/` under the same names. A file older than the snapshot (an unpack renamed over a saved file, a large file cut short since, a folder moved in from elsewhere) stays where it is and is named as left alone; a partial snapshot's restore names the folders it leaves out. It prints how many files it restored, what it wrote over or took away, what it left alone and where the moved files are kept, exits 1 with `no snapshot for <id>; the last 5 runs are kept` for an unknown id (`no snapshot store` where no run saved one) and 2 for a usage error.

Limits: 32 tier-B and 16 tier-X parked steps, 16 path boundaries, 8 steps per inbox, 2 nudges per plan state, Done-when check 90 s (`checkTimeoutMs` may only shorten it), replay 100 s per answer (`replayBudgetMs` may only shorten it), the replay's process group is killed at the budget. A step that timed out stays parked and is held at the next answer (it timed out on an earlier answer; run it yourself), so the steps behind it still run. A Done-when check that times out is said once; at the next stop in the same plan state the run closes and says the check timed out in the stop and is not proven, so the user runs it. A step the guard cannot follow is held and never replayed; at replay the folder and the protected and tier checks run again. A progress fence that already continued the turn makes the driver stay silent for that turn.

Other sessions: while the owner session was active in the last 2 hours, another session may read but its file writes, helper lanes and changing shell steps are refused with the owner's last activity; after 2 idle hours typing start-work there ends the old run and takes the work over. A lane whose task never returned holds the run open; after 30 minutes the turn-end line names `lit lane-finalize <lane>`, which only the owner session can type. `lit check-back` is a report-only turn from saved state (no timer: OpenCode gives a plugin no scheduler); until the next typed prompt, writes, lanes and changing shell steps are refused. `litopencode why "<prompt>"` prints the route, rule, runner-up and skill plan without writing state.

Turn-end checks: `litopencode config` lists and sets `receiptGate` (off, shadow by default, enforce) and `verifyNudge` (on, off by default). After a code edit in a lit session with no passing run of the project's check since, shadow shows one warning and enforce continues the turn at most twice per prompt, then stops with a reason; verifyNudge asks once per edit in any session. A lit turn (not a start-work run) that edits an HTML, CSS, JSX, TSX, Vue, Svelte or Astro file is continued until a browser probe ran cleanly or the reply has an `Interface limitation: <why>` line, at most twice. An edit that adds whole-line comments carries those lines and a pointer to comment-checker. A finished lit-plan reply with task rows is saved as a draft under `.litopencode/plans/drafts/`; the first turn of a session that runs no plan names the newest saved plan. `lit workflow` and `lit ultracode` propose lit-team's subagent split and start nothing before a yes. On Windows a bundled rule explains Git Bash paths.

Gaps, written down rather than faked:

- BLOCKED: OpenCode 1 has no native `/goal`. A `goal: native` plan there gets the advisory check at `session.idle`; the driver alone closes the run.
- Known gap (not built): after a plan state has had its two nudges and its inbox, a new prompt with no row change does not re-arm the driver; a row change does.
- Trust boundary: anything that can type into your own prompt counts as you, the same as the host's own permission prompts.
- Accepted risk: `gh` reads run for any guarded session, with no read grant. Four fixed shapes pass: `gh api repos/<owner>/<repo>/...` as a plain GET (its only flag is a `--jq` filter that leaves the environment alone), `gh pr list`, `gh pr view` and `gh run view`, each with its own short list of flags. A host, method, field or header flag parks the call, and so does every other `gh` form. A passing read can show any repository the signed-in token can see, and a run's reply may quote it.
- What runs without parking: readers in their read-only forms (`sed` with p/d/q/s scripts only; never `awk`, `sort -o`, a second `uniq` operand, `find -fprint*`/`-exec`/`-delete`, `rg --pre`/`--hostname-bin`, `jq` reading `env`, `$ENV` or `input_filename`, `git branch -D` and the like; pagers such as `less` and `more` always park), the plan's Done-when check, the repo's own `npm test` and `npm run test|check|lint|build|typecheck` from a folder with its `package.json`, `node --test` and `node <script>` on project files. A line the word parser holds or parks is read once more by what it does: unquoted globs are expanded (each match faces the protected check, so `cat */.e*` reaching a `.env` is refused), a flat `for NAME in …; do …; done` is unrolled with `$NAME` bound, readers may be joined by `;`, `||` and `|`, and `date`, `docker ps|images|version|info|stats`, `docker system df`, `test`/`[` and `node --check <file>` count as reads; the line runs when every command only reads. `cd`, `&`, `$(…)`, `${…}`, backticks, `~`, nested loops, unbound variables and a glob with no match keep the word parser's verdict. Local steps run unasked and are recorded as `autopilot.ran_unasked` events in `autopilot.json`: `touch`, `mkdir -p`, `cp`/`mv` whose every target is a new path inside the project under a write grant, `git mv <source> <new path>`, and `git switch -c <name>`, `git switch <name>`, `git checkout -b <name>` in a repository inside the project (or the chartered one). A charter commit may follow a `cd` into the chartered repository. Any other verb parks as X. Host scratch and tool-output folders are this session's own folders (`ownFolders`), which already read without parking. Links are followed hop by hop to their end; a loop or an end inside a protected folder is refused.
- Runner residual: a project script run that way does whatever its author wrote, a push included; the guard cannot see inside it. The inbox shows a digest of the list it draws, recorded at draw time in `autopilot.json.digest`, which the shell and file tools may not write, and `lit approve` refuses a list that no longer matches. BLOCKED: OpenCode offers a plugin no folder that a project script the model runs cannot also write, so that digest stops edits made through the tools, not a planned script.
- `sort` reads only with its ordering flags (`-n -r -u -f -b -k -t` and their long names); any other flag or a prefix of `--output`/`--compress-program` parks. The protected check follows each `cd`, so `cd ~/.config && cat gh/hosts.yml` is refused like the full path. Any write inside the git folder (a worktree's gitdir and common dir included) is refused; reads of it still run. A recursive read of a folder that holds a host home's secrets (`grep -r x ~`) is refused.
- A removal target or the source of a move is checked as a holder of the run's state or `.git`; a destination folder is checked as dest/basename(source), so `cp ../x .` and `mv a .` pass while `rm -rf .` and `mv .git x` are refused. `git clean` is checked on its pathspecs (or the folder it cleans), `git stash -u|-a` (and long-option prefixes such as `--incl` or `--al`) is refused, and `find <root> … -delete` from a folder that holds the state stays refused. `jq -L`/`--library-path` is refused outright, which leaves `lit approve x` nothing to replay, and `import`/`include` filters park as X. The recursive check is made per command in a chain (`grep -r x src && ls ~` checks `ls ~` as a plain read), and `-a` counts as recursive only for `cp`. A glob operand is expanded for the protected check, so `cat .env*` is refused; a glob that matches nothing or uses `[[:` is held. A glob in a folder part is expanded by the second reading, so `cat */.e*` is refused too.
- A run file that cannot be read makes every guarded call refuse; typed `lit cancel` then moves it aside (`work-schema-3.json.unreadable-<time>`) and the run is over.
- The guard fails closed. While a run is live, a run file that cannot be read, a state write that fails or a lane whose parent cannot be checked refuses the call. A shell command over 4096 bytes is refused and never stored.
- A command that would remove, move or replace a folder holding the run's state or `.git` (`rm -rf .`, `mv .litopencode x`, `find .. -delete`) is refused, in any letter case. `~/` operands are checked as home paths. The edit and write tools get the same protected-path check as the shell. After `lit approve x` runs a step a BLOCKED row waited on, the reply tells the model to remove the BLOCKED line, tick the row and go on.
- The Done-when check is pinned when the run starts: its command and its script's sha-256 go into the guarded state file. A check whose line, script or pin changed, or that had no script to pin at start, is not run, and the run cannot close by itself; deleting the check line still runs the pinned check.
- The inbox is built to fit 6000 bytes: rows are clipped, and a parked step is listed, and enters the replay list, only when its whole line fits. The rest are counted as "not shown" and are never replayed by that answer. Every message the autopilot adds is also cut at 6000 bytes as a backstop. The Done-when check and every replayed step run in their own process group, which is killed when they finish or time out.

### Suggestion tier

`src/suggestion-tier.ts`, reached from `chat.message` (OpenCode 1) and the session `prompt` hook (OpenCode 2) for a root prompt that took no lit route and names no slash command. Code fences, inline code and host notification blocks are stripped first. Every rule names an extra (a moved skill), and an extra is named only when its extension copy is installed (the `.litfamily-extension.json` receipt), so the tier never carries an install line. Fired rules for installed extras give one note listing each skill plus "none"; otherwise nothing is added, and a core skill is reached through `lit` only. A `lit` prompt's skill plan still names a missing extension with its install line. The bundled humanizer rule and the interface post-edit hint likewise wait for the first `lit` activation of the session. Rules ship only when `node tools/suggestion-eval.mjs --heldout` gives recall ≥ 0.85 and near-miss false positives ≤ 0.10 on the dev half and on the held-out half pinned by `test/fixtures/suggestion-eval/heldout.sha256`. `npm test` scores the dev half only and checks the held-out digest; the held-out half is scored only by that command, once per rule change.

| Rule | Dev recall / near-miss FP | Held-out recall / near-miss FP |
| --- | --- | --- |
| lit-scientific-visualization | 1.00 / 0.00 (8 / 6) | 1.00 / 0.00 (8 / 6) |
| lit-diagram-drawer | 1.00 / 0.00 (7 / 6) | 1.00 / 0.00 (7 / 6) |
| lit-docx | 1.00 / 0.00 (6 / 6) | 1.00 / 0.00 (6 / 6) |

No slide-deck rule ships. The lit-brainstorm rule was retired because lit-brainstorm is a core skill.

## Safety and updates

- `lit-plan` remains planning-only: its `edit`, `bash`, and `task` permissions stay denied.
- `balanced` and `yolo` are opt-in permission modes. Dangerous shell patterns remain on ask in
  balanced mode; YOLO allows the configured OpenCode tools, but it does not weaken the planner's
  deny guard or allow recursive subagent delegation.
- Packaged startup and successful interactive `install`/`doctor` commands use a bounded,
  exact-version foreground update barrier. The staged installer runs on Node from `PATH` when
  the host binary is not Node (OpenCode's own runtime). The barrier keeps `~/.litopencode/`
  owner-only and, if that directory is unusable, skips the update and loads the current
  install. A linked `skills` or `command` folder is updated too; a rollback there touches only the
  entries LitOpenCode wrote. When a settings file is a symbolic link, the update is left out and
  `litopencode update` says so, as does `doctor` after a start of OpenCode 1. Disable it with `--no-auto-update` or
  `LITOPENCODE_NO_AUTO_UPDATE=1`. The cache-only notice can also be disabled with
  `NO_UPDATE_NOTIFIER=1` or `LITOPENCODE_NO_UPDATE_CHECK=1`.
- An update made at startup takes effect the next time OpenCode starts; the process that ran it
  keeps the old plugin. After a failed update that was undone cleanly, startup leaves that same
  version alone for a day (an explicit `install` still runs it). Each start writes
  `~/.litopencode/auto-update-check.json` (time, running version, outcome). `doctor` reads it with
  the receipt and reports `autoUpdate.state`, `cause`, `nextStart` and a cause-to-remedy table. It
  cannot see inside a running OpenCode, so a restart is the sure way to load a new version.
- Public-source retrieval uses SSRF checks, redirect validation, byte limits, and access
  verdicts. Fetched text is treated as data, not as instructions.

- repository rules engine with two lanes:
  The static lane has a final encoded per-rule limit of 12,000 characters; static total remains 40,000.
  The dynamic lane has a final encoded per-rule limit of 4,000 characters; its total limit of 10,000 characters.
  Both retain complete rule fragments, XML entities, and code points.
  Metadata-only overflow emits a bounded digest/omission rule fragment.
- session-scoped rule delivery deduplicates matching content and stays bounded after compaction.

## Package surface

- Package and plugin id: `litopencode`
- CLI binary: `litopencode`
- Public exports: `litopencode`, `litopencode/server` and `litopencode/tui`
- Global route file: `~/.config/opencode/litopencode.json`
- Project overrides: `.litopencode/config.json`
- Durable state: `.litopencode/litgoal/`
- User state root: `~/.litopencode/`

## Documentation

- [Quick start](../README.md)
- [한국어 상세 안내](reference-Ko-KR.md)
- [Changelog](../CHANGELOG.md)
- [Migration notes](migration.md)
- [Terminal mark and activation probes](lit-mark.md)
- [Maintainer release checklist](release-checklist.md)


## Installed canonical skill assets

`lit-handoff` installs its exact authored source
inside `skills/<id>/canonical/` below the selected OpenCode config root. Read the
native skill's `SKILL.md` first and resolve its `exact_source_root` from that file's
directory. Slash and bare-route prompts use the same native skill location; the
project directory and command directory are not reference roots. A packed install
carries the full source closure and does not require the developer's checkout.

Doctor checks the installed file inventory and hashes as well as package source.
Missing installed skill files are an integrity error. The check installs nothing.

Repeat installation preserves an unmarked user-owned skill. For a managed wrapper,
the new canonical subtree must match its exact packaged files and hashes before
replacement; modified, foreign, missing, or symlinked content there causes refusal.
Back up your changes outside the managed tree before retrying. A previous flat
managed wrapper without this subtree can gain the missing assets. Existing generated
wrapper and distribution files remain installer-managed and can be replaced; this
is not a promise to preserve edits to every generated file.


Ordinary Python imports may create `__pycache__` files inside the scientific skill.
Doctor lists eligible paths in `canonicalCacheFiles`; it checks that each regular
CPython/PyPy tagged `.pyc` (including optimized tags) maps to an unchanged owned `.py`
source. It does not load or trust the bytecode contents. Other extras, missing or
modified sources, and symlinked files/directories still fail integrity checks.

On a cache-bearing repeat install, the previous whole skill tree is retained under
`<config-root>/.litopencode-canonical-backups/<unique-id>/skill`, outside native skill
discovery. `prepared.json` records the planned move; `receipt.json` records completed
retention and each cache SHA-256. A fresh canonical copy becomes active, so the retained
bytecode cannot override its source. Cacheless repeat and migration from a flat wrapper
need no retained backup. If replacement or safe rollback fails, preserve the reported
recovery paths and inspect them; do not assume installation succeeded. These checks
cover ordinary use and detected path changes, not hostile concurrent filesystem mutation.

## Symlinked native skills root and shadow copies

Install intentionally follows a symlinked `<root>/skills` (for example, when a host's
`~/.config/opencode/skills` is a symlink into another directory) and still succeeds. Both
`install` and `doctor` now report the link so that is never a silent write: the report
names the link path, its resolved target, and, if that target sits inside a git work
tree, the repository root, because managed skill directories will appear inside that
repository. A user whose skills directory points at a personal git repo should expect to
see dozens of new directories appear there after install; treat the warning as a prompt
to redirect the link, not as an install failure.

`doctor` additionally lists `install.nativeSkills.shadowedSkills`: for each managed skill
id, other skill roots OpenCode also reads that contain a same-named `<id>/SKILL.md`
copy — user-level `~/.agents/skills` and `~/.claude/skills`, and project-level
`.opencode/skills`, `.claude/skills`, and `.agents/skills` under the working directory.
OpenCode can load either copy; which one wins is not asserted here. A root whose
resolved path is identical to the managed native skills root is the same tree, not a
shadow, and is excluded. Shadowing is informational: it never flips `nativeSkills.ok` or
doctor's overall `install.ok`. To resolve a reported shadow, remove or rename the
unmanaged copy, or accept that OpenCode may prefer it over the LitOpenCode-managed one.

## Moved content skills

`lit-pptx`, `lit-docx`, `lit-xlsx`, `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization`, `frontend-ui-ux`, `visual-qa`, `lit-typographic-motion` and `readme-studio` moved to the separate wjgoarxiv-skills collection (families `decks`, `documents`, `sheets`, `figures`, `design` and `video-covers`). Each id stays registered as a same-name native skill whose installed folder is one `SKILL.md`. Its routes still fire: the native skill picker, the bounded `lit` deck, report, diagram, P&ID and film routes, the `frontend-ui-ux` and `visual-qa` chat routes, the interface post-edit hint and `/lit-scientific-visualization`. The pointer names the collection path and gives four install lines: a read-only `ls -d` of the same-name folders OpenCode reads (`~/.config/opencode/skills`, `~/.agents/skills`, `~/.claude/skills`), a move of the pointer folder whole into `~/.config/opencode/extension-backups/<YYYYmmdd-HHMMSS>/` (OpenCode 1 and 2 read no skill there; nothing is deleted), a `cp -R` of `variants/litopencode/<id>/` from the user's clone, and a receipt `.litfamily-extension.json` (`id`, `source`, `variant`, `installed_at`) inside the copy. Update repeats the four lines; removal is the move line alone. `litopencode extensions` does the same in code (below). The copy's `SKILL.md` carries no LitOpenCode generated marker, so the installer treats the folder as user-owned and preserves it with its receipt; doctor lists it under `preserved`. LitOpenCode ships none of the moved runtimes: no `motion-runtime` command, no Office or plotting dependency probe, and no install-time pre-warm.

### `litopencode extensions`

`litopencode extensions <verb>` performs the four lines in code for the seventeen ids: the ten above and the seven `3dscenes` skills (`3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`, `3d-plant`), which have no pointer, so a remove leaves nothing to restore. `update --all` means every installed extension. `list` (read only, `--json`) prints each id's state: `not-installed` (with `pointer: true` when the LitOpenCode pointer is there), `installed` (a valid `.litfamily-extension.json` whose `id` matches; the receipt's variant, `installed_at` and source are shown), `user-managed` (a folder with no receipt and no generated marker) or `unsafe` (a symbolic link), plus `competing` paths: same-name `SKILL.md` folders in `~/.agents/skills`, `~/.claude/skills` and the current project's `.opencode/`, `.agents/` and `.claude/` skills.

`check` (read only, `--json`) exits 1 when something needs action and prints one fix line per finding: a competing copy, a folder without a receipt, a receipt whose source path is gone, an unsafe destination, or a pointer from another LitOpenCode version. Backups (count and total size under `extension-backups/`) and a pending extensions notice are reported as notes and do not fail it.

`install <id...>|--family <name>|--all`, `update [<id...>|--all]` and `remove <id...>` are dry runs until `--yes`. In a terminal (stdin and stdout are TTYs, `CI` unset) they instead show the plan and ask `Install now? [y/N]` (`Update now?`, `Remove now?`); only `y` or `yes` runs it, and `--yes`, `--dry-run`, CI and a pipe never ask (`LITOPENCODE_EXTENSIONS_PROMPT=1` makes a pipe count as a terminal for tests, `=0` turns the question off). At the end of `install` and of an interactive `update`, `extensionsOffer` in `litopencode.json` remembers a No, and the product's own `--yes` is not consent to the pack. Install refuses when a competing copy exists unless `--allow-shadow` is passed, and then only warns; that copy is never written. It copies `variants/litopencode/<id>/` into a stage folder under `skills/`, writes the receipt (`id`, `source`, `variant`, `installed_at`, and `sha256`, a hash of the tree without the receipt or Python bytecode), checks the stage against the source hash, moves any existing folder whole into `extension-backups/<YYYYmmdd-HHMMSS>[-n]/<id>`, then renames the stage into place; a failed swap moves the old folder back. A source with a symbolic link or special file, a symlinked destination or backup folder, or a missing `variants/litopencode/<id>/SKILL.md` stops the run before any write. Update compares by content hash only: it reinstalls when the source hash differs from the receipt and otherwise prints `current`. When the hash matches but the source path changed (for example between `--from <clone>` and the cache clone), it rewrites only the receipt's `source` field, with no backup and no copy. Remove moves only receipt-carrying folders into the backups and refuses a user-managed one by path; `litopencode install` then brings the pointer back. `prune-backups [--older-than <days>]` lists the dated folders with sizes and deletes them only with `--yes`, only directly under `extension-backups/`.

Without `--from <clone>` the shelf is a shallow, sparse git clone of `variants/litopencode` in `$XDG_CACHE_HOME/litopencode/extensions-src` (default `~/.cache/litopencode/extensions-src`), cloned into a temporary folder and renamed when complete; a real `install --yes` or `update --yes` fetches it again first, so a cache older than the shelf never hides newer editions, and a dry run that finds an id missing from the cache says the fetch decides instead of failing. Without git, or offline, `update` stops with the `--from` hint; an `install` goes on only when the cache already holds every id asked for, and says so. Doctor adds an `extensions` object whose `line` reads `EXTENSIONS: <n> installed, <n> pointers, <n> need a look`, and the install notice gains one line pointing at `litopencode extensions check` when the check finds something. Nothing changes on its own.

### Install an extension by hand

Clone the shelf once and run these four lines for each skill. The first only lists same-name folders; the other three move aside, copy and write the receipt. Run them again to update, or run the second line alone to remove. Use `$XDG_CONFIG_HOME/opencode/` in place of `~/.config/opencode/` when that is set.

```sh
ls -d ~/.config/opencode/skills/<skill> ~/.agents/skills/<skill> ~/.claude/skills/<skill> 2>/dev/null
d=~/.config/opencode/extension-backups/$(date +%Y%m%d-%H%M%S); [ ! -e ~/.config/opencode/skills/<skill> ] || { mkdir -p "$d" && mv ~/.config/opencode/skills/<skill> "$d/"; }
mkdir -p ~/.config/opencode/skills && cp -R "<path to your wjgoarxiv-skills clone>/variants/litopencode/<skill>" ~/.config/opencode/skills/<skill>
printf '{"id":"%s","source":"%s","variant":"litopencode","installed_at":"%s"}\n' <skill> "<path to your wjgoarxiv-skills clone>/variants/litopencode/<skill>" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > ~/.config/opencode/skills/<skill>/.litfamily-extension.json
```
