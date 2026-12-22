// When a state lock may be taken over. A holder that died before it wrote its owner record leaves an ownerless
// lock, and a pid can come back as another live process (common on WSL), so liveness alone can keep a lock
// forever. No state update holds a lock for ten minutes, so a lock older than that is stale whatever its pid.

import fs from "node:fs/promises";

/** The hard ceiling: a lock older than this is stale even when its recorded pid is alive. */
export const lockCeilingMs = 10 * 60_000;

/**
 * A lock folder with no owner record yet may belong to a creator that has not written it: it is judged only
 * once it is this old, whatever stale window the caller passed.
 */
export const ownerlessGraceMs = 5_000;

/** Whether the process still exists. EPERM means it exists under another user. */
export function processIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return !(error instanceof Error && "code" in error && error.code === "ESRCH");
  }
}

/**
 * Whether a lock `ageMs` old may be taken over. `pid` is its recorded holder, or undefined when there is no
 * readable owner record. Inside the stale window a lock always waits (an ownerless one also through the
 * grace); past it, one with no owner or a dead owner is stale; past the ceiling every lock is.
 */
export function lockIsStale(ageMs: number, staleMs: number, pid: number | undefined): boolean {
  if (ageMs > lockCeilingMs) return true;
  if (pid === undefined) return ageMs > Math.max(staleMs, ownerlessGraceMs);
  if (ageMs <= staleMs) return false;
  return !processIsAlive(pid);
}

/** A takeover takes a moment; a claim older than this was left by a caller that died during one. */
const takeoverStaleMs = 10_000;

/**
 * Removes the lock folder that was judged stale when `judged` was read. Another caller may have taken it over since,
 * and a new holder's lock may stand at the same path. So one caller at a time holds the claim beside the lock, and
 * under it only the folder that was judged, and that nobody wrote to since, is removed. A caller that finds the claim
 * taken returns, and judges the lock again on its next pass.
 */
export async function removeStaleLock(lockDir: string, judged: { readonly ino: number; readonly mtimeMs: number }): Promise<void> {
  const claim = `${lockDir}.takeover`;
  try {
    await fs.writeFile(claim, `${process.pid}\n`, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
    const held = await fs.lstat(claim).catch(() => undefined);
    if (held !== undefined && Date.now() - held.mtimeMs > takeoverStaleMs) await fs.rm(claim, { force: true });
    else await new Promise((resolve) => setTimeout(resolve, 5));
    return;
  }
  try {
    const current = await fs.lstat(lockDir).catch(() => undefined);
    if (current?.ino === judged.ino && current.mtimeMs === judged.mtimeMs) await fs.rm(lockDir, { recursive: true, force: true });
  } finally {
    await fs.rm(claim, { force: true });
  }
}

/** `(held by pid 123, age 42s)` or `(no owner record, age 42s)`, for a timeout message. */
export function lockHolder(pid: number | undefined, ageMs: number): string {
  const seconds = Math.max(0, Math.round(ageMs / 1000));
  return pid === undefined ? `(no owner record, age ${seconds}s)` : `(held by pid ${pid}, age ${seconds}s)`;
}
