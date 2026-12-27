// What the zero-touch guard judges in place of a shell command (dogfooding 2026-12-24). The guard reads
// text, so words that are only written somewhere (a Python here-doc that puts a push into a document)
// and names that stand for a plain word (`for p in a b; do git -C lanes/$p log; done`) used to stop ordinary
// steps. `plainForms` gives the commands to judge instead: the same command without the text that is only
// data, once per value of its names.
//
// It never makes a verdict. Anything this small shell reader does not follow (a substitution, a here-string,
// an open quote) gives the command back as it was typed, and the typed command is what a refusal lists.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { resolve, resolve as absolute } from "node:path";
import { runtimeDirectoryName } from "./state.ts";

const windows = process.platform === "win32";
/** A path with `/` and an upper-case drive letter. `node:path` answers `C:\x\y` on Windows; the rules here compare with `/`. */
export const slashed = (path: string): string => windows ? path.replaceAll("\\", "/").replace(/^[a-z]:/u, (drive) => drive.toUpperCase()) : path;
const pathAt = (folder: string, path: string): string => slashed(resolve(folder, path));

const driveShape = /(?<=^|[\s;&|()<>"'`=,{]|(?<!(?:^|\W)[a-z]):)(?:\/([a-z])|([a-z]):)(?=\/)/giu;
/**
 * The command with `/c/x` (Git Bash, and what its `pwd` prints) and `c:/x` written `C:/x`, on Windows. Only where the drive
 * has an `x` at its top: `/c/d` in a sed script is no path.
 */
export function withDrives(command: string): string {
  if (!windows) return command;
  const tops = new Map<string, readonly string[]>();
  return command.replace(driveShape, (typed: string, bash: string | undefined, lower: string | undefined, at: number) => {
    const drive = `${(bash ?? lower ?? "").toUpperCase()}:`;
    let names = tops.get(drive);
    if (names === undefined) {
      try { names = readdirSync(`${drive}/`).map((name) => name.toLowerCase()); } catch { names = []; }
      tops.set(drive, names);
    }
    const rest = command.slice(at + typed.length + 1, at + 300).replace(/\\(?=\W)/gu, "").toLowerCase();
    return names.some((name) => rest.startsWith(name) && !/[\w.-]/u.test(rest[name.length] ?? "")) ? drive : typed;
  });
}

/**
 * The readers of this guard cut at spaces. Where the path of the working folder holds some, each becomes a mark that
 * `spacesBack` takes away again: one mark for a path in quotes, another for `a\ b`. `word` says that the text is one
 * word the shell has already read, so a path may also stand at its start or behind `=`.
 */
export function keepSpaces(text: string, folder: string, word = false): string {
  const top = /^.*\s[^\\/]*/su.exec(folder)?.[0].replaceAll("\\", "/").replace(/^[a-z]:/iu, "");
  if (top === undefined || /[\x01\x02]/u.test(text)) return text;
  const shape = (space: string): string => [...top].map((char) => (/\s/u.test(char) ? space : /[\w/]/u.test(char) ? char : `\\\\?\\u{${char.codePointAt(0)?.toString(16)}}`)).join("");
  return text.replace(new RegExp(`(?<=${word ? `(?:^|["'=:,])` : `["']`}(?:[a-z]:)?)${shape("\\s")}`, "giu"), (path) => path.replace(/\s/gu, "\x01"))
    .replace(new RegExp(shape("\\\\\\s"), "giu"), (path) => path.replace(/\\\s/gu, "\x02"));
}
export const spacesBack = (text: string): string => text.replace(/[\x01\x02]/gu, " ");
// The path rules take a backslash for part of a name, and a letter of any script or a `~` needs none.
const toEscape = /[^\p{L}\p{M}\p{N}_./@+:~-]/gu;

const keywords = new Set(["do", "then", "else", "elif", "if", "while", "until", "!", "{", "}", "done", "fi", "time"]);
const maxForms = 16;

type ShellWord = { start: number; end: number; text: string; quotes: number; bare: boolean; expands: boolean };
type Segment = { words: ShellWord[]; before: string; after: string; depth: number };
type HeredocBody = { dash: string; quoted: boolean; delimiter: string; words: ShellWord[]; marker: ShellWord; start: number; end: number; after: number };
type NameUse = { start: number; end: number; name: string; odd: boolean };
type Shell = { segments: Segment[]; bodies: HeredocBody[]; uses: NameUse[] };

// The command as the shell splits it: `segments` (their words, the operators around them, the `(` depth),
// `bodies` (the here-docs) and `uses` (each `$NAME`). null when it holds something this reader does not follow.
const readShell = (command: string): Shell | null => {
  const segments: Segment[] = [];
  const bodies: HeredocBody[] = [];
  const uses: NameUse[] = [];
  let words: ShellWord[] = [];
  let word: ShellWord | null = null;
  let before = "";
  let depth = 0;
  let pending: { dash: string; quoted: boolean; delimiter: string; words: ShellWord[]; marker: ShellWord }[] = [];
  let at = 0;
  const begin = (): ShellWord => (word ??= { start: at, end: at, text: "", quotes: 0, bare: false, expands: false });
  const close = (): void => {
    if (word !== null) words.push(Object.assign(word, { end: at }));
    word = null;
  };
  const cut = (operator: string): void => {
    close();
    if (words.length > 0) segments.push({ words, before, after: operator, depth });
    // An empty segment (`&&` then a newline) keeps the operator that really joins the two commands.
    if (words.length > 0 || operator !== "\n" || before === "") before = operator;
    words = [];
  };
  // A `$` outside single quotes: a name is recorded, `$?` and `$1` pass, a substitution ends the reading.
  const dollar = (): boolean => {
    const rest = command.slice(at);
    const name = /^\$(?:([A-Za-z_]\w*)|\{([A-Za-z_]\w*)\})/u.exec(rest);
    if (name === null) {
      if (/^\$[({'"[]/u.test(rest)) return false;
      begin().expands = true;
      begin().text += "$";
      at += 1;
      return true;
    }
    begin().expands = true;
    begin().text += name[0];
    // zsh reads `$p:h` and `$p[1]` as more than the name.
    uses.push({ start: at, end: at + name[0].length, name: name[1] ?? name[2] ?? "", odd: /^(?::[A-Za-z]|\[)/u.test(rest.slice(name[0].length)) });
    at += name[0].length;
    return true;
  };
  while (at < command.length) {
    const ch = command[at] ?? "";
    const next = command[at + 1];
    if (ch === "\0" || ch === "\r" || ch === "`") return null;
    if (ch === "\\") {
      if (next === undefined) return null;
      if (next !== "\n") {
        begin().text += next;
        begin().bare = true;
      }
      at += 2;
    } else if (ch === "'") {
      const end = command.indexOf("'", at + 1);
      if (end < 0) return null;
      const inner = command.slice(at + 1, end);
      if (pending.length > 0 && inner.includes("\n")) return null;
      begin().text += inner;
      begin().quotes += 1;
      at = end + 1;
    } else if (ch === "\"") {
      begin().quotes += 1;
      at += 1;
      while (command[at] !== "\"") {
        const inner = command[at];
        if (inner === undefined || inner === "`" || (inner === "\n" && pending.length > 0)) return null;
        if (inner === "$") {
          if (!dollar()) return null;
        } else if (inner === "\\" && /[$`"\\\n]/u.test(command[at + 1] ?? "")) {
          if (command[at + 1] !== "\n") begin().text += command[at + 1] ?? "";
          at += 2;
        } else {
          begin().text += inner;
          at += 1;
        }
      }
      at += 1;
    } else if (ch === "$") {
      if (!dollar()) return null;
      begin().bare = true;
    } else if (ch === "#" && word === null) {
      const end = command.indexOf("\n", at);
      const comment = command.slice(at, end < 0 ? command.length : end);
      // Where comments are off, a quote or a here-doc marker in one would count.
      if (/['"\\<$`;&|()]/u.test(comment)) return null;
      at += comment.length;
    } else if (ch === "<" && next === "<") {
      const open = /^<<(-?)[ \t]*(?:(['"])([A-Za-z_]\w*)\2|([A-Za-z_]\w*))(?=[\s;&|)>]|$)/u.exec(command.slice(at));
      if (open === null || (word !== null && !/^\d*$/u.test((word as ShellWord).text))) return null;
      close();
      const marker = begin();
      marker.text = "<<";
      at += open[0].length;
      close();
      pending.push({ dash: open[1] ?? "", quoted: Boolean(open[2]), delimiter: open[3] ?? open[4] ?? "", words, marker });
    } else if ((ch === "<" || ch === ">") && next === "(") {
      return null;
    } else if (ch === "<" || ch === ">" || (ch === "&" && (next === ">" || /[<>]/u.test(command[at - 1] ?? "")))
      || (ch === "|" && command[at - 1] === ">")) {
      begin().text += ch;
      begin().bare = true;
      at += 1;
    } else if (ch === "\n") {
      cut("\n");
      at += 1;
      for (const body of pending) {
        const start = at;
        for (;;) {
          if (at >= command.length) return null;
          const line = command.slice(at, command.indexOf("\n", at) < 0 ? command.length : command.indexOf("\n", at));
          if ((body.dash !== "" ? line.replace(/^\t+/u, "") : line) === body.delimiter) {
            const end = at;
            at = Math.min(command.length, at + line.length + 1);
            bodies.push({ ...body, start, end, after: at });
            break;
          }
          at += line.length + 1;
        }
      }
      pending = [];
    } else if (/[;&|()]/u.test(ch)) {
      if (ch === "(" && (next === "(" || word !== null)) return null;
      const operator = next === ch && ch !== "(" && ch !== ")" ? ch + next : ch;
      cut(operator);
      if (ch === "(") depth += 1;
      if (ch === ")") depth -= 1;
      at += operator.length;
    } else if (/\s/u.test(ch)) {
      close();
      at += 1;
    } else {
      begin().text += ch;
      begin().bare = true;
      at += 1;
    }
  }
  if (pending.length > 0) return null;
  cut("");
  return { segments, bodies, uses };
};

const commandWords = ({ words }: Segment): ShellWord[] => {
  let first = 0;
  while (first < words.length && keywords.has(words[first]?.text ?? "")) first += 1;
  return words.slice(first);
};
const baseName = (word: string): string => word.split("/").at(-1) ?? "";
type Edit = { start: number; end: number; text: string | false };
const edited = (text: string, edits: readonly Edit[]): string => [...edits].sort((a, b) => b.start - a.start)
  .reduce((out, { start, end, text: put }) => out.slice(0, start) + (put === false ? "" : put) + out.slice(end), text);

// ---- Python that only edits files ----

// Modules that hold data and files. A program is started, and a name looked up at run time, through the others.
const dataModules = new Set(["re", "json", "sys", "os", "os.path", "pathlib", "glob", "fnmatch", "io", "datetime", "time", "math", "collections",
  "itertools", "functools", "textwrap", "difflib", "hashlib", "shutil", "tempfile", "csv", "statistics", "string", "random", "unicodedata", "struct",
  "zlib", "base64", "enum", "dataclasses", "decimal", "fractions", "bisect", "heapq", "copy", "pprint", "html", "numpy", "PIL"]);
// What reaches a program, a secret or another name outside the strings: found here, the code is judged as typed.
const notData = /system|popen|exec|spawn|fork|startfile|environ|getenv|putenv|eval|compile|import_|getattr|setattr|delattr|globals|locals|\bvars\b|modules|builtins|breakpoint|pickle|type_hints|dispatch|\bhelp\b|\.show\b|\binput\b|__(?!name__|file__|init__|version__)\w+__/iu;
// What a string may hold that the path rules read: a path, cut where a character no path has begins (a regex, a tag).
// Text of which some word is no path is prose, unless the whole of it is one path with spaces.
const pathy = /^[~.]|\/|^id_|\.(?:pem|key|p12|pfx|keystore|jks)$|credentials/iu;
const secretEnd = /(?:^|\/)(?:\.env[\w.-]*|id_\w+|\.netrc|[^/]*\.(?:pem|key|p12|pfx|keystore|jks))$/iu;
const homePaths = (text: string): string => text.replace(/\$(?:HOME\b|\{HOME\})(?=\/)/gu, "~");
// Every path in a string, whatever words stand beside it.
const everyPath = (text: string): string => homePaths(text).split(/[^\w./~@+*%:-]+/u).filter((piece) => pathy.test(piece)).join(" ");
// The same for a string the code takes apart itself (`"a.md ../b".split()`, `json.loads("…")`), at whatever character.
const secretPart = /\.(?:env|netrc|npmrc|ssh|aws|pem|key|p12|pfx|jks)(?![A-Za-z])|id_(?:rsa|dsa|ecdsa|ed25519)/giu;
const everyPart = (text: string): string => [everyPath(text.replace(/\\./gu, " ").replaceAll(":", " ")), ...text.match(secretPart) ?? []].join(" ").trim();
const keptText = (typed: string): string => {
  const text = homePaths(typed);
  if (!text.includes("\n") && (secretEnd.test(text.trim()) || /(?:^|\/)\.\.\//u.test(text))) return everyPath(text);
  const words = text.replace(/["'\\`$]/gu, "").split(/\s+/u).filter(Boolean);
  const oneLine = !text.trim().includes("\n") && /^(?:~|\.{0,2})\/[\w.~]/u.test(text.trim());
  if (!oneLine && !words.every((word) => pathy.test(word))) return "";
  return words.flatMap((word) => word.split(/[^\w./~@+*%:-]+/u)).filter((piece) => oneLine || pathy.test(piece)).join(" ").trim();
};

// The code with its comments gone and each string replaced by the path it holds, or by "". An f-string keeps what is
// in its braces. null when the code does not read as Python this simple.
const takenApart = /^\s*\)*\s*\.\s*(?:r?split|splitlines|r?partition)\b/u;
const withoutStrings = (code: string, keep: (text: string) => string = keptText, listed: ReadonlySet<string> = new Set()): string | null => {
  let out = "";
  let at = 0;
  let nested = 0;
  // Reads one string from its opening quote; appends what stays of it. Returns false for an unterminated one.
  const string = (prefix: string): boolean => {
    const quote = code.startsWith((code[at] ?? "").repeat(3), at) ? (code[at] ?? "").repeat(3) : (code[at] ?? "");
    const fields = /[ft]/iu.test(prefix);
    let text = "";
    const inner: string[] = [];
    at += quote.length;
    for (;;) {
      if (at >= code.length || (quote.length === 1 && code[at] === "\n")) return false;
      if (code.startsWith(quote, at)) break;
      if (code[at] === "\\") {
        text += code.slice(at, at + 2);
        at += 2;
      } else if (fields && /^(?:\{\{|\}\})/u.test(code.slice(at, at + 2))) {
        at += 2;
      } else if (fields && code[at] === "{") {
        at += 1;
        const field = scan("}");
        if (field === null) return false;
        inner.push(field);
      } else {
        text += code[at] ?? "";
        at += 1;
      }
    }
    at += quote.length;
    // The statement so far: the name this string goes to, while the line or its brackets are open.
    const [, name, rest] = /(?:^|\n)[ \t]*(\w+)[ \t]*\+?=(?!=)([^\n]*|[^\n]*[([{][\s\S]*)$/u.exec(out.slice(-2000)) ?? [];
    const parts = takenApart.test(code.slice(at, at + 40)) || /\bloads\s*\(\s*$/u.test(out.slice(-20)) || (rest !== undefined && name !== undefined && listed.has(name));
    const kept = JSON.stringify(parts ? everyPart(text) : keep(text));
    out += inner.length > 0 ? `(${[kept, ...inner].join(", ")})` : kept;
    return true;
  };
  // Reads code up to `until` (a closing brace of an f-string field, or the end) and returns it without its strings.
  function scan(until: string | null): string | null {
    if (nested > 8) return null;
    nested += 1;
    const saved = out;
    out = "";
    let brackets = 0;
    let spec = false;
    for (;;) {
      const ch = code[at];
      if (ch === undefined) {
        if (until !== null) return null;
        break;
      }
      if (until !== null && brackets === 0 && ch === until) {
        at += 1;
        break;
      }
      // After the `:` of a field come format characters, where a quote is only a quote; a nested field is code again.
      if (spec) {
        at += 1;
        if (ch === "\n") return null;
        if (ch === "{") {
          const field = scan("}");
          if (field === null) return null;
          out += ` ${field} `;
        }
        continue;
      }
      if (until !== null && brackets === 0 && ch === ":") {
        spec = true;
        at += 1;
        continue;
      }
      if (ch === "'" || ch === "\"") {
        const prefix = /(?<![A-Za-z0-9_])[A-Za-z]{1,2}$/u.exec(out.slice(-3))?.[0] ?? "";
        if (prefix !== "" && !/^(?:[rbuft]|[rbft]{2})$/iu.test(prefix)) return null;
        out = out.slice(0, out.length - prefix.length);
        if (!string(prefix)) return null;
        continue;
      }
      if (ch === "#") {
        if (until !== null) return null;
        const comment = /^[^\n]*/u.exec(code.slice(at))?.[0] ?? "";
        at += comment.length;
        continue;
      }
      if ("([{".includes(ch)) brackets += 1;
      if (")]}".includes(ch)) brackets -= 1;
      if (brackets < 0) return null;
      out += ch;
      at += 1;
    }
    const read = out;
    out = saved;
    nested -= 1;
    return read;
  }
  return scan(null);
};

// Whether some file the code (its strings blank) opens is not one string, nor a name set to one.
const opensUnknown = (bare: string): boolean => [...bare.matchAll(/(?:\bopen|\bPath)\(\s*([^,()]*)|\b(\w+)\.(?:write_text|write_bytes|open)\(/gu)].some(([, first, owner]) => {
  const name = (first ?? owner ?? "").trim();
  return name !== `""` && !(/^\w+$/u.test(name) && new RegExp(`(?:^|\\n|;)[ \\t]*${name}[ \\t]*=[ \\t]*(?:""|(?:pathlib\\.)?Path\\(\\s*""\\s*\\))[ \\t]*(?:\\n|;|$)`, "u").test(bare));
});
// Whether the code (its strings blank) changes no file: no word that writes, `open` without a mode, only the parts of
// `os` that look, and `replace` only on text (two arguments).
const writesWords = /writ|unlink|remove|rename|mkdir|rmdir|makedirs|rmtree|copy|move|dump\b|save|truncate|touch|chmod|chown|link|utime|tofile|memmap|fileio|fdopen|extract|shutil|tempfile|\bos[ \t]+as\b|\bfrom[ \t]+os[ \t]+import|\bos\.(?!path\b|walk\b|listdir\b|scandir\b|stat\b|getcwd\b|sep\b)|(?<!\.)\breplace\(|\.replace\((?![^()]*(?:\([^()]*\)[^()]*)*,\s*[^)\s])/iu;
const onlyReads = (bare: string): boolean => !writesWords.test(bare) && [...bare.matchAll(/(\bImage)?(\.?)\bopen\b(\(?)([^()]*(?:\([^()]*\)[^()]*)*)/gu)].every(([, image, dot, call, args]) => {
  const [, ...more] = (args ?? "").split(",");
  return Boolean(call) && !(args ?? "").includes("*") && (Boolean(image) || dot !== "." || !(args ?? "").trim()) && more.every((arg) => /^\s*(?:encoding|errors|newline)\s*=\s*""\s*$/u.test(arg));
});

// The plain form of Python code that only works on data and files; null for any other code. A name outside ASCII, a
// carriage return or a coding line would let Python read other code than this does.
type PlainPython = { text: string; reads: string | null; finds: boolean };
const plainPythonOf = (code: string): PlainPython | null => {
  if (/[\r\0\f]/u.test(code) || /^(?:[^\n]*\n)?[ \t]*#[^\n]*coding[:=]/u.test(code)) return null;
  const bare = withoutStrings(code, () => "");
  if (bare === null || /[^\t\n\x20-\x7e]|\\/u.test(bare) || notData.test(bare.replace(/\bre\.compile\b/gu, "re"))) return null;
  const imports = [...bare.matchAll(/(?:\bfrom[ \t]+([\w.]+)[ \t]+)?\bimport\b[ \t]*([\w., \t]*|\([\w., \t\n]*\))/gu)];
  const roots = imports.flatMap(([, from, names]) => (from !== undefined && from !== "" ? [from] : (names ?? "").split(",").map((name) => name.trim().split(/\s+/u)[0] ?? "")));
  if (!roots.every((name) => dataModules.has(name) || dataModules.has(name.split(".")[0] ?? ""))) return null;
  // `import *` hides which names come in.
  if (/\bimport[ \t]*\*/u.test(bare)) return null;
  // Names whose text is taken apart later: the paths in it are single words by then.
  const listed = new Set([...bare.matchAll(/\b(\w+)\s*\.\s*(?:r?split|splitlines|r?partition)\b|\bloads\s*\(\s*(\w+)/gu)].map(([, split, loaded]) => split ?? loaded ?? ""));
  const withPaths = withoutStrings(code, keptText, listed);
  const every = withoutStrings(code, everyPath);
  if (withPaths === null || every === null) return null;
  return {
    text: withPaths.split("\n").filter((line) => line.trim()).join("\n"),
    reads: onlyReads(bare) ? pathsIn(every) : null,
    // The files it writes may be found by the code, or named in data it reads, and named nowhere here.
    finds: /\b(?:r?glob|iterdir|walk|listdir|scandir|fnmatch)\b/u.test(bare) || (/\b(?:loads?|reader|readlines?|argv|stdin)\b|\bin[ \t]+open\(|\.read\(\)\s*\.\s*split/u.test(bare) && opensUnknown(bare))
  };
};

// The paths that Python code which only reads names, to be judged as `cat` of them; null when one is no plain word.
const pathsIn = (plain: string): string | null => {
  const words = [...plain.matchAll(/"([^"]*)"/gu)].flatMap(([, text]) => (text ?? "").split(" ")).filter((word) => word !== "" && !word.startsWith("-"));
  return words.every((word) => /^[\w./~@+:-]+$/u.test(word)) ? words.join(" ") : null;
};

const pythonProgram = /^python[\d.]*$/u;
const plainFlag = /^-[uBIsSE]+$/u;
// Programs that can take a program's output, or run beside a here-doc, without running any of its text.
const pipeReaders = new Set(["grep", "egrep", "fgrep", "head", "tail", "wc", "cut", "sort", "uniq", "tr", "cat", "nl", "column"]);
const runsNoFilePrograms = new Set([...pipeReaders, "cd", "mkdir", "echo", "printf", "ls", "diff", "cmp", "touch", "true", "test", "[", "rm", "cp", "mv", "for", "stat", "sleep", "date"]);
// git commands that start nothing a here-doc could have written (its hooks live in `.git`, which no run writes).
const gitRunsNoFile = new Set(["status", "diff", "log", "show", "add", "commit", "ls-files", "rev-parse", "branch", "checkout", "switch", "restore",
  "grep", "blame", "fetch", "config", "merge-base", "remote", "describe", "mv", "rm", "init", "apply", "worktree", "stash", "shortlog", "cat-file", "ls-tree"]);
const assignShape = /^([A-Za-z_]\w*)(\+?)=([\s\S]*)$/u;
// The words of a command past its redirects and their targets.
const operandsOf = (words: readonly ShellWord[]): ShellWord[] => words.filter(({ text }, at) => !/^(?:\d*|&)[<>]/u.test(text) && !/^(?:(?:\d*|&)(?:<|>>?|>\||<>|[<>]&))$/u.test(words[at - 1]?.text ?? ""));
const sedPrint = /^(?:(?:\d+|\$|\/[^/]*\/)(?:,(?:\+?\d+|\$|\/[^/]*\/))?p[;\s]*)+$/u;
// Whether a command runs no file: a reader, `sed -n` that prints, awk with its program on the line, a syntax check.
const runsNoFile = (words: readonly ShellWord[]): boolean => {
  const [name, ...args] = operandsOf(words).map(({ text }, at) => (at === 0 ? baseName(text) : text));
  if (name === undefined || runsNoFilePrograms.has(name)) return true;
  if (name === "git") return gitRunsNoFile.has(args[args[0] === "-C" ? 2 : 0] ?? "");
  if (name === "sed") return /^-n?E?$|^-En$/u.test(args[0] ?? "") && sedPrint.test(args[1] ?? "") && args.slice(2).every((arg) => !arg.startsWith("-"));
  if (name === "awk") return !args.some((arg) => /^-(?![Fv])/u.test(arg) || /system|getline|\||@/u.test(arg));
  if (name === "node") return args[0] === "--check" && args.slice(1).every((arg) => !arg.startsWith("-"));
  return /^(?:ba|z)?sh$/u.test(name) && args[0] === "-n" && args.slice(1).every((arg) => !/^[-+]/u.test(arg));
};
const textFile = /\.(?:md|txt|json|csv|html|css|svg|png)$/iu;

// The command without the text it only writes: a quoted here-doc to `cat`, and the strings of Python that edits files.
const withoutData = (command: string): string => {
  const shell = readShell(command);
  if (shell === null) return command;
  const { segments, bodies } = shell;
  // What a command prints goes to the user or to a reader, never into a shell.
  const outputRead = (index: number): boolean => {
    for (let at = index; segments[at]?.after === "|"; at += 1) {
      if (segments[at + 1] === undefined || !pipeReaders.has(baseName(commandWords(segments[at + 1] as Segment)[0]?.text ?? ""))) return false;
    }
    return segments[index]?.depth === 0;
  };
  // A program that runs files runs none the text could have been written to: it names each file in full, and no such
  // name (nor a project file it reads by itself) is anywhere else in the command. npm's bare words are script names, and
  // a document given to a node or Python script is read by it.
  const runsNothingNamed = ({ words: all }: Segment): boolean => {
    const first = all[0] as ShellWord;
    const last = all[all.length - 1] as ShellWord;
    const rest = command.slice(0, first.start) + command.slice(last.end);
    if (/package\.json|makefile|justfile|\.npmrc|\.config\.|conftest/iu.test(rest)) return false;
    const words = commandWords({ words: all, before: "", after: "", depth: 0 });
    const [program, script] = words.filter(({ text }) => !text.startsWith("-")) as [ShellWord, ShellWord?];
    return words.every((word) => {
      const text = word.text.replace(/^(?:\d*|&)[<>]+[&|]?/u, "").replace(/\/+$/u, "");
      if (word.expands || /[*?[\]{}]/u.test(text)) return false;
      if (text === "" || text.startsWith("-") || (word === program && !text.includes("/"))) return true;
      if (program.text === "npm" && /^[\w:-]+$/u.test(text)) return true;
      if (/^(?:node|python[\d.]*)$/u.test(program.text) && word !== script && textFile.test(text)) return true;
      // A quoted word can hold a whole command (`bash -c "bash run.sh"`), so each piece of it counts.
      return text.split(/[\s;&|()<>'"=,]+/u).every((piece) => piece === "" || !rest.includes(baseName(piece)));
    });
  };
  // A here-doc that is only data leaves with its marker and its end line.
  const gone = ({ marker, start, after }: HeredocBody): Edit[] => [{ start: marker.start, end: marker.end, text: "" }, { start, end: after, text: "" }];
  const edits: Edit[] = [];
  const texts: Edit[] = [];
  const others: Segment[] = [];
  let finds = false;
  segments.forEach((segment, index) => {
    const [program, ...args] = commandWords(segment);
    const name = baseName(program?.text ?? "");
    const fed = bodies.filter(({ words }) => words === segment.words);
    if (name === "cat" && outputRead(index)) texts.push(...fed.filter(({ quoted }) => quoted).flatMap(gone));
    if (runsNoFile(commandWords(segment)) || segment.words.every(({ text }) => assignShape.test(text))) return;
    if (pythonProgram.test(name) && outputRead(index)) {
      const flags = args.findIndex(({ text }) => !plainFlag.test(text));
      const [first, code] = args.slice(flags) as [ShellWord?, ShellWord?];
      if (first?.text === "-c" && code !== undefined && code.quotes === 1 && !code.bare && !code.expands) {
        // The code word is one quoted piece with nothing for the shell to fill in.
        const plain = plainPythonOf(code.text);
        finds ||= plain?.finds ?? false;
        if (typeof plain?.reads === "string") { edits.push({ ...(program as ShellWord), text: "cat" }, { start: first.start, end: code.end, text: plain.reads }); return; }
        if (plain !== null) { edits.push({ start: code.start, end: code.end, text: `'${plain.text.replaceAll("'", "")}'` }); return; }
      } else if (fed.length === 1 && fed[0]?.quoted === true && fed[0] !== undefined && (first?.text === "-" || operandsOf(args.slice(flags)).length === 0)) {
        const plain = plainPythonOf(command.slice(fed[0].start, fed[0].end));
        finds ||= plain?.finds ?? false;
        if (typeof plain?.reads === "string") { edits.push({ ...(program as ShellWord), text: `cat ${plain.reads}` }, ...gone(fed[0])); return; }
        if (plain !== null) { edits.push({ start: fed[0].start, end: fed[0].end, text: plain.text === "" ? false : `${plain.text}\n` }); return; }
      }
    }
    others.push(segment);
  });
  return others.length <= maxForms && !(finds && others.length > 0) && others.every(runsNothingNamed) ? edited(command, [...edits, ...texts]) : command;
};

// ---- Names that stand for a plain word ----

const plainValue = /^[\w./@%+:,-]+$/u;
// Programs that can give a name another value or change how the shell reads one, and those that run such a program.
const changesNames = new Set(["eval", "source", ".", "read", "let", "declare", "typeset", "local", "export", "readonly", "unset", "print", "mapfile",
  "readarray", "getopts", "select", "set", "setopt", "unsetopt", "shopt", "emulate", "trap", "alias", "function", "vared", "strftime", "zparseopts",
  "zstat", "zformat", "zstyle", "sysread", "coproc", "builtin", "command", "noglob"]);
// `IFS` changes how a value is split; the others the shell gives a value of its own, or never sets as told.
const shellSets = /^(?:IFS|PWD|OLDPWD|SECONDS|S?RANDOM|LINENO|EPOCH\w+|_|FUNCNAME|GROUPS|DIRSTACK|PIPESTATUS|HISTCMD|BASH\w*|COMP_\w+|SHELLOPTS|E?UID|PPID|REPLY|ARGC)$/u;
const opensBlock = new Set(["if", "while", "until", "case", "for", "{"]);
const closesBlock = new Set(["fi", "done", "esac", "}"]);

type KnownName = { list: string[] | null; from: number; block: number | undefined; until: number };
// The names of a command, each with the plain values it can have and where they hold: a loop name inside its loop, an
// assignment until its block or its `&&` chain ends (after that, it may never have run). A name set twice has none.
const knownNames = (segments: readonly Segment[]): Map<string, KnownName> | null => {
  const names = new Map<string, KnownName>();
  const define = (name: string, list: string[] | null, from: number, block: number | undefined): void => {
    names.set(name, names.has(name) ? { list: null, from, block, until: Number.POSITIVE_INFINITY } : { list, from, block, until: Number.POSITIVE_INFINITY });
  };
  const open: number[] = [];
  const closed = new Map<number, number>();
  for (const [index, segment] of segments.entries()) {
    let first = 0;
    for (; first < segment.words.length; first += 1) {
      const current = segment.words[first] as ShellWord;
      if (opensBlock.has(current.text)) open.push(current.start);
      else if (closesBlock.has(current.text)) {
        if (open.length === 0) return null;
        closed.set(open.pop() as number, current.start);
      }
      if (!keywords.has(current.text)) break;
    }
    const words = segment.words.slice(first);
    const program = operandsOf(words).find(({ text }) => !assignShape.test(text))?.text ?? "";
    if (changesNames.has(program) || ((program === "printf" || program === "wait") && words.slice(1).some(({ text }) => /^-\w*[vp]/u.test(text)))) return null;
    if (program === "for") {
      const at = words.findIndex(({ text }) => text === "in");
      const list = at === 2 ? words.slice(3) : [];
      const plain = list.length > 0 && list.every(({ text, expands }) => !expands && plainValue.test(text));
      for (const { text } of words.slice(1, at < 0 ? words.length : at)) define(text, plain ? list.map((word) => word.text) : null, (words[words.length - 1] as ShellWord).end, open[open.length - 1]);
      continue;
    }
    const joins = ["", ";", "\n", "&&"];
    const alone = segment.depth === 0 && joins.includes(segment.before) && joins.includes(segment.after) && words.every(({ text }) => assignShape.test(text));
    for (const { text, expands, end } of words) {
      const match = assignShape.exec(text);
      if (match === null) continue;
      const [, name, adds, value] = match as unknown as [string, string, string, string];
      if (shellSets.test(name)) return null;
      define(name, alone && !expands && adds !== "+" && plainValue.test(value) ? [value] : null, end, open[open.length - 1]);
      if (segment.before !== "&&") continue;
      let last = index;
      while (segments[last]?.after === "&&") last += 1;
      const known = names.get(name);
      if (known !== undefined) known.until = (segments[last]?.words.at(-1) as ShellWord).end;
    }
  }
  if (open.length > 0) return null;
  for (const known of names.values()) if (known.block !== undefined) known.until = Math.min(known.until, closed.get(known.block) ?? known.until);
  return names;
};

// The command once per value of its names; null when there would be more than `budget` of them.
const namedForms = (command: string, budget: number): string[] | null => {
  const shell = readShell(command);
  const names = shell !== null && shell.uses.length > 0 ? knownNames(shell.segments) : null;
  if (names === null) return [command];
  const holds = ({ name, start, odd }: NameUse): boolean => !odd && Boolean(names.get(name)?.list !== null && names.get(name) !== undefined) && (names.get(name)?.from ?? 0) <= start && start < (names.get(name)?.until ?? 0);
  const use = shell?.uses.find(holds);
  if (use === undefined || shell === null) return [command];
  const values = new Set(names.get(use.name)?.list ?? []);
  if (values.size > budget) return null;
  const forms: string[] = [];
  for (const value of values) {
    const same = shell.uses.filter((other) => other.name === use.name && holds(other));
    const more = namedForms(edited(command, same.map(({ start, end }) => ({ start, end, text: value }))), Math.floor(budget / values.size));
    if (more === null) return null;
    forms.push(...more);
  }
  return forms;
};

// ---- Reads of one setting ----

// Keys whose value is a name, a switch or an address, never a credential or a command's output.
const settingKey = /^(?:remote\.[\w./-]+\.(?:url|fetch)|user\.(?:name|email|signingkey)|(?:core|branch|init|pull|push|diff|merge|commit|color|status|rerere)\.[\w./-]+)$/iu;
const readsOne = new Set(["--get", "--get-all", "--local", "--global", "--system", "--show-origin", "--show-scope"]);

// Listing tags (`tag -l`) and a dry-run clean only list.
const listsTags = /^(?:-l|--list|-n\d*|-i|--ignore-case|--(?:sort|format|contains|no-contains|merged|no-merged|points-at|column)(?:=.*)?)$/u;
const onlyLists = (verb: string | undefined, rest: readonly ShellWord[]): boolean => {
  const flags = rest.filter(({ text }) => text.startsWith("-")).map(({ text }) => text);
  if (rest.some(({ expands }) => expands)) return false;
  if (verb === "tag") return rest.length === 0 || (flags.some((flag) => flag === "-l" || flag === "--list") && flags.every((flag) => listsTags.test(flag)));
  return verb === "clean" && flags.some((flag) => flag === "--dry-run" || /^-[dxXfq]*n[dxXfq]*$/u.test(flag)) && flags.every((flag) => /^-[ndxXfq]+$|^--dry-run$/u.test(flag));
};

// `git config user.name` reads one setting and is as plain as `git status`, the form the rules know. A second word
// after the key would set it.
const withoutSettingReads = (command: string): string => {
  const shell = readShell(command);
  if (shell === null) return command;
  const edits = shell.segments.flatMap((segment) => {
    const words = operandsOf(commandWords(segment));
    const at = words[1]?.text === "-C" ? 3 : 1;
    if (words[0]?.text !== "git") return [];
    const rest = words.slice(at + 1);
    const verb = words[at];
    if (verb !== undefined && onlyLists(verb.text, rest)) return [{ ...verb, text: "status" }, ...rest.map(({ start, end }): Edit => ({ start, end, text: "" }))];
    if (verb?.text !== "config") return [];
    const keys = rest.filter(({ text }) => !readsOne.has(text));
    if (keys.length !== 1 || keys[0]?.expands === true || !settingKey.test(keys[0]?.text ?? "")) return [];
    return [{ ...verb, text: "status" }, ...rest.map(({ start, end }): Edit => ({ start, end, text: "" }))];
  });
  return edited(command, edits);
};

// ---- Here-doc markers that open nothing ----

/**
 * The command with each `<<WORD` that opens no here-doc (inside quotes, a comment or arithmetic) spelled
 * `__WORD`, so a rule that finds here-docs by their marker still reads the lines after it: in
 * `echo "<<EOF"`, newline, a push, the push runs.
 */
export function withoutFalseMarkers(command: string): string {
  const lines = String(command ?? "").split("\n");
  // What encloses the current character: ' " $' ( (( or `; empty at the top.
  const inside: string[] = [];
  for (let row = 0; row < lines.length; row += 1) {
    const line = lines[row] ?? "";
    const opened: { dash: boolean; delimiter: string }[] = [];
    let out = "";
    let comment = false;
    for (let at = 0; at < line.length; at += 1) {
      const ch = line[at] ?? "";
      const top = inside.at(-1);
      const quoted = top === "'" || top === "\"" || top === "$'";
      const marker = /^<<-?[ \t]*(['"]?)([A-Za-z_][\w-]*)\1/u.exec(line.slice(at));
      if (marker !== null && line[at - 1] !== "<") {
        // `<<EOF.x` ends at a line the rules would not find, so they read its text as commands.
        if (quoted || comment || top === "((" || !/^[\s;|&<>()]?$/u.test(line[at + marker[0].length] ?? "")) {
          out += "__";
          at += 1;
        } else {
          opened.push({ dash: line[at + 2] === "-", delimiter: marker[2] ?? "" });
          out += marker[0];
          at += marker[0].length - 1;
        }
        continue;
      }
      out += ch;
      if (comment) continue;
      if (ch === "\\" && top !== "'") {
        out += line[at + 1] ?? "";
        at += 1;
      } else if (top === "'" || top === "$'") {
        if (ch === "'") inside.pop();
      } else if (ch === "\"") {
        if (top === "\"") inside.pop();
        else inside.push(ch);
      } else if (ch === "`") {
        if (top === "`") inside.pop();
        else inside.push(ch);
      } else if (ch === "(" && (top !== "\"" || line[at - 1] === "$")) {
        const double = line[at + 1] === "(";
        inside.push(double ? "((" : "(");
        if (double) {
          out += "(";
          at += 1;
        }
      } else if (ch === ")" && (top === "(" || (top === "((" && line[at + 1] === ")"))) {
        inside.pop();
        if (top === "((") {
          out += ")";
          at += 1;
        }
      } else if (ch === "'" && top !== "\"") {
        inside.push(line[at - 1] === "$" ? "$'" : "'");
      } else if (ch === "#" && !quoted && /[\s;&|(]/u.test(line[at - 1] ?? " ")) {
        comment = true;
      }
    }
    lines[row] = out;
    for (const { dash, delimiter } of opened) {
      do row += 1;
      while (row < lines.length && (dash ? (lines[row] ?? "").replace(/^\t+/u, "") : lines[row] ?? "") !== delimiter);
    }
  }
  return lines.join("\n");
}

// The rules refuse a command over 4096 bytes unread, so a longer one is worth no more forms, and all forms
// together stay near what one hook call can judge in half a second. Past `maxRead` nothing is read.
const maxJudged = 4096;
const maxTotal = 3 * maxJudged;
const maxRead = 200_000;
// `T=$(mktemp -d)` makes a new folder, so the name stands for one: written here as a folder no one else has.
const madeFolder = `/tmp/.${runtimeDirectoryName}-mktemp-`;
const newFolder = /(?<=^|[\s;&|(])([A-Za-z_]\w*)=("?)\$\(mktemp -d(?: -t [\w.-]+| (?:\/tmp\/)?[\w.-]+)?\)\2(?=[\s;&|)]|$)/gu;
/** Whether a path lies in a folder the judged command makes with `mktemp -d`. */
export const inMadeFolder = (target: string): boolean => target.startsWith(madeFolder);
const formsOf = (typed: string): string[] => {
  const command = typed.replace(newFolder, (_whole, name: string) => `${name}=${madeFolder}${name}`);
  const plain = withoutData(command);
  const named = plain.length > maxJudged ? null : namedForms(plain, maxForms);
  const forms = named !== null && named.join("").length <= Math.max(maxTotal, plain.length) ? named : [plain];
  return forms.map(withoutSettingReads);
};

export type ShellSegmentView = { readonly words: readonly string[]; readonly before: string; readonly after: string; readonly depth: number };

/** The command's segments as the guard's path rules need them, or null when this reader does not follow it. */
export function shellSegmentsOf(command: string): ShellSegmentView[] | null {
  const shell = readShell(command);
  return shell === null ? null : shell.segments.map(({ words, before, after, depth }) => ({ words: words.map(({ text }) => text), before, after, depth }));
}

/** What a command writes before it runs a script, as the guard's flow needs it: literal texts by absolute path, `undefined` for a text not read here, and whether a step writes files it does not name (an unpack, a clone). */
export function commandWrites(command: string, cwd: string): { readonly written: ReadonlyMap<string, string | undefined>; readonly opaque: boolean } {
  const written = new Map<string, string | undefined>();
  let opaque = false;
  const shell = readShell(command);
  if (shell === null) return { written, opaque };
  const { segments, bodies } = shell;
  let here = cwd;
  const resolve = (word: string): string => {
    const text = word.replace(/^~(?=\/|$)/u, homedir());
    // The flow of the script rules looks a file up as `node:path` writes it.
    if (windows) return absolute(here, text);
    return text.startsWith("/") ? text : `${here}/${text}`;
  };
  for (const segment of segments) {
    const words = commandWords(segment).map(({ text }) => text);
    const program = baseName(words[0] ?? "");
    if (program === "cd" && words[1] !== undefined && !words[1].includes("$")) here = resolve(words[1]);
    const body = bodies.find(({ words: bodyWords }) => bodyWords === segment.words);
    // Redirect targets: `> file`, `>file`, `>> file`, with the here-doc body or the words written as the text.
    for (let at = 0; at < words.length; at += 1) {
      const word = words[at] ?? "";
      const target = /^(\d*|&)(>>?)(.+)$/u.exec(word)?.[3] ?? (/^(\d*|&)(>>?)$/u.test(word) ? words[at + 1] : undefined);
      if (target === undefined || target.startsWith("&")) continue;
      const text = body !== undefined ? command.slice(body.start, body.end) : program === "echo" || program === "printf" ? words.slice(1).filter((piece) => !piece.startsWith(">") && !/^-[neE]+$/u.test(piece)).join(" ") : undefined;
      written.set(resolve(target), text);
    }
    const operands = words.slice(1).filter((word) => !word.startsWith("-"));
    if (program === "cp" || program === "mv" || program === "install" || program === "ln") {
      const dest = operands.at(-1);
      if (dest !== undefined) written.set(resolve(dest), undefined);
    }
    if (program === "curl" || program === "wget") {
      const at = words.findIndex((word) => word === "-o" || word === "--output");
      if (at >= 0 && words[at + 1] !== undefined) written.set(resolve(words[at + 1] as string), undefined);
      else if (words.includes("-O") || program === "wget") opaque = true;
    }
    if (program === "tar" && words.some((word) => /^-[a-z]*x/u.test(word) || (operands.length > 0 && words[1]?.startsWith("-") === false && /^x/.test(words[1] ?? "")))) opaque = true;
    if (program === "unzip" || program === "7z" || program === "7za") opaque = true;
    if (program === "git" && words[1] === "clone") opaque = true;
  }
  // Writes in code the shell feeds an interpreter: the file is written, its text is not read here.
  for (const body of bodies) {
    const text = command.slice(body.start, body.end);
    for (const match of text.matchAll(/\bopen\(\s*(['"])([^'"]+)\1\s*,\s*(?:['"][rbt+]*[wax]|mode\s*=\s*['"][rbt+]*[wax])/gu)) written.set(resolve(match[2] ?? ""), undefined);
    for (const match of text.matchAll(/\b(?:writeFileSync|appendFileSync)\(\s*(['"])([^'"]+)\1/gu)) written.set(resolve(match[2] ?? ""), undefined);
  }
  for (const match of command.matchAll(/\b(?:writeFileSync|appendFileSync)\(\s*(['"])([^'"]+)\1/gu)) written.set(resolve(match[2] ?? ""), undefined);
  return { written, opaque };
}

const pathGiven = /(?<![\w$])(?:PATH|path)(?:\[\w+\])?\+?=(?:\(([^)]*)\)|([^\s;&|()]*))|\bfor[ \t]+(?:PATH|path)[ \t]+in[ \t]+([^;\n]*)|\bunset[ \t][^;&|\n]{0,200}\bPATH\b/gu;
// The `:` of `C:/x` parts nothing.
const pathCut = windows ? /(?<!(?:^|:)[A-Za-z]):|:(?!\/)/u : ":";
const hashGiven = /\bhash[ \t]+(?:-[a-z]+[ \t]+)*?-p[ \t]+(\S+)[ \t]+([^\s;&|()]+)|(?:\bhash[ \t]+(?:-[a-z]+[ \t]+)*|\b(?:BASH_CMDS|commands)\[)([\w.+-]+)\]?=([^\s;&|()]+)/gu;
const bareName = /(?<![\w./$~{=:@%+\\-])\w[\w.+@-]*(?![\w./=({-])/gu;
const knownProgram = /^(?:(?:ba|z|da|k|fi|tc|c|a)?sh|pwsh|env|node|nodejs|bun|bunx|deno|tsx|ts-node|npm|npx|pnpm|pnpx|yarn|corepack|python[\d.]*|pypy[\d.]*|pytest|pip[\d.]*|pipx|uv|uvx|poetry|ruby|gem|bundle|rake|perl|php|composer|lua|R|Rscript|osascript|swift|java|go|cargo|make|gmake|cmake|ninja|just|[gmn]?awk|g?sed|jq|yq|git|gh|glab|docker|kubectl|find|fd|rg|grep|xargs|tee|cat|ls|cp|mv|rm|ln|dd|tar|zip|unzip|install|open|curl|wget|ssh|scp|rsync|vim?|nvim|tmux|screen|watch|parallel|time|timeout|nice|nohup|sudo|echo|printf|test|true|false|sort|head|tail|diff|patch|chmod|mkdir|touch)$/u;
const programPlace = /(^|[;&|(){}!`\n]|(?<![<>][ \t]*)["']|[ \t]-exec(?:dir)?(?=[ \t]))((?:[ \t]*(?:if|then|elif|else|while|until|do|time|exec|command|builtin|env|nohup|nice|timeout|xargs|-[\w-]+|\d\w*|[A-Za-z_]\w*=(?:"[^"\n]*"|'[^'\n]*'|[^\s;&|(){}<>"'`])*)(?=[ \t]))*[ \t]*)((?:"[^"\n]*"|'[^'\n]*'|[^\s;&|(){}<>"'`])+)/gu;
/**
 * The command with each program name that PATH or `hash` leads to a file the run can fill written as that file:
 * `PATH=$PWD/bin:$PATH ship` runs `bin/ship`, and the shape rules read a script they are given by path. Null without one.
 */
export const withProgramFiles = (given: string, cwd: string, root: string = cwd): string | null => {
  if (given.length > maxRead) return null;
  const command = keepSpaces(given, cwd);
  const renamed = /PATH|\bpath\b|\bhash\b|\bBASH_CMDS\b|\bcommands\[/u.test(command);
  if (!renamed && !command.split(/[\s;&|()<>"'`]+/u).some((word) => word.includes("/") && knownProgram.test(word.slice(word.lastIndexOf("/") + 1)))) return null;
  const bare = (text: string): string => text.replace(/\$\{PWD\}|\$\(pwd(?: -[LP])?\)|`pwd`/gu, () => "$PWD").replace(/["'\\]/gu, "");
  const typed = bare(command);
  const values = new Map<string, string>();
  for (const [, name = "", value = ""] of typed.matchAll(/(?<![\w$])([A-Za-z_]\w*)=([^\s;&|()]*)/gu)) if (!/^path$/iu.test(name)) values.set(name, value);
  const filled = (text: string): string => [1, 2, 3].reduce((now) => now.length > 4096 ? now : now.replace(/\$\{?(\w+)\}?/gu, (all, name) => values.get(name) ?? all), text);
  const folders = [cwd];
  const places = (text: string): string[] => {
    const path = spacesBack(filled(text)).replaceAll("\0", " ").replace(/^\$PWD(?=\/|$)/u, ".").replace(/^(?:~|\$\{?HOME\}?)(?=\/|$)/u, () => homedir());
    return path.includes("$") ? [] : folders.map((folder) => pathAt(folder, path));
  };
  for (const [, to = ""] of typed.matchAll(/\b(?:cd|pushd)[ \t]+([^\s;&|()]+)/gu)) if (folders.length < 16) folders.push(...places(to));
  const own = [cwd, root, tmpdir(), "/tmp", "/private/tmp", "/var/folders", "/private/var/folders"].map((top) => pathAt(cwd, top));
  const fills = (path: string): boolean => own.some((top) => path === top || path.startsWith(`${top}/`));
  const searched = new Map<string, Set<string>>();
  // Quotes keep a folder with a space whole; without them the line inside `sh -c "…"` is read too.
  for (const text of [bare(command.replace(/'[^']*'|"[^"]*"/gu, (piece) => piece.replace(/\s/gu, "\0"))), typed]) {
    for (const [, list, value, looped] of text.matchAll(pathGiven)) {
      for (const entry of value?.split(pathCut) ?? (list ?? looped ?? ".").trim().split(/\s+/u)) for (const folder of places(entry)) {
        if (searched.size >= 32 || searched.has(folder) || folder.endsWith("/node_modules/.bin") || !fills(folder)) continue;
        let names: string[] = [];
        try { names = readdirSync(folder, { withFileTypes: true }).filter((item) => !item.isDirectory()).map((item) => item.name); } catch { /* made by this command, or not there */ }
        searched.set(folder, new Set(names));
      }
    }
  }
  const tied = new Map<string, string>();
  for (const [, file, word, key, target] of typed.matchAll(hashGiven)) {
    const at = places(file ?? target ?? "");
    const path = at.find((one) => existsSync(one)) ?? at[0];
    if (path !== undefined) tied.set(word ?? key ?? "", path);
  }
  // A file this command makes is not there yet.
  const made = new Set(typed.split(/[\s;&|()<>]+/u).filter((word) => word.includes("/")).flatMap(places));
  const found = (word: string): string | undefined => {
    if (tied.has(word)) return tied.get(word);
    const folder = [...searched].find(([at, names]) => names.has(word) || made.has(pathAt(at, word)))?.[0];
    return folder === undefined ? undefined : pathAt(folder, word);
  };
  // With its interpreter in front, a file named `npm` is read as a script too. A compiled program stays as it is.
  const run = (path: string): string => {
    const file = path.replace(toEscape, "\\$&");
    let head = "";
    try {
      const info = statSync(path);
      if (!info.isFile() || info.size > maxRead) return file;
      head = readFileSync(path, "latin1").slice(0, 4096);
    } catch {
      /* made by this command */
    }
    if (head.includes("\0")) return file;
    const [, by = "sh"] = /^#![^\n]*\b(python|node|ruby|perl)/u.exec(head) ?? [];
    return `${by === "python" ? "python3" : by} ${file}`;
  };
  const named = searched.size + tied.size === 0 ? command : command.replace(bareName, (word) => {
    const path = found(word);
    return path === undefined ? word : run(path);
  });
  // `own/npm test` runs `own/npm` and nothing of npm. A file not there yet counts when this command writes it.
  const written = new Set<string>(bare(named.replace(programPlace, (_, start: string, before: string) => start + before)).split(/[\s;&|()<>,]+/u).filter((word) => knownProgram.test(word.slice(word.lastIndexOf("/") + 1))).flatMap(places));
  const called = named.replace(programPlace, (all: string, start: string, before: string, word: string) => {
    const plain = bare(word);
    if (!plain.includes("/") || !knownProgram.test(plain.slice(plain.lastIndexOf("/") + 1))) return all;
    const at = places(plain).filter((path) => fills(path) && !path.includes("/node_modules/.bin/"));
    const path = at.find((one) => existsSync(one)) ?? at.find((one) => written.has(one));
    return path === undefined ? all : `${start}${before}${run(path)}`;
  });
  return called === command ? null : called.replaceAll("\x01", " ").replaceAll("\x02", "\\ ");
};

/** The commands to judge in place of `command`: at least one, and the command itself when nothing can be made plainer. */
export function plainForms(command: string): string[] {
  const text = withDrives(String(command ?? ""));
  if (text.length > maxRead) return [text];
  const marked = withoutFalseMarkers(text);
  return marked === text ? formsOf(text) : [...formsOf(text), ...formsOf(marked)];
}

// The shell keeps PWD on the folder it stands in, so `$PWD/x` is `./x`, which every rule can follow. Beside a step that runs
// from another folder than the shell's (`env -C`) it is the whole path. A command that names PWD itself stays as typed.
export function pathsFromHere(command: string, cwd: string): string {
  if (!/\$\{?PWD\b/u.test(command) || /(?<![$\w]|\$\{)PWD\b/u.test(command)) return command;
  const elsewhere = /(?<!\S)-C|--(?:chdir|directory|cwd|prefix)\b|execdir|\b(?:chdir|ln)\b/u.test(command);
  if (elsewhere && /\b(?:cd|pushd|popd)\b/u.test(command)) return command;
  const folder = elsewhere ? slashed(cwd) : ".";
  const spelled = (text: string, unsafe: RegExp) => text.replace(/(^|[\s;&|(])\$(?:PWD|\{PWD\})(?=\/)/gu, (_: string, lead: string) => lead + folder.replace(unsafe, "\\$&"));
  // A single-quoted `$PWD` is text; `"$PWD"/x` closes its quote before the slash.
  return command.replace(/"\$(?:PWD|\{PWD\})"(?=\/)|'[^']*'|"((?:[^"\\]|\\[\s\S])*)"|(?:[^'"\\]|\\[\s\S])+/gu, (piece: string, inner: string | undefined, at: number) => {
    const opens = at === 0 || /[\s;&|(]/u.test(command[at - 1] ?? "");
    if (piece.startsWith("'")) return piece;
    if (!piece.startsWith('"')) return opens ? spelled(piece, toEscape) : piece.slice(0, 1) + spelled(piece.slice(1), toEscape);
    if (!opens) return piece;
    return `"${spelled(inner ?? "$PWD/", /["$`\\]/gu).replace(/^(.*)\/$/su, (all: string, start: string) => (inner === undefined ? start : all))}"`;
  });
}

const isThere = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
const maxPlaces = 16;
type Elsewhere = { readonly step: string; readonly taken: string | null; readonly others: readonly string[] };
/**
 * The steps of a command that may run in another folder than the one the `cd`s before them lead to (`taken`), each with
 * those folders. A `cd` in a subshell moves only that; one in a pipe, a block or after `||` may not run; one into a folder
 * that is not there fails, and so does the rest of its `&&` chain. Nothing for a command that is not read.
 */
export function stepsElsewhere(command: string, cwd: string, home: string): readonly Elsewhere[] {
  const segments = /\b(?:cd|pushd|popd)\b/u.test(command) ? readShell(command)?.segments ?? [] : [];
  const both = (...sets: ReadonlySet<string>[]): Set<string> => new Set(sets.flatMap((set) => [...set]).slice(0, maxPlaces));
  const steps: Elsewhere[] = [];
  const shells: { here: Set<string>; stopped: Set<string> }[] = [];
  const seen = new Set([cwd]);
  let here = new Set([cwd]);
  let stopped = new Set<string>(); // where the shell stands when the `&&` chain so far has failed
  let taken: string | null = cwd;
  let blocks = 0;
  let removed = false;
  for (const { words, before, after, depth } of segments) {
    const level = Math.max(0, depth);
    while (shells.length > (before === "(" ? Math.max(0, level - 1) : level)) ({ here, stopped } = shells.pop() ?? { here, stopped });
    while (shells.length < level) {
      shells.push({ here, stopped });
      stopped = new Set();
    }
    if (before !== "&&" && before !== "|") {
      here = both(here, stopped);
      stopped = new Set();
    }
    let at = 0;
    for (; at < words.length; at += 1) {
      const text = words[at]?.text ?? "";
      if (["if", "for", "while", "until", "case", "{"].includes(text)) blocks += 1;
      else if (["fi", "done", "esac", "}"].includes(text)) blocks -= 1;
      else if (!["then", "do", "else", "elif", "!", "time", "builtin", "command"].includes(text) && !/^\w+\+?=/u.test(text)) break;
    }
    const [program, ...args] = words.slice(at).map(({ text }) => text);
    if (program === undefined) continue;
    if (!["cd", "pushd", "popd"].includes(program)) {
      const others = [...here].filter((folder) => folder !== taken);
      if (others.length > 0) steps.push({ step: command.slice(words[at]?.start, words.at(-1)?.end), taken, others });
      removed ||= /^(?:rm|rmdir|mv|git)$/u.test(program);
      continue;
    }
    const target = args.find((word) => word === "-" || !word.startsWith("-"));
    const back = program === "popd" || target === "-";
    const to = (target ?? "~").replace(/^~(?=\/|$)/u, () => home);
    const moved = back ? both(seen) : new Set([...here].map((folder) => resolve(folder, to)));
    taken = back || taken === null ? null : resolve(taken, to);
    if (before === "&&" || removed || ![...moved].every(isThere)) stopped = both(stopped, here);
    const mayNotRun = blocks > 0 || before === "||" || [before, after].some((operator) => operator === "|" || operator === "&");
    here = mayNotRun ? both(here, moved) : moved;
    for (const folder of here) seen.add(folder);
  }
  return steps;
}
