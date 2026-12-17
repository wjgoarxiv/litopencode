// C08: output mark setting (`mark`: on | meta | off) stored in litopencode.json so file-making
// extensions and engines honour one user choice. Separate from src/lit-mark.ts (terminal banner).
import fsSync from "node:fs";
import { defaultOpenCodeConfigRoot, litOpenCodeConfigFileForOpenCodeRoot } from "./state.ts";

export const outputMarkModes = Object.freeze(["on", "meta", "off"] as const);
export type OutputMarkMode = (typeof outputMarkModes)[number];
export const defaultOutputMarkMode: OutputMarkMode = "on";

export function isOutputMarkMode(value: unknown): value is OutputMarkMode {
  return value === "on" || value === "meta" || value === "off";
}

/** Reads `mark` from LITOPENCODE_MARK / LITFAMILY_MARK, else litopencode.json, else `"on"`. */
export function readOutputMark(root: string = defaultOpenCodeConfigRoot(), env: NodeJS.ProcessEnv = process.env): OutputMarkMode {
  const fromEnv = (env.LITOPENCODE_MARK ?? env.LITFAMILY_MARK ?? "").trim().toLowerCase();
  if (isOutputMarkMode(fromEnv)) return fromEnv;
  try {
    const raw = fsSync.readFileSync(litOpenCodeConfigFileForOpenCodeRoot(root), "utf8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (isOutputMarkMode(parsed.mark)) return parsed.mark;
  } catch {
    // Missing or unreadable config falls back to the default without throwing.
  }
  return defaultOutputMarkMode;
}

export function outputMarkFlags(mode: OutputMarkMode): { readonly visible: boolean; readonly metadata: boolean } {
  return { visible: mode === "on", metadata: mode === "on" || mode === "meta" };
}

// LITCLAUDE_MARK is the variable the file-making extension engines read (their mark helper), so it is set too.
export function outputMarkEnv(mode: OutputMarkMode): { readonly LITOPENCODE_MARK: OutputMarkMode; readonly LITFAMILY_MARK: OutputMarkMode; readonly LITCLAUDE_MARK: OutputMarkMode } {
  return { LITOPENCODE_MARK: mode, LITFAMILY_MARK: mode, LITCLAUDE_MARK: mode };
}

/** F1 C08: the `shell.env` hook puts the stored mark into every shell the session runs, read fresh on each call. */
export function createOutputMarkShellEnvHook(root: () => string = defaultOpenCodeConfigRoot) {
  return async (_input: { readonly cwd: string }, output: { env: Record<string, string> }): Promise<void> => {
    Object.assign(output.env, outputMarkEnv(readOutputMark(root())));
  };
}

/**
 * F1 C08 on OpenCode 2, which has no `shell.env` hook: the model gets the variable to put on an engine command.
 * The default `on` is what the engines do anyway, so it adds no always-on text.
 */
export function outputMarkNote(mode: OutputMarkMode): string | undefined {
  if (mode === defaultOutputMarkMode) return undefined;
  return `Extension mark setting: ${mode}. Start every LitFamily extension engine command (decks, documents, sheets, figures, covers) with \`LITCLAUDE_MARK=${mode}\` in that command; never edit another product's config for it.`;
}
