// The shell-call guard of an autopilot start-work run. It reads a command with its own small word
// parser (no shell is ever asked to interpret it) and returns one verdict:
//   allow   a reader, the plan's Done-when check, `node <script>` under an execute grant, or a
//           charter commit; the call runs now. A local step that only makes new paths inside the
//           project (`touch`, `mkdir -p`, `cp`/`mv` onto a new path, `git mv`) or creates or switches a
//           branch also runs now, marked `unasked` so the run ledger records it. A line the word parser
//           holds or parks is read once more by what it does (readByMeaning): globs expanded, flat
//           `for` loops unrolled, flat `while`/`until` wait loops split, `;` and `||` joins, a `cd` joined
//           by `&&`; it runs when every command only reads. `npm test` and `npm run <declared script>`
//           run under the execute grant unless the script releases (repoCheckAllowed).
//   refuse  secrets, settings, credential or environment printing, real host homes, `.git` internals, a bare `cd`; never stored.
//   split   a self-check refused only for its shape (`;`, `||`, `echo`, `$?`); each part may run alone.
//   park    everything else, recorded for the user's answer. Tier B is an allowlist of local,
//           undoable verbs whose every path stays inside the project; all other parked calls are X.
//           A parked call the parser cannot follow carries `hold` and is never replayed.
// The protected-path decision is shared with the run's file-tool guard (run-paths.ts), so a secret that
// a direct read refuses is refused here too, whatever the grants say.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { nestedRepoRunsCode } from "./git-config-code.ts";
import { printsCredential } from "./autopilot-zero-touch.ts";
import { classifyRunPath, defaultRunPathContext } from "./run-paths.ts";

export type ShellGrant = { readonly action: "read" | "write" | "execute"; readonly root: string };

export type ShellCharter = { readonly branch: string; readonly repo: string };

export type ShellContext = {
  readonly cwd: string;
  readonly projectRoot: string;
  readonly grants: readonly ShellGrant[];
  readonly doneCheck?: string;
  /** Present only while the charter is bound to the run's consent. */
  readonly charter?: ShellCharter;
  /** Folders of this host session that may always be read (S-A2-10). */
  readonly ownFolders?: readonly string[];
  /** Other protected roots (the run's own state), compared after links resolve. */
  readonly protectedRoots?: readonly string[];
  /** Folders the run's restore point left out, by project-relative path; a recursive delete of one is refused. */
  readonly snapshotLeftOut?: readonly string[];
  /** Folders holding files over the snapshot size limit that the restore point left out. */
  readonly snapshotLargeIn?: readonly string[];
  /** When the run (and its snapshot) started, in milliseconds; a folder from before that is not the run's own. */
  readonly runStartedAtMs?: number;
  /** The clock was set back during the run, so a script's age no longer tells who wrote it: each counts as the run's own. */
  readonly clockBack?: true;
};

export type ShellVerdict =
  /** `unasked`: a local step that only makes new paths or moves a branch; it runs now and the run ledger records it. */
  | { readonly kind: "allow"; readonly reason: string; readonly unasked?: true }
  | { readonly kind: "refuse"; readonly reason: string }
  | { readonly kind: "split"; readonly parts: readonly string[] }
  | { readonly kind: "park"; readonly tier: "B" | "X"; readonly reason: string; readonly outward: boolean; readonly hold?: string };

type WordFlag = "dollar" | "backtick" | "backslash" | "glob" | "brace" | "tilde";
type Word = { readonly kind: "word"; readonly text: string; readonly flags: ReadonlySet<WordFlag> };
type Op = { readonly kind: "op"; readonly text: string };
type Token = Word | Op;

type Lexed = { readonly tokens: readonly Token[]; readonly problem?: string };

const allowedRedirects = new Set(["2>&1", "2>/dev/null"]);

function lex(command: string): Lexed {
  const tokens: Token[] = [];
  let text = "";
  let started = false;
  let flags = new Set<WordFlag>();
  const flush = (): void => {
    if (started) tokens.push({ kind: "word", text, flags });
    text = "";
    started = false;
    flags = new Set();
  };
  for (let index = 0; index < command.length; index += 1) {
    const char = command[index];
    const next = command[index + 1];
    if (char === " " || char === "\t") {
      flush();
      continue;
    }
    if (char === "\n" || char === "\r") {
      flush();
      tokens.push({ kind: "op", text: ";" });
      continue;
    }
    if (char === "'") {
      const end = command.indexOf("'", index + 1);
      if (end < 0) return { tokens, problem: "quotes do not pair" };
      text += command.slice(index + 1, end);
      started = true;
      index = end;
      continue;
    }
    if (char === "\"") {
      let end = index + 1;
      for (; end < command.length && command[end] !== "\""; end += 1) {
        const inner = command[end];
        if (inner === "$") flags.add("dollar");
        if (inner === "`") flags.add("backtick");
        if (inner === "\\") flags.add("backslash");
      }
      if (end >= command.length) return { tokens, problem: "quotes do not pair" };
      text += command.slice(index + 1, end);
      started = true;
      index = end;
      continue;
    }
    if (char === "&" && next === "&") { flush(); tokens.push({ kind: "op", text: "&&" }); index += 1; continue; }
    if (char === "|" && next === "|") { flush(); tokens.push({ kind: "op", text: "||" }); index += 1; continue; }
    if (char === "|") { flush(); tokens.push({ kind: "op", text: next === "&" ? "|&" : "|" }); if (next === "&") index += 1; continue; }
    if (char === ";") { flush(); tokens.push({ kind: "op", text: ";" }); continue; }
    if (char === "(" || char === ")") { flush(); tokens.push({ kind: "op", text: char }); continue; }
    const redirect = /^(\d*)(>>|>&|&>|>|<<<|<<|<&|<)(&?\d+|\/dev\/null(?=[\s;&|]|$))?/u.exec(command.slice(index));
    if ((char === ">" || char === "<" || (char === "&" && next === ">") || (/\d/u.test(char) && !started && redirect !== null && redirect[1] !== "")) && redirect !== null) {
      flush();
      tokens.push({ kind: "op", text: redirect[0] });
      index += redirect[0].length - 1;
      continue;
    }
    if (char === "&") { flush(); tokens.push({ kind: "op", text: "&" }); continue; }
    if (char === "#" && !started) return { tokens, problem: "a shell comment is not read" };
    if (char === "$") flags.add("dollar");
    if (char === "`") flags.add("backtick");
    if (char === "\\") flags.add("backslash");
    if (char === "*" || char === "?" || char === "[") flags.add("glob");
    if (char === "{" || char === "}") flags.add("brace");
    if (char === "~" && !started) flags.add("tilde");
    text += char;
    started = true;
  }
  flush();
  return { tokens };
}

// ---------------------------------------------------------------------------------------------
// Protected material: refused before anything else, on the text with every quote removed.

const protectedMarkers: readonly RegExp[] = [
  /(?:^|[/=:])\.(?:ssh|aws|gnupg|gpg|npmrc|netrc|pypirc|envrc|docker|kube|azure|password-store)(?=$|\/)/iu,
  /(?:^|[/=:])\.env(?:\.(?!example$|sample$|template$)[\w-]+)?$/iu,
  /(?:^|[/=:])\.(?:bashrc|bash_profile|zshrc|zprofile|zshenv|profile|bash_login|login)$/iu,
  /(?:^|[/=:])(?:id_rsa|id_ed25519|id_ecdsa|id_dsa)(?:\.pub)?$/iu,
  /[^/]+\.(?:pem|p12|pfx|key|jks|keystore|kdbx)$/iu,
  /(?:^|[/=:])\.config\/(?:opencode|gh|gcloud|git\/credentials)(?=$|\/)/iu,
  /(?:^|[/=:])\.local\/(?:share|state)\/opencode(?=$|\/)/iu,
  /(?:^|[/=:])\.(?:claude|codex|hermes|grok)(?=$|\/)/iu,
  /(?:^|[/=:])\.mcp\.json$/iu,
  /(?:^|[/=:])(?:opencode\.jsonc?|litopencode\.json|tui\.json)$/iu,
  // The run's own state folder, and the git files that make git run code or change where it reads.
  /(?:^|[/=:])\.litopencode\/litgoal(?=$|\/)/iu,
  /(?:^|[/=:])\.git\/(?:hooks|config|info\/attributes)(?=$|\/)/iu,
  /(?:^|[/=:])\.litopencode\/goal(?=$|\/)/iu,
  /(?:^|[/=:])\.git-credentials$/iu
];

/** Whether text names a secret or settings path by its spelling alone (`.env`, `~/.npmrc`, `id_rsa`), wherever it sits. */
export function namesProtectedPath(text: string): boolean {
  return protectedMarkers.some((marker) => marker.test(text));
}

function realHomes(): readonly string[] {
  const homes = new Set<string>();
  try {
    homes.add(os.userInfo().homedir);
  } catch { // no-excuse-ok: catch -- an account without a passwd entry still has HOME below.
  }
  if (process.env.HOME) homes.add(process.env.HOME);
  return [...homes].filter((home) => home !== "" && home !== "/");
}

function foldCase(value: string): string {
  return process.platform === "darwin" || process.platform === "win32" ? value.toLowerCase() : value;
}

function containedIn(relative: string): boolean {
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

function within(root: string, candidate: string): boolean {
  return containedIn(path.relative(foldCase(root), foldCase(candidate)));
}

/** The same test with letter case ignored on every OS: a state folder or `.git` spelled in another case is refused even on a case-sensitive disk. */
function withinAnyCase(root: string, candidate: string): boolean {
  return containedIn(path.relative(root.toLowerCase(), candidate.toLowerCase()));
}

/** Nearest-existing-parent realpath; `dangling` when a link on the way points nowhere. */
type Resolved = { readonly real: string; readonly exists: boolean; readonly dangling: boolean; readonly isDirectory: boolean; readonly loop?: boolean };

const linkHopLimit = 16;

/** Follows a link chain hop by hop (parents resolved as far as they exist); a chain past the hop limit is a loop. */
function linkChainEnd(start: string): { readonly target: string; readonly loop: boolean } {
  let current = start;
  for (let hop = 0; hop < linkHopLimit; hop += 1) {
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(current);
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return { target: current, loop: false };
      let realParent = parent;
      try {
        realParent = fs.realpathSync(parent);
      } catch {
        const up = linkChainEnd(parent);
        if (up.loop) return up;
        realParent = up.target;
      }
      return { target: path.join(realParent, path.basename(current)), loop: false };
    }
    if (!stat.isSymbolicLink()) return { target: current, loop: false };
    current = path.resolve(path.dirname(current), fs.readlinkSync(current));
  }
  return { target: current, loop: true };
}

export function resolveTarget(cwd: string, word: string): Resolved {
  const absolute = path.resolve(cwd, word);
  let stat: fs.Stats | undefined;
  try {
    stat = fs.lstatSync(absolute);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR"))) {
      return { real: absolute, exists: true, dangling: true, isDirectory: false };
    }
  }
  if (stat !== undefined) {
    try {
      const real = fs.realpathSync(absolute);
      return { real, exists: true, dangling: false, isDirectory: fs.statSync(real).isDirectory() };
    } catch {
      // A dangling or looping chain: report where it ends, so the protected-path check sees the final target.
      const end = linkChainEnd(absolute);
      return { real: end.target, exists: true, dangling: true, isDirectory: false, loop: end.loop };
    }
  }
  const parent = path.dirname(absolute);
  if (parent === absolute) return { real: absolute, exists: false, dangling: false, isDirectory: false };
  const resolvedParent = resolveTarget(parent, ".");
  return {
    real: path.join(resolvedParent.real, path.basename(absolute)),
    exists: false,
    dangling: resolvedParent.dangling || (resolvedParent.exists && !resolvedParent.isDirectory),
    isDirectory: false
  };
}

/** Real host homes of OpenCode and of the other harnesses, plus the account's real home when HOME is replaced. */
function hostProtectedRoots(extra: readonly string[]): readonly string[] {
  const roots = new Set<string>(extra);
  for (const home of realHomes()) {
    for (const relative of [".config/opencode", ".local/share/opencode", ".local/state/opencode", ".cache/opencode", ".ssh", ".aws", ".gnupg", ".claude", ".codex", ".hermes", ".grok"]) {
      roots.add(path.join(home, relative));
    }
  }
  for (const variable of ["XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME"]) {
    const value = process.env[variable];
    if (value) roots.add(path.join(value, "opencode"));
  }
  if (process.env.OPENCODE_CONFIG_DIR) roots.add(process.env.OPENCODE_CONFIG_DIR);
  const resolved = new Set<string>();
  for (const root of roots) {
    resolved.add(root);
    try {
      resolved.add(fs.realpathSync(root));
    } catch { // no-excuse-ok: catch -- a protected root that does not exist yet is still compared by its own path.
    }
  }
  return [...resolved];
}

function isOwnFolder(ctx: ShellContext, candidate: string): boolean {
  return (ctx.ownFolders ?? []).some((root) => within(root, candidate));
}

/** The project's git folders: `.git`, or for a worktree the gitdir its `.git` file names and that gitdir's common dir. */
function gitDirs(projectRoot: string): readonly string[] {
  const dotGit = path.join(projectRoot, ".git");
  const dirs = [dotGit];
  try {
    if (fs.statSync(dotGit).isFile()) {
      const named = /^gitdir:\s*(.+?)\s*$/mu.exec(fs.readFileSync(dotGit, "utf8"));
      if (named !== null) {
        const gitdir = path.resolve(projectRoot, named[1]);
        dirs.push(gitdir);
        try {
          dirs.push(path.resolve(gitdir, fs.readFileSync(path.join(gitdir, "commondir"), "utf8").trim()));
        } catch { // no-excuse-ok: catch -- a gitdir without a commondir file is its own common dir.
        }
      }
    }
  } catch { // no-excuse-ok: catch -- a project without .git has only the path itself to protect.
  }
  return dirs;
}

/** The run's own state folder and the git folders: a command that would remove, move or replace a folder holding them is refused. */
function stateHolders(ctx: ShellContext): readonly string[] {
  return [path.join(ctx.projectRoot, ".litopencode", "litgoal"), ...gitDirs(ctx.projectRoot), ...(ctx.protectedRoots ?? [])];
}

const commandStart = String.raw`(?:^|[;&|(]\s*)`;
const mutatingVerb = new RegExp(`${commandStart}(?:git\\s+(?:rm|mv|clean)|rm|rmdir|mv|cp|rsync|chmod|chown|chgrp|ln|unlink|truncate|shred|tar|install|ditto|trash)(?=\\s|$)|\\s-delete(?=\\s|$)`, "u");
const writingVerb = new RegExp(`${commandStart}(?:tee|touch|mkdir|dd|patch|truncate|sed\\s+(?:[^;&|]*\\s)?-[A-Za-z]*i)(?=\\s|$)`, "u");
// Only `cp -a` is recursive through `a`; `ls -a`/`grep -a`/`diff -a` are not, and `ls -r` only reverses.
const recursiveReader = new RegExp(`${commandStart}(?:rg|find|tree|du|ag)(?=\\s|$)|${commandStart}(?:grep|egrep|fgrep|zgrep|diff)\\s(?:[^;&|]*\\s)?-(?:[A-Za-z]*[rR]|-recursive|-dereference-recursive|d\\s*recurse|-directories=recurse)|${commandStart}ls\\s(?:[^;&|]*\\s)?-(?:[A-Za-z]*R|-recursive)|${commandStart}cp\\s(?:[^;&|]*\\s)?-(?:[A-Za-z]*[rRa]|-recursive|-archive)`, "u");

type PieceMode = { readonly mutating: boolean; readonly writing: boolean; readonly recursive: boolean };

function pieceReason(piece: string, cwd: string, ctx: ShellContext, roots: readonly string[], runCtx: ReturnType<typeof defaultRunPathContext>, mode: PieceMode): string | undefined {
  const expanded = piece.startsWith("~/") ? path.join(os.homedir(), piece.slice(2)) : piece === "~" ? os.homedir() : piece;
  const resolved = resolveTarget(cwd, expanded);
  if (resolved.loop === true) return "a link loop is refused";
  const candidate = resolved.real;
  const lexical = path.resolve(cwd, expanded);
  if ((mode.mutating || mode.writing) && gitDirs(ctx.projectRoot).some((dir) => within(dir, candidate) || within(dir, lexical))) {
    return "it writes inside the git folder, which only git itself may change";
  }
  // A read of this session's own host folders (tool output it was handed, its scratch) never parks.
  if (isOwnFolder(ctx, candidate) && isOwnFolder(ctx, lexical)) return undefined;
  if (classifyRunPath(expanded, runCtx, "read") === "harness-read") return undefined;
  if (protectedMarkers.some((pattern) => pattern.test(piece) || pattern.test(candidate) || pattern.test(lexical))) return "it names a secret, a settings file or a host home";
  if (classifyRunPath(expanded, runCtx, "write") === "protected") return "it names a secret, a settings file or a host home";
  if ((expanded.includes("/") || candidate !== lexical) && roots.some((root) => within(root, candidate) || within(root, lexical))) {
    return "it reaches a real host home or a protected folder";
  }
  if (mode.recursive && homeProtectedRoots().some((root) => within(candidate, root) || within(lexical, root))) {
    return "a recursive read of a folder that holds a host home or its secrets is refused";
  }
  return undefined;
}

/** The protected folders under the account's real homes; a recursive read above one of them is refused. */
function homeProtectedRoots(): readonly string[] {
  return realHomes().flatMap((home) => [".ssh", ".aws", ".gnupg", ".config/opencode", ".config/gh", ".local/share/opencode", ".claude", ".codex", ".hermes", ".grok"].map((relative) => path.join(home, relative)));
}

function expandHome(word: string): string {
  return word.startsWith("~/") ? path.join(os.homedir(), word.slice(2)) : word === "~" ? os.homedir() : word;
}

/**
 * The files a basename glob names, so the protected check sees what `cat .env*` would read. A glob in a folder
 * part, a POSIX class or no match expands to nothing; the step is then held as before.
 */
function globMatches(piece: string, cwd: string): readonly string[] {
  if (!/[*?[]/u.test(piece) || piece.includes("[[:")) return [];
  const expanded = expandHome(piece);
  const folder = path.dirname(expanded);
  const base = path.basename(expanded);
  if (/[*?[]/u.test(folder)) return [];
  let source = "";
  for (let index = 0; index < base.length; index += 1) {
    const char = base[index];
    if (char === "*") source += "[^/]*";
    else if (char === "?") source += "[^/]";
    else if (char === "[") {
      const close = base.indexOf("]", index + 2);
      if (close < 0) return [];
      source += `[${base.slice(index + 1, close).replace(/^!/u, "^").replace(/\\/gu, "\\\\")}]`;
      index = close;
    } else source += char.replace(/[.+^${}()|\\]/gu, "\\$&");
  }
  let names: string[];
  try {
    names = fs.readdirSync(path.resolve(cwd, folder));
  } catch {
    return [];
  }
  const pattern = new RegExp(`^${source}$`, "u");
  return names.filter((name) => pattern.test(name) && (base.startsWith(".") || !name.startsWith("."))).map((name) => path.join(folder, name));
}

const removers = new Set(["rm", "rmdir", "unlink", "shred", "trash", "truncate", "chmod", "chown", "chgrp", "tar"]);
const movers = new Set(["mv", "cp", "rsync", "install", "ditto", "ln"]);

/**
 * A command may not remove, move or replace a folder that holds the run's state or the git folders. Removal
 * targets and the sources of a move are checked as holders; a destination folder is checked as
 * dest/basename(source), so `cp ../x .` passes and `mv .git x` does not. `git clean` is checked on the
 * folder it cleans, `git stash -u|-a` on the whole repository, `find … -delete` on its start folders.
 */
function holderReason(words: readonly string[], cwd: string, ctx: ShellContext, roots: readonly string[], runCtx: ReturnType<typeof defaultRunPathContext>): string | undefined {
  const holds = (word: string, base = cwd): boolean => {
    const expanded = expandHome(word);
    const candidate = resolveTarget(base, expanded).real;
    const lexical = path.resolve(base, expanded);
    return stateHolders(ctx).some((held) => withinAnyCase(candidate, held) || withinAnyCase(lexical, held));
  };
  const refused = "it would remove, move or replace a folder that holds the run's state or `.git`";
  const verb = words[0];
  if (verb === undefined) return undefined;
  if (verb === "git") {
    let index = 1;
    let gitCwd = cwd;
    while (words[index]?.startsWith("-")) {
      if (words[index] === "-C" && words[index + 1] !== undefined) {
        gitCwd = resolveTarget(cwd, expandHome(words[index + 1])).real;
        index += 2;
      } else index += 1;
    }
    const sub = words[index];
    const rest = words.slice(index + 1);
    if (sub === "clean") {
      const specs = rest.filter((word) => !word.startsWith("-"));
      return (specs.length === 0 ? holds(".", gitCwd) : specs.some((word) => holds(word, gitCwd))) ? refused : undefined;
    }
    // git takes any unambiguous prefix of a long option: `--inc` is `--include-untracked`, `--al` is `--all`.
    const stashAll = (word: string): boolean => /^-[A-Za-z]*[ua]$/u.test(word) || (word.length >= 5 && "--include-untracked".startsWith(word)) || (word.length >= 3 && "--all".startsWith(word));
    if (sub === "stash" && rest.some(stashAll)) return refused;
    if (sub === "rm" || sub === "mv") return rest.filter((word) => !word.startsWith("-")).some((word) => holds(word, gitCwd)) ? refused : undefined;
    return undefined;
  }
  const operands: string[] = [];
  let target: string | undefined;
  for (let index = 1; index < words.length; index += 1) {
    const word = words[index];
    if ((word === "-t" || word === "--target-directory") && words[index + 1] !== undefined) {
      target = words[index + 1];
      index += 1;
    } else if (word.startsWith("--target-directory=")) target = word.slice("--target-directory=".length);
    else if (!word.startsWith("-") || word === "-") operands.push(word);
  }
  if (verb === "find" && words.includes("-delete")) {
    const starts = words.slice(1).filter((word, index, all) => !word.startsWith("-") && all.slice(0, index).every((before) => /^-[HLP]$/u.test(before) || !before.startsWith("-")));
    return (starts.length === 0 ? ["."] : starts).some((word) => holds(word)) ? refused : undefined;
  }
  if (removers.has(verb)) return operands.some((word) => holds(word)) ? refused : undefined;
  if (!movers.has(verb)) return undefined;
  const sources = target === undefined ? operands.slice(0, -1) : operands;
  const dest = target ?? operands.at(-1);
  if (verb !== "cp" && verb !== "rsync" && verb !== "install" && verb !== "ditto" && sources.some((word) => holds(word))) return refused;
  if (dest === undefined) return undefined;
  const destPath = resolveTarget(cwd, expandHome(dest));
  const effective = destPath.isDirectory ? sources.map((word) => path.join(destPath.real, path.basename(expandHome(word)))) : [destPath.real];
  for (const placed of effective) {
    if (stateHolders(ctx).some((held) => withinAnyCase(held, placed) || withinAnyCase(placed, held))) return refused;
    const reason = pieceReason(placed, cwd, ctx, roots, runCtx, { mutating: true, writing: true, recursive: false });
    if (reason !== undefined) return reason;
  }
  return undefined;
}

function protectedReason(command: string, cwd: string, ctx: ShellContext): string | undefined {
  const stripped = command.replace(/["']/gu, "");
  if (/(?:^|[\s=:])~[A-Za-z_]/u.test(stripped)) return "another account's home (`~user`) is refused";
  const roots = hostProtectedRoots(ctx.protectedRoots ?? []);
  // Each `cd` moves the folder later words resolve against, and the folder it enters is checked like any operand.
  // The mode (mutating, writing, recursive) is the segment's own, so `grep -r x src && ls ~` checks `ls ~` as a plain read.
  let here = cwd;
  for (const segment of stripped.split(/&&|\|\||[;|&()]/u)) {
    const own = segment.trim();
    const outputRedirect = /(?<![0-9&])>|[0-9]>(?!&1|\s*\/dev\/null)/u.test(own.replace(/2>&1|2>\s*\/dev\/null/gu, ""));
    const mode: PieceMode = { mutating: mutatingVerb.test(own), writing: writingVerb.test(own) || outputRedirect, recursive: recursiveReader.test(own) };
    const words = own.split(/[\s<>]+/u).filter((word) => word !== "");
    const runCtx = defaultRunPathContext(ctx.projectRoot, here);
    // A jq module path loads code from that folder, so `lit approve x` must never be able to replay it.
    if (words[0] === "jq" && words.some((word) => /^(?:-L|--library-path)/u.test(word))) return "jq -L (a module library path) is refused";
    const holder = holderReason(words, here, ctx, roots, runCtx);
    if (holder !== undefined) return holder;
    for (const word of words) {
      for (const piece of word.includes("=") ? [word, word.slice(word.indexOf("=") + 1)] : [word]) {
        for (const match of globMatches(piece, here)) {
          const reason = pieceReason(match, here, ctx, roots, runCtx, mode);
          if (reason !== undefined) return reason;
        }
        const reason = pieceReason(piece, here, ctx, roots, runCtx, mode);
        if (reason !== undefined) return reason;
      }
    }
    if (words[0] === "cd") {
      const target = words[1] ?? "~";
      const expanded = target.startsWith("~/") ? path.join(os.homedir(), target.slice(2)) : target === "~" ? os.homedir() : target;
      const reason = pieceReason(expanded, here, ctx, roots, runCtx, { mutating: false, writing: false, recursive: false });
      if (reason !== undefined) return reason;
      here = resolveTarget(here, expanded).real;
    }
  }
  return undefined;
}

/** The shell's protected-path check for one file a file tool would write: secrets, settings, host homes, state, git. */
export function protectedWriteReason(filePath: string, ctx: ShellContext): string | undefined {
  if (/^~[A-Za-z_]/u.test(filePath)) return "another account's home (`~user`) is refused";
  return pieceReason(filePath, ctx.cwd, ctx, hostProtectedRoots(ctx.protectedRoots ?? []), defaultRunPathContext(ctx.projectRoot, ctx.cwd), { mutating: false, writing: true, recursive: false });
}

/** Rule (b) of a zero-touch run for one path a command names: a secret, a settings file or a host home. */
export function secretPathReason(target: string, ctx: ShellContext): string | undefined {
  return pieceReason(target, ctx.cwd, ctx, hostProtectedRoots(ctx.protectedRoots ?? []), defaultRunPathContext(ctx.projectRoot, ctx.cwd), { mutating: false, writing: false, recursive: false });
}

// ---------------------------------------------------------------------------------------------
// Segments and verbs.

type Segment = { readonly words: readonly Word[]; readonly pipes: readonly (readonly Word[])[]; readonly redirects: readonly string[] };

const heldVerbs = new Set([
  "time", "nice", "nohup", "timeout", "stdbuf", "ionice", "chroot", "doas", "sudo", "su", "env", "command",
  "builtin", "exec", "eval", "source", ".", "xargs", "alias", "unalias", "set", "shopt", "trap", "enable",
  "pushd", "popd", "export", "unset", "declare", "typeset", "local", "readonly", "!", "watch", "caffeinate"
]);
const shells = new Set(["sh", "bash", "zsh", "dash", "ksh", "fish", "csh", "tcsh"]);
const readers = new Set(["cat", "head", "tail", "wc", "grep", "egrep", "fgrep", "rg", "find", "ls", "sed", "jq", "sort", "uniq", "cut", "diff", "stat", "file", "nl", "tr"]);
const filters = new Set(["cat", "head", "tail", "wc", "grep", "egrep", "fgrep", "rg", "sed", "jq", "sort", "uniq", "cut", "nl", "tr"]);
const patternFirst = new Set(["grep", "egrep", "fgrep", "rg", "sed", "jq", "tr"]);
const gitReaders = new Set(["status", "diff", "log", "show", "blame", "ls-files"]);
const gitBranchListing = new Set(["--show-current", "--list", "-l", "-a", "--all", "-r", "--remotes", "-v", "-vv", "--verbose"]);
const networkVerbs = new Set(["curl", "wget", "ssh", "scp", "sftp", "rsync", "gh", "docker", "podman", "aws", "gcloud", "az", "kubectl", "helm", "terraform", "nc", "ncat", "telnet", "ftp"]);
const packageRunners = new Set(["npm", "npx", "pnpm", "pnpx", "yarn", "bun", "bunx", "make", "gmake", "cargo", "go", "gradle", "mvn", "pip", "pip3", "uv", "poetry"]);
const deleters = new Set(["rm", "rmdir", "unlink", "shred", "truncate", "dd"]);
const localGit = new Set(["add", "commit", "status", "diff", "log", "show", "blame", "ls-files", "mv"]);

function splitSegments(tokens: readonly Token[]): { readonly segments: readonly Segment[]; readonly separators: readonly string[] } | { readonly problem: string } {
  const segments: Segment[] = [];
  const separators: string[] = [];
  let words: Word[] = [];
  let pipes: Word[][] = [];
  let redirects: string[] = [];
  let pendingRedirect = false;
  const close = (separator: string | undefined): string | undefined => {
    if (pendingRedirect) return "a redirect has no target";
    if (words.length === 0 && pipes.length === 0) return "an empty step";
    segments.push({ words, pipes, redirects });
    words = [];
    pipes = [];
    redirects = [];
    if (separator !== undefined) separators.push(separator);
    return undefined;
  };
  for (const token of tokens) {
    if (token.kind === "word") {
      if (pendingRedirect) {
        redirects[redirects.length - 1] += token.text;
        pendingRedirect = false;
        continue;
      }
      if (pipes.length > 0) pipes[pipes.length - 1].push(token);
      else words.push(token);
      continue;
    }
    if (token.text === "&&" || token.text === "||" || token.text === ";" || token.text === "&") {
      const problem = close(token.text);
      if (problem !== undefined) return { problem };
      continue;
    }
    if (token.text === "|") {
      if (words.length === 0 || (pipes.length > 0 && pipes[pipes.length - 1].length === 0)) return { problem: "an empty pipe step" };
      pipes.push([]);
      continue;
    }
    if (token.text === "(" || token.text === ")" || token.text === "|&") return { problem: "a subshell or unusual operator is not read" };
    redirects.push(token.text);
    pendingRedirect = !/(?:&\d+|\/dev\/null)$/u.test(token.text);
  }
  const trailing = segments.length > 0 && words.length === 0 && pipes.length === 0 && separators.at(-1) === ";";
  if (trailing) separators.pop();
  else {
    const problem = close(undefined);
    if (problem !== undefined) return { problem };
  }
  return { segments, separators };
}

/**
 * The plain words of each step of a command (a pipe's later parts count as their own steps) and the targets of its
 * output redirects; words with quoting tricks, globs, `~` or `$` are left out. Undefined when the command does not lex.
 * An answer to the inbox uses it to tell whether a file a parked step names changed after it was parked.
 */
export function commandSteps(command: string): readonly { readonly words: readonly string[]; readonly outputs: readonly string[] }[] | undefined {
  const lexed = lex(command);
  if (lexed.problem !== undefined) return undefined;
  const split = splitSegments(lexed.tokens);
  if ("problem" in split) return undefined;
  const plain = (words: readonly Word[]): string[] => words.filter((word) => word.flags.size === 0).map((word) => word.text);
  return split.segments.flatMap((segment) => [
    {
      words: plain(segment.words),
      outputs: segment.redirects.map((redirect) => /^\d*(?:>>|>|&>)([^&].*)$/u.exec(redirect)?.[1]).filter((target): target is string => target !== undefined && target !== "/dev/null")
    },
    ...segment.pipes.map((part) => ({ words: plain(part), outputs: [] }))
  ]);
}

function wordHold(word: Word): string | undefined {
  if (word.flags.has("dollar")) return "`$` expansion is not followed";
  if (word.flags.has("backtick")) return "backtick expansion is not followed";
  if (word.flags.has("backslash")) return "a `\\` escape is not read";
  if (word.flags.has("glob")) return "a glob is not expanded";
  if (word.flags.has("brace")) return "brace expansion is not read";
  if (word.flags.has("tilde")) return "`~` is not expanded";
  return undefined;
}

function segmentHold(segment: Segment): string | undefined {
  for (const redirect of segment.redirects) if (!allowedRedirects.has(redirect)) return "a redirect writes or reads a file the guard does not follow";
  const all = [segment.words, ...segment.pipes];
  for (const part of all) {
    if (part.length === 0) return "an empty pipe step";
    const verb = part[0].text;
    if (/^[A-Za-z_][A-Za-z0-9_]*=/u.test(verb)) return "an assignment before the verb changes how it runs";
    if (heldVerbs.has(verb)) return `\`${verb}\` runs another verb or moves the shell, so the check cannot follow it`;
    if (verb === "cd" && part[1]?.text === "-") return "`cd -` goes to a folder the check cannot see";
    if (shells.has(verb) && part.some((word) => /^-\w*c/u.test(word.text))) return "a nested shell is not read";
    if (verb === "base64" && part.some((word) => /^-(?:d|D|-decode)$/u.test(word.text))) return "decoded text is not read";
    if (verb === "xxd" && part.some((word) => /^-r/u.test(word.text))) return "decoded bytes are not read";
    if (verb === "openssl") return "openssl output is not read";
    if (verb === "node" && part.some((word) => /^(?:-e|-p|--eval|--print|-pe)$/u.test(word.text))) return "inline code is not read";
    if (/^(?:python3?|ruby|perl|php|deno)$/u.test(verb) && part.some((word) => /^-[ce]$/u.test(word.text))) return "inline code is not read";
    for (const word of part) {
      const hold = wordHold(word);
      if (hold !== undefined) return hold;
      if (/[\u0000-\u0008\u000b-\u001f\u007f]/u.test(word.text)) return "control characters are not read";
    }
  }
  return undefined;
}

function gitSubcommand(words: readonly Word[]): { readonly sub: string | undefined; readonly global: boolean } {
  let offset = 1;
  let global = false;
  while (offset < words.length && words[offset].text.startsWith("-")) {
    // `-C <dir>` only moves where git runs; the subcommand still decides whether the call is local.
    if (words[offset].text === "-C") {
      offset += 2;
      continue;
    }
    global = true;
    if (words[offset].text === "-c") offset += 2;
    else offset += 1;
  }
  return { sub: words[offset]?.text, global };
}

/** `git remote`, `-v` and `get-url` only read the local config; `show`, `update`, `prune` and the rest reach the remote or change it. */
function localRemoteForm(tail: readonly string[]): boolean {
  if (tail.length === 0) return true;
  if (tail.length === 1 && (tail[0] === "-v" || tail[0] === "--verbose")) return true;
  return tail[0] === "get-url" && tail.slice(1).every((word) => word === "--push" || word === "--all" || !word.startsWith("-"));
}

function isOutwardWords(words: readonly Word[], projectRoot: string, cwd: string): boolean {
  const verb = words[0]?.text;
  if (verb === undefined) return false;
  if (networkVerbs.has(verb) || packageRunners.has(verb) || deleters.has(verb)) return true;
  if (verb === "find" && words.some((word) => word.text === "-delete" || word.text === "-exec" || word.text === "-execdir")) return true;
  if (verb === "git") {
    const { sub, global } = gitSubcommand(words);
    if (!global && sub === "remote") return !localRemoteForm(words.slice(words.findIndex((word) => word.text === "remote") + 1).map((word) => word.text));
    return global || sub === undefined || !localGit.has(sub);
  }
  if (verb === "cd" && words[1] !== undefined && !within(projectRoot, resolveTarget(cwd, words[1].text).real)) return true;
  return false;
}

function grantCovers(ctx: ShellContext, real: string, action: "read" | "execute"): boolean {
  if (isOwnFolder(ctx, real)) return action === "read";
  return ctx.grants.some((grant) => (action === "read" || grant.action === "execute") && within(grant.root, real));
}

/** sort reads only with its ordering flags; any other flag, an output or compressor option, or a prefix of one, parks. */
function sortFlagsReadOnly(args: readonly Word[]): boolean {
  const long = /^--(?:numeric-sort|reverse|unique|ignore-case|ignore-leading-blanks|general-numeric-sort|human-numeric-sort|version-sort|month-sort|stable|dictionary-order|(?:key|field-separator)=.*)$/u;
  let takesValue = false;
  for (const word of args) {
    if (takesValue) { takesValue = false; continue; }
    const flag = word.text;
    if (flag === "-" || !flag.startsWith("-")) continue;
    if (flag.startsWith("--")) {
      if (flag === "--") return true;
      if (!long.test(flag)) return false;
      continue;
    }
    const cluster = /^-([nrufbdghMVs]*)(?:([kt])(.*))?$/u.exec(flag);
    if (cluster === null) return false;
    if (cluster[2] !== undefined && cluster[3] === "") takesValue = true;
  }
  return true;
}

function pathWords(verb: string, args: readonly Word[], cwd: string): readonly string[] {
  const grepLike = verb === "grep" || verb === "egrep" || verb === "fgrep" || verb === "rg";
  const scriptFlag = (verb === "sed" && args.some((word) => word.text === "-e" || word.text === "--expression" || word.text.startsWith("--expression=")))
    || (grepLike && args.some((word) => /^-[A-Za-z]*e/u.test(word.text) || /^--regexp(?:=|$)/u.test(word.text)));
  const operandWords: Word[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const text = args[index].text;
    if (scriptFlag && (text === "-e" || text === "--expression" || text === "--regexp" || (grepLike && /^-[A-Za-z]*e$/u.test(text)))) index += 1;
    else if (!text.startsWith("-") || text === "-") operandWords.push(args[index]);
  }
  const candidates = patternFirst.has(verb) && !scriptFlag ? operandWords.slice(1) : operandWords;
  // The value of a `name=value` operand or a `--flag=value` option is checked as a path too.
  const values = args.map((word) => word.text).filter((text) => text.includes("=")).map((text) => text.slice(text.indexOf("=") + 1)).filter((text) => text !== "");
  return [...candidates.map((word) => word.text), ...values]
    .filter((text) => text !== "-" && (text.includes("/") || text.startsWith(".") || fs.existsSync(path.resolve(cwd, text))));
}

// A sed script is read-only only when every command is p, d, q, = or s///, with no w/W/e/r/R command or s flag.
const sedAddress = String.raw`(?:\d+|\$|/(?:[^/\\]|\\.)*/)`;
const sedCommand = new RegExp(String.raw`^(?:${sedAddress}(?:,${sedAddress})?)?!?\s*(?:[pdqQ=]|s([^\s\\\n])(?:(?!\1)[^\\]|\\.)*\1(?:(?!\1)[^\\]|\\.)*\1[gpiI0-9]*)?$`, "u");
const sedPlainFlags = new Set(["-n", "-E", "-r", "-s", "-u", "-z", "--quiet", "--silent", "--posix", "--regexp-extended", "--separate", "--unbuffered", "--null-data"]);

function sedReadOnly(args: readonly Word[]): boolean {
  const scripts: string[] = [];
  const operands: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const text = args[index].text;
    if (text === "-e" || text === "--expression") {
      const next = args[index + 1];
      if (next === undefined) return false;
      scripts.push(next.text);
      index += 1;
    } else if (text.startsWith("--expression=")) scripts.push(text.slice("--expression=".length));
    else if (text.startsWith("-") && text !== "-") {
      if (!sedPlainFlags.has(text)) return false;
    } else operands.push(text);
  }
  if (scripts.length === 0) {
    const first = operands.shift();
    if (first === undefined) return false;
    scripts.push(first);
  }
  return scripts.every((script) => script.split(/[;\n]/u).every((command) => sedCommand.test(command.trim())));
}

// `git grep`: an allowlist of flags (no -O/--open-files-in-pager, -f, --no-index or --textconv), every flag before
// the first operand as git itself parses them, a pattern before any `--`, and revisions and paths without `:` magic.
const gitGrepShort = /^-[nilLcwvEFGPhHIqoz]+$/u;
const gitGrepLong = new Set([
  "--line-number", "--ignore-case", "--files-with-matches", "--files-without-match", "--count", "--word-regexp", "--invert-match",
  "--extended-regexp", "--fixed-strings", "--basic-regexp", "--perl-regexp", "--cached", "--heading", "--break", "--full-name",
  "--column", "--only-matching", "--quiet", "--no-color", "--null", "--all-match", "--and", "--or", "--not"
]);
const gitOperand = /^[\w./@^~:+-]+$/u;

function gitGrepReadOnly(args: readonly Word[], gitCwd: string, ctx: ShellContext): boolean {
  let pattern = false;
  let afterDashes = false;
  const operands: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const text = args[index].text;
    if (!afterDashes && text === "--") {
      afterDashes = true;
      continue;
    }
    if (!afterDashes && text.startsWith("-") && text !== "-") {
      if (operands.length > 0) return false;
      if (text === "-e") {
        if (args[index + 1] === undefined) return false;
        pattern = true;
        index += 1;
        continue;
      }
      if (/^-[ABC]$/u.test(text)) {
        if (!/^\d+$/u.test(args[index + 1]?.text ?? "")) return false;
        index += 1;
        continue;
      }
      if (/^-[ABC]\d+$/u.test(text) || /^--(?:after-context|before-context|context|max-depth)=\d+$/u.test(text)) continue;
      if (gitGrepShort.test(text) || gitGrepLong.has(text)) continue;
      return false;
    }
    if (!pattern && !afterDashes && operands.length === 0) {
      pattern = true;
      operands.push("");
      continue;
    }
    if (!pattern) return false;
    operands.push(text);
  }
  if (!pattern) return false;
  return operands.filter((text) => text !== "").every((text) => {
    if (text.startsWith(":") || text.startsWith("-") || !gitOperand.test(text)) return false;
    const file = text.includes(":") ? text.slice(text.lastIndexOf(":") + 1) : text;
    if (file === "") return true;
    return grantCovers(ctx, resolveTarget(gitCwd, file).real, "read");
  });
}

// gh: GitHub reads only. No method, field, input, header, host, URL, template, web or comments flag exists here, so
// every call is a GET; `gh api` takes one `repos/OWNER/REPO/...` endpoint without `.` or `..` segments.
const jqUnsafe = /\$ENV|(?<![A-Za-z0-9_$])env(?![A-Za-z0-9_])|input_filename|\$__prog|\$__loc__|(?:^|[^A-Za-z0-9_$])(?:import|include)(?![A-Za-z0-9_])/u;
const jqSafe = (value: string): boolean => !jqUnsafe.test(value);
const matches = (pattern: RegExp) => (value: string): boolean => pattern.test(value);
const ghRepo = matches(/^[\w.-]+\/[\w.-]+$/u);
const ghFields = matches(/^[A-Za-z]+(?:,[A-Za-z]+)*$/u);
const ghEndpoint = /^repos\/[\w.-]+\/[\w.-]+(?:\/[\w.@:+~,-]+)*(?:\?[\w.@:+~,=&%-]*)?$/u;
type GhSpec = { readonly values: Readonly<Record<string, (value: string) => boolean>>; readonly bare: readonly string[]; readonly operand: (value: string | undefined) => boolean };
const ghJson = { "-R": ghRepo, "--repo": ghRepo, "--json": ghFields, "-q": jqSafe, "--jq": jqSafe };
const ghSpecs: Readonly<Record<string, GhSpec>> = {
  api: {
    values: { "-q": jqSafe, "--jq": jqSafe },
    bare: [],
    operand: (value) => value !== undefined && value.length <= 300 && ghEndpoint.test(value) && !value.split("?")[0].split("/").some((part) => part === "." || part === "..")
  },
  "pr list": {
    values: { ...ghJson, "-s": matches(/^(?:open|closed|merged|all)$/u), "--state": matches(/^(?:open|closed|merged|all)$/u), "-L": matches(/^\d+$/u), "--limit": matches(/^\d+$/u) },
    bare: [],
    operand: (value) => value === undefined
  },
  "pr view": { values: ghJson, bare: [], operand: (value) => value === undefined || /^(?:\d+|[A-Za-z0-9_][\w./-]*)$/u.test(value) },
  "run view": { values: ghJson, bare: ["--log", "--log-failed"], operand: (value) => value === undefined || /^\d+$/u.test(value) }
};

function ghReadOnly(args: readonly Word[]): boolean {
  const key = args[0]?.text === "api" ? "api" : `${args[0]?.text ?? ""} ${args[1]?.text ?? ""}`;
  const spec = Object.hasOwn(ghSpecs, key) ? ghSpecs[key] : undefined;
  if (spec === undefined) return false;
  const operands: string[] = [];
  const rest = args.slice(key === "api" ? 1 : 2);
  for (let index = 0; index < rest.length; index += 1) {
    const text = rest[index].text;
    if (!text.startsWith("-")) {
      operands.push(text);
      continue;
    }
    const equals = text.indexOf("=");
    if (text.startsWith("--") && equals > 0) {
      const check = spec.values[text.slice(0, equals)];
      if (check === undefined || !Object.hasOwn(spec.values, text.slice(0, equals)) || !check(text.slice(equals + 1))) return false;
      continue;
    }
    if (spec.bare.includes(text)) continue;
    if (!Object.hasOwn(spec.values, text)) return false;
    const value = rest[index + 1]?.text;
    if (value === undefined || !spec.values[text](value)) return false;
    index += 1;
  }
  return operands.length <= 1 && spec.operand(operands[0]);
}

// docker: `ps` and `images` listing forms only. No other sub-verb (run, rm, exec, logs, inspect…) passes.
// A `--format` Go template prints fields; `--filter` takes a key=value pair.
const DOCKER_FILTER = /^[\w.-]+=[\w.:/@-]*$/u;

function dockerListReadOnly(args: readonly Word[]): boolean {
  if (args.length === 0 || (args[0].text !== "ps" && args[0].text !== "images")) return false;
  const rest = args.slice(1);
  for (let index = 0; index < rest.length; index += 1) {
    const text = rest[index].text;
    if (text === "-a" || text === "-q" || text === "--all" || text === "--quiet" || text === "--no-trunc" || text === "--digests") continue;
    const value = rest[index + 1]?.text;
    if (text === "-f" || text === "--filter") {
      if (value === undefined || !DOCKER_FILTER.test(value)) return false;
      index += 1;
      continue;
    }
    if (text === "--format") {
      if (value === undefined) return false;
      index += 1;
      continue;
    }
    if (text === "-n" || text === "--last") {
      if (value === undefined || !/^\d+$/u.test(value)) return false;
      index += 1;
      continue;
    }
    return false;
  }
  return true;
}

// ps: a process listing. BSD `e` and `-e` add each process's environment variables, so they are refused.
const PS_WORD = /^(?:a?ux?|ax|-ax|-A|-a|-x)$/u;

function psReadOnly(args: readonly Word[]): boolean {
  for (let index = 0; index < args.length; index += 1) {
    const text = args[index].text;
    if (PS_WORD.test(text)) continue;
    const value = args[index + 1]?.text ?? "";
    if ((text === "-p" && /^\d+(?:,\d+)*$/u.test(value)) || (text === "-o" && /^[a-z%]+(?:,[a-z%]+)*$/u.test(value))) {
      index += 1;
      continue;
    }
    return false;
  }
  return true;
}

function readerAllowed(part: readonly Word[], cwd: string, ctx: ShellContext): boolean {
  const verb = part[0].text;
  const args = part.slice(1);
  if (verb === "git") {
    let rest = part;
    let gitCwd = cwd;
    if (part[1]?.text === "-C" && part[2] !== undefined) {
      gitCwd = resolveTarget(cwd, part[2].text).real;
      rest = [part[0], ...part.slice(3)];
    }
    const sub = rest[1]?.text;
    const tail = rest.slice(2).map((word) => word.text);
    // A repository other than the project's own whose config names a program (a bare repo made in the run) runs it on the next read.
    if (nestedRepoRunsCode(gitCwd, ctx.projectRoot)) return false;
    // Listing forms only: `git branch -D|-d|-f|-m|-c`, a branch name or `git remote add` are not reads.
    if (sub === "branch") return tail.every((text) => gitBranchListing.has(text)) && grantCovers(ctx, gitCwd, "read");
    if (sub === "remote") return localRemoteForm(tail) && grantCovers(ctx, gitCwd, "read");
    if (sub === "rev-parse") return tail.every((text) => /^(?:--(?:show-toplevel|show-prefix|abbrev-ref|short|verify|is-inside-work-tree|git-dir|absolute-git-dir)|-q|HEAD|@)$/u.test(text)) && grantCovers(ctx, gitCwd, "read");
    if (sub === "grep") return grantCovers(ctx, gitCwd, "read") && gitGrepReadOnly(rest.slice(2), gitCwd, ctx);
    if (sub === undefined || !gitReaders.has(sub)) return false;
    if (rest.slice(2).some((word) => /^--(?:output|ext-diff|textconv|exec|upload-pack|config)/u.test(word.text) || word.text === "-c")) return false;
    if (!grantCovers(ctx, gitCwd, "read")) return false;
    return rest.slice(2).every((word) => word.text.startsWith("-") || !word.text.includes("/") || grantCovers(ctx, resolveTarget(gitCwd, word.text).real, "read"));
  }
  // These only print; the lexer has already refused any redirect.
  if (verb === "pwd") return args.every((word) => word.text === "-P" || word.text === "-L") && grantCovers(ctx, cwd, "read");
  if (verb === "echo" || verb === "printf") return grantCovers(ctx, cwd, "read");
  if (verb === "gh") return ghReadOnly(args) && grantCovers(ctx, cwd, "read");
  if (verb === "docker") return dockerListReadOnly(args) && grantCovers(ctx, cwd, "read");
  if (verb === "ps") return psReadOnly(args) && grantCovers(ctx, cwd, "read");
  if (!readers.has(verb)) return false;
  if (verb === "sed" && !sedReadOnly(args)) return false;
  if (verb === "uniq" && args.filter((word) => !word.text.startsWith("-") || word.text === "-").length > 1) return false;
  if (verb === "file" && args.some((word) => /^-(?:[A-Za-z]*C|-c)/u.test(word.text))) return false;
  if (verb === "sort" && !sortFlagsReadOnly(args)) return false;
  if ((verb === "grep" || verb === "egrep" || verb === "fgrep" || verb === "rg") && args.some((word) => /^-(?:[A-Za-z]*f|-file)/u.test(word.text))) return false;
  if (verb === "find" && args.some((word) => /^-(?:exec|execdir|ok|okdir|delete|fprint|fprint0|fprintf|fls)$/u.test(word.text))) return false;
  if ((verb === "rg" || verb === "grep") && args.some((word) => /^--(?:pre|search-zip|hostname-bin)/u.test(word.text))) return false;
  // jq can read the environment (`env`, `$ENV`), its own arguments, and files named on the command line.
  if (verb === "jq" && args.some((word) => /^-L|^--library-path/u.test(word.text) || /(?:^|[^A-Za-z0-9_$])(?:import|include)(?![A-Za-z0-9_])/u.test(word.text))) return false;
  if (verb === "jq" && args.some((word) => /\$ENV|(?<![A-Za-z0-9_$])env(?![A-Za-z0-9_])|input_filename|\$__prog|\$__loc__|^--(?:rawfile|slurpfile|from-file)|^-f$/u.test(word.text))) return false;
  if (!grantCovers(ctx, cwd, "read")) return false;
  return pathWords(verb, args, cwd).every((word) => {
    const target = resolveTarget(cwd, word);
    return !target.dangling && grantCovers(ctx, target.real, "read");
  });
}

const doneCheckShape = /^node [\w./-]+\.(?:mjs|cjs|js)(?: [\w./=-]+)*$/u;

/** The Done-when checks the driver may run itself: `node <script>` with plain arguments, never a shell. */
export function isAllowlistedCheck(command: string | undefined): boolean {
  return command !== undefined && doneCheckShape.test(command);
}

function isDoneCheck(words: readonly Word[], ctx: ShellContext): boolean {
  if (!isAllowlistedCheck(ctx.doneCheck)) return false;
  return words.map((word) => word.text).join(" ") === ctx.doneCheck;
}

const repoScripts = /^(?:test|check|lint|build|typecheck)(?::[\w-]+)?$/u;
const plainPath = /^[\w./-]+$/u;
/** A script name that looks like a release step parks even when it is declared. */
const releaseScriptName = /publish|release|deploy|version|push|tag|bump/iu;
/** A script body that commits, pushes, tags, resets, cleans or configures git, cuts a release, or runs a manager through a variable. */
const releaseScriptBody = /\bgit\s+(?:push|tag|commit|reset|clean|config)\b|\bgh\s+release\b|\bchangeset\s+(?:publish|version)\b|npm_execpath/iu;
const packageManagers = new Set(["npm", "pnpm", "yarn", "bun"]);
const scriptListRunners = new Set(["npm-run-all", "run-s", "run-p"]);
const managerValueFlags = new Set(["--registry", "--tag", "--otp", "--access", "--loglevel", "--userconfig", "--cache", "--scope"]);
/** A flag that sends the manager to another package or to every workspace; the check cannot follow it. */
const otherPackageFlag = /^(?:--prefix|-C|--dir|-w|--workspaces?|--filter|-F|-r|--recursive)(?:=|$)/u;
const releaseSubcommands = new Set(["version", "dist-tag", "publish"]);
const lifecycleScripts = new Set(["test", "t", "start", "stop", "restart"]);
const unfollowedName = /[*?{}$'"`]/u;
const scriptDepthLimit = 3;

/**
 * The script names a body calls, read one simple command at a time by the package manager's subcommand (the first word
 * after the manager that is neither a flag nor a value flag's value; after `yarn npm`, the next one). Undefined when a
 * body releases (`version`, `dist-tag`, `publish`, a git `push`, `tag` or `commit`, a gh or changeset release) or calls what the
 * check cannot follow: another package, a glob or a variable.
 */
function bodyCalls(body: string, scripts: Readonly<Record<string, unknown>>): readonly string[] | undefined {
  if (releaseScriptBody.test(body)) return undefined;
  const calls: string[] = [];
  for (const command of body.split(/&&|\|\||[;|&\n]/u)) {
    const words = command.trim().split(/\s+/u).filter((word) => word !== "");
    const at = words.findIndex((word) => packageManagers.has(word) || scriptListRunners.has(word));
    if (at === -1) continue;
    const rest = words.slice(at + 1);
    if (scriptListRunners.has(words[at])) {
      const names = rest.filter((word) => !word.startsWith("-"));
      if (names.some((name) => unfollowedName.test(name))) return undefined;
      calls.push(...names);
      continue;
    }
    // Any whole word `publish`, `version` or `dist-tag` after the manager parks too, so an unknown value flag cannot hide it.
    if (rest.some((word) => releaseSubcommands.has(word))) return undefined;
    const operands: string[] = [];
    for (let index = 0; index < rest.length; index += 1) {
      const word = rest[index];
      if (otherPackageFlag.test(word)) return undefined;
      if (managerValueFlags.has(word)) index += 1;
      else if (!word.startsWith("-")) operands.push(word);
    }
    const sub = words[at] === "yarn" && operands[0] === "npm" ? operands[1] : operands[0];
    if (sub === undefined) continue;
    if (unfollowedName.test(sub) || releaseSubcommands.has(sub)) return undefined;
    if (sub === "run" || sub === "run-script") {
      const name = operands[1];
      if (name === undefined || unfollowedName.test(name)) return undefined;
      calls.push(name);
    } else if (lifecycleScripts.has(sub)) calls.push(sub === "t" ? "test" : sub);
    else if (words[at] !== "npm" && Object.hasOwn(scripts, sub)) calls.push(sub);
  }
  return calls;
}

function declaredScripts(cwd: string): Readonly<Record<string, unknown>> | undefined {
  try {
    const scripts = (JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8")) as { scripts?: unknown }).scripts;
    return typeof scripts === "object" && scripts !== null && !Array.isArray(scripts) ? scripts as Record<string, unknown> : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A script npm would run for `name`, with its pre and post hooks and every script it calls (to three levels),
 * neither releases nor reaches a script that is not declared. The top-level name may be undeclared (npm then fails).
 */
function scriptBodiesSafe(scripts: Readonly<Record<string, unknown>>, name: string, depth: number): boolean {
  if (depth > scriptDepthLimit) return false;
  for (const hook of [`pre${name}`, name, `post${name}`]) {
    const body = Object.hasOwn(scripts, hook) ? scripts[hook] : undefined;
    if (body === undefined) {
      if (hook === name && depth > 0) return false;
      continue;
    }
    const calls = typeof body === "string" ? bodyCalls(body, scripts) : undefined;
    if (calls === undefined || !calls.every((call) => scriptBodiesSafe(scripts, call, depth + 1))) return false;
  }
  return true;
}

/** True when the folder's package.json script `name` is no release step, by its name or by anything it runs. */
export function repoScriptSafe(cwd: string, name: string): boolean {
  return !releaseScriptName.test(name) && scriptBodiesSafe(declaredScripts(cwd) ?? {}, name, 0);
}

/** The script `name` as npm would run it, hooks included; undefined when package.json does not declare it. */
export function repoScriptText(cwd: string, name: string): string | undefined {
  const scripts = declaredScripts(cwd);
  if (scripts === undefined || !Object.hasOwn(scripts, name)) return undefined;
  return JSON.stringify([`pre${name}`, name, `post${name}`].map((hook) => Object.hasOwn(scripts, hook) ? scripts[hook] : null));
}

/** Plain arguments: words without a path, or paths (also after `=`) that resolve inside the project and the execute grant. */
function plainArgsAllowed(tail: readonly string[], cwd: string, ctx: ShellContext): boolean {
  const inProject = (text: string): boolean => {
    const target = resolveTarget(cwd, text);
    return !target.dangling && within(ctx.projectRoot, target.real) && grantCovers(ctx, target.real, "execute");
  };
  return tail.every((text) => /^[\w.:=@,+-]+$/u.test(text) ? !text.includes("=") || inProject(text.slice(text.indexOf("=") + 1)) : plainPath.test(text) && inProject(text));
}

/**
 * The repository's own test and check commands: `npm test`, `npm run test|check|lint|build|typecheck`, `npm run
 * <script>` for any other script the folder's package.json declares (not release-shaped by name), and `node --test`
 * over project files, run from a project folder that holds its package.json. A script whose body, hooks or named
 * `npm run` steps release (publish, `npm version`, a git `push` or `tag`, ...) or cannot be followed parks. What such a
 * script does otherwise is the author's own code, the residual the docs name. `npm --prefix <dir>` (or `--prefix=<dir>`) is judged
 * as the same command run from <dir>: a plain project folder under the execute grant with its own package.json.
 */
function repoCheckAllowed(words: readonly Word[], cwd: string, ctx: ShellContext): boolean {
  const prefixWord = words[0]?.text === "npm" ? words[1]?.text : undefined;
  if (prefixWord === "--prefix" || prefixWord?.startsWith("--prefix=") === true) {
    const inline = prefixWord !== "--prefix";
    const dir = inline ? prefixWord.slice("--prefix=".length) : words[2]?.text;
    const rest = words.slice(inline ? 2 : 3);
    if (dir === undefined || dir.startsWith("-") || !plainPath.test(dir) || rest[0]?.text.startsWith("--prefix") === true) return false;
    const folder = resolveTarget(cwd, dir);
    if (!folder.exists || folder.dangling || !folder.isDirectory) return false;
    return repoCheckAllowed([words[0], ...rest], folder.real, ctx);
  }
  if (!within(ctx.projectRoot, cwd) || !grantCovers(ctx, cwd, "execute")) return false;
  const texts = words.map((word) => word.text);
  const inProject = (text: string): boolean => {
    const target = resolveTarget(cwd, text);
    return !target.dangling && within(ctx.projectRoot, target.real) && grantCovers(ctx, target.real, "execute");
  };
  const plainTail = (tail: readonly string[]): boolean => plainArgsAllowed(tail, cwd, ctx);
  if (texts[0] === "node" && texts[1] === "--test") {
    const rest = texts.slice(2);
    return rest.every((text) => /^--test-(?:concurrency|reporter|name-pattern)=[\w.*-]+$/u.test(text) || (!text.startsWith("-") && /^[\w./-]+$/u.test(text) && inProject(text)));
  }
  if (texts[0] !== "npm" || !fs.existsSync(path.join(cwd, "package.json"))) return false;
  const scripts = declaredScripts(cwd);
  const declared = (name: string): boolean => scripts !== undefined && Object.hasOwn(scripts, name) && !releaseScriptName.test(name);
  let name: string;
  let tail: string[];
  if (texts[1] === "test" || texts[1] === "t") {
    name = "test";
    tail = texts.slice(2);
  } else if ((texts[1] === "run" || texts[1] === "run-script") && texts[2] !== undefined && (repoScripts.test(texts[2]) || declared(texts[2]))) {
    name = texts[2];
    tail = texts.slice(3);
  } else return false;
  if (scripts !== undefined && !scriptBodiesSafe(scripts, name, 0)) return false;
  if (tail.length === 0) return true;
  return tail[0] === "--" && plainTail(tail.slice(1));
}

// The helper scripts that LitOpenCode's own skills tell the model to run in the middle of a run: the
// lit-adhd board, the lit-team packet, the lit-hijack gate and the lit-plan scaffold, plus two read-only
// checks (the ultra-brainstorm cost line and the lit-humanizer detector; test/own-helper-read-only.test.mjs
// proves each one reads only). The installer ships them in the installed skills folder, which sits outside
// the project and so outside every grant. Exactly these files at exactly that place run like a granted
// script; any other file there, a link in their place, or a copy elsewhere is an ordinary script and parks.
// Arguments still face the grants. The browser-drive probe is left out: it starts the user's own driver.
const ownHelperScripts: readonly (readonly [skill: string, script: string])[] = [
  ["lit-adhd", "rewind.mjs"],
  ["lit-team", "team.mjs"],
  ["lit-hijack", "hijack.mjs"],
  ["lit-plan", "scaffold-plan.mjs"],
  ["ultra-brainstorm", "estimate.mjs"],
  ["lit-humanizer", "detect.mjs"]
];

function isOwnHelperScript(script: string, cwd: string, ctx: ShellContext): boolean {
  const target = resolveTarget(cwd, script);
  if (!target.exists || target.dangling || target.isDirectory) return false;
  return defaultRunPathContext(ctx.projectRoot, cwd).configDirs.some((dir) => {
    const folder = resolveTarget(dir, ".").real;
    return ownHelperScripts.some(([skill, file]) => foldCase(target.real) === foldCase(path.join(folder, "skills", skill, "scripts", file)));
  });
}

/** True for exactly the installed skill helper files above; the zero-touch guard lets a command name them though they sit outside the project. */
export function isOwnHelperPath(target: string, ctx: ShellContext): boolean {
  return isOwnHelperScript(target, ctx.cwd, ctx);
}

function nodeScriptAllowed(words: readonly Word[], cwd: string, ctx: ShellContext): boolean {
  if (words[0]?.text !== "node") return false;
  if (words.length === 2 && (words[1].text === "-v" || words[1].text === "--version")) return true;
  return scriptRunAllowed(words, cwd, ctx);
}

/** `<runner> <script> [args]`: the script and every path-looking argument (also after `=`) under the execute grant. */
function scriptRunAllowed(words: readonly Word[], cwd: string, ctx: ShellContext): boolean {
  const script = words[1];
  if (script === undefined || script.text.startsWith("-")) return false;
  const helper = isOwnHelperScript(script.text, cwd, ctx);
  const paths = [...(helper ? [] : [script.text]), ...words.slice(2).flatMap((word) => {
    if (word.text.startsWith("-")) {
      const value = word.text.includes("=") ? word.text.slice(word.text.indexOf("=") + 1) : "";
      return /^[./]|\//u.test(value) ? [value] : [];
    }
    return /^[./]|\//u.test(word.text) ? [word.text] : [];
  })];
  if (words.slice(2).some((word) => word.text.startsWith("-") && !word.text.includes("=") && word.text.includes("/"))) return false;
  if (!grantCovers(ctx, cwd, "execute")) return false;
  return paths.every((text) => {
    const target = resolveTarget(cwd, text);
    return !target.dangling && grantCovers(ctx, target.real, "execute");
  });
}

const pythonRunners = new Set(["python", "python3"]);

/**
 * A Python project's own runs, judged like `node --test` and `node <script>`: `pytest [args]` and
 * `python|python3 -m pytest [args]` from a project folder under the execute grant, where every word that looks like a
 * path or names an existing one (a `::test` id cut off, a `--flag=value` value too) stays inside the project and the
 * grant, and a flag without `=` that holds a `/` stops it; `python|python3 --version|-V`; and
 * `python|python3 <existing file>.py [args]` like a granted node script. `-c` is held earlier; `-m` with any other
 * module (pip, venv) and a missing script are not these forms.
 */
function pythonRunAllowed(words: readonly Word[], cwd: string, ctx: ShellContext): boolean {
  const texts = words.map((word) => word.text);
  const python = pythonRunners.has(texts[0] ?? "");
  if (python && texts.length === 2 && (texts[1] === "--version" || texts[1] === "-V")) return grantCovers(ctx, cwd, "read");
  // `python -m unittest` is judged like pytest (backlog 9.189); the goal check list in goal-pipeline.ts takes it too.
  const pytestArgs = texts[0] === "pytest" ? texts.slice(1) : python && texts[1] === "-m" && (texts[2] === "pytest" || texts[2] === "unittest") ? texts.slice(3) : undefined;
  if (pytestArgs !== undefined) {
    if (!within(ctx.projectRoot, cwd) || !grantCovers(ctx, cwd, "execute")) return false;
    return pytestArgs.every((text) => {
      if (text.startsWith("-") && !text.includes("=")) return !text.includes("/");
      const value = (text.startsWith("-") ? text.slice(text.indexOf("=") + 1) : text).split("::")[0];
      if (value === "" || !(/^[./]|\//u.test(value) || fs.existsSync(path.resolve(cwd, value)))) return true;
      const target = resolveTarget(cwd, value);
      return !target.dangling && within(ctx.projectRoot, target.real) && grantCovers(ctx, target.real, "execute");
    });
  }
  if (!python || texts[1] === undefined || texts[1].startsWith("-") || !texts[1].endsWith(".py")) return false;
  const target = resolveTarget(cwd, texts[1]);
  if (!target.exists || target.dangling || target.isDirectory) return false;
  return scriptRunAllowed(words, cwd, ctx);
}

const scriptShells = new Set(["bash", "sh", "zsh"]);

/**
 * `bash|sh|zsh <script file> [plain args]`: the operand comes first (no flag, no `-c`, `-s` or bare shell) and is a
 * regular file whose real path, links followed, is inside the project and the execute grant, like a granted node script.
 */
function shellScriptAllowed(words: readonly Word[], cwd: string, ctx: ShellContext): boolean {
  if (!scriptShells.has(words[0]?.text ?? "")) return false;
  const script = words[1]?.text;
  if (script === undefined || script.startsWith("-") || !plainPath.test(script)) return false;
  if (!within(ctx.projectRoot, cwd) || !grantCovers(ctx, cwd, "execute")) return false;
  const target = resolveTarget(cwd, script);
  if (!target.exists || target.dangling || target.isDirectory || !fs.statSync(target.real).isFile()) return false;
  if (!within(ctx.projectRoot, target.real) || !grantCovers(ctx, target.real, "execute")) return false;
  return plainArgsAllowed(words.slice(2).map((word) => word.text), cwd, ctx);
}

function touchesGitDir(projectRoot: string, cwd: string, text: string, target: Resolved): boolean {
  const lexical = path.resolve(cwd, text);
  const segments = [...path.relative(projectRoot, lexical).split(path.sep), ...path.relative(projectRoot, target.real).split(path.sep)];
  return segments.some((segment) => segment.toLowerCase() === ".git");
}

type PathCheck = { readonly ok: true } | { readonly ok: false; readonly refuse?: string };

function localTarget(ctx: ShellContext, cwd: string, text: string, mode: "new-or-existing" | "existing"): PathCheck {
  const target = resolveTarget(cwd, text);
  if (touchesGitDir(ctx.projectRoot, cwd, text, target)) return { ok: false, refuse: "a write inside `.git` is refused" };
  if (target.dangling) return { ok: false };
  if (!within(ctx.projectRoot, target.real)) return { ok: false };
  if (mode === "existing" && !target.exists) return { ok: false };
  return { ok: true };
}

type SegmentClass =
  | { readonly kind: "allow" }
  | { readonly kind: "cd"; readonly cwd: string }
  /** A local step that runs unasked: it only makes new paths under a write grant, or creates or switches a branch. */
  | { readonly kind: "step" }
  | { readonly kind: "B" }
  | { readonly kind: "X"; readonly reason: string }
  | { readonly kind: "refuse"; readonly reason: string };

function readRepoBranch(top: string): string | undefined {
  try {
    let gitDir = path.join(top, ".git");
    const stat = fs.lstatSync(gitDir);
    if (stat.isFile()) {
      const pointer = /^gitdir:[ \t]*(.+?)[ \t]*$/mu.exec(fs.readFileSync(gitDir, "utf8"));
      if (pointer === null) return undefined;
      gitDir = path.resolve(top, pointer[1]);
    }
    const head = /^ref: refs\/heads\/(.+?)\s*$/u.exec(fs.readFileSync(path.join(gitDir, "HEAD"), "utf8"));
    return head?.[1];
  } catch {
    return undefined;
  }
}

function repoTop(cwd: string): string | undefined {
  let current = cwd;
  while (true) {
    if (fs.existsSync(path.join(current, ".git"))) return current;
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

/** A secret, settings file or host home named by a charter commit's file argument, read from `base`. */
function charterSecretReason(text: string, base: string, ctx: ShellContext): string | undefined {
  return pieceReason(text, base, ctx, hostProtectedRoots(ctx.protectedRoots ?? []), defaultRunPathContext(ctx.projectRoot, base), { mutating: false, writing: false, recursive: false });
}

/**
 * A charter commit: `git [-C <chartered repo>] add <files>` or `git [-C <chartered repo>] commit -m|-F …` on the
 * charter's branch. `-C` lets the run commit in its chartered repository even when that is outside the project.
 * Returns allow or refuse; undefined means it is not a charter commit and the call is classified as usual.
 */
function charterCommit(words: readonly Word[], cwd: string, ctx: ShellContext, switchedTo?: string): SegmentClass | undefined {
  if (ctx.charter === undefined || words[0]?.text !== "git") return undefined;
  let base = cwd;
  let rest = words.slice(1);
  if (rest[0]?.text === "-C") {
    if (rest[1] === undefined) return undefined;
    const folder = resolveTarget(cwd, rest[1].text);
    if (!folder.exists || folder.dangling || !folder.isDirectory) return undefined;
    base = folder.real;
    rest = rest.slice(2);
  }
  const sub = rest[0]?.text;
  if (sub !== "add" && sub !== "commit") return undefined;
  const top = repoTop(base);
  if (top === undefined) return undefined;
  let repo: string;
  let charterRepo: string;
  try {
    repo = fs.realpathSync(top);
    charterRepo = fs.realpathSync(path.resolve(ctx.projectRoot, ctx.charter.repo));
  } catch {
    return undefined;
  }
  if (foldCase(repo) !== foldCase(charterRepo)) return undefined;
  // The branch is read from `.git` HEAD at call time, so a checkout of another branch loses the grant; a switch
  // earlier in the same line has not happened yet, so its branch counts instead.
  if ((switchedTo ?? readRepoBranch(top)) !== ctx.charter.branch) return undefined;
  const args = rest.slice(1);
  if (sub === "add") return charterAdd(args, base, ctx, repo);
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index].text;
    if (flag === "-m" || flag === "-F") {
      if (args[index + 1] === undefined) return undefined;
      if (flag === "-F") {
        const text = args[index + 1].text;
        const secret = charterSecretReason(text, base, ctx);
        if (secret !== undefined) return { kind: "refuse", reason: `the commit message file is refused: ${secret}` };
        const file = resolveTarget(base, text);
        if (!file.exists || file.dangling || file.isDirectory) return undefined;
        // The message may come from the repo, the run's own state folder or this session's scratch folders.
        const stateFolders = (ctx.protectedRoots ?? []).map((root) => path.dirname(root));
        if (!within(repo, file.real) && !isOwnFolder(ctx, file.real) && !stateFolders.some((folder) => within(folder, file.real))) return undefined;
      }
      index += 1;
      continue;
    }
    if (flag === "-a" || flag === "-q" || flag === "-aq" || flag === "-qa") continue;
    return undefined;
  }
  return args.some((word) => word.text === "-m" || word.text === "-F") ? { kind: "allow" } : undefined;
}

/**
 * `git add` under a charter: named files of the chartered repo, inside or outside the project; `:/` and other magic are
 * refused. A named folder counts as the files git would stage from it, each judged like a named file.
 */
function charterAdd(files: readonly Word[], base: string, ctx: ShellContext, repo: string): SegmentClass | undefined {
  const named = files.filter((word) => word.text !== "--");
  if (named.some((word) => word.text.startsWith(":"))) return { kind: "refuse", reason: "a pathspec such as `:/` reaches the whole repository and is refused under a charter" };
  if (named.length === 0) return undefined;
  for (const word of named) {
    if (word.text.startsWith("-") || word.text === "." || word.text === "*") return undefined;
    const secret = charterSecretReason(word.text, base, ctx);
    if (secret !== undefined) return { kind: "refuse", reason: secret };
    const target = resolveTarget(base, word.text);
    if (!target.exists || target.dangling) return undefined;
    if (touchesGitDir(repo, base, word.text, target) || touchesGitDir(ctx.projectRoot, base, word.text, target)) return undefined;
    if (!within(repo, target.real)) return undefined;
    if (target.isDirectory) {
      const listed = folderAddFiles(base, word.text);
      if (listed === undefined) return undefined;
      for (const name of listed) {
        const file = path.join(repo, name);
        if (FOLDER_SECRET.test(name)) return { kind: "refuse", reason: `the folder holds a secret or credential file (${name})` };
        const fileSecret = charterSecretReason(file, base, ctx);
        if (fileSecret !== undefined) return { kind: "refuse", reason: `the folder holds ${name}: ${fileSecret}` };
        const inside = resolveTarget(base, file);
        if (!inside.exists || inside.dangling || inside.isDirectory) return undefined;
        if (touchesGitDir(repo, base, file, inside) || touchesGitDir(ctx.projectRoot, base, file, inside)) return undefined;
        if (!within(repo, inside.real)) return undefined;
      }
    }
  }
  return { kind: "allow" };
}

const MAX_FOLDER_ADD_FILES = 2000;
// Secret and credential names a folder add refuses, beyond the shell's own protected spellings.
const FOLDER_SECRET = /(?:^|\/)(?:\.env(?:\.[\w.-]*)?|id_[a-z0-9]+(?:\.pub)?|[^/]*\.(?:pem|key|p12|pfx|keystore|jks)|\.netrc|\.npmrc|\.pypirc|\.git-credentials|\.?credentials(?:\.json)?)$/iu;

/**
 * The files `git add <folder>` would stage, relative to the repository top: tracked ones and untracked ones that are
 * not ignored. `ls-files` runs no clean filter, hook or file monitor a repository config could name (`add --dry-run`
 * would run the filters), and the name is taken literally. Undefined when git fails or the list passes the cap.
 */
function folderAddFiles(base: string, folder: string): readonly string[] | undefined {
  const list = (extra: readonly string[]) => spawnSync("git", ["--literal-pathspecs", "--no-optional-locks", "-c", "core.fsmonitor=false", "-C", base, "ls-files", "-z", "--full-name", ...extra, "--", folder], {
    encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 4 * 1024 * 1024
  });
  const tracked = list([]);
  const untracked = list(["-o", "--exclude-standard"]);
  if (tracked.status !== 0 || untracked.status !== 0) return undefined;
  const names = [...new Set(`${tracked.stdout}${untracked.stdout}`.split("\0").filter((name) => name !== ""))];
  return names.length > MAX_FOLDER_ADD_FILES ? undefined : names;
}

function gitAddFilesOk(files: readonly Word[], cwd: string, ctx: ShellContext, repo: string): boolean {
  const named = files.filter((word) => word.text !== "--");
  if (named.length === 0) return false;
  return named.every((word) => {
    if (word.text.startsWith("-") || word.text === "." || word.text === "*") return false;
    const target = resolveTarget(cwd, word.text);
    if (!target.exists || target.dangling || target.isDirectory) return false;
    if (touchesGitDir(ctx.projectRoot, cwd, word.text, target)) return false;
    return within(repo, target.real) && within(ctx.projectRoot, target.real);
  });
}

function writeGranted(ctx: ShellContext, real: string): boolean {
  return within(ctx.projectRoot, real) && ctx.grants.some((grant) => grant.action === "write" && within(grant.root, real));
}

/** The chartered repository's real path, when the run has a charter and the folder exists. */
function charterRepoReal(ctx: ShellContext): string | undefined {
  if (ctx.charter === undefined) return undefined;
  try {
    return fs.realpathSync(path.resolve(ctx.projectRoot, ctx.charter.repo));
  } catch {
    return undefined;
  }
}

const branchName = /^[A-Za-z0-9][\w./-]*$/u;

/**
 * Local git steps a run takes unasked: `git switch -c <new>`, `git switch <branch>`, `git checkout -b <new>`, and
 * `git mv <source> <new path>` inside the project. A switch back or a move back undoes each. The repository must sit
 * inside the project (or be the chartered one) and the project must be under a write grant. Undefined: not such a step.
 */
function gitLocalStep(words: readonly Word[], cwd: string, ctx: ShellContext): SegmentClass | undefined {
  const [sub, ...rest] = words.slice(1).map((word) => word.text);
  if (sub !== "switch" && sub !== "checkout" && sub !== "mv") return undefined;
  const top = repoTop(cwd);
  let repo: string;
  try {
    if (top === undefined) return undefined;
    repo = fs.realpathSync(top);
  } catch {
    return undefined;
  }
  if (!within(ctx.projectRoot, repo) && foldCase(repo) !== foldCase(charterRepoReal(ctx) ?? "")) return undefined;
  if (!writeGranted(ctx, ctx.projectRoot)) return undefined;
  const branch = (name: string | undefined): boolean => name !== undefined && branchName.test(name) && !name.includes("..") && !name.endsWith("/") && !name.endsWith(".lock");
  if (sub === "switch") return (rest.length === 2 && rest[0] === "-c" && branch(rest[1])) || (rest.length === 1 && branch(rest[0])) ? { kind: "step" } : undefined;
  if (sub === "checkout") return rest.length === 2 && rest[0] === "-b" && branch(rest[1]) ? { kind: "step" } : undefined;
  // git mv: no flag (so no -f), one source inside the project, a destination that does not exist yet.
  if (rest.length !== 2 || rest.some((text) => text.startsWith("-"))) return undefined;
  const source = localTarget(ctx, cwd, rest[0], "existing");
  if (!source.ok) return source.refuse === undefined ? undefined : { kind: "refuse", reason: source.refuse };
  const destination = resolveTarget(cwd, rest[1]);
  if (touchesGitDir(ctx.projectRoot, cwd, rest[1], destination)) return { kind: "refuse", reason: "a write inside `.git` is refused" };
  if (destination.exists || destination.dangling || !writeGranted(ctx, destination.real) || !writeGranted(ctx, resolveTarget(cwd, rest[0]).real)) return undefined;
  return { kind: "step" };
}

function classifySegment(segment: Segment, cwd: string, ctx: ShellContext, switchedTo?: string): SegmentClass {
  const words = segment.words;
  const verb = words[0].text;
  if (segment.pipes.length > 0) {
    if (segment.pipes.length > 4) return { kind: "X", reason: "more than four filters" };
    if (!readerAllowed(words, cwd, ctx)) return { kind: "X", reason: "the first command of the pipe is not an allowed reader" };
    for (const filter of segment.pipes) {
      if (!filters.has(filter[0].text) || !readerAllowed(filter, cwd, ctx)) return { kind: "X", reason: `\`${filter[0].text}\` is not a read filter` };
    }
    return { kind: "allow" };
  }
  if (verb === "cd") {
    if (words.length === 1) return { kind: "refuse", reason: "a bare `cd` goes to a home folder" };
    if (words.length > 2) return { kind: "X", reason: "`cd` takes one folder" };
    const target = resolveTarget(cwd, words[1].text);
    if (!target.exists || target.dangling || !target.isDirectory) return { kind: "X", reason: "the folder does not exist" };
    return { kind: "cd", cwd: target.real };
  }
  if (isDoneCheck(words, ctx)) return { kind: "allow" };
  if (readerAllowed(words, cwd, ctx)) return { kind: "allow" };
  if (nodeScriptAllowed(words, cwd, ctx)) return { kind: "allow" };
  if (pythonRunAllowed(words, cwd, ctx)) return { kind: "allow" };
  if (shellScriptAllowed(words, cwd, ctx)) return { kind: "allow" };
  if (repoCheckAllowed(words, cwd, ctx)) return { kind: "allow" };
  const charter = charterCommit(words, cwd, ctx, switchedTo);
  if (charter !== undefined) return charter;
  const args = words.slice(1).map((word) => word.text);
  // A file step whose every target is a new path under a write grant is undone by deleting it, so it runs unasked.
  const fresh = (targets: readonly string[]): SegmentClass => targets.every((text) => {
    const target = resolveTarget(cwd, text);
    return !target.exists && writeGranted(ctx, target.real);
  }) ? { kind: "step" } : { kind: "B" };
  if (verb === "touch") {
    if (args.length === 0 || args.some((arg) => arg.startsWith("-"))) return { kind: "X", reason: "`touch` with flags" };
    for (const arg of args) {
      const check = localTarget(ctx, cwd, arg, "new-or-existing");
      if (!check.ok) return check.refuse === undefined ? { kind: "X", reason: "a path is not a plain project path" } : { kind: "refuse", reason: check.refuse };
    }
    return fresh(args);
  }
  if (verb === "mkdir") {
    const operands = args.filter((arg) => arg !== "-p");
    if (operands.length === 0 || operands.some((arg) => arg.startsWith("-"))) return { kind: "X", reason: "`mkdir` with flags other than -p" };
    for (const arg of operands) {
      const check = localTarget(ctx, cwd, arg, "new-or-existing");
      if (!check.ok) return check.refuse === undefined ? { kind: "X", reason: "a path is not a plain project path" } : { kind: "refuse", reason: check.refuse };
    }
    return fresh(operands);
  }
  if (verb === "cp" || verb === "mv") {
    const allowedFlags = verb === "cp" ? new Set(["-r", "-R", "-p"]) : new Set<string>();
    const flags = args.filter((arg) => arg.startsWith("-"));
    if (flags.some((flag) => !allowedFlags.has(flag))) return { kind: "X", reason: `\`${verb}\` with flags` };
    const operands = args.filter((arg) => !arg.startsWith("-"));
    if (operands.length < 2) return { kind: "X", reason: `\`${verb}\` needs a source and a destination` };
    const destination = operands[operands.length - 1];
    const sources = operands.slice(0, -1);
    for (const source of sources) {
      const check = localTarget(ctx, cwd, source, "existing");
      if (!check.ok) return check.refuse === undefined ? { kind: "X", reason: "a source is not a plain project path" } : { kind: "refuse", reason: check.refuse };
    }
    const target = resolveTarget(cwd, destination);
    if (touchesGitDir(ctx.projectRoot, cwd, destination, target)) return { kind: "refuse", reason: "a write inside `.git` is refused" };
    if (target.dangling || !within(ctx.projectRoot, target.real)) return { kind: "X", reason: "the destination is not a plain project path" };
    if (target.exists) {
      if (!target.isDirectory) return { kind: "X", reason: "the destination exists and would be overwritten" };
      for (const source of sources) {
        const inside = resolveTarget(target.real, path.basename(source));
        if (inside.exists || touchesGitDir(ctx.projectRoot, target.real, path.basename(source), inside)) return { kind: "X", reason: "the destination exists and would be overwritten" };
      }
    } else if (sources.length > 1) {
      return { kind: "X", reason: "several sources need an existing folder" };
    }
    // Nothing is overwritten here; `mv` also needs the write grant over what it takes away.
    const placed = target.exists ? sources.map((source) => path.join(target.real, path.basename(source))) : [target.real];
    const changed = verb === "mv" ? [...placed, ...sources.map((source) => resolveTarget(cwd, source).real)] : placed;
    return changed.every((real) => writeGranted(ctx, real)) ? { kind: "step" } : { kind: "B" };
  }
  if (verb === "git") {
    const step = gitLocalStep(words, cwd, ctx);
    if (step !== undefined) return step;
  }
  if (verb === "git" && words[1]?.text === "add") {
    const top = repoTop(cwd);
    let repo: string | undefined;
    try {
      repo = top === undefined ? undefined : fs.realpathSync(top);
    } catch {
      repo = undefined;
    }
    if (repo !== undefined && gitAddFilesOk(words.slice(2), cwd, ctx, repo)) return { kind: "B" };
    return { kind: "X", reason: "`git add` of something other than named files" };
  }
  return { kind: "X", reason: `\`${verb}\` is not on the tier-B list` };
}

function selfCheckPart(segment: Segment, cwd: string, ctx: ShellContext): "keep" | "drop" | undefined {
  const verb = segment.words[0].text;
  if (segment.redirects.some((redirect) => !allowedRedirects.has(redirect))) return undefined;
  if (verb === "echo" || verb === "printf" || verb === "true" || verb === "false" || verb === "exit") return "drop";
  if (segmentHold(segment) !== undefined) return undefined;
  if (isDoneCheck(segment.words, ctx) && segment.pipes.length === 0) return "keep";
  const kind = classifySegment(segment, cwd, ctx).kind;
  return kind === "allow" ? "keep" : undefined;
}

function partText(segment: Segment): string {
  const quote = (word: Word): string => /^[\w./=:@%+,-]+$/u.test(word.text) ? word.text : `'${word.text.replaceAll("'", "'\\''")}'`;
  return [segment.words, ...segment.pipes].map((part) => part.map(quote).join(" ")).join(" | ");
}

function parked(tier: "B" | "X", reason: string, outward: boolean, hold?: string): ShellVerdict {
  return { kind: "park", tier, reason, outward, ...(hold === undefined ? {} : { hold }) };
}

/** `git ls-remote` with only a listing flag and one plain remote name: no URL, no `ext::`, no `--upload-pack`, no global `-c`. */
function isLsRemoteStep(segment: Segment): boolean {
  const words = segment.words;
  if (segment.pipes.length > 0 || segment.redirects.length > 0 || words[0]?.text !== "git" || words[1]?.text !== "ls-remote") return false;
  const rest = words.slice(2).map((word) => word.text);
  const flags = rest.filter((text) => text.startsWith("-"));
  const names = rest.filter((text) => !text.startsWith("-"));
  return flags.every((flag) => /^(?:--heads|--tags|--refs|-q|--quiet|--exit-code)$/u.test(flag)) && names.length === 1 && /^[\w.@-]+$/u.test(names[0]);
}

const lsRemoteReason = "it asks the remote which refs exist and changes nothing; go on with the next step of the row (for example the push, which parks on its own)";

/** `echo "<label>:$?"`: a literal word label inside double quotes, `$?` the only `$`, one argument, no redirect or pipe. */
function isStatusLabel(segment: Segment): boolean {
  const [verb, label, ...more] = segment.words;
  if (verb?.text !== "echo" || label === undefined || more.length > 0 || segment.pipes.length > 0 || segment.redirects.length > 0) return false;
  return label.flags.size === 1 && label.flags.has("dollar") && /^[A-Za-z][A-Za-z0-9_-]*:\$\?$/u.test(label.text);
}

/**
 * One `git ls-remote <name>` among `&&` steps that are readers or plain `echo` labels parks as B; any other step leaves the old verdict.
 * A status label `; echo "<label>:$?"` may follow a step that is not itself a label; every other `;` leaves the old verdict.
 */
function lsRemoteChain(segments: readonly Segment[], separators: readonly string[], cwd: string, ctx: ShellContext): ShellVerdict | undefined {
  if (segments.length > 8 || segments.filter(isLsRemoteStep).length !== 1) return undefined;
  const labels = segments.map(isStatusLabel);
  for (let index = 0; index < segments.length; index += 1) {
    const separator = index === 0 ? "" : separators[index - 1];
    if (labels[index] ? separator !== ";" || index === 0 || labels[index - 1] : separator !== "" && separator !== "&&") return undefined;
  }
  for (const [index, segment] of segments.entries()) {
    if (labels[index]) continue;
    if (segmentHold(segment) !== undefined || segment.redirects.length > 0) return undefined;
    if (isLsRemoteStep(segment)) continue;
    if (segment.words[0]?.text === "echo" && segment.pipes.length === 0) continue;
    if (segment.words[0]?.text === "cd" || classifySegment(segment, cwd, ctx).kind !== "allow") return undefined;
  }
  return parked("B", lsRemoteReason, false);
}

function outwardText(command: string, ctx: ShellContext): boolean {
  const lexed = lex(command);
  const split = splitSegments(lexed.tokens);
  if ("problem" in split) return /\b(?:git|curl|wget|ssh|scp|rsync|gh|npm|npx|pnpm|yarn|bun|make|rm|unlink|docker|aws)\b/u.test(command);
  let cwd = ctx.cwd;
  for (const segment of split.segments) {
    for (const part of [segment.words, ...segment.pipes]) if (isOutwardWords(part, ctx.projectRoot, cwd)) return true;
    if (segment.words[0]?.text === "cd" && segment.words[1] !== undefined) cwd = resolveTarget(cwd, segment.words[1].text).real;
  }
  return false;
}

const outsideReadHint = "it reads outside the run's read grants, so it was not run and was not stored; read inside the project or a granted folder, or add that folder to the plan's `Scope roots:` line (read) and start the run again";

function readsOnlyOutsideGrants(segments: readonly Segment[], ctx: ShellContext): boolean {
  const wide: ShellContext = { ...ctx, grants: [...ctx.grants, { action: "read", root: path.parse(ctx.cwd).root }] };
  let cwd = ctx.cwd;
  for (const segment of segments) {
    const result = classifySegment(segment, cwd, wide);
    if (result.kind === "cd") cwd = result.cwd;
    else if (result.kind !== "allow") return false;
  }
  return true;
}

// ---------------------------------------------------------------------------------------------
// A second reading by what the line does. The word parser above holds globs, `$` and loops, and parks `;` and `||`.
// Such a line is tokenized once more: unquoted globs are expanded against the disk (each match then faces the
// protected check), a flat `for NAME in …; do …; done` is unrolled with NAME bound to each item, a flat
// `while|until …; do …; done` wait loop is split into its commands, a `cd <granted dir>` joined by `&&` moves the folder
// later commands (and their globs) are judged in, and every command that results is judged on its concrete words. The
// line runs now only when each command is a reader in its read-only form, a quiet verb (`date`, `sleep`, `docker ps`,
// `test`, ...) or `node --check` (or `-c`) on a granted file. A `cd` inside a loop or after `;`/`||`/`|`, background `&`,
// `$(…)`, `${…}`, backticks, `!`, escapes, braces, `~`, other redirects, nested loops, an unbound variable and a glob that
// matches nothing are not read here; the word parser's verdict then stands.

type MeaningWord = { readonly text: string; readonly glob?: string };
type MeaningToken = MeaningWord | { readonly op: string };

const meaningCommandLimit = 64;
const meaningGlobLimit = 256;
const meaningKeywords = new Set(["do", "done", "if", "then", "else", "elif", "fi", "while", "until", "case", "esac", "select", "function", "in", "time", "coproc"]);

function meaningTokens(line: string): readonly MeaningToken[] | undefined {
  const out: MeaningToken[] = [];
  let text: string | undefined;
  let glob = "";
  let globbed = false;
  let quote: "'" | "\"" | undefined;
  const push = (): void => {
    if (text !== undefined) out.push(globbed && text !== "[" && text !== "]" ? { text, glob } : { text });
    text = undefined;
    glob = "";
    globbed = false;
  };
  const add = (char: string, literal: boolean): void => {
    text = (text ?? "") + char;
    glob += literal && /[*?[\]\\]/u.test(char) ? `\\${char}` : char;
  };
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (/[\u0000-\u0008\u000b-\u001f\u007f]/u.test(char)) return undefined;
    if (quote === "'") {
      if (char === "'") quote = undefined;
      else add(char, true);
      continue;
    }
    if (char === "$") {
      const name = /^\$([A-Za-z_][A-Za-z0-9_]*)/u.exec(line.slice(index));
      if (name === null) return undefined;
      text = `${text ?? ""}\u0000${name[1]}\u0000`;
      glob += `\u0000${name[1]}\u0000`;
      index += name[0].length - 1;
      continue;
    }
    if (quote === "\"") {
      if (char === "\"") quote = undefined;
      else if (char === "`" || char === "\\") return undefined;
      else add(char, true);
      continue;
    }
    if (char === " " || char === "\t") { push(); continue; }
    if (char === "'" || char === "\"") { text ??= ""; quote = char; continue; }
    if (char === "\n") { push(); out.push({ op: ";" }); continue; }
    if (char === "&" && line[index + 1] === "&") { push(); out.push({ op: "&&" }); index += 1; continue; }
    if (char === "|" && line[index + 1] === "|") { push(); out.push({ op: "||" }); index += 1; continue; }
    if (char === "|" && line[index + 1] !== "&") { push(); out.push({ op: "|" }); continue; }
    if (char === ";") { push(); out.push({ op: ";" }); continue; }
    // Only the two stderr forms the word parser also allows; any other redirect is not read here.
    const discard = text === undefined ? /^2>(?:&1|\/dev\/null)(?=[ \t;|&\n]|$)/u.exec(line.slice(index)) : null;
    if (discard !== null) { index += discard[0].length - 1; continue; }
    // zsh reads `=cmd` at a word's start as a program path, `^` as a negated glob and `!` as history.
    if ("`\\(){}<>~#!^&|".includes(char) || (char === "=" && text === undefined)) return undefined;
    if (char === "*" || char === "?" || char === "[") globbed = true;
    add(char, false);
  }
  if (quote !== undefined) return undefined;
  push();
  return out;
}

function meaningGlob(pattern: string, cwd: string): readonly string[] | undefined {
  if (pattern.includes("[[:") || pattern.includes("**")) return undefined;
  const segment = (part: string): RegExp => new RegExp(`^${part.replace(/\\(.)|([*?])|(\[!?)|([.+^${}()|\]/])/gu, (_match, escaped: string | undefined, wild: string | undefined, open: string | undefined, special: string | undefined) => {
    if (escaped !== undefined) return escaped.replace(/[.*+?^${}()|[\]\\/]/gu, "\\$&");
    if (wild !== undefined) return wild === "*" ? "[^/]*" : "[^/]";
    if (open !== undefined) return open === "[!" ? "[^" : "[";
    return special === "]" ? "]" : `\\${special}`;
  })}$`, "u");
  let paths = [pattern.startsWith("/") ? "/" : ""];
  for (const part of pattern.split("/")) {
    if (part === "") continue;
    const next: string[] = [];
    for (const base of paths) {
      const join = (name: string): string => base === "" ? name : base.endsWith("/") ? `${base}${name}` : `${base}/${name}`;
      if (!/(?<!\\)[*?[]/u.test(part)) {
        next.push(join(part.replace(/\\(.)/gu, "$1")));
        continue;
      }
      let names: string[] = [];
      try {
        names = fs.readdirSync(path.resolve(cwd, base === "" ? "." : base)).sort();
      } catch { // no-excuse-ok: catch -- a part under a file or a missing folder matches nothing, as in the shell.
      }
      const test = segment(part);
      for (const name of names) if ((!name.startsWith(".") || part.startsWith(".")) && test.test(name)) next.push(join(name));
    }
    paths = next;
    if (paths.length > meaningGlobLimit) return undefined;
  }
  return paths.filter((candidate) => fs.existsSync(path.resolve(cwd, candidate)));
}

/** A word's values once `bound` is applied and an unquoted glob expanded; undefined for any form not read here. */
function meaningValues(word: MeaningWord, bound: Readonly<Record<string, string>> | undefined, cwd: string): readonly string[] | undefined {
  let unbound = false;
  const apply = (value: string, escape: boolean): string => value.replace(/\u0000(\w+)\u0000/gu, (_match, name: string) => {
    if (bound === undefined || !Object.hasOwn(bound, name)) {
      unbound = true;
      return "";
    }
    return escape ? bound[name].replace(/[*?[\]\\]/gu, "\\$&") : bound[name];
  });
  const text = apply(word.text, false);
  if (unbound) return undefined;
  if (word.glob === undefined) return [text];
  let hits: readonly string[] | undefined;
  try {
    hits = meaningGlob(apply(word.glob, true), cwd);
  } catch {
    return undefined;
  }
  // A match that would reach the command as a flag, or no match at all, is not read here.
  if (hits === undefined || hits.length === 0 || hits.some((hit) => hit.startsWith("-"))) return undefined;
  return hits;
}

/** One command of a line: its words, the folder it runs in, and whether it is a followed `cd`. */
type MeaningCommand = { readonly words: readonly string[]; readonly cwd: string; readonly cd?: true };

const loopHeads = new Set(["for", "while", "until", "cd"]);

/**
 * The commands of a line, flat `for` loops unrolled and flat `while|until <list>; do <list>; done` loops split into
 * their commands; undefined for any form not read here. A `cd <dir>` is followed only through `&&`: the joins before it
 * may be `;` or `&&`, every join after it must be `&&`, and globs after it expand in the folder it names.
 */
function meaningCommands(line: string, cwd: string): readonly MeaningCommand[] | undefined {
  const tokens = meaningTokens(line);
  if (tokens === undefined) return undefined;
  const parts: MeaningWord[][] = [[]];
  const ops: string[] = [];
  for (const token of tokens) {
    if ("op" in token) {
      ops.push(token.op);
      parts.push([]);
    } else parts[parts.length - 1].push(token);
  }
  // A trailing `;` (or newline) leaves an empty last part; any other empty part is not read here.
  if (parts.length > 1 && parts[parts.length - 1].length === 0 && ops[ops.length - 1] === ";") parts.pop();
  if (parts.some((part) => part.length === 0)) return undefined;
  const out: MeaningCommand[] = [];
  let here = cwd;
  const add = (words: readonly MeaningWord[], bound?: Readonly<Record<string, string>>): boolean => {
    const list: string[] = [];
    for (const word of words) {
      const values = meaningValues(word, bound, here);
      if (values === undefined) return false;
      list.push(...values);
    }
    out.push({ words: list, cwd: here });
    return out.length <= meaningCommandLimit;
  };
  const plainHead = (words: readonly MeaningWord[], names: ReadonlySet<string>): boolean => words[0]?.glob === undefined && names.has(words[0]?.text ?? "");
  for (let index = 0; index < parts.length; index += 1) {
    const [head, name, keyword, ...items] = parts[index];
    if (plainHead(parts[index], new Set(["cd"]))) {
      if (parts[index].length !== 2 || ops.slice(0, index).some((op) => op !== ";" && op !== "&&") || ops.slice(index).some((op) => op !== "&&")) return undefined;
      const folder = meaningValues(name, undefined, here);
      if (folder?.length !== 1) return undefined;
      const target = resolveTarget(here, folder[0]);
      if (!target.exists || target.dangling || !target.isDirectory) return undefined;
      out.push({ words: ["cd", folder[0]], cwd: here, cd: true });
      here = target.real;
      continue;
    }
    if (plainHead(parts[index], new Set(["while", "until"]))) {
      // while|until COND ; do BODY ; done, with no loop or `cd` inside: each command is judged like any other.
      const doAt = parts.findIndex((words, at) => at > index && plainHead(words, new Set(["do"])));
      if (doAt === -1 || ops[doAt - 1] !== ";" || parts[doAt].length < 2) return undefined;
      const end = parts.findIndex((words, at) => at > doAt && words.length === 1 && words[0].text === "done");
      if (end === -1 || ops[end - 1] !== ";") return undefined;
      const lists = [parts[index].slice(1), ...parts.slice(index + 1, doAt), parts[doAt].slice(1), ...parts.slice(doAt + 1, end)];
      if (lists.some((words) => words.length === 0 || plainHead(words, loopHeads) || plainHead(words, meaningKeywords))) return undefined;
      for (const words of lists) if (!add(words)) return undefined;
      index = end;
      continue;
    }
    if (head.glob === undefined && head.text !== "for") {
      if (meaningKeywords.has(head.text) || !add(parts[index])) return undefined;
      continue;
    }
    if (head.glob !== undefined) {
      if (!add(parts[index])) return undefined;
      continue;
    }
    // for NAME in ITEMS ; do BODY ; done, where each item is one plain value and BODY holds no compound command.
    if (name === undefined || !/^[A-Za-z_]\w*$/u.test(name.text) || keyword?.text !== "in" || ops[index] !== ";") return undefined;
    const values: string[] = [];
    for (const item of items) {
      const expanded = meaningValues(item, undefined, cwd);
      if (expanded === undefined) return undefined;
      values.push(...expanded);
    }
    if (values.length === 0 || values.some((value) => /[\s*?[\]]/u.test(value))) return undefined;
    const open = parts[index + 1];
    if (open?.[0]?.text !== "do" || open.length < 2) return undefined;
    const end = parts.findIndex((words, at) => at > index + 1 && words.length === 1 && words[0].text === "done");
    if (end === -1 || ops[end - 1] !== ";") return undefined;
    const body = [open.slice(1), ...parts.slice(index + 2, end)];
    if (body.some((words) => plainHead(words, loopHeads) || plainHead(words, meaningKeywords))) return undefined;
    for (const value of values) for (const words of body) if (!add(words, { [name.text]: value })) return undefined;
    index = end;
  }
  return out;
}

const dockerReads = new Set(["ps", "images", "version", "info", "stats"]);

/** Verbs that print and touch no file, in the forms that keep them so; `test` and `[` read the paths they name. */
function quietVerb(words: readonly string[], cwd: string, ctx: ShellContext): boolean {
  const [verb, ...args] = words;
  const readable = (text: string): boolean => {
    if (!text.includes("/") && !fs.existsSync(path.resolve(cwd, text))) return true;
    const target = resolveTarget(cwd, text);
    return !target.dangling && grantCovers(ctx, target.real, "read");
  };
  switch (verb) {
    case "date": return args.every((arg) => /^(?:-u|--utc|-R|--rfc-email|\+.*)$/u.test(arg));
    case "true": case "false": case "whoami": case "hostname": return args.length === 0;
    case "sleep": return args.length === 1 && /^\d+(?:\.\d+)?[smhd]?$/u.test(args[0]);
    case "uname": case "id": return args.every((arg) => /^-[A-Za-z]+$/u.test(arg));
    case "basename": case "dirname": case "which": return true;
    // `pmset -g` only prints power settings; `caffeinate -t N` with no command only keeps the machine awake.
    case "pmset": return args[0] === "-g" && args.length <= 2 && args.slice(1).every((arg) => /^[a-z]+$/u.test(arg));
    case "caffeinate": {
      const at = args.indexOf("-t");
      return at >= 0 && /^\d+$/u.test(args[at + 1] ?? "") && args.every((arg, index) => index === at + 1 || /^-[dimsu]$|^-t$/u.test(arg));
    }
    // `docker inspect` and `docker logs` can print a container's secrets, so they are not here.
    case "docker": return (args.length === 1 && dockerReads.has(args[0])) || (args.length === 2 && args[0] === "system" && args[1] === "df");
    case "test": case "[": {
      if (verb === "[" && args.at(-1) !== "]") return false;
      return args.filter((arg) => !arg.startsWith("-") && !["!", "=", "!=", "]"].includes(arg)).every(readable);
    }
    case "node": return args.length === 2 && (args[0] === "--check" || args[0] === "-c") && readable(args[1]) && fs.existsSync(path.resolve(cwd, args[1]));
    default: return false;
  }
}

/** A line every command of which only reads, once globs and flat loops are expanded: allow; a protected path: refuse. */
function readByMeaning(command: string, ctx: ShellContext): ShellVerdict | undefined {
  if (typeof command !== "string" || command.length > 32_768) return undefined;
  const commands = meaningCommands(command, ctx.cwd);
  if (commands === undefined || commands.length === 0) return undefined;
  const quote = (text: string): string => /^[\w./=:@%+,-]+$/u.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`;
  for (const { words, cwd, cd } of commands) {
    if (words.length === 0 || (words[0] === "cd" && cd !== true) || /^[A-Za-z_][A-Za-z0-9_]*=/u.test(words[0])) return undefined;
    const refused = protectedReason(words.map(quote).join(" "), cwd, ctx);
    if (refused !== undefined) return { kind: "refuse", reason: refused };
  }
  for (const { words, cwd, cd } of commands) {
    // A followed `cd` must land inside the read grants; every command after it is judged in that folder.
    if (cd === true) {
      if (!grantCovers(ctx, resolveTarget(cwd, words[1]).real, "read")) return undefined;
      continue;
    }
    if (quietVerb(words, cwd, ctx)) continue;
    const part: Word[] = words.map((text) => ({ kind: "word", text, flags: new Set<WordFlag>() }));
    if (heldVerbs.has(words[0]) || shells.has(words[0]) || !readerAllowed(part, cwd, ctx)) return undefined;
  }
  return { kind: "allow", reason: "every command only reads, once globs and loops are expanded" };
}

export function classifyShellCommand(command: string, ctx: ShellContext): ShellVerdict {
  const shaped = classifyByShape(command, ctx);
  if (shaped.kind === "allow" || shaped.kind === "refuse") return shaped;
  return readByMeaning(command, ctx) ?? shaped;
}

function classifyByShape(command: string, ctx: ShellContext): ShellVerdict {
  if (typeof command !== "string" || command.trim() === "") return parked("X", "an empty command", false, "an empty step");
  const refused = protectedReason(command, ctx.cwd, ctx);
  if (refused !== undefined) return { kind: "refuse", reason: refused };
  if (printsCredential(command)) return { kind: "refuse", reason: "a command that prints a credential or the environment is refused" };
  const lexed = lex(command);
  if (lexed.problem !== undefined) return parked("X", lexed.problem, outwardText(command, ctx), lexed.problem);
  const split = splitSegments(lexed.tokens);
  if ("problem" in split) return parked("X", split.problem, outwardText(command, ctx), split.problem);
  const { segments, separators } = split;
  const outward = outwardText(command, ctx);
  const onlyAnd = separators.every((separator) => separator === "&&");
  const listing = /[\r\n]/u.test(command) ? undefined : lsRemoteChain(segments, separators, ctx.cwd, ctx);
  if (listing !== undefined) return listing;

  if (!onlyAnd || segments.length > 4) {
    let cwd = ctx.cwd;
    const kept: string[] = [];
    let hintable = true;
    for (const segment of segments) {
      if (segment.words[0]?.text === "cd" && segment.words.length === 2) {
        const target = resolveTarget(cwd, segment.words[1].text);
        if (target.exists && target.isDirectory && !target.dangling) {
          cwd = target.real;
          kept.push(partText(segment));
          continue;
        }
      }
      const part = selfCheckPart(segment, cwd, ctx);
      if (part === undefined) {
        hintable = false;
        break;
      }
      if (part === "keep") kept.push(partText(segment));
    }
    if (hintable && kept.length > 0) return { kind: "split", parts: kept };
    for (const segment of segments) {
      const hold = segmentHold(segment);
      if (hold !== undefined) return parked("X", hold, outward, hold);
    }
    return parked("X", "`;`, `||`, `&` or more than four steps", outward);
  }

  let cwd = ctx.cwd;
  let allAllowed = true;
  let allLocal = true;
  let ranStep = false;
  // After a `cd` into the chartered repository outside the read grants, only charter commits may follow.
  let charterOnly = false;
  const charterRepo = charterRepoReal(ctx);
  let switchedTo: string | undefined;
  let reason = "";
  for (const segment of segments) {
    const hold = segmentHold(segment);
    if (hold !== undefined) return parked("X", hold, outward, hold);
    const result = classifySegment(segment, cwd, ctx, switchedTo);
    if (result.kind === "refuse") return { kind: "refuse", reason: result.reason };
    if (result.kind === "step" && segment.words[0].text === "git" && segment.words[1]?.text !== "mv" && charterRepo !== undefined && within(charterRepo, cwd)) {
      switchedTo = segment.words.at(-1)?.text;
    }
    if (result.kind === "cd") {
      cwd = result.cwd;
      if (!grantCovers(ctx, cwd, "read")) {
        if (charterRepo !== undefined && within(charterRepo, cwd)) charterOnly = true;
        else allAllowed = false;
      }
      if (!within(ctx.projectRoot, cwd)) allLocal = false;
      continue;
    }
    if (result.kind === "allow") {
      allLocal = false;
      if (charterOnly && charterCommit(segment.words, cwd, ctx, switchedTo)?.kind !== "allow") allAllowed = false;
      continue;
    }
    if (result.kind === "step" && !charterOnly) {
      ranStep = true;
      continue;
    }
    allAllowed = false;
    if (result.kind === "X") {
      allLocal = false;
      reason = result.reason;
    }
  }
  if (allAllowed && ranStep) return { kind: "allow", reason: "a local step that only makes new paths or moves a branch; the run ledger records it", unasked: true };
  if (allAllowed) return { kind: "allow", reason: "every step is a reader, the Done-when check, a granted script or a charter commit" };
  // A read that would run with a read grant over the whole disk is a read outside the grants. Parking it would let
  // `lit approve` replay it and push its output into the reply, which is a read the plan never granted, so it is
  // refused with a hint naming the route that does grant it: a `Scope roots:` line (path boundary) in the plan.
  if (readsOnlyOutsideGrants(segments, ctx)) return { kind: "refuse", reason: outsideReadHint };
  if (allLocal) return parked("B", "local and undoable inside the project", false);
  return parked("X", reason === "" ? "not on the tier-B list" : reason, outward);
}
