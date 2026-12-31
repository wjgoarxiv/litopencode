import { agentGuide, agentHelpLine, asksForAgentGuide } from "./cli/agent-guide.ts";
import { isLoopCommand, parseArgs } from "./cli/args.ts";
import { runLoopCommand } from "./cli/loop.ts";
import { doctor } from "./cli/doctor.ts";
import { runAgentFileCommand } from "./cli/agent-file-command.ts";
import { runExtensionsCommand } from "./cli/extensions.ts";
import { terminalExtensionsIo, type ExtensionsIo } from "./cli/extensions-consent.ts";
import { runAutonomyCommand } from "./cli/autonomy-command.ts";
import { runConfigCommand } from "./cli/config-command.ts";
import { runEvidenceCommand } from "./cli/evidence-command.ts";
import { runPruneCommand } from "./cli/prune-command.ts";
import { runSessionsCommand } from "./cli/sessions-command.ts";
import { runInviteCommand } from "./cli/invite-command.ts";
import { runWorkflowCheckCommand, runWorkflowStageCommand } from "./cli/workflow-commands.ts";
import { runUninstallCommand, runUpdateCommand } from "./cli/update-uninstall.ts";
import { runPathCommand, runHostCommand } from "./cli/path-run.ts";
import { defaultOpenCodeConfigRoot as defaultPathRunRoot } from "./state.ts";
import { explainRoute } from "./route-why.ts";
import { runStartWorkCommand } from "./cli/start-work-restore.ts";
import { addIconFont, iconFontLine, removeIconFont, type IconFontInput } from "./cli/icon-font.ts";
import { runTernCommand } from "./cli/tern-list.ts";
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
import path from "node:path";
import { pathToFileURL } from "node:url";

type RunCliOptions = {
  readonly installProgress?: InstallProgress;
  /** Set by `main` for a person at a terminal. Absent, every extensions question is skipped. */
  readonly extensionsIo?: ExtensionsIo;
  /** Where the font installer looks and what it fetches; the tests point it at a fixture archive. */
  readonly iconFont?: IconFontInput;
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
    "  litopencode install [--no-agent-file]",
    "  litopencode install [--allow-downgrade]  # put this copy in place even when a newer one is installed",
    "  litopencode install [--auto-handoff <10-95|off>]",
    "  litopencode install --agent",
    "  litopencode install|doctor [--no-auto-update]",
    "  litopencode agent-file on|off|remove [--dry-run] [--root <dir>]",
    "  litopencode agent-file project [--dir <path>] [--dry-run]",
    "  litopencode doctor [--json] [--root <dir>]",
    "  litopencode tui remove [--dry-run] [--root <dir>]",
    "  litopencode icon-font add | litopencode icon-font remove [--dry-run]",
    "  litopencode tern install | litopencode tern remove [--dry-run] | litopencode tern status [--json]",
    "  litopencode extensions list [--json] | litopencode extensions check [--json]",
    "  litopencode extensions install <skill...> | --family <name> | --all [--from <clone>] [--allow-shadow] [--yes]",
    "  litopencode extensions update [<skill...> | --all] [--from <clone>] [--yes]",
    "  litopencode extensions remove <skill...> [--yes]",
    "  litopencode extensions prune-backups [--older-than <days>] [--yes]",
    "  litopencode extensions prune-versions [--yes] [--dry-run]",
    "  litopencode fetch-public <url> [--json] [--timeout <ms>] [--max-bytes <n>]",
    "  litopencode fetch-public <local-url> --json --allow-private-network  # trusted fixtures only",
    "  OpenCode /start-work init|resume|cancel|complete|status <schema-3 JSON>",
    "  litopencode start-work restore <work-id> [--exact] [--root <dir>]  # zero-touch runs: put the project back as it was at the start",
    "  litopencode autonomy [zero-touch|ask] [--dry-run] [--root <dir>]  # show or set how a start-work run treats calls it would stop",
    "  litopencode why \"<prompt>\"  # which route a prompt takes and why (reads and writes nothing)",
    "  litopencode config [<key> <value>] [--root <dir>]  # list or set every setting (autonomy, mark, look, motion, accent, appearance, band, notify, club, agentFile, autoHandoff, receiptGate, verifyNudge, autoUpdate, outputStyle)",
    "  litopencode evidence [--project <dir>]  # read-only criteria, lanes and gates",
    "  litopencode prune [--json] [--root <dir>]  # read-only report on always-loaded text (changes no file)",
    "  litopencode sessions [--project <dir>] [--json]  # list live sessions of this project, newest first",
    "  litopencode invite [@<github-id>] [--json]  # record your inviter locally and enable the club look",
    "  litopencode workflow-check [--json] [--root <dir>]  # read-only readiness check for workflow gates",
    "  litopencode workflow-stage <family> <stage> [--n N --total M --unit U --verdict name=pass --session ID]  # update card stage",
    "  litopencode update [--dry-run] [--yes] [--no-auto-update] [--root <dir>]  # check npm, update, and move an older pin in opencode.json",
    "  litopencode uninstall [--dry-run] [--root <dir>]  # remove LitOpenCode entries and restore user files",
    "  litopencode path [--root <dir>]  # print the installed plugin folder (stops with the install line when not installed)",
    "  litopencode run [--dry-run] [--root <dir>] -- <opencode args>  # start OpenCode after the install; --dry-run prints the command and starts nothing",
    "",
    "Evidence loop (all accept [--project <dir>] [--json]; default project is the current directory):",
    "  litopencode create-goals --session-id <id> --objective <text> [--title <t>] [--criterion <scenario>]... [--force]",
    "  litopencode status",
    "  litopencode record-evidence --criterion-id <id> --kind <red|green|scenario|cleanup|note> --ref <ref> [--detail <t>] [--status <s>] [--inputs <files>]",
    "  litopencode checkpoint --summary <text> [--criterion-id <id>]",
    "  litopencode steer --directive <text> [--kind <redirect|add_criterion|narrow_scope|reprioritize|annotate>]",
    "  litopencode record-review-blockers --detail <text> [--needs-user-decision]",
    "  litopencode record-review-blockers --resolve <id>",
    "  litopencode complete-goals",
    "  litopencode unknown add --kind <KK|KU|UK|UU> --question <text> [--probe <check>] [--critical] [--ask-user]",
    "  litopencode unknown resolve --unknown-id <id> --ref <evidence>   |   litopencode unknown list",
    "  litopencode native-worker --condition <one line> [--mode print|bg] [--name <n>] [--execute]  # dry run unless --execute",
    "",
    "Commands:",
    "  install       Register litopencode with OpenCode using a branded installer UI.",
    "  doctor        Report package, config, and runtime path status without writing files.",
    "  agent-file    Add, remove or switch off the short LitFamily block in OpenCode's global AGENTS.md; project writes it into a repo's AGENTS.md.",
    "  tui remove    Remove only LitOpenCode's TUI panel entry from tui.json/tui.jsonc (backed up first).",
    "  icon-font     Add the pinned icon font when none is here, or remove the files install added, as long as they are unchanged.",
    "  tern          Add, remove or check the list of OpenCode chats in the sidebar of the terminal app Tern, on this computer only.",
    "                An interactive install asks once where Tern is found; LITOPENCODE_NO_TERN=1 keeps the question and the pane files away.",
    "  autonomy      zero-touch runs every local call and refuses only the denylist; ask parks calls for lit approve.",
    "  extensions    Install, update, check and remove the LitFamily extensions (seventeen skills) from wjgoarxiv-skills. Writing verbs",
    "                are dry runs until --yes; a replaced folder moves whole into extension-backups, never deleted.",
    "  fetch-public  Fetch a public URL with SSRF guards, verdicts, and trace output.",
    "                --allow-private-network is opt-in for reviewed local fixtures or trusted internal tests.",
    "  path          Print the installed plugin folder; stops with the install line when not installed.",
    "  run           Start OpenCode with inherited stdio after the install; --dry-run prints the command only.",
    "                --dry-run also takes =true, =1 or =yes; any other --dry-run value stops with exit 64 before anything runs.",
    "",
    "Evidence ledger:",
    "  State lives in .litopencode/litgoal/lit-loop: goals.json is the machine state, brief.md is the",
    "  human-readable rendering, and ledger.jsonl stays the append-only audit trail. status is read-only and writes no files.",
    "  Mutating verbs write goals.json and brief.md, then append one ledger.jsonl audit event under the local mutation lock.",
    "  Criterion status: pending, in_progress, blocked, pass, fail, stale. Evidence kinds: red, green, scenario, cleanup, note.",
    "  --inputs binds a pass to each file's SHA-256; a changed or missing file reopens it as stale before completion.",
    "  KU, UK and UU unknowns need a probe (or --ask-user); an open critical unknown blocks completion.",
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
    "  lit now says where this session stands and what you have to do; in a new session it shows a card of your",
    "          recent ones, and go follows its step. lit adhd is the same.",
    "  lit now detail shows the board of this worktree family from any session: done and left counts, milestones,",
    "          reminders and each session's card. lit approve and lit deny settle parked steps, lit cancel ends a run.",
    "  Moved to wjgoarxiv-skills (each id stays as a same-name pointer until litopencode extensions install replaces it):",
    "    lit-pptx, lit-docx, lit-xlsx, lit-diagram-drawer, lit-schematic, lit-scientific-visualization,",
    "    frontend-ui-ux, visual-qa, lit-typographic-motion and readme-studio.",
    "  3D scenes, extensions only with no pointer (rendering needs Blender, which is not installed):",
    "    3d-director, 3d-build, 3d-lookdev, 3d-assets, 3d-web, 3d-review and 3d-plant.",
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
    "  Without flags/reset, planning and review (including lit-loop) use GPT-6.3 Astra/xhigh; execution and research helpers use GPT-6 Luna/max.",
    "  --model-prompt forces the picker on any existing route (managed keys only); --no-model-prompt and --yes keep current model routes.",
    "",
    "Permission behavior:",
    "  Terminal installs can ask whether LitOpenCode should stay safe, use balanced automation, or use YOLO.",
    "  --permission-prompt forces the permission picker; --no-permission-prompt keeps safe defaults.",
    "  --permission-mode <safe|balanced|yolo> writes the selected permission behavior explicitly.",
    "  --yolo is shorthand for --permission-mode yolo and also allows external_directory; lit-plan stays deny-only.",
    "",
    "Automatic handoff:",
    "  --auto-handoff <10-95|off> stores the context percent at which the automatic handoff runs, as your default in every project.",
    "  An interactive install asks with a dial; --yes, --dry-run, CI and pipes never ask or change it.",
    "  lit-handoff auto typed in a project and LITOPENCODE_AUTO_HANDOFF_PERCENT still win over it.",
    "",
    "Rounded ends:",
    "  install and update add one pinned symbols font (Symbols Nerd Font Mono) to your font folder when no icon font is here; it never replaces a file.",
    "  A failed or offline download prints one line and the install goes on. Windows gets no font.",
    "  install and doctor print ROUND_ENDS: ready, check or square, with the reason and one fix.",
    "  LITOPENCODE_ICON_FONT_ARCHIVE names a local copy of the pinned archive for a machine without a network;",
    "  LITOPENCODE_NO_ICON_FONT=1 keeps every automatic font download away.",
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

const acceptedDryRunValues = new Set(["true", "1", "yes"]);

/** Every `--dry-run=<value>` form is settled here, before any verb runs: accepted forms become the bare flag, any other value stops with exit 64. */
function normalizeDryRun(argv: readonly string[]): { readonly argv: readonly string[] } | { readonly refusal: string } {
  if (argv[0] === "why") return { argv };
  const normalized: string[] = [];
  for (const arg of argv) {
    if (arg === "--") {
      normalized.push(arg, ...argv.slice(normalized.length + 1));
      break;
    }
    if (arg.startsWith("--dry-run=")) {
      const value = arg.slice("--dry-run=".length);
      if (!acceptedDryRunValues.has(value.toLowerCase())) {
        return { refusal: `--dry-run=${value} is not supported (use --dry-run, --dry-run=true, --dry-run=1 or --dry-run=yes); nothing was changed.` };
      }
      normalized.push("--dry-run");
      continue;
    }
    normalized.push(arg);
  }
  return { argv: normalized };
}

function takeRootOption(args: readonly string[]): { readonly root?: string; readonly rest: readonly string[]; readonly error?: string } {
  const rest: string[] = [];
  let root: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg.startsWith("--root=")) {
      const value = arg.slice("--root=".length);
      if (value === "") return { rest, error: "--root requires a value" };
      root = value;
      continue;
    }
    if (arg === "--root") {
      const value = args[index + 1];
      if (value === undefined || value === "") return { rest, error: "--root requires a value" };
      root = value;
      index += 1;
      continue;
    }
    rest.push(arg);
  }
  return { root, rest };
}

export async function runCli(rawArgv: readonly string[] = process.argv.slice(2), options: RunCliOptions = {}): Promise<CliResult> {
  if (asksForAgentGuide(rawArgv)) return { exitCode: 0, stdout: agentGuide() };
  if (asksForVersion(rawArgv)) return { exitCode: 0, stdout: (await readPackageMetadata()).version };
  const normalized = normalizeDryRun(rawArgv);
  if ("refusal" in normalized) return { exitCode: 64, stderr: normalized.refusal };
  let argv = normalized.argv;
  {
    let rest = argv;
    let dryRun = false;
    while (rest[0] === "--dry-run") {
      dryRun = true;
      rest = rest.slice(1);
    }
    if (rest[0] === "path") {
      const { root, rest: leftover, error } = takeRootOption(rest.slice(1));
      if (error !== undefined) return { exitCode: 64, stderr: error };
      const unknown = leftover.filter((arg) => arg !== "--dry-run");
      if (unknown.length > 0) return { exitCode: 64, stderr: `Unknown argument: ${unknown[0]}` };
      return runPathCommand(root ?? defaultPathRunRoot());
    }
    if (rest[0] === "run") {
      const afterRun = rest.slice(1);
      const separator = afterRun.indexOf("--");
      const beforeSeparator = separator < 0 ? afterRun : afterRun.slice(0, separator);
      const hostArgs = separator < 0 ? [] : afterRun.slice(separator + 1);
      const runDryRun = dryRun || beforeSeparator.includes("--dry-run");
      const { root, rest: leftover, error } = takeRootOption(beforeSeparator.filter((arg) => arg !== "--dry-run"));
      if (error !== undefined) return { exitCode: 64, stderr: error };
      if (leftover.length > 0) return { exitCode: 64, stderr: `Unknown argument: ${leftover[0]}` };
      if (separator < 0) return { exitCode: 64, stderr: "usage: litopencode run [--dry-run] [--root <dir>] -- <opencode args>" };
      return await runHostCommand({ root: root ?? defaultPathRunRoot(), hostArgs, dryRun: runDryRun });
    }
    if (dryRun) argv = [...rest, "--dry-run"];
  }
  // The extensions verbs keep their own flags, so they are parsed apart from the installer's.
  if (argv[0] === "extensions") return await runExtensionsCommand(argv.slice(1), process.env, process.cwd(), options.extensionsIo);
  if (argv[0] === "start-work") return runStartWorkCommand(argv.slice(1));
  if (argv[0] === "autonomy") return await runAutonomyCommand(argv.slice(1));
  if (argv[0] === "config") return await runConfigCommand(argv.slice(1));
  if (argv[0] === "evidence") return runEvidenceCommand(argv.slice(1));
  if (argv[0] === "prune") return runPruneCommand(argv.slice(1));
  if (argv[0] === "sessions") return runSessionsCommand(argv.slice(1));
  if (argv[0] === "invite") return runInviteCommand(argv.slice(1));
  if (argv[0] === "workflow-check") return await runWorkflowCheckCommand(argv.slice(1));
  if (argv[0] === "workflow-stage") return await runWorkflowStageCommand(argv.slice(1));
  if (argv[0] === "update") return await runUpdateCommand(argv.slice(1), { ...(options.extensionsIo === undefined ? {} : { extensionsIo: options.extensionsIo }), ...(options.iconFont === undefined ? {} : { iconFont: options.iconFont }) });
  if (argv[0] === "uninstall") return await runUninstallCommand(argv.slice(1));
  if (argv[0] === "tern") return await runTernCommand(argv.slice(1));
  if (argv[0] === "why") {
    const prompt = argv.slice(1).join(" ");
    if (prompt.trim() === "") return { exitCode: 2, stderr: "usage: litopencode why \"<prompt>\"" };
    return { exitCode: 0, stdout: explainRoute(prompt) };
  }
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
    if (parsed.command === "icon-font" && parsed.iconFontAction === "add") return { exitCode: 0, stdout: iconFontLine(await addIconFont(options.iconFont)) };
    if (parsed.command === "icon-font") return { exitCode: 0, stdout: (await removeIconFont({ ...options.iconFont, dryRun: parsed.dryRun })).line };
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
        options.iconFont,
        options.extensionsIo,
        parsed.autoHandoff,
        parsed.allowDowngrade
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
  const installProgress = shouldDrawInstallCards(argv) ? createCardInstallTui(process) : shouldRenderInstallTui(argv) ? createInstallTui() : undefined;
  const result = await runCli(argv, { installProgress, extensionsIo: terminalExtensionsIo() });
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
