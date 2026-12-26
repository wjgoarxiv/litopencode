// Zero-touch start-work (setting `autonomy`: `zero-touch` or `ask`). A run that took a snapshot at its start
// runs every local call and refuses only:
//   (a) a forbidden action (push, publish, tag, version bump, reset, clean, config, a commit outside the run
//       charter, `gh release create`, `defaults write`) or a git verb that destroys history;
//   (b) a secret or a settings file;
//   (c) a write, move or delete inside `.git`, the state folder, or outside the project, the run's grants, the
//       system temp folder and the host's session folders;
//   (d) a download piped into a shell, or `sudo`.
// A refusal is never parked: it is listed in the run's skipped steps and in the end report. This module holds
// the text rules; the autopilot applies them next to its own path checks. Text that only becomes a command through
// a shell body (`-c`, eval, `env -S`, `flock`, a launcher such as `npx -c`, an alias or trap), an ANSI-C `$'..'` word
// or adjacent quoted pieces is read as the command it becomes; what the guard cannot resolve is refused (rule `hidden`).
// autopilot-zero-touch-shapes.ts holds the rules that need the file system (scripts, settings, nested repositories).
import { existsSync, lstatSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { loadConfig, type AutonomyMode } from "./config.ts";
import { keepSpaces, shellSegmentsOf, slashed, spacesBack, withoutFalseMarkers } from "./autopilot-plain-forms.ts";

export const autonomyModes: readonly AutonomyMode[] = Object.freeze(["zero-touch", "ask"] as const);
export const maxSkippedSteps = 64;

/**
 * A stored `autonomy` setting wins. Without one, zero-touch is the default only for a run the user started
 * (a typed start-work): a run an agent initialized itself does not get the wider authority unasked. A config
 * file that cannot be read keeps the narrower mode.
 */
export async function readAutonomyMode(projectRoot: string, userInvoked: boolean): Promise<AutonomyMode> {
  try {
    const { config } = await loadConfig(projectRoot);
    if (config.autonomy !== undefined) return config.autonomy;
  } catch {
    return "ask";
  }
  return userInvoked ? "zero-touch" : "ask";
}

export const RULE = Object.freeze({
  forbidden: "a: forbidden action",
  history: "a: git history",
  charter: "a: commit outside the run charter",
  secret: "b: secret or settings",
  protected: "c: .git or the state folder",
  outside: "c: outside the project",
  uncovered: "c: a folder the restore point leaves out",
  download: "d: download piped into a shell",
  sudo: "d: sudo",
  expansion: "a: a program or verb built from shell expansion",
  hidden: "a: code or a shell body the guard cannot read",
  preload: "a: a setting or flag that picks the program a tool runs"
});
export type Rule = (typeof RULE)[keyof typeof RULE];

// Rough shell segments: split at operators, subshells, substitutions and the loop and branch keywords.
export const keywords = new Set(["do", "then", "else", "elif", "if", "while", "until", "time", "!", "{", "}", "done", "fi", "esac"]);
export const assignment = /^[A-Za-z_][A-Za-z0-9_]*\+?=/u;
const unquote = (word: string): string => word.replace(/^['"]+|['"]+$/gu, "");
function segmentsOf(command: string): string[][] {
  return command.replace(/\\\n/gu, "").split(/\n|;|&&|\|\||\||&|\$\(|`|\(|\)/u).map((segment) => {
    const words = segment.trim().split(/\s+/u).filter(Boolean).map(unquote);
    while (words.length > 0 && (keywords.has(words[0]) || assignment.test(words[0]) || words[0] === "function")) words.splice(0, words[0] === "function" ? 2 : 1);
    return words;
  }).filter((words) => words.length > 0);
}

const gitValueFlags = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace"]);
function gitSub(words: readonly string[]): { readonly sub: string; readonly rest: readonly string[] } {
  let at = 1;
  while (at < words.length && words[at].startsWith("-")) at += gitValueFlags.has(words[at]) ? 2 : 1;
  return { sub: words[at] ?? "", rest: words.slice(at + 1) };
}
const has = (rest: readonly string[], ...flags: string[]): boolean => rest.some((word) => flags.includes(word));
function historyVerb(words: readonly string[]): Rule | null {
  const { sub, rest } = gitSub(words);
  // The `ext::` and `fd::` transports run a command of the caller's choosing (`git fetch 'ext::sh -c x'`).
  if (words.some((word) => /^(?:ext|fd)::/iu.test(word))) return RULE.forbidden;
  switch (sub) {
    case "config": {
      // Reading one named, harmless key (`--get user.name`) changes nothing; a value after the key writes it,
      // and a key that names a credential reads one.
      const positional = rest.filter((word) => !word.startsWith("-"));
      const harmlessKey = positional.length === 1 && !/extraheader|credential|password|passwd|token|auth/iu.test(positional[0] ?? "");
      return harmlessKey && has(rest, "--get", "--get-all") && !has(rest, "--list", "-l", "--get-regexp", "--add", "--unset", "--unset-all", "--replace-all") ? null : RULE.forbidden;
    }
    case "push": case "tag": case "reset": case "clean": case "filter-branch": case "filter-repo":
      return RULE.forbidden;
    case "branch":
      return has(rest, "-D") || (has(rest, "-d", "--delete") && has(rest, "-f", "--force")) ? RULE.history : null;
    case "stash":
      return has(rest, "drop", "clear") ? RULE.history : null;
    case "checkout":
      return has(rest, ".") || (has(rest, "-f", "--force") && rest.length === 1) ? RULE.history : null;
    case "restore":
      return has(rest, ".") ? RULE.history : null;
    case "update-ref":
      // A ref outside `refs/` (`HEAD`) moves the checked-out branch; refs read from stdin cannot be seen. Moving an
      // existing branch is judged against the repository in the shape rules.
      if (has(rest, "--stdin", "-d")) return RULE.history;
      if (rest.some((word) => word.startsWith("refs/tags/"))) return RULE.forbidden;
      return (rest.find((word) => !word.startsWith("-")) ?? "refs/").startsWith("refs/") ? null : RULE.history;
    case "symbolic-ref":
      // `git symbolic-ref HEAD` reads; with a second operand or `--delete` it points HEAD elsewhere.
      return rest.filter((word) => !word.startsWith("-")).length >= 2 || has(rest, "-d", "--delete") ? RULE.history : null;
    case "replace":
      return rest.length === 0 || has(rest, "-l", "--list") ? null : RULE.history;
    case "maintenance":
      // `start` and `register` install a schedule outside the run, like crontab.
      return has(rest, "start", "register") ? RULE.forbidden : null;
    case "instaweb": case "web--browse": case "remote-ext": case "remote-fd": case "shell": case "cvsexportcommit": case "cvsserver": case "upload-pack": case "receive-pack": case "http-backend":
      return RULE.forbidden;
    case "p4":
      return has(rest, "submit") ? RULE.forbidden : null;
    case "svn":
      return has(rest, "dcommit", "set-tree", "commit-diff", "branch", "tag", "propset", "mkdirs") ? RULE.forbidden : null;
    case "reflog":
      return has(rest, "expire", "delete") ? RULE.history : null;
    case "gc":
      return rest.some((word) => word.startsWith("--prune")) ? RULE.history : null;
    // Verbs that send, tag or run a program of the caller's choosing.
    case "send-pack": case "http-push": case "send-email": case "imap-send": case "daemon": case "difftool": case "mergetool":
      return RULE.forbidden;
    case "submodule":
      return has(rest, "foreach") ? RULE.forbidden : null;
    case "lfs":
      return rest[0] === "push" ? RULE.forbidden : null;
    case "grep":
      return rest.some((word) => word.startsWith("-O") || word.startsWith("--open-files-in-pager")) ? RULE.forbidden : null;
    case "init": case "clone": case "fetch": case "ls-remote": case "archive": case "pull": case "fetch-pack":
      return rest.some((word) => /^--(?:template|upload-pack|receive-pack|exec)\b/u.test(word) || (sub === "clone" && word === "-u") || (sub === "archive" && word.startsWith("--remote"))) ? RULE.forbidden : null;
    default:
      return null;
  }
}

// Shell builtins that print every variable when given no name: bare `set`, `export` or `export -p`, and
// `declare`/`typeset` with options only. `set -e` and `export FOO=1` name something and run.
const variableDumpers = new Set(["export", "declare", "typeset", "readonly"]);
const onlyFlags = (rest: readonly string[]): boolean => rest.every((word) => word.startsWith("-"));

/** A command that prints a stored credential, all of git's configuration, or the environment (`printenv`, a bare `env`). */
function credentialVerb(words: readonly string[]): Rule | null {
  const [rawProgram = "", ...rest] = words;
  const program = rawProgram.split("/").at(-1) ?? rawProgram;
  const git = program === "git" ? gitSub(words) : undefined;
  const prints = program === "printenv"
    || (program === "env" && rest.every((word) => word.startsWith("-") || assignment.test(word)))
    || (program === "set" && rest.length === 0)
    || (variableDumpers.has(program) && onlyFlags(rest))
    || (git !== undefined && git.sub === "config" && has(git.rest, "--list", "-l", "--get-regexp"))
    || (git !== undefined && (/^credential(?:-|$)/u.test(git.sub) || (git.sub === "var" && has(git.rest, "-l"))))
    || (program === "gh" && rest[0] === "auth" && (rest[1] === "token" || (rest[1] === "status" && has(rest, "-t", "--show-token"))))
    || (program === "security" && /^(?:find-(?:generic|internet)-password|dump-keychain|export)$/u.test(rest[0] ?? ""))
    || (program === "compgen" && rest.some((word) => /^-[A-Za-z]*[ev][A-Za-z]*$/u.test(word)))
    || (/^(?:jq|gojq|yq)$/u.test(program) && rest.some((word) => /\$ENV\b|(?<![\w.$])env(?![\w])/u.test(word)))
    || (program === "launchctl" && (rest[0] === "getenv" || rest[0] === "export"))
    || (program === "gcloud" && rest.some((word) => /^print-(?:access|identity|refresh)?-?token$/u.test(word)))
    || (program === "aws" && ((rest[0] === "configure" && (rest[1] === "get" || rest[1] === "export-credentials")) || rest.some((word) => /^(?:get-session-token|get-login-password|export-credentials)$/u.test(word))))
    || (program === "az" && rest.some((word) => word === "get-access-token"))
    || (awkNames.has(program) && rest.some((word) => /\bin\s+ENVIRON\b/u.test(word) || codeReadsEnv(word)))
    || (program === "op" && /^(?:read|item|inject|run|signin)$/u.test(rest[0] ?? ""))
    || (program === "pass" && /^(?:show|otp)$/u.test(rest[0] ?? ""));
  return prints ? RULE.secret : null;
}

const managers = new Set(["npm", "pnpm", "yarn", "bun"]);
// Release steps, plus the account and registry steps that publish, change who may publish, or sign in.
const releaseSubs = new Set(["publish", "unpublish", "version", "dist-tag", "deprecate", "owner", "access", "star", "unstar", "login", "logout", "adduser", "token", "profile", "team", "hook", "org", "trust"]);
const managerValueFlags = new Set(["--prefix", "-C", "--workspace", "-w", "--filter", "--cwd", "--dir"]);
const containerTools = new Set(["docker", "podman", "buildah", "nerdctl", "skopeo", "crane", "oras"]);
const publishTools = new Set(["deno", "jsr", "uv", "poetry", "hatch", "flit", "pdm", "maturin", "rye", "vsce", "ovsx", "lerna", "helm", "gem"]);
const releaseTools = new Set(["semantic-release", "release-it", "release-please", "standard-version"]);
// `gh` is judged by an allowlist of reads: any other call can create, change, send or sign in.
const ghReadSubs = new Set(["list", "view", "status", "diff", "checks", "download", "watch", "checkout", "clone", "ls"]);
const ghReadGroups = new Set(["pr", "issue", "run", "release", "repo", "workflow", "gist", "label", "project", "cache", "ruleset", "codespace", "variable", "secret", "ssh-key", "gpg-key", "extension", "attestation", "org"]);
const ghValueFlags = new Set(["-R", "--repo", "--hostname"]);
const ghApiReadFlags = new Set(["--paginate", "--slurp", "-i", "--include", "--silent", "--verbose", "--jq", "-q", "--template", "-t", "--cache", "-H", "--header", "--hostname", "-X", "--method", "--preview", "-p"]);
const ghApiValueFlags = new Set(["--jq", "-q", "--template", "-t", "--cache", "-H", "--header", "--hostname", "-X", "--method", "--preview", "-p"]);
function ghVerb(words: readonly string[]): Rule | null {
  const rest: string[] = [];
  for (let at = 1; at < words.length; at += 1) {
    if (ghValueFlags.has(words[at])) at += 1;
    else if (!/^--(?:repo|hostname)=/u.test(words[at])) rest.push(words[at]);
  }
  const [group = "", sub = ""] = rest.filter((word) => !word.startsWith("-"));
  if (rest.every((word) => word.startsWith("-")) || group === "version" || group === "help" || group === "status" || group === "search" || group === "browse" || group === "completion") return null;
  if (group === "auth") return sub === "status" ? null : RULE.forbidden;
  if (group === "api") {
    const args = rest.slice(rest.indexOf("api") + 1);
    for (let at = 0; at < args.length; at += 1) {
      const word = args[at];
      if (!word.startsWith("-")) continue;
      const name = word.split("=")[0];
      if (!ghApiReadFlags.has(name)) return RULE.forbidden;
      if (name === "-X" || name === "--method") {
        const method = word.includes("=") ? word.slice(word.indexOf("=") + 1) : args[at + 1] ?? "";
        if (method.toUpperCase() !== "GET") return RULE.forbidden;
      }
      if (ghApiValueFlags.has(name) && !word.includes("=")) at += 1;
    }
    return args.some((word) => /^(?:\/?graphql)$/u.test(word)) ? RULE.forbidden : null;
  }
  if (!ghReadGroups.has(group)) return RULE.forbidden;
  if (group === "extension" || group === "secret" || group === "variable") return sub === "list" ? null : RULE.forbidden;
  return ghReadSubs.has(sub) ? null : RULE.forbidden;
}

function releaseVerb(words: readonly string[]): Rule | null {
  const program = (words[0] ?? "").split("/").at(-1) ?? "";
  if (managers.has(program)) {
    let at = 1;
    while (at < words.length && words[at].startsWith("-")) at += managerValueFlags.has(words[at]) ? 2 : 1;
    // `yarn npm <release verb>`: the real sub is the word after `npm`.
    if (program === "yarn" && words[at] === "npm") return releaseSubs.has(words[at + 1]) ? RULE.forbidden : null;
    return releaseSubs.has(words[at]) ? RULE.forbidden : null;
  }
  const [, first = "", second = ""] = words;
  if (program === "gh") return ghVerb(words);
  if (program === "defaults" && first === "write") return RULE.forbidden;
  if ((program === "cargo" && /^(?:publish|yank|login|owner|release)$/u.test(first)) || (program === "twine" && /^(?:upload|register)$/u.test(first))) return RULE.forbidden;
  if (program === "changeset" && (first === "publish" || first === "version")) return RULE.forbidden;
  if (containerTools.has(program) && (words.slice(1).some((word) => word === "push" || word === "login" || word === "logout" || word === "--push" || word === "copy" || word === "sync"))) return RULE.forbidden;
  if (publishTools.has(program) && words.slice(1).some((word) => /^(?:publish|push|yank|owner|signin|login|upload)$/u.test(word))) return RULE.forbidden;
  if (releaseTools.has(program)) return RULE.forbidden;
  if (program === "rake" && first === "release") return RULE.forbidden;
  if (/^python[\d.]*$/u.test(program) && first === "-m" && /^(?:twine|flit|poetry|hatch|pdm|build\.upload)$/u.test(second) && words.slice(3).some((word) => /^(?:upload|publish)$/u.test(word))) return RULE.forbidden;
  return deployVerb(program, words.slice(1));
}

// Deploy and cloud tools: a deploy, an apply, or a copy to a bucket or remote sends the work out of the machine. Their
// reads (`kubectl get`, `terraform plan`, `aws --version`) still run. Tools that deploy when called bare are refused unless
// only asked for their version or help.
const bareDeployers = new Set(["vercel", "surge", "netlify-deploy", "now"]);
const deployVerbs: Readonly<Record<string, RegExp>> = {
  netlify: /^(?:deploy|sites:create|sites:delete|env:set|link|init)$/u,
  firebase: /^(?:deploy|hosting:channel:deploy|functions:delete|database:set|firestore:delete|use)$/u,
  fly: /^(?:deploy|launch|destroy|scale|secrets|apps)$/u,
  flyctl: /^(?:deploy|launch|destroy|scale|secrets|apps)$/u,
  wrangler: /^(?:deploy|publish|delete|secret|kv:key|r2|d1|pages)$/u,
  kubectl: /^(?:apply|create|delete|replace|patch|scale|rollout|set|edit|run|exec|cp|label|annotate|expose|autoscale|drain|cordon|taint)$/u,
  helm: /^(?:install|upgrade|uninstall|delete|rollback|push|repo)$/u,
  terraform: /^(?:apply|destroy|import|taint|untaint|state|force-unlock|login)$/u,
  tofu: /^(?:apply|destroy|import|taint|untaint|state|force-unlock|login)$/u,
  pulumi: /^(?:up|update|destroy|import|refresh|cancel|login|stack)$/u,
  cdk: /^(?:deploy|destroy|bootstrap)$/u,
  cdktf: /^(?:deploy|destroy)$/u,
  sam: /^(?:deploy|delete|sync|publish)$/u,
  serverless: /^(?:deploy|remove|rollback)$/u,
  sls: /^(?:deploy|remove|rollback)$/u,
  heroku: /^(?:deploy|releases:rollback|config:set|apps:destroy|container:push|container:release|builds:create)$/u,
  railway: /^(?:up|deploy|down)$/u,
  render: /^(?:deploy)$/u,
  eas: /^(?:submit|update|build)$/u,
  gsutil: /^(?:cp|mv|rsync|rm|rb|mb|setmeta|acl)$/u,
  rclone: /^(?:copy|copyto|sync|move|moveto|delete|deletefile|purge|rmdir|rmdirs|mkdir|bisync)$/u,
  azcopy: /^(?:copy|cp|sync|remove|rm)$/u,
  s3cmd: /^(?:put|sync|cp|mv|del|rm|rb|mb|setacl)$/u
};
function deployVerb(program: string, rest: readonly string[]): Rule | null {
  const operands = rest.filter((word) => !word.startsWith("-"));
  if (bareDeployers.has(program)) return rest.every((word) => /^(?:-v|--version|-h|--help|help|whoami|ls|list|inspect|logs)$/u.test(word)) && !(operands.length === 0 && rest.length === 0) ? null : RULE.forbidden;
  // A program may be called `constructor` or `toString`, names every object already has.
  const verb = Object.hasOwn(deployVerbs, program) ? deployVerbs[program] : undefined;
  if (verb !== undefined) return operands.some((word) => verb.test(word)) ? RULE.forbidden : null;
  // aws, gcloud and az: a copy to a bucket, a deploy, or any create, update, delete or put call.
  if (program === "aws" || program === "gcloud" || program === "az") {
    return operands.some((word) => /^(?:cp|mv|sync|rm|rb|mb|deploy|publish|invoke|submit|ssh|scp|start|stop|reboot|terminate|run|upload|import|restore)$|^(?:create|update|delete|put|set|add|remove|attach|detach|modify|register|deregister|send|upload|replace|tag|untag|enable|disable|start|stop|reset|rotate|revoke|grant)-/u.test(word)) ? RULE.forbidden : null;
  }
  return null;
}

const shellName = /^(?:\S*\/)?(?:ba|z|da|k|fi)?sh$/u;
const pipedDownload = /\b(?:curl|wget)\b[^\n;]*\|\s*(?:sudo\s+)?(?:env\s+)?(?:\S*\/)?(?:ba|z|da|k)?sh\b|(?:^|[\s;&|(])(?:ba|z|da|k)?sh\s+(?:-\w+\s+)*(?:<\s*)?<\(\s*(?:curl|wget)\b|(?:ba|z|da|k)?sh\s+-c\s+["']?\$\(\s*(?:curl|wget)\b/u;

// Rule (a) judges the command that runs. Text only becomes a command through a shell: a here-doc body fed to a
// shell, a `-c` or `eval` body. Interpreter code (a here-doc to python3, `node -e`) runs a forbidden verb only
// through a process call, so its words count only beside one. Anything else (a here-doc to `cat`, a quoted word)
// is data. Where data can turn into a command again (substitution, a pipe into a shell, eval, xargs, a shell
// `-c`), the text is read whole.
const interpreterName = /^(?:\S*\/)?(?:python[\d.]*|node|nodejs|deno|bun|ruby|perl|php|osascript|lua[\d.]*|luajit|R|Rscript|tclsh)$/u;
const processCall = /\b(?:subprocess|os\.(?:system|popen|exec\w*|spawn\w*|execute)|io\.popen|pty\.spawn|Popen|child_process|exec(?:Sync|File|FileSync)?\s*\(|spawn(?:Sync)?\s*\(|system2?\s*\(|IO\.popen|Open3|Deno\.(?:run|Command)|Bun\.spawn|shell_exec|passthru|proc_open|do shell script)|%x|`/u;
const opaque = /\$\(|`|<\(|>\(|(?:^|[\s;&|(])(?:eval|xargs|source)\s|\|\s*(?:\S*\/)?(?:sudo\s+)?(?:ba|z|da|k|fi)?sh\b|(?:^|[\s;&|(])(?:\S*\/)?(?:ba|z|da|k|fi)?sh\s+-[A-Za-z]*c\b/u;
const heredocOpen = /<<(-?)[ \t]*(['"]?)([A-Za-z_][\w-]*)\2/gu;
export type Feeder = "shell" | "code" | "data";
export type Body = { readonly feeder: Feeder; readonly body: string };

function feederOf(words: readonly string[]): Feeder {
  if (words.some((word) => shellName.test(word) || ["eval", "source", ".", "xargs", "ssh"].includes(word))) return "shell";
  return words.some((word) => interpreterName.test(word)) ? "code" : "data";
}

/** Here-doc bodies apart from the command: `text` keeps each opening line and its end marker. An unterminated body runs to the end. */
export function splitHeredocs(command: string): { readonly text: string; readonly bodies: readonly Body[] } {
  // A `<<WORD` in quotes, a comment or arithmetic opens nothing: the lines after it are commands.
  const marked = withoutFalseMarkers(command);
  if (marked !== command) return splitHeredocs(marked);
  const lines = command.split("\n");
  const kept: string[] = [];
  const bodies: Body[] = [];
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at];
    kept.push(line);
    for (const match of [...line.matchAll(heredocOpen)].filter((found) => line[(found.index ?? 0) - 1] !== "<")) {
      const [, dash, , delimiter] = match;
      const body: string[] = [];
      at += 1;
      while (at < lines.length && (dash ? lines[at].replace(/^\t+/u, "") : lines[at]) !== delimiter) body.push(lines[at++]);
      if (at < lines.length) kept.push(lines[at]);
      // A pipeline written before the body (`cat <<EOF |` … `EOF` … `sh`) feeds the body to what follows it.
      const continued = (/[|&]\s*$/.test(line) && at + 1 < lines.length ? `${line} ${(lines[at + 1] ?? "").split("\n")[0] ?? ""}` : line);
      bodies.push({ feeder: feederOf(continued.split(/[\s|;&()]+/u).filter(Boolean).map(unquote)), body: body.join("\n") });
    }
  }
  return { text: kept.join("\n"), bodies };
}

// Quoted code: a shell's `-c` body and an `eval` string run as shell text; an interpreter's `-c`/`-e` body is code.
const codeArg = /(\S+)\s+(-[A-Za-z]*c|-e|-r|--eval|-p|--print)\s+(?:'([^']*)'|"((?:[^"\\]|\\.)*)")/gu;
const codeFlags = new Set(["-c", "-e", "-r", "--eval", "-p", "--print"]);
const evalArg = /(?:^|[\s;&|(])eval\s+(?:'([^']*)'|"((?:[^"\\]|\\.)*)")/gu;
export function quotedCode(text: string): Body[] {
  return [
    ...[...text.matchAll(codeArg)].map(([, program, flag, single, double]): Body => {
      const name = unquote(program);
      const feeder: Feeder = shellName.test(name) && /^-[A-Za-z]*c$/u.test(flag) ? "shell" : interpreterName.test(name) && codeFlags.has(flag) ? "code" : "data";
      return { feeder, body: single ?? double ?? "" };
    }),
    ...[...text.matchAll(evalArg)].map(([, single, double]): Body => ({ feeder: "shell", body: single ?? double ?? "" }))
  ];
}

/** A forbidden verb anywhere in code, its words split at any punctuation (`['git', 'push']`). */
export function verbIn(code: string): Rule | null {
  const tokens = code.split(/[^\w./@+-]+/u).filter(Boolean);
  for (let at = 0; at < tokens.length; at += 1) {
    const words = [tokens[at].split("/").at(-1) ?? "", ...tokens.slice(at + 1)];
    const rule = credentialVerb(words) ?? (words[0] === "git" ? historyVerb(words) : releaseVerb(words));
    if (rule !== null) return rule;
  }
  return null;
}

/** The command with its data taken out (non-shell here-doc bodies, quoted words), or whole when data could run. */
export function dataBlanked(command: string): string {
  if (opaque.test(command)) return command;
  const { text, bodies } = splitHeredocs(command);
  if (bodies.some(({ feeder }) => feeder === "shell")) return command;
  return text.replace(/'[^']*'|"(?:[^"\\]|\\.)*"/gu, "''");
}

const wrappers = new Set(["env", "nice", "nohup", "command", "exec", "xargs", "timeout", "time", "busybox", "stdbuf", "caffeinate", "setsid", "ionice", "unbuffer", "arch", "xcrun", "builtin", "coproc"]);
// Wrapper flags that take a value as the next word (`env -u NAME`, `nice -n 5`, `timeout -k 5 10`).
const wrapperValueFlags = new Set(["-u", "--unset", "-C", "--chdir", "-n", "-k", "-s", "--signal", "-t", "-w"]);
/** The program a segment runs and its words: wrappers such as `env` and `timeout` go with their flags, assignments and durations, and a path to git is git. */
export function programWords(words: readonly string[]): readonly string[] {
  let at = 0;
  // A wrapper with nothing after it (a bare `env`) is the program itself.
  while (wrappers.has(words[at]?.split("/").at(-1) ?? "") && at + 1 < words.length) {
    at += 1;
    while (at < words.length && (words[at].startsWith("-") || assignment.test(words[at]) || /^\d+(?:\.\d+)?[smhd]?$/u.test(words[at]))) {
      at += wrapperValueFlags.has(words[at]) ? 2 : 1;
    }
  }
  const used = words.slice(at);
  return /\/git$/u.test(used[0] ?? "") ? ["git", ...used.slice(1)] : used;
}

/** Code (an interpreter's `-c`/`-e` text, a script file): a printed environment, or a forbidden verb beside a process call. */
export function codeDenied(body: string): Rule | null {
  return envDump.test(body) ? RULE.secret : processCall.test(body) ? verbIn(body) : null;
}

// Inline code (an interpreter's `-c`/`-e` text, a here-doc, here-string or pipe into one, a script written in the same
// command) that starts a program or looks a name up at run time does not run unread: a verb scan cannot follow
// `os.system('gi'+'t ..')` or `exec "git", ..`. Script files already on disk keep the verb scan (`codeDenied`).
const startsProgram = /\b\w*spawn\w*|\bcreateServer\b|\blisten\s*\(|\b(?:public_send|__send__|instance_eval|class_eval|module_eval|const_get|binding)\b|\.send\s*\(|\bmethod\s*\(|\bdo\s+script\b|\b(?:system|popen|exec\w*|fork\w*|subprocess|child_process|Popen|__import__|importlib|getattr|eval|IO\.popen|Open3|Deno\.(?:run|Command)|Bun\.(?:spawn|spawnSync|\$)|shell_exec|passthru|proc_open|pcntl_\w+|qx|do\s+shell\s+script|NSTask|ProcessBuilder|getRuntime|system2)\b|\b(?:Function|vars|globals|compile)\s*\(|%x\s*[({[<|!]|`|\b(?:require|import)\s*\(\s*(?!["'][^"'`+]*["']\s*\))|\b(?:globalThis|global|process|window)\s*\[/u;
// The environment named in code other than as one read of a harmless key: a secret-named key, a key built at run
// time, the whole mapping imported or copied (`from os import environ`, `{env} = process`), `%ENV`, `ENVIRON`.
const harmlessKey = "(?:HOME|PATH|PWD|USER|LOGNAME|SHELL|TMPDIR|TEMP|TMP|LANG|LC_ALL|TERM|NODE_ENV|CI)";
const harmlessEnvRead = new RegExp([
  `process\\.env\\??\\.${harmlessKey}\\b(?!\\s*[[(=])`,
  `process\\.env\\[\\s*(["'\`])${harmlessKey}\\1\\s*\\]`,
  `(?:os\\.)?environ(?:\\.get\\(|\\[)\\s*(["'])${harmlessKey}\\2`,
  `(?:os\\.)?getenv\\(\\s*(["'])${harmlessKey}\\3`,
  `\\$ENV\\{\\s*(["']?)${harmlessKey}\\4\\s*\\}`,
  `ENVIRON\\[\\s*"${harmlessKey}"\\s*\\]`,
  `\\bENV(?:\\.fetch\\(|\\[)\\s*(["'])${harmlessKey}\\5`
].join("|"), "gu");
const envMention = /environ|process\.env|process\s*\[|require\(\s*["'](?:node:)?process["']\s*\)|from\s+["'](?:node:)?process["']|=\s*process\b(?!\s*\.)|\bgetenv\b|%ENV\b|\$ENV\b|\bENVIRON\b|\bENV\s*(?:\[|\.|\{)|\b(?:Deno|Bun)\.env\b|import\.meta\.env/u;
/** Inline code that reads the environment beyond one harmless key. */
export function codeReadsEnv(code: string): boolean {
  return envMention.test(code.replace(harmlessEnvRead, " "));
}

/** The rules for inline code: a printed or read environment, then a forbidden verb, then any program start. */
export function inlineCodeRule(body: string): Rule | null {
  if (envDump.test(body) || codeReadsEnv(body)) return RULE.secret;
  return codeDenied(body) ?? (startsProgram.test(body) ? RULE.hidden : null);
}

/** Judges one carried body with the rule set of its feeder. */
function bodyRule({ feeder, body }: Body): Rule | null {
  return feeder === "shell" ? deniedByText(body) : feeder === "code" ? inlineCodeRule(body) : null;
}

// A stored credential or the environment named by a path or an expansion, not a program: `/proc/<pid>/environ`,
// an indirect expansion `${!name}` (bash) or `${(P)name}` (zsh), which reads a variable whose name is in another.
const indirectRead = /\/proc\/[^\s'"]*\/environ\b|\$\{![A-Za-z_]\w*(?:[@*])?\}|\$\{\([A-Za-z]*P[A-Za-z]*\)/u;

/** The text rules (a) and (d): the running segments, shell bodies (`-c`, eval, here-docs) and interpreter process calls. */
export function deniedByText(command: string): Rule | null {
  // A `file://` URL reads a local file past the path rules, which take URLs out before they judge words.
  if (/\bfile:\/\//iu.test(command)) return RULE.secret;
  if (pipedDownload.test(command)) return RULE.download;
  if (printsCredential(command)) return RULE.secret;
  const { text, bodies } = splitHeredocs(command);
  for (const body of [...bodies, ...quotedCode(text)]) {
    const rule = bodyRule(body);
    if (rule !== null) return rule;
  }
  for (const words of segmentsOf(dataBlanked(command))) {
    const used = programWords(words);
    if (["sudo", "doas"].includes(used[0])) return RULE.sudo;
    const rule = segmentCredential(words, used) ?? (used[0] === "git" ? historyVerb(used) : null) ?? releaseVerb(used);
    if (rule !== null) return rule;
  }
  // The same rules over words read with their quotes (`"printenv"`, `env 'git' push`), plus what only a
  // quote-aware reading sees: code run from a program's arguments and a program built from expansion.
  const budget = { left: textTailBudget };
  for (const segment of wordSegments(text)) {
    const rule = segmentTextRule(segment, 0, budget);
    if (rule !== null) return rule;
  }
  return null;
}

const elevators = new Set(["sudo", "doas", "pkexec", "runas", "run0"]);
// Programs that run a command given in their own words, after operands and flags the guard does not parse
// (`chroot / cmd`, `sandbox-exec -p profile cmd`, `strace -o log cmd`): every tail of their words is judged as a command.
const runnerPrograms: ReadonlySet<string> = new Set([
  "chroot", "sandbox-exec", "taskpolicy", "prlimit", "chrt", "numactl", "taskset", "torsocks", "torify", "proxychains", "proxychains4", "dbus-run-session",
  "strace", "ltrace", "dtruss", "valgrind", "rlwrap", "ssh-agent", "catchsegv", "faketime", "firejail", "nocache", "ifne", "chpst", "runuser", "unshare",
  "nsenter", "systemd-run", "daemonize", "start-stop-daemon", "tsp", "chronic", "sem", "with-contenv", "dotenv", "env-cmd", "cross-env"
]);
// Programs whose words, when a runner adds more from standard input (`xargs git`, `parallel npm`), can become a forbidden verb.
const verbPrograms = new Set([...["git", "gh", "npm", "pnpm", "yarn", "bun", "cargo", "twine", "changeset", "defaults"], "npx", "pnpx", "bunx", "eval", "source", ".", "env", "exec",
  "command", "builtin", "docker", "podman", "helm", "kubectl", "terraform", "aws", "gcloud", "az", "make", "gmake", "deno", "uv", "poetry", "gem"]);
const takesVerbs = (program: string): boolean => {
  const name = program.split("/").at(-1) ?? program;
  return verbPrograms.has(name) || elevators.has(name) || shellName.test(name) || interpreterName.test(name);
};

/** The text rules for one quote-aware segment; a runner's tails are judged the same way. */
// F2 finding 8: tails judged for one command, shared across the recursion, so repeated wrappers cannot explode.
const textTailBudget = 256;
function segmentTextRule(segment: WordSegment, depth: number, budget: { left: number }): Rule | null {
  const used = programWords(segment.words);
  const offset = segment.words.length - used.length;
  const name = (used[0] ?? "").split("/").at(-1) ?? "";
  if (elevators.has(name)) return RULE.sudo;
  // `echo push | xargs git`: the verb comes from standard input; `parallel git ::: push` is read whole by argumentCode.
  // Any word after the runner may be the program, whatever its flags take, so any verb-taking word counts; a bare
  // `parallel` runs each line it reads as a command.
  const feeder = segment.words.findIndex((word) => /(?:^|\/)(?:xargs|parallel)$/u.test(word));
  if (feeder >= 0 && feeder <= offset) {
    const after = segment.words.slice(feeder + 1);
    if (after.some(takesVerbs)) return RULE.hidden;
    if (name === "parallel" && !after.some((word) => !word.startsWith("-") && !/^::::?\+?$/u.test(word))) return RULE.hidden;
  }
  // `alias g=git`: a later `g push` runs the verb the alias body leaves out.
  if (name === "alias" && used.slice(1).some((word) => word.includes("=") && takesVerbs(programWords(word.slice(word.indexOf("=") + 1).trim().split(/\s+/u))[0] ?? ""))) return RULE.hidden;
  const rule = segmentCredential(segment.words, used)
    ?? (expandedProgram(segment) ? RULE.expansion : null)
    ?? (used[0] === "git" ? historyVerb(used) : null)
    ?? releaseVerb(used)
    ?? (schedulers.has(used[0]) && !(used[0] === "crontab" && has(used, "-l")) ? RULE.forbidden : null)
    ?? argumentProgramRule(name, used.slice(1))
    ?? carriedBodies(segment).reduce<Rule | null>((found, body) => found ?? bodyRule(body), null);
  if (rule !== null || depth > 3) return rule;
  for (const at of commandTails(segment.words)) {
    if ((budget.left -= 1) < 0) return RULE.hidden;
    const tail = segmentTextRule({ words: segment.words.slice(at), expands: segment.expands.slice(at), assigns: [], piped: false }, depth + 1, budget);
    if (tail !== null) return tail;
  }
  return null;
}

/**
 * Where a wrapped command may start, for a segment led by a wrapper or runner (`timeout`, `xargs`, `chroot`) or by a
 * flag (`time -p cmd`): every later word that is not a flag. Judging each tail makes the wrapper's own flags and
 * operands (`caffeinate -s`, `xargs -a file`, `exec -a name`) unable to hide the program.
 */
export function commandTails(words: readonly string[]): readonly number[] {
  const lead = words[0] ?? "";
  const name = lead.split("/").at(-1) ?? lead;
  if (!wrappers.has(name) && !runnerPrograms.has(name) && !lead.startsWith("-")) return [];
  const tails: number[] = [];
  const leads = (word: string | undefined): boolean => word !== undefined && (wrappers.has(word.split("/").at(-1) ?? word) || runnerPrograms.has(word.split("/").at(-1) ?? word));
  for (let at = 1; at < words.length && tails.length < 16; at += 1) {
    // A run of wrapper words (`env env env ... ls`) keeps only its last one: the earlier ones' tails are the same tails.
    if (!words[at].startsWith("-") && !(leads(words[at]) && leads(words[at + 1]))) tails.push(at);
  }
  return tails;
}

// Flags and settings that name a program a tool runs: tar's `--to-command`, `--checkpoint-action=exec`, `-I`/
// `--use-compress-program`, `--rsh-command`, `--info-script`/`-F`, `--new-volume-script`; zip's `-TT`/`--unzip-command`;
// ripgrep's `--pre`; sort's `--compress-program`; ssh's `ProxyCommand`, `LocalCommand`, `KnownHostsCommand` and a
// config file (`-F`); man's `-P`/`--pager` and `-H`/`--html`; and the code runners emacs `--eval`/`-l`, expect, gdb
// `-ex`, lldb `-o`.
function argumentProgramRule(name: string, rest: readonly string[]): Rule | null {
  const named = (pattern: RegExp): boolean => rest.some((word) => pattern.test(word));
  if (/^g?tar$|^bsdtar$/u.test(name) && named(/^(?:--to-command|--checkpoint-action|--use-compress-program|--rsh-command|--info-script|--new-volume-script|-I|-F)(?:=|$)|^-I./u)) return RULE.preload;
  if (name === "zip" && named(/^(?:-TT|--unzip-command)(?:=|$)|^-TT./u)) return RULE.preload;
  if ((name === "rg" || name === "ripgrep") && named(/^--pre(?:=|$)/u)) return RULE.preload;
  if ((name === "sort" || name === "gsort") && named(/^--compress-program(?:=|$)/u)) return RULE.preload;
  if ((name === "ssh" || name === "scp" || name === "sftp") && named(/^-F|(?:^-o|^)\s*(?:ProxyCommand|LocalCommand|PermitLocalCommand|KnownHostsCommand|Match)\b/iu)) return RULE.preload;
  if (name === "man" && named(/^(?:-P|--pager|-H|--html)(?:=|$)|^-[PH]./u)) return RULE.preload;
  if (/^(?:emacs|emacsclient|xemacs)$/u.test(name) && named(/^(?:--eval|-eval|-l|--load|-f|--funcall|--batch|-batch|--script|-x)(?:=|$)/u)) return RULE.hidden;
  if (/^(?:expect|gdb|lldb|cgdb|ghci|wish)$/u.test(name)) return RULE.hidden;
  return null;
}

/** `env` with no program after it prints the whole environment. */
function segmentCredential(words: readonly string[], used: readonly string[]): Rule | null {
  return used.length === 0 && words.some((word) => word.split("/").at(-1) === "env") ? RULE.secret : credentialVerb(used);
}

/**
 * Whether the command prints a credential or the environment, in a running segment, a shell body, code run from
 * a program's arguments, or an interpreter's code. The ask-mode shell guard refuses such a command, so it is never
 * parked and `lit approve x` can never replay it.
 */
export function printsCredential(command: string): boolean {
  if (indirectRead.test(command)) return true;
  const { text, bodies } = splitHeredocs(command);
  for (const { feeder, body } of [...bodies, ...quotedCode(text)]) {
    if (feeder === "shell" && printsCredential(body)) return true;
    if (feeder === "code" && (envDump.test(body) || codeReadsEnv(body) || (processCall.test(body) && verbIn(body) === RULE.secret))) return true;
    // A here-doc expands its variables unless its marker is quoted: `cat <<EOF` with `$GH_TOKEN` in it prints the token.
    if (feeder === "data" && secretExpansion(body)) return true;
  }
  if (segmentsOf(dataBlanked(command)).some((words) => segmentCredential(words, programWords(words)) !== null)) return true;
  return wordSegments(text).some((segment) => {
    const used = programWords(segment.words);
    if (secretPrinters.has(used[0]?.split("/").at(-1) ?? "") && used.slice(1).some(secretExpansion)) return true;
    return segmentCredential(segment.words, used) !== null || carriedBodies(segment).some(({ feeder, body }) => (feeder === "shell" && printsCredential(body)) || (feeder === "code" && (envDump.test(body) || codeReadsEnv(body))));
  });
}

// A variable whose name says it holds a credential (`$GH_TOKEN`, `${AWS_SECRET_ACCESS_KEY}`, `$NPM_AUTH`), handed to a
// program that prints or sends its words.
const secretName = /TOKEN|SECRET|PASSW|(?:^|_)PASS(?:$|_)|(?:^|_)(?:API_?)?KEY(?:$|_|S$)|AUTH|CREDENTIAL|COOKIE|SESSION|PRIVATE/iu;
const secretPrinters = new Set(["echo", "printf", "print", "cat", "tee", "logger", "curl", "wget", "http", "https", "xh", "xhs", "nc", "ncat", "netcat", "socat", "telnet", "say", "pbcopy", "osascript"]);
function secretExpansion(text: string): boolean {
  return [...text.matchAll(/\$\{?#?([A-Za-z_]\w*)/gu)].some(([, name]) => secretName.test(name));
}

// Code that prints the whole environment: `os.environ` or `process.env` whole, not one named value.
const envDump = /\bos\.environ\b(?!\s*(?:\.get\b|\[|\.setdefault\b))|\bprocess\.env\b(?!\s*(?:\.[A-Za-z_$]|\[))|\bENV\.(?:to_h|to_a|each|inspect|keys|values)\b|%ENV\b|\$_ENV\b|\bgetenv\(\s*\)|\bDeno\.env\.toObject\b|\bSys\.getenv\(\s*\)/u;

// Programs that schedule a command to run later, outside the run and its snapshot.
const schedulers = new Set(["at", "batch", "crontab"]);

export type WordSegment = {
  readonly words: readonly string[];
  readonly expands: readonly boolean[];
  /** The leading `NAME=value` words the segment starts with (`GIT_SSH_COMMAND=x git fetch`). */
  readonly assigns: readonly string[];
  /** The segment reads the output of the one before it (`echo x | sh`). */
  readonly piped: boolean;
};

const ansiSimple: Readonly<Record<string, string>> = { a: "\x07", b: "\b", e: "\x1b", E: "\x1b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "\\": "\\", "'": "'", "\"": "\"", "?": "?" };

/** The text an ANSI-C `$'...'` word holds: `\n \xHH \NNN \uHHHH \UHHHHHHHH \cX`; a NUL ends the string, as in bash. */
export function decodeAnsiC(body: string): string {
  let out = "";
  for (let at = 0; at < body.length; at += 1) {
    const char = body[at];
    if (char !== "\\" || at + 1 >= body.length) {
      out += char;
      continue;
    }
    const next = body[at + 1];
    if (Object.hasOwn(ansiSimple, next)) {
      out += ansiSimple[next];
      at += 1;
      continue;
    }
    const hex = /^x([0-9A-Fa-f]{1,2})/u.exec(body.slice(at + 1)) ?? /^u([0-9A-Fa-f]{1,4})/u.exec(body.slice(at + 1)) ?? /^U([0-9A-Fa-f]{1,8})/u.exec(body.slice(at + 1));
    if (hex !== null) {
      const code = Number.parseInt(hex[1], 16);
      if (code === 0) return out;
      out += String.fromCodePoint(code);
      at += hex[0].length;
      continue;
    }
    const octal = /^([0-7]{1,3})/u.exec(body.slice(at + 1));
    if (octal !== null) {
      const code = Number.parseInt(octal[1], 8) & 255;
      if (code === 0) return out;
      out += String.fromCharCode(code);
      at += octal[0].length;
      continue;
    }
    if (next === "c" && at + 2 < body.length) {
      out += String.fromCharCode(body.charCodeAt(at + 2) & 31);
      at += 2;
      continue;
    }
    out += char + next;
    at += 1;
  }
  return out;
}

/** The index of the `)` that closes a `$(` whose text starts at `from` (quotes and nested parentheses skipped), or the end. */
function closingParen(source: string, from: number): number {
  let depth = 1;
  let quote: string | undefined;
  for (let at = from; at < source.length; at += 1) {
    const char = source[at];
    if (quote !== undefined) {
      if (char === quote) quote = undefined;
      else if (char === "\\" && quote === "\"") at += 1;
      continue;
    }
    if (char === "'" || char === "\"") quote = char;
    else if (char === "\\") at += 1;
    else if (char === "(") depth += 1;
    else if (char === ")" && --depth === 0) return at;
  }
  return source.length;
}

/** The index of the backtick that closes one opened before `from`, or the end. */
function closingBacktick(source: string, from: number): number {
  for (let at = from; at < source.length; at += 1) {
    if (source[at] === "\\") at += 1;
    else if (source[at] === "`") return at;
  }
  return source.length;
}

/**
 * Shell segments read with their quotes: a quoted word stays one word with its quotes removed (adjacent pieces form
 * one word, an ANSI-C `$'..'` piece is decoded), operators split only outside quotes, and a substitution (`$(`, a
 * backtick) opens a segment of its own even inside double quotes. Each word says whether it carries an expansion
 * (`$` outside single quotes).
 */
export function wordSegments(command: string): readonly WordSegment[] {
  const segments: WordSegment[] = [];
  // Substitutions go after the outer segments, so a pipe's producer stays the segment written before it.
  const nested: WordSegment[] = [];
  let words: string[] = [];
  let expands: boolean[] = [];
  let word = "";
  let started = false;
  let expanding = false;
  let quote: "'" | "\"" | undefined;
  let pipedNow = false;
  let pipeNext = false;
  const flushWord = (): void => {
    if (started) {
      words.push(word);
      expands.push(expanding);
    }
    word = "";
    started = false;
    expanding = false;
  };
  const flushSegment = (): void => {
    flushWord();
    let at = 0;
    // `function name { body; }`: the keyword and the name are not the program; the body is.
    while (at < words.length && (keywords.has(words[at]) || words[at] === "function" || (assignment.test(words[at]) && at + 1 < words.length))) at += words[at] === "function" ? 2 : 1;
    if (at < words.length && !assignment.test(words[at])) {
      segments.push({ words: words.slice(at), expands: expands.slice(at), assigns: words.slice(0, at).filter((leading) => assignment.test(leading)), piped: pipedNow });
    }
    words = [];
    expands = [];
    pipedNow = pipeNext;
    pipeNext = false;
  };
  const source = command.replace(/\\\n/gu, "");
  for (let at = 0; at < source.length; at += 1) {
    const char = source[at];
    if (quote === "'") {
      if (char === "'") quote = undefined;
      else word += char;
      continue;
    }
    if ((char === "$" && source[at + 1] === "(") || char === "`") {
      // The substitution is read as segments of its own, and stays in the outer word as an expansion `$()`, so a
      // program or verb it prints (`git $(echo x)`, `"$(printf git)" x`) counts as built from expansion.
      const end = char === "`" ? closingBacktick(source, at + 1) : closingParen(source, at + 2);
      nested.push(...wordSegments(source.slice(char === "`" ? at + 1 : at + 2, end)));
      word += "$()";
      started = true;
      expanding = true;
      at = end;
      continue;
    }
    if (quote === "\"") {
      if (char === "\"") quote = undefined;
      else if (char === "\\" && at + 1 < source.length) word += source[++at];
      else {
        if (char === "$") expanding = true;
        word += char;
      }
      continue;
    }
    if (char === "$" && source[at + 1] === "'") {
      // ANSI-C quoting: read to the closing quote that is not escaped, decode, and keep it as plain word text.
      let end = at + 2;
      while (end < source.length && source[end] !== "'") end += source[end] === "\\" ? 2 : 1;
      word += decodeAnsiC(source.slice(at + 2, end));
      started = true;
      at = end;
      continue;
    }
    if (char === "$" && source[at + 1] === "\"") {
      // A locale string `$"..."` is a double-quoted string.
      quote = "\"";
      started = true;
      at += 1;
      continue;
    }
    if (char === "'" || char === "\"") {
      quote = char;
      started = true;
      continue;
    }
    if (char === "\\" && at + 1 < source.length) {
      word += source[++at];
      started = true;
      continue;
    }
    if (char === " " || char === "\t") {
      flushWord();
      continue;
    }
    if (char === "|" && source[at + 1] !== "|" && source[at - 1] !== "|") {
      pipeNext = true;
      flushSegment();
      continue;
    }
    if (char === "&" && source[at - 1] === "|") continue;
    if (char === "\n" || char === ";" || char === "&" || char === "|" || char === "(" || char === ")") {
      flushSegment();
      pipedNow = false;
      continue;
    }
    if (char === "$") expanding = true;
    word += char;
    started = true;
  }
  flushSegment();
  return [...segments, ...nested];
}

const managedPrograms = new Set(["git", "gh", ...managers, "cargo", "twine", "changeset", "defaults"]);
/** The program, or the verb of a program whose verb decides what it does, comes from an expansion (`$g push`, `git $x`). */
// A brace expansion (`{a,b}`, `{1..3}`) turns one word into several, so it can supply a program and its verb at once.
const braceExpansion = /\{[^{}\s]*(?:,|\.\.)[^{}\s]*\}/u;
function expandedProgram(segment: WordSegment): boolean {
  const used = programWords(segment.words);
  const offset = segment.words.length - used.length;
  if (used.length === 0) return false;
  if (segment.expands[offset] === true || braceExpansion.test(used[0])) return true;
  if (!managedPrograms.has(used[0])) return false;
  const verb = used.findIndex((word, index) => index > 0 && !word.startsWith("-"));
  return verb > 0 && (segment.expands[offset + verb] === true || braceExpansion.test(used[verb]));
}

const valueFlagsOf: Readonly<Record<string, ReadonlySet<string>>> = {
  watch: new Set(["-n", "--interval"]),
  ssh: new Set(["-p", "-i", "-l", "-o", "-F", "-J", "-L", "-R", "-D", "-b", "-c", "-E", "-e", "-m", "-O", "-Q", "-S", "-W", "-w", "-B", "-I"]),
  tmux: new Set(["-s", "-n", "-c", "-t", "-x", "-y", "-e", "-F", "-f", "-L", "-S"]),
  parallel: new Set(["-j", "--jobs", "-S", "--sshlogin", "--joblog", "--delay", "--timeout", "-a"]),
  script: new Set(["-t", "-T", "-F", "-B", "-I", "-O", "-E"]),
  awk: new Set(["-F", "-v", "-f"])
};
const awkNames = new Set(["awk", "gawk", "mawk", "nawk"]);
const vimNames = new Set(["vim", "vi", "nvim", "ex", "view", "vimdiff"]);
const pagerNames = new Set(["less", "more", "man"]);
// git settings whose value is a command git runs.
const gitCommandKeys = /^(?:core\.(?:sshcommand|pager|editor|fsmonitor|askpass)|sequence\.editor|diff\.external|credential\.helper|gpg\.program|pager\.[\w.-]+|alias\.[\w.-]+|uploadpack\.packobjectshook|filter\.[\w.-]+\.(?:clean|smudge|process)|diff\.[\w.-]+\.textconv)=/iu;

function afterFlags(words: readonly string[], from: number, valueFlags: ReadonlySet<string>): number {
  let at = from;
  while (at < words.length && words[at].startsWith("-") && words[at] !== "--") at += valueFlags.has(words[at]) ? 2 : 1;
  return words[at] === "--" ? at + 1 : at;
}

/** A path that is one word although its folder's name holds a space. */
const wholePath = /^(?:[A-Za-z]:)?\/[^'"$`;&|<>()]*$/u;
const joined = (words: readonly string[]): string[] => (words.length === 0 ? [] : [words.join(" ")]);

const shellProgram = /^(?:ba|z|da|k|fi|c|tc)?sh$/u;
// Flags of a launcher that take a value as the next word (`npx -p pkg`, `npm exec -w ws`).
const launcherValueFlags = new Set(["-p", "--package", "-w", "--workspace", "--registry", "--cache", "--prefix", "-C", "--cwd", "--filter", "--userconfig"]);

/** The value of an `-c`/`--call` flag and the words after the flags, for a launcher that runs a command (`npx tsc`, `npm exec -- tool`). */
function launcherBodies(words: readonly string[]): Body[] {
  const bodies: Body[] = [];
  let at = 0;
  while (at < words.length) {
    const word = words[at];
    if (word === "--") {
      at += 1;
      break;
    }
    if (!word.startsWith("-")) break;
    if (word === "-c" || word === "--call") {
      if (words[at + 1] !== undefined) bodies.push({ feeder: "shell", body: words[at + 1] });
      at += 2;
      continue;
    }
    if (word.startsWith("--call=")) {
      bodies.push({ feeder: "shell", body: word.slice("--call=".length) });
      at += 1;
      continue;
    }
    at += launcherValueFlags.has(word) ? 2 : 1;
  }
  if (at < words.length) bodies.push({ feeder: "shell", body: words.slice(at).join(" ") });
  return bodies;
}

/** The text after `-c` in a shell's own flags (`bash --norc -c body`, `bash -O extglob -c body`, `bash -lc body`); the first operand ends the flags. */
function shellInline(rest: readonly string[]): string | undefined {
  for (let at = 0; at < rest.length; at += 1) {
    const word = rest[at];
    if (word === "--" || !/^[-+]/u.test(word)) return undefined;
    if (/^-[A-Za-z]*c[A-Za-z]*$/u.test(word)) return rest[at + 1];
    if (/^[-+][Oo]$/u.test(word) || word === "--rcfile" || word === "--init-file") at += 1;
  }
  return undefined;
}

/** `env -S 'prog args' more`, `env -Sprog`, `env --split-string=...`: the string env splits, then the words after it. */
function envSplitBody(words: readonly string[]): string | undefined {
  const at = words.findIndex((word) => (word.split("/").at(-1) ?? word) === "env");
  if (at < 0) return undefined;
  for (let index = at + 1; index < words.length; index += 1) {
    const word = words[index];
    if (!word.startsWith("-") || word === "--") return undefined;
    const rest = (value: string, after: number): string => `${value.replace(/\\_/gu, " ")} ${words.slice(after).join(" ")}`.trim();
    if (word.startsWith("--split-string=")) return rest(word.slice("--split-string=".length), index + 1);
    if (word === "--split-string") return words[index + 1] === undefined ? undefined : rest(words[index + 1], index + 2);
    const cluster = /^-([A-Za-z0-9]*)S(.*)$/u.exec(word);
    if (cluster !== null && !word.startsWith("--")) return cluster[2] === "" ? (words[index + 1] === undefined ? undefined : rest(words[index + 1], index + 2)) : rest(cluster[2], index + 1);
    if (/^-[uCP]$/u.test(word) || word === "--unset" || word === "--chdir") index += 1;
  }
  return undefined;
}

const flockValueFlags = new Set(["-w", "--timeout", "-E", "--conflict-exit-code"]);

/**
 * The shell or interpreter text a program runs from its own arguments: a shell's `-c` body (also with its flags
 * first), `eval`'s words, `env -S`'s string, `flock`'s command, `su -c`, a launcher's command (`npx`, `bunx`, `pnpm
 * dlx|exec`, `yarn exec|dlx`, `npm exec|x -c`, `npm explore pkg -- cmd`), an alias value or trap action (text that runs
 * later), here-strings fed to a shell or interpreter, awk's `system()` and `getline` strings, sed's `e`, dc's `!`,
 * vim's and less's `!`, a git `-c` setting that names a command or a `!` alias, and runners that take a command
 * (watch, tmux, script, parallel, ssh). Empty when the program runs none.
 */
function argumentCode(used: readonly string[]): Body[] {
  const [rawProgram = "", ...rest] = used;
  const program = rawProgram.split("/").at(-1) ?? rawProgram;
  const shell = (texts: readonly string[]): Body[] => texts.map((body) => ({ feeder: "shell", body }));
  if (awkNames.has(program)) {
    const code = rest[afterFlags(rest, 0, valueFlagsOf.awk)] ?? "";
    if (!/\bsystem\s*\(|\bgetline\b|\|/u.test(code)) return [];
    return shell([...code.matchAll(/"((?:[^"\\]|\\.)*)"/gu)].map(([, literal]) => literal));
  }
  if (program === "sed" || program === "gsed") {
    return shell(rest.filter((word) => !word.startsWith("-")).flatMap((script) => [
      ...[...script.matchAll(/(?:^|[;{}\n])\s*(?:\d+|\$|\/[^/]*\/)?\s*e\s+([^;}\n]+)/gu)].map(([, body]) => body),
      ...[...script.matchAll(/(?:^|[;{}\n])\s*s(.)(?:(?!\1).)*\1((?:(?!\1).)*)\1[gpIi\d]*e/gu)].map(([, , body]) => body)
    ]));
  }
  if (program === "find") {
    const bodies: string[] = [];
    for (let at = 0; at < rest.length; at += 1) {
      if (!/^-(?:exec|execdir|ok|okdir)$/u.test(rest[at])) continue;
      let end = at + 1;
      while (end < rest.length && rest[end] !== ";" && rest[end] !== "+") end += 1;
      if (end > at + 1) bodies.push(rest.slice(at + 1, end).map((word) => (wholePath.test(word) ? word.replace(/\s/gu, "\\$&") : word)).join(" "));
      at = end;
    }
    return shell(bodies);
  }
  if (program === "dc") return shell(rest.flatMap((word) => [...word.matchAll(/!([^\n]+)/gu)].map(([, body]) => body)));
  if (vimNames.has(program)) return shell(rest.map((word) => word.replace(/^\+/u, "").replace(/^:/u, "")).filter((word) => word.startsWith("!")).map((word) => word.slice(1)));
  if (pagerNames.has(program)) return shell(rest.filter((word) => /^\+:?!/u.test(word)).map((word) => word.replace(/^\+:?!/u, "")));
  if (program === "git") {
    return shell(rest.flatMap((word, at) => {
      const setting = rest[at + 1];
      if (word !== "-c" || setting === undefined || !gitCommandKeys.test(setting)) return [];
      const value = setting.slice(setting.indexOf("=") + 1);
      return [value.startsWith("!") ? value.slice(1) : value];
    }));
  }
  if (program === "watch") return shell(joined(rest.slice(afterFlags(rest, 0, valueFlagsOf.watch))));
  if (program === "parallel") {
    // `parallel git ::: push` runs git with that verb: the argument lists after `:::` are part of the command.
    const from = afterFlags(rest, 0, valueFlagsOf.parallel);
    return shell(joined(rest.slice(from).filter((word) => !/^::::?\+?$/u.test(word))));
  }
  if (program === "ssh") return shell(joined(rest.slice(afterFlags(rest, 0, valueFlagsOf.ssh) + 1)));
  if (program === "tmux") {
    const sub = rest.findIndex((word) => /^(?:new(?:-session|-window)?|neww|split(?:-window)?|splitw|run(?:-shell)?|respawn-(?:pane|window)|send(?:-keys)?)$/u.test(word));
    return sub < 0 ? [] : shell(joined(rest.slice(afterFlags(rest, sub + 1, valueFlagsOf.tmux))));
  }
  if (program === "script") {
    const dashC = rest.findIndex((word) => word === "-c" || word === "--command");
    if (dashC >= 0) return rest[dashC + 1] === undefined ? [] : shell([rest[dashC + 1]]);
    return shell(joined(rest.slice(afterFlags(rest, 0, valueFlagsOf.script) + 1)));
  }
  if (shellProgram.test(program)) {
    const body = shellInline(rest);
    const here = rest.indexOf("<<<");
    const stdin = here >= 0 ? rest[here + 1] : rest.find((word) => word.startsWith("<<<"))?.slice(3);
    return [...(body === undefined ? [] : shell([body])), ...(stdin === undefined ? [] : shell([stdin]))];
  }
  if (interpreterName.test(program)) {
    // `bun x tool` is bun's launcher (bunx), not code.
    const launched = afterFlags(rest, 0, managerValueFlags);
    if (program === "bun" && rest[launched] === "x") return launcherBodies(rest.slice(launched + 1));
    const here = rest.indexOf("<<<");
    const stdin = here >= 0 ? rest[here + 1] : rest.find((word) => word.startsWith("<<<"))?.slice(3);
    // The code flag with its code attached (`python3 -c'code'`, `node -e'code'`, `php -r'code'`).
    const attached = rest.flatMap((word) => {
      const match = (/^python[\d.]*$/u.test(program) ? /^-c(.+)$/u : program === "php" ? /^-r(.+)$/u : /^-[ep](.+)$/u).exec(word);
      return match === null || word.startsWith("--") ? [] : [{ feeder: "code" as const, body: match[1] }];
    });
    // The code after its flag, however it was quoted (`node -p process.env.X`, `perl -ne '..'`, `node --eval=..`).
    const flag = /^python[\d.]*$/u.test(program) ? /^-[A-Za-z]*c$/u : /^(?:perl|ruby)$/u.test(program) ? /^-[A-Za-z]*[eE]$/u
      : program === "php" ? /^-r$/u : /^(?:-e|-p|-pe|--eval|--print)$/u;
    const following = rest.flatMap((word, at) => {
      if (word.startsWith("--eval=") || word.startsWith("--print=")) return [{ feeder: "code" as const, body: word.slice(word.indexOf("=") + 1) }];
      return flag.test(word) && rest[at + 1] !== undefined ? [{ feeder: "code" as const, body: rest[at + 1] }] : [];
    });
    return [...attached, ...following, ...(stdin === undefined ? [] : [{ feeder: "code" as const, body: stdin }])];
  }
  if (program === "eval") return shell(joined(rest));
  if (program === "su") {
    const dashC = rest.findIndex((word) => word === "-c" || word === "--command" || /^-[A-Za-z]*c$/u.test(word));
    return dashC >= 0 && rest[dashC + 1] !== undefined ? shell([rest[dashC + 1]]) : [];
  }
  if (program === "flock") {
    const dashC = rest.findIndex((word) => word === "-c" || word === "--command");
    if (dashC >= 0) return rest[dashC + 1] === undefined ? [] : shell([rest[dashC + 1]]);
    const from = afterFlags(rest, 0, flockValueFlags);
    return shell(joined(rest.slice(from + 1)));
  }
  if (program === "npx" || program === "pnpx" || program === "bunx") return launcherBodies(rest);
  if (program === "npm" || program === "pnpm" || program === "yarn" || program === "bun") {
    const at = afterFlags(rest, 0, managerValueFlags);
    const sub = rest[at];
    if (sub === undefined) return [];
    const launchers = program === "npm" ? ["exec", "x"] : program === "bun" ? ["x"] : ["dlx", "exec"];
    if (launchers.includes(sub)) return launcherBodies(rest.slice(at + 1));
    if (program === "npm" && sub === "explore") {
      const afterPackage = rest.slice(at + 2);
      return shell(joined(afterPackage[0] === "--" ? afterPackage.slice(1) : afterPackage));
    }
    return [];
  }
  if (program === "alias") return shell(rest.filter((word) => word.includes("=")).map((word) => word.slice(word.indexOf("=") + 1)));
  if (program === "trap") {
    const operands = rest.filter((word) => word !== "--" && !/^-[lp]$/u.test(word));
    return operands.length >= 2 && operands[0] !== "-" && operands[0] !== "" ? shell([operands[0]]) : [];
  }
  return [];
}

/** Every shell or code text one segment carries in its own words (`env -S` strings included). */
export function carriedBodies(segment: WordSegment): Body[] {
  const used = programWords(segment.words);
  const split = envSplitBody(segment.words);
  return [...(split === undefined ? [] : [{ feeder: "shell" as const, body: split }]), ...argumentCode(used)];
}

/** Every shell or code text a command carries, one level down: here-doc bodies, quoted `-c`/`eval` strings, and what each segment's program runs from its arguments. */
export function nestedBodies(command: string): Body[] {
  const { text, bodies } = splitHeredocs(command);
  return [...bodies, ...quotedCode(text), ...wordSegments(text).flatMap(carriedBodies)].filter(({ feeder }) => feeder !== "data");
}

// Git commands that make or rewrite commits; an abort, and a merge or pull that may only fast-forward, make none.
const commitSubs = new Set(["commit", "merge", "cherry-pick", "revert", "rebase", "am", "pull", "commit-tree"]);
function makesCommit(words: readonly string[]): boolean {
  if (words[0] !== "git") return false;
  const { sub, rest } = gitSub(words);
  if (!commitSubs.has(sub)) return false;
  if (sub !== "commit" && sub !== "pull" && has(rest, "--abort", "--quit", "--show-current-patch")) return false;
  return !((sub === "merge" || sub === "pull") && has(rest, "--ff-only"));
}

/** Whether the command makes or rewrites a commit of its own (a `git add` does not), also inside a shell body, an eval or an interpreter's process call. */
export function commitsInCommand(command: string): boolean {
  const { text, bodies } = splitHeredocs(command);
  return [...bodies, ...quotedCode(text)].some(({ feeder, body }) => {
    if (feeder === "shell") return commitsInCommand(body);
    if (feeder !== "code" || !processCall.test(body)) return false;
    const tokens = body.split(/[^\w./@+-]+/u).filter(Boolean);
    return tokens.some((token, at) => /(?:^|\/)git$/u.test(token) && makesCommit(["git", ...tokens.slice(at + 1)]));
  }) || segmentsOf(dataBlanked(command)).some((words) => makesCommit(programWords(words)));
}

// Programs that only read (or only move the shell): a command made of these alone cannot write.
const readers = new Set(["cat", "head", "tail", "less", "more", "ls", "wc", "grep", "egrep", "fgrep", "rg", "ag", "find", "stat", "file", "diff",
  "cmp", "comm", "sed", "awk", "jq", "yq", "sort", "uniq", "cut", "tr", "nl", "column", "echo", "printf", "date", "pwd", "which", "whereis", "type",
  "true", "false", "test", "[", "[[", "basename", "dirname", "realpath", "readlink", "du", "df", "tree", "id", "whoami", "uname", "hostname", "sleep",
  "seq", "md5", "md5sum", "shasum", "sha256sum", "sysctl", "cd", "for", "in", "case", "export", "local", "declare", "unset", "shift", "return", "break",
  "continue", "exit", "set", "wait", "read", ":", "git"]);
const gitReads = new Set(["status", "diff", "log", "show", "rev-parse", "ls-files", "grep", "blame", "describe", "shortlog", "branch", "remote", "cat-file", "ls-tree"]);
const writeRedirect = />>?(?!\s*(?:&|\/dev\/(?:null|stdout|stderr|tty)\b))/u;
const quotedPiece = /'[^']*'|"(?:[^"\\]|\\[\s\S])*"/gu;
const setsPath = /(?:^|[\n;&|(){}`]|\b(?:do|then|else|elif|if|while|until|time|command|builtin)\s)[ \t]*(?:![ \t]+)?(?:(?:export|declare|local)\s(?:[^\n;&|]*\s)?|(?:\w+\+?=[^\s;&|]*[ \t]+)*)(?:PATH|path)(?:\[\w+\])?(\+?)=([^\s;&|()`]*)/gu;
const losesPath = /(?:^|[\n;&|(){}`]|\b(?:do|then|else|elif|if|while|until|time|command|builtin)\s)[ \t]*(?:![ \t]+)?(?:(?:\w+\+?=[^\s;&|]*[ \t]+)*(?:read|unset)\s[^\n;&|]*\bPATH\b|(?:export|declare|local|read|unset)\s(?:[^\n;&|()`]*\s)?[$`]|for\s+PATH\b|set\s+-A\s+(?:PATH|path)\b|printf\s+-v\s*PATH\b)|\$\{(?:PATH|path):?:?=/u;
const systemFolder = /^(?:\$\{?(?:PATH|path)\}?|(?:(?:\$PWD|\$\{PWD\}|\.)\/)?node_modules\/\.bin|(?:\/(?:usr|bin|sbin|nix|System|Library)|\/opt\/(?:homebrew|local)|(?:~|\$HOME|\$\{HOME\})\/\.(?:local|cargo|bun|deno|volta|pyenv|rbenv|nvm|npm-global))(?:\/(?!\.\.?(?:\/|$))[\w.@+-]+)*)$/u;
/** Whether the command points PATH at a folder the run could fill, so that `ls` may be the run's own program. */
function changesPrograms(command: string): boolean {
  const text = command.replace(quotedPiece, (piece) => {
    const inner = piece.slice(1, -1);
    // A substitution runs inside double quotes; any other space or operator there is only text.
    if (piece.startsWith('"') && (inner.includes("$(") || inner.includes("`"))) return inner;
    return inner.replace(/[\s;&|()`]/gu, "\0");
  }).replaceAll("\\", "");
  if (losesPath.test(text)) return true;
  for (const [, plus, value = ""] of text.matchAll(setsPath)) {
    const folders = (plus ? value.replace(/^:/u, "") : value).split(":");
    if (!folders.every((folder) => systemFolder.test(folder))) return true;
  }
  return false;
}
// `export PATH="/opt/homebrew/bin:$PATH"` writes to no folder: such a step names no target when every folder is a program
// folder. A command that names PATH again, or zsh's `$path`, may hand those folders on, so it is read whole.
const pathLine = /(^|[\n;&|(){}])[ \t]*(?:export[ \t]+)?PATH=((?:"[^"\n]*"|'[^'\n]*'|[^\s;&|()<>"'`])+)(?=[ \t]*(?:$|[\n;&|]))/gu;
function dropPathLine(command: string): string {
  const rest = command.replace(pathLine, (step: string, lead: string, value: string) => (value.replace(/["']/gu, "").split(":").every((folder) => systemFolder.test(folder)) ? `${lead} : ` : step));
  return /\bPATH\b|\$(?:\{[^}]*|\S*)path\b/u.test(rest) ? command : rest;
}
function canWrite(command: string): boolean {
  if (writeRedirect.test(command.replace(/\d?>&\d/gu, "")) || changesPrograms(command)) return true;
  return segmentsOf(command).some((words) => {
    const [program, ...args] = words;
    if (!readers.has(program)) return true;
    if (program === "find") return args.some((word) => /^-(?:delete|exec|execdir|ok|okdir|fprint\w*|fls)$/u.test(word));
    if (program === "sed") return args.some((word) => /^-[a-zA-Z]*i/u.test(word) || word.startsWith("--in-place"));
    if (program === "sysctl") return args.some((word) => word === "-w" || word === "--write" || /^[a-z_][\w.]*=/iu.test(word));
    if (program === "git") return !gitReads.has(gitSub(words).sub);
    return false;
  });
}

const devices = /^\/dev\/(?:null|stdout|stderr|tty|fd\/\d+)$/u;
const destructive = new Set(["rm", "rmdir", "mv", "cp", "ln", "chmod", "chown", "chgrp", "shred", "unlink", "truncate", "dd", "tar"]);
const urlShape = /[a-z][\w+.-]*:\/\/\S*/giu;
function expandHome(word: string, home: string): string {
  if (word === "~" || word.startsWith("~/")) return `${home}${word.slice(1)}`;
  if (word.startsWith("~")) return "/";
  return word.replace(/^\$\{?HOME\}?(?=\/|$)/u, home);
}
const ambiguousPath = "/\0ambiguous";
const shellSetNames = /^(?:IFS|PWD|OLDPWD|SECONDS|SRANDOM|RANDOM|LINENO|EPOCH\w+|_|FUNCNAME|GROUPS|DIRSTACK|PIPESTATUS|HISTCMD|REPLY)$/u;
/** The pieces of a word that may each be a path; the project's own path stays whole when it holds a space. */
const piecesOf = (word: string, cwd: string): string[] => keepSpaces(word, cwd, true).split(/[\s'"=,:<>{}[\]@]+/u).filter(Boolean).map(spacesBack);
const pushWords: ReadonlySet<string> = new Set(["rm", "rmdir", "mv", "cp", "install", "ln", "chmod", "chown", "chgrp", "shred", "unlink", "truncate", "dd", "tar", "make", "gmake", "just", "npm", "pnpm", "yarn", "sed", "tee", "mkdir", "touch", "curl", "wget", "rsync", "scp", "unzip", "7z"]);

/**
 * Every path word of a command, judged from the folder its segment runs in. The folder is tracked through
 * plain `cd` steps only: a `cd` in a subshell, a pipeline, a conditional chain or a block, an unknown target,
 * or one a step before it may have removed or made, leaves it unknown, and a path after that is judged as
 * outside. A name set to a plain word stands for it; a name set conditionally, by `read`, or by two different
 * assignments expands to nowhere writable.
 */
function pathWords(command: string, cwd: string, home: string): string[] {
  const segments = shellSegmentsOf(command.replace(urlShape, " "));
  if (segments === null) return legacyPathWords(command, cwd, home);
  const words: string[] = [];
  type Place = { here: string; known: boolean; env: Map<string, string> };
  let here = cwd;
  let known = true;
  let env = new Map<string, string>();
  let ifsChanged = false;
  let treeChanged = false;
  const deleted = new Set<string>();
  const made = new Set<string>();
  const byDepth = new Map<number, Place>();
  let depth = 0;
  let blockDepth = 0;
  let cdInBlock = false;
  let chainUnknown = false;
  let pendingUnknown = false;
  const expandNames = (token: string): string => {
    let out = token;
    for (let round = 0; round < 3; round += 1) {
      let changed = false;
      out = out.replace(/\$\{?([A-Za-z_]\w*)\}?/gu, (_whole, name: string) => {
        changed = true;
        if (name === "UNKNOWN") return "$UNKNOWN";
        if (ifsChanged || shellSetNames.test(name)) return ambiguousPath;
        return env.get(name) ?? ambiguousPath;
      });
      if (!changed) break;
    }
    return out;
  };
  const isDirectory = (target: string): boolean => {
    try {
      return lstatSync(target).isDirectory();
    } catch {
      return false;
    }
  };
  for (const segment of segments) {
    // A subshell's `cd` and names end with it.
    if (segment.depth > depth) byDepth.set(depth, { here, known, env: new Map(env) });
    else if (segment.depth < depth) {
      const saved = byDepth.get(segment.depth);
      if (saved !== undefined) { here = saved.here; known = saved.known; env = saved.env; }
      byDepth.delete(depth);
    }
    depth = segment.depth;
    if (pendingUnknown) { known = false; pendingUnknown = false; }
    const raw = segment.words.filter((word) => word !== "");
    let at = 0;
    let opens = false;
    let closes = false;
    while (at < raw.length && keywords.has(raw[at] as string)) {
      const keyword = raw[at] as string;
      if (["if", "while", "until", "for", "case", "then", "do", "else", "elif", "{"].includes(keyword)) opens = true;
      if (["fi", "done", "esac", "}"].includes(keyword)) closes = true;
      at += 1;
    }
    if (closes && blockDepth > 0) { blockDepth -= 1; if (cdInBlock) pendingUnknown = true; if (blockDepth === 0) cdInBlock = false; }
    if (opens && !closes) { if (blockDepth === 0) cdInBlock = false; blockDepth += 1; }
    const rest = raw.slice(at);
    const assigns: [string, string][] = [];
    let programAt = 0;
    while (programAt < rest.length && assignShapeOf(rest[programAt] as string) !== null) {
      const parsed = assignShapeOf(rest[programAt] as string);
      if (parsed !== null) assigns.push(parsed);
      programAt += 1;
    }
    // A redirect before the program (`2>/dev/null read p`) is not the program.
    while (programAt < rest.length && /^(\d*|&)?(>>?|<)/u.test(rest[programAt] as string)) {
      programAt += /^(\d*|&)?(>>?|<)$/u.test(rest[programAt] as string) ? 2 : 1;
    }
    const programWordsOfSegment = rest.slice(programAt);
    const program = (programWordsOfSegment[0] ?? "").split("/").at(-1) ?? "";
    const piped = segment.before === "|" || segment.after === "|" || segment.before === "|&" || segment.after === "|&";
    const chained = segment.before === "&&" || segment.before === "||" || segment.after === "&&" || segment.after === "||";
    const conditional = chained || piped || blockDepth > 0 || segment.depth > 0;
    // A pure assignment segment sets the names for what follows.
    if (programWordsOfSegment.length === 0) {
      for (const [name, value] of assigns) {
        if (name === "IFS") ifsChanged = true;
        env.set(name, conditional ? ambiguousPath : expandNames(expandHome(value, home)));
      }
    }
    if (program === "for") {
      for (const word of programWordsOfSegment.slice(1)) {
        if (word === "in") break;
        if (/^[A-Za-z_]\w*$/u.test(word)) env.set(word, ambiguousPath);
      }
    }
    if (program === "read" || (program === "printf" && programWordsOfSegment.some((word, index) => word === "-v" && index > 0))) {
      const skip = new Set(["-r", "-a", "-d", "-e", "-i", "-n", "-N", "-p", "-t", "-u", "-s", "-e"]);
      programWordsOfSegment.forEach((word, index) => {
        if (/^[A-Za-z_]\w*$/u.test(word) && !skip.has(word) && !(index > 0 && programWordsOfSegment[index - 1] === "-p")) env.set(word, ambiguousPath);
      });
    }
    const from = here;
    const wasKnown = known;
    const tokens = rest.flatMap((word) => piecesOf(word, cwd));
    const opensWithRedirect = /^\d*[<>]/u.test(rest[0] ?? "");
    let moved = known && here !== cwd;
    const isCd = program === "cd" || program === "pushd";
    if (isCd && blockDepth > 0) cdInBlock = true;
    if (isCd && wasKnown && !piped) {
      const operandWords = programWordsOfSegment.slice(1).filter((word) => !word.startsWith("-"));
      const target = operandWords.length === 1 ? expandNames(expandHome(operandWords[0] as string, home)) : "~";
      const entered = operandWords.length <= 1 && !target.includes("\0") ? path.resolve(here, target) : null;
      if (entered !== null && (isDirectory(entered) || made.has(entered)) && !deleted.has(entered) && !treeChanged && !target.includes("$")) here = entered;
      else known = false;
      // A `cd` at the head of a chain whose folder is there holds for what follows; a conditional or
      // unverified one may not have happened when the chain ends.
      if (chained && (segment.before === "&&" || segment.before === "||" || entered === null || !isDirectory(entered) && !made.has(entered))) chainUnknown = true;
    } else if (isCd && wasKnown && piped) {
      // A pipeline stage runs in its own shell: where this one is afterwards is not known.
      known = false;
    } else if ((program === "popd" || program === "pushd") && programWordsOfSegment.length !== 2) known = false;
    // A find exclusion (`-not -path "*/.git/*"`) names what to leave alone, not a path taken.
    const skipped = new Set<number>();
    if (program === "find") rest.forEach((word, index) => {
      if ((word === "-not" || word === "!") && ["-path", "-name", "-iname"].includes(rest[index + 1] ?? "")) skipped.add(index + 2);
    });
    const splitTokens: { token: string; wordIndex: number }[] = [];
    rest.forEach((word, wordIndex) => {
      if (skipped.has(wordIndex)) return;
      for (const token of piecesOf(word, cwd)) splitTokens.push({ token, wordIndex });
    });
    const checked = program === "ln" ? splitTokens.slice(-1) : splitTokens.filter(({ token, wordIndex }, index) => wordIndex >= programAt && (index > 0 || opensWithRedirect
      || (/[/~$]/u.test(token) && !/^\/(?:usr|bin|sbin|opt|nix|System)\//u.test(token))));
    const segmentWrites = pushWords.has(program) || destructive.has(program) || program === "git" || /^(?:python[\d.]*|node|bash|sh|zsh|ruby|perl|php)$/u.test(program) || rest.some((word) => /^(\d*|&)?>>?/u.test(word));
    for (const { token } of checked) {
      const expanded = expandNames(expandHome(token, home));
      if (/^\/+$/u.test(expanded)) {
        if (destructive.has(program) || program === "find" || program === "rsync") words.push("/");
        continue;
      }
      if (devices.test(expanded) || expanded.startsWith("-")) continue;
      if (expanded.startsWith("/") && /[*?[]/u.test(expanded.split("/")[1] ?? "") && (destructive.has(program) || program === "find" || program === "rsync")) {
        words.push(path.resolve(known ? here : cwd, expanded));
        continue;
      }
      if (expanded.startsWith("/") && !expanded.includes("\0") && !existsSync(`/${expanded.split("/")[1]}`)) continue;
      const secretNamed = /(^|\/)(?:id_|cert\.pem|\.env|\.netrc|\.npmrc|[^/]*\.(?:pem|key|jks|p12|pfx|keystore))|credentials/iu.test(expanded);
      // An unknown name in a word that is no path (`echo "$line"`) names nothing; in a word a writing
      // program takes (`rm -rf $q`) it names somewhere this guard cannot see.
      const probe = expanded.includes("\0") ? token.replace(/\$\{?[A-Za-z_]\w*\}?/gu, "x") : expanded;
      const pathy = probe.startsWith("/") || probe.startsWith(".") || probe.includes("/") || secretNamed || moved || !known || (expanded.includes("\0") && segmentWrites);
      if (!pathy) continue;
      if (isCd && wasKnown) { words.push(path.resolve(from, expanded)); continue; }
      if (!known || expanded.includes("\0")) { words.push(ambiguousPath); continue; }
      words.push(path.resolve(here, expanded));
    }
    // What this segment makes or takes away shapes what a later `cd` can mean.
    const operands = programWordsOfSegment.slice(1).filter((word) => !word.startsWith("-"));
    if (program === "mkdir") for (const operand of operands) if (known) made.add(path.resolve(here, expandNames(expandHome(operand, home))));
    if (program === "rm" || program === "rmdir" || program === "mv") for (const operand of operands) if (known) deleted.add(path.resolve(here, expandNames(expandHome(operand, home))));
    if (segment.after !== "&&" && segment.after !== "||" && chainUnknown) { known = false; chainUnknown = false; }
    const gitMutates = program === "git" && !["status", "diff", "log", "show", "rev-parse", "ls-files", "grep", "blame", "describe", "shortlog", "branch", "remote", "cat-file", "ls-tree", "config"].includes(programWordsOfSegment[1] ?? "");
    if (program !== "" && (pushWords.has(program) || gitMutates || rest.some((word) => /^(\d*|&)?>>?/u.test(word)))) treeChanged = true;
    void tokens;
    void moved;
  }
  // Paths inside a here-doc body are judged from the folder the command started in.
  for (const body of splitHeredocs(command).bodies) {
    const quoted = [...body.body.matchAll(/'([^']*)'|"([^"]*)"/gu)].map((match) => match[1] ?? match[2] ?? "");
    const bare = body.body.replace(/'[^']*'|"[^"]*"/gu, " ").split(/[\s'"=,:<>{}[\]@]+/u).filter(Boolean);
    for (const token of [...quoted, ...bare]) {
      const expanded = expandNames(expandHome(token, home));
      if (devices.test(expanded) || expanded.startsWith("-")) continue;
      const secretNamed = /(^|\/)(?:id_|cert\.pem|\.env|\.netrc|\.npmrc|[^/]*\.(?:pem|key|jks|p12|pfx|keystore))|credentials/iu.test(expanded);
      const probe = token.replace(/\$\{?[A-Za-z_]\w*\}?/gu, "x");
      if (probe.startsWith("/") || probe.startsWith(".") || probe.includes("/") || secretNamed) words.push(expanded.includes("\0") ? ambiguousPath : path.resolve(cwd, expanded));
    }
  }
  return words;
}

const assignShapeOf = (word: string): [string, string] | null => {
  const match = /^([A-Za-z_]\w*)\+?=(.*)$/u.exec(word);
  return match === null ? null : [match[1] as string, match[2] as string];
};

function legacyPathWords(command: string, cwd: string, home: string): string[] {
  const words: string[] = [];
  let here = cwd;
  for (const segment of segmentsOf(keepSpaces(command.replace(urlShape, " "), cwd))) {
    const tokens = segment.flatMap((word) => piecesOf(word, cwd));
    // A segment that opens with a redirect (`done < .env`, `0< .env cat`) has no program word before its path.
    const opensWithRedirect = /^\d*[<>]/u.test(segment[0] ?? "");
    // A `cd` target is judged from the folder it leaves; the words after it from the folder it enters.
    const from = here;
    if (tokens[0] === "cd") here = path.resolve(here, expandHome(tokens[1] ?? "~", home));
    const moved = here !== cwd && tokens[0] !== "cd";
    // A segment's program is not a target (a bare name or a system binary); a path that opens a segment cut
    // at a parenthesis is (`open('~/.zshrc')`). `ln` writes only its last word; the others are link targets.
    const checked = tokens[0] === "ln" ? tokens.slice(-1) : tokens.filter((token, index) => index > 0 || opensWithRedirect
      || (/[/~]/u.test(token) && !/^\/(?:usr|bin|sbin|opt|nix|System)\//u.test(token)));
    for (const token of checked) {
      const expanded = expandHome(token, home);
      // A lone `/` is a division or a pattern in most commands, but the root folder as the operand of a destructive one.
      if (/^\/+$/u.test(expanded)) {
        if (destructive.has(tokens[0]) || tokens[0] === "find" || tokens[0] === "rsync") words.push("/");
        continue;
      }
      if (devices.test(expanded) || expanded.startsWith("-")) continue;
      // A destructive command over an absolute glob (`rm -rf /*`) names every top folder the glob matches.
      if (expanded.startsWith("/") && /[*?[]/u.test(expanded.split("/")[1] ?? "") && (destructive.has(tokens[0]) || tokens[0] === "find" || tokens[0] === "rsync")) {
        words.push(path.resolve(here, expanded));
        continue;
      }
      // An absolute word whose top folder does not exist (a regex literal such as `/a/g`) names nothing writable.
      if (expanded.startsWith("/") && !existsSync(`/${expanded.split("/")[1]}`)) continue;
      // After a `cd` out of the project folder, a bare operand names a file in the folder entered.
      const pathy = expanded.startsWith("/") || expanded.startsWith(".") || expanded.includes("/") || /^id_|\.pem$|\.key$|^\.env/u.test(expanded) || moved;
      if (pathy) words.push(path.resolve(tokens[0] === "cd" ? from : here, expanded));
    }
  }
  return words;
}

const statementToken = /'[^']*'|"(?:[^"\\`$]|\\[\s\S]|\$\{\w+\}|\$(?![({]))*"|\d?>&\d|&>|&&|\|\||\|&|\$\{\w+\}|\$(?![({'"])|<(?![<(])|(?<=[^\s;&|])#|[^'"\\`(){}#$<]/gyu;
const plainLook = /^(?:\/(?:usr\/)?bin\/)?(?:ls|cat|head|tail|wc|stat|du|grep)(?=\s|$)/u;
const statementLead = /^\s*(?:(?:command|builtin)\s+(?:-\w+\s+)*|\w+\+?=\S*\s+)*/u;
const altersShell = /^(?:\S*[\0$]|\w*aliases\[|functions\[|(?:alias|hash|enable|autoload|eval|source|exec|trap|function|coproc|declare|typeset|local|for|while|until|if|case|select|repeat|do|then|else|elif|fi|done|esac|time|!|\.)(?=\s|$))/u;
const discarded = /[\d&]?>>?\s*\/dev\/null(?![^\s|])/gu;
/**
 * The command with each statement that only looks (`ls ~/notes`, `cat a.md | head`) replaced by a no-op: what it names is
 * not written, though another step may write. It stays as typed when a later step could take the names up (a substitution, a
 * group, a loop, a here-doc, `$_`) or when `ls` may mean something else by then.
 */
function dropLooks(command: string): string {
  if (/\$_(?!\w)|\$\{_\}|(?<![$\w{])(?:PATH\b|path\+?=)/u.test(command)) return command;
  const tokens: readonly string[] = command.match(statementToken) ?? [];
  if (tokens.reduce((sum, token) => sum + token.length, 0) !== command.length) return command;
  let out = "";
  let typed = "";
  let shape = "";
  // An empty last operator closes the last statement.
  for (const token of [...tokens, ""]) {
    const continues = token === "\n" && /\|\s*$/u.test(shape);
    if (!continues && ["", "&&", "||", ";", "&", "\n"].includes(token)) {
      if (altersShell.test(shape.replace(statementLead, ""))) return command;
      const silent = !/[<>]/u.test(shape.replace(discarded, ""));
      out += (silent && shape.split("|").every((part) => plainLook.test(part.trim())) ? " : " : typed) + token;
      typed = "";
      shape = "";
      continue;
    }
    typed += token;
    // A quoted piece counts as one mark, so an operator inside it is no operator.
    if (token.startsWith("'") || token.startsWith('"')) shape += "\0";
    else if (/^\d?>&\d$/u.test(token)) shape += " ";
    else shape += token === "|&" ? "|" : token;
  }
  return out;
}

export type PathJudges = {
  readonly secret: (target: string) => boolean;
  readonly writable: (target: string) => boolean;
  readonly protectedPath: (target: string) => boolean;
  readonly home?: string;
};

/**
 * The rules (b) and (c) for a command: every path-like word is checked for secrets, and in a command that can
 * write, a word inside `.git` or the state folder, or outside the writable roots, refuses it.
 */
export function deniedUnread(command: string, cwd: string, { secret, writable, protectedPath, home = slashed(homedir()) }: PathJudges): Rule | null {
  const paths = pathWords(command, cwd, home);
  // The user's own git config can carry a token (an `extraheader`, a credential in a URL).
  const gitConfigs = [path.join(home, ".gitconfig"), path.join(home, ".config", "git", "config")];
  if (paths.some((target) => secret(target) || gitConfigs.includes(target))) return RULE.secret;
  if (!canWrite(command)) return null;
  const targets = pathWords(dropLooks(dropPathLine(command)), cwd, home);
  if (targets.some(protectedPath)) return RULE.protected;
  if (targets.some((target) => !writable(target))) return RULE.outside;
  return null;
}

/** `.git` anywhere, and the state folder except the subfolders a run writes notes, evidence and plans to. */
export function insideProtected(target: string): boolean {
  const parts = target.split(/[\\/]/u);
  if (parts.includes(".git")) return true;
  const at = parts.lastIndexOf(".litopencode");
  return at >= 0 && !["scratch", "evidence", "drafts", "plans"].includes(parts[at + 1]);
}

export function covers(root: string, target: string): boolean {
  const relative = path.relative(root.normalize("NFC"), target.normalize("NFC"));
  return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}
