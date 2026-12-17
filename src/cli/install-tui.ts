import { cardsTerminal, createInstallCards, type CardTerminal } from "./install-cards.ts";
import type { GlyphChoice } from "../round-glyphs.ts";
import type { InstallProgress, InstallStageLabel } from "./types.ts";
import { markColorMode } from "../lit-mark.ts";
import { cubeIndex, terminalSynthwave } from "../synthwave-mark.ts";

const reset = "\u001b[0m";
const bold = "\u001b[1m";
// Tokyo Night green (#9ece6a) and amber (#e0af68) in their 256-colour cube entries.
const green = `\u001b[38;5;${cubeIndex("#9ece6a")}m`;
const muted = "\u001b[38;5;245m";
const amber = `\u001b[38;5;${cubeIndex("#e0af68")}m`;
const litLoopOrange = "\u001b[38;2;255;90;31m";
const litPlanYellow = "\u001b[38;2;250;204;21m";
const boxContentWidth = 56;
const spinnerFrames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] as const;

type InstallStageState = "running" | "complete" | "failed";

type InstallStage = {
  readonly index: number;
  readonly label: InstallStageLabel;
  readonly code: string;
  /** The step's name on the work card. */
  readonly short: string;
  readonly purpose: string;
  readonly active: string;
  readonly complete: string;
};

type TextOutput = {
  write(value: string): unknown;
};

const installStages: readonly InstallStage[] = [
  {
    index: 1,
    label: "Resolve package",
    code: "PACKAGE",
    short: "Package",
    purpose: "Resolve package root and the host-native install source",
    active: "Resolving package identity",
    complete: "Package source resolved"
  },
  {
    index: 2,
    label: "Read OpenCode config",
    code: "HOST CONFIG",
    short: "Host config",
    purpose: "Inspect plugin entries without exposing stored secrets",
    active: "Inspecting OpenCode configuration",
    complete: "OpenCode config inspected"
  },
  {
    index: 3,
    label: "Write litopencode.json",
    code: "ROUTES & SKILLS",
    short: "Routes & skills",
    purpose: "Write role routes, commands, and native skill surfaces",
    active: "Writing LitOpenCode surfaces",
    complete: "Routes, commands, and skills ready"
  },
  {
    index: 4,
    label: "Register plugin",
    code: "PLUGIN",
    short: "Plugin",
    purpose: "Register through OpenCode or patch the requested custom root",
    active: "Registering plugin with OpenCode",
    complete: "Plugin registered"
  },
  {
    index: 5,
    label: "Verify install",
    code: "HEALTH CHECK",
    short: "Health check",
    purpose: "Confirm the installer surface completed cleanly",
    active: "Verifying installed surfaces",
    complete: "Install surface verified"
  }
] as const;

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function color(value: string, code: string): string {
  if (markColorMode() === "none") return value;
  return code + value + reset;
}

function boxTop(title: string): string {
  return "╭─ " + title + " " + "─".repeat(boxContentWidth - title.length - 1) + "╮";
}

function boxLine(value: string): string {
  return "│ " + value.padEnd(boxContentWidth, " ") + " │";
}

function boxBottom(): string {
  return "╰" + "─".repeat(boxContentWidth + 2) + "╯";
}

function findStage(label: InstallStageLabel): InstallStage {
  const stage = installStages.find((candidate) => candidate.label === label);
  if (stage === undefined) throw new Error("Unknown install stage: " + String(label));
  return stage;
}

function stageHeader(stage: InstallStage): string {
  const number = String(stage.index).padStart(2, "0") + " / " + String(installStages.length).padStart(2, "0");
  return "\n  " + color(number, amber) + "  " + color(stage.code, bold) + "\n       " + color(stage.purpose, muted) + "\n";
}

function stageStateLine(stage: InstallStage, state: InstallStageState, frameIndex: number): string {
  if (state === "complete") return "  " + color("✓", green) + " " + stage.complete;
  if (state === "failed") return "  " + color("×", amber) + " " + stage.label + " stopped";
  const frame = spinnerFrames[frameIndex % spinnerFrames.length];
  return "  " + color(frame, amber) + " " + stage.active;
}

function clearLine(output: TextOutput): void {
  output.write(markColorMode() !== "none" ? "\r\u001b[2K" : "\r");
}

const bannerRule = "  " + "━".repeat(46);

function productVersion(packageLabel: string): string {
  const at = packageLabel.lastIndexOf("@");
  return at > 0 ? packageLabel.slice(at + 1) : packageLabel;
}

/**
 * The Synthwave mark sized to the terminal, its tagline, then the product and version centred under it.
 * `stream` is where the mark is written, so its width decides the size (doctor writes it to stderr), and a
 * stream that is not a TTY gets only the plain `LIT · opencode` line and the version line.
 */
export function renderLitOpenCodeWordmark(packageLabel: string, colorEnabled = true, stream: { readonly columns?: number; readonly isTTY?: boolean } = process.stdout): string {
  const product = "litopencode v" + productVersion(packageLabel);
  return terminalSynthwave({ colour: colorEnabled, stream, footer: product }).join("\n");
}

/** The same mark for the cards, sized so that it and the first card share the window. */
export function cardWordmark(packageLabel: string, stream: { readonly columns?: number; readonly rows?: number } = process.stdout): readonly string[] {
  const rows = stream.rows || 24;
  const columns = Math.min((stream.columns || 80) - 2, rows >= 48 ? 100 : rows >= 34 ? 75 : 43);
  return terminalSynthwave({ stream: { columns, isTTY: true }, footer: "litopencode v" + productVersion(packageLabel) });
}

export function renderInstallTuiLogo(packageLabel: string): string {
  const stageRows = installStages.map((stage) =>
    "  │ " + color(String(stage.index).padStart(2, "0"), litPlanYellow) + " · " + stage.label.split(" ")[0].padEnd(10, " ") + " " + color(stage.purpose, muted)
  );
  return [
    "",
    color(bannerRule, litLoopOrange),
    "",
    renderLitOpenCodeWordmark(packageLabel),
    "       " + color("OpenCode plugin installer · visible progress, explicit receipts", muted),
    "",
    color(bannerRule, litLoopOrange),
    "  ╭─ INSTALL",
    ...stageRows,
    "  ╰─ writes begin at 03 / 05 · " + packageLabel,
    ""
  ].join("\n") + "\n";
}

export function renderInstallTuiStage(label: InstallStageLabel, state: InstallStageState, frameIndex: number): string {
  const stage = findStage(label);
  return stageHeader(stage) + stageStateLine(stage, state, frameIndex);
}

export function renderInstallTuiCompletion(): string {
  return [
    "",
    color(boxTop("INSTALL READY"), green),
    boxLine("Plugin, routes, commands, and skills are ready."),
    boxLine("Next     Restart OpenCode · press Tab · choose lit-loop"),
    color(boxBottom(), green),
    ""
  ].join("\n");
}

export function shouldRenderInstallTui(argv: readonly string[]): boolean {
  return process.stdout.isTTY === true && process.env.CI === undefined && argv[0] === "install" && !argv.includes("--dry-run") && !argv.includes("--json");
}

export function createInstallTui(output: TextOutput = process.stdout): InstallProgress {
  let frameIndex = 0;

  function paint(stage: InstallStage): void {
    clearLine(output);
    output.write(stageStateLine(stage, "running", frameIndex));
    frameIndex += 1;
  }

  return {
    async start(packageLabel: string): Promise<void> {
      output.write(renderInstallTuiLogo(packageLabel));
      await sleep(80);
    },
    async run<T>(label: InstallStageLabel, task: () => Promise<T>): Promise<T> {
      const stage = findStage(label);
      output.write(stageHeader(stage));
      paint(stage);
      const timer = setInterval(() => paint(stage), 80);
      try {
        const result = await task();
        clearInterval(timer);
        clearLine(output);
        output.write(stageStateLine(stage, "complete", frameIndex) + "\n");
        return result;
      } catch (error) {
        clearInterval(timer);
        clearLine(output);
        output.write(stageStateLine(stage, "failed", frameIndex) + "\n");
        throw error;
      }
    },
    async complete(): Promise<void> {
      output.write(renderInstallTuiCompletion());
    },
    async fail(message: string): Promise<void> {
      clearLine(output);
      output.write("  " + color("×", amber) + " " + message + "\n\n");
    }
  };
}

/** The cards replace the plain installer screens only for a person who is being asked; `--yes` asks nothing. */
export function shouldDrawInstallCards(argv: readonly string[], terminal: CardTerminal = process): boolean {
  return shouldRenderInstallTui(argv) && !argv.includes("--yes") && cardsTerminal(terminal);
}

export function createCardInstallTui(terminal: CardTerminal = process, glyphs?: GlyphChoice): InstallProgress {
  const cards = createInstallCards(terminal, glyphs);
  let running = installStages[0];
  return {
    cards,
    async start(packageLabel: string): Promise<void> {
      cards.startSteps("Installing LitOpenCode " + productVersion(packageLabel), installStages.map((stage) => ({ name: stage.short, text: stage.purpose })));
    },
    async run<T>(label: InstallStageLabel, task: () => Promise<T>): Promise<T> {
      running = findStage(label);
      return cards.runStep(running.index - 1, task);
    },
    async complete(): Promise<void> {
      cards.finishSteps("Install steps", `${String(installStages.length)} of ${String(installStages.length)} checked`);
    },
    async fail(message: string, reason = message): Promise<void> {
      if (!cards.working) return cards.fail(message);
      cards.stopSteps([
        { label: "Stage", value: running.short },
        { label: "Reason", value: reason },
        { label: "Next", value: "Fix the reason above, then run the same install command again.", mark: "note" }
      ]);
    }
  };
}
