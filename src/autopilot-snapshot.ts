// The zero-touch start-work snapshot: at run start the project's files are recorded in a private bare git
// store, `.litopencode/snapshots.git`, as a commit under `refs/runs/<work-id>` (or `refs/partial/<work-id>`),
// through a private index, so the project's own git (its index, refs and hooks) is never touched.
// `add -A --force` takes ignored files too (plans, handoffs, evidence). Left out: `.git`, the state folder,
// `node_modules`, `.env*`, `*.pem`, `*.key`, `id_*` and any file over 5 MB. In a project over 500 MB or
// 50,000 files the largest folders are left out until the rest fits; their names go into the commit message
// and the run record, and a partial snapshot's ref keeps an older version from removing what it left out.
// The last five run refs are kept. A folder holding its own `.git` is not saved, not counted and never
// touched by a restore.
//
// A restore deletes nothing: what it writes over, and with `--exact` what it takes away, is first moved to
// `.litopencode/restored-over/<work-id>-<time>/`, under the same names.
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runtimeDirectoryName } from "./state.ts";

export const snapshotStore = path.join(runtimeDirectoryName, "snapshots.git");
export type SnapshotLimits = { readonly fileBytes: number; readonly totalBytes: number; readonly files: number; readonly keep: number; readonly timeoutMs: number };
export const snapshotLimits: SnapshotLimits = Object.freeze({ fileBytes: 5 * 1024 * 1024, totalBytes: 500 * 1024 * 1024, files: 50_000, keep: 5, timeoutMs: 60_000 });
const restoreMs = 10 * snapshotLimits.timeoutMs;

export type SnapshotResult =
  | { readonly ok: true; readonly ref: string; readonly commit: string; readonly files: number; readonly bytes: number; readonly taken_at: string; readonly left_out: readonly string[]; readonly large_in: readonly string[] }
  | { readonly ok: false; readonly reason: string };
export type RestoreResult = {
  readonly ok: true; readonly work_id: string; readonly restored: number; readonly removed: readonly string[];
  readonly overwritten?: readonly string[]; readonly saved_in?: string; readonly kept_older?: readonly string[]; readonly left_out?: readonly string[];
};

export class SnapshotError extends Error {}

const skippedDirs = new Set([".git", runtimeDirectoryName, "node_modules"]);
const secretName = /^\.env|\.pem$|\.key$|^id_/u;
const excludes = [`:(exclude,glob)${runtimeDirectoryName}/**`, ":(exclude,glob)**/node_modules/**", ":(exclude,glob)**/.env*", ":(exclude,glob)**/*.pem", ":(exclude,glob)**/*.key", ":(exclude,glob)**/id_*"];
const workIdShape = /^[A-Za-z0-9._-]{1,80}$/u;
const maxLeftOut = 1000;

/** A folder git itself takes for a repository; one whose `.git` leads nowhere is an ordinary folder. */
function isRepository(folder: string): boolean {
  const dot = lstatSync(path.join(folder, ".git"), { throwIfNoEntry: false });
  if (dot === undefined) return false;
  let store = path.join(folder, ".git");
  if (dot.isFile()) {
    const to = /^gitdir:\s*(.+?)\s*$/mu.exec(readFileSync(store, "utf8"))?.[1];
    if (to === undefined) return false;
    store = path.resolve(folder, to);
  }
  return existsSync(path.join(store, "HEAD")) && ["objects", "commondir"].some((name) => existsSync(path.join(store, name)));
}

type ListedFile = { readonly rel: string; readonly size: number };
type TreeNode = { readonly rel: string; readonly files: ListedFile[]; readonly large: ListedFile[]; readonly dirs: TreeNode[]; count: number; bytes: number };

/** One folder's tree: its own files (over the size limit apart), its subfolders, and their totals. Links are not followed. */
function readTree(root: string, dir: string, options: { readonly fileBytes: number; readonly deadline?: number; readonly skip?: ReadonlySet<string>; readonly repos?: string[] }): TreeNode {
  const { fileBytes, deadline = Number.POSITIVE_INFINITY, skip = new Set<string>(), repos = [] } = options;
  if (Date.now() > deadline) throw new SnapshotError("the snapshot took longer than 60 s");
  const relOf = (target: string): string => path.relative(root, target).split(path.sep).join("/");
  const node: TreeNode = { rel: relOf(dir), files: [], large: [], dirs: [], count: 0, bytes: 0 };
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (skippedDirs.has(entry.name) || skip.has(relOf(full))) continue;
      if (isRepository(full)) repos.push(relOf(full));
      else node.dirs.push(readTree(root, full, { fileBytes, deadline, skip, repos }));
      continue;
    }
    // `.git` is a file in a git worktree.
    if (entry.name === ".git" || secretName.test(entry.name)) continue;
    const size = entry.isFile() ? lstatSync(full).size : 0;
    (size > fileBytes ? node.large : node.files).push({ rel: relOf(full), size });
  }
  node.count = node.files.length + node.dirs.reduce((sum, sub) => sum + sub.count, 0);
  node.bytes = node.files.reduce((sum, file) => sum + file.size, 0) + node.dirs.reduce((sum, sub) => sum + sub.bytes, 0);
  return node;
}

/** Whether `rel` lies inside one of the folders of the set. */
function isUnder(rel: string, dirs: ReadonlySet<string>): boolean {
  for (let at = rel.lastIndexOf("/"); at > 0; at = rel.lastIndexOf("/", at - 1)) if (dirs.has(rel.slice(0, at))) return true;
  return false;
}

/** More left-out folders than git can take as arguments are named by the folders that hold them. */
function gathered(dirs: readonly string[]): string[] {
  let list = [...dirs];
  while (list.length > maxLeftOut) {
    const up = [...new Set(list.map((dir) => (dir.includes("/") ? path.posix.dirname(dir) : dir)))];
    if (up.length === list.length && up.every((dir) => !dir.includes("/"))) throw new SnapshotError(`more than ${maxLeftOut} folders would have to be left out`);
    const named = new Set(up);
    list = up.filter((dir) => !isUnder(dir, named));
  }
  return list.sort();
}

function filesIn(node: TreeNode, kind: "files" | "large" = "files"): ListedFile[] {
  return [...node[kind], ...node.dirs.flatMap((sub) => filesIn(sub, kind))];
}

/** The folders to leave out so the rest fits: own files first, then subfolders from the smallest up,
 * opening only the first folder that does not fit. `left` counts down what is still free. */
function foldersLeftOut(node: TreeNode, left: { files: number; bytes: number }, limits: SnapshotLimits): string[] {
  const fits = (size: { readonly count: number; readonly bytes: number }): boolean => size.count <= left.files && size.bytes <= left.bytes;
  const take = (size: { readonly count: number; readonly bytes: number }): void => { left.files -= size.count; left.bytes -= size.bytes; };
  if (fits(node)) { take(node); return []; }
  const own = { count: node.files.length, bytes: node.files.reduce((sum, file) => sum + file.size, 0) };
  if (!fits(own)) return [node.rel];
  take(own);
  const weight = (sub: TreeNode): number => Math.max(sub.count / limits.files, sub.bytes / limits.totalBytes);
  let opened = false;
  return [...node.dirs].sort((a, b) => weight(a) - weight(b)).flatMap((sub) => {
    if (opened && !fits(sub)) return [sub.rel];
    opened ||= !fits(sub);
    return foldersLeftOut(sub, left, limits);
  });
}

/** Makes each folder of `relFolder` under `root`; a link or a file in the way is refused. */
function ensureFolder(root: string, relFolder: string): boolean {
  let current = root;
  for (const part of relFolder.split("/")) {
    current = path.join(current, part);
    try {
      const stat = lstatSync(current);
      if (stat.isSymbolicLink() || !stat.isDirectory()) return false;
    } catch {
      mkdirSync(current, { mode: 0o700 });
    }
  }
  return true;
}

type Git = (args: readonly string[], input?: string) => string;

/** `init` takes the store as its argument; every other call names the store and the project as work tree. */
function gitRunner(root: string, store: string, index: string, deadline: number): Git {
  return (args, input) => {
    const left = deadline - Date.now();
    if (left <= 0) throw new SnapshotError("the snapshot took longer than 60 s");
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
    const scope = args[0] === "init" ? [] : ["--git-dir", store, "--work-tree", root];
    return execFileSync("git", [...scope, "-c", "core.autocrlf=false", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", ...args], {
      cwd: root,
      encoding: "utf8",
      input,
      timeout: left,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...env, GIT_INDEX_FILE: index, GIT_AUTHOR_NAME: "LitOpenCode", GIT_AUTHOR_EMAIL: "snapshot@litopencode.invalid", GIT_COMMITTER_NAME: "LitOpenCode", GIT_COMMITTER_EMAIL: "snapshot@litopencode.invalid" }
    }).replace(/\n+$/u, "");
  };
}

// Files are saved and written back byte for byte: this file wins over the project's own `.gitattributes`.
const rawBytes = "* -text -filter -ident -working-tree-encoding\n";
function storesRawBytes(store: string, raw = true): void {
  const file = path.join(store, "info", "attributes");
  if (!raw) { rmSync(file, { force: true }); return; }
  mkdirSync(path.join(store, "info"), { recursive: true });
  writeFileSync(file, rawBytes);
}

/** A git that was stopped leaves its lock behind; past the time any call here may take, nobody holds it. */
function dropStaleLock(index: string): void {
  const lock = lstatSync(`${index}.lock`, { throwIfNoEntry: false });
  if (lock !== undefined && Date.now() - lock.mtimeMs > restoreMs) rmSync(`${index}.lock`, { force: true });
}

function failure(error: unknown): string {
  const failed = error as { code?: string; signal?: string; stderr?: unknown; message?: string } | null;
  if (failed?.code === "ENOENT") return "git is not installed";
  if (failed?.code === "ETIMEDOUT" || failed?.signal === "SIGTERM") return "the snapshot took longer than 60 s";
  if (error instanceof SnapshotError) return error.message;
  return `git failed: ${String(failed?.stderr || failed?.message || error).trim().split("\n")[0].slice(0, 160)}`;
}

/** Keeps the newest `keep` run refs (by the time in their message), partial ones included, and drops the rest. */
// `taken` is the time of the snapshot just made. Refs with a later time were dated by a clock that ran ahead; they get
// their own count and cannot crowd out the new ones.
function pruneRuns(git: Git, keep: number, taken: number): void {
  const listed = git(["for-each-ref", "--format=%(refname) %(contents:subject)", "refs/runs/", "refs/partial/"]).split("\n").filter(Boolean);
  const runs = listed.map((line) => {
    const [ref, ...subject] = line.split(" ");
    return { ref: ref ?? "", at: Number(/at (\d+)/u.exec(subject.join(" "))?.[1] ?? 0) };
  }).sort((a, b) => b.at - a.at);
  const fromFastClock = runs.filter(({ at }) => at > taken);
  const inOrder = runs.filter(({ at }) => at <= taken);
  for (const { ref } of [...fromFastClock.slice(keep), ...inOrder.slice(keep)]) git(["update-ref", "-d", ref]);
}

const sizeOf = (files: readonly ListedFile[]): number => files.reduce((sum, file) => sum + file.size, 0);
// ASCII only: git gives a message back in another Unicode form or encoding than the names on disk.
const asciiJson = (value: unknown): string => JSON.stringify(value).replace(/[^\x20-\x7e]/gu, (ch) => ch.split("").map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`).join(""));

type Recorded = { readonly left_out: readonly string[]; readonly large: readonly string[]; readonly raw: boolean };
/** What a snapshot says about itself; one taken before this was recorded left no folder out and used the project's filters. */
function recorded(git: Git, ref: string): Recorded {
  const body = git(["show", "-s", "--format=%b", ref]);
  const empty: Recorded = { left_out: [], large: [], raw: false };
  if (body === "") return empty;
  const parsed = JSON.parse(body) as Partial<Recorded>;
  return {
    left_out: Array.isArray(parsed.left_out) ? parsed.left_out : [],
    large: Array.isArray(parsed.large) ? parsed.large : [],
    raw: parsed.raw === true
  };
}

/** Records `root` under `refs/runs/<workId>` (or `refs/partial/<workId>` when folders were left out).
 * Never throws: a refusal comes back as `{ ok: false, reason }`. */
export function takeSnapshot(root: string, workId: string, limits: SnapshotLimits = snapshotLimits): SnapshotResult {
  if (!workIdShape.test(String(workId))) return { ok: false, reason: "invalid work id" };
  const deadline = Date.now() + limits.timeoutMs;
  const store = path.join(root, snapshotStore);
  const index = path.join(store, `index-${workId}`);
  try {
    const repos: string[] = [];
    const project = readTree(root, root, { fileBytes: limits.fileBytes, deadline, repos });
    const leftOut = gathered(foldersLeftOut(project, { files: limits.files, bytes: limits.totalBytes }, limits));
    if (leftOut.includes("")) return { ok: false, reason: `the files directly in the project folder are over ${limits.totalBytes / 1024 / 1024} MB or ${limits.files} files` };
    const leftOutSet = new Set(leftOut);
    const outside = ({ rel }: ListedFile): boolean => !isUnder(rel, leftOutSet);
    if (!ensureFolder(root, snapshotStore.split(path.sep).join("/"))) return { ok: false, reason: "the state folder is a symlink or not a folder" };
    const git = gitRunner(root, store, index, deadline);
    if (!existsSync(path.join(store, "HEAD"))) git(["init", "--bare", "-q", store]);
    storesRawBytes(store);
    dropStaleLock(index);
    const large = filesIn(project, "large").filter(outside);
    const excluded = [...leftOut, ...repos, ...large.map(({ rel }) => rel)].map((rel) => `:(exclude,literal)${rel}`);
    // On stdin: thousands of names do not fit a command line.
    git(["add", "-A", "--force", "--pathspec-from-file=-", "--pathspec-file-nul"], [".", ...excludes, ...excluded].join("\0"));
    const tree = git(["write-tree"]);
    const at = Date.now();
    const about = asciiJson({ left_out: leftOut, large: large.map(({ rel }) => rel), raw: true });
    const commit = git(["commit-tree", tree, "-F", "-"], `litopencode snapshot ${workId} at ${at}\n\n${about}\n`);
    const [kind, other] = leftOut.length > 0 ? ["partial", "runs"] : ["runs", "partial"];
    const ref = `refs/${kind}/${workId}`;
    git(["update-ref", ref, commit]);
    git(["update-ref", "-d", `refs/${other}/${workId}`]);
    pruneRuns(git, limits.keep, at);
    const kept = filesIn(project).filter(outside);
    const bytes = sizeOf(kept);
    // The folders of the large files are named only when leaving them out made the project fit.
    const largeIn = bytes + sizeOf(large) > limits.totalBytes ? [...new Set(large.map(({ rel }) => (rel.includes("/") ? path.posix.dirname(rel) : "")))].sort().slice(0, maxLeftOut) : [];
    return { ok: true, ref, commit, files: kept.length, bytes, left_out: leftOut, large_in: largeIn, taken_at: new Date(at).toISOString() };
  } catch (error) {
    return { ok: false, reason: failure(error) };
  } finally {
    rmSync(index, { force: true });
  }
}

/**
 * Writes the files of `refs/runs/<workId>` (or its partial ref) back into `root` where they differ;
 * `exact` also takes away files made since that the snapshot does not have (outside its own exclusions
 * and what it left out). Whatever is written over or taken away is first moved to `saved_in`, and the
 * paths are named in `overwritten` / `removed`; a file older than the snapshot stays and is named in
 * `kept_older`. Throws SnapshotError.
 */
export function restoreSnapshot(root: string, workId: string, { exact = false }: { readonly exact?: boolean } = {}): RestoreResult {
  if (!workIdShape.test(String(workId))) throw new SnapshotError("invalid work id");
  const store = path.join(root, snapshotStore);
  if (!existsSync(path.join(store, "HEAD"))) throw new SnapshotError(`no snapshot store in ${root}`);
  const index = path.join(store, `index-restore-${workId}`);
  const git = gitRunner(root, store, index, Date.now() + restoreMs);
  const holds = (name: string): boolean => {
    try {
      return git(["rev-parse", "--verify", "-q", `${name}^{commit}`]) !== "";
    } catch {
      return false;
    }
  };
  const atPath = (rel: string): string => path.join(root, ...rel.split("/"));
  const statOf = (rel: string) => lstatSync(atPath(rel), { throwIfNoEntry: false });
  const savedIn = `${runtimeDirectoryName}/restored-over/${workId}-${Date.now()}`;
  let moved = 0;
  // A rename: the bytes, the mode and the dates stay as they are.
  const setAside = (rel: string): void => {
    if (!ensureFolder(root, savedIn)) throw new SnapshotError("the state folder is a symlink or not a folder");
    const to = path.join(atPath(savedIn), ...rel.split("/"));
    mkdirSync(path.dirname(to), { recursive: true });
    renameSync(atPath(rel), to);
    moved += 1;
  };
  // What stands where a saved file goes: the file itself, or the first thing on the way there that is no folder.
  const inTheWay = (rel: string): string | null => {
    const parts = rel.split("/");
    for (let depth = 1; depth <= parts.length; depth += 1) {
      const here = parts.slice(0, depth).join("/");
      const stats = statOf(here);
      if (stats === undefined) return null;
      if (depth === parts.length || !stats.isDirectory()) return here;
    }
    return null;
  };
  try {
    const ref = [`refs/runs/${workId}`, `refs/partial/${workId}`].find(holds);
    if (ref === undefined) throw new SnapshotError(`no snapshot for ${workId}; the last ${snapshotLimits.keep} runs are kept`);
    const about = recorded(git, ref);
    storesRawBytes(store, about.raw);
    dropStaleLock(index);
    git(["read-tree", ref]);
    // A nested repository an older snapshot recorded (mode 160000) stays as it is, whatever stands there now.
    const entries = git(["ls-files", "-s", "-z"]).split("\0").filter(Boolean).map((line) => ({ nested: line.startsWith("160000 "), name: line.slice(line.indexOf("\t") + 1) }));
    const nested = entries.filter((entry) => entry.nested);
    if (nested.length > 0) git(["update-index", "-z", "--index-info"], nested.map(({ name }) => `0 ${"0".repeat(40)}\t${name}\0`).join(""));
    // A file that did not change is not written again, so its mode and dates stay. Exit 1: some files differ.
    try {
      git(["update-index", "-q", "--refresh"]);
    } catch (error) {
      if ((error as { status?: number }).status !== 1) throw error;
    }
    const names = entries.filter((entry) => !entry.nested).map(({ name }) => name);
    const saved = new Set(names);
    const overwritten: string[] = [];
    for (const rel of git(["diff-files", "--name-only", "-z"]).split("\0")) {
      const there = saved.has(rel) ? inTheWay(rel) : null;
      if (there === null) continue;
      setAside(there);
      overwritten.push(there);
    }
    // Without `-f`: a file that appeared since then is somebody's new work, so it stays and the restore says so.
    git(["checkout-index", "-a"]);
    const removed: string[] = [];
    const older: string[] = [];
    if (exact) {
      const kept = new Set(names.map((rel) => rel.normalize("NFC")));
      // A folder renamed only in case holds the saved files under another spelling.
      const idOf = (rel: string): string | undefined => {
        const stats = statOf(rel);
        return stats === undefined ? undefined : `${stats.dev}:${stats.ino}`;
      };
      const keptIds = new Set(names.map(idOf));
      const large = new Set(about.large);
      const takenAt = Number(/ at (\d+)$/u.exec(git(["show", "-s", "--format=%s", ref]))?.[1] ?? 0);
      for (const { rel } of filesIn(readTree(root, root, { fileBytes: snapshotLimits.fileBytes, skip: new Set(about.left_out) }))) {
        if (kept.has(rel.normalize("NFC")) || keptIds.has(idOf(rel))) continue;
        const stats = statOf(rel);
        if (stats === undefined) continue;
        if (large.has(rel) || stats.birthtimeMs < takenAt) {
          older.push(rel);
          continue;
        }
        setAside(rel);
        removed.push(rel);
      }
      for (const rel of removed) {
        const parts = rel.split("/");
        for (let depth = parts.length - 1; depth > 0; depth -= 1) {
          try {
            rmdirSync(path.join(root, ...parts.slice(0, depth)));
          } catch {
            break;
          }
        }
      }
    }
    return {
      ok: true, work_id: workId, restored: names.length, removed,
      ...(overwritten.length > 0 ? { overwritten } : {}),
      ...(moved > 0 ? { saved_in: savedIn } : {}),
      ...(older.length > 0 ? { kept_older: older } : {}),
      ...(about.left_out.length > 0 ? { left_out: about.left_out } : {})
    };
  } catch (error) {
    const reason = error instanceof SnapshotError ? error.message : failure(error);
    throw new SnapshotError(moved > 0 ? `${reason}; the files moved so far are in ${savedIn}` : reason);
  } finally {
    rmSync(index, { force: true });
  }
}
