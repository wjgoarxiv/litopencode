// The `HUD:` line of doctor: which form of the status card this terminal gets and, when it is not the full one, why
// and the one thing to change. The card itself carries no explanation, so this line is where a user finds out.
import { cardMinimum, fullCardMinimum } from "../tui/mission-card.ts";
import { colorDepth, paintStatus } from "../tui/screen-status.ts";
import { hudLook, lightAppearance } from "../tui/mission-text.ts";

type Env = Readonly<Record<string, string | undefined>>;

/** The card is drawn two columns narrower than the window. */
const windowMargin = 2;
export const cardWindow = cardMinimum + windowMargin;
export const fullCardWindow = fullCardMinimum + windowMargin;

export function hudLine({ env, stream }: { readonly env: Env; readonly stream?: { readonly isTTY?: boolean; readonly columns?: number } }): string {
  const plain = (why: string): string => `HUD: plain card (${why})`;
  // An agent's shell says nothing about the user's window, so only a real terminal is judged.
  if (stream?.isTTY !== true) return `HUD: full card needs a dark 256-colour or truecolor window of ${fullCardWindow}+ columns; plain from ${cardWindow}`;
  const columns = stream.columns;
  const narrow = typeof columns === "number" ? columns : undefined;
  if (narrow !== undefined && narrow < cardWindow) return `HUD: one line (window is ${narrow} columns; the card needs ${cardWindow})`;
  // The theme's mode is the TUI's own light-or-dark answer; a shell can only read the terminal's background hint.
  const look = hudLook(env, lightAppearance(env) ? "light" : "dark");
  const text = look.plain !== undefined
    ? plain(look.plain)
    : narrow !== undefined && narrow < fullCardWindow
      ? plain(`window is ${narrow} columns; the full card needs ${fullCardWindow}`)
      : `HUD: full card (${look.palette256 ? "256 colours" : "truecolor"})`;
  const depth = colorDepth(env);
  if (env.LITOPENCODE_HUD_COLOR_DEPTH === undefined && env.NO_COLOR === undefined && !/^dumb$/iu.test(env.TERM ?? "")) return text;
  return paintStatus(text, depth);
}

/** OpenCode 2 claims the card in its `app` slot; nothing in the plugin can see whether a build draws that slot. */
export const hudOpenCode2Note = "OpenCode 2: the card is claimed in slot `app` on session screens only (option band:false turns it off); a build that does not draw that slot shows no card and no message, while the chip, panel and home line use other slots. The prompt footer line draws nothing below about 70 columns, where the host row has no room. OpenCode 2.2.5 showed no card in its own capture.";
