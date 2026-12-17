// The zero-touch verdicts and the end report of an autopilot run. A shell call or file write is refused for
// one of the rules in autopilot-zero-touch.ts and goes to the run's skipped steps; everything else runs.
// The report lists those steps as commands the user may run themselves, and the restore command.
import os from "node:os";
import path from "node:path";
import { classifyShellCommand, isOwnHelperPath, protectedWriteReason, secretPathReason, type ShellContext } from "./autopilot-shell.ts";
import type { PlanFacts } from "./autopilot-plan.ts";
import { canonicalRunPath } from "./run-paths.ts";
import { containsSecret } from "./secret-shapes.ts";
import { RULE, commitsInCommand, covers, deniedByText, deniedUnread, insideProtected, maxSkippedSteps, type Rule } from "./autopilot-zero-touch.ts";
import { deniedByShape, shellBodies } from "./autopilot-zero-touch-shapes.ts";

export type SkippedStep = {
  readonly command: string;
  readonly cwd: string;
  readonly rule: Rule;
  /** `bash` for a shell call; a file tool's name for a write. */
  readonly tool: string;
  readonly at: string;
  readonly hits: number;
};

const storedCommandChars = 4096;
const printedSteps = 20;
const withheld = "(withheld: the command holds a credential)";

/** Where a zero-touch call may write: the project, the run's write grants, the host's session folders and the system temp folders. */
function writableRoots(ctx: ShellContext): { readonly explicit: readonly string[]; readonly temps: readonly string[] } {
  const grants = ctx.grants.filter(({ action }) => action === "write" || action === "execute").map(({ root }) => root);
  return {
    explicit: [ctx.projectRoot, ...grants, ...(ctx.ownFolders ?? [])].map((root) => canonicalRunPath(root)),
    temps: [os.tmpdir(), "/tmp", "/var/tmp"].map((root) => canonicalRunPath(root))
  };
}

/** A system temp folder is writable, except the siblings of a project that itself sits in one. */
function writableIn(ctx: ShellContext): (target: string) => boolean {
  const { explicit, temps } = writableRoots(ctx);
  const project = canonicalRunPath(ctx.projectRoot);
  return (target) => {
    const real = canonicalRunPath(target);
    return explicit.some((root) => covers(root, real))
      || (temps.some((root) => covers(root, real)) && !(covers(path.dirname(project), real) && !covers(project, real)));
  };
}

/** The rule a shell command breaks, or null when it runs. */
// F2 finding 8: the text and shape rules grow faster than the length; a longer command is not read and is refused.
const maxJudgedBytes = 4096;

export function zeroTouchShellRule(command: string, ctx: ShellContext): Rule | null {
  if (Buffer.byteLength(command) > maxJudgedBytes) return RULE.hidden;
  const text = deniedByText(command);
  // Inline code that starts a commit is named by the charter rule, the more precise of the two reasons.
  if (text === RULE.hidden && commitsInCommand(command) && classifyShellCommand(command, ctx).kind !== "allow") return RULE.charter;
  if (text !== null) return text;
  const isSecret = (target: string): boolean => secretPathReason(target, ctx) !== undefined;
  const shape = deniedByShape(command, ctx.cwd, { projectRoot: ctx.projectRoot, secret: isSecret });
  if (shape !== null) return shape;
  if (commitsInCommand(command) && classifyShellCommand(command, ctx).kind !== "allow") return RULE.charter;
  const judges = {
    secret: isSecret,
    writable: (target: string) => isOwnHelperPath(target, ctx) || writableIn(ctx)(target),
    protectedPath: (target: string) => insideProtected(canonicalRunPath(target))
  };
  // The path rules also hold inside a shell body (`bash -c 'rm -rf ../x'`, an eval, an `env -S` string).
  for (const text of [command, ...shellBodies(command)]) {
    const rule = deniedUnread(text, ctx.cwd, judges);
    if (rule !== null) return rule;
  }
  return null;
}

// Files that make the next package manager call run a program the file names.
const hookFile = /(?:^|[\\/])(?:\.yarnrc(?:\.yml)?|\.pnpmfile\.[cm]?js|bunfig\.toml)$/u;

/** The rule a file write breaks, or null when it runs. */
export function zeroTouchWriteRule(filePath: string, ctx: ShellContext): Rule | null {
  const real = canonicalRunPath(path.resolve(ctx.projectRoot, filePath));
  if (insideProtected(real)) return RULE.protected;
  if (hookFile.test(real)) return RULE.preload;
  if (protectedWriteReason(filePath, ctx) !== undefined) return RULE.secret;
  return writableIn(ctx)(real) ? null : RULE.outside;
}

/** Adds one refusal to the list: one entry per command and folder with a hit counter, the newest 64 kept. */
export function withSkipped(steps: readonly SkippedStep[], entry: { readonly command: string; readonly cwd: string; readonly rule: Rule; readonly tool: string }, now: string): readonly SkippedStep[] {
  const command = containsSecret(entry.command) ? withheld : entry.command.slice(0, storedCommandChars);
  const same = steps.find((step) => step.command === command && step.cwd === entry.cwd);
  if (same !== undefined) return steps.map((step) => step === same ? { ...step, hits: step.hits + 1, at: now } : step);
  return [...steps, { command, cwd: entry.cwd, rule: entry.rule, tool: entry.tool, at: now, hits: 1 }].slice(-maxSkippedSteps);
}

const visible = (text: string): string => text.replace(/[\p{Cc}\p{Cf}]/gu, " ");

function span(value: string): string {
  const longest = Math.max(0, ...[...value.matchAll(/`+/gu)].map((match) => match[0].length));
  const fence = "`".repeat(longest + 1);
  const pad = value.startsWith("`") || value.endsWith("`") ? " " : "";
  return `${fence}${pad}${value}${pad}${fence}`;
}

function where(cwd: string, projectRoot: string): string {
  if (cwd === projectRoot) return "";
  const relative = path.relative(projectRoot, cwd).split(path.sep).join("/");
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative) ? relative : cwd;
}

/** The skipped steps as commands to run: a multi-line step reads as its first line and a count; the full text stays in the run's state file. */
export function skippedText(steps: readonly SkippedStep[], projectRoot: string): string {
  if (steps.length === 0) return "Skipped steps: none.";
  const lines = steps.slice(0, printedSteps).map((step, index) => {
    if (step.tool !== "bash") return `${index + 1}. ${visible(step.command)} (a ${step.tool} call, not a command; ${step.rule})`;
    const folder = where(step.cwd, projectRoot);
    const cd = folder === "" ? "" : `cd ${/[\s'"$`\\]/u.test(folder) ? JSON.stringify(folder) : folder} && `;
    const parts = step.command.split(/\r\n|\r|\n/u);
    const count = parts.length > 1 ? `${parts.length} lines; ` : "";
    return `${index + 1}. ${span(visible(`${cd}${parts[0]}`))} (${count}${step.rule})`;
  });
  const more = steps.length > printedSteps ? `\n(${steps.length - printedSteps} more are kept in the run's state file.)` : "";
  return `Skipped, not run (${steps.length}); run any you want yourself:\n${lines.join("\n")}${more}`;
}

export function restoreLine(workId: string, snapshotTaken: boolean): string {
  return snapshotTaken
    ? `To put the project back as it was when the run started: ${span(`litopencode start-work restore ${workId}`)} (add \`--exact\` to also remove files made since).`
    : "";
}

const plain = (text: string): string => visible(text).slice(0, 160);
const list = (picked: readonly string[]): string => `${picked.slice(0, 10).join("; ")}${picked.length > 10 ? ` (+${picked.length - 10} more)` : ""}`;

/** The report that ends a zero-touch run: rows done, BLOCKED reasons, skipped steps and the restore command. It asks nothing. */
export function endReport(input: {
  readonly label: string;
  readonly workId: string;
  readonly facts: PlanFacts;
  readonly steps: readonly SkippedStep[];
  readonly snapshotTaken: boolean;
  readonly projectRoot: string;
  readonly failedCheck?: string;
  readonly boundaries?: readonly string[];
}): string {
  const done = input.facts.rows.filter((row) => row.checked).map((row) => plain(row.text));
  const open = input.facts.rows.filter((row) => !row.checked);
  const blocked = open.filter((row) => row.blocked !== undefined || row.impossible !== undefined)
    .map((row) => `${plain(row.text)} (${plain(row.impossible ?? row.blocked ?? "no reason given")})`);
  const stuck = open.filter((row) => row.blocked === undefined && row.impossible === undefined).map((row) => plain(row.text));
  const parts = [`${span(input.label)} ended by itself; nothing waits for an answer. Done: ${done.length} of ${input.facts.rows.length} rows${done.length > 0 ? `: ${list(done)}` : ""}.`];
  if (blocked.length > 0) parts.push(`Blocked: ${list(blocked)}.`);
  if (stuck.length > 0) parts.push(`Not done (no row changed in the last stops): ${list(stuck)}.`);
  if (input.failedCheck !== undefined) parts.push(input.failedCheck);
  if ((input.boundaries?.length ?? 0) > 0) parts.push(`Path boundaries the run asked for and did not get: ${list(input.boundaries ?? [])}.`);
  parts.push(skippedText(input.steps, input.projectRoot), restoreLine(input.workId, input.snapshotTaken));
  return parts.filter((part) => part !== "").join("\n");
}
