// Q01 receipt gate and Q02 verify reminder, read at the turn end (session.idle on OpenCode 1, experimental.idle on
// OpenCode 2). A receipt is a run of the project's check that exited 0 after the last code edit of the session,
// taken from the bash tool's own exit status. The edit order is a counter, not a clock, so a check that ran after
// the edit always counts.
//
// receiptGate (setting, default shadow) applies to a session that ran a lit route or owns a start-work run:
//   shadow  - one warning line at the turn end, and a line in .litopencode/receipt-gate/<session>.jsonl;
//   enforce - the turn is continued with one prompt that names the check, at most twice per user prompt; the
//             third turn end says why it stops and holds nothing.
// verifyNudge (setting, default off) applies to any session: after a code edit with no check since (a failing
// check counts as one), one prompt asks for a check; the same edit is never nudged twice.
// A README-only change, a project with no check, and unreadable settings are all silent.
import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "./config.ts";
import { runtimeDirectoryName } from "./state.ts";

export type ReceiptGateMode = "off" | "shadow" | "enforce";
export type VerifyNudgeMode = "on" | "off";
export const receiptGateModes: readonly ReceiptGateMode[] = Object.freeze(["off", "shadow", "enforce"] as const);
export const verifyNudgeModes: readonly VerifyNudgeMode[] = Object.freeze(["on", "off"] as const);
export const defaultReceiptGate: ReceiptGateMode = "shadow";
export const defaultVerifyNudge: VerifyNudgeMode = "off";
const maxHolds = 2;

export type ReceiptGateSettings = { readonly receiptGate: ReceiptGateMode; readonly verifyNudge: VerifyNudgeMode };
export type ReceiptGateDecision =
  | { readonly kind: "none" }
  | { readonly kind: "warn" | "hold" | "stop"; readonly text: string };

const editTools = new Set(["edit", "write", "patch", "multiedit", "apply_patch"]);
const codeFile = /\.(?:[cm]?[jt]sx?|py|rs|go|java|kt|kts|rb|c|cc|cpp|h|hpp|swift|cs|php|sh|scala|lua|ex|exs|dart|vue|svelte)$/iu;
const checkCommand = /(?:^|[;&|]\s*|\s)(?:npm (?:test|run (?:test|check|typecheck|lint)\S*)|pnpm (?:test|run \S+)|yarn (?:test|run \S+)|bun test|node --test|npx (?:vitest|jest|tsc)|vitest|jest|tsc(?: |$)|pytest|python3? -m (?:pytest|unittest)|cargo (?:test|check|clippy)|go (?:test|vet)|make (?:test|check)|mvn test|gradle test|\.\/gradlew test|ruff check|mypy)\b/u;

type SessionState = { editSeq: number; checkSeq: number; passSeq: number; nudgedSeq: number; warnedSeq: number; holds: number; stopped: boolean };

function editedPaths(args: unknown): string[] {
  if (typeof args !== "object" || args === null) return [];
  const record = args as Record<string, unknown>;
  const paths: string[] = [];
  for (const key of ["filePath", "path"]) if (typeof record[key] === "string") paths.push(record[key] as string);
  const patch = typeof record.patchText === "string" ? record.patchText : typeof record.patch === "string" ? record.patch : "";
  for (const match of patch.matchAll(/^(?:\*\*\* (?:Add|Update|Delete) File: |\+\+\+ b\/)(.+)$/gmu)) paths.push(match[1].trim());
  return paths;
}

function exitOf(metadata: unknown): number | undefined {
  if (typeof metadata !== "object" || metadata === null) return undefined;
  const record = metadata as Record<string, unknown>;
  const exit = record.exit ?? record.exitCode;
  return typeof exit === "number" ? exit : undefined;
}

/** The project's own check, or undefined when the project has none the gate can name. */
export function projectCheck(projectRoot: string): string | undefined {
  try {
    const scripts = (JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8")) as { scripts?: Record<string, unknown> }).scripts ?? {};
    if (typeof scripts.test === "string" && !/no test specified/u.test(scripts.test)) return "npm test";
    if (typeof scripts.check === "string") return "npm run check";
  } catch { // no-excuse-ok: catch -- no package.json: try the other project kinds.
  }
  const has = (name: string): boolean => fs.existsSync(path.join(projectRoot, name));
  if (has("pytest.ini") || has("pyproject.toml") || has("setup.cfg")) return "pytest";
  if (has("Cargo.toml")) return "cargo test";
  if (has("go.mod")) return "go test ./...";
  return undefined;
}

export function createReceiptGate(options: {
  readonly projectRoot: string;
  readonly settings: () => Promise<ReceiptGateSettings>;
  /** True when the session ran a lit route or owns a start-work run. */
  readonly disciplined: (sessionID: string) => boolean | Promise<boolean>;
}) {
  const sessions = new Map<string, SessionState>();
  let seq = 0;

  function stateOf(sessionID: string): SessionState {
    let state = sessions.get(sessionID);
    if (state === undefined) {
      state = { editSeq: 0, checkSeq: 0, passSeq: 0, nudgedSeq: 0, warnedSeq: 0, holds: 0, stopped: false };
      sessions.set(sessionID, state);
    }
    return state;
  }

  /** Records a code edit or a check run; `metadata` is the tool result's metadata (bash carries `exit`). */
  function afterTool(sessionID: string, tool: string, args: unknown, metadata: unknown): void {
    if (editTools.has(tool)) {
      if (editedPaths(args).some((file) => codeFile.test(file))) stateOf(sessionID).editSeq = ++seq;
      return;
    }
    if (tool !== "bash" || typeof args !== "object" || args === null) return;
    const command = (args as Record<string, unknown>).command;
    if (typeof command !== "string" || !checkCommand.test(command)) return;
    const state = stateOf(sessionID);
    state.checkSeq = ++seq;
    if (exitOf(metadata) === 0) state.passSeq = seq;
  }

  /** A prompt the user typed: the holds of the last prompt are spent. */
  function userPrompt(sessionID: string): void {
    const state = sessions.get(sessionID);
    if (state === undefined) return;
    state.holds = 0;
    state.stopped = false;
  }

  function log(sessionID: string, entry: Record<string, unknown>): void {
    if (!/^[A-Za-z0-9_-]{1,128}$/u.test(sessionID)) return;
    try {
      const dir = path.join(options.projectRoot, runtimeDirectoryName, "receipt-gate");
      fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(path.join(dir, `${sessionID}.jsonl`), `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
    } catch { // no-excuse-ok: catch -- the log is a record; a failed write never changes the turn end.
    }
  }

  async function turnEnd(sessionID: string): Promise<ReceiptGateDecision> {
    const state = sessions.get(sessionID);
    if (state === undefined || state.editSeq === 0) return { kind: "none" };
    let settings: ReceiptGateSettings;
    let disciplined: boolean;
    try {
      settings = await options.settings();
      disciplined = await options.disciplined(sessionID);
    } catch {
      return { kind: "none" };
    }
    const check = projectCheck(options.projectRoot);
    if (check === undefined) return { kind: "none" };
    if (settings.receiptGate !== "off" && disciplined && state.passSeq < state.editSeq) {
      if (settings.receiptGate === "shadow") {
        if (state.warnedSeq === state.editSeq) return { kind: "none" };
        state.warnedSeq = state.editSeq;
        log(sessionID, { mode: "shadow", check });
        return { kind: "warn", text: `LitOpenCode receipt gate: code changed after the last passing check. Run \`${check}\`.` };
      }
      if (state.stopped) return { kind: "none" };
      if (state.holds >= maxHolds) {
        state.stopped = true;
        log(sessionID, { mode: "enforce", check, outcome: "stopped" });
        return { kind: "stop", text: `LitOpenCode receipt gate: held twice for this prompt and \`${check}\` still has no passing run after the last code change, so the turn ends here. Fix the check, or set litopencode config receiptGate shadow.` };
      }
      state.holds += 1;
      log(sessionID, { mode: "enforce", check, outcome: "held" });
      return { kind: "hold", text: `LitOpenCode receipt gate: code changed after the last passing check. Run \`${check}\`, fix what fails, then finish the turn.` };
    }
    if (settings.verifyNudge === "on" && state.checkSeq < state.editSeq && state.nudgedSeq !== state.editSeq) {
      state.nudgedSeq = state.editSeq;
      return { kind: "hold", text: `LitOpenCode: code changed and no check has run since. Run \`${check}\` before you finish.` };
    }
    return { kind: "none" };
  }

  function forget(sessionID: string): void {
    sessions.delete(sessionID);
  }

  return { afterTool, userPrompt, turnEnd, forget };
}

export type ReceiptGate = ReturnType<typeof createReceiptGate>;

/** The two settings as stored in litopencode.json or the project config; a file that cannot be read throws. */
export async function receiptGateSettings(projectRoot: string): Promise<ReceiptGateSettings> {
  const { config } = await loadConfig(projectRoot);
  return { receiptGate: config.receiptGate ?? defaultReceiptGate, verifyNudge: config.verifyNudge ?? defaultVerifyNudge };
}
