// Q03 interface-probe gate. A lit turn (not a start-work run: its plan rows name the probe) that edits a file a
// browser renders as the interface does not end until a browser probe ran cleanly after the last such edit, or the
// reply carries one `Interface limitation: <why>` line. The probe scripts left LitOpenCode with the moved
// frontend-ui-ux skill, so a clean probe is any browser-probe command (Playwright, agent-browser, Puppeteer,
// Lighthouse, pa11y, axe, Cypress, headless Chrome) that exited 0 with no BLOCKED line in its output.
// Armed per prompt, at most 2 holds per turn, then the turn ends with a warning naming the failed probe.
// A folder name alone never makes a file an interface file, so a backend change under app/ is never held.

export type InterfaceProbeDecision = { readonly kind: "none" } | { readonly kind: "hold" | "warn"; readonly text: string };

const editTools = new Set(["edit", "write", "patch", "multiedit", "apply_patch"]);
const interfaceFile = /\.(?:html?|css|scss|sass|less|jsx|tsx|vue|svelte|astro)$/iu;
const probeCommand = /(?:^|[\s;&|/])(?:playwright|agent-browser|puppeteer|lighthouse|pa11y|axe|cypress run|(?:google-chrome|chromium|chrome)\S* --headless)\b/u;
const limitationLine = /^Interface limitation: (.+)$/mu;
const maxHolds = 2;

type State = { editSeq: number; probeSeq: number; failed: boolean; limitation?: string; holds: number; spent: boolean };

function pathsOf(args: unknown): string[] {
  if (typeof args !== "object" || args === null) return [];
  const record = args as Record<string, unknown>;
  const paths: string[] = [];
  for (const key of ["filePath", "path"]) if (typeof record[key] === "string") paths.push(record[key] as string);
  const patch = typeof record.patchText === "string" ? record.patchText : typeof record.patch === "string" ? record.patch : "";
  for (const match of patch.matchAll(/^(?:\*\*\* (?:Add|Update) File: |\+\+\+ b\/)(.+)$/gmu)) paths.push(match[1].trim());
  return paths;
}

export function createInterfaceProbeGate(options: { readonly disciplined: (sessionID: string) => boolean | Promise<boolean> }) {
  const sessions = new Map<string, State>();
  let seq = 0;

  function userPrompt(sessionID: string): void {
    sessions.set(sessionID, { editSeq: 0, probeSeq: 0, failed: false, holds: 0, spent: false });
  }

  function afterTool(sessionID: string, tool: string, args: unknown, metadata: unknown, output: string): void {
    const state = sessions.get(sessionID);
    if (state === undefined) return;
    if (editTools.has(tool)) {
      if (pathsOf(args).some((file) => interfaceFile.test(file))) state.editSeq = ++seq;
      return;
    }
    const command = typeof args === "object" && args !== null ? (args as Record<string, unknown>).command : undefined;
    if (tool !== "bash" || typeof command !== "string" || !probeCommand.test(command)) return;
    const exit = typeof metadata === "object" && metadata !== null ? (metadata as Record<string, unknown>).exit ?? (metadata as Record<string, unknown>).exitCode : undefined;
    const clean = exit === 0 && output.trim() !== "" && !/\bBLOCKED\b/u.test(output);
    if (clean) state.probeSeq = ++seq;
    state.failed = !clean;
  }

  /** The reply text of the turn; the last one wins. */
  function text(sessionID: string, reply: string): void {
    const state = sessions.get(sessionID);
    if (state === undefined) return;
    const match = limitationLine.exec(reply);
    if (match !== null) state.limitation = match[1].trim();
  }

  async function turnEnd(sessionID: string): Promise<InterfaceProbeDecision> {
    const state = sessions.get(sessionID);
    if (state === undefined || state.spent || state.editSeq === 0 || state.probeSeq > state.editSeq) return { kind: "none" };
    let disciplined: boolean;
    try {
      disciplined = await options.disciplined(sessionID);
    } catch {
      return { kind: "none" };
    }
    if (!disciplined) return { kind: "none" };
    if (state.limitation !== undefined) {
      state.spent = true;
      return { kind: "warn", text: `LitOpenCode interface probe: not run after the last interface edit. Interface limitation: ${state.limitation}` };
    }
    if (state.holds >= maxHolds) {
      state.spent = true;
      return { kind: "warn", text: `LitOpenCode interface probe: held twice and still no clean probe after the last interface edit (ui probe: ${state.failed ? "failed" : "not run"}); the turn ends here.` };
    }
    state.holds += 1;
    return {
      kind: "hold",
      text: "LitOpenCode: this turn changed the user-facing interface and no interface probe ran cleanly since. Run a browser probe of the changed screen (for example Playwright or agent-browser), or, if none can run here, end your reply with one line `Interface limitation: <why>`."
    };
  }

  function forget(sessionID: string): void {
    sessions.delete(sessionID);
  }

  return { userPrompt, afterTool, text, turnEnd, forget };
}

export type InterfaceProbeGate = ReturnType<typeof createInterfaceProbeGate>;
