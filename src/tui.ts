// LitOpenCode's TUI plugin: a workflow map chip beside the prompt, a mission panel with a vertical
// stage map in the session sidebar, a status card with skill chips along the bottom, the live step,
// toasts for gate events, a short completion moment and an opt-in finish alert. OpenCode loads it from
// the package's `./tui` export through the `plugin` list in tui.json. It only reads state; the server
// plugin owns writes.
import type { TuiPlugin, TuiPluginApi, TuiPluginModule } from "@opencode-ai/plugin/tui";
import { createEffect, createMemo, createSignal } from "solid-js";
import { useTerminalDimensions } from "@opentui/solid";
import { jsx } from "@opentui/solid/jsx-runtime";
import { buildMissionView, lastMission, leadingNotice, missionNotices, type MissionNotice, type MissionView } from "./tui/mission-model.ts";
import { idleMotion, motionTiming, planMotion, sampleMotion, type MotionState } from "./tui/mission-motion.ts";
import { chipBudget, homeLine, promptSideLine, hudLook, missionPanel, nearest256Hex, paletteFromTheme, panelWidth, type LastMission, type Line, type MissionPalette, type PanelRest } from "./tui/mission-text.ts";
import { adhdNudgeText, adhdSuggestDue, createLedgerReader, createWorkReader, earlierWorkWindowMs, hasEarlierWork, messageTimes, missionProjectRoot, wayBackDue, readCardInput, readLatestResearchRun, readMissionInput, readThreadSources, type CardInput, type MissionStateSource } from "./tui/mission-source.ts";
import { chipShimmer, idleChipMotion, planChipMotion, type ChipMotion } from "./tui/mission-skills.ts";
import { bandCard, panelRest, readBandOptions, readNotifyOptions } from "./tui/mission-band.ts";
import { missionCard } from "./tui/mission-card.ts";
import { activeSkillLook, turnGlow, waitingOnYou } from "./tui/mission-looks.ts";
import { rainbowActive, rainbowAllowed, rainbowAt, rainbowShows, rainbowTickMs } from "./tui/mission-rainbow.ts";
import { sceneTickMs, type Scene } from "./tui/mission-sunset.ts";
import { threadLineCount, threadsOf } from "./tui/mission-threads.ts";
import { createPollGate, entryBusy } from "./tui/mission-poll.ts";
import { roundGlyphs } from "./round-glyphs.ts";
import { readAutoloopFigure } from "./goal-autoloop-figure.ts";
import { readPackageMetadata } from "./cli/json.ts";
import { readInstalledVersions, restartVersion } from "./restart-notice.ts";
import { followPane, readPaneChat, type PaneMemory } from "./tern-pane.ts";
import { accentHex, appearanceMode, finishNotice, motionRuns, oneToast, readSavedScreen, screenChanges, screenSnapOf, type ScreenSnap } from "./tui/screen-status.ts";

export const litOpenCodeTuiPluginId = "litopencode";

const homeLineWidth = 69;
const refreshDelayMs = 80;
const ledgerPollMs = 2000;
const toastMs = 4000;
const liveTickMs = 1000;
const restartCheckMs = 10 * 60_000;
const trackedSessionLimit = 4;
const refreshEvents = [
  "message.updated",
  "message.part.updated",
  "todo.updated",
  "session.status",
  "session.idle",
  "session.error",
  "permission.asked",
  "permission.replied",
  "question.asked",
  "question.replied",
  "question.rejected"
] as const;

type SessionEntry = { view: MissionView; card: CardInput; motion: MotionState; chipMotion: ChipMotion; reserve: number; rainbowSeen?: number; lastPromptAt?: number; waiting: boolean; last?: LastMission };

function spanFor(segment: Line[number]): unknown {
  return jsx("span", {
    style: { fg: segment.fg, ...(segment.bg === undefined ? {} : { bg: segment.bg }), ...(segment.bold === true ? { bold: true } : {}) },
    children: segment.text
  });
}

function lineElement(line: Line): unknown {
  return jsx("text", { wrapMode: "none", children: line.length === 0 ? " " : line.map(spanFor) });
}

const tui: TuiPlugin = async (api: TuiPluginApi, options) => {
  const savedScreen = readSavedScreen();
  // A terminal draws no app look, so the look plan claims no theme or motion here; the motion setting governs.
  const motionEnabled = motionRuns(savedScreen.motion, (options as Record<string, unknown> | undefined)?.motion);
  const band = readBandOptions(options);
  const notify = readNotifyOptions(options);
  const readLedger = createLedgerReader();
  const readWork = createWorkReader();
  const gate = createPollGate(ledgerPollMs);
  const sessions = new Map<string, SessionEntry>();
  const snaps = new Map<string, ScreenSnap>();
  const tracked: string[] = [];
  const [revision, setRevision] = createSignal(0);
  const [clock, setClock] = createSignal(Date.now());
  // Only a band whose scene moves reads this one, so its ticks redraw nothing else.
  const [sceneClock, setSceneClock] = createSignal(Date.now());
  let frameTimer: ReturnType<typeof setInterval> | undefined;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let liveTimer: ReturnType<typeof setInterval> | undefined;
  let bandTimer: ReturnType<typeof setInterval> | undefined;
  let bandEvery: number | undefined;
  let steppedAt = 0;
  const suggested = new Set<string>();
  const suggestedDays = new Map<string, string>();
  const colorAllowed = rainbowAllowed(motionEnabled, process.env.NO_COLOR);
  // The version this start loaded; an install newer than it shows `restart to <v>` and one toast.
  const loaded = await readPackageMetadata().catch(() => undefined);
  const [restartTo, setRestartTo] = createSignal<string | undefined>(undefined);
  let restartTimer: ReturnType<typeof setInterval> | undefined;

  async function checkRestart(): Promise<void> {
    if (loaded === undefined) return;
    const target = restartVersion(loaded.version, await readInstalledVersions(loaded.packageRoot).catch(() => []));
    if (target === undefined || target === restartTo()) return;
    if (restartTo() === undefined) {
      api.ui.toast({ variant: "info", title: "🔥 LIT", message: `LitOpenCode ${target} is installed. Restart OpenCode to load it.`, duration: toastMs });
    }
    setRestartTo(target);
  }

  const state = (): MissionStateSource => api.state as unknown as MissionStateSource;
  const palette = (): MissionPalette => {
    const mode = appearanceMode(process.env, savedScreen.appearance) ?? api.theme.mode();
    const accent = savedScreen.accent === undefined ? undefined : accentHex(savedScreen.accent);
    const themed = paletteFromTheme(api.theme.current as unknown as Record<string, unknown>, mode);
    const base = accent === undefined || savedScreen.accent === "cyan" ? themed : { ...themed, accent, info: accent };
    const look = hudLook(process.env, mode);
    const depth = look.palette256 ? { palette256: true, ...(base.panel === undefined ? {} : { panel: nearest256Hex(base.panel) }) } : {};
    return { ...base, ...depth, ...(look.synthwave ? { synthwave: true, round: roundGlyphs() } : {}) };
  };

  // OpenCode keeps the sidebar choice in its KV store under "sidebar" ("auto" or "hide"); a child
  // session never shows the sidebar. Before the store is ready the setting is unknown.
  function sidebarSetting(): string | undefined {
    if (!api.kv.ready) return undefined;
    const value = api.kv.get<unknown>("sidebar", "auto");
    return typeof value === "string" ? value : undefined;
  }

  function isChildSession(sessionID: string): boolean {
    const session = api.state.session.get(sessionID) as { readonly parentID?: string } | undefined;
    return typeof session?.parentID === "string" && session.parentID !== "";
  }

  // lit-adhd plays the rainbow and a working lane without a real total plays a pulse; both step at 4 Hz
  // and only while they are on screen, and neither runs under reduced motion or NO_COLOR.
  function rainbowOn(entry: SessionEntry, now: number): boolean {
    return colorAllowed && rainbowShows(rainbowActive(entry.view, entry.card.chips, entry.card.busy), entry.rainbowSeen, entry.lastPromptAt, now);
  }

  function bandStepping(entry: SessionEntry): boolean {
    if (!colorAllowed) return false;
    if (entry.waiting || rainbowOn(entry, Date.now())) return true;
    return entry.card.threads?.some((row) => row.status === "working" && row.done === undefined) === true;
  }

  // The sunset moves while a turn runs, and with the amber breath and the rewind look; the rest of the time it
  // holds still.
  function sceneMoves(entry: SessionEntry, now: number): boolean {
    return colorAllowed && (entry.card.busy || entry.waiting || rainbowOn(entry, now));
  }

  function sceneFor(entry: SessionEntry, now: number, colors: MissionPalette): Scene | undefined {
    if (colors.synthwave !== true) return undefined;
    return sceneMoves(entry, now) ? { t: sceneClock() / 1000 } : {};
  }

  // One timer for the band: the scene's tick while a turn runs, the slower one for the other looks, none at rest.
  function syncBandTimer(): void {
    const entries = [...sessions.values()];
    const scene = band.enabled && colorAllowed && hudLook(process.env, api.theme.mode()).synthwave && entries.some((entry) => entry.card.busy);
    const every = scene ? sceneTickMs : entries.some(bandStepping) ? rainbowTickMs : undefined;
    if (every === bandEvery) return;
    if (bandTimer !== undefined) clearInterval(bandTimer);
    bandEvery = every;
    bandTimer = every === undefined ? undefined : setInterval(() => {
      const now = Date.now();
      setSceneClock(now);
      // The other looks keep a slower pace (every second scene tick), and get one last tick as they end.
      const stepping = [...sessions.values()].some(bandStepping);
      if (stepping ? now - steppedAt >= rainbowTickMs - sceneTickMs / 4 : steppedAt > 0) {
        steppedAt = stepping ? now : 0;
        setClock(now);
      }
      syncBandTimer();
    }, every);
  }

  function anyMoving(now: number): boolean {
    for (const entry of sessions.values()) if (sampleMotion(entry.motion, now).moving || chipShimmer(entry.chipMotion, now) !== undefined) return true;
    return false;
  }

  // The frame timer runs only while a track is moving; an idle session draws nothing new.
  function ensureFrames(): void {
    if (frameTimer !== undefined || !anyMoving(Date.now())) return;
    frameTimer = setInterval(() => {
      const now = Date.now();
      setClock(now);
      if (!anyMoving(now)) {
        clearInterval(frameTimer);
        frameTimer = undefined;
      }
    }, motionTiming.frameMs);
  }

  // The live step's elapsed time is the only steady change: one tick a second while a tool runs, and
  // no timer at all otherwise.
  function syncLiveTick(): void {
    const running = [...sessions.values()].some((entry) => entry.view.live !== undefined);
    if (running && liveTimer === undefined) liveTimer = setInterval(() => setClock(Date.now()), liveTickMs);
    if (!running && liveTimer !== undefined) {
      clearInterval(liveTimer);
      liveTimer = undefined;
    }
  }

  // The finish alert is off unless tui.json opts in; OpenCode's own attention settings still decide
  // whether a desktop notification or a sound actually plays.
  function alertFinish(notice: MissionNotice, elapsedMinutes: number | undefined, title: string): void {
    const finished = finishNotice({ notify: savedScreen.notify ?? "off", elapsedMs: (elapsedMinutes ?? 0) * 60_000, title });
    if (finished !== undefined) api.ui.toast({ variant: "success", title: "🔥 LIT", message: finished, duration: toastMs });
    if (!notify.enabled) return;
    void api.attention
      .notify({ title: "🔥 LIT complete", message: notice.message, notification: notify.desktop, sound: notify.sound ? { name: "done" } : false })
      .catch(() => undefined);
  }

  // The card keeps the tallest lane count it reached while lanes are live or a turn runs, and drops back to
  // four rows only once everything has settled, so the prompt does not jump between repaints.
  function holdRows(held: number, rows: number, busy: boolean): number {
    if (rows > 0) return Math.max(held, rows);
    return busy ? held : 0;
  }

  // One toast per session, for a fresh root session in a workspace that has earlier work to pick up.
  function suggestAdhd(sessionID: string): void {
    if (suggested.has(sessionID) || isChildSession(sessionID)) return;
    suggested.add(sessionID);
    const source = state();
    const created = (api.state.session.get(sessionID) as { readonly time?: { readonly created?: unknown } } | undefined)?.time?.created;
    const now = Date.now();
    if (source.session.messages(sessionID).length > 0 || typeof created !== "number" || now - created > 2 * 60_000) return;
    const root = missionProjectRoot(source.path);
    if (root === undefined || !hasEarlierWork(root, sessionID, now, earlierWorkWindowMs) || !adhdSuggestDue(suggestedDays, root, now)) return;
    api.ui.toast({ variant: "info", title: "🔥 LIT", message: adhdNudgeText, duration: toastMs });
  }

  function refresh(sessionID: string): void {
    const now = Date.now();
    const source = state();
    const root = missionProjectRoot(source.path);
    const ledger = readLedger(root);
    const work = readWork(root, sessionID);
    const autoloop = root === undefined ? undefined : readAutoloopFigure(root, sessionID, now);
    const next = buildMissionView(readMissionInput(source, sessionID, ledger, now, { work, research: readLatestResearchRun(root), ...(autoloop === undefined ? {} : { autoloop }) }));
    const threads = threadsOf(readThreadSources(source, sessionID, root, now), now);
    const times = messageTimes(source, sessionID);
    const card: CardInput = {
      ...readCardInput(source, sessionID),
      ...(threads === undefined ? {} : { threads }),
      ...(wayBackDue(times.lastAt, now, hasEarlierWork(root, sessionID, now, earlierWorkWindowMs)) ? { earlier: true } : {})
    };
    const entry = sessions.get(sessionID);
    const viewChanged = entry === undefined || JSON.stringify(entry.view) !== JSON.stringify(next);
    const rainbowSeen = rainbowActive(next, card.chips, card.busy) ? now : entry?.rainbowSeen;
    const waiting = waitingOnYou(next, card.busy, { asked: card.asked === true, userSpokeLast: card.userSpokeLast === true, blockedReply: card.blockedReply === true, boundary: work?.boundary === true, waitingReply: card.waitingReply === true });
    const promptMoved = entry?.lastPromptAt !== times.lastPromptAt;
    const last = next.active ? undefined : lastMission(ledger);
    if (!viewChanged && !promptMoved && JSON.stringify(entry.last) === JSON.stringify(last) && JSON.stringify(entry.card) === JSON.stringify(card) && entry.rainbowSeen === rainbowSeen && entry.waiting === waiting) return;
    const snap: ScreenSnap = screenSnapOf(next, threads ?? []);
    const previousSnap = snaps.get(sessionID);
    snaps.set(sessionID, snap);
    if (entry !== undefined) {
      const notices = viewChanged ? missionNotices(entry.view, next) : [];
      const notice = leadingNotice(notices);
      if (notice !== undefined) api.ui.toast({ variant: notice.variant, title: notice.title, message: notice.message, duration: toastMs });
      const finish = notices.find((candidate) => candidate.celebrate === true);
      if (finish !== undefined) alertFinish(finish, next.elapsedMinutes, next.discipline);
      // A lane change alone leaves the view as it was, so this toast is checked on every refresh (F1 X29).
      const changed = oneToast(screenChanges(previousSnap, snap));
      if (changed !== undefined && notice === undefined) api.ui.toast({ variant: "info", title: "🔥 LIT", message: changed, duration: toastMs });
    }
    sessions.set(sessionID, {
      view: next,
      card,
      motion: viewChanged ? planMotion(entry?.view, next, now, entry?.motion ?? idleMotion, motionEnabled) : entry.motion,
      chipMotion: planChipMotion(entry?.card.chips, card.chips, now, entry?.chipMotion ?? idleChipMotion, motionEnabled),
      reserve: holdRows(entry?.reserve ?? 0, threadLineCount(threads), card.busy),
      ...(rainbowSeen === undefined ? {} : { rainbowSeen }),
      ...(times.lastPromptAt === undefined ? {} : { lastPromptAt: times.lastPromptAt }),
      waiting,
      ...(last === undefined ? {} : { last })
    });
    setClock(now);
    setRevision(revision() + 1);
    ensureFrames();
    syncLiveTick();
    syncBandTimer();
  }

  function refreshTracked(): void {
    refreshTimer = undefined;
    const startedAt = Date.now();
    for (const sessionID of tracked) refresh(sessionID);
    gate.record(startedAt, Date.now());
    syncPoll();
  }

  // The tick refreshes at once while a turn, a tool, a waiting prompt, a lane or the rewind look can move the card,
  // and otherwise every 15 s.
  function pollTick(): void {
    const now = Date.now();
    if (gate.due([...sessions.values()].some((entry) => entryBusy(entry, rainbowOn(entry, now))), now)) refreshTracked();
  }

  // Ledger writes from a terminal or another session fire no TUI event, so an active mission re-reads
  // goals.json every two seconds while something moves and every 15 s while it sits idle. Sessions that never used `lit` do not poll.
  function syncPoll(): void {
    const active = [...sessions.values()].some((entry) => entry.view.active || entry.card.threads !== undefined);
    if (active && pollTimer === undefined) pollTimer = setInterval(pollTick, ledgerPollMs);
    if (!active && pollTimer !== undefined) {
      clearInterval(pollTimer);
      pollTimer = undefined;
    }
  }

  function scheduleRefresh(): void {
    gate.noteEvent(Date.now());
    if (refreshTimer === undefined) refreshTimer = setTimeout(refreshTracked, refreshDelayMs);
  }

  function track(sessionID: string): void {
    if (tracked.includes(sessionID)) return;
    tracked.push(sessionID);
    if (tracked.length > trackedSessionLimit) sessions.delete(tracked.shift() ?? "");
    queueMicrotask(() => {
      refresh(sessionID);
      syncPoll();
      suggestAdhd(sessionID);
    });
  }

  // Opening a session loads its messages and parts over HTTP, which fires no bus event. Reading the
  // reactive store here re-runs this effect as they arrive, so a resumed session lights up too and its
  // skill calls come back as chips.
  function watchSession(sessionID: string): void {
    createEffect(() => {
      const source = state();
      for (const message of source.session.messages(sessionID)) void source.part(message.id).length;
      void source.session.todo(sessionID).length;
      void source.session.status(sessionID)?.type;
      scheduleRefresh();
    });
  }

  function sessionView(sessionID: string): () => { readonly view: MissionView; readonly frame: ReturnType<typeof sampleMotion>; readonly working: boolean; readonly rest: PanelRest | undefined } | undefined {
    return () => {
      revision();
      const entry = sessions.get(sessionID);
      if (entry === undefined || !entry.view.active) return undefined;
      return { view: entry.view, frame: sampleMotion(entry.motion, clock()), working: entry.card.busy && !entry.waiting, rest: panelRest(entry.view, entry.card.busy, entry.waiting) };
    };
  }

  // The band shows every session, lit or not, so it reads the entry whether or not the mission is active.
  function cardView(sessionID: string): () => (SessionEntry & { readonly frame: ReturnType<typeof sampleMotion>; readonly now: number }) | undefined {
    return () => {
      revision();
      const entry = sessions.get(sessionID);
      const now = clock();
      return entry === undefined ? undefined : { ...entry, frame: sampleMotion(entry.motion, now), now };
    };
  }

  for (const type of refreshEvents) {
    api.event.on(type as Parameters<TuiPluginApi["event"]["on"]>[0], scheduleRefresh);
  }

  void checkRestart();
  restartTimer = setInterval(() => void checkRestart(), restartCheckMs);

  // The list in Tern's sidebar follows the chat on screen; a child session counts as its parent.
  const paneMemory: PaneMemory = {};
  const leavePane = followPane(() => {
    const route = api.route.current as { readonly name: string; readonly params?: { readonly sessionID?: unknown } };
    const id = route.name === "session" && typeof route.params?.sessionID === "string" ? route.params.sessionID : undefined;
    if (id === undefined) return undefined;
    const sessionID = (api.state.session.get(id) as { readonly parentID?: string } | undefined)?.parentID || id;
    track(sessionID);
    const entry = sessions.get(sessionID);
    return entry === undefined ? undefined : readPaneChat(state(), sessionID, entry, Date.now(), paneMemory);
  });

  api.lifecycle.onDispose(() => {
    leavePane();
    if (restartTimer !== undefined) clearInterval(restartTimer);
    if (frameTimer !== undefined) clearInterval(frameTimer);
    if (refreshTimer !== undefined) clearTimeout(refreshTimer);
    if (pollTimer !== undefined) clearInterval(pollTimer);
    if (liveTimer !== undefined) clearInterval(liveTimer);
    if (bandTimer !== undefined) clearInterval(bandTimer);
    sessions.clear();
  });

  api.slots.register({
    order: 50,
    slots: {
      session_prompt_right(_ctx: unknown, props: { readonly session_id: string }) {
        track(props.session_id);
        watchSession(props.session_id);
        const current = sessionView(props.session_id);
        const dimensions = useTerminalDimensions();
        const visible = createMemo(() => current() !== undefined);
        return () => {
          if (!visible()) return null;
          return jsx("box", {
            flexDirection: "row",
            flexShrink: 0,
            children: () => {
              const snapshot = current();
              if (snapshot === undefined) return null;
              const budget = chipBudget({ width: dimensions().width, sidebar: sidebarSetting(), child: isChildSession(props.session_id) });
              return lineElement(promptSideLine(snapshot.view, snapshot.frame, palette(), budget, loaded?.version, savedScreen.spinner !== "off" && snapshot.working, snapshot.rest !== undefined));
            }
          });
        };
      },
      sidebar_content(_ctx: unknown, props: { readonly session_id: string }) {
        track(props.session_id);
        watchSession(props.session_id);
        const current = sessionView(props.session_id);
        const panel = createMemo(() => {
          const snapshot = current();
          return snapshot === undefined ? undefined : missionPanel(snapshot.view, snapshot.frame, palette(), snapshot.rest);
        });
        const visible = createMemo(() => panel() !== undefined);
        return () => {
          if (!visible()) return null;
          // Props are getters so the border, titles and fill follow each frame without rebuilding the box.
          return jsx("box", {
            border: true,
            borderStyle: "rounded",
            width: panelWidth,
            flexShrink: 0,
            flexDirection: "column",
            paddingLeft: 1,
            paddingRight: 1,
            titleAlignment: "left",
            bottomTitleAlignment: "right",
            get borderColor() { return panel()?.border; },
            get title() { return panel()?.title; },
            get titleColor() { return panel()?.titleColor; },
            get bottomTitle() { return panel()?.bottomTitle ?? ""; },
            get backgroundColor() { return panel()?.background ?? "transparent"; },
            children: () => (panel()?.rows ?? []).map(lineElement)
          });
        };
      }
    }
  });

  // The band: a four-row status card under every session route in app_bottom, idle or working. It
  // follows the session on screen; a child (subagent) session shows its parent's mission as a lane.
  // Home shows no band.
  if (band.enabled) {
    api.slots.register({
      order: 50,
      slots: {
        app_bottom() {
          const dimensions = useTerminalDimensions();
          const target = createMemo(() => {
            const route = api.route.current as { readonly name: string; readonly params?: { readonly sessionID?: unknown } };
            const id = route.name === "session" && typeof route.params?.sessionID === "string" ? route.params.sessionID : undefined;
            if (id === undefined) return undefined;
            const parent = (api.state.session.get(id) as { readonly parentID?: string } | undefined)?.parentID;
            return typeof parent === "string" && parent !== "" ? { sessionID: parent, inLane: true } : { sessionID: id, inLane: false };
          });
          createEffect(() => {
            const place = target();
            if (place === undefined) return;
            track(place.sessionID);
            watchSession(place.sessionID);
          });
          const current = createMemo(() => {
            const place = target();
            const snapshot = place === undefined ? undefined : cardView(place.sessionID)();
            return snapshot === undefined || place === undefined ? undefined : { ...snapshot, inLane: place.inLane };
          });
          const visible = createMemo(() => current() !== undefined);
          return () => {
            if (!visible()) return null;
            return jsx("box", {
              flexDirection: "column",
              flexShrink: 0,
              paddingLeft: 1,
              paddingRight: 1,
              get backgroundColor() { return palette().panel ?? "transparent"; },
              children: () => {
                const snapshot = current();
                if (snapshot === undefined) return null;
                const colors = palette();
                const window = dimensions();
                const width = window.width - 2;
                const scene = sceneFor(snapshot, snapshot.now, colors);
                const shimmer = chipShimmer(snapshot.chipMotion, snapshot.now);
                const lines = missionCard({
                  view: snapshot.view,
                  frame: snapshot.frame,
                  chips: snapshot.card.chips,
                  busy: snapshot.card.busy,
                  motion: motionEnabled,
                  reserve: snapshot.reserve,
                  rows: window.height,
                  ...(snapshot.card.threads === undefined ? {} : { threads: snapshot.card.threads }),
                  ...(snapshot.card.earlier === true ? { earlier: true } : {}),
                  ...(snapshot.waiting ? { turn: { glow: turnGlow(snapshot.now, colorAllowed) } } : {}),
                  ...(rainbowOn(snapshot, snapshot.now) ? { rainbow: rainbowAt(snapshot.now) } : {}),
                  ...(snapshot.card.lanes !== undefined && activeSkillLook(snapshot.view, snapshot.card.chips, snapshot.card.busy) === "review" ? { lanes: snapshot.card.lanes } : {}),
                  ...(shimmer === undefined ? {} : { shimmer }),
                  figures: {
                    contextPercent: snapshot.card.contextPercent,
                    ...(snapshot.card.branch === undefined ? {} : { branch: snapshot.card.branch }),
                    ...(snapshot.card.model === undefined ? {} : { model: snapshot.card.model }),
                    ...(snapshot.card.windowTokens === undefined ? {} : { windowTokens: snapshot.card.windowTokens }),
                    ...(snapshot.card.turn === undefined ? {} : { turn: snapshot.card.turn }),
                    ...(snapshot.card.handoff === undefined ? {} : { handoff: snapshot.card.handoff }),
                    inLane: snapshot.inLane,
                    ...(loaded?.version === undefined ? {} : { version: loaded.version }),
                    ...(restartTo() === undefined ? {} : { restartTo: restartTo() })
                  },
                  ...(snapshot.last === undefined ? {} : { last: snapshot.last }),
                  ...(scene === undefined ? {} : { scene })
                }, colors, width);
                const rows: unknown[] = lines.map(lineElement);
                const card = band.card ? bandCard(snapshot.view, snapshot.frame, colors, width, panelRest(snapshot.view, snapshot.card.busy, snapshot.waiting)) : undefined;
                if (card !== undefined) {
                  rows.push(jsx("box", {
                    border: true,
                    borderStyle: "rounded",
                    borderColor: card.border,
                    title: card.title,
                    titleColor: colors.text,
                    paddingLeft: 1,
                    paddingRight: 1,
                    flexShrink: 0,
                    flexDirection: "column",
                    children: card.rows.map(lineElement)
                  }));
                }
                return rows;
              }
            });
          };
        }
      }
    });
  }

  // After the built-in home tips (order 100): one line about the project's last mission, if any.
  api.slots.register({
    order: 150,
    slots: {
      home_bottom() {
        const dimensions = useTerminalDimensions();
        const line = createMemo(() => {
          revision();
          return homeLine(lastMission(readLedger(missionProjectRoot(state().path))), palette(), Math.min(homeLineWidth, dimensions().width - 10));
        });
        return () => {
          const segments = line();
          return segments.length === 0 ? null : jsx("box", { flexDirection: "row", justifyContent: "center", flexShrink: 0, children: lineElement(segments) });
        };
      }
    }
  });
};

const plugin: TuiPluginModule & { readonly id: string } = {
  id: litOpenCodeTuiPluginId,
  tui
};

export default plugin;
