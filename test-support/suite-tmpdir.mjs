// Preloaded by `npm test` (node --test --import). A run must leave the system temp dir as it found it (9.160):
// TMPDIR points at one suite folder that is removed when the process exits, so whatever a test, a fixture or a
// process it spawns with this environment makes in the temp dir goes with it. Test files run in child processes
// that inherit LITOPENCODE_TEST_TMPDIR and reuse the runner's folder instead of making their own.
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

if (!process.env.LITOPENCODE_TEST_TMPDIR) {
  const suiteTmp = realpathSync(mkdtempSync(path.join(tmpdir(), "litopencode-suite-")));
  // os.tmpdir() reads TMPDIR on POSIX and TEMP/TMP on Windows.
  process.env.TMPDIR = suiteTmp;
  process.env.TEMP = suiteTmp;
  process.env.TMP = suiteTmp;
  process.env.LITOPENCODE_TEST_TMPDIR = suiteTmp;
  // Never the user's own OpenCode config folder: the plugin takes an install's one-time notice out of it.
  process.env.XDG_CONFIG_HOME = path.join(suiteTmp, "config");
  // The suite never downloads the icon font: install, update and the session start all honour this opt-out.
  // The tests of the font itself pass a fixture archive and clear it for their own run.
  process.env.LITOPENCODE_NO_ICON_FONT = "1";
  // Nor does it ask or change this computer's own Tern, or write a file for the pane it runs in.
  process.env.LITOPENCODE_NO_TERN = "1";
  process.on("exit", () => rmSync(suiteTmp, { recursive: true, force: true }));
}
