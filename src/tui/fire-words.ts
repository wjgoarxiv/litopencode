// The words our own prompt line shows while the agent works and no tool runs. They are drawn only; no model reads them.
export const fireWords = Object.freeze([
  "kindling", "smouldering", "glowing", "sparking", "stoking", "flaring", "forging", "crackling",
  "blazing", "smelting", "simmering", "tempering", "igniting", "burning"
] as const);

const wordMs = 10_000;

/** The word for this moment among those that fit `room` cells, as wide as the longest of them so no column moves; "" when none fits. */
export function fireWord(now: number, room: number): string {
  const fits = fireWords.filter((word) => word.length <= room);
  if (fits.length === 0) return "";
  return fits[Math.floor(now / wordMs) % fits.length].padEnd(Math.max(...fits.map((word) => word.length)));
}
