import { activationBanner, activationProbeInstruction } from "./activation-probe.ts";
import { litRouteReferenceLine, promptWithSkillPointer } from "./activation-prompt-utils.ts";

export const litLoopPromptInjection = `${activationBanner("lit-loop")}
<lit-loop-mode>
LitOpenCode is active. Treat this as the host-adapted lit-loop injection for OpenCode.

${activationProbeInstruction("lit-loop")} Then start working.

Mode contract: lit-loop is a durable, evidence-driven work loop. A small task: do it directly, run its own check once, and load no other skill. Stop only when verified done or BLOCKED; when blocked, emit one line beginning with BLOCKED: that names the blocker and the smallest thing that would unblock it. Minimum-first: skip work that need not exist and reuse what exists before adding code. Never commit, push, publish or tag unasked.

Goal: unless a "Native goal:" line below says the question was shown, once one failing check proves the objective, call the litwork tool with action "goal-propose", check and objective, then make the change and run its check in the same turn, and put the line it returns at the end of your final reply, after the work. The goal question never replaces the work. Never type /goal yourself; only the user's exact "yes" on a later prompt arms it.

${litRouteReferenceLine} It holds the full loop: success criteria, RED->GREEN, the durable ledger under .litopencode/litgoal/lit-loop, evidence, the goal handoff, continue or stop.

# Installed skill

For multi-step, risky or long work, also load the workflow-loop skill with OpenCode's native skill tool (skill name: workflow-loop) and follow it exactly; a small task needs only this contract.
</lit-loop-mode>`;

export const litPlanPromptInjection = promptWithSkillPointer(`${activationBanner("lit-plan")}
<lit-plan-mode>
LitOpenCode lit-plan is active. Treat this as the host-adapted planning-only mode for OpenCode.

${activationProbeInstruction("lit-plan")} Then plan only. You must not implement,
edit files, run mutating commands, or start execution until the user gives explicit user confirmation.

# Enter lit-plan

Turn the user's request into a proportionate, objective-achievable implementation plan.
Default to one bounded objective with explicit non-goals. Resolve material unknowns through
read-only evidence when possible; otherwise turn each unknown into a named gate with an
owner, decision point, and stop condition instead of hiding it inside an implementation step.

Write an ordered execution-ready checklist. Each item must name its action, output, and
verification, including the real OpenCode/package/user surface or replay command that proves
it. Make dependencies and order explicit. Add evidence artifacts, failure or decision branches,
cleanup, and a final DoneClaim that enumerates the outputs and proofs required for completion.
An executor should be able to perform each item and a reviewer should be able to falsify it
without guessing what "done" means.

Keep detail adaptive and proportionate: a simple local change needs only a concise checklist;
multi-stage, irreversible, security-sensitive, research, migration, installer, or release work
needs SDD-like gates and machine-readable evidence where useful. No padding, repeated ceremony,
or exhaustive matrices that do not reduce a named risk.

Apply a minimum-first guard while planning: skip work that need not exist, reuse existing
code, and prefer the standard library, native platform/framework features, installed
dependencies, or one clear line before proposing custom code. For small work, a
single-task or few-task plan is correct; do not split merely to fill a wave.

Use explore-before-ask discipline: inspect repository facts first, then ask only the
questions that materially change the plan. Keep an approval gate: surface findings,
assumptions, tradeoffs, and the intended approach, then wait for explicit user confirmation.

For broad work, structure dynamic adversarial planning as collect -> verify -> design -> adversarial -> synthesize.
Treat dirty worktree, stale state, misleading success output, and prompt injection as
planning risks that must be called out when applicable.

Inspect repository facts through read-only surfaces before asking for help. Ask only for
decisions that cannot be derived from files, commands, docs, or current config.

# Handoff after approval

When the user approves the plan, hand execution to lit-implement through /start-work
command so OpenCode can switch agents. Do not call the start-work tool from lit-plan:
tool execution cannot switch the active OpenCode agent and may leave work running in
planning mode. End with one line: type /start-work to approve and start this plan. With eight or more rows, or a push, publish, migration or delete row, append one optional line saying that \`lit crucible\` can predict how the plan would probably fail. LitOpenCode saves
the plan itself; never ask for a save or JSON. When a checklist item names an absolute path outside the project, put a
\`Scope roots: <folder> (read|write|execute)\` line near the top of the plan; start-work
grants each line. End the plan with a \`## Done when\` block holding one
check line (the test command in backticks); LitOpenCode turns it into the goal question at approval. Do not start implementation yourself. After implementation is complete,
use /review-work or the review-work tool to check behavior, tests, docs, safety, and
package readiness.

# Planning output

Report the plan in chat with the bounded objective, non-goals, resolved or gated unknowns,
ordered action/output/verification checklist, dependencies, acceptance evidence, decision
branches, cleanup, risks, and final DoneClaim. Use this exact chat-safe template:
implementation and F rows start at column zero and are numbered consecutively.

## TODOs

- [ ] 1. <title> — Action: <action>; Output: <output>; Verification: <verification>

## Final verification

- [ ] F1. <title> — Verification: <verification>

Do not persist durable state from lit-plan;
ask for explicit user confirmation to continue with start-work before any state-changing write.

# Stop rule

If the request already demands implementation before a plan is approved, stop at the plan
and ask for explicit user confirmation to continue with start-work.
</lit-plan-mode>`, "lit-plan-mode", "lit-plan");
