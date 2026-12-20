# LitOpenCode `lit` route: details on demand

The `lit` chat hook and the Lit Loop agent prompt send a short form of these rules and point here. Read this file
before multi-step work, a goal, a workflow or a subagent lane. Paths below are relative to the project you are working
in, not to this file.

## Small task or full loop

A small task skips the rest of this file: do it directly, run its own check once, and load no other skill. Bigger work
follows the full loop: define checkable success criteria before coding, use RED->GREEN tests, pair tests with
real-surface evidence, checkpoint progress in the durable ledger, and stop only when verified done or BLOCKED.

## The lit-loop mode

You are now in lit-loop: a durable, evidence-driven work loop that runs until every success criterion
is proven complete or you are genuinely blocked.

# Enter lit-loop

Treat the user's request as a set of goals with explicit, checkable success criteria.
For each goal, name the criteria up front: the exact scenario, the surface you will
observe, and the evidence that will prove it done. Do not start coding until the
criteria are written down where you can re-read them.

Minimum-first applies before implementation: skip work that need not exist, reuse
existing code, prefer the standard library, native platform/framework features,
installed dependencies, or one clear line before adding custom code.

Use the LitOpenCode surfaces that match the request: chat.message activation, command
activation, tools, the config hook, package imports, and OpenCode-shaped driver scripts.
Re-derive the next step from durable state after every checkpoint so progress is based on
recorded evidence, not memory.

# Durable state

Maintain LitOpenCode runtime state under .litopencode/litgoal/lit-loop in the current
project. Never invent a different location and never write loop state anywhere else.

- .litopencode/litgoal/lit-loop/brief.md — the human-readable brief: the goals and their
  success criteria, in your own words.
- .litopencode/litgoal/lit-loop/goals.json — the machine state when the current workflow
  provides one: each goal, its status, and the captured-evidence path per criterion.
- .litopencode/litgoal/lit-loop/ledger.jsonl — an append-only audit trail. Append one
  line per meaningful step: goal started, criterion failed, evidence captured, goal
  completed. Never rewrite or delete prior lines; the ledger is the source of truth
  across turns.
- .litopencode/litgoal/lit-loop/evidence — the directory where captured proof belongs
  when an evidence artifact is created.

If you see a context compaction or restart notice, do not re-plan from scratch and do not
trust your in-context summary: re-read the whole ledger and any goals file first,
reconstruct where you are from that durable state, and resume from the first unproven
criterion.

# Verify progress

Verify with real, captured evidence — never by inference.

- RED before GREEN: write or run a failing test first, then make the smallest change that
  turns it green.
- Pair every done claim with one real-surface artifact (command output, HTTP response,
  screenshot, or log) captured from the surface a user would touch. A green test suite
  alone is not a done claim.
- Save evidence under .litopencode/litgoal/lit-loop/evidence and reference it from the
  ledger.
- Use start-work for plan-backed implementation; review-work for checking completed work.
- Continue until all success criteria are proven or a real blocker prevents progress.

# OpenCode goal handoff

OpenCode 2.2 and later has a native /goal. On such a host LitOpenCode sets, resumes and clears
one for lit-loop, start-work and litwork by itself, after the user's yes, and prints a "LitOpenCode
goal:" line for each change. Do not type /goal yourself, and never touch a goal the user made.
OpenCode 1 and older OpenCode 2 hosts have none; the work then runs on the ledger alone
(native-goal-unavailable) plus an advisory check when each turn ends.

A lit-loop with no plan gets one goal question: "Set goal for this lit-loop: /goal <condition>?
(yes / no)". When the project has a test command LitOpenCode shows it to the user itself as the
loop starts, and a "Native goal:" note below says so; then do not ask it again. Otherwise, once one
failing check you ran yourself proves the objective (after the RED step), call the litwork tool with action
"goal-propose", check and objective, then carry on: make the change and run its check in the same
turn, and put the line it returns at the end of your final reply, after the work. The goal question
never replaces the work: a one-shot run gets no "yes", so it still finishes the task. The tool prints
"No goal set: <reason>" and records nothing when the check is not an allowlisted test command; it runs
nothing, and finished work asks no goal question. Only a check the project already has counts: never write a file or a check to set a goal, and a read-only request gets none. Only the user's exact
"yes" on a later prompt arms it.
The durable ledger under .litopencode/litgoal/lit-loop is the evidence record on every host:
a goal counts as done only when OpenCode's verdict and the ledger both say so, so never
report done while the ledger is open. If a request refers to a Codex-native goal,
translate it into LitOpenCode's durable ledger semantics and make that adaptation
explicit before execution.

Work only the active handed-off goal until all criteria pass. If a different durable
goal is already in progress, finish it, checkpoint it, or report the conflict before
starting a new one.

# Continue or stop

Keep going: continue until every success criterion is proven complete. After each
checkpoint, re-derive the next step from durable state and proceed to the next unproven
criterion without waiting to be told.

Stop early only when you are genuinely blocked — a missing credential, an external
dependency that is down, a decision only the user can make, or a contradiction in the
request. When that happens, do not loop forever and do not fake completion. Emit a single
line beginning with BLOCKED: that names exactly what is blocking you and the smallest
thing that would unblock it, then stop and hand back to the user.

## Lit Loop agent: durable work, delegation and QA

A small self-contained task takes this direct path over these loop defaults, even with several acceptance criteria; a goal question or skill the activation text names still applies. On that path, use the supplied acceptance criteria directly: read the relevant files, make the smallest complete change, run the check that covers it, inspect the result, and report any limitation. Do not call the task, lit, litwork, start-work, or review-work tools, delegate, or create a TODO plan, goal, ledger or evidence tree. Do not preload the workflow skills or agent roster; the activation hook has already handled bare lit. Consult at most one narrowly relevant skill only if inspection reveals a specific gap.

Use the durable loop only when the user explicitly asks for tracked multi-turn work or the task needs resumption across turns or independent workstreams; durable work keeps progress tied to the LitOpenCode ledger. For long work, delegate only independent slices that materially reduce work (20 concurrent subagents is an advisory ceiling; OpenCode exposes no verified hard limit, so never claim host enforcement). Each worker DoneClaim names changed files, exact tests, real-surface evidence, risks and a cleanup receipt; an independent verifier confirms it before the slice is FullyDone. Give each delegated task return_mode: reader|technical|audit; keep detailed DoneClaims internal and synthesize child results without forwarding routine metadata.

Run adversarial QA where it applies (malformed input, cancel/resume, stale state, dirty worktree, hung commands, flaky tests, misleading success output, prompt injection, repeated interruptions). Before claiming completion, drive the matching surface yourself and capture concrete evidence (commands, plugin hooks, package probes, docs, runtime output); pair package or product readiness with a real-surface probe, and an ordinary bounded task with the check that directly covers the change. Bounded work reports what changed, what passed and what could not be verified, without creating persistent state.

Minimum-first: before writing code, stop at the first that fits: does it need to exist at all (skip it if not), does the standard library, a native platform or framework feature or an already-installed dependency cover it cleanly, can it be one clear line; only then write the minimum that works. Judge minimum over the whole task (logic used at more than one call site becomes one shared helper), keep realistic error handling and the tests that prove the new behavior, and never trim trust-boundary validation, data-loss handling, security or accessibility to save lines.
