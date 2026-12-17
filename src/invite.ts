// C05: `lit invite @<github-id>` and the club look. Local-only honour-system record in
// ~/.litopencode/invite.json; never sends anything over the network and never overwrites the first inviter.
import { randomUUID } from "node:crypto";
import fsSync from "node:fs";
import os from "node:os";
import path from "node:path";

export const inviteDiscussionsUrl = "https://github.com/wjgoarxiv/litopencode/discussions";
export const inviteShareLine = "Share with a friend: lit invite @<your-github-id> (or: litopencode invite @<your-github-id>)";

export type InviteStatus = "recorded" | "same" | "kept" | "invalid" | "failed";

export type InviteRecord = {
  readonly schemaVersion: 1;
  readonly inviter: string;
  readonly recordedAt: string;
};

export type InviteResult = {
  readonly status: InviteStatus;
  readonly inviter?: string;
  readonly path?: string;
  readonly message: string;
};

const githubUsernamePattern = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/u;

export function normalizeGithubHandle(raw: string): string | undefined {
  const trimmed = raw.trim();
  const handle = trimmed.startsWith("@") ? trimmed.slice(1) : trimmed;
  if (handle.length === 0 || handle.includes("--")) return undefined;
  return githubUsernamePattern.test(handle) ? handle : undefined;
}

/** Matches a whole-prompt `lit invite @<github-id>` (never a quoted or embedded mention). */
export function parseInvitePrompt(text: string): string | undefined {
  const match = /^\s*lit\s+invite\s+(@?[A-Za-z0-9-]+)\s*$/iu.exec(text);
  if (match === null) return undefined;
  return normalizeGithubHandle(match[1]);
}

export function isBareInvitePrompt(text: string): boolean {
  return /^\s*lit\s+invite\s*$/iu.test(text);
}

function resolveHome(homeDir?: string): string {
  return homeDir ?? process.env.HOME ?? os.homedir();
}

function isSymlink(target: string): boolean {
  try {
    return fsSync.lstatSync(target).isSymbolicLink();
  } catch {
    return false;
  }
}

export function inviteRecordPath(homeDir?: string): string {
  return path.join(resolveHome(homeDir), ".litopencode", "invite.json");
}

export function readInviteRecord(homeDir?: string): InviteRecord | undefined {
  const home = resolveHome(homeDir);
  if (isSymlink(home)) return undefined;
  const dir = path.join(home, ".litopencode");
  if (isSymlink(dir)) return undefined;
  const file = path.join(dir, "invite.json");
  try {
    const st = fsSync.lstatSync(file);
    if (!st.isFile() || st.isSymbolicLink()) return undefined;
    const parsed = JSON.parse(fsSync.readFileSync(file, "utf8")) as Record<string, unknown>;
    if (typeof parsed.inviter !== "string" || typeof parsed.recordedAt !== "string") return undefined;
    const handle = normalizeGithubHandle(parsed.inviter);
    if (handle === undefined) return undefined;
    return { schemaVersion: 1, inviter: handle, recordedAt: parsed.recordedAt };
  } catch {
    return undefined;
  }
}

/** True when an inviter is recorded on this machine and `club` is not explicitly `"off"`. */
export function clubActive(options: { readonly homeDir?: string; readonly clubSetting?: string } = {}): boolean {
  if (options.clubSetting === "off") return false;
  return readInviteRecord(options.homeDir) !== undefined;
}

export function recordInvite(rawHandle: string, options: { readonly homeDir?: string; readonly now?: Date } = {}): InviteResult {
  const handle = normalizeGithubHandle(rawHandle);
  if (handle === undefined) {
    return {
      status: "invalid",
      message: "Invalid GitHub username. Use letters, digits, and single hyphens (1-39 chars), e.g. @alice."
    };
  }
  const home = resolveHome(options.homeDir);
  const dir = path.join(home, ".litopencode");
  const file = path.join(dir, "invite.json");
  try {
    const homeStat = fsSync.lstatSync(home);
    if (homeStat.isSymbolicLink() || !homeStat.isDirectory()) {
      return { status: "failed", path: file, message: "Refused: home folder is a symlink or not a directory." };
    }
    if (isSymlink(dir) || isSymlink(file)) {
      return { status: "failed", path: file, message: "Refused: invite path is a symlink." };
    }
    const existing = readInviteRecord(home);
    if (existing !== undefined) {
      if (existing.inviter.toLowerCase() === handle.toLowerCase()) {
        return {
          status: "same",
          inviter: existing.inviter,
          path: file,
          message: `Already recorded @${existing.inviter} as your inviter. Club look stays active (${inviteDiscussionsUrl}).`
        };
      }
      return {
        status: "kept",
        inviter: existing.inviter,
        path: file,
        message: `Kept existing inviter @${existing.inviter}; the first inviter is not overwritten.`
      };
    }

    fsSync.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const dirStat = fsSync.lstatSync(dir);
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) {
      return { status: "failed", path: file, message: "Refused: invite directory is not a regular directory." };
    }
    const record: InviteRecord = {
      schemaVersion: 1,
      inviter: handle,
      recordedAt: (options.now ?? new Date()).toISOString()
    };
    const temp = path.join(dir, `.invite-${process.pid}-${randomUUID()}.tmp`);
    try {
      fsSync.writeFileSync(temp, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600, flag: "wx" });
      fsSync.renameSync(temp, file);
    } finally {
      fsSync.rmSync(temp, { force: true });
    }
    return {
      status: "recorded",
      inviter: handle,
      path: file,
      message: `Recorded @${handle} locally in ${file}. Club look (gold) is now on (hide with: litopencode config club off). Invites are counted at ${inviteDiscussionsUrl}.`
    };
  } catch (error) {
    return {
      status: "failed",
      path: file,
      message: `Could not record invite: ${error instanceof Error ? error.message : String(error)}`
    };
  }
}
