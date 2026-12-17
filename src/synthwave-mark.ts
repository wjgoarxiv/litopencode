// The Synthwave LIT mark. CLI screens (install, doctor, help) draw it in colour; the reply mark and the
// toasts draw its mono B-S rows, never escape codes. Model-visible strings carry no mark at all.
import { MONO_ROWS, PIXEL_ROWS, SHARED_COLOURS } from "./synthwave-data.ts";
import { markColorMode, supportsMarkGlyphs, type MarkColorMode, type MarkTerminal } from "./lit-mark.ts";

export const synthwaveHost = "opencode";
export const synthwaveFallback = `LIT · ${synthwaveHost}`;
/** LitOpenCode chrome: white at the top of each letter through steel and sky to deep navy at the base. */
export const synthwaveChrome = ["#ffffff", "#e5e7eb", "#94a3b8", "#ffffff", "#7dd3fc", "#0f2a44"] as const;
const taglineStops = ["#8be9fd", "#ff2d95", "#ffd23f"] as const;
const edge = "#ffffff";

export type SynthwaveSize = keyof typeof PIXEL_ROWS;
export const synthwaveSizes: readonly { readonly name: SynthwaveSize; readonly minCols: number }[] = [
  { name: "B-L", minCols: 76 },
  { name: "B-M", minCols: 44 },
  { name: "B-S", minCols: 24 }
];

/** How much of the B-S sunset the reply mark and the toasts draw: down to the horizon line, or all of it. */
export type ReplyMarkSize = "horizon" | "whole";
export const replyMarkSize: ReplyMarkSize = "horizon";

/** The mono B-S rows for the reply mark and the toasts, at `size`. */
export function replyMarkRows(size: ReplyMarkSize = replyMarkSize): readonly string[] {
  const rows = MONO_ROWS["B-S"];
  return size === "whole" ? rows : rows.slice(0, rows.findIndex((row) => row.startsWith("━")) + 1);
}

function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
}

/** The LIT brand pill's Tokyo Night stops, cyan through blue and magenta to red. */
export const tokyoPillStops = ["#7dcfff", "#7aa2f7", "#bb9af7", "#f7768e"] as const;

function luminance(hex: string): number {
  const linear = (value: number): number => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = channels(hex).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio between two #rrggbb colours. */
export function contrastRatio(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

function hueOf(hex: string): number {
  const [x, y, z] = channels(hex).map((value) => value / 255);
  const max = Math.max(x, y, z);
  const delta = max - Math.min(x, y, z);
  if (delta === 0) return 0;
  const h = max === x ? ((y - z) / delta) % 6 : max === y ? (z - x) / delta + 2 : (x - y) / delta + 4;
  return (h * 60 + 360) % 360;
}

function fromHsl(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number): number => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return "#" + [f(0), f(8), f(4)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

/**
 * Tone-on-tone ink for a letter on a pill cell: the cell's own hue at saturation 0.95, its lightness stepped down
 * from `start` (0.40 for letters, 0.48 for dots) until it reads at 4.5:1 or better on `bg`.
 */
export function toneInk(bg: string, start = 0.4): string {
  for (let step = 0; step < 40; step += 1) {
    const ink = fromHsl(hueOf(bg), 0.95, start - step * 0.01);
    if (contrastRatio(ink, bg) >= 4.5) return ink;
  }
  return "#000000";
}

/** Piecewise-linear sample of `stops` at `t` in 0..1, as #rrggbb. */
export function sampleStops(stops: readonly string[], t: number): string {
  const spans = stops.length - 1;
  const index = Math.min(spans - 1, Math.max(0, Math.floor(t * spans)));
  const fraction = t * spans - index;
  const from = channels(stops[index]);
  const to = channels(stops[index + 1]);
  return "#" + from.map((value, k) => Math.round(value + (to[k] - value) * fraction).toString(16).padStart(2, "0")).join("");
}

function pixelColour(symbol: string): string | undefined {
  if (symbol === " ") return undefined;
  if (symbol >= "a" && symbol <= "l") return sampleStops(synthwaveChrome, (symbol.charCodeAt(0) - 97) / 11);
  if (symbol === "m") return edge;
  return (SHARED_COLOURS as Record<string, string>)[symbol];
}

/** The xterm 256-colour cube index for #rrggbb: 16 + 36r + 6g + b. */
export function cubeIndex(hex: string): number {
  const [r, g, b] = channels(hex).map((value) => Math.round((value / 255) * 5));
  return 16 + 36 * r + 6 * g + b;
}

type ColourDepth = Exclude<MarkColorMode, "none">;

function sgr(hex: string, layer: "fg" | "bg", depth: ColourDepth): string {
  const base = layer === "fg" ? 38 : 48;
  return depth === "truecolor" ? `${base};2;${channels(hex).join(";")}` : `${base};5;${cubeIndex(hex)}`;
}

function paint(glyph: string, fg: string | undefined, bg: string | undefined, depth: ColourDepth): string {
  const codes = [fg === undefined ? "" : sgr(fg, "fg", depth), bg === undefined ? "" : sgr(bg, "bg", depth)].filter((code) => code !== "");
  return codes.length === 0 ? glyph : `\u001b[${codes.join(";")}m${glyph}\u001b[0m`;
}

/** The largest size that fits `cols`, or undefined below B-S. An unknown width counts as 80. */
export function synthwaveSize(cols: number | undefined): SynthwaveSize | undefined {
  const width = typeof cols === "number" && Number.isFinite(cols) && cols > 0 ? cols : 80;
  return synthwaveSizes.find((size) => width >= size.minCols)?.name;
}

function colourRows(size: SynthwaveSize, depth: ColourDepth): string[] {
  const pixels = PIXEL_ROWS[size];
  const rows: string[] = [];
  for (let y = 0; y < pixels.length; y += 2) {
    let line = "";
    for (let x = 0; x < pixels[y].length; x += 1) {
      const upper = pixelColour(pixels[y][x]);
      const lower = pixelColour(pixels[y + 1]?.[x] ?? " ");
      if (upper === lower) line += upper === undefined ? " " : paint(" ", undefined, upper, depth);
      else if (upper === undefined) line += paint("▄", lower, undefined, depth);
      else line += paint("▀", upper, lower, depth);
    }
    rows.push(line);
  }
  return rows;
}

function tagline(width: number, depth: MarkColorMode): string {
  const pad = " ".repeat(Math.max(0, Math.floor((width - synthwaveFallback.length) / 2)));
  if (depth === "none") return pad + synthwaveFallback;
  const glyphs = [...synthwaveFallback];
  return pad + glyphs.map((glyph, index) => (glyph === " " ? glyph : paint(glyph, sampleStops(taglineStops, index / (glyphs.length - 1)), undefined, depth))).join("");
}

export type SynthwaveOptions = {
  readonly cols?: number;
  readonly depth: MarkColorMode;
  /** False when the terminal cannot draw block glyphs; the mark is then the one fallback line. */
  readonly glyphs?: boolean;
  /** One plain line centred under the tagline, such as the product and version. */
  readonly footer?: string;
};

/**
 * The mark rows for a terminal `cols` wide. `depth` "none" prints the spec's glyph scene; below B-S, or
 * without block glyphs, it is the one line `LIT · opencode`.
 */
export function synthwaveRows({ cols, depth, glyphs = true, footer }: SynthwaveOptions): string[] {
  const size = synthwaveSize(cols);
  const plain = size === undefined || !glyphs;
  const width = plain ? 0 : PIXEL_ROWS[size][0].length;
  const rows = plain ? [synthwaveFallback] : [...(depth === "none" ? MONO_ROWS[size] : colourRows(size, depth)), tagline(width, depth)];
  if (footer !== undefined) rows.push(" ".repeat(Math.max(0, Math.floor((width - footer.length) / 2))) + footer);
  return rows;
}

/**
 * The mark for the current process: its colour depth, glyph support and the width of `stream`.
 * When `stream` is not a TTY (a pipe, an agent's tool call, a CI log) it is only `LIT · opencode` and the
 * footer: the art is for terminals people look at. `terminal.isTTY` overrides the stream's own flag.
 */
export function terminalSynthwave(
  { colour = true, stream = process.stdout, terminal = {}, footer }: {
    readonly colour?: boolean;
    readonly stream?: { readonly columns?: number; readonly isTTY?: boolean };
    readonly terminal?: MarkTerminal;
    readonly footer?: string;
  } = {}
): string[] {
  const env = terminal.env ?? process.env;
  const tty = (terminal.isTTY ?? stream.isTTY) === true;
  const fromEnv = Number.parseInt(env.COLUMNS ?? "", 10);
  const cols = typeof stream.columns === "number" && stream.columns > 0 ? stream.columns : Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : undefined;
  const depth = colour ? markColorMode({ ...terminal, env, isTTY: tty }) : "none";
  return synthwaveRows({ cols, depth, glyphs: tty && supportsMarkGlyphs(env), ...(footer === undefined ? {} : { footer }) });
}
