import { agentGuide, agentHelpLine, asksForAgentGuide } from "./cli/agent-guide.ts";
import { isLoopCommand, parseArgs } from "./cli/args.ts";
import { runLoopCommand } from "./cli/loop.ts";
import { doctor } from "./cli/doctor.ts";
import { runAgentFileCommand } from "./cli/agent-file-command.ts";
import { runExtensionsCommand } from "./cli/extensions.ts";
import { removeIconFont } from "./cli/icon-font.ts";
import { install } from "./cli/install.ts";
import { createCardInstallTui, createInstallTui, renderLitOpenCodeWordmark, shouldDrawInstallCards, shouldRenderInstallTui } from "./cli/install-tui.ts";
import type { CliResult, InstallProgress, ParsedArgs } from "./cli/types.ts";
import { runUpdateNotifier } from "./cli/update-notifier.ts";
import { autoUpdateDiagnostic, canContinueAfterAutoUpdate, runInteractiveAutoUpdate } from "./cli/auto-update.ts";
import { LitOpenCodeConfigError } from "./config.ts";
import { defaultOpenAiRoutes, legacyFastAliasHelp, modelEffortHelp, openaiModelHelpLine, shippedDefaultsSummary } from "./cli/model-catalog.ts";
import { fetchPublicSource } from "./lit-fetch.ts";
import { readPackageMetadata } from "./cli/json.ts";
import { removeTuiEntries } from "./cli/tui-config.ts";
import { savedGlyphChoice, type GlyphChoice } from "./round-glyphs.ts";
import path from "node:path";
import { pathToFileURL } from "node:url";

type RunCliOptions = {
  readonly installProgress?: InstallProgress;
};

function helpText(): string {
  return [
    "litopencode",
    "",
    "Install LitOpenCode into OpenCode with an explicit npm package.",
    agentHelpLine,
    "",
    "Quick start:",
    "  npm exec --package @litfamily/litopencode@latest -- litopencode install",
    "  npm exec --package @litfamily/litopencode@latest -- litopencode fetch-public https://example.com --json",
    "  npm exec --package @litfamily/litopencode@latest -- litopencode install --permission-prompt",
    "  npm exec --package @litfamily/litopencode@latest -- litopencode install --permission-mode balanced",
    "  npm exec --package @litfamily/litopencode@latest -- litopencode install --yolo",
    `  npm exec --package @litfamily/litopencode@latest -- litopencode install --provider openai --model ${defaultOpenAiRoutes.lead.model} --effort ${defaultOpenAiRoutes.lead.effort}`,
    `  npm exec --package @litfamily/litopencode@latest -- litopencode install --provider openai --model ${defaultOpenAiRoutes.helper.model} --effort ${defaultOpenAiRoutes.helper.effort}`,
    `  npm exec --package @litfamily/litopencode@latest -- litopencode install --provider openai --model ${defaultOpenAiRoutes.helper.model} --effort high`,
    "",
    "Usage:",
    "  litopencode install [--dry-run] [--root <dir>] --provider <openai|xai> --model <id> [--effort <e>] [--subagent-model <provider/id>] [--subagent-effort <e>] [--yolo]",
    "  litopencode install [--model-prompt | --no-model-prompt | --yes]",
    "  litopencode install [--permission-prompt | --no-permission-prompt] [--permission-mode <safe|balanced|yolo>]",
    "  litopencode install [--no-agent-file] [--round] [--glyphs <auto|round|square>]",
    "  litopencode install --agent",
    "  litopencode install|doctor [--no-auto-update]",
    "  litopencode agent-file on|off|remove [--dry-run] [--root <dir>]",
    "  litopencode agent-file project [--dir <path>] [--dry-run]",
    "  litopencode doctor [--json] [--root <dir>]",
    "  litopencode tui remove [--dry-run] [--root <dir>]",
    "  litopencode icon-font remove [--dry-run]",
    "  litopencode extensions list [--json] | litopencode extensions check [--json]",
    "  litopencode extensions install <skill...> | --family <name> | --all [--from <clone>] [--allow-shadow] [--yes]",
    "  litopencode extensions update [<skill...> | --all] [--from <clone>] [--yes]",
    "  litopencode extensions remove <skill...> [--yes]",
    "  litopencode extensions prune-backups [--older-than <days>] [--yes]",
    "  litopencode fetch-public <url> [--json] [--timeout <ms>] [--max-bytes <n>]",
    "  litopencode fetch-public <local-url> --json --allow-private-network  # trusted fixtures only",
    "  OpenCode /start-work init|resume|cancel|complete|status <schema-3 JSON>",
    "",
    "Evidence loop (all accept [--project <dir>] [--json]; default project is the current directory):",
    "  litopencode create-goals --session-id <id> --objective <text> [--title <t>] [--criterion <scenario>]... [--force]",
    "  litopencode status",
    "  litopencode record-evidence --criterion-id <id> --kind <red|green|scenario|cleanup|note> --ref <ref> [--detail <t>] [--status <s>]",
    "  litopencode checkpoint --summary <text> [--criterion-id <id>]",
    "  litopencode steer --directive <text> [--kind <redirect|add_criterion|narrow_scope|reprioritize|annotate>]",
    "  litopencode record-review-blockers --detail <text> [--needs-user-decision]",
    "  litopencode record-review-blockers --resolve <id>",
    "  litopencode complete-goals",
    "",
    "Commands:",
    "  install       Register litopencode with OpenCode using a branded installer UI.",
    "  doctor        Report package, config, and runtime path status without writing files.",
    "  agent-file    Add, remove or switch off the short LitFamily block in OpenCode's global AGENTS.md; project writes it into a repo's AGENTS.md.",
    "  tui remove    Remove only LitOpenCode's TUI panel entry from tui.json/tui.jsonc (backed up first).",
    "  icon-font     Remove the icon font files install --round added, as long as they are unchanged.",
    "  extensions    Install, update, check and remove the ten LitFamily extensions from wjgoarxiv-skills. Writing verbs",
    "                are dry runs until --yes; a replaced folder moves whole into extension-backups, never deleted.",
    "  fetch-public  Fetch a public URL with SSRF guards, verdicts, and trace output.",
    "                --allow-private-network is opt-in for reviewed local fixtures or trusted internal tests.",
    "",
    "Evidence ledger:",
    "  State lives in .litopencode/litgoal/lit-loop: goals.json is the machine state, brief.md is the",
    "  human-readable rendering, and ledger.jsonl stays the append-only audit trail. status is read-only and writes no files.",
    "  Mutating verbs write goals.json and brief.md, then append one ledger.jsonl audit event under the local mutation lock.",
    "  Criterion status: pending, in_progress, blocked, pass, fail. Evidence kinds: red, green, scenario, cleanup, note.",
    "  Goal status: active, blocked, review_blocked, needs_user_decision, complete.",
    "  A fresh --session-id opens new state beside the old; --force is required only to overwrite recorded evidence.",
    "  complete-goals refuses unless every criterion passes with green and scenario evidence and no blocker is open.",
    "  steer --kind add_criterion appends a pending criterion with the next safe C-number; it must pass before completion.",
    "  Other steering can redirect or annotate a goal; a directive that would weaken the completion gate is refused.",
    "",
    "Bounded authority:",
    "  /start-work owns a schema-3 bounded-authority lifecycle with CAS revisions and durable compaction.",
    "  Resume is accepted only from an exact trusted user route with the matching pending boundary grant.",
    "  Agent-callable tools cannot use resume as a generic authority bypass.",
    "",
    "Project-local knowledge:",
    "  The Wikify tool captures only structured fact, decision, failure, risk, rule, or checkpoint events.",
    "  New claims start review-needed in .litopencode/knowledge/claims.jsonl; save or review changes state.",
    "  Set knowledge.capture to false in .litopencode/config.json to disable capture. Query stays local and read-only.",
    "",
    "Native offline skills:",
      "  lit-hijack ports the mechanism of someone else's published work into your skill or system with a",
    "             phase-gate script (hijack.mjs), a licence table, a source-overlap check and a parity proof.",
    "  lit-adhd (alias lit-rewind) shows a KPI board of this worktree family: the one step to take now, done and",
    "           left counts, milestones and reminders, real progress only; go follows the step, lit approve and",
    "           lit deny settle parked steps, lit cancel ends a run, and lit adhd detail adds the per-session cards.",
    "  Moved to wjgoarxiv-skills (each id stays as a same-name pointer until litopencode extensions install replaces it):",
    "    lit-pptx, lit-docx, lit-xlsx, lit-diagram-drawer, lit-schematic, lit-scientific-visualization,",
    "    frontend-ui-ux, visual-qa, lit-typographic-motion and readme-studio.",
    "  Each skill resolves its own helpers inside its own installed tree; these skills add no command,",
    "  MCP, agent, authentication, or write authority.",
    "",
    "Model routing:",
    "  Interactive terminal installs ask provider (openai | xai), LEAD model (planning/review) and HELPER model (execution/research),",
    "  preselecting the current managed route; --yes and --no-model-prompt keep the current non-picker behavior.",
    "  openai rows: " + openaiModelHelpLine() + ".",
    "  " + legacyFastAliasHelp(),
    "  xai rows: reasoning-capable Grok models from the host catalog, grok-4.6 first; XAI_API_KEY is warned about, never required.",
    "  --provider <p> --model <id> [--effort <e>] writes the lead route; --subagent-model <provider/id> [--subagent-effort <e>] the helper route.",
    "  " + modelEffortHelp(),
    "  Without flags/reset, planning and review (including lit-loop) use GPT-6.2 Astra/xhigh; execution and research helpers use GPT-6 Luna/max.",
    "  --model-prompt forces the picker on any existing route (managed keys only); --no-model-prompt and --yes keep current model routes.",
    "",
    "Permission behavior:",
    "  Terminal installs can ask whether LitOpenCode should stay safe, use balanced automation, or use YOLO.",
    "  --permission-prompt forces the permission picker; --no-permission-prompt keeps safe defaults.",
    "  --permission-mode <safe|balanced|yolo> writes the selected permission behavior explicitly.",
    "  --yolo is shorthand for --permission-mode yolo and also allows external_directory; lit-plan stays deny-only.",
    "",
    "Rounded ends:",
    "  --round adds one pinned symbols font (Symbols Nerd Font Mono) to your font folder when no icon font is here; it never replaces a file.",
    "  --glyphs auto|round|square saves how pills end, in litopencode.json; LITOPENCODE_GLYPHS wins over it and a plain install keeps it.",
    "  install and doctor print ROUND_ENDS: shown, ready, check or square, with the reason and one fix.",
    "  LITOPENCODE_ICON_FONT_ARCHIVE names a local copy of the pinned archive for a machine without a network.",
    "",
    "Automatic updates:",
    "  Packaged plugin startup and successful interactive install/doctor use a bounded exact-version foreground update barrier.",
    "  The transaction uses a separate lock, private backup, journal, receipt, and post-install doctor rollback.",
    "  --no-auto-update or LITOPENCODE_NO_AUTO_UPDATE=1 disables the barrier; NO_UPDATE_NOTIFIER and LITOPENCODE_NO_UPDATE_CHECK also disable it.",
    "  The detached update notice remains cache-refresh-only and never installs.",
    "",
    "LitFamily block:",
    "  An interactive install asks once whether to add a short, marker-delimited block to <root>/AGENTS.md, the global file OpenCode reads every session.",
    "  --yes adds it; --no-agent-file skips it for one run; a non-interactive install without --yes never writes it. Your own text stays byte for byte.",
    "  OpenCode reads ~/.claude/CLAUDE.md only while <root>/AGENTS.md is missing, so the installer never creates AGENTS.md over an existing CLAUDE.md.",
    "  agent-file off removes the block and stores the choice in litopencode.json; agent-file remove only removes it. doctor prints the block state.",
    "",
    "Default root:",
    "  ~/.config/opencode, or $XDG_CONFIG_HOME/opencode when XDG_CONFIG_HOME is set."
  ].join("\n");
}

function asksForVersion(argv: readonly string[]): boolean {
  return argv.length === 1 && (argv[0] === "--version" || argv[0] === "-v");
}

export async function runCli(argv: readonly string[] = process.argv.slice(2), options: RunCliOptions = {}): Promise<CliResult> {
  if (asksForAgentGuide(argv)) return { exitCode: 0, stdout: agentGuide() };
  if (asksForVersion(argv)) return { exitCode: 0, stdout: (await readPackageMetadata()).version };
  // The extensions verbs keep their own flags, so they are parsed apart from the installer's.
  if (argv[0] === "extensions") return await runExtensionsCommand(argv.slice(1));
  let parsed: ParsedArgs;
  try {
    parsed = parseArgs(argv);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { exitCode: 2, stderr: message };
  }

  try {
    if (!parsed.command || parsed.command === "help") {
      return { exitCode: 0, stdout: helpText() };
    }
    if (isLoopCommand(parsed.command)) return await runLoopCommand(parsed.command, parsed.loop, parsed.dryRun);
    if (parsed.command === "doctor") return await doctor(parsed.root, parsed.host);
    if (parsed.command === "agent-file") return await runAgentFileCommand(parsed, (await readPackageMetadata()).version);
    if (parsed.command === "tui") {
      const removed = await removeTuiEntries(parsed.root, parsed.dryRun, { cliJson: parsed.host !== "v1" });
      return { exitCode: 0, stdout: JSON.stringify(removed, null, 2) };
    }
    if (parsed.command === "icon-font") return { exitCode: 0, stdout: (await removeIconFont({ dryRun: parsed.dryRun })).line };
    if (parsed.command === "fetch-public") {
      if (!parsed.fetchPublicUrl) return { exitCode: 2, stderr: "fetch-public requires a URL" };
      const output = await fetchPublicSource(parsed.fetchPublicUrl, {
        allowPrivateNetwork: parsed.fetchPublicAllowPrivateNetwork,
        timeoutMs: parsed.fetchPublicTimeoutMs,
        maxBytes: parsed.fetchPublicMaxBytes
      });
      if (parsed.fetchPublicJson) return { exitCode: output.ok ? 0 : 1, stdout: JSON.stringify(output, null, 2) };
      return { exitCode: output.ok ? 0 : 1, stdout: renderFetchPublicText(output) };
    }
    if (parsed.command === "install") {
      return await install(
        parsed.root,
        parsed.dryRun,
        parsed.modelSelection,
        parsed.modelPrompt,
        parsed.permissionMode,
        parsed.permissionModeExplicit,
        parsed.permissionPrompt,
        options.installProgress,
        parsed.outputStylePrompt,
        parsed.host,
        { assumeYes: parsed.assumeYes, skip: parsed.agentFile === "skip" },
        { round: parsed.round, ...(parsed.glyphs === undefined ? {} : { glyphs: parsed.glyphs }) }
      );
    }
    return { exitCode: 2, stderr: `Unknown command: ${parsed.command}` };
  } catch (error) {
    const prefix = error instanceof LitOpenCodeConfigError ? "CONFIG_ERROR" : "ERROR";
    const message = error instanceof Error ? error.message : String(error);
    await options.installProgress?.fail("Installer stopped before completion.", message);
    return { exitCode: 1, stderr: `${prefix}: ${message}` };
  }
}

function renderFetchPublicText(output: Awaited<ReturnType<typeof fetchPublicSource>>): string {
  return [
    `verdict: ${output.verdict}`,
    `ok: ${String(output.ok)}`,
    output.finalUrl ? `finalUrl: ${output.finalUrl}` : undefined,
    output.status ? `status: ${output.status}` : undefined,
    output.reason ? `reason: ${output.reason}` : undefined,
    output.content ? "" : undefined,
    output.content
  ].filter((line): line is string => line !== undefined).join("\n");
}

function shouldPrintCommandWordmark(argv: readonly string[]): boolean {
  if (argv.includes("--json")) return false;
  try {
    const parsed = parseArgs(argv);
    if (parsed.command === "install" || parsed.command === "doctor") return false;
    return parsed.command === "help" || parsed.command === "fetch-public" || isLoopCommand(parsed.command);
  } catch {
    return false;
  }
}

/** The choice the installer's own cards follow: this run's flag, else the saved one. */
function cardGlyphs(argv: readonly string[]): GlyphChoice {
  try {
    const parsed = parseArgs(argv);
    return parsed.glyphs ?? savedGlyphChoice(parsed.root);
  } catch {
    return "auto";
  }
}

export async function main(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  // The guide comes before anything that could draw, ask, start a program or write.
  if (asksForAgentGuide(argv)) {
    process.stdout.write(`${agentGuide()}\n`);
    return;
  }
  if (asksForVersion(argv)) {
    process.stdout.write(`${(await readPackageMetadata()).version}\n`);
    return;
  }
  const installProgress = shouldDrawInstallCards(argv) ? createCardInstallTui(process, cardGlyphs(argv)) : shouldRenderInstallTui(argv) ? createInstallTui() : undefined;
  const result = await runCli(argv, { installProgress });
  if (shouldPrintCommandWordmark(argv)) {
    const metadata = await readPackageMetadata();
    const colorEnabled = process.stdout.isTTY === true && process.env.CI === undefined && process.env.NO_COLOR === undefined;
    process.stdout.write(`${renderLitOpenCodeWordmark(metadata.name + "@" + metadata.version, colorEnabled)}\n`);
  }
  // Doctor's stdout is JSON even without --json; keep its interactive mark on stderr.
  if (argv[0] === "doctor" && !argv.some((arg) => arg === "--json" || arg === "--help" || arg === "-h") && process.stderr.isTTY === true && process.env.CI === undefined) {
    const metadata = await readPackageMetadata();
    process.stderr.write(`${renderLitOpenCodeWordmark(metadata.name + "@" + metadata.version, true, process.stderr)}\n`);
  }
  if (result.stdout) process.stdout.write(`${result.stdout}\n`);
  if (result.stderr) process.stderr.write(`${result.stderr}\n`);
  let autoUpdateResult: Awaited<ReturnType<typeof runInteractiveAutoUpdate>>;
  try {
    autoUpdateResult = await runInteractiveAutoUpdate({
      argv,
      exitCode: result.exitCode,
      env: process.env,
      stdinIsTTY: process.stdin.isTTY,
      stdoutIsTTY: process.stdout.isTTY,
      stderrIsTTY: process.stderr.isTTY,
      configRoot: (() => {
        try {
          return parseArgs(argv).root;
        } catch {
          return undefined;
        }
      })()
    });
  } catch (error) {
    process.stderr.write(`Automatic update stopped before verification: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
    return;
  }
  if (!canContinueAfterAutoUpdate(autoUpdateResult)) {
    process.stderr.write(`${autoUpdateDiagnostic(autoUpdateResult)}\n`);
    process.exitCode = 1;
    return;
  }
  await runUpdateNotifier({
    argv,
    exitCode: result.exitCode,
    env: process.env,
    stdinIsTTY: process.stdin.isTTY,
    stdoutIsTTY: process.stdout.isTTY,
    stderrIsTTY: process.stderr.isTTY
  });
  process.exitCode = result.exitCode;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  void main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
