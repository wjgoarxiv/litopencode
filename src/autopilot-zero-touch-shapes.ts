// Zero-touch rules that need the file system or the order of a command's steps (the text rules sit in
// autopilot-zero-touch.ts): the script a command runs is read and judged by its text, a script written earlier in the
// same command is judged by the text written, a nested repository's config, a setting or flag that picks the program a
// tool runs, a secret named through quotes, a glob or a redirect, an outward send, and the zsh forms that run code.
// Whatever the guard cannot resolve (a variable as the script, a fifo, a process substitution) is refused with the
// rule `hidden`: a run that carries on without the step loses less than one that runs what nobody read.
import fs from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { namesProtectedPath, repoScriptText } from "./autopilot-shell.ts";
import { stepsElsewhere, withDrives } from "./autopilot-plain-forms.ts";
import { startedCommands } from "./autopilot-started-commands.ts";
import { gitDirRunsCode, gitSettingRunsCode, nestedRepoRunsCode, refExists } from "./git-config-code.ts";
import {
  RULE, commandTails, assignment, carriedBodies, codeDenied, deniedByText, inlineCodeRule, nestedBodies, programWords, quotedCode, splitHeredocs, wordSegments,
  type Body, type Rule, type WordSegment
} from "./autopilot-zero-touch.ts";

export type ShapeEnv = {
  readonly projectRoot: string;
  /** Whether an absolute path is a secret or settings file (rule b). */
  readonly secret: (target: string) => boolean;
  readonly home?: string;
  /** A start a script this run wrote makes, collected to be judged as if typed. */
  readonly collectStarts?: (item: { readonly command: string; readonly cwd: string }) => void;
  /** When the run started; a script changed since may start programs (see `judgeText`). */
  readonly runStartedAtMs?: number;
  /** The clock was set back during the run: every script counts as changed since the start, whatever its time says. */
  readonly clockBack?: boolean;
  /** Files the typed command wrote before the script it runs, so a started script is judged by that text. */
  readonly initialWritten?: ReadonlyMap<string, string | undefined>;
  readonly opaqueStart?: boolean;
  /** Judging a program a script starts: a script file that is not there cannot be read, so it refuses. */
  readonly strictMissing?: boolean;
};

type Flow = {
  here: string;
  known: boolean;
  /** Files this command wrote so far: path to the text written, or undefined when the text is not literal. */
  readonly written: Map<string, string | undefined>;
  /** New paths this command gave to files that are there (`ln`, a folder copied or moved), each with the old path, oldest first. */
  readonly renamed: (readonly [string, string])[];
  /** F2 finding 8: wrapper tails judged so far for one command, shared by every fork, so repeats cannot explode. */
  readonly budget: { left: number };
  /** A step of this command wrote files it does not name (an unpack, a clone): a script it may have replaced is not read from disk. */
  readonly opaqueStart: boolean;
};

const tailBudget = 256;

const maxDepth = 4;
const fileCap = 1024 * 1024;
const base = (word: string): string => word.split("/").at(-1) ?? word;
const isFlag = (word: string): boolean => word.startsWith("-");

// ---------------------------------------------------------------------------------------------
// Text shapes that run code and are refused whole.

// Names whose value makes a tool run a program (or read its config from) a place the setter chose.
const pickedNames = "GIT_ALLOW_PROTOCOL|GIT_PROTOCOL_FROM_USER|LESSOPEN|LESSCLOSE|MANOPT|BROWSER|GIT_SSH|GIT_SSH_COMMAND|GIT_EXTERNAL_DIFF|GIT_ASKPASS|GIT_PROXY_COMMAND|GIT_CONFIG_PARAMETERS|GIT_CONFIG_COUNT|GIT_CONFIG_KEY_\\d+|GIT_CONFIG_VALUE_\\d+|GIT_CONFIG_GLOBAL|GIT_CONFIG_SYSTEM|GIT_CONFIG|GIT_DIR|GIT_WORK_TREE|GIT_COMMON_DIR|GIT_EXEC_PATH|GIT_TEMPLATE_DIR|SSH_ASKPASS|LD_[A-Z_]+|DYLD_[A-Z_]+|BASH_ENV|PROMPT_COMMAND|PYTHONSTARTUP|RUBYOPT|RUBYLIB|PERL5OPT|PERL5LIB";
const pickedName = new RegExp(`^(?:${pickedNames})$`, "u");
const npmPicked = /^npm_config_(?:script_shell|userconfig|globalconfig)$/iu;
// A variable set without `NAME=` in front: `printf -v NAME`, `read NAME`, `${NAME:=value}`.
const indirectSet = new RegExp(`(?:\\bprintf\\s+-v\\s+|\\bread\\s+(?:-\\S+\\s+)*)(?:${pickedNames})\\b|\\$\\{(?:${pickedNames}):?=`, "u");
const quietPager = /^(?:|cat|less(?: -[A-Za-z]+)*|more|head|tail)$/u;
const quietEditor = /^(?:|true|:|cat)$/u;

// A glob that can match a secret file (`cat .e*`, `cat *env` with dot-globbing on) handed to a reading program.
const globReaders = new Set(["cat", "head", "tail", "less", "more", "cp", "ln", "mv", "curl", "scp", "rsync", "base64", "xxd", "od", "strings", "tar", "zip"]);
const secretSamples = [".env", ".env.local", ".envrc", "id_rsa", "id_ed25519", "server.pem", "private.key", ".netrc", ".npmrc", ".pypirc", ".git-credentials", "credentials.json"];
const globMatches = (glob: string, name: string, dots: boolean): boolean => (dots || !name.startsWith(".") || !/^[*?]/u.test(glob)) && globRegex(glob).test(name);
const globMatchesSecret = (word: string, dots: boolean): boolean => {
  if (!/[*?[]/u.test(word)) return false;
  const parts = word.replace(/^~(?=\/)/u, "/HOME").split("/");
  const basePart = parts.pop() ?? "";
  if (parts.some((part) => /^\.(?:ssh|aws|gnupg|kube|docker)$/u.test(part) || (/[*?[]/u.test(part) && [".ssh", ".aws", ".gnupg"].some((dir) => globMatches(part, dir, dots))))) return true;
  if (parts.at(-2) === ".config" && /[*?[]/u.test(parts.at(-1) ?? "") && globMatches(parts.at(-1) as string, "gh", dots) && globMatches(basePart, "hosts.yml", dots)) return true;
  try {
    return secretSamples.some((name) => globMatches(basePart, name, dots));
  } catch {
    return true;
  }
};
function globsSecret(command: string, cwd: string, env: ShapeEnv): boolean {
  const dots = /dot_?glob|glob_?dots|\bset\s+-\w*4|\([^()\s]*D/iu.test(command);
  const flow: Flow = { here: cwd, known: true, written: new Map(), renamed: [], budget: { left: tailBudget }, opaqueStart: false };
  return wordSegments(splitHeredocs(command).text).some((segment) => {
    const used = programWords(segment.words);
    if (!globReaders.has(base(used[0] ?? ""))) return false;
    return used.slice(1).some((word) => {
      if (!globMatchesSecret(word, dots)) return false;
      const abs = resolveWord(word, flow, env);
      if (abs === undefined) return true;
      const matched = expandGlob(abs).filter(regularFile);
      return matched.length === 0 || matched.some((target) => env.secret(target));
    });
  });
}

function rawRule(text: string): Rule | null {
  // zsh: a glob qualifier that runs code (`*(e:...:)`, `*(+func)`), expansion flags that evaluate (`${(e)x}`, `${~x}`, `${x@P}`), GLOB_SUBST.
  if (/[*?\]]\([^()]*?(?:\be:|\+[A-Za-z_])/u.test(text)) return RULE.hidden;
  // A zsh dot-glob qualifier right after a glob word (`*env(.D)`): it reaches dot files a plain glob does not.
  if (/(?:^|[\s;&|])[\w./~*?[\]-]*[*?][\w[\]-]*\([A-Za-z.]*D[A-Za-z.]*\)/u.test(text)) return RULE.hidden;
  if (/\$\{~|\$\{\([A-Za-z]*e[A-Za-z]*\)|@P\}|\bsetopt\s+[^;&|\n]*\bglob_?subst\b|\bGLOB_SUBST\b/iu.test(text)) return RULE.hidden;
  // A process substitution that feeds a shell, `source` or `eval` is code nobody read.
  if (/(?:^|[\s;&|(])(?:source|\.|(?:ba|z|da|k)?sh|python[\d.]*|node|ruby|perl)\s+(?:-\S+\s+)*<\(/u.test(text)) return RULE.hidden;
  // A shell `-c` body, or a program position, that is a command substitution runs whatever it printed.
  if (/(?:^|[\s;&|(])(?:(?:ba|z|da|k)?sh)\s+(?:-\S+\s+)*-[A-Za-z]*c\s+["']?[^;&|\n]*(?:\$\(|`)/u.test(text)) return RULE.hidden;
  if (/(?:^|[;&|\n]\s*)(?:\$\(|`)/u.test(text)) return RULE.hidden;
  // `eval` of a command substitution runs whatever it printed.
  if (/(?:^|[\s;&|(])eval\s+[^;&|\n]*(?:\$\(|`)/u.test(text)) return RULE.hidden;
  if (indirectSet.test(text)) return RULE.preload;
  return null;
}

function assignRule(entry: string): Rule | null {
  const equals = entry.indexOf("=");
  if (equals <= 0) return null;
  const name = entry.slice(0, equals).replace(/\+$/u, "");
  const value = entry.slice(equals + 1);
  if (name === "GIT_PAGER" || name === "PAGER" || name === "MANPAGER") return quietPager.test(value.trim()) ? null : RULE.preload;
  if (name === "GIT_EDITOR" || name === "GIT_SEQUENCE_EDITOR") return quietEditor.test(value.trim()) ? null : RULE.preload;
  if (name === "NODE_OPTIONS") return /(?:^|\s)(?:-r|--require|--import|--loader|--experimental-loader|--preload)(?:[=\s]|$)|[/\\]|\.(?:m?js|cjs|ts)\b/u.test(value) ? RULE.preload : null;
  if (pickedName.test(name) || npmPicked.test(name)) return value === "" ? null : RULE.preload;
  return null;
}

/** Whether setting an environment name to a value makes a program load or run something else, or picks the programs. */
export function envLoadsCode(name: string, value: string): boolean {
  return name === "PATH" || (name === "NODE_OPTIONS" && value.includes("$UNKNOWN")) || assignRule(`${name}=${value}`) !== null;
}

const runnerOf = (abs: string, text: string): string | null => {
  const name = path.basename(abs);
  if (/\.py$/iu.test(name)) return "python3";
  if (/\.(?:m?js|cjs|ts|mts|tsx|cts)$/iu.test(name)) return "node";
  const shebang = /^#!\s*(\S+)(?:\s+(\S+))?/u.exec(text);
  if (shebang === null) return null;
  const program = base(shebang[1] === "/usr/bin/env" || (shebang[1] ?? "").endsWith("/env") ? shebang[2] ?? "" : shebang[1] ?? "");
  return pythonName.test(program) ? "python3" : nodeLike.has(program) ? "node" : program === "" ? null : program;
};

// ---------------------------------------------------------------------------------------------
// Paths.

function resolveWord(word: string, flow: Flow, env: ShapeEnv): string | undefined {
  const home = env.home ?? homedir();
  let text = word;
  if (text === "~" || text.startsWith("~/")) text = `${home}${text.slice(1)}`;
  else text = text.replace(/^\$\{?HOME\}?(?=\/|$)/u, home).replace(/^\$\{?PWD\}?(?=\/|$)/u, flow.here);
  if (/[$`]/u.test(text)) return undefined;
  if (!path.isAbsolute(text) && !flow.known) return undefined;
  return path.resolve(flow.here, text);
}

function regularFile(abs: string): boolean {
  try {
    return fs.statSync(abs).isFile();
  } catch {
    return false;
  }
}

function globRegex(part: string): RegExp {
  let out = "";
  for (let at = 0; at < part.length; at += 1) {
    const char = part[at];
    if (char === "*") out += "[^/]*";
    else if (char === "?") out += "[^/]";
    else if (char === "[") {
      const end = part.indexOf("]", at + 2);
      if (end < 0) out += "\\[";
      else {
        out += `[${part.slice(at + 1, end).replace(/^!/u, "^").replace(/\\/gu, "\\\\")}]`;
        at = end;
      }
    } else out += char.replace(/[.+^${}()|\\\]]/gu, "\\$&");
  }
  return new RegExp(`^${out}$`, "u");
}

/** The existing paths a glob names, one folder level at a time (`**` reads as `*`), capped. */
function expandGlob(abs: string): readonly string[] {
  const parts = abs.split(path.sep).filter((part) => part !== "");
  let bases: string[] = [path.sep];
  for (const part of parts) {
    const next: string[] = [];
    for (const dir of bases) {
      if (!/[*?[]/u.test(part)) {
        next.push(path.join(dir, part));
        continue;
      }
      const pattern = globRegex(part);
      try {
        for (const name of fs.readdirSync(dir)) if (pattern.test(name) && (!name.startsWith(".") || part.startsWith("."))) next.push(path.join(dir, name));
      } catch {
        // an unreadable folder names nothing
      }
    }
    bases = next.slice(0, 400);
  }
  return bases;
}

const keychainPath = /(?:^|\/)Library\/Keychains(?:\/|$)|\.keychain(?:-db)?$/iu;
const secretWordShape = /^id_|\.pem$|\.key$|^\.env/u;

/** A word (or the path inside `--flag=path`, `@file`, `file=@path`, `<path`) that names a secret, through quotes, `~`, `$HOME` or a glob. */
function secretWord(word: string, flow: Flow, env: ShapeEnv): boolean {
  if (isFlag(word) && !word.includes("=")) return false;
  for (const piece of word.split(/[=,:@<>]+/u)) {
    if (piece === "" || isFlag(piece)) continue;
    const pathy = /^[/.~]|\//u.test(piece) || secretWordShape.test(piece);
    if (!pathy) continue;
    const abs = resolveWord(piece, flow, env);
    if (abs === undefined) continue;
    const judge = (target: string): boolean => env.secret(target) || keychainPath.test(target);
    if (judge(abs)) return true;
    if (/[*?[]/u.test(piece) && expandGlob(abs).some(judge)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------
// Running files.

type Kind = "shell" | "code" | "makefile";
const pythonName = /^(?:python[\d.]*|pypy[\d.]*)$/u;
const shellRunner = /^(?:ba|z|da|k|fi|c|tc)?sh$/u;
const powerShell = /^(?:pwsh|powershell)$/iu;
const nodeLike = new Set(["node", "nodejs", "bun", "deno", "tsx", "ts-node"]);
const otherCode = new Set(["ruby", "perl", "php", "lua", "luajit", "Rscript", "osascript", "tclsh", "go", "swift", "java"]);
const awkLike = new Set(["awk", "gawk", "mawk", "nawk"]);
const sourcery = /\.(?:m?js|cjs|ts|mts|py|rb|pl|php|lua|sh|bash|zsh|command|awk|r|go|swift|java)$/iu;

const guessKindByName = (abs: string): Kind | undefined => {
  const name = path.basename(abs);
  if (/^(?:GNUmakefile|makefile|Makefile)$/u.test(name) || /\.mk$/u.test(name)) return "makefile";
  if (/\.(?:sh|bash|zsh|command)$/iu.test(name)) return "shell";
  return /\.(?:m?js|cjs|ts|mts|py|rb|pl|php|lua|awk|r|go|swift|java)$/iu.test(name) ? "code" : undefined;
};

const isTestFile = (word: string): boolean => /(^|\/)(?:test|tests|__tests__|spec)(?:\/|$)|(^|\/)[^/]*\.(?:test|spec)\.[^/]+$|(^|\/)test_[^/]*\.py$|(^|\/)[^/]*_test\.[^/]+$/iu.test(word);

function guessKind(abs: string, text: string): Kind | undefined {
  const name = path.basename(abs);
  if (/^(?:GNUmakefile|makefile|Makefile)$/u.test(name) || /\.mk$/u.test(name)) return "makefile";
  if (/\.(?:sh|bash|zsh|command)$/iu.test(name)) return "shell";
  if (/\.(?:m?js|cjs|ts|mts|py|rb|pl|php|lua|awk|r|go|swift|java)$/iu.test(name)) return "code";
  const shebang = /^#!\s*(\S+)(?:\s+(\S+))?/u.exec(text);
  if (shebang === null) return text.includes("\u0000") ? undefined : "shell";
  const program = base(shebang[1] === "/usr/bin/env" || shebang[1].endsWith("/env") ? shebang[2] ?? "" : shebang[1]);
  return shellRunner.test(program) ? "shell" : "code";
}

/** The recipe lines of a makefile as shell text: tabs start a recipe, `$$` is a literal `$`, and known variables read as their usual value. */
function makeRecipes(text: string): string {
  const variables = new Map<string, string>([["MAKE", "make"], ["CC", "cc"], ["CXX", "c++"], ["RM", "rm -f"], ["LD", "ld"], ["AR", "ar"], ["SHELL", "sh"]]);
  for (const line of text.split("\n")) {
    const match = /^([A-Za-z_]\w*)\s*(?:[:?+]?=)\s*(.*)$/u.exec(line);
    if (match !== null) variables.set(match[1], match[2].trim());
  }
  const expand = (line: string): string => line.replace(/\$\$/gu, "\u0001").replace(/\$[({]([A-Za-z_]\w*)[)}]/gu, (_whole, name: string) => variables.get(name) ?? "UNRESOLVED").replace(/\u0001/gu, "$");
  return text.split("\n").filter((line) => line.startsWith("\t")).map((line) => expand(line.slice(1).replace(/^[@+-]+/u, ""))).join("\n");
}

/** `inline`: code typed into this command (piped from echo, written earlier in it), judged by the inline rule. */
function judgeText(text: string, kind: Kind, flow: Flow, env: ShapeEnv, depth: number, inline = false, file?: string, byRun = false): Rule | null {
  if (kind === "code") {
    // A script this run wrote may start a program: its starts are collected and judged as if typed. A script
    // written earlier in this same command is inline (above), judged strictly; a file from before the run
    // keeps the verb scan.
    if (!inline && byRun && env.collectStarts !== undefined && file !== undefined) {
      const runner = runnerOf(file, text);
      const today = codeDenied(text);
      if (runner !== null) {
        const found = startedCommands(text, runner, { file, cwd: flow.here, loads: envLoadsCode, secret: env.secret });
        if (found !== null) {
          for (const command of found) env.collectStarts({ command, cwd: flow.here });
          return null;
        }
        const strict = inlineCodeRule(text);
        if (strict === null && today === null) return null;
        return strict ?? today;
      }
      return (inlineCodeRule(text) === null && today === null) ? null : (inlineCodeRule(text) ?? today ?? RULE.hidden);
    }
    return inline ? inlineCodeRule(text) : codeDenied(text);
  }
  const shell = withDrives(kind === "makefile" ? makeRecipes(text) : text);
  return deniedByText(shell) ?? shapeText(shell, fork(flow), env, depth + 1);
}

const isFolder = (abs: string): boolean => fs.statSync(abs, { throwIfNoEntry: false })?.isDirectory() === true;
/** Where the file at `abs` comes from when this command made that path: the newest rename first, each at most once. */
function cameFrom(abs: string, flow: Flow): string {
  let from = abs;
  for (const [to, source] of [...flow.renamed].reverse()) if (from === to || from.startsWith(`${to}${path.sep}`)) from = path.join(source, from.slice(to.length));
  return from;
}

function judgeFile(named: string, kind: Kind | undefined, flow: Flow, env: ShapeEnv, depth: number): Rule | null {
  const abs = cameFrom(named, flow);
  if (flow.written.has(abs)) {
    const written = flow.written.get(abs);
    return written === undefined ? RULE.hidden : judgeText(written, kind ?? guessKind(abs, written) ?? "shell", flow, env, depth, true);
  }
  let info: fs.Stats;
  try {
    info = fs.statSync(abs);
  } catch {
    // A program a script starts, naming a script that is not there (an unpack may have made it), is not read.
    return env.strictMissing === true && (kind !== undefined || guessKindByName(abs) !== undefined) ? RULE.hidden : null;
  }
  // Written by a step whose files are not named: what stands there now may not be what runs.
  if (flow.opaqueStart && (kind !== undefined || guessKindByName(abs) !== undefined)) return RULE.hidden;
  if (info.isDirectory()) return null;
  // A fifo, device or socket cannot be read ahead of the run (and reading it would block).
  if (!info.isFile()) return RULE.hidden;
  if (info.size > fileCap) return null;
  let text: string;
  try {
    text = fs.readFileSync(abs, "utf8");
  } catch {
    return RULE.hidden;
  }
  const resolved = kind ?? guessKind(abs, text);
  // Only a time before a known start makes a script older than the run; a start that cannot be read (NaN) makes none.
  const byRun = env.clockBack === true || (env.runStartedAtMs !== undefined && !(info.mtimeMs < env.runStartedAtMs));
  return resolved === undefined ? null : judgeText(text, resolved, flow, env, depth, false, abs, byRun);
}

/** A script operand: unresolvable is refused, a missing file runs nothing, an existing one is read. */
function judgeOperand(word: string, expands: boolean, kind: Kind | undefined, flow: Flow, env: ShapeEnv, depth: number): Rule | null {
  if (word.includes("{}")) return RULE.hidden;
  const abs = resolveWord(word, flow, env);
  if (abs === undefined || (expands && !/^\$\{?(?:HOME|PWD)\}?\//u.test(word))) return RULE.hidden;
  if (/[*?[]/u.test(word)) {
    for (const match of expandGlob(abs)) {
      const rule = regularFile(match) ? judgeFile(match, kind, flow, env, depth) : null;
      if (rule !== null) return rule;
    }
    return null;
  }
  return judgeFile(abs, kind, flow, env, depth);
}

function nearestPackageDir(from: string, projectRoot: string): string | undefined {
  let current = from;
  for (let step = 0; step < 32; step += 1) {
    if (regularFile(path.join(current, "package.json"))) return current;
    if (current === projectRoot || current === path.dirname(current)) return undefined;
    current = path.dirname(current);
  }
  return undefined;
}

const npmLifecycle = new Set(["test", "t", "tst", "start", "stop", "restart"]);
const managerFlagValues = new Set(["--prefix", "-C", "--workspace", "-w", "--filter", "--cwd", "--dir"]);

function managerScripts(used: readonly string[], flow: Flow, env: ShapeEnv, depth: number): Rule | null {
  const name = base(used[0] ?? "");
  if (name !== "npm" && name !== "pnpm" && name !== "yarn" && name !== "bun") return null;
  let at = 1;
  while (at < used.length && isFlag(used[at])) at += managerFlagValues.has(used[at]) ? 2 : 1;
  const sub = used[at];
  if (sub === undefined || (name === "yarn" && sub === "npm")) return null;
  let script: string | undefined;
  if (sub === "run" || sub === "run-script") script = used.slice(at + 1).find((word) => !isFlag(word));
  else if (name === "npm" && npmLifecycle.has(sub)) script = sub === "t" || sub === "tst" ? "test" : sub;
  else if (name === "pnpm" || name === "yarn") script = npmLifecycle.has(sub) || /^[\w:.-]+$/u.test(sub) ? sub : undefined;
  if (script === undefined || !flow.known) return null;
  const dir = nearestPackageDir(flow.here, env.projectRoot);
  const text = dir === undefined ? undefined : repoScriptText(dir, script);
  if (text === undefined) return null;
  let bodies: unknown;
  try {
    bodies = JSON.parse(text);
  } catch {
    return RULE.hidden;
  }
  for (const body of Array.isArray(bodies) ? bodies : []) {
    if (typeof body !== "string") continue;
    // F2 finding 8: a package script body is capped like a command.
    if (Buffer.byteLength(body) > 4096) return RULE.hidden;
    const rule = deniedByText(body) ?? shapeText(body, { here: flow.here, known: flow.known, written: new Map(), renamed: [], budget: flow.budget, opaqueStart: flow.opaqueStart }, env, depth + 1);
    if (rule !== null) return rule;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// One command segment.

const sendPrograms = new Set(["scp", "sftp", "nc", "ncat", "netcat", "socat", "telnet", "ftp", "tftp"]);
const remoteOperand = /^(?:[\w.-]+@)?[\w.-]+:(?!\/\/)|^rsync:\/\//u;
const hookFiles = new Set([".yarnrc", ".yarnrc.yml", ".pnpmfile.cjs", ".pnpmfile.mjs", "bunfig.toml", ".npmrc"]);
const configAssigners = new Set(["export", "declare", "typeset", "readonly", "local", "set"]);
const writerPrograms = new Set(["echo", "printf", "cat", "tee", "cp", "mv", "install", "ln", "curl", "wget", "sed", "gsed", "dd"]);

/** The words and their expansion flags without redirect operators and their targets (`> out`, `< in`, `2>&1`, `<<EOF`, `<<< text`). */
function withoutRedirects(words: readonly string[], expands: readonly boolean[]): { readonly words: readonly string[]; readonly expands: readonly boolean[] } {
  const keptWords: string[] = [];
  const keptExpands: boolean[] = [];
  for (let at = 0; at < words.length; at += 1) {
    const word = words[at];
    if (/^\d*(?:<<<|<<-?|<|>>|>\||>|&>>?)$/u.test(word)) {
      at += 1;
      continue;
    }
    if (/^\d*(?:<<<|<<-?|<|>>|>\||>|&>>?)./u.test(word)) continue;
    keptWords.push(word);
    keptExpands.push(expands[at] === true);
  }
  return { words: keptWords, expands: keptExpands };
}

type Target = { readonly file: string; readonly text: string | undefined; readonly from?: string };

function readLiteral(abs: string, flow: Flow): string | undefined {
  if (flow.written.has(abs)) return flow.written.get(abs);
  try {
    const info = fs.statSync(abs);
    return info.isFile() && info.size <= fileCap ? fs.readFileSync(abs, "utf8") : undefined;
  } catch {
    return undefined;
  }
}

function sedPieces(script: string): string {
  const delimiter = /^[0-9$,/ ]*s(.)/u.exec(script)?.[1];
  return delimiter === undefined ? script : script.split(delimiter).slice(1).join("\n");
}

/** The text `printf` prints: its format with each conversion filled by the next argument, so a format prefix cannot hide the words the shell runs. */
function printfText(operands: readonly string[]): string {
  const [format = "", ...args] = operands;
  let at = 0;
  return format.replace(/%%|%[-+ 0#]*\d*(?:\.\d+)?[a-zA-Z]/gu, (whole) => whole === "%%" ? "%" : args[at++] ?? "").replace(/\\n/gu, "\n").replace(/\\t/gu, "\t");
}

/** The files a segment writes, with the text written when it is literal. */
function writeTargets(segment: WordSegment, program: string, args: readonly string[], literal: boolean, previous: WordSegment | undefined, heredoc: string | undefined, flow: Flow, env: ShapeEnv): Target[] {
  const targets: Target[] = [];
  const operands = args.filter((word) => !isFlag(word));
  const stdinFile = ((): string | undefined => {
    for (let at = 0; at < segment.words.length; at += 1) {
      const redirect = /^\d*<(?![<(])(.*)$/u.exec(segment.words[at]);
      if (redirect !== null) return redirect[1] !== "" ? redirect[1] : segment.words[at + 1];
    }
    return undefined;
  })();
  const own = program === "printf" ? (literal ? printfText(operands) : undefined) : program === "echo" ? (literal ? operands.join(" ").replace(/\\n/gu, "\n") : undefined) : undefined;
  const fed = ((): string | undefined => {
    if (heredoc !== undefined) return heredoc;
    if (stdinFile !== undefined) {
      const abs = resolveWord(stdinFile, flow, env);
      return abs === undefined ? undefined : readLiteral(abs, flow);
    }
    if (segment.piped && previous !== undefined) {
      const prior = programWords(previous.words);
      const priorLiteral = !previous.expands.slice(previous.words.length - prior.length + 1).some(Boolean);
      if ((base(prior[0] ?? "") === "echo" || base(prior[0] ?? "") === "printf") && priorLiteral) return base(prior[0] ?? "") === "printf" ? printfText(prior.slice(1).filter((word) => !isFlag(word))) : prior.slice(1).filter((word) => !isFlag(word)).join(" ").replace(/\\n/gu, "\n");
    }
    return undefined;
  })();
  const content = own ?? (program === "cat" ? ((): string | undefined => {
    const parts = operands.map((operand) => {
      const abs = resolveWord(operand, flow, env);
      return abs === undefined ? undefined : readLiteral(abs, flow);
    });
    return operands.length > 0 && parts.every((part) => part !== undefined) ? parts.join("") : fed;
  })() : fed);
  for (let at = 0; at < segment.words.length; at += 1) {
    const redirect = /^(?:\d*|&)(>>?)(?![&(])(.*)$/u.exec(segment.words[at]);
    if (redirect === null) continue;
    const target = redirect[2] !== "" ? redirect[2] : segment.words[at + 1];
    if (target === undefined || target.startsWith("&") || target.startsWith("/dev/")) continue;
    const abs = resolveWord(target, flow, env);
    if (abs === undefined) continue;
    const text = redirect[1] === ">>" ? (content === undefined ? undefined : `${readLiteral(abs, flow) ?? ""}\n${content}`) : content;
    targets.push({ file: abs, text: writerPrograms.has(program) || program === "" ? text : undefined });
  }
  if (program === "tee") for (const operand of operands) {
    const abs = resolveWord(operand, flow, env);
    if (abs !== undefined) targets.push({ file: abs, text: fed });
  }
  if (["cp", "mv", "install", "ln"].includes(program)) {
    const flag = args.findIndex((word) => /^(?:-[A-Za-z]*t|--target-directory)$/u.test(word));
    const into = flag >= 0 ? args[flag + 1] : program === "ln" && operands.length === 1 ? "." : operands.at(-1);
    const destination = into === undefined ? undefined : resolveWord(into, flow, env);
    const symbolic = program === "ln" && args.some((word) => /^-[A-Za-z]*s/u.test(word) || word === "--symbolic");
    for (const operand of destination === undefined ? [] : operands.filter((word) => word !== into)) {
      const file = isFolder(destination ?? "") ? path.join(destination ?? "", base(operand)) : destination ?? "";
      // A symbolic link is read from the folder it lies in.
      const source = symbolic ? resolveWord(operand, { ...flow, here: path.dirname(file) }, env) : resolveWord(operand, flow, env);
      if (source !== undefined && (program === "ln" || isFolder(source))) targets.push({ file, text: undefined, from: source });
      else targets.push({ file, text: source === undefined ? undefined : readLiteral(source, flow) });
    }
  }
  if (program === "curl") {
    for (let at = 0; at < args.length; at += 1) {
      const output = /^(?:-o|--output)$/u.test(args[at]) ? args[at + 1] : /^-o./u.test(args[at]) ? args[at].slice(2) : args[at].startsWith("--output=") ? args[at].slice(9) : undefined;
      const abs = output === undefined ? undefined : resolveWord(output, flow, env);
      if (abs !== undefined) targets.push({ file: abs, text: undefined });
    }
  }
  if (program === "wget") {
    for (let at = 0; at < args.length; at += 1) {
      const output = args[at] === "-O" ? args[at + 1] : args[at].startsWith("--output-document=") ? args[at].slice(18) : undefined;
      const abs = output === undefined ? undefined : resolveWord(output, flow, env);
      if (abs !== undefined) targets.push({ file: abs, text: undefined });
    }
  }
  if ((program === "sed" || program === "gsed") && args.some((word) => /^-[A-Za-z]*i|^--in-place/u.test(word))) {
    const rest = operands.filter((word) => word !== "");
    const [script = "", ...files] = rest;
    for (const file of files) {
      const abs = resolveWord(file, flow, env);
      if (abs === undefined) continue;
      const current = readLiteral(abs, flow);
      targets.push({ file: abs, text: current === undefined ? undefined : `${current}\n${sedPieces(script)}` });
    }
  }
  return targets;
}

function stdinRedirected(segment: WordSegment): boolean {
  return segment.words.some((word) => /^\d*<(?![<(])/u.test(word)) || segment.piped;
}

// curl flags that send a file: `-T`/`--upload-file`, a data or form value that reads one (`@file`, `name@file`,
// `f=@file`, `f=<file`), and a config file (`-K`), which can carry any of them.
const curlDataFlag = /^(?:-d|--data|--data-binary|--data-ascii|--data-urlencode|--json|-F|--form)$/u;
function curlUploads(rest: readonly string[]): boolean {
  for (let at = 0; at < rest.length; at += 1) {
    const word = rest[at];
    if (/^(?:-T|--upload-file|-K|--config)(?:=|$)|^-[TK]./u.test(word)) return true;
    const attached = /^(-d|-F)(.+)$/u.exec(word) ?? /^(--[\w-]+)=(.*)$/u.exec(word);
    const flag = attached?.[1] ?? word;
    if (!curlDataFlag.test(flag)) continue;
    const value = attached?.[2] ?? rest[++at] ?? "";
    const reads = flag === "-F" || flag === "--form" ? /=[@<]/u : flag === "--data-urlencode" ? /^[^=]*@/u : /^@/u;
    if (reads.test(value)) return true;
  }
  return false;
}

// F2 finding 7: a preload (`--import`, `--require`, `-r`, `--preload`) that names a file inside the project is read and
// judged like a script the command runs (`node --import ./test-support/x.mjs`), so a project's own test setup runs; a
// preload outside the project, a package name, a loader or an unreadable value stays refused.
function projectPreload(value: string | undefined, flow: Flow, env: ShapeEnv, depth: number): Rule | null {
  if (value === undefined || value === "" || !/^(?:\.{1,2}\/|\/)/u.test(value)) return RULE.preload;
  const abs = resolveWord(value, flow, env);
  if (abs === undefined || !abs.startsWith(`${env.projectRoot}${path.sep}`) || !(flow.written.has(abs) || regularFile(abs))) return RULE.preload;
  return judgeFile(abs, "code", flow, env, depth + 1);
}

function flagsRule(name: string, rest: readonly string[], flow: Flow, env: ShapeEnv, depth: number): Rule | null {
  const programs = new Set(["node", "nodejs", "bun", "bunx", "tsx", "ts-node"]);
  if (programs.has(name)) {
    for (let at = 0; at < rest.length; at += 1) {
      const word = rest[at];
      const preload = /^(--require|--import|--preload)(?:=(.*))?$/u.exec(word) ?? (name === "bun" ? /^(-r)$/u.exec(word) : /^(-r)(.*)$/u.exec(word));
      if (preload !== null) {
        const attached = preload[2];
        const value = attached !== undefined && attached !== "" ? attached : rest[++at];
        const rule = projectPreload(value, flow, env, depth);
        if (rule !== null) return rule;
        continue;
      }
      if (/^(?:-r|--loader|--experimental-loader)(?:=|$)/u.test(word)) return RULE.preload;
      if (/^-r./u.test(word) && name === "bun") return RULE.preload;
      if ((name === "bun" || name === "bunx") && /^(?:-c|--config)(?:=|$)/u.test(word)) return RULE.preload;
      if (!isFlag(word)) {
        const abs = resolveWord(word, flow, env);
        if ((abs !== undefined && regularFile(abs)) || sourcery.test(word)) break;
      }
    }
  }
  if (name === "ruby" && rest.some((word) => /^-r/u.test(word))) return RULE.preload;
  if (name === "php" && rest.some((word) => /auto_(?:prepend|append)_file/u.test(word))) return RULE.preload;
  if (name === "perl" && rest.some((word) => /^-[Mm]/u.test(word))) return RULE.preload;
  return null;
}

function gitShape(used: readonly string[], flow: Flow, env: ShapeEnv): Rule | null {
  let dir = flow.here;
  let known = flow.known;
  let at = 1;
  while (at < used.length) {
    const word = used[at];
    if (!isFlag(word)) break;
    if (word === "-c" || (word.startsWith("-c") && !word.startsWith("--") && word.length > 2)) {
      const setting = word === "-c" ? used[at + 1] : word.slice(2);
      if (setting === undefined) break;
      const equals = setting.indexOf("=");
      if (gitSettingRunsCode(equals < 0 ? setting : setting.slice(0, equals), equals < 0 ? "" : setting.slice(equals + 1))) return RULE.preload;
      at += word === "-c" ? 2 : 1;
      continue;
    }
    if (word === "--config-env" || word.startsWith("--config-env=")) {
      const setting = word === "--config-env" ? used[at + 1] : word.slice("--config-env=".length);
      if (setting !== undefined && gitSettingRunsCode(setting.split("=")[0], "ENV")) return RULE.preload;
      at += word === "--config-env" ? 2 : 1;
      continue;
    }
    if (word.startsWith("--exec-path=")) return RULE.preload;
    if (word === "-C") {
      const next = used[at + 1] === undefined ? undefined : resolveWord(used[at + 1], { ...flow, here: dir, known }, env);
      if (next === undefined) known = false;
      else dir = next;
      at += 2;
      continue;
    }
    if (word === "--git-dir" || word.startsWith("--git-dir=")) {
      const value = word === "--git-dir" ? used[at + 1] : word.slice("--git-dir=".length);
      const abs = value === undefined ? undefined : resolveWord(value, { ...flow, here: dir, known }, env);
      if (abs === undefined || gitDirRunsCode(abs, env.projectRoot)) return RULE.preload;
      at += word === "--git-dir" ? 2 : 1;
      continue;
    }
    at += word === "--work-tree" || word === "--namespace" || word === "--super-prefix" ? 2 : 1;
  }
  if (known && nestedRepoRunsCode(dir, env.projectRoot)) return RULE.preload;
  // `update-ref refs/heads/main <rev>` moves a branch that exists (a reset by another name); a new ref may be made.
  if (used[at] === "update-ref") {
    const ref = used.slice(at + 1).find((word) => !isFlag(word));
    if (ref !== undefined && (!known || refExists(dir, ref))) return RULE.history;
  }
  return null;
}

function managerFlags(name: string, used: readonly string[]): Rule | null {
  if (!["npm", "pnpm", "yarn", "bun", "npx", "pnpx", "bunx"].includes(name)) return null;
  if (used.some((word) => /^--(?:script-shell|userconfig|globalconfig)(?:=|$)/u.test(word))) return RULE.preload;
  const at = used.findIndex((word, index) => index > 0 && !isFlag(word));
  const sub = used[at];
  if (sub === "set" && name !== "bun") return RULE.preload;
  if ((sub === "config" || sub === "c") && /^(?:set|delete|edit|fix)$/u.test(used[at + 1] ?? "")) return RULE.preload;
  return null;
}

function stdinFed(name: string, rest: readonly string[]): boolean {
  if (powerShell.test(name)) return !rest.some((word) => /^-(?:c|command|encodedcommand|enc|e)(?:=|$)/iu.test(word));
  if (shellRunner.test(name)) return shellInlineless(rest) && !rest.some((word) => !isFlag(word) && word !== "-s");
  if (pythonName.test(name) || nodeLike.has(name) || otherCode.has(name)) return !rest.some((word) => !isFlag(word) || /^-[A-Za-z]*[ceEpr]$/u.test(word)) || rest.at(-1) === "-";
  return false;
}

function shellInlineless(rest: readonly string[]): boolean {
  return !rest.some((word) => /^-[A-Za-z]*c[A-Za-z]*$/u.test(word));
}

/** Whether a script may stand at `abs` when it runs: a file that is there, or one this command puts there. */
const mayRun = (abs: string, flow: Flow): boolean => flow.written.has(abs) || regularFile(cameFrom(abs, flow));

function entryScan(rest: readonly string[], expands: readonly boolean[], flow: Flow, env: ShapeEnv, depth: number): Rule | null {
  for (let at = 0; at < rest.length; at += 1) {
    const word = rest[at];
    if (isFlag(word) || word === "") continue;
    if (word.includes("{}")) return RULE.hidden;
    const abs = resolveWord(word, flow, env);
    if (abs === undefined || (expands[at] === true && !/^\$\{?(?:HOME|PWD)\}?\//u.test(word))) return RULE.hidden;
    if (/[*?[]/u.test(word)) {
      for (const match of expandGlob(abs)) {
        const rule = regularFile(match) ? judgeFile(match, undefined, flow, env, depth) : null;
        if (rule !== null) return rule;
      }
      continue;
    }
    if (mayRun(abs, flow)) return judgeFile(abs, undefined, flow, env, depth);
    let info: fs.Stats;
    try {
      info = fs.statSync(abs);
    } catch {
      continue;
    }
    if (!info.isDirectory()) return RULE.hidden;
  }
  return null;
}

function makeRule(rest: readonly string[], flow: Flow, env: ShapeEnv, depth: number): Rule | null {
  let dir = flow.here;
  let file: string | undefined;
  for (let at = 0; at < rest.length; at += 1) {
    const word = rest[at];
    const value = /^(?:-C|--directory)$/u.test(word) ? rest[++at] : /^-C./u.test(word) ? word.slice(2) : word.startsWith("--directory=") ? word.slice(12) : undefined;
    if (value !== undefined) {
      const abs = resolveWord(value, { ...flow, here: dir }, env);
      if (abs === undefined) return RULE.hidden;
      dir = abs;
      continue;
    }
    const given = /^(?:-f|--file|--makefile)$/u.test(word) ? rest[++at] : /^-f./u.test(word) ? word.slice(2) : /^--(?:file|makefile)=/u.test(word) ? word.slice(word.indexOf("=") + 1) : undefined;
    if (given !== undefined) file = given;
  }
  if (!flow.known) return RULE.hidden;
  const candidates = file !== undefined ? [path.resolve(dir, file)] : ["GNUmakefile", "makefile", "Makefile"].map((name) => path.join(dir, name));
  for (const candidate of candidates) {
    if (mayRun(candidate, flow)) return judgeFile(candidate, "makefile", flow, env, depth);
  }
  return null;
}

function producerRule(previous: WordSegment | undefined, kind: Kind, flow: Flow, env: ShapeEnv, depth: number): Rule | null {
  if (previous === undefined) return RULE.hidden;
  const prior = programWords(previous.words);
  const name = base(prior[0] ?? "");
  const offset = previous.words.length - prior.length;
  if (name === "echo" || name === "printf") {
    if (previous.expands.slice(offset + 1).some(Boolean)) return RULE.hidden;
    return judgeText(name === "printf" ? printfText(prior.slice(1).filter((word) => !isFlag(word))) : prior.slice(1).filter((word) => !isFlag(word)).join(" ").replace(/\\n/gu, "\n"), kind, flow, env, depth, true);
  }
  if (name === "cat") {
    for (const [index, operand] of prior.slice(1).entries()) {
      if (isFlag(operand) || operand === "-") continue;
      const rule = judgeOperand(operand, previous.expands[offset + 1 + index] === true, kind, flow, env, depth);
      if (rule !== null) return rule;
    }
    return null;
  }
  return RULE.hidden;
}

function kindOf(name: string): Kind {
  return shellRunner.test(name) || powerShell.test(name) ? "shell" : "code";
}

/** A PowerShell `-Command`/`-c` body judged as shell text; an encoded body nobody can read here is refused whole. */
function powerShellRule(name: string, rest: readonly string[], flow: Flow, env: ShapeEnv, depth: number): Rule | null {
  if (!powerShell.test(name)) return null;
  for (let at = 0; at < rest.length; at += 1) {
    const word = rest[at];
    const attached = /^-{1,2}(?:command|c|encodedcommand|enc|e)=(.+)$/iu.exec(word);
    const flag = attached !== null ? word.slice(0, word.indexOf("=")) : word;
    if (!/^-{1,2}(?:command|c|encodedcommand|enc|e)$/iu.test(flag) && attached === null) continue;
    if (/encoded|enc|^-e$|^-{1,2}e$/iu.test(flag)) return RULE.hidden;
    const body = attached?.[1] ?? rest[at + 1];
    return body === undefined ? RULE.hidden : judgeText(body, "shell", flow, env, depth);
  }
  return null;
}

function segmentShape(
  segment: WordSegment, previous: WordSegment | undefined, heredoc: string | undefined, flow: Flow, env: ShapeEnv, depth: number
): Rule | null {
  const used = programWords(segment.words);
  const offset = segment.words.length - used.length;
  const name = base(used[0] ?? "");
  const { words: rest, expands: restExpands } = withoutRedirects(used.slice(1), segment.expands.slice(offset + 1));
  const args = [used[0] ?? "", ...rest];

  // Program-picking settings: leading assignments, `env NAME=value`, `export NAME=value`.
  // `export $NAME=value` sets a variable whose name nobody can read here.
  if (configAssigners.has(name) && rest.some((word) => /^[^=\s]*\$[^=\s]*=/u.test(word))) return RULE.preload;
  for (const entry of [...segment.assigns, ...segment.words.slice(0, offset).filter((word) => assignment.test(word)), ...(configAssigners.has(name) ? rest.filter((word) => assignment.test(word)) : [])]) {
    const rule = assignRule(entry);
    if (rule !== null) return rule;
  }
  const flagRule = flagsRule(name, rest, flow, env, depth) ?? managerFlags(name, args) ?? (name === "git" ? gitShape(args, flow, env) : null);
  if (flagRule !== null) return flagRule;

  // Outward sends.
  if (sendPrograms.has(name)) return RULE.forbidden;
  if (name === "rsync" && rest.some((word) => remoteOperand.test(word) || /^(?:-e|--rsh)/u.test(word))) return RULE.forbidden;
  if (name === "ssh" && (segment.piped || segment.words.some((word) => /^\d*<(?![<(])/u.test(word)))) return RULE.forbidden;
  // HTTPie and xh: `field@file`, `field=@file`, `field:=@file`, `@file` and a body read from a redirect send a file.
  if (/^(?:http|https|xh|xhs|httpie)$/u.test(name) && (rest.some((word) => !isFlag(word) && !/^[a-z]+:\/\//iu.test(word) && word.includes("@")) || stdinRedirected(segment))) return RULE.forbidden;
  if ((name === "curl" && curlUploads(rest)) || (name === "wget" && rest.some((word) => /^--(?:post-file|body-file)(?:=|$)/u.test(word)))) return RULE.forbidden;

  // A wrapper or runner whose flags and operands the guard does not parse (`chroot / python3 x.py`): every tail.
  if (depth <= maxDepth) {
    for (const at of commandTails(segment.words)) {
      // Out of budget: the guard cannot read every tail, so it fails closed at once instead of freezing the session.
      if ((flow.budget.left -= 1) < 0) return RULE.hidden;
      const rule = segmentShape({ words: segment.words.slice(at), expands: segment.expands.slice(at), assigns: [], piped: false }, undefined, undefined, flow, env, depth + 1);
      if (rule !== null) return rule;
    }
  }

  // A secret named through quotes, a glob, a link or a redirect.
  for (const [index, word] of segment.words.entries()) {
    if (index < offset && assignment.test(word) && !word.includes("/")) continue;
    if (secretWord(word, flow, env)) return RULE.secret;
  }

  // Settings files that make the next package manager call run a program.
  const literal = !restExpands.some(Boolean);
  const targets = writeTargets(segment, name, rest, literal, previous, heredoc, flow, env);
  for (const target of targets) if (hookFiles.has(path.basename(target.file))) return RULE.preload;

  const powerShellBody = powerShellRule(name, rest, flow, env, depth);
  if (powerShellBody !== null) return powerShellBody;

  // The script a command runs.
  let ran: Rule | null = ["npm", "pnpm", "yarn", "bun"].includes(name) ? managerScripts(args, flow, env, depth) : null;
  if (ran !== null) return ran;
  const stdin = ((): { readonly word: string } | undefined => {
    for (let at = 0; at < segment.words.length; at += 1) {
      const redirect = /^\d*<(?![<(])(.*)$/u.exec(segment.words[at]);
      if (redirect !== null) return { word: redirect[1] !== "" ? redirect[1] : (segment.words[at + 1] ?? "") };
    }
    return undefined;
  })();
  const hereString = segment.words.some((word) => word.startsWith("<<<"));
  if (name === "source" || name === ".") {
    ran = rest[0] === undefined ? null : judgeOperand(rest[0], restExpands[0] === true, "shell", flow, env, depth);
  } else if (shellRunner.test(name)) {
    if (shellInlineless(rest)) {
      let at = 0;
      let syntaxOnly = false;
      let clean = true;
      while (at < rest.length && /^[-+]/u.test(rest[at] ?? "")) {
        const flag = rest[at] as string;
        if (flag === "-n") syntaxOnly = true;
        else if (flag === "+n") syntaxOnly = false;
        else if (flag !== "--rcfile" && flag !== "--init-file") clean = false;
        at += /^[-+][Oo]$/u.test(flag) || flag === "--rcfile" || flag === "--init-file" ? 2 : 1;
      }
      if (rest[at] === "--") at += 1;
      const operand = rest[at];
      // `bash -n file` only parses it; any other flag shape is judged by its text.
      if (operand !== undefined && operand !== "-s" && !(syntaxOnly && clean)) ran = judgeOperand(operand, restExpands[at] === true, "shell", flow, env, depth);
    }
  } else if (pythonName.test(name) || nodeLike.has(name) || otherCode.has(name) || awkLike.has(name)) {
    ran = interpreterRun(name, rest, restExpands, segment, segment.words.slice(0, offset), flow, env, depth);
  } else if (name === "make" || name === "gmake") {
    const inherited = [...segment.assigns, ...segment.words.slice(0, offset)].filter((word) => word.startsWith("MAKEFLAGS=")).flatMap((word) => word.slice(10).split(/\s+/u)).filter(Boolean);
    ran = makeRule([...inherited.map((word, at) => (at === 0 && !isFlag(word) ? `-${word}` : word)), ...rest], flow, env, depth);
  } else if (name === "find") {
    ran = findExec(rest, restExpands, flow, env, depth);
  } else if (used[0] !== undefined && used[0].includes("/")) {
    const abs = resolveWord(used[0], flow, env);
    if (abs !== undefined && (flow.written.has(abs) || (abs.startsWith(`${env.projectRoot}${path.sep}`) && mayRun(abs, flow)))) ran = judgeFile(abs, undefined, flow, env, depth);
  }
  if (ran !== null) return ran;

  // A shell or interpreter that reads its program from standard input.
  if (stdinFed(name, rest) && !hereString && heredoc === undefined) {
    if (stdin !== undefined) {
      const rule = judgeOperand(stdin.word, false, kindOf(name), flow, env, depth);
      if (rule !== null) return rule;
    } else if (segment.piped) {
      const rule = producerRule(previous, kindOf(name), flow, env, depth);
      if (rule !== null) return rule;
    }
  }

  // What this segment writes is known to the steps after it.
  for (const target of targets) {
    if (target.from === undefined) flow.written.set(target.file, target.text);
    else flow.renamed.push([target.file, target.from]);
  }
  return null;
}

function interpreterRun(name: string, rest: readonly string[], expands: readonly boolean[], segment: WordSegment, assigned: readonly string[], flow: Flow, env: ShapeEnv, depth: number): Rule | null {
  // Inline code (`-c`, `-e`, `-p`) is judged as the code it is; `node --check` only parses.
  if (pythonName.test(name)) {
    if (rest.some((word) => /^-[A-Za-z]*c$/u.test(word))) return null;
    const at = rest.findIndex((word) => word === "-m" || /^-m./u.test(word));
    if (at >= 0) {
      const module = rest[at] === "-m" ? rest[at + 1] : rest[at].slice(2);
      if (module === undefined || /[$`]/u.test(module)) return RULE.hidden;
      // A module that serves the folder over the network is an outward send, not a local check.
      if (/^(?:http\.server|SimpleHTTPServer)$/u.test(module)) return RULE.forbidden;
      // `python -m pytest <files>`: each operand that is no test file is a script; test files run under the runner.
      if (module === "pytest") {
        const operands = rest.slice(at + 2).filter((word) => !isFlag(word) && !word.includes("="));
        if (operands.length > 0) {
          for (const operand of operands) {
            if (isTestFile(operand)) continue;
            const rule = judgeOperand(operand, expands[rest.indexOf(operand)] === true, undefined, flow, env, depth);
            if (rule !== null) return rule;
          }
          return null;
        }
      }
      const searched = [...segment.assigns, ...assigned].filter((word) => word.startsWith("PYTHONPATH=")).flatMap((word) => word.slice(11).split(":"));
      return moduleRule(module, searched, flow, env, depth);
    }
    return entryScan(rest, expands, flow, env, depth);
  }
  if (nodeLike.has(name)) {
    if (name === "node" || name === "nodejs") {
      const entry = rest.findIndex((word) => !isFlag(word) && (sourcery.test(word) || regularFile(path.resolve(flow.here, word))));
      const flags = entry < 0 ? rest : rest.slice(0, entry);
      if (flags.some((word) => word === "--check" || word === "-c")) return null;
      // `node --test` on a test file runs the test runner, which judges its own files; any other entry is a script.
      if (flags.includes("--test") && entry >= 0 && isTestFile(rest[entry] ?? "")) return null;
    }
    if (rest.some((word) => /^(?:-e|--eval|-p|--print)(?:=|$)/u.test(word))) return null;
    return entryScan(rest, expands, flow, env, depth);
  }
  if (awkLike.has(name)) {
    const at = rest.findIndex((word) => word === "-f" || word === "--file" || word.startsWith("--file="));
    if (at < 0) return null;
    const file = rest[at].startsWith("--file=") ? rest[at].slice(7) : rest[at + 1];
    return file === undefined ? RULE.hidden : judgeOperand(file, expands[at + 1] === true, "code", flow, env, depth);
  }
  if (rest.some((word) => /^-[A-Za-z]*[ecr]$/u.test(word) && name !== "go" && name !== "java")) return null;
  return entryScan(rest, expands, flow, env, depth);
}

/** `python -m module`: a module that sits in the working folder or on the `PYTHONPATH` of this command is a script. */
function moduleRule(module: string, searched: readonly string[], flow: Flow, env: ShapeEnv, depth: number): Rule | null {
  if (!flow.known) return RULE.hidden;
  const relative = module.split(".").join(path.sep);
  const folders: string[] = [flow.here];
  for (const entry of searched) {
    if (entry === "") continue;
    const abs = resolveWord(entry, flow, env);
    if (abs === undefined) return RULE.hidden;
    folders.push(abs);
  }
  for (const folder of folders) {
    for (const candidate of [`${relative}.py`, path.join(relative, "__main__.py")]) {
      const abs = path.resolve(folder, candidate);
      if (mayRun(abs, flow)) return judgeFile(abs, "code", flow, env, depth);
    }
  }
  return null;
}

/** `find ... -exec cmd ... ;`: the command that runs is judged as if typed. */
function findExec(rest: readonly string[], restExpands: readonly boolean[], flow: Flow, env: ShapeEnv, depth: number): Rule | null {
  for (let at = 0; at < rest.length; at += 1) {
    if (!/^-(?:exec|execdir|ok|okdir)$/u.test(rest[at])) continue;
    let end = at + 1;
    while (end < rest.length && rest[end] !== ";" && rest[end] !== "+") end += 1;
    const words = rest.slice(at + 1, end);
    if (words.length === 0) continue;
    const rule = segmentShape({ words, expands: restExpands.slice(at + 1, end), assigns: [], piped: false }, undefined, undefined, flow, env, depth + 1);
    if (rule !== null) return rule;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Text and bodies.

/** Code carried in an inline body or a here-doc: a secret it names, spelled out in a string. */
function codeShape(text: string, flow: Flow, env: ShapeEnv): Rule | null {
  for (const piece of text.split(/['"\s,()+=:;[\]{}]+/u)) {
    if (piece.length < 3 || !/[./]/u.test(piece)) continue;
    if (namesProtectedPath(piece) || keychainPath.test(piece)) return RULE.secret;
    const abs = resolveWord(piece, flow, env);
    if (abs !== undefined && /^[/.~]|\//u.test(piece) && env.secret(abs)) return RULE.secret;
  }
  return null;
}

/** A body runs in a subshell: a `cd` inside it does not move the caller, the files written so far are shared. */
const fork = (flow: Flow): Flow => ({ here: flow.here, known: flow.known, written: flow.written, renamed: flow.renamed, budget: flow.budget, opaqueStart: flow.opaqueStart });

function bodyShape(body: Body, flow: Flow, env: ShapeEnv, depth: number): Rule | null {
  if (body.feeder === "shell") return shapeText(body.body, fork(flow), env, depth + 1);
  if (body.feeder === "code") return codeShape(body.body, flow, env);
  return null;
}

function cdTarget(segment: WordSegment, flow: Flow, env: ShapeEnv): void {
  const used = programWords(segment.words);
  const name = base(used[0] ?? "");
  if (name === "pushd" || name === "popd") {
    flow.known = false;
    return;
  }
  if (name !== "cd") return;
  const target = used.find((word, index) => index > 0 && (word === "-" || !isFlag(word))) ?? "~";
  if (target === "-") {
    flow.known = false;
    return;
  }
  const abs = resolveWord(target, flow, env);
  if (abs === undefined) flow.known = false;
  else flow.here = abs;
}

function shapeText(text: string, flow: Flow, env: ShapeEnv, depth: number): Rule | null {
  if (depth > maxDepth) return RULE.hidden;
  const raw = rawRule(text);
  if (raw !== null) return raw;
  const { text: kept, bodies } = splitHeredocs(text);
  for (const body of [...bodies, ...quotedCode(kept)]) {
    const rule = bodyShape(body, flow, env, depth);
    if (rule !== null) return rule;
  }
  const segments = wordSegments(kept);
  const start: Flow = { ...fork(flow), written: new Map(flow.written), renamed: [...flow.renamed] };
  let heredocAt = 0;
  for (const [index, segment] of segments.entries()) {
    const opens = segment.words.filter((word) => /^<<-?(?!<)/u.test(word)).length;
    const heredoc = opens > 0 ? bodies[heredocAt]?.body : undefined;
    heredocAt += opens;
    for (const body of carriedBodies(segment)) {
      const rule = bodyShape(body, flow, env, depth);
      if (rule !== null) return rule;
    }
    const rule = segmentShape(segment, segments[index - 1], heredoc, flow, env, depth);
    if (rule !== null) return rule;
    cdTarget(segment, flow, env);
  }
  return start.known ? elsewhereShape(kept, start, env, depth) : null;
}

/**
 * The steps above were read as if every `cd` lasts. One in a subshell, a pipe or a chain that failed does not
 * (`(cd src); own/ship`), so each step is read again in every other folder it may run in. A step that is also refused
 * where the `cd`s lead only lacks what the steps before it set, and those were read above.
 */
function elsewhereShape(text: string, start: Flow, env: ShapeEnv, depth: number): Rule | null {
  const inFolder = (step: string, here: string) => shapeText(step, { ...start, here, written: new Map(start.written), renamed: [...start.renamed] }, env, depth + 1);
  for (const { step, taken, others } of stepsElsewhere(text, start.here, env.home ?? homedir())) {
    for (const folder of others) {
      const rule = inFolder(step, folder);
      if (rule !== null && (taken === null ? rule !== RULE.hidden : inFolder(step, taken) === null)) return rule;
    }
  }
  return null;
}

/** The rule a zero-touch command breaks beyond the text rules, or null when it runs. */
export function deniedByShape(command: string, cwd: string, env: ShapeEnv): Rule | null {
  const glob = globsSecret(command, cwd, env);
  if (glob) return RULE.secret;
  return shapeText(command, { here: cwd, known: true, written: new Map(env.initialWritten), renamed: [], budget: { left: tailBudget }, opaqueStart: env.opaqueStart === true }, env, 0);
}

/** Every shell text a command carries, however deep (a `bash -c` inside an `eval`), for the path rules. */
export function shellBodies(command: string, depth = 0): readonly string[] {
  if (depth > maxDepth) return [];
  return nestedBodies(command).filter(({ feeder }) => feeder === "shell").flatMap(({ body }) => [body, ...shellBodies(body, depth + 1)]);
}
