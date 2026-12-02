import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createPollGate, entryBusy, eventGraceMs, idleMs, maxMs } from "../src/tui/mission-poll.ts";
import { setupLitOpenCodeTui } from "../src/v2/tui.ts";

// The mission card's two-second tick refreshes every time only while something can move without an event; a quiet
// session refreshes once per 15 s, and a slow refresh stretches the wait. Host events still refresh at once.
const tick = 2000;

test("the gate: a quiet session waits idleMs, a busy one every tick, and the grace after an event keeps the busy rate", () => {
  const gate = createPollGate(tick);
  assert.equal(gate.due(false, 1_000_000), true, "the first tick always refreshes");
  gate.record(1_000_000, 1_000_000);
  assert.equal(gate.due(true, 1_000_000 + tick), true);
  assert.equal(gate.due(false, 1_000_000 + tick), false);
  assert.equal(gate.due(false, 1_000_000 + 7 * tick), false);
  assert.equal(gate.due(false, 1_000_000 + idleMs), true);
  gate.noteEvent(1_000_000 + 5_000);
  assert.equal(gate.due(false, 1_000_000 + 5_000 + tick), true, "just after an event the card still follows every tick");
  gate.record(1_000_000 + 5_000 + tick, 1_000_000 + 5_000 + tick);
  assert.equal(gate.due(false, 1_000_000 + 5_000 + eventGraceMs + 1_000), false, "past the grace it is quiet again");
});

test("the gate: a slow refresh makes the next wait four times its cost, capped", () => {
  const gate = createPollGate(tick);
  gate.record(0, 1_000);
  assert.equal(gate.due(true, 3_000), false, "4 x 1 s is longer than the 2 s tick");
  assert.equal(gate.due(true, 3_500), true);
  gate.record(0, 10_000);
  assert.equal(gate.due(true, 30_000 - tick / 4 - 1), false);
  assert.equal(gate.due(true, maxMs), true, "the wait never passes maxMs");
});

test("an entry is busy for a turn, a tool, a waiting prompt, a lane or the rewind look, and idle otherwise", () => {
  const base = { view: {}, card: { busy: false }, waiting: false };
  assert.equal(entryBusy(base, false), false);
  assert.equal(entryBusy({ ...base, card: { busy: true } }, false), true);
  assert.equal(entryBusy({ ...base, waiting: true }, false), true);
  assert.equal(entryBusy({ ...base, view: { live: { tool: "bash" } } }, false), true);
  assert.equal(entryBusy({ ...base, card: { busy: false, threads: [{}] } }, false), true);
  assert.equal(entryBusy(base, true), true);
});

const root = path.resolve(import.meta.dirname, "..");
test("both TUI plugins arm the poll through the gate and stamp host events", () => {
  for (const file of ["src/tui.ts", "src/v2/tui.ts"]) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.match(source, /setInterval\(pollTick, ledgerPollMs\)/u, file);
    assert.doesNotMatch(source, /setInterval\(refreshTracked, ledgerPollMs\)/u, file);
    assert.match(source, /gate\.noteEvent\(/u, file);
    assert.match(source, /gate\.record\(/u, file);
  }
});

// The OpenCode 2 host, with a stand-in runtime, recorded intervals and a clock the test moves.
async function host(run) {
  const real = { set: globalThis.setInterval, clear: globalThis.clearInterval, now: Date.now };
  const timers = new Map();
  let ids = 0;
  let skew = 0;
  globalThis.setInterval = (fn, ms) => { ids += 1; timers.set(ids, { fn, ms }); return ids; };
  globalThis.clearInterval = (id) => timers.delete(id);
  Date.now = () => real.now() + skew;
  const state = { status: "idle" };
  const listeners = [];
  const claims = [];
  const project = fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-idle-poll-"));
  const messages = [{ id: "m1", type: "user", text: "lit fix it", time: { created: Date.now() }, metadata: { litopencode: { mode: "lit-task", trigger: "lit", source: "prompt" } } }];
  let reads = 0;
  const context = {
    options: {},
    location: { directory: project },
    themeMode: "dark",
    theme: {},
    ui: { slot: (claim) => { claims.push(claim); return () => undefined; }, toast: { show: () => undefined }, router: { current: () => ({ type: "session", sessionID: "s1" }) } },
    storage: { store: () => [{ motion: true }, async () => undefined] },
    data: {
      listen: (handler) => { listeners.push(handler); return () => undefined; },
      session: { get: (id) => ({ id, time: { created: 0 } }), status: () => state.status, message: { list: () => { reads += 1; return messages; } }, permission: { list: () => [] }, form: { list: () => [] } },
      location: { default: () => ({ directory: project }), vcs: { info: () => undefined }, model: { list: () => [] } }
    }
  };
  const runtime = {
    jsx: (type, props) => ({ type, props }),
    createRoot: (fn) => fn(() => undefined),
    createEffect: (fn) => fn(),
    createSignal(value) { let current = value; return [() => current, (next) => (current = next)]; },
    useTerminalDimensions: () => () => ({ width: 140, height: 40 })
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 150));
  try {
    const cleanup = await setupLitOpenCodeTui(context, runtime);
    claims.find((claim) => claim.append === "app")?.render({})();
    await settle();
    const poll = () => [...timers.values()].find((timer) => timer.ms === tick);
    await run({
      poll,
      advance: (ms) => { skew += ms; },
      readsDuring: (fn) => { const before = reads; fn(); return reads - before; },
      setStatus: async (next) => { state.status = next; },
      emit: async () => { listeners.forEach((handler) => handler({ details: { type: "session.status" } })); await settle(); }
    });
    await cleanup();
  } finally {
    globalThis.setInterval = real.set;
    globalThis.clearInterval = real.clear;
    Date.now = real.now;
    fs.rmSync(project, { recursive: true, force: true });
  }
}

test("an idle lit session reads its state once per 15 s, not every 2 s, and a turn or an event brings back the 2 s pace", async () => {
  await host(async ({ poll, advance, readsDuring, setStatus, emit }) => {
    assert.ok(poll(), "a lit mission arms the 2 s tick");
    advance(60_000);
    assert.ok(readsDuring(() => poll().fn()) > 0, "the first quiet tick reads");
    for (let index = 0; index < 6; index += 1) {
      advance(tick);
      assert.equal(readsDuring(() => poll().fn()), 0, `idle tick ${index + 2} reads nothing`);
    }
    advance(idleMs);
    assert.ok(readsDuring(() => poll().fn()) > 0, "after 15 s the quiet session reads again");
    await setStatus("running");
    await emit();
    for (let index = 0; index < 3; index += 1) {
      advance(tick);
      assert.ok(readsDuring(() => poll().fn()) > 0, `busy tick ${index + 1} reads`);
    }
    await setStatus("idle");
    await emit();
    advance(eventGraceMs + 1_000);
    assert.equal(readsDuring(() => poll().fn()), 0, "quiet again once the grace has passed");
    await emit();
    advance(tick);
    assert.ok(readsDuring(() => poll().fn()) > 0, "within the grace after an event the tick reads");
  });
});
