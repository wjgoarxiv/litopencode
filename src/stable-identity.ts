export type StableStatIdentity = {
  readonly dev: number | bigint;
  readonly ino: number | bigint;
  readonly ctimeMs: number;
  readonly birthtimeMs: number;
};

export function stableStatIdentity(stat: {
  readonly dev: number | bigint;
  readonly ino: number | bigint;
  readonly ctimeMs: number | bigint;
  readonly birthtimeMs: number | bigint;
}): StableStatIdentity {
  return Object.freeze({
    dev: stat.dev,
    ino: stat.ino,
    ctimeMs: Number(stat.ctimeMs),
    birthtimeMs: Number(stat.birthtimeMs)
  });
}

/** One volume? On Windows an older Node (seen: 22.15) reports device 0 from `lstat` but not from `fstat`; 0 decides nothing. */
export function sameDevice(left: number | bigint, right: number | bigint, platform: NodeJS.Platform = process.platform): boolean {
  return left === right || (platform === "win32" && (Number(left) === 0 || Number(right) === 0));
}

export function sameStableStatIdentity(left: StableStatIdentity, right: StableStatIdentity): boolean {
  return sameDevice(left.dev, right.dev) && left.ino === right.ino &&
    left.ctimeMs === right.ctimeMs && left.birthtimeMs === right.birthtimeMs;
}

export function sameStableDirectoryIdentity(left: StableStatIdentity, right: StableStatIdentity): boolean {
  return sameDevice(left.dev, right.dev) && left.ino === right.ino && left.birthtimeMs === right.birthtimeMs;
}
