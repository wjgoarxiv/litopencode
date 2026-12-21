// The font at session start. When no icon font is here, a session start hands one detached `icon-font add` to a child
// and goes on: it never waits for the network, a download or the child. The child has a 60 s clock, and a throttle file
// in the state folder keeps it to one start a day, so a failed or offline download is not tried at every session.
import { spawn as nodeSpawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ensurePrivateStateRoot } from "./auto-update.ts";
import { iconFontOptedOut, iconFontPins, planIconFont } from "./icon-font.ts";
import { readPackageMetadata } from "./json.ts";

const throttleName = "icon-font-check.json";
const dayMs = 24 * 60 * 60 * 1000;

type Env = Readonly<Record<string, string | undefined>>;
type Child = { unref(): void; on(event: "error", listener: () => void): unknown };
type Launch = (file: string, args: readonly string[], options: { readonly detached: true; readonly stdio: "ignore"; readonly timeout: number; readonly windowsHide: true; readonly env: NodeJS.ProcessEnv }) => Child;

export type FontStart = "started" | "throttled" | "present" | "unsupported" | "disabled" | "failed";
export type FontStartInput = {
  readonly homeDir?: string;
  readonly env?: Env;
  readonly platform?: NodeJS.Platform;
  /** The CLI file the child runs; the package's own `bin/litopencode.cjs` when not given. */
  readonly entry?: string;
  readonly hasFont?: () => boolean;
  readonly now?: () => number;
  readonly launch?: Launch;
};

async function startedLessThanADayAgo(file: string, now: number): Promise<boolean> {
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile()) return false;
    const parsed: unknown = JSON.parse(await fs.readFile(file, "utf8"));
    const at = typeof parsed === "object" && parsed !== null ? (parsed as { readonly at?: unknown }).at : undefined;
    return typeof at === "number" && now - at < dayMs && now - at >= 0;
  } catch {
    return false;
  }
}

/** What a plugin start calls: the font step runs on its own and nothing in it can reach the session. */
export function startFontInBackground(run: () => Promise<unknown> = fontAtSessionStart): void {
  void Promise.resolve().then(run).catch(() => undefined);
}

/** Starts the font install in a detached child when this machine has no icon font and none was started in a day. */
export async function fontAtSessionStart(input: FontStartInput = {}): Promise<FontStart> {
  const env = input.env ?? process.env;
  const platform = input.platform ?? process.platform;
  if (iconFontOptedOut(env)) return "disabled";
  if (platform === "win32") return "unsupported";
  try {
    const homeDir = input.homeDir ?? os.homedir();
    const now = (input.now ?? Date.now)();
    const state = await ensurePrivateStateRoot(homeDir);
    const throttle = path.join(state, throttleName);
    if (await startedLessThanADayAgo(throttle, now)) return "throttled";
    if ((input.hasFont ?? (() => planIconFont({ env, platform, homeDir }).state === "present"))()) return "present";
    // The day is spent before the child starts: a child that fails is not started again at the next session.
    const staging = `${throttle}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(staging, JSON.stringify({ at: now }) + "\n", { flag: "wx", mode: 0o600 });
      await fs.rename(staging, throttle);
    } finally {
      await fs.rm(staging, { force: true });
    }
    const entry = input.entry ?? path.join((await readPackageMetadata()).packageRoot, "bin", "litopencode.cjs");
    const child = (input.launch ?? (nodeSpawn as unknown as Launch))(process.execPath, [entry, "icon-font", "add"], {
      detached: true,
      stdio: "ignore",
      timeout: iconFontPins.timeoutMs,
      windowsHide: true,
      env: { ...env, NO_UPDATE_NOTIFIER: "1" }
    });
    child.on("error", () => undefined);
    child.unref();
    return "started";
  } catch {
    return "failed";
  }
}
