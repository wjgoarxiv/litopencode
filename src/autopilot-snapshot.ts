// The zero-touch start-work snapshot: at run start the project's files are recorded in a private bare git
// store, `.litopencode/snapshots.git`, as the commit `refs/runs/<work-id>`, through a private index, so the
// project's own git (its index, refs and hooks) is never touched. `add -A --force` takes ignored files too
// (plans, handoffs, evidence). Left out: `.git`, the state folder, `node_modules`, `.env*`, `*.pem`, `*.key`,
// `id_*` and any file over 5 MB. A project over 500 MB or 50,000 files gets no snapshot. The last five run
// refs are kept. A folder holding its own `.git` is recorded by git as a link, not its files, so it is not
// counted here and `--exact` never removes anything inside it.
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readdirSync, rmSync, rmdirSync } from "node:fs";
import path from "node:path";
import { runtimeDirectoryName } from "./state.ts";

export const snapshotStore = path.join(runtimeDirectoryName, "snapshots.git");
export type SnapshotLimits = { readonly fileBytes: number; readonly totalBytes: number; readonly files: number; readonly keep: number; readonly timeoutMs: number };
export const snapshotLimits: SnapshotLimits = Object.freeze({ fileBytes: 5 * 1024 * 1024, totalBytes: 500 * 1024 * 1024, files: 50_000, keep: 5, timeoutMs: 20_000 });

export type SnapshotResult =
  | { readonly ok: true; readonly ref: string; readonly commit: string; readonly files: number; readonly bytes: number; readonly taken_at: string }
  | { readonly ok: false; readonly reason: string };
export type RestoreResult = { readonly ok: true; readonly work_id: string; readonly restored: number; readonly removed: readonly string[] };

export class SnapshotError extends Error {}

const skippedDirs = new Set([".git", runtimeDirectoryName, "node_modules"]);
const secretName = /^\.env|\.pem$|\.key$|^id_/u;
const excludes = [`:(exclude,glob)${runtimeDirectoryName}/**`, ":(exclude,glob)**/node_modules/**", ":(exclude,glob)**/.env*", ":(exclude,glob)**/*.pem", ":(exclude,glob)**/*.key", ":(exclude,glob)**/id_*"];
const workIdShape = /^[A-Za-z0-9._-]{1,80}$/u;

type Listed = { readonly files: readonly { readonly rel: string; readonly size: number }[]; readonly bytes: number };

/** The files the snapshot policy covers, with sizes; undefined once a limit is passed. Links are not followed. */
function projectFiles(root: string, limits: { readonly files: number; readonly totalBytes: number }): Listed | undefined {
  const files: { rel: string; size: number }[] = [];
  let bytes = 0;
  const walk = (dir: string): boolean => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (skippedDirs.has(entry.name) || existsSync(path.join(full, ".git"))) continue;
        if (!walk(full)) return false;
        continue;
      }
      if (secretName.test(entry.name)) continue;
      const size = entry.isFile() ? lstatSync(full).size : 0;
      files.push({ rel: path.relative(root, full).split(path.sep).join("/"), size });
      bytes += size;
      if (files.length > limits.files || bytes > limits.totalBytes) return false;
    }
    return true;
  };
  return walk(root) ? { files, bytes } : undefined;
}

/** The store's folder, made when absent; a link or a file in its place is refused. */
function prepareStore(store: string): boolean {
  for (const dir of [path.dirname(store), store]) {
    try {
      const stat = lstatSync(dir);
      if (stat.isSymbolicLink() || !stat.isDirectory()) return false;
    } catch {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
  }
  return true;
}

type Git = (args: readonly string[]) => string;

/** `init` takes the store as its argument; every other call names the store and the project as work tree. */
function gitRunner(root: string, store: string, index: string, deadline: number): Git {
  return (args) => {
    const left = deadline - Date.now();
    if (left <= 0) throw new SnapshotError("the snapshot took longer than 20 s");
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
    const scope = args[0] === "init" ? [] : ["--git-dir", store, "--work-tree", root];
    return execFileSync("git", [...scope, "-c", "core.autocrlf=false", "-c", "core.fsmonitor=false", ...args], {
      cwd: root,
      encoding: "utf8",
      timeout: left,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...env, GIT_INDEX_FILE: index, GIT_AUTHOR_NAME: "LitOpenCode", GIT_AUTHOR_EMAIL: "snapshot@litopencode.invalid", GIT_COMMITTER_NAME: "LitOpenCode", GIT_COMMITTER_EMAIL: "snapshot@litopencode.invalid" }
    }).trim();
  };
}

function failure(error: unknown): string {
  const failed = error as { code?: string; signal?: string; stderr?: unknown; message?: string } | null;
  if (failed?.code === "ENOENT") return "git is not installed";
  if (failed?.code === "ETIMEDOUT" || failed?.signal === "SIGTERM") return "the snapshot took longer than 20 s";
  if (error instanceof SnapshotError) return error.message;
  return `git failed: ${String(failed?.stderr || failed?.message || error).trim().split("\n")[0].slice(0, 160)}`;
}

/** Keeps the newest `keep` run refs (by the time in their message) and drops the rest. */
function pruneRuns(git: Git, keep: number): void {
  const listed = git(["for-each-ref", "--format=%(refname) %(contents:subject)", "refs/runs/"]).split("\n").filter(Boolean);
  const runs = listed.map((line) => {
    const [ref, ...subject] = line.split(" ");
    return { ref, at: Number(/at (\d+)/u.exec(subject.join(" "))?.[1] ?? 0) };
  }).sort((a, b) => b.at - a.at);
  for (const { ref } of runs.slice(keep)) git(["update-ref", "-d", ref]);
}

/** Records `root` as `refs/runs/<workId>`. Never throws: a refusal comes back as `{ ok: false, reason }`. */
export function takeSnapshot(root: string, workId: string, limits: SnapshotLimits = snapshotLimits): SnapshotResult {
  if (!workIdShape.test(String(workId))) return { ok: false, reason: "invalid work id" };
  const deadline = Date.now() + limits.timeoutMs;
  const store = path.join(root, snapshotStore);
  const index = path.join(store, `index-${workId}`);
  try {
    const listed = projectFiles(root, limits);
    if (listed === undefined) return { ok: false, reason: `the project is over ${limits.totalBytes / 1024 / 1024} MB or ${limits.files} files` };
    if (!prepareStore(store)) return { ok: false, reason: "the state folder is a symlink or not a folder" };
    const git = gitRunner(root, store, index, deadline);
    if (!existsSync(path.join(store, "HEAD"))) git(["init", "--bare", "-q", store]);
    const large = listed.files.filter(({ size }) => size > limits.fileBytes).map(({ rel }) => `:(exclude,literal)${rel}`);
    git(["add", "-A", "--force", "--", ".", ...excludes, ...large]);
    const tree = git(["write-tree"]);
    const at = Date.now();
    const commit = git(["commit-tree", tree, "-m", `litopencode snapshot ${workId} at ${at}`]);
    const ref = `refs/runs/${workId}`;
    git(["update-ref", ref, commit]);
    pruneRuns(git, limits.keep);
    const kept = listed.files.filter(({ size }) => size <= limits.fileBytes);
    return { ok: true, ref, commit, files: kept.length, bytes: kept.reduce((sum, { size }) => sum + size, 0), taken_at: new Date(at).toISOString() };
  } catch (error) {
    return { ok: false, reason: failure(error) };
  } finally {
    rmSync(index, { force: true });
  }
}

/**
 * Writes the files of `refs/runs/<workId>` back into `root`, leaving newer files alone; `exact` also
 * removes files the snapshot did not have (outside the snapshot's own exclusions). Throws SnapshotError.
 */
export function restoreSnapshot(root: string, workId: string, { exact = false }: { readonly exact?: boolean } = {}): RestoreResult {
  if (!workIdShape.test(String(workId))) throw new SnapshotError("invalid work id");
  const store = path.join(root, snapshotStore);
  if (!existsSync(path.join(store, "HEAD"))) throw new SnapshotError(`no snapshot store in ${root}`);
  const index = path.join(store, `index-restore-${workId}`);
  const git = gitRunner(root, store, index, Date.now() + 10 * snapshotLimits.timeoutMs);
  const ref = `refs/runs/${workId}`;
  try {
    try {
      git(["rev-parse", "--verify", "-q", `${ref}^{commit}`]);
    } catch {
      throw new SnapshotError(`no snapshot for ${workId}; the last ${snapshotLimits.keep} runs are kept`);
    }
    git(["read-tree", ref]);
    git(["checkout-index", "-a", "-f"]);
    const kept = new Set(git(["ls-files", "-z"]).split("\0").filter(Boolean));
    const removed: string[] = [];
    if (exact) {
      const listed = projectFiles(root, { files: Number.POSITIVE_INFINITY, totalBytes: Number.POSITIVE_INFINITY });
      for (const { rel, size } of listed?.files ?? []) {
        if (kept.has(rel) || size > snapshotLimits.fileBytes) continue;
        rmSync(path.join(root, ...rel.split("/")), { force: true });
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
    return { ok: true, work_id: workId, restored: kept.size, removed };
  } catch (error) {
    if (error instanceof SnapshotError) throw error;
    throw new SnapshotError(failure(error));
  } finally {
    rmSync(index, { force: true });
  }
}
