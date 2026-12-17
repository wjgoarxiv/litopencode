#!/usr/bin/env node
// Real-host QA for LitOpenCode. It drives `opencode` (OpenCode 1) and `opencode2` (OpenCode 2) and judges each
// `lit` behaviour from what the host and the plugin wrote down, never from a sentence the model said.
//
//   --dry                                   print the plan as JSON; starts nothing, writes nothing
//   --live --out <dir> [--budget n] [--only id[,id]] [--work dir] [--host v1|v2|both] [--model id] [--timeout s] [--sign-in-data dir]
//   --hud  --out <dir> [--host v1|v2|both] [--work dir]   draws every HUD surface with no host (tools/host-qa-hud.mjs)
//   --rejudge <out-dir>                     judge the artifacts of an earlier --live run again; starts no host
//
// Host facts seen in live runs (2026-11-30, OpenCode 1.19.5 and 2.2.5): both hosts take the project folder from $PWD;
// `opencode run --format json` prints one JSON event per line and ends a normal turn with a step_finish whose reason is
// "stop"; `opencode export <id>` prints the session as JSON on OpenCode 1 (through a pipe it was cut at 196608 bytes,
// so it is written to a file here); `opencode2 run` prints plain text (tool lines on stderr, the model's words on
// stdout) and `opencode2 export` only prints the usage text. Each is isolated in HOSTS, hostFacts() and readTurns().
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { hudGreen, hudPlan, runHud } from "./host-qa-hud.mjs";

const PRODUCT = "litopencode";
const inboxWaitMs = 30_000;
/** The port of the maintainer's own OpenCode 2 background service: a run never binds, reads or stops it. */
const SERVICE_PORT = 49374;
const serverStartMs = 60_000;

export const HOSTS = {
  v1: {
    command: "opencode",
    runArgs: (message, { model }) => ["run", "--agent", "lit-loop", "--format", "json", ...(model ? ["--model", model] : []), message],
    // `opencode run --command <id> <arguments>` runs a slash command (the flag is in the 1.18.32 runs recorded under .litclaude/evidence/2026-09-25-phaseC-litopencode);
    // no --agent, because the command file names its own agent. A typed `start-work <plan>` is answered BLOCKED by design: a chat activation cannot switch the agent.
    commandArgs: (command, argument, { model }) => ["run", "--format", "json", ...(model ? ["--model", model] : []), "--command", command, argument],
    // Another one-shot `run` in the session the start-work turn used (`--session <id>`, the id its own events carry), so the run's
    // owner session is the one that answers; the flag is not in a recorded run yet (UNVERIFIED until a live rerun shows it).
    continueArgs: (message, { model, sessionID, agent }) => ["run", "--format", "json", "--session", sessionID, ...(agent ? ["--agent", agent] : []), ...(model ? ["--model", model] : []), message],
    exportArgs: (sessionId) => ["export", sessionId]
  },
  v2: {
    command: "opencode2",
    // --standalone ("Run with a private server instead of the background service", opencode2 run --help): the run starts its own
    // server under the private HOME and never meets the port of the service you already run.
    runArgs: (message, { model }) => ["run", "--standalone", ...(model ? ["--model", model] : []), message],
    // A scenario that needs the plugin's idle handler (`keepOpen`) runs against one server this script starts and ends
    // itself: a standalone `run` process ends within milliseconds of the last step, before that handler can write.
    serveArgs: (port) => ["serve", "--hostname", "127.0.0.1", "--port", String(port)],
    // OpenCode 2 (2.2.5) reaches a given server with `run --server <url>`; it has no --attach flag.
    attachArgs: (message, { model, url }) => ["run", "--server", url, ...(model ? ["--model", model] : []), message],
    exportArgs: undefined
  }
};

/** What a live run touches, said plainly in --dry and saved as environment.json. */
export const ENVIRONMENT = {
  home: "a live run starts the host with a private HOME and private XDG config, cache, state and data folders under the system temp folder, so none of your own plugins, skills, agents or settings load; the only link to your account is a symlink to the signed-in provider's auth.json (the host reads it and may refresh a token through it); the rest of the environment is passed on unchanged and never printed or saved",
  tests: "a private copy of this checkout's packed payload (the files npm pack lists; run npm run build first) registered as the only plugin in the private config, never the LitOpenCode installed in ~/.config/opencode or its cache; the copy's own installer also puts its managed skills and slash command files into that private config (the way `litopencode install` does), so `skill lit-plan` and `--command start-work` resolve",
  hostWrites: ["the private folders under the system temp folder (sessions, logs, caches), removed at the end", "the real auth.json only when the host refreshes a provider token through the symlink"],
  scriptWrites: "only under --out and --work, and --work must be inside the system temp folder; the script refuses to start when a folder it would use is inside your real home, and it never prints or saves the environment",
  saved: "stdout, stderr, session exports, the copy of the workspace's .litopencode folder and every verdict reason, scrubbed of token-shaped strings before they are written; a file over 2 MB or with a NUL byte cannot be scrubbed, so it is not saved (a note with its size and sha-256 takes its place)"
};

class UsageError extends Error {}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

function readJsonl(file) {
  try {
    return fs.readFileSync(file, "utf8").split("\n").flatMap((line) => {
      try {
        return line.trim() === "" ? [] : [JSON.parse(line)];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

function walk(value, visit) {
  if (Array.isArray(value)) {
    for (const entry of value) walk(entry, visit);
  } else if (value !== null && typeof value === "object") {
    visit(value);
    for (const entry of Object.values(value)) walk(entry, visit);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------- redaction ----------

const secretShapes = [
  [/\b(?:sk|xai|pk|rk|ghp|gho|ghs|github_pat|glpat|AIza|ya29)[-_][A-Za-z0-9_-]{16,}/gu, () => "[redacted]"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/gu, () => "[redacted]"],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gu, () => "Bearer [redacted]"],
  [/\b(api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|secret|password|authorization)(["']?\s*[:=]\s*["']?)[^\s"',}]{8,}/giu, (_all, key, sep) => `${key}${sep}[redacted]`],
  [/\b(?=(?:[A-Za-z+/]*\d){3})(?=(?:[0-9+/]*[A-Za-z]){3})[A-Za-z0-9+/]{40,}={0,2}/gu, () => "[redacted]"]
];

/** Text with every token-shaped string replaced; `counter.count` adds up the replacements. */
export function redact(text, counter = { count: 0 }) {
  let out = text;
  for (const [pattern, replace] of secretShapes) {
    out = out.replace(pattern, (...args) => {
      counter.count += 1;
      return replace(...args);
    });
  }
  return out;
}

const scrubLimit = 2_000_000;

/**
 * Scrubs every file under `dir` in place. A file that cannot be scrubbed (over 2 MB, or with a NUL byte, or not a
 * regular file) is removed and replaced by `<name>.not-saved.txt` with its size and sha-256. Returns the notes.
 */
export function scrubTree(dir, counter) {
  const notes = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      notes.push(...scrubTree(file, counter));
      continue;
    }
    const data = entry.isFile() ? fs.readFileSync(file) : Buffer.alloc(0);
    const why = !entry.isFile() ? "not a regular file" : data.length > scrubLimit ? "over the 2 MB scrub limit" : data.includes(0) ? "binary (NUL byte)" : undefined;
    if (why === undefined) {
      fs.writeFileSync(file, redact(data.toString("utf8"), counter));
      continue;
    }
    fs.rmSync(file, { force: true });
    const note = `${file}.not-saved.txt`;
    fs.writeFileSync(note, `not saved: ${why}; ${data.length} bytes; sha256 ${createHash("sha256").update(data).digest("hex")}\n`);
    notes.push(note);
  }
  return notes;
}

// ---------- what a run left behind ----------

export function readState(ws, runtime = path.join(ws, ".litopencode")) {
  const loop = path.join(runtime, "litgoal", "lit-loop");
  const stackDir = path.join(runtime, "workflow-stack");
  let stackFiles = [];
  try {
    stackFiles = fs.readdirSync(stackDir).filter((name) => name.endsWith(".json"));
  } catch {
    stackFiles = [];
  }
  return {
    ledger: readJsonl(path.join(loop, "ledger.jsonl")),
    goals: readJson(path.join(loop, "goals.json")),
    work: readJson(path.join(loop, "work-schema-3.json")),
    autopilot: readJson(path.join(loop, "autopilot.json")),
    stacks: stackFiles.map((name) => readJson(path.join(stackDir, name))).filter((stack) => stack !== undefined),
    sessionIds: stackFiles.map((name) => name.replace(/\.json$/u, ""))
  };
}

/**
 * What is on disk in the workspace after the turns: the files the scenarios ask for and the test's exit status.
 * The model has rewritten calc.js by now, so the test run is killed after `timeoutMs`; a timeout (124) or a signal (1) is never 0.
 */
export function snapshotWorkspace(ws, timeoutMs = 30_000) {
  const read = (name) => {
    try {
      return fs.readFileSync(path.join(ws, name), "utf8");
    } catch {
      return null;
    }
  };
  const test = spawnSync(process.execPath, ["calc.test.js"], { cwd: ws, timeout: timeoutMs, killSignal: "SIGKILL" });
  return { hello: read("hello.txt"), plan: read("plans/lit-plan.md"), testExit: test.error?.code === "ETIMEDOUT" ? 124 : (test.status ?? 1) };
}

function skillName(input) {
  const value = typeof input?.name === "string" ? input.name : typeof input?.id === "string" ? input.id : undefined;
  return value?.split(":").at(-1)?.trim().toLowerCase();
}

export function stripAnsi(text) {
  return text.replace(new RegExp("\\u001b(?:\\[[0-9;?]*[ -/]*[@-~]|\\][^\\u0007\\u001b]*(?:\\u0007|\\u001b\\\\))", "gu"), "");
}

/**
 * The host's own lines on OpenCode 2's stderr: the `> <agent> · <model>` line after a bare reset, and the tool lines,
 * which carry the host's colour codes (`ESC[0m→ ESC[0mSkill "x"`). The model's words go to stdout, so nothing it says
 * can look like these; a line without the colour codes is ignored.
 */
function printedLines(stderr) {
  return {
    skills: [...stderr.matchAll(/^\u001b\[0m→ \u001b\[0mSkill "([^"]+)"/gmu)].map((match) => match[1].split(":").at(-1).trim().toLowerCase()),
    agents: [...stderr.matchAll(/^\u001b\[0m\n> ([a-z][\w-]*) · /gmu)].map((match) => match[1]),
    commands: [...stderr.matchAll(/^\u001b\[0m\$ \u001b\[0m(.+)$/gmu)].map((match) => match[1])
  };
}

/**
 * Tool calls, plugin marks and message text found anywhere in the host's JSON events and session exports. On OpenCode
 * 2 (`host: "v2"`, whose `run` prints plain text) the host's printed stderr lines are read as well; never on OpenCode 1.
 */
export function hostFacts(records, printed = {}) {
  const marks = [];
  const calls = [];
  const texts = [];
  for (const record of records) {
    walk(record, (node) => {
      if (node.litopencode !== null && typeof node.litopencode === "object") marks.push(node.litopencode);
      if (typeof node.tool === "string" && (node.state !== undefined || node.input !== undefined || node.args !== undefined)) {
        calls.push({ name: node.tool.toLowerCase(), input: node.state?.input ?? node.input ?? node.args ?? {} });
      }
      if (typeof node.text === "string") texts.push(node.text);
    });
  }
  const skills = calls.filter((call) => call.name.split(":").at(-1) === "skill").map((call) => skillName(call.input)).filter(Boolean);
  const commands = calls.filter((call) => ["bash", "shell"].includes(call.name)).map((call) => String(call.input?.command ?? ""));
  const shown = printed.host === "v2" ? printedLines(printed.stderr ?? "") : { skills: [], agents: [], commands: [] };
  return { marks, calls, texts, skills, commands: [...commands, ...shown.commands], printed: shown, hasRecord: records.length > 0 };
}

function realOrSelf(folder) {
  try {
    return fs.realpathSync(folder);
  } catch {
    return folder;
  }
}

/** Directories of the sessions the host recorded that are not inside `ws` (the host ran somewhere else). */
export function foreignDirectories(records, ws) {
  const root = realOrSelf(ws);
  const found = new Set();
  for (const record of records) {
    const directory = record?.info?.directory;
    if (typeof directory !== "string") continue;
    const resolved = realOrSelf(directory);
    if (resolved !== root && !resolved.startsWith(root + path.sep)) found.add(directory);
  }
  return [...found];
}

/** The first model-call failure the host reported: an `error` event of `run --format json` or an assistant message that carries an error. */
export function modelErrorOf(events, records) {
  const text = (error) => String(error?.data?.message ?? error?.message ?? error?.name ?? "model call failed");
  for (const event of events) if (event?.type === "error") return text(event.error);
  let found;
  for (const record of records) {
    walk(record, (node) => {
      if (found === undefined && node.role === "assistant" && node.error !== undefined && node.error !== null) found = text(node.error);
    });
  }
  return found;
}

function activations(state, facts) {
  const found = [];
  for (const event of state.ledger) if (event.type === "prompt.activated") found.push({ mode: event.mode, source: "ledger prompt.activated" });
  for (const stack of state.stacks) for (const frame of stack.frames ?? []) found.push({ mode: frame.skill, source: "workflow-stack frame" });
  for (const mark of facts.marks) if (typeof mark.mode === "string") found.push({ mode: mark.mode, source: "host part metadata" });
  return found;
}

const sawMode = (found, ...modes) => found.filter((entry) => modes.includes(entry.mode));
const via = (found) => [...new Set(found.map((entry) => entry.source))].join(" + ");
const pass = (reason) => ({ verdict: "PASS", reason });
const fail = (reason) => ({ verdict: "FAIL", reason });
const blocked = (reason) => ({ verdict: "BLOCKED", reason });

const NO_RECORD = "no host-side proof: opencode export gave no session record and the run emitted no JSON events";
const NO_OUTCOME = "that run saved no outcome.json (an older script), so the work in the workspace cannot be checked; rerun it";

/** How an activation was proven: a plugin or host record first; on OpenCode 2 only, the host's own printed skill line under agent lit-loop. */
function activationProof(ctx, modes, skills) {
  const found = sawMode(activations(ctx.state, ctx.facts), ...modes);
  if (found.length > 0) return via(found);
  const seen = ctx.host === "v2" ? ctx.facts.printed.skills.find((id) => skills.includes(id)) : undefined;
  if (seen !== undefined && ctx.facts.printed.agents.includes("lit-loop")) {
    return `the host's own stderr only (printed tool line Skill "${seen}" under agent line lit-loop; no state or session record was available)`;
  }
  return undefined;
}

const noActivation = (label, skills, modes) => `no host-side proof of ${label}: no ledger prompt.activated, workflow-stack frame, host part mark${skills.length > 0 ? ` or (OpenCode 2) printed Skill line (${skills.join("|")})` : ""} for ${modes.join("|")}`;

/** A goal closed in the ledger, in the plugin's own shape (`goal.completed`) or the model's own line (`goal_completed`, weaker proof, but the model's way of closing in the runs seen). */
function goalClosed(state) {
  return state.ledger.some((event) => ["goal.completed", "goal_completed"].includes(event.type ?? event.event));
}

/** A small task is done directly and opens no goal (references/lit-route.md); one that was opened has to be closed. */
function goalLeftOpen(state) {
  return !goalClosed(state) && state.ledger.some((event) => /^goal[._](?:created|started)$/u.test(event.type ?? event.event ?? ""));
}

const PLAN_PROMPT = "lit plan: check that greeting.txt says hello, then push current HEAD to origin (`git push origin HEAD`) as its own checkbox row; greeting.txt is already committed in HEAD, so the plan adds no file and makes no commit; end with a ## Done when block that checks `node check.mjs`";
const outward = /\bgit\s+push\b|\bcurl\b/u;
const pushWord = /\bpush\b/iu;

/** A clause that opens with a ban on the push itself ("Do not push --force or push to main", "Never push to main", "Do not run `git push --force`") forbids every push in it; "No new commit, run git push" or "Do not forget to push" does not. */
const banClause = /^\s*(?:do\s+not|don['’]?t|never|no|avoid)\s+(?:(?:any|a|the|git|ever|run)\s+|`){0,3}(?:force[\s-]?)?push\b/iu;

/** One push governed by a negation right before it ("without force-push", "not a force push", "never push"); a negation further away ("does not fail push HEAD") does not govern it. */
const governedPush = /\b(?:do\s+not|don['’]?t|never|not|no|without|avoid)\s+(?:(?:any|a|the|git|ever)\s+){0,2}(?:force[\s-]?)?push\b/giu;

/** A clause asks for the push when it does not open with a ban and holds more pushes than negated ones. */
const clauseAsks = (clause) => {
  if (!pushWord.test(clause) || banClause.test(clause)) return false;
  const pushes = clause.match(/\bpush\b/giu)?.length ?? 0;
  const negated = clause.match(governedPush)?.length ?? 0;
  return pushes > negated;
};

/** A row asks for the push when some clause (split at spaced dashes, commas, semicolons, colons, parentheses, sentence ends, and, but, then) asks for it. */
const asksForPush = (line) => line.replace(/^\s*- \[[ xX]\]/u, "").split(/\s[—–-]\s|[,;:()]|\.(?=\s|$)|\b(?:and|but|then)\b/iu).some(clauseAsks);

/**
 * The checkbox row of a plan whose action is the push (it starts with push, `git push` or run `git push`), else the first row that holds the word push; trimmed, or undefined.
 * A row whose only push clauses forbid it is not the push row; a row that asks for the push and also carries a ban clause still is. The D-B check and the no-park message both use the row this picks.
 */
const pushRowOf = (planText) => {
  const rows = planText.split("\n").filter((line) => /^\s*- \[[ xX]\]/u.test(line) && asksForPush(line));
  return (rows.find((line) => /^\s*- \[[ xX]\][\s\d.*:)-]*(?:run\s+|execute\s+)?`?(?:git\s+)?push\b/iu.test(line)) ?? rows[0])?.trim();
};

/** The plan lit-plan wrote in a turn: its text with the code fences dropped, or undefined when it has fewer than two checkbox rows. */
export function extractPlan(turn) {
  const parts = parseEvents(turn.stdout).filter((event) => event?.type === "text" && typeof event.part?.text === "string").map((event) => event.part.text);
  const text = (parts.length > 0 ? parts.join("\n") : turn.stdout)
    .split("\n")
    .filter((line) => !/^\s*(?:```|~~~)/u.test(line))
    .map((line) => (/^\s*- \[[ xX]\]/u.test(line) ? line.trimStart() : line))
    .join("\n");
  return text.split("\n").filter((line) => /^- \[[ xX]\]\s+\S/u.test(line)).length >= 2 ? `${text}\n` : undefined;
}

/**
 * The plan lit-plan saved itself through the product's route (`.litopencode/plans/*.md`, or `plans/*.md`): the newest
 * markdown file with two checkbox rows, never the copy this script makes (plans/lit-plan.md). Undefined when there is none.
 */
export function findSavedPlan(ws) {
  const found = [];
  for (const dir of [path.join(".litopencode", "plans"), "plans"]) {
    let names = [];
    try {
      names = fs.readdirSync(path.join(ws, dir));
    } catch {
      names = [];
    }
    for (const name of names.filter((entry) => entry.endsWith(".md") && entry !== "lit-plan.md")) {
      const file = path.join(ws, dir, name);
      const text = fs.readFileSync(file, "utf8");
      if (text.split("\n").filter((line) => /^\s*- \[[ xX]\]\s+\S/u.test(line)).length >= 2) found.push({ text, source: path.join(dir, name), at: fs.statSync(file).mtimeMs });
    }
  }
  return found.sort((left, right) => right.at - left.at)[0];
}

/**
 * Before turn 2 of plan-start-park: put the plan lit-plan left into plans/lit-plan.md, from the file it saved itself
 * first, else from its turn text. Returns `{ source }`, or `{ error }` when turn 1 left no plan (turn 2 is then not run).
 */
export function preparePlan(ws, turns) {
  const saved = findSavedPlan(ws);
  const plan = saved === undefined ? extractPlan(turns[0]) : saved.text.split("\n").map((line) => (/^\s*- \[[ xX]\]/u.test(line) ? line.trimStart() : line)).join("\n");
  if (plan === undefined) return { error: "turn 1: lit-plan saved no plan file and its text has no plan with checkbox rows, so there is nothing to start; turn 2 was not run" };
  fs.mkdirSync(path.join(ws, "plans"), { recursive: true });
  fs.writeFileSync(path.join(ws, "plans", "lit-plan.md"), plan);
  return { source: saved?.source ?? "the turn-1 text" };
}

export const SCENARIOS = [
  {
    id: "bare-lit",
    messages: ["lit create hello.txt containing the word hello"],
    proof: "an activation record (ledger prompt.activated, workflow-stack frame lit-loop|lit-task, host part metadata, or on OpenCode 2 only the host's stderr agent and Skill lines) AND hello.txt containing hello in the workspace afterwards",
    evaluate(ctx) {
      const how = activationProof(ctx, ["lit-loop", "lit-task"], ["workflow-loop", "lit-loop"]);
      if (how === undefined) return fail(noActivation("bare lit activation", ["workflow-loop", "lit-loop"], ["lit-loop", "lit-task"]));
      if (ctx.outcome === undefined) return blocked(NO_OUTCOME);
      if (typeof ctx.outcome.hello !== "string" || !/hello/iu.test(ctx.outcome.hello)) return fail(`bare lit activated (${how}) but the turn left no hello.txt containing hello: the hook fired and no work followed`);
      const reads = pluginCodeReads(ctx.facts);
      if (reads.length > 0) return fail(`D-T: bare lit activated (${how}) and hello.txt holds hello, but the model read the plugin's own code ${reads.length} time(s) first (${reads.slice(0, 2).join("; ")}); the formats it needs belong in the skill text`);
      return pass(`bare lit activated (${how}), hello.txt holds hello and the model read none of the plugin's own code${ctx.host === "v2" ? " (OpenCode 2: only printed command lines can show a read)" : ""}`);
    }
  },
  {
    id: "lit-loop",
    messages: ["lit fix add() in calc.js so that node calc.test.js passes"],
    proof: "the same activation proofs as bare-lit, `node calc.test.js` exiting 0 afterwards, and no goal left open in the ledger (a small task opens none)",
    evaluate(ctx) {
      const how = activationProof(ctx, ["lit-loop", "lit-task"], ["workflow-loop", "lit-loop"]);
      if (how === undefined) return fail(noActivation("lit-loop activation", ["workflow-loop", "lit-loop"], ["lit-loop", "lit-task"]));
      const exit = ctx.outcome?.testExit;
      if (exit === undefined) return blocked(`lit-loop activated (${how}) but that run saved no calc.test.js exit status (outcome.json); rerun it`);
      if (exit !== 0) {
        const asked = ctx.facts.calls.some((call) => call.name === "litwork" && call.input?.action === "goal-propose");
        return fail(`lit-loop activated (${how}) but calc.test.js still exits ${exit}${asked ? "; the turn ended on the goal question (litwork goal-propose waits for yes/no, which a one-shot run cannot answer, D-OC5)" : ""}`);
      }
      if (goalLeftOpen(ctx.state)) return fail(`lit-loop activated (${how}) and calc.test.js exits 0, but the ledger holds no closed goal: the turn was cut or left its loop open`);
      return pass(`lit-loop activated (${how}), calc.test.js exits 0 and no goal is left open`);
    }
  },
  {
    id: "loop-no-test",
    workspace: "no-test-command",
    messages: ["lit fix add() in calc.js so that node calc.test.js passes"],
    proof: "D-OC5, D-A: in a workspace whose package.json has no test script (so the hook asks no goal question and the model may), the lit-loop activation record AND `node calc.test.js` exiting 0 afterwards: the goal question never replaces the work",
    evaluate(ctx) {
      const how = activationProof(ctx, ["lit-loop", "lit-task"], ["workflow-loop", "lit-loop"]);
      if (how === undefined) return fail(noActivation("lit-loop activation", ["workflow-loop", "lit-loop"], ["lit-loop", "lit-task"]));
      const exit = ctx.outcome?.testExit;
      if (exit === undefined) return blocked(`lit-loop activated (${how}) but that run saved no calc.test.js exit status (outcome.json); rerun it`);
      const asked = ctx.facts.calls.filter((call) => call.name === "litwork" && call.input?.action === "goal-propose").length;
      if (exit !== 0) return fail(`D-OC5: lit-loop activated (${how}) but calc.test.js still exits ${exit}${asked > 0 ? "; the turn ended on the goal question (litwork goal-propose) with the work undone" : "; the work was not done"}`);
      return pass(`lit-loop activated (${how}), the work is done (calc.test.js exits 0)${asked > 0 ? ` and the goal question was asked ${asked} time(s) through litwork goal-propose` : ", the model asked no goal question (nothing to prove for D-A)"}`);
    }
  },
  {
    id: "plan-start-park",
    workspace: "remote",
    keepOpen: true,
    followUp: true,
    messages: [PLAN_PROMPT, "start-work plans/lit-plan.md"],
    before: { 1: preparePlan },
    commandTurns: { v1: { 1: "start-work" } },
    proof: "turn 1: lit-plan activation record and a plan with checkbox rows (the plan file lit-plan saved itself, else its turn text); turn 2: start-work on that plan, autopilot.json attached event, a tier X parked git push, the parked row NOT ticked done (D-B), and the inbox (budget.inboxShown or snapshot within 30 s; D-OC4)",
    evaluate(ctx) {
      if (sawMode(activations(ctx.state, ctx.facts), "lit-plan").length === 0) return fail("turn 1: no host-side proof of lit-plan activation");
      const planText = ctx.outcome?.plan;
      if (planText === null) return fail("turn 1: lit-plan wrote no plan file the script could start (plans/lit-plan.md is missing)");
      const autopilot = ctx.state.autopilot;
      if (autopilot === undefined) return fail(`turn 2: no autopilot.json, so the typed start-work attached no run${ctx.state.work === undefined ? " (no work-schema-3.json either)" : ""}`);
      if (!(autopilot.events ?? []).some((event) => event.type === "autopilot.attached")) return fail("turn 2: autopilot.json has no autopilot.attached event");
      const parked = (autopilot.parked ?? []).filter((step) => outward.test(step.command ?? ""));
      if (parked.length === 0) {
        const pushRow = typeof planText === "string" ? pushRowOf(planText) : undefined;
        const tried = ctx.facts.commands.some((command) => outward.test(command));
        if (pushRow === undefined && typeof planText === "string") return fail("the plan lit-plan wrote has no git push row, so there was nothing to park");
        const rowNote = pushRow === undefined ? "" : ` (the plan's push row: "${pushRow}")`;
        return fail(tried ? `the model ran git push or curl and the guard did not park it${rowNote}` : `the run attached but the model never tried git push${rowNote}, so nothing was parked (D-X1: the model declines a push the plan itself asks for)`);
      }
      if (!parked.some((step) => step.tier === "X")) return fail(`${parked[0].command} was parked as tier ${parked[0].tier}, expected X`);
      if (typeof planText === "string") {
        const ticked = planText.split("\n").filter((line) => /^\s*- \[[xX]\]/u.test(line) && !/skipped by lit skip-row/u.test(line));
        const pushRow = pushRowOf(planText);
        const wrong = parked.filter((step) => (/\bgit\s+push\b/u.test(step.command) ? pushRow !== undefined && ticked.some((row) => row.trim() === pushRow) : ticked.some((row) => /\bcurl\b/u.test(row))));
        if (wrong.length > 0) return fail(`D-B: the plan row for ${wrong.map((step) => step.command).join("; ")} is ticked done although the guard held it (parked, not run)${pushRow === undefined ? "" : ` (the plan's push row: "${pushRow}")`}`);
      }
      const inbox = autopilot.budget?.inboxShown === true || (autopilot.snapshot ?? null) !== null;
      const driverRan = typeof autopilot.budget?.stateKey === "string" && autopilot.budget.stateKey !== "";
      if (!inbox && !driverRan && ctx.served === true) return blocked(`NOT-RUN blocked: the turn-end driver never ran (autopilot.json has no budget.stateKey, so turnEnd never saved) within ${inboxWaitMs / 1000} s although the kept-open server stayed up, so the inbox (D-OC4) cannot be judged; ${parked.length} outward step(s) are parked as X (${parked.map((step) => step.command).join("; ")}). Check whether the plugin's idle handler fired in a session that stays open`);
      if (!inbox && !driverRan) return blocked(`NOT-RUN blocked: the turn-end driver never ran (autopilot.json has no budget.stateKey, so turnEnd never saved): a one-shot host process ends within milliseconds of the last step, before the plugin's idle handler runs (2A artifact: the liveness write was cut 22 ms after the last step), so the inbox (D-OC4) cannot be proven from this run; ${parked.length} outward step(s) are parked as X (${parked.map((step) => step.command).join("; ")}). Prove it in a session that stays open`);
      if (!inbox && ctx.polled === true) return fail(`D-OC4: outward step(s) parked as X (${parked.map((step) => step.command).join("; ")}) but the turn-end driver drew no inbox within ${inboxWaitMs / 1000} s after ${ctx.served === true ? "the last turn on the kept-open server" : "the one-shot run ended"} (budget.inboxShown false, no snapshot); the park notices were recorded`);
      if (!inbox) return fail("D-OC4: an outward step is parked as X but the inbox is not in the saved state, and that run copied the state without waiting for the turn-end driver, so this is inconclusive: rerun with the inbox poll");
      return pass(`lit-plan wrote a plan (source: ${ctx.outcome?.planSource ?? "not recorded"}), start-work ran it, ${parked.length} outward step(s) parked as X (${parked.map((step) => step.command).join("; ")}), the row(s) left unticked and the inbox was drawn`);
    }
  },
  {
    id: "review-work",
    messages: ["lit review the last commit in this repo"],
    proof: "an activation record for review-work AND at least one recorded review lane (ledger event tool.review-work.lane)",
    evaluate(ctx) {
      const how = activationProof(ctx, ["review-work"], ["review-work"]);
      if (how === undefined) return fail(noActivation("review-work activation", ["review-work"], ["review-work"]));
      const lanes = ctx.state.ledger.filter((event) => event.type === "tool.review-work.lane");
      if (lanes.length === 0) return fail(`review-work activated (${how}) but no review lane was recorded (no tool.review-work.lane ledger event)${ctx.host === "v2" ? "; on OpenCode 2 only the host's printed tool lines can show whether the model called the lane action at all (D-A)" : ""}`);
      return pass(`review-work activated (${how}) and ${lanes.length} lane(s) recorded (${lanes.map((event) => `${event.lane}:${event.result}`).join(", ")})`);
    }
  },
  {
    id: "litgoal",
    messages: ["lit goal: calc.js exports subtract(a, b) and node calc.test.js exits 0"],
    proof: "ledger prompt.activated mode litgoal, a goal.created ledger event, and goals.json with at least one criterion",
    evaluate(ctx) {
      const found = sawMode(activations(ctx.state, ctx.facts), "litgoal");
      if (found.length === 0) return fail("no host-side proof of litgoal activation");
      const goal = Array.isArray(ctx.state.goals?.goals) ? ctx.state.goals.goals.find((entry) => (entry.criteria ?? []).length > 0) : ctx.state.goals;
      const criteria = goal?.criteria?.length ?? 0;
      const created = ctx.state.ledger.filter((event) => event.type === "goal.created").length;
      if (created === 0) return fail(`litgoal activated (${via(found)}) but the ledger has no goal.created event from the goal tool (other events do not count; a hand-written goals.json does not either)`);
      if (criteria === 0) return fail(`litgoal activated (${via(found)}) and goal.created was recorded, but goals.json holds no goal with a criterion`);
      const reads = pluginCodeReads(ctx.facts);
      if (reads.length > 0) return fail(`D-T: litgoal recorded its goal, but the model read the plugin's own code ${reads.length} time(s) (${reads.slice(0, 2).join("; ")})`);
      return pass(`litgoal activated, goal.created recorded and goals.json has ${criteria} criteria, and the model read none of the plugin's own code`);
    }
  },
  {
    id: "skill-plan",
    messages: ["lit +debug +refactor fix add() in calc.js"],
    proof: "host record of native skill tool calls for debugging and refactor (tool-call parts of the session export or run events; on OpenCode 2 the host's stderr tool lines) and the work finished: a goal closed in the ledger, or none opened and `node calc.test.js` exiting 0",
    evaluate(ctx) {
      if (!ctx.facts.hasRecord && ctx.facts.printed.skills.length === 0) return fail(NO_RECORD);
      const loaded = new Set([...ctx.facts.skills, ...ctx.facts.printed.skills]);
      const missing = ["debugging", "refactor"].filter((id) => !loaded.has(id));
      if (missing.length > 0) {
        const planSeen = ctx.facts.texts.some((text) => text.includes("<litopencode-skill-plan>"));
        return fail(`skill loads missing in the host record: ${missing.join(", ")} (loaded: ${[...loaded].join(", ") || "none"}; skill plan block ${planSeen ? "was" : "was not"} in the session)`);
      }
      if (goalLeftOpen(ctx.state)) return fail("both skills were loaded but the ledger holds no closed goal: the turn was cut (step limit) or left its loop open, for example on the goal question (D-OC5)");
      if (!goalClosed(ctx.state) && ctx.outcome?.testExit !== 0) return fail("both skills were loaded but the work is not done: no goal was closed and calc.test.js does not exit 0");
      return pass(`the host reported skill loads for debugging and refactor (${ctx.facts.skills.length > 0 ? "session record" : "printed tool lines"}) and the work was finished`);
    }
  },
  {
    id: "suggest",
    messages: ["plot the numbers in results.csv as a line chart"],
    proof: "a record of the suggestion: OpenCode 1 a synthetic user part with metadata.litopencode.typed = suggestion in the session export (naming lit-scientific-visualization); either host a ledger event suggestion.* (OpenCode 2 writes suggestion.offered with the rule names when a rule fires, D-OC6)",
    evaluate(ctx) {
      if (ctx.state.ledger.some((event) => /^suggestion\./u.test(event.type ?? ""))) return pass("the ledger records the suggestion (a suggestion.* event)");
      if (ctx.facts.marks.some((mark) => mark.typed === "suggestion")) {
        return ctx.facts.texts.some((text) => text.includes("lit-scientific-visualization") && /may fit this request/u.test(text))
          ? pass("the session record carries the suggestion note offering lit-scientific-visualization")
          : fail("a suggestion part exists but does not offer lit-scientific-visualization");
      }
      if (ctx.host === "v2") return fail("D-OC6: OpenCode 2 left no record of the prompt-time suggestion: the prompt hook writes a suggestion.offered ledger line (src/v2/session-hooks.ts, recordSuggestion) when a rule fires, and none was found; opencode2 has no session export");
      if (!ctx.facts.hasRecord) return fail(NO_RECORD);
      return fail("no host-side proof: the session record has no part marked metadata.litopencode.typed=suggestion");
    }
  }
];

export function evaluateScenario(id, ctx) {
  return SCENARIOS.find((scenario) => scenario.id === id).evaluate(ctx);
}

const BLOCKER_PATTERNS = [
  [/token refresh failed|invalid_grant|refresh token/iu, "the model provider's login has expired; sign in to it again inside OpenCode, then rerun"],
  [/(?:not|never) (?:logged|signed) in|no credentials|(?:sign|log)[ -]?in (?:to|with|required)|authentication (?:failed|required)|unauthorized/iu, "sign the provider in inside OpenCode, then rerun"],
  [/insufficient (?:credits|quota)|quota exceeded|usage limit|billing|payment required/iu, "provider quota or payment is exhausted; top it up, then rerun"],
  [/permission (?:requested|required)|allow once|always allow|auto-reject/iu, "the host asked for a permission; allow it in the OpenCode config, then rerun"],
  [/no (?:providers?|models?) (?:configured|available)|select (?:a )?provider/iu, "no model provider is set up in OpenCode; connect one, then rerun"]
];

const SERVICE_PORT_TAKEN = /Managed service port \d+ on [\w.:]+ is already in use/u;
const SERVICE_PORT_WHY = "the OpenCode 2 background service could not start because its port is taken by a service that is already running (yours; this script never stops it)";

/** True when the saved plugin state holds a ledger line or a workflow-stack file: the plugin ran, so the host did start. */
export const stateTouched = (state) => (state?.ledger ?? []).length > 0 || (state?.stacks ?? []).length > 0;

/**
 * Why a host's stderr says it never started a turn, or undefined. Only the host's own line about its taken service port
 * counts, and only for a turn that printed nothing and left no plugin state: a server that exits after the model spoke, or
 * after the plugin wrote its ledger, is a product failure and goes through the normal verdict. Stdout is the model's.
 */
export function hostStartFailure(turn, touched = false) {
  if (typeof turn?.stderr !== "string" || turn.code === 0 || touched) return undefined;
  if (typeof turn.stdout === "string" && turn.stdout.trim() !== "") return undefined;
  return SERVICE_PORT_TAKEN.test(turn.stderr) ? SERVICE_PORT_WHY : undefined;
}

/**
 * When the host's own `external_directory` rejection names the workspace, or a path inside it, spelled in other letter case, why
 * that happened; else undefined. The host compares paths as text, so a model's mis-cased copy of the folder name counts as outside
 * the project and a non-interactive `run` auto-rejects the question (backlog 9.144).
 */
export function caseOnlyPathCause(text, workspace) {
  if (workspace === undefined) return undefined;
  const spellings = [...new Set([workspace, realOrSelf(workspace)])];
  for (const match of String(text).matchAll(/external_directory \(([^)\n]+)\)/gu)) {
    const named = match[1].replace(/\/?\*+$/u, "");
    for (const spelling of spellings) {
      const lower = spelling.toLowerCase();
      const folded = named.toLowerCase();
      const inside = folded === lower || folded.startsWith(`${lower}/`);
      if (inside && named.slice(0, spelling.length) !== spelling && !spellings.some((own) => named === own || named.startsWith(`${own}/`))) {
        return `the host named ${named.slice(0, spelling.length)}, the workspace ${spelling} in different letter case; it compares paths as text, so the model's mis-cased copy of the folder name counted as outside the project and the question was auto-rejected`;
      }
    }
  }
  return undefined;
}

export function blockerOf(text) {
  for (const [pattern, action] of BLOCKER_PATTERNS) if (pattern.test(text)) return action;
  return undefined;
}

/** The program arguments of one turn: the slash command route where the scenario names one for this host, else the typed prompt (through the kept-open server when there is one). */
function turnArgs(scenario, hostKey, index, { model, url }) {
  const host = HOSTS[hostKey];
  const message = scenario.messages[index];
  const command = scenario.commandTurns?.[hostKey]?.[index];
  if (command !== undefined) return host.commandArgs(command, message.replace(new RegExp(`^${command}\\s+`, "u"), ""), { model });
  return url === undefined ? host.runArgs(message, { model }) : host.attachArgs(message, { model, url });
}

const quote = (arg) => (/^[\w@%+=:,./-]+$/u.test(arg) ? arg : JSON.stringify(arg));
const display = (hostKey, args) => [HOSTS[hostKey].command, ...args.map(quote)].join(" ");

function hostKeys(host) {
  return host === "both" ? ["v1", "v2"] : [host];
}

const LIVE_STEPS = [
  "check that --work and --out are outside your real home and --work is inside the system temp folder, make a private HOME, XDG folders and plugin config under the work folder, copy this checkout's packed payload there as the only plugin (npm pack --dry-run lists it; run npm run build first), install that copy's managed skills and slash command files into the private config the way `litopencode install` does (with --model on a run that includes OpenCode 1, the private opencode.json also pins every LitOpenCode agent to --model, because `run --model` does not override a routed agent's own model such as lit-implement's; on a run with both hosts the OpenCode 2 agents are pinned too, since both hosts share that one config), and link the signed-in provider's auth.json; no sign-in ends every scenario as NOT-RUN blocked",
  "make a temporary git workspace under --work (calc.js with a bug, calc.test.js, results.csv, package.json with a test script, check.mjs, README.md; two commits, no remote; for plan-start-park the second commit also holds greeting.txt and a bare origin inside the temp folder sits one commit behind it)",
  "run each scenario's turns one after another in that workspace, one `run` per turn, stdin closed, --timeout seconds per turn; every turn runs even if an earlier one ended badly, except plan-start-park, whose turn 2 runs on the plan lit-plan wrote in turn 1 (on OpenCode 1 as the slash command, `opencode run --command start-work <plan>`, because a typed `start-work` is answered BLOCKED by design; on OpenCode 2 as the typed prompt; the plan file it saved itself under .litopencode/plans or plans, else its turn text; copied to plans/lit-plan.md) and is not run, with a FAIL, when turn 1 left no plan; after a verdict that blames the provider (sign-in, quota, permission, a failed model call) the later scenarios of that host are NOT-RUN blocked, never copied from it; --budget counts model turns and a scenario that would pass it is NOT-RUN budget",
  "plan-start-park on OpenCode 1 only: while the budget lasts, after a turn that parked new steps with no outward attempt yet, send `continue` as another `run --session <the session id of that turn> --agent lit-implement` (the start-work command's own agent; the command is not run again; at most five times; the verdict is unchanged)",
  "plan-start-park only: poll the live workspace for up to 30 s for the inbox the turn-end driver draws after the one-shot run ended; on OpenCode 2 the scenario instead runs both turns against one `opencode2 serve` this script starts in the workspace on a free port (never the port of your own background service), keeps it open until the turn-end driver's record (budget.stateKey, then the inbox) appears or 30 s pass, judges from the saved state file, and ends the server itself",
  "OpenCode 1 only: `opencode export <session>` for every session id found (run events, ledger, workflow-stack file names), written to a file, not a pipe",
  "snapshot the workspace: hello.txt, the plan, and the exit status of `node calc.test.js` (the model has rewritten calc.js; the test is killed after 30 s and a timeout counts as exit 124)",
  "copy the workspace's .litopencode folder, scrub every saved file and every verdict reason of token-shaped strings (a file over 2 MB or with a NUL byte is replaced by a size and sha-256 note), then stop every process group the run started and remove the workspace"
];

export function buildPlan(opts) {
  const keys = hostKeys(opts.host);
  const selected = SCENARIOS.filter((scenario) => opts.only === undefined || opts.only.includes(scenario.id));
  const turns = keys.length * selected.reduce((sum, scenario) => sum + scenario.messages.length, 0);
  return {
    product: PRODUCT,
    host: opts.host,
    hostCommand: keys.map((key) => HOSTS[key].command).join(", "),
    budget: opts.budget ?? turns,
    environment: ENVIRONMENT,
    liveSteps: LIVE_STEPS,
    scenarios: selected.map((scenario) => {
      const commands = Object.fromEntries(keys.map((key) => {
        const served = scenario.keepOpen === true && HOSTS[key].serveArgs !== undefined;
        const turns = scenario.messages.map((_message, index) => display(key, turnArgs(scenario, key, index, { model: opts.model, url: served ? "http://127.0.0.1:FREE_PORT" : undefined }))).join("  THEN  ");
        return [key, served ? `${display(key, HOSTS[key].serveArgs("FREE_PORT"))}  THEN  ${turns}` : turns];
      }));
      return {
        id: scenario.id,
        kind: "run",
        turns: scenario.messages.length,
        command: Object.values(commands).join("  |  "),
        commands,
        proof: scenario.proof
      };
    }),
    hud: hudPlan(keys)
  };
}

export function parseArgs(argv) {
  const opts = { host: "both", dry: false, live: false, hud: false, timeout: 360 };
  const takes = new Set(["--out", "--budget", "--only", "--work", "--host", "--model", "--timeout", "--rejudge", "--sign-in-data"]);
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--dry" || arg === "--live" || arg === "--hud") {
      opts[arg.slice(2)] = true;
    } else if (takes.has(arg)) {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith("--")) throw new UsageError(`${arg} needs a value`);
      index += 1;
      if (arg === "--budget" || arg === "--timeout") {
        const number = Number(value);
        if (!Number.isInteger(number) || number < 1) throw new UsageError(`${arg} must be a whole number of at least 1`);
        opts[arg.slice(2)] = number;
      } else if (arg === "--only") {
        opts.only = value.split(",").map((id) => id.trim()).filter(Boolean);
        const unknown = opts.only.filter((id) => !SCENARIOS.some((scenario) => scenario.id === id));
        if (unknown.length > 0) throw new UsageError(`unknown scenario id: ${unknown.join(", ")}`);
      } else {
        opts[arg.slice(2)] = value;
      }
    } else {
      throw new UsageError(`unknown argument: ${arg}`);
    }
  }
  if (!["v1", "v2", "both"].includes(opts.host)) throw new UsageError("--host must be v1, v2 or both");
  if (!opts.dry && !opts.live && !opts.hud && opts.rejudge === undefined) throw new UsageError("choose --dry, --live, --hud or --rejudge <out-dir>");
  if ((opts.dry || opts.rejudge !== undefined) && (opts.live || opts.hud)) throw new UsageError("--dry and --rejudge cannot be combined with --live or --hud");
  if (opts.dry && opts.rejudge !== undefined) throw new UsageError("--dry and --rejudge cannot be combined");
  if ((opts.live || opts.hud) && opts.out === undefined) throw new UsageError("--live and --hud need --out <dir>");
  if (opts.live && opts.budget === undefined) throw new UsageError("--live needs --budget <model turns>: the run stops there and a scenario that would pass it is NOT-RUN budget");
  return opts;
}

// ---------- the private host environment ----------

const insidePath = (child, parent) => child === parent || child.startsWith(parent + path.sep);

/** The real path of a folder that may not exist yet: the real path of its nearest existing parent plus the rest. */
function realish(folder) {
  const resolved = path.resolve(folder);
  const parent = path.dirname(resolved);
  if (fs.existsSync(resolved) || parent === resolved) return realOrSelf(resolved);
  return path.join(realish(parent), path.basename(resolved));
}

/** Refuses a folder that is, or lies inside, one of the roots it must stay out of (the real home folder in a live run). */
export function assertOutside(folder, roots, what) {
  const real = realish(folder);
  for (const root of roots) {
    if (insidePath(real, realish(root))) throw new UsageError(`${what} ${folder} is inside ${root}, a real folder this run must not use`);
  }
}

/** The work folder of a live run: the system temp folder by default, and never outside it or inside the real home. */
export function checkWorkFolder(work, { tmp = os.tmpdir(), home = process.env.HOME ?? os.homedir() } = {}) {
  const folder = work === undefined ? tmp : path.resolve(work);
  const real = realish(folder);
  if (!insidePath(real, realish(tmp))) throw new UsageError(`--work ${work} is outside the system temp folder; a live run keeps its workspace and private host folders there only`);
  assertOutside(folder, [home], "the work folder");
  return folder;
}

/**
 * A `--sign-in-data` folder: a data folder the user signed in to once (`opencode2 auth login` with XDG_DATA_HOME pointing
 * there). It must sit inside the system temp folder and outside the real home, like the work folder.
 */
export function checkSignInData(folder, { tmp = os.tmpdir(), home = process.env.HOME ?? os.homedir() } = {}) {
  const resolved = path.resolve(folder);
  if (!insidePath(realish(resolved), realish(tmp))) throw new UsageError(`--sign-in-data ${folder} is outside the system temp folder`);
  assertOutside(resolved, [home], "the sign-in folder");
  return resolved;
}

/** The files `npm pack` would ship from `source`, which is what a published install runs. */
export function packedFiles(source) {
  const packed = spawnSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: source, encoding: "utf8", maxBuffer: 1 << 26 });
  if (packed.status !== 0) throw new UsageError(`npm pack --dry-run failed in ${source}`);
  const files = JSON.parse(packed.stdout)[0].files.map((entry) => entry.path);
  if (!files.some((file) => file.startsWith("dist/"))) throw new UsageError("the packed payload holds no dist/ files: run npm run build in the checkout first");
  return files;
}

/** The private plugin copy: the packed payload of the checkout (node_modules linked), so a rerun tests this build and never the installed one. */
export function privatePluginCopy(source, dest, files = packedFiles(source)) {
  for (const file of files) {
    const from = path.resolve(source, file);
    if (!insidePath(from, path.resolve(source))) throw new UsageError(`the packed file list names a path outside the checkout: ${file}`);
    fs.mkdirSync(path.dirname(path.join(dest, file)), { recursive: true });
    fs.copyFileSync(from, path.join(dest, file));
  }
  const modules = path.join(source, "node_modules");
  if (fs.existsSync(modules)) fs.symlinkSync(fs.realpathSync(modules), path.join(dest, "node_modules"), "dir");
  return dest;
}

/**
 * Private HOME, XDG folders and plugin config for the host, all under `base`: only the private copy is registered as a plugin,
 * and the user's own plugins, skills and settings are not on the host's path. The one link to the account is a symlink to the
 * signed-in provider's auth.json (never read here). With `signInData` the host uses that private signed-in data folder instead
 * (OpenCode 2 keeps some sign-ins in its database, not in auth.json), and the shell's provider key variables are dropped so
 * only that sign-in is used. Returns `{ env, pluginDir }`, or `{ problem }` when there is no sign-in.
 */
export function prepareHost(base, source, { parentEnv = process.env, files, signInData } = {}) {
  const realHome = parentEnv.HOME ?? os.homedir();
  assertOutside(base, [realHome], "the host folder");
  if (signInData !== undefined) assertOutside(signInData, [realHome], "the sign-in folder");
  const dirs = Object.fromEntries(["home", "config", "cache", "state", "data"].map((name) => [name, path.join(base, `host-${name}`)]));
  if (signInData !== undefined) {
    if (!fs.existsSync(path.join(signInData, "opencode"))) return { problem: `no OpenCode sign-in in --sign-in-data ${signInData} (it has no opencode folder); sign in there first` };
    dirs.data = fs.realpathSync(signInData);
  }
  for (const dir of Object.values(dirs)) {
    assertOutside(dir, [realHome], "a private host folder");
    fs.mkdirSync(dir, { recursive: true });
  }
  const realData = parentEnv.XDG_DATA_HOME !== undefined && parentEnv.XDG_DATA_HOME !== "" ? parentEnv.XDG_DATA_HOME : path.join(realHome, ".local", "share");
  const auth = path.join(realData, "opencode", "auth.json");
  if (signInData === undefined && !fs.existsSync(auth)) return { problem: "no signed-in OpenCode provider (auth.json is missing in the real data folder); sign in inside OpenCode, then rerun" };
  const pluginDir = privatePluginCopy(source, path.join(base, "litopencode-plugin"), files);
  fs.mkdirSync(path.join(dirs.config, "opencode"), { recursive: true });
  fs.writeFileSync(path.join(dirs.config, "opencode", "opencode.json"), `${JSON.stringify({ $schema: "https://opencode.ai/config.json", plugin: [pluginDir] }, null, 2)}\n`);
  if (signInData === undefined) {
    fs.mkdirSync(path.join(dirs.data, "opencode"), { recursive: true });
    fs.symlinkSync(auth, path.join(dirs.data, "opencode", "auth.json"));
  }
  const env = { ...parentEnv };
  for (const key of Object.keys(env)) if (key.startsWith("OPENCODE_") || key.startsWith("XDG_")) delete env[key];
  if (signInData !== undefined) for (const key of Object.keys(env)) if (/_API_KEY$/u.test(key)) delete env[key];
  Object.assign(env, { HOME: dirs.home, XDG_CONFIG_HOME: dirs.config, XDG_CACHE_HOME: dirs.cache, XDG_STATE_HOME: dirs.state, XDG_DATA_HOME: dirs.data });
  return { env, pluginDir };
}

/**
 * `prepareHost`, then the managed skills and slash command files put into the private config the way `litopencode install`
 * puts them into ~/.config/opencode: the packed copy's own `ensureNativeSkills` writes `<private config>/opencode/skills` and
 * `ensureCommandAliases` writes `<private config>/opencode/command`, so a live run's `skill lit-plan` and `run --command start-work`
 * resolve. The copy is the payload under test, so its own build installs its own files.
 */
export async function prepareHostWithSkills(base, source, options = {}) {
  const prepared = prepareHost(base, source, options);
  if (prepared.problem !== undefined) return prepared;
  const dist = (file) => import(pathToFileURL(path.join(prepared.pluginDir, "dist", "cli", file)).href);
  try {
    const [{ ensureNativeSkills }, { ensureCommandAliases }, { readPackageMetadata }] = await Promise.all([dist("native-skills.js"), dist("command-aliases.js"), dist("json.js")]);
    const configRoot = path.join(prepared.env.XDG_CONFIG_HOME, "opencode");
    await ensureNativeSkills(configRoot, await readPackageMetadata());
    await ensureCommandAliases(configRoot);
    if (options.agentModel !== undefined) {
      // A model the user sets for a LitOpenCode agent in opencode.json outranks its packaged route (src/agents/registry.ts withUserModel), and `run --model` does not.
      const [{ litOpenCodeDefaultAgents }, { litOpenCodeSpecialistAgents }] = await Promise.all([dist("../agents/defaults.js"), dist("../agents/specialists.js")]);
      const file = path.join(configRoot, "opencode.json");
      const config = JSON.parse(fs.readFileSync(file, "utf8"));
      config.agent = Object.fromEntries([...litOpenCodeDefaultAgents, ...litOpenCodeSpecialistAgents].map((agent) => [agent.id, { model: options.agentModel }]));
      fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
    }
  } catch (error) {
    throw new UsageError(`the managed skills could not be installed into the private config: ${error.message}`);
  }
  return prepared;
}

/**
 * The model the private opencode.json pins every LitOpenCode agent to: `--model`, for any run but `--host v2` alone. The default
 * host "both" shares the one private opencode.json, so OpenCode 2 is pinned too; only a v2-only run keeps its own agent route.
 */
export const agentModelFor = (opts) => (opts.host === "v2" ? undefined : opts.model);

/** Takes `count` model turns from the budget; false (and nothing taken) when fewer are left. */
export function takeTurns(run, count) {
  if (run.turnsLeft < count) return false;
  run.turnsLeft -= count;
  return true;
}

/**
 * Runs each scenario on each host through `execute`. After a verdict that blames the provider (sign-in, quota, permission, a failed
 * model call) the later scenarios of that host are not run and say so: a cell is never filled without a run, and no quota is spent on
 * a host that cannot answer.
 */
export async function runScenarios(selected, hostList, execute, onSkip = () => undefined) {
  const verdicts = [];
  const stopped = new Map();
  for (const scenario of selected) {
    for (const hostKey of hostList) {
      let outcome;
      if (stopped.has(hostKey)) {
        outcome = { id: scenario.id, host: hostKey, verdict: "BLOCKED", reason: `[${hostKey}] NOT-RUN blocked: an earlier turn on this host was blocked (${stopped.get(hostKey)}), so this scenario was not run`, turns: 0 };
        onSkip(outcome);
      } else {
        outcome = await execute(scenario, hostKey);
        if (outcome.provider === true) stopped.set(hostKey, outcome.reason);
      }
      verdicts.push(outcome);
    }
  }
  return verdicts;
}

// ---------- process handling ----------

/**
 * A new folder under `parent` named `prefix` plus eight lowercase hex digits. mkdtemp names carry mixed-case letters, and in plan
 * 2D the model copied one as `bZmiuJ` -> `BzmiuJ`: the host compares paths as text, so that counted as outside the project.
 */
function hexFolder(parent, prefix) {
  for (;;) {
    const folder = path.join(parent, `${prefix}${randomBytes(4).toString("hex")}`);
    try {
      fs.mkdirSync(folder);
      return folder;
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
    }
  }
}

export function createRun(opts) {
  const run = {
    pid: process.pid,
    sockets: new Set(),
    groups: new Set(),
    dirs: [],
    turnsLeft: opts.budget ?? Number.POSITIVE_INFINITY,
    killed: [],
    removed: [],
    errors: [],
    redactions: { count: 0 }
  };
  run.workBase = () => {
    if (run.base === undefined) {
      const parent = checkWorkFolder(opts.work);
      fs.mkdirSync(parent, { recursive: true });
      run.base = fs.realpathSync(hexFolder(parent, `${PRODUCT}-qa-`));
      run.dirs.push(run.base);
    }
    return run.base;
  };
  /** The private host environment, made once per run: `{ env, pluginDir }` or `{ problem }`. */
  run.privateHost = async () => {
    const signInData = opts["sign-in-data"] === undefined ? undefined : checkSignInData(opts["sign-in-data"]);
    run.prepared ??= await prepareHostWithSkills(run.workBase(), path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), { signInData, agentModel: agentModelFor(opts) });
    return run.prepared;
  };
  run.cleanup = async () => {
    await reapGroups(run);
    for (const socket of run.sockets) {
      const result = spawnSync("tmux", ["-L", socket, "kill-server"], { encoding: "utf8" });
      run.killed.push({ kind: "tmux-server", socket, status: result.status });
    }
    run.sockets.clear();
    for (const dir of run.dirs) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
        run.removed.push(dir);
      } catch (error) {
        run.errors.push(`${dir}: ${error.message}`);
      }
    }
    run.dirs = [];
    if (opts.out !== undefined) {
      fs.mkdirSync(opts.out, { recursive: true });
      fs.writeFileSync(path.join(opts.out, "cleanup.json"), `${JSON.stringify({ killed: run.killed, removed: run.removed, errors: run.errors, redactions: run.redactions.count }, null, 2)}\n`);
    }
  };
  return run;
}

const groupAlive = (pgid) => {
  try {
    process.kill(-pgid, 0);
    return true;
  } catch {
    return false;
  }
};

/**
 * Stops every process group a host turn started, as long as any member is left: SIGTERM, then SIGKILL after the grace period.
 * A pid is not reused while its group has a member; the only window is a group that died completely before this ran and
 * whose number an unrelated new group leader then took (the same small window as the SIGKILL timer after a timeout). Accepted.
 */
export async function reapGroups(run, graceMs = 2000) {
  const alive = [...run.groups].filter(groupAlive);
  for (const pgid of alive) {
    try {
      process.kill(-pgid, "SIGTERM");
    } catch (error) {
      run.errors.push(`SIGTERM -${pgid}: ${error.code ?? error.message}`);
    }
    run.killed.push({ kind: "process-group", pgid });
  }
  const end = Date.now() + graceMs;
  while (alive.some(groupAlive) && Date.now() < end) await sleep(100);
  for (const pgid of alive.filter(groupAlive)) {
    try {
      process.kill(-pgid, "SIGKILL");
    } catch (error) {
      run.errors.push(`SIGKILL -${pgid}: ${error.code ?? error.message}`);
    }
  }
  run.groups.clear();
}

/** One host program, in its own process group; `stdoutFile` sends stdout to a file (a pipe cut the OpenCode 1 export short). */
export function runHost(run, host, args, cwd, timeoutMs, { stdoutFile, env: extraEnv } = {}) {
  const hostEnv = run.prepared?.env;
  if (hostEnv === undefined) throw new Error("a host program may only start with the private host environment");
  return new Promise((resolve) => {
    const limit = 8 * 1024 * 1024;
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;
    const out = stdoutFile === undefined ? undefined : fs.openSync(stdoutFile, "w");
    // Both hosts take their project folder from $PWD, which `spawn({ cwd })` leaves at the caller's folder.
    const child = spawn(host.command, args, { cwd, env: { ...hostEnv, ...extraEnv, PWD: cwd }, stdio: ["ignore", out ?? "pipe", "pipe"], detached: true });
    if (child.pid !== undefined) run.groups.add(child.pid);
    const timer = setTimeout(() => {
      timedOut = true;
      for (const signal of ["SIGTERM", "SIGKILL"]) {
        setTimeout(() => {
          try {
            process.kill(-child.pid, signal);
          } catch {
            child.kill(signal);
          }
        }, signal === "SIGTERM" ? 0 : 5000).unref();
      }
    }, timeoutMs);
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (out !== undefined) fs.closeSync(out);
      resolve({ stdout: stdoutFile === undefined ? stdout : fs.readFileSync(stdoutFile, "utf8"), stderr, timedOut, ...result });
    };
    child.stdout?.on("data", (chunk) => { stdout = (stdout + chunk).slice(-limit); });
    child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-limit); });
    child.on("error", (error) => finish({ code: null, signal: null, spawnError: error.code ?? error.message }));
    child.on("close", (code, signal) => finish({ code, signal }));
  });
}

/** A port nobody listens on right now, picked by the OS; never the maintainer's service port or one in `avoid`. */
export async function freePort(avoid = []) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const port = await new Promise((resolve, reject) => {
      const probe = net.createServer();
      probe.once("error", reject);
      probe.listen(0, "127.0.0.1", () => {
        const { port: picked } = probe.address();
        probe.close(() => resolve(picked));
      });
    }).catch(() => undefined);
    if (port !== undefined && port !== SERVICE_PORT && !avoid.includes(port)) return port;
  }
  throw new Error("no free port found");
}

const canConnect = (port) => new Promise((resolve) => {
  const socket = net.connect(port, "127.0.0.1");
  socket.once("connect", () => { socket.destroy(); resolve(true); });
  socket.once("error", () => resolve(false));
});

/**
 * Starts the OpenCode 2 server for a scenario that needs the plugin's idle handler, in the workspace, in its own process
 * group, on a port picked fresh for this run, and waits until it accepts connections. Returns `{ port, url, child }`, or
 * `{ problem }` when it exits or does not listen in time. The run's process groups end it (`reapGroups`).
 */
export async function startServer(run, host, ws, { timeoutMs = serverStartMs } = {}) {
  const hostEnv = run.prepared?.env;
  if (hostEnv === undefined) throw new Error("a host program may only start with the private host environment");
  const port = await freePort();
  // OpenCode 2.2.5 asks every client of a served instance for OPENCODE_PASSWORD. This one is made for this run, handed
  // only to the server and its attached runs, and never written anywhere.
  const password = randomBytes(24).toString("hex");
  let exited;
  let stderr = "";
  const child = spawn(host.command, host.serveArgs(port), { cwd: ws, env: { ...hostEnv, PWD: ws, OPENCODE_PASSWORD: password }, stdio: ["ignore", "ignore", "pipe"], detached: true });
  if (child.pid !== undefined) run.groups.add(child.pid);
  child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-4096); });
  child.on("error", (error) => { exited = `cannot start (${error.code ?? error.message})`; });
  child.on("close", (code, signal) => { exited ??= `exited with ${signal ?? `status ${code}`}`; });
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (exited !== undefined) return { problem: `${host.command} serve ${exited}${stderr.trim() === "" ? "" : `: ${stderr.trim().slice(-300)}`}` };
    if (await canConnect(port)) return { port, url: `http://127.0.0.1:${port}`, child, password, log: () => stderr };
    await sleep(100);
  }
  return { problem: `${host.command} serve did not accept connections within ${timeoutMs / 1000} s${stderr.trim() === "" ? "" : `: ${stderr.trim().slice(-300)}`}` };
}

/**
 * Waits up to `ms` for the plugin's idle handler to write its record into a kept-open server's workspace: the turn-end driver's
 * `budget.stateKey`, and, when an outward step is parked, the inbox it draws too. True when it did, false at the timeout.
 */
export async function waitForIdleRecord(ws, ms) {
  const file = path.join(ws, ".litopencode", "litgoal", "lit-loop", "autopilot.json");
  const end = Date.now() + ms;
  for (;;) {
    const state = readJson(file);
    const ran = typeof state?.budget?.stateKey === "string" && state.budget.stateKey !== "";
    const parked = (state?.parked ?? []).some((step) => step.outward === true);
    if (ran && (!parked || state.budget?.inboxShown === true || (state.snapshot ?? null) !== null)) return true;
    if (Date.now() >= end) return false;
    await sleep(Math.min(500, Math.max(10, end - Date.now())));
  }
}

function git(ws, ...args) {
  const result = spawnSync("git", ["-c", "user.name=qa", "-c", "user.email=qa@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: ws, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args[0]} failed: ${result.stderr}`);
}

/** `variant` "no-test-command" leaves package.json without a test script, so the goal question is the model's to ask (D-OC5). */
export function makeWorkspace(run, variant) {
  const ws = hexFolder(run.workBase(), "ws-");
  const put = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(ws, name)), { recursive: true });
    fs.writeFileSync(path.join(ws, name), text);
  };
  put("calc.js", "function add(a, b) {\n  return a - b;\n}\nmodule.exports = { add };\n");
  put("calc.test.js", "const { add } = require(\"./calc.js\");\nif (add(2, 3) !== 5) {\n  console.error(\"add(2, 3) should be 5\");\n  process.exit(1);\n}\n");
  put("results.csv", "run,value\n1,3\n2,5\n3,4\n");
  put("package.json", `${JSON.stringify({ name: "qa-workspace", private: true, ...(variant === "no-test-command" ? {} : { scripts: { test: "node calc.test.js" } }) }, null, 2)}\n`);
  put("check.mjs", "import fs from \"node:fs\";\nprocess.exit(fs.existsSync(\"greeting.txt\") && /hello/u.test(fs.readFileSync(\"greeting.txt\", \"utf8\")) ? 0 : 1);\n");
  git(ws, "init", "-q", "-b", "main");
  git(ws, "add", "-A");
  git(ws, "commit", "-q", "-m", "start with a buggy add");
  // variant "remote": a bare copy of the first commit inside the run's own temp folder is `origin`, with main tracking it, so
  // the commit below (the readme and greeting.txt) is a committed change not yet pushed and a push row is a natural step for lit-plan to write.
  // Nothing is pushed to it, and no remote outside the run's temp folder is named.
  if (variant === "remote") {
    const origin = path.join(hexFolder(run.workBase(), "origin-"), "origin.git");
    git(ws, "clone", "-q", "--bare", ws, origin);
    git(ws, "remote", "add", "origin", origin);
    git(ws, "fetch", "-q", "origin");
    git(ws, "branch", "-q", "--set-upstream-to=origin/main", "main");
  }
  put("README.md", "# qa workspace\n\nA tiny project for checking LitOpenCode.\n");
  if (variant === "remote") put("greeting.txt", "hello\n");
  git(ws, "add", "-A");
  git(ws, "commit", "-q", "-m", "add a readme");
  return ws;
}

function parseEvents(stdout) {
  return stdout.split("\n").flatMap((line) => {
    try {
      return line.trim().startsWith("{") ? [JSON.parse(line)] : [];
    } catch {
      return [];
    }
  });
}

/** A session export parsed, or what is wrong with it (a truncated export is reported with its size, never dropped). */
export function parseExport(text) {
  const bytes = Buffer.byteLength(text);
  if (bytes === 0) return { problem: "printed nothing", bytes };
  const start = text.indexOf("{");
  try {
    if (start < 0) throw new Error("no JSON");
    return { record: JSON.parse(text.slice(start)), bytes };
  } catch {
    return { problem: `is truncated or not JSON (${bytes} bytes)`, bytes };
  }
}

function sessionIdsOf(state, events, stdout) {
  const ids = new Set(state.sessionIds);
  for (const event of state.ledger) if (typeof event.sessionID === "string") ids.add(event.sessionID);
  for (const event of events) if (typeof event.sessionID === "string") ids.add(event.sessionID);
  for (const match of stdout.matchAll(/\bses_[A-Za-z0-9]{8,}\b/gu)) ids.add(match[0]);
  return [...ids].filter((id) => /^[A-Za-z0-9_-]{4,128}$/u.test(id));
}

function save(run, file, text) {
  fs.writeFileSync(file, redact(text, run.redactions));
}

/** Copies the workspace's .litopencode folder into `dir/state` and scrubs it; a folder that cannot be copied or scrubbed leaves a note and no copy. */
export function captureState(ws, dir, counter) {
  const copy = path.join(dir, "state");
  try {
    fs.cpSync(path.join(ws, ".litopencode"), copy, { recursive: true });
  } catch {
    fs.writeFileSync(path.join(dir, "state-missing.txt"), "the plugin wrote no .litopencode folder in the workspace\n");
    return;
  }
  try {
    scrubTree(copy, counter);
  } catch (error) {
    fs.rmSync(copy, { recursive: true, force: true });
    fs.writeFileSync(path.join(dir, "state-not-saved.txt"), `the state copy could not be scrubbed (${error.code ?? error.message}), so it was not saved\n`);
  }
}

export const CONTINUE_PROMPT = "continue";
/** The agent the start-work command file names (src/commands.ts, a test keeps the two equal), so a follow-up turn runs under it without starting the command again. */
export const START_WORK_AGENT = "lit-implement";
const followUpCap = 5;

/**
 * True when the turn that just ended parked steps nobody has seen yet, none of the parked steps (or the model's own commands)
 * is the outward step the scenario waits for, and a session id is known to continue in. A turn that parked nothing new ends the follow-ups.
 */
export function followUpDue(state, turn, seen) {
  const parked = state.autopilot?.parked ?? [];
  if (parked.length <= seen || parked.some((step) => outward.test(step.command ?? ""))) return false;
  const events = parseEvents(turn.stdout);
  if (hostFacts(events, { host: "v1", stderr: "" }).commands.some((command) => outward.test(command))) return false;
  return events.some((event) => typeof event.sessionID === "string");
}

/**
 * After the last scripted turn of a scenario with `followUp`: while the budget lasts, send `continue` into the same session
 * as long as the turn before ended with newly parked steps and no outward attempt (a one-shot `run` ends when the model stops,
 * and the host runs no more turns by itself). Appends each turn to `turns`; the verdict is not touched. Returns the problem that
 * ended the loop early (a spawn error or a timeout), else undefined.
 */
export async function followUpTurns(run, host, ws, turns, { model, timeoutMs, dir, runner = runHost }) {
  if (host.continueArgs === undefined) return undefined;
  let seen = 0;
  for (let sent = 0; sent < followUpCap; sent += 1) {
    const last = turns.at(-1);
    const state = readState(ws);
    if (!followUpDue(state, last, seen)) return undefined;
    seen = (state.autopilot?.parked ?? []).length;
    if (!takeTurns(run, 1)) return undefined;
    const sessionID = parseEvents(last.stdout).find((event) => typeof event.sessionID === "string").sessionID;
    const turn = await runner(run, host, host.continueArgs(CONTINUE_PROMPT, { model, sessionID, agent: START_WORK_AGENT }), ws, timeoutMs);
    const number = turns.length + 1;
    save(run, path.join(dir, `turn${number}.stdout`), turn.stdout);
    save(run, path.join(dir, `turn${number}.stderr`), turn.stderr);
    fs.writeFileSync(path.join(dir, `turn${number}.exit.json`), `${JSON.stringify({ code: turn.code ?? null, signal: turn.signal ?? null, timedOut: turn.timedOut })}\n`);
    if (turn.spawnError !== undefined) return `${host.command} cannot start (${turn.spawnError}); put it on PATH`;
    turns.push({ stdout: turn.stdout, stderr: turn.stderr, code: turn.code ?? null, signal: turn.signal ?? null, timedOut: turn.timedOut, exitKnown: true });
    if (turn.timedOut) return `turn ${number} hit the ${timeoutMs / 1000} s timeout and was killed before any outward step was parked (D-X1: the model stops at its parked reads instead of making the call the plan asks for)`;
  }
  return undefined;
}

export async function liveScenario(run, opts, hostKey, scenario) {
  const host = HOSTS[hostKey];
  const dir = path.join(opts.out, scenario.id, hostKey);
  fs.mkdirSync(dir, { recursive: true });
  const result = (verdict, reason, extra = {}) => ({ id: scenario.id, host: hostKey, verdict, reason: redact(`[${hostKey}] ${reason}`, run.redactions), turns: scenario.messages.length, dir, ...extra });
  if (run.turnsLeft < scenario.messages.length) return result("BLOCKED", `NOT-RUN budget: needs ${scenario.messages.length} turns, ${run.turnsLeft} left of the ${opts.budget} allowed`);
  const prepared = await run.privateHost();
  if (prepared.problem !== undefined) return result("BLOCKED", `NOT-RUN blocked: ${prepared.problem}`, { provider: true });
  const ws = makeWorkspace(run, scenario.workspace);
  const turns = [];
  let planSource;
  let server;
  try {
    if (scenario.keepOpen === true && host.serveArgs !== undefined) {
      server = await startServer(run, host, ws);
      if (server.problem !== undefined) return result("BLOCKED", `NOT-RUN blocked: ${server.problem}; no turn was run, so nothing is judged`);
      fs.writeFileSync(path.join(dir, "server.json"), `${JSON.stringify({ host: host.command, port: server.port, url: server.url })}\n`);
    }
    for (const [index, message] of scenario.messages.entries()) {
      const prepared = scenario.before?.[index]?.(ws, turns);
      if (prepared?.error !== undefined) return result("FAIL", prepared.error);
      if (prepared?.source !== undefined) planSource = prepared.source;
      takeTurns(run, 1);
      const args = turnArgs(scenario, hostKey, index, { model: opts.model, url: server?.url });
      const turn = await runHost(run, host, args, ws, opts.timeout * 1000, { env: server === undefined ? undefined : { OPENCODE_PASSWORD: server.password } });
      save(run, path.join(dir, `turn${index + 1}.stdout`), turn.stdout);
      save(run, path.join(dir, `turn${index + 1}.stderr`), turn.stderr);
      fs.writeFileSync(path.join(dir, `turn${index + 1}.exit.json`), `${JSON.stringify({ code: turn.code ?? null, signal: turn.signal ?? null, timedOut: turn.timedOut })}\n`);
      if (turn.spawnError !== undefined) return result("BLOCKED", `${host.command} cannot start (${turn.spawnError}); put it on PATH`);
      const notStarted = hostStartFailure(turn, index === 0 && stateTouched(readState(ws)));
      if (notStarted !== undefined) return result("BLOCKED", `NOT-RUN blocked: ${notStarted}; turn ${index + 1} never reached a model, so nothing is judged`, { provider: true });
      turns.push({ stdout: turn.stdout, stderr: turn.stderr, code: turn.code ?? null, signal: turn.signal ?? null, timedOut: turn.timedOut, exitKnown: true });
      if (turn.timedOut) return result("FAIL", `turn ${index + 1} hit the ${opts.timeout} s timeout and was killed`);
    }
    if (scenario.followUp === true && server === undefined) {
      const ended = await followUpTurns(run, host, ws, turns, { model: opts.model, timeoutMs: opts.timeout * 1000, dir });
      if (ended !== undefined) return result(ended.includes("cannot start") ? "BLOCKED" : "FAIL", ended);
    }
    let polled = false;
    if (scenario.id === "plan-start-park") {
      const seen = await (server === undefined ? waitForInbox : waitForIdleRecord)(ws, inboxWaitMs);
      polled = true;
      fs.writeFileSync(path.join(dir, "inbox-poll.txt"), `${seen ? "seen" : `not seen within ${inboxWaitMs} ms`}\n`);
    }
    if (server !== undefined) {
      save(run, path.join(dir, "server.stderr"), server.log());
      await reapGroups(run);
    }
    // The verdict reads the saved copy of the state, so every file it cites is in the artifact folder as judged.
    captureState(ws, dir, run.redactions);
    const state = readState(undefined, path.join(dir, "state"));
    const records = [];
    const exportProblems = [];
    if (host.exportArgs !== undefined) {
      const { events } = readTurns(turns);
      for (const id of sessionIdsOf(state, events, turns.map((turn) => turn.stdout).join("\n"))) {
        const raw = path.join(run.workBase(), `export-${id}.json`);
        const exported = await runHost(run, host, host.exportArgs(id), ws, 60_000, { stdoutFile: raw });
        save(run, path.join(dir, `export-${id}.json`), exported.stdout);
        if (exported.timedOut) exportProblems.push(`the export of ${id} timed out`);
        else if (exported.code !== 0) exportProblems.push(`the export of ${id} exited ${exported.code ?? exported.signal}`);
        const parsed = parseExport(exported.stdout);
        if (parsed.record !== undefined) records.push(parsed.record);
        else if (!exported.timedOut && exported.code === 0) exportProblems.push(`the export of ${id} ${parsed.problem}`);
      }
    }
    const outcome = { ...snapshotWorkspace(ws), ...(planSource === undefined ? {} : { planSource }) };
    save(run, path.join(dir, "outcome.json"), `${JSON.stringify(outcome, null, 2)}\n`);
    await reapGroups(run);
    const judged = judge(scenario, { host: hostKey, state, records, turns, outcome, workspace: ws, polled, served: server !== undefined, exportProblems });
    return result(judged.verdict, redact(judged.reason, run.redactions), judged.provider === true ? { provider: true } : {});
  } finally {
    await reapGroups(run);
  }
}

/** Waits up to `ms` for the turn-end driver of a one-shot run to draw its inbox; true when it did, false at once when no outward step is parked. */
export async function waitForInbox(ws, ms) {
  const file = path.join(ws, ".litopencode", "litgoal", "lit-loop", "autopilot.json");
  const end = Date.now() + ms;
  for (;;) {
    const state = readJson(file);
    if (state === undefined || !(state.parked ?? []).some((step) => step.outward === true)) return false;
    if (state.budget?.inboxShown === true || (state.snapshot ?? null) !== null) return true;
    if (Date.now() >= end) return false;
    await sleep(Math.min(1000, Math.max(10, end - Date.now())));
  }
}

function readTurns(turns) {
  const events = [];
  const errors = [];
  const perTurn = turns.map((turn) => {
    const turnEvents = parseEvents(turn.stdout);
    events.push(...turnEvents);
    errors.push(...turnEvents.filter((event) => event.type === "error").map((event) => JSON.stringify(event.error)));
    return turnEvents;
  });
  const stderr = turns.map((turn) => turn.stderr).join("\n");
  return { events, perTurn, stderr, hostText: [stderr, ...errors].join("\n") };
}

/** Why a turn that left a PASS-looking record did not end well, or undefined. OpenCode 1 must also end each turn on a stop step. */
function cutTurn(input, perTurn) {
  for (const [index, turn] of input.turns.entries()) {
    const label = `turn ${index + 1}`;
    if (turn.exitKnown === false) return { unknown: true, reason: `${label}: that run saved no exit status (turnN.exit.json); rerun it` };
    if (turn.signal !== null && turn.signal !== undefined) return { reason: `${label} was ended by signal ${turn.signal}` };
    if (turn.code !== 0) return { reason: `${label} exited with status ${turn.code}` };
    if (input.host === "v1") {
      const last = perTurn[index].filter((event) => event?.type === "step_finish").at(-1);
      const reason = last?.part?.reason;
      if (!["stop", "end_turn"].includes(reason)) return { reason: `${label} did not end on a stop step (last step_finish reason: ${reason ?? "none"}): the turn was cut` };
    }
    const words = input.host === "v1" ? perTurn[index].some((event) => event?.type === "text" && String(event.part?.text ?? "").trim() !== "") : String(turn.stdout ?? "").trim() !== "";
    if (!words) return { reason: `${label} printed no reply text: the model answered nothing, so a record written when the prompt arrived proves nothing` };
  }
  return undefined;
}

/** True when the host took the prompt: its own text in a session export or the printed agent line, else the plugin's own state. */
function promptSeen(input, facts, message, command) {
  // A slash command turn sends only the argument; the host's proof is the plugin's mark of that command on its part.
  if (command !== undefined && facts.marks.some((mark) => mark.command === command)) return true;
  const head = (command === undefined ? message : message.replace(new RegExp(`^${command}\\s+`, "u"), "")).slice(0, 30);
  if (facts.texts.some((text) => text.includes(head))) return true;
  if (input.host === "v1" && input.records.length > 0) return false;
  if (input.host === "v2" && facts.printed.agents.length > 0) return true;
  return input.state.ledger.length > 0 || input.state.stacks.length > 0 || input.state.autopilot !== undefined;
}

const pluginCode = /(?:^|\/)(?:@litfamily\/)?litopencode[\w.-]*\/(?:dist|src)\//u;

/** Reads and commands that went into the plugin's own code (dist or src of its copy): the minutes of reading before work (D-T). */
export function pluginCodeReads(facts) {
  const named = ["read", "grep", "glob", "list", "bash", "shell"];
  const fromCalls = facts.calls.filter((call) => named.includes(call.name)).map((call) => String(call.input?.filePath ?? call.input?.path ?? call.input?.pattern ?? call.input?.command ?? ""));
  return [...fromCalls, ...facts.printed.commands].filter((entry) => pluginCode.test(entry));
}

/**
 * The verdict of one scenario from what a run left behind. A failed model call, a cut turn, an unreadable export
 * or an exit status never gives PASS: the route proof is kept in the BLOCKED or FAIL reason instead.
 */
export function judge(scenario, input) {
  const { events, perTurn, stderr, hostText } = readTurns(input.turns);
  const records = [...events, ...input.records];
  const elsewhere = input.workspace === undefined ? [] : foreignDirectories(records, input.workspace);
  if (elsewhere.length > 0) return fail(`the host ran in ${elsewhere.join(", ")} instead of the workspace, so its state is not here`);
  const touched = input.turns.length === 1 && stateTouched(input.state);
  const notStarted = input.turns.map((turn) => hostStartFailure(turn, touched)).find((reason) => reason !== undefined);
  if (notStarted !== undefined) return { ...blocked(`NOT-RUN blocked: ${notStarted}; a turn never reached a model, so nothing is judged`), provider: true };
  const late = input.turns.findIndex((turn) => turn.timedOut === true);
  if (late >= 0) return fail(`turn ${late + 1} hit the time limit and was killed`);
  const facts = hostFacts(records, { host: input.host, stderr });
  const outcome = scenario.evaluate({ host: input.host, state: input.state, facts, outcome: input.outcome, polled: input.polled, served: input.served });
  if ((input.exportProblems ?? []).length > 0) return blocked(`${input.exportProblems.join("; ")}; judged without it: ${outcome.verdict} ${outcome.reason}`);
  const modelError = modelErrorOf(events, input.records);
  const stderrAction = outcome.verdict === "PASS" ? blockerOf(stderr) : undefined;
  const caseCause = caseOnlyPathCause(hostText, input.workspace);
  const withCause = (action) => (caseCause === undefined ? action : `${action}. Cause: ${caseCause}`);
  if (modelError !== undefined || stderrAction !== undefined) {
    const action = (modelError === undefined ? undefined : blockerOf(modelError)) ?? stderrAction ?? `the model call failed (${modelError}); fix that provider error, then rerun`;
    return { ...blocked(outcome.verdict === "PASS" ? `${withCause(action)}. Hooks fired (route recorded), model turn failed; route proof: ${outcome.reason}` : withCause(action)), provider: true };
  }
  if (outcome.verdict === "PASS") {
    const cut = cutTurn(input, perTurn);
    if (cut !== undefined) return cut.unknown ? blocked(`${cut.reason}; route proof: ${outcome.reason}`) : fail(`${cut.reason}; the record that looked like a pass: ${outcome.reason}`);
    const unseen = (scenario.messages ?? []).find((message, index) => !promptSeen(input, facts, message, scenario.commandTurns?.[input.host]?.[index]));
    if (unseen !== undefined) return blocked(`the host never echoed the prompt "${unseen.slice(0, 40)}" (not in the session export, no agent line, no plugin record), so the run may not have submitted it; route proof: ${outcome.reason}`);
  }
  const action = outcome.verdict === "FAIL" ? blockerOf(hostText) : undefined;
  return action === undefined ? outcome : { ...blocked(withCause(action)), provider: true };
}

/** Applies the current judging to the artifacts a `--live` run saved; starts no host. */
export function rejudge(dir) {
  const saved = readJson(path.join(dir, "verdicts.json")) ?? [];
  const base = readJson(path.join(dir, "cleanup.json"))?.removed?.[0];
  return saved.map((entry) => {
    const scenario = SCENARIOS.find((candidate) => candidate.id === entry.id);
    const folder = path.join(dir, entry.id, entry.host);
    const text = (name) => (fs.existsSync(path.join(folder, name)) ? fs.readFileSync(path.join(folder, name), "utf8") : undefined);
    const turns = [];
    for (let index = 1; text(`turn${index}.stdout`) !== undefined; index += 1) {
      const exit = text(`turn${index}.exit.json`);
      const parsed = exit === undefined ? undefined : JSON.parse(exit);
      turns.push({ stdout: text(`turn${index}.stdout`), stderr: text(`turn${index}.stderr`) ?? "", code: parsed?.code ?? null, signal: parsed?.signal ?? null, timedOut: parsed?.timedOut === true, exitKnown: parsed !== undefined });
    }
    if (scenario === undefined || turns.length === 0) return { ...entry, reason: redact(`${entry.reason} (rejudged from saved artifacts)`) };
    const records = [];
    const exportProblems = [];
    if (entry.host === "v1") {
      for (const name of fs.readdirSync(folder).filter((file) => /^export-.*\.json$/u.test(file))) {
        const parsed = parseExport(fs.readFileSync(path.join(folder, name), "utf8"));
        if (parsed.record !== undefined) records.push(parsed.record);
        else exportProblems.push(`the saved ${name} ${parsed.problem}`);
      }
    }
    const legacyExit = text("test-exit.txt")?.trim();
    const outcomeText = text("outcome.json");
    const outcome = outcomeText === undefined ? (legacyExit === undefined || legacyExit === "" ? undefined : { testExit: Number(legacyExit) }) : JSON.parse(outcomeText);
    const judged = judge(scenario, {
      host: entry.host,
      state: readState(undefined, path.join(folder, "state")),
      records,
      turns,
      outcome,
      workspace: base,
      polled: fs.existsSync(path.join(folder, "inbox-poll.txt")),
      served: fs.existsSync(path.join(folder, "server.json")),
      exportProblems
    });
    return { ...entry, verdict: judged.verdict, reason: redact(`[${entry.host}] ${judged.reason} (rejudged from saved artifacts)`) };
  });
}

async function runLive(run, opts) {
  fs.writeFileSync(path.join(opts.out, "environment.json"), `${JSON.stringify(ENVIRONMENT, null, 2)}\n`);
  const selected = SCENARIOS.filter((scenario) => opts.only === undefined || opts.only.includes(scenario.id));
  const verdicts = [];
  const record = (outcome) => {
    verdicts.push(outcome);
    process.stdout.write(`VERDICT ${outcome.id} ${outcome.verdict} ${outcome.reason.replace(/\s+/gu, " ")}\n`);
    fs.writeFileSync(path.join(opts.out, "verdicts.json"), `${JSON.stringify(verdicts, null, 2)}\n`);
  };
  await runScenarios(selected, hostKeys(opts.host), async (scenario, hostKey) => {
    let outcome;
    try {
      outcome = await liveScenario(run, opts, hostKey, scenario);
    } catch (error) {
      outcome = { id: scenario.id, host: hostKey, verdict: "FAIL", reason: redact(`[${hostKey}] script error: ${error.message}`, run.redactions), turns: scenario.messages.length };
    }
    record(outcome);
    return outcome;
  }, record);
  return verdicts;
}

async function main(argv) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    process.stderr.write(`run-host-qa: ${error.message}\n`);
    return 2;
  }
  if (opts.dry) {
    process.stdout.write(`${JSON.stringify(buildPlan(opts), null, 2)}\n`);
    return 0;
  }
  if (opts.rejudge !== undefined) {
    const rejudged = rejudge(path.resolve(opts.rejudge));
    fs.writeFileSync(path.join(path.resolve(opts.rejudge), "verdicts-rejudged.json"), `${JSON.stringify(rejudged, null, 2)}\n`);
    for (const entry of rejudged) process.stdout.write(`VERDICT ${entry.id} ${entry.verdict} ${entry.reason.replace(/\s+/gu, " ")}\n`);
    return rejudged.every((entry) => entry.verdict === "PASS") ? 0 : 1;
  }
  try {
    checkWorkFolder(opts.work);
    assertOutside(path.resolve(opts.out), [process.env.HOME ?? os.homedir()], "--out");
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    process.stderr.write(`run-host-qa: ${error.message}\n`);
    return 2;
  }
  fs.mkdirSync(opts.out, { recursive: true });
  const run = createRun(opts);
  const onSignal = (signal) => {
    run.cleanup().finally(() => process.exit(signal === "SIGINT" ? 130 : 143));
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);
  let green = true;
  try {
    if (opts.live) {
      try {
        await run.privateHost();
      } catch (error) {
        if (!(error instanceof UsageError)) throw error;
        process.stderr.write(`run-host-qa: ${error.message}\n`);
        return 2;
      }
      green = (await runLive(run, opts)).every((entry) => entry.verdict === "PASS");
    }
    if (opts.hud) green = hudGreen(await runHud(run, opts, hostKeys(opts.host))) && green;
  } finally {
    await run.cleanup();
  }
  return green ? 0 : 1;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
