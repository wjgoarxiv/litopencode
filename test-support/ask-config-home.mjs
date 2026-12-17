// Tests that describe the parking (`ask`) guard pin it in a private config home instead of relying on a default:
// a typed start-work is zero-touch unless `autonomy` says otherwise, so each such test writes
// `{ "autonomy": "ask" }` into the litopencode.json of the XDG config home it already uses.
import fs from "node:fs";
import path from "node:path";

/** Writes `autonomy: ask` into `<xdgHome>/opencode/litopencode.json` and returns `xdgHome`. */
export function pinAsk(xdgHome) {
  fs.mkdirSync(path.join(xdgHome, "opencode"), { recursive: true });
  fs.writeFileSync(path.join(xdgHome, "opencode", "litopencode.json"), `${JSON.stringify({ autonomy: "ask" })}\n`);
  return xdgHome;
}
