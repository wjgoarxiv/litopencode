// The pace of the mission card's refresh tick, shared by the OpenCode 1 and OpenCode 2 TUI plugins. Host events
// refresh at once and never go through here. The two-second tick refreshes every time only while something can move
// without an event (a turn, a tool, a waiting prompt, a lane, the lit-adhd look, or the moments after an event); a
// quiet session refreshes once per idleMs. After a slow refresh the next one waits slowFactor times as long, up to
// maxMs, because on a slow filesystem (WSL `/mnt/c`) the reads alone used to fill every tick.
export const idleMs = 15_000;
export const maxMs = 30_000;
export const slowFactor = 4;
// The grace after a host event: a server hook may write its state after the event's own refresh read it.
export const eventGraceMs = 10_000;

export type PollGate = {
  /** A host event arrived at `now`. */
  readonly noteEvent: (now: number) => void;
  /** Whether the tick at `now` should refresh, given whether anything can move on its own. */
  readonly due: (busy: boolean, now: number) => boolean;
  /** A refresh ran from `startedAt` to `endedAt`; every refresh is recorded, tick or event. */
  readonly record: (startedAt: number, endedAt: number) => void;
};

export function createPollGate(tickMs: number): PollGate {
  let refreshedAt = Number.NEGATIVE_INFINITY;
  let cost = 0;
  let eventAt = Number.NEGATIVE_INFINITY;
  return {
    noteEvent(now) {
      eventAt = now;
    },
    due(busy, now) {
      const quiet = !busy && now - eventAt >= eventGraceMs;
      const wait = Math.min(maxMs, Math.max(quiet ? idleMs : tickMs, slowFactor * cost));
      // A tick may land a little early on the host's timer; a quarter tick of slack keeps the busy rate at every tick.
      return now - refreshedAt >= wait - tickMs / 4;
    },
    record(startedAt, endedAt) {
      refreshedAt = startedAt;
      cost = Math.max(0, endedAt - startedAt);
    }
  };
}

/** The parts of a tracked session that say it can change without an event. */
export type PollEntry = {
  readonly view: { readonly live?: unknown };
  readonly card: { readonly busy: boolean; readonly threads?: readonly unknown[] };
  readonly waiting: boolean;
};

export function entryBusy(entry: PollEntry, rainbow: boolean): boolean {
  return entry.card.busy || entry.waiting || entry.view.live !== undefined || entry.card.threads !== undefined || rainbow;
}
