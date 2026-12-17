// Git settings whose value is a program git runs (a pager, an ssh command, a filter, a hook folder, an alias that starts
// with `!`), and the check for a repository other than the project's own whose config sets one. A bare repository the
// run made, or a nested clone, runs that program on the next `git status`; the project's own `.git/config` cannot be
// written by a run (its path is refused), so it is not read.
import fs from "node:fs";
import path from "node:path";

// A value that names no program: an empty one, git's own booleans, or a pager or editor that only shows or does nothing.
const harmlessValue = /^(?:|true|false|cat|less(?: -[A-Za-z]+)*|more|head|tail|:)$/u;
const commandKey = /^(?:protocol\.allow|protocol\..+\.allow|core\.(?:sshcommand|pager|editor|fsmonitor|askpass|hookspath|gitproxy|attributesfile|excludesfile)|sequence\.editor|diff\.external|credential\.(?:.+\.)?helper|gpg\.(?:.+\.)?program|pager\..+|uploadpack\.packobjectshook|filter\..+\.(?:clean|smudge|process)|diff\..+\.(?:textconv|command)|merge\..+\.driver|mergetool\..+\.(?:cmd|path)|difftool\..+\.(?:cmd|path)|include\.path|includeif\..+\.path|alias\..+|ssh\.program|gpg\.ssh\.program|web\.browser|browser\..+\.cmd|man\..+\.cmd|instaweb\.httpd|sendemail\.smtpserver|http\.proxy|remote\..+\.(?:uploadpack|receivepack|proxy|vcs))$/u;

/** Whether one setting (`core.pager`, `sh -c x`) makes git run a program of the setter's choosing. */
export function gitSettingRunsCode(key: string, value: string): boolean {
  const name = key.trim().toLowerCase();
  if (!commandKey.test(name)) return false;
  const text = value.trim();
  // Any alias set on the command line picks the verb that runs (`-c alias.x=push x`), not only a `!` one.
  if (name.startsWith("alias.")) return true;
  // `protocol.ext.allow=always` lets the `ext::` transport run a command.
  if (name === "protocol.allow" || /^protocol\..+\.allow$/u.test(name)) return text !== "never";
  if (name === "include.path" || name.startsWith("includeif.")) return true;
  return !harmlessValue.test(text);
}

/** Whether a git config file sets any program-picking key to a program. */
export function configRunsCode(text: string): boolean {
  let section = "";
  for (const raw of text.split(/\r?\n/u)) {
    const line = raw.trim();
    const header = /^\[\s*([A-Za-z0-9.-]+)(?:\s+"((?:[^"\\]|\\.)*)")?\s*\]\s*(.*)$/u.exec(line);
    if (header !== null) {
      section = `${header[1]}${header[2] === undefined ? "" : `.${header[2]}`}`.toLowerCase();
      const inline = header[3];
      if (inline !== undefined && inline !== "" && !inline.startsWith("#") && !inline.startsWith(";")) {
        const [key, ...value] = inline.split("=");
        if (gitSettingRunsCode(`${section}.${key.trim()}`, value.join("=").replace(/^["']|["']$/gu, ""))) return true;
      }
      continue;
    }
    const entry = /^([A-Za-z][\w-]*)\s*(?:=\s*(.*))?$/u.exec(line);
    if (entry === null || section === "") continue;
    const value = (entry[2] ?? "").replace(/\s+[#;].*$/u, "").replace(/^"(.*)"$/u, "$1");
    if (gitSettingRunsCode(`${section}.${entry[1]}`, value)) return true;
  }
  return false;
}

const configCap = 256 * 1024;

function configOf(gitDir: string): { readonly found: boolean; readonly unreadable: boolean; readonly text: string } {
  const file = path.join(gitDir, "config");
  try {
    const info = fs.statSync(file);
    if (!info.isFile() || info.size > configCap) return { found: true, unreadable: true, text: "" };
    return { found: true, unreadable: false, text: fs.readFileSync(file, "utf8") };
  } catch {
    return { found: false, unreadable: false, text: "" };
  }
}

function real(target: string): string {
  try {
    return fs.realpathSync(target);
  } catch {
    return path.resolve(target);
  }
}

/** A directory that is a git directory itself (a bare repository): `HEAD` and `config` side by side. */
function isGitDir(dir: string): boolean {
  try {
    return fs.statSync(path.join(dir, "HEAD")).isFile() && fs.statSync(path.join(dir, "config")).isFile();
  } catch {
    return false;
  }
}

/** The git directory (or `.git` pointer file) git finds from `dir` upward, the way git discovers its repository. */
function discover(dir: string): { readonly path: string; readonly pointer: boolean } | undefined {
  let current = real(dir);
  for (let depth = 0; depth < 64; depth += 1) {
    const dotGit = path.join(current, ".git");
    try {
      const info = fs.statSync(dotGit);
      if (info.isDirectory()) return { path: dotGit, pointer: false };
      if (info.isFile()) return { path: dotGit, pointer: true };
    } catch {
      if (isGitDir(current)) return { path: current, pointer: false };
    }
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
  return undefined;
}

/**
 * Whether git, run in `dir` or in a folder above it (the way git finds its repository), would read a config that sets
 * a program: a bare repository or a nested clone other than the project's own. Fails closed when that config cannot be read.
 */
export function nestedRepoRunsCode(dir: string, projectRoot: string): boolean {
  const found = discover(dir);
  if (found === undefined) return false;
  const own = discover(projectRoot);
  if (own !== undefined && real(own.path) === real(found.path)) return false;
  if (found.pointer) return true;
  const config = configOf(found.path);
  return config.unreadable || (config.found && configRunsCode(config.text));
}

/** Same check for a git directory named directly (`--git-dir=<dir>`, `GIT_DIR`). */
export function gitDirRunsCode(gitDir: string, projectRoot: string): boolean {
  const own = discover(projectRoot);
  if (own !== undefined && real(own.path) === real(gitDir)) return false;
  const config = configOf(gitDir);
  return config.unreadable || (config.found && configRunsCode(config.text));
}

/**
 * Whether `ref` already exists in the repository git finds from `dir` (a loose ref or a line of `packed-refs`), so an
 * `update-ref` would move it rather than create it. A linked worktree (`.git` file) or an unreadable folder counts as yes.
 */
export function refExists(dir: string, ref: string): boolean {
  const found = discover(dir);
  if (found === undefined) return false;
  if (found.pointer) return true;
  try {
    if (fs.statSync(path.join(found.path, ref)).isFile()) return true;
  } catch {
    // no loose ref
  }
  try {
    return fs.readFileSync(path.join(found.path, "packed-refs"), "utf8").split("\n").some((line) => line.endsWith(` ${ref}`));
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ENOENT";
  }
}
