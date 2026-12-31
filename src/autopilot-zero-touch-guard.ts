// The zero-touch verdicts and the end report of an autopilot run. A shell call or file write is refused for
// one of the rules in autopilot-zero-touch.ts and goes to the run's skipped steps; everything else runs.
// The report lists those steps as commands the user may run themselves, and the restore command.
import { realpathSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { classifyShellCommand, isOwnHelperPath, protectedWriteReason, secretPathReason, type ShellContext } from "./autopilot-shell.ts";
import type { SnapshotResult } from "./autopilot-snapshot.ts";
import type { PlanFacts } from "./autopilot-plan.ts";
import { canonicalRunPath } from "./run-paths.ts";
import { containsSecret } from "./secret-shapes.ts";
import { RULE, commitsInCommand, covers, deniedByText, deniedUnread, insideProtected, maxSkippedSteps, programWords, wordSegments, type Rule } from "./autopilot-zero-touch.ts";
import { deniedByShape, shellBodies } from "./autopilot-zero-touch-shapes.ts";
import { commandWrites, inMadeFolder, plainForms, pathsFromHere, withDrives, withProgramFiles } from "./autopilot-plain-forms.ts";
import { newToolCall } from "./autopilot-started-commands.ts";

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
    // A numbered session scratchpad belongs to its session: another session's is not this run's to clear.
    const scratchpad = /\/s\/\d{6,}\/scratchpad(?:\/|$)/u.exec(real.replaceAll("\\", "/"));
    if (scratchpad !== null && !(ctx.ownFolders ?? []).some((root) => covers(canonicalRunPath(root), real))) return false;
    return explicit.some((root) => covers(root, real))
      || (temps.some((root) => covers(root, real)) && !(covers(path.dirname(project), real) && !covers(project, real)));
  };
}

const baseName = (word: string): string => word.split("/").at(-1) ?? word;
const deleteFlag = /^-.*[rR]/u;

/** The targets of the recursive deletes in `command`, as project-relative paths (globs kept), judged from the folder each segment runs in. */
function deleteTargets(command: string, ctx: ShellContext): readonly string[] {
  const targets: string[] = [];
  let here = ctx.cwd;
  let known = true;
  for (const segment of wordSegments(command)) {
    const used = programWords(segment.words);
    const program = baseName(used[0] ?? "");
    const args = used.slice(1);
    if (program === "cd" || program === "pushd") {
      const to = args[0];
      if (to === undefined || to.includes("$")) known = false;
      else if (known) here = path.resolve(here, to.replace(/^~(?=\/|$)/u, os.homedir()));
      continue;
    }
    if (!known) continue;
    const found: string[] = [];
    if (program === "rm" && args.some((word) => deleteFlag.test(word) || word === "--recursive")) {
      const end = args.indexOf("--");
      args.forEach((word, at) => {
        if ((end >= 0 && at > end) || !word.startsWith("-")) found.push(word);
      });
    }
    if (program === "find") {
      const runsRm = args.some((word, at) => /^-(?:exec|execdir|ok|okdir)$/u.test(word) && baseName(args[at + 1] ?? "") === "rm");
      if (args.includes("-delete") || runsRm) {
        for (const word of args) {
          if (/^[-(!]/u.test(word)) break;
          found.push(word);
        }
      }
    }
    for (const target of found) {
      const absolute = path.resolve(here, target.replace(/^~(?=\/|$)/u, os.homedir()));
      let spelled = absolute;
      try {
        spelled = realpathSync.native(absolute);
      } catch {
        // not there (or a glob): read as written
      }
      const rel = path.relative(ctx.projectRoot, spelled).split(path.sep).join("/");
      if (rel !== "" && !rel.startsWith("..")) targets.push(rel);
    }
  }
  return targets;
}

/** Whether a recursive delete in `command` climbs out of the project with `..` to a place that is not a folder the command made. */
function recursiveDeleteEscapes(command: string, ctx: ShellContext): boolean {
  let here = ctx.cwd;
  for (const segment of wordSegments(command)) {
    const used = programWords(segment.words);
    const program = baseName(used[0] ?? "");
    const args = used.slice(1);
    if (program === "cd" || program === "pushd") {
      const to = args[0];
      if (to !== undefined && !to.includes("$")) here = path.resolve(here, to.replace(/^~(?=\/|$)/u, os.homedir()));
      continue;
    }
    const targets: string[] = [];
    if (program === "rm" && args.some((word) => deleteFlag.test(word) || word === "--recursive")) {
      const end = args.indexOf("--");
      args.forEach((word, at) => {
        if ((end >= 0 && at > end) || !word.startsWith("-")) targets.push(word);
      });
    }
    if (program === "find" && (args.includes("-delete") || args.some((word, at) => /^-(?:exec|execdir|ok|okdir)$/u.test(word) && baseName(args[at + 1] ?? "") === "rm"))) {
      for (const word of args) {
        if (/^[-(!]/u.test(word)) break;
        targets.push(word);
      }
    }
    for (const target of targets) {
      if (!target.split("/").includes("..")) continue;
      const absolute = path.resolve(here, target.replace(/^~(?=\/|$)/u, os.homedir()));
      if (!covers(ctx.projectRoot, absolute) && !inMadeFolder(absolute)) return true;
    }
  }
  return false;
}

/** Whether a recursive delete of `target` takes a folder the restore point leaves out, or something old inside one. */
function deletesLeftOut(target: string, ctx: ShellContext): boolean {
  const parts = target.split("/");
  const globAt = parts.findIndex((part) => /[*?[{]/u.test(part));
  const base = globAt < 0 ? target : parts.slice(0, globAt).join("/");
  const inside = (dir: string): boolean => dir === base || dir.startsWith(`${base}/`) || base === "";
  const takes = (dir: string): boolean => {
    if (globAt < 0) return target === dir || target.startsWith(`${dir}/`) === false && dir.startsWith(`${target}/`);
    if (!inside(dir) || dir === base) return false;
    const next = dir.slice(base === "" ? 0 : base.length + 1).split("/")[0] ?? "";
    const part = parts[globAt] ?? "";
    if (/[[{]/u.test(part)) return true;
    const pattern = new RegExp(`^${part.replace(/[.+^${}()|\\]/gu, "\\$&").replace(/\*/gu, ".*").replace(/\?/gu, ".")}$`, "iu");
    return pattern.test(next);
  };
  // A clock set back makes a folder the run made look older, and it is then refused; so is every one when the start
  // cannot be read (NaN).
  const olderThanRun = (): boolean => {
    if (ctx.runStartedAtMs === undefined) return false;
    try {
      return !(Math.floor(statSync(path.resolve(ctx.projectRoot, base)).birthtimeMs) > ctx.runStartedAtMs);
    } catch {
      return false;
    }
  };
  const all = [...(ctx.snapshotLeftOut ?? []), ...(ctx.snapshotLargeIn ?? [])];
  if (all.some(takes)) return true;
  return (ctx.snapshotLeftOut ?? []).some((dir) => (dir === base || base.startsWith(`${dir}/`)) && olderThanRun());
}

/** The rule a shell command breaks, or null when it runs. */
// F2 finding 8: the text and shape rules grow faster than the length; a longer command is not read and is refused.
const maxJudgedBytes = 4096;

type StartedItem = { readonly command: string; readonly cwd: string };

function shellRuleForm(command: string, ctx: ShellContext, starts: StartedItem[], seed: { readonly written: ReadonlyMap<string, string | undefined>; readonly opaque: boolean; readonly strictMissing: boolean }): Rule | null {
  // A recursive delete no restore could undo (the restore point left the folder out) is refused here.
  if ((ctx.snapshotLeftOut?.length ?? 0) > 0 || (ctx.snapshotLargeIn?.length ?? 0) > 0) {
    if (deleteTargets(command, ctx).some((target) => deletesLeftOut(target, ctx))) return RULE.uncovered;
  }
  const text = deniedByText(command);
  // Inline code that starts a commit is named by the charter rule, the more precise of the two reasons.
  if (text === RULE.hidden && commitsInCommand(command) && classifyShellCommand(command, ctx).kind !== "allow") return RULE.charter;
  if (text !== null) return text;
  const isSecret = (target: string): boolean => secretPathReason(target, ctx) !== undefined;
  const shape = deniedByShape(command, ctx.cwd, { projectRoot: ctx.projectRoot, secret: isSecret, collectStarts: (item) => starts.push(item), runStartedAtMs: ctx.runStartedAtMs, clockBack: ctx.clockBack, initialWritten: seed.written, opaqueStart: seed.opaque, strictMissing: seed.strictMissing });
  if (shape !== null) return shape;
  if (commitsInCommand(command) && classifyShellCommand(command, ctx).kind !== "allow") return RULE.charter;
  const judges = {
    secret: isSecret,
    writable: (target: string) => isOwnHelperPath(target, ctx) || writableIn(ctx)(target),
    protectedPath: (target: string) => insideProtected(canonicalRunPath(target))
  };
  if (recursiveDeleteEscapes(command, ctx)) return RULE.outside;
  // The path rules also hold inside a shell body (`bash -c 'rm -rf ../x'`, an eval, an `env -S` string).
  for (const text of [command, ...shellBodies(command)]) {
    const rule = deniedUnread(text, ctx.cwd, judges);
    if (rule !== null) return rule;
  }
  return null;
}

/** The rule a shell command breaks, or null when it runs: each plain form of it is judged, then every program a script this run wrote starts, breadth-first as a typed command. */
export function zeroTouchShellRule(typed: string, ctx: ShellContext): Rule | null {
  newToolCall();
  const command = pathsFromHere(withDrives(typed), ctx.cwd);
  const starts: StartedItem[] = [];
  const seed = commandWrites(command, ctx.cwd);
  const files = withProgramFiles(command, ctx.cwd, ctx.projectRoot);
  for (const form of [...plainForms(command), ...(files === null ? [] : plainForms(files))]) {
    if (Buffer.byteLength(form) > maxJudgedBytes) return RULE.hidden;
    // A path through a folder `mktemp -d` made, leaving that folder again, is not the made folder.
    if (form.split(/[\s;&|()<>]+/u).some((word) => inMadeFolder(word.replace(/^["']|["']$/gu, "").split("/../")[0] as string) && word.includes("/../"))) return RULE.outside;
    const rule = shellRuleForm(form, ctx, starts, { ...seed, strictMissing: false });
    if (rule !== null) return rule;
  }
  const seen = new Set<string>();
  const began = Date.now();
  for (let at = 0; at < starts.length; at += 1) {
    const item = starts[at] as StartedItem;
    const key = `${item.cwd}\0${item.command}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size > 80 || Date.now() - began > 4_000) return RULE.hidden;
    const childCtx: ShellContext = item.cwd === ctx.cwd ? ctx : { ...ctx, cwd: item.cwd };
    // A recursive delete whose target is not known is not read here.
    if (/\brm\s+(?:-\S+\s+)*-\S*[rR]/u.test(item.command) && item.command.includes("$UNKNOWN")) return RULE.hidden;
    for (const form of plainForms(item.command)) {
      if (Buffer.byteLength(form) > maxJudgedBytes) return RULE.hidden;
      const rule = shellRuleForm(form, childCtx, starts, { written: seed.written, opaque: false, strictMissing: true });
      if (rule !== null) return rule;
    }
    // Made only here: a start that reads a secret file through a path the path rules do not see is still a leak.
    if (item.command.split(/\s+/u).some((word) => isSecretPathWord(word, item.cwd))) return RULE.secret;
  }
  return null;
}

function isSecretPathWord(word: string, cwd: string): boolean {
  const piece = word.replace(/^["']|["']$/gu, "");
  if (piece.startsWith("-") || !/^[/.~]|\//u.test(piece)) return false;
  const absolute = path.isAbsolute(piece) ? piece : path.resolve(cwd, piece.replace(/^~/u, os.homedir()));
  try {
    return secretPathReason(absolute, { cwd, projectRoot: cwd, grants: [] }) !== undefined;
  } catch {
    return false;
  }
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

/** What a snapshot left out, as one phrase: the folders, and the folders of the files over 5 MB. */
export function leftOutText(snapshot: SnapshotResult | undefined): string {
  if (snapshot === undefined || !snapshot.ok) return "";
  const named = (dir: string): string => span(dir === "" ? "the project folder" : dir);
  const folders = snapshot.left_out.map(named);
  const large = snapshot.large_in.map((dir) => `files over 5 MB in ${named(dir)}`);
  const all = [...folders, ...large];
  return all.length === 0 ? "" : `leaves out ${list(all)}`;
}

export function restoreLine(workId: string, snapshotTaken: boolean, snapshot?: SnapshotResult): string {
  if (!snapshotTaken) return "";
  const leftOut = leftOutText(snapshot);
  const kept = ` What it replaces or removes is kept first in ${span(".litopencode/restored-over/")}.`;
  return `To put the project back as it was when the run started: ${span(`npm exec --package @litfamily/litopencode@latest -- litopencode start-work restore ${workId}`)} (add \`--exact\` to also remove files made since).${kept}${leftOut === "" ? "" : ` The restore point ${leftOut}; a change or a delete in there cannot be undone.`}`;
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
  readonly snapshot?: SnapshotResult;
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
  parts.push(skippedText(input.steps, input.projectRoot), restoreLine(input.workId, input.snapshotTaken || input.snapshot?.ok === true, input.snapshot));
  return parts.filter((part) => part !== "").join("\n");
}
