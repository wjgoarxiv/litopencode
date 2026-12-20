import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { parsePlanRows } from "./autopilot-plan.ts";
import { openPlans, waitingDraft } from "./start-work-typed.ts";
import { createRuntimePaths } from "./state.ts";
import { readWorkState } from "./tui/mission-model.ts";

// Which of its three jobs lit-crucible does on this turn, read from what exists and never from a guess:
//   packet     no plan to look at, or the prompt brings a brief of its own: the pre-planning packet, as before
//   premortem  a plan with no ticked row: how it would probably fail, before it starts
//   mid-run    this session's run, or a plan with ticked rows: continue, fix or stop
//   ask        several plans are open and nothing names one
//   missing    the prompt names a plan that cannot be read: it is said so, and no other plan stands in for it
// Which plan is read, in order: a path typed in the prompt, the plan behind this session's run, a draft awaiting approval,
// and finally the one plan still open. The open-plan list is the one a bare start-work uses, so a short hand-written checklist counts.

export type CrucibleJudgement =
  | { readonly mode: "premortem" | "mid-run"; readonly plan: string; readonly ticked: number; readonly open: number; readonly running: boolean }
  | { readonly mode: "ask"; readonly plans: readonly string[]; readonly more: number }
  | { readonly mode: "missing"; readonly plan: string };

// A plan path as people write it: bare, in backticks, brackets or bold, after `@`, absolute, from a subfolder (`../plans/a.md`)
// or with a Korean particle right behind it. Whatever it is, readPlan resolves it and keeps it inside the project.
const planPath = /(?<![\w.~/@-])@?(\/?(?:[\w.~-]{1,100}\/){0,12}?plans\/(?:drafts\/)?[A-Za-z0-9_][A-Za-z0-9._-]*\.md)(?![\w/-]|\.\w)/u;
const routeWords = /\$?\/?lit-crucible\b|\bhyperplan\b|\blit(?:work)?\b|\bcrucible\b|\b(?:pressure|stress)[\s-]?test\b|\bpoke\s+holes(?:\s+in)?\b|\bred[\s-]?team\b|\bdevil'?s\s+advocate\b|압박\s?테스트|허점/giu;
// What is left of a prompt, once the route words are gone, may only be pointing at the plan or the run, or filler: one word
// of a brief of its own (`check-in`, `billing`, `notifications`) makes it a brief.
const pointingEnglish = [
  "pre-?mortems?", "mid-?run", "plan", "run", "work", "the", "this", "that", "a", "an", "my", "our", "current", "approved", "active", "running",
  "please", "pls", "now", "again", "so", "far", "before", "we", "i", "start", "starting", "on", "for", "of", "check", "at", "it", "its",
  "any", "is", "are", "was", "how", "what", "does", "do", "going", "go", "good", "ok", "okay", "fine", "ready", "sound", "safe", "still", "right",
  "review", "look", "looks", "judge", "inspect", "verify", "risks?", "problems?", "issues?", "holes?", "weakness(?:es)?", "with", "in", "to",
  "about", "and", "or", "me", "can", "could", "you", "continue", "track", "status", "progress", "there", "wrong", "will", "might", "fail"
];
// Korean words take their usual ending and particle: 괜찮 + 아/은지/을까, 시작 + 해도, 봐 + 줘, 있 + 는지.
const pointingKorean = [
  "이", "이번", "지금", "현재", "내", "우리", "계획", "플랜", "작업", "진행", "프리모템", "사전", "부검", "중간", "점검", "확인", "좀", "해", "부탁",
  "검토", "리뷰", "상황", "상태", "괜찮", "어때", "어떤지", "어떻게", "잘", "되고", "있", "위험", "리스크", "문제", "문제점", "허점", "없", "문제없", "봐",
  "알려", "찾아", "맞", "계속", "시작", "이대로", "돼", "될까", "한번", "다시", "실행"
];
const pointingWord = new RegExp(
  `^(?:(?:${pointingEnglish.join("|")})|(?:${pointingKorean.join("|")})(?:아|어|은지|을까|는지|줘|해줘|해주세요|해|해도)?(?:서|을|를|은|는|이|가|에|중|도)?요?)$`,
  "iu"
);
// A prompt that points at the plan or the run is short; a long one is a brief or a paste.
const longestPointing = 80;
// Only the start of a prompt is searched for a plan path, so a pasted blob costs nothing.
const scanned = 8000;
const planBytes = 256 * 1024;

/** True when the prompt brings no brief of its own: bare, or only pointing at the plan or the run. */
export function pointsAtPlan(prompt: string): boolean {
  const rest = prompt.replace(routeWords, " ").replace(/[\s.!?…,:;]+/gu, " ").trim();
  return rest === "" || (rest.length <= longestPointing && rest.split(" ").every((word) => pointingWord.test(word)));
}

type Found = { readonly plan: string; readonly ticked: number; readonly open: number; readonly changedAt: number };

function readPlan(root: string, name: string, directory?: string): Found | undefined {
  for (const base of directory === undefined || directory === root ? [root] : [directory, root]) {
    try {
      const file = realpathSync(path.resolve(base, name));
      const inside = path.relative(root, file);
      if (inside.startsWith("..") || path.isAbsolute(inside)) continue;
      const stat = statSync(file);
      if (!stat.isFile() || stat.size > planBytes) continue;
      const rows = parsePlanRows(readFileSync(file, "utf8"));
      if (rows.length === 0) continue;
      const ticked = rows.filter((row) => row.checked).length;
      return { plan: inside.split(path.sep).join("/"), ticked, open: rows.length - ticked, changedAt: stat.mtimeMs };
    } catch { // no-excuse-ok: catch -- a plan that is gone or unreadable names nothing; the next source answers.
    }
  }
  return undefined;
}

const judged = (found: Found, running: boolean): CrucibleJudgement => ({
  mode: running || found.ticked > 0 ? "mid-run" : "premortem",
  plan: found.plan,
  ticked: found.ticked,
  open: found.open,
  running
});

/** This session's open run: the plan it works on, relative to the project. */
function runPlan(root: string, sessionID: string): string | undefined {
  try {
    const file = createRuntimePaths(root).lifecycleStateFile;
    if (!existsSync(file) || statSync(file).size > 1024 * 1024) return undefined;
    const work = readWorkState(JSON.parse(readFileSync(file, "utf8")), sessionID);
    if (work === undefined || (work.status !== "active" && work.status !== "paused") || !path.isAbsolute(work.planPath)) return undefined;
    return path.relative(root, work.planPath);
  } catch { // no-excuse-ok: catch -- an unreadable run record is no run; the plan sources below answer.
    return undefined;
  }
}

/** What lit-crucible does with this prompt; undefined is the pre-planning packet. Nothing here writes. */
export async function judgeCrucible(input: { readonly projectRoot: string; readonly directory?: string; readonly sessionID: string; readonly prompt: string }): Promise<CrucibleJudgement | undefined> {
  try {
    const root = realpathSync(input.projectRoot);
    const directory = input.directory === undefined ? undefined : realpathSync(input.directory);
    const named = planPath.exec(input.prompt.slice(0, scanned))?.[1];
    if (named !== undefined) {
      const found = readPlan(root, named, directory);
      if (found !== undefined) return judged(found, runPlan(root, input.sessionID) === found.plan);
      // A plan the user named and that cannot be read is said so; no other plan stands in for it. A brief of its own may
      // name the file its plan should go to, and stays a brief.
      const [before = "", after = ""] = input.prompt.split(named, 2);
      const rest = `${before} ${after.replace(/^[`*\])"'>]*(?:서|을|를|은|는|이|가|에|도)?(?=[\s`*\])"'>.,]|$)/u, "")}`.replace(/[`*[\]()"'<>@]+/gu, " ");
      return pointsAtPlan(rest) ? { mode: "missing", plan: named } : undefined;
    }
    if (!pointsAtPlan(input.prompt)) return undefined;
    const running = runPlan(root, input.sessionID);
    const own = running === undefined ? undefined : readPlan(root, running);
    if (own !== undefined) return judged(own, true);
    const waiting = waitingDraft(root, input.sessionID);
    const draft = waiting === undefined ? undefined : readPlan(root, waiting.plan);
    if (draft !== undefined && draft.open > 0) return judged(draft, false);
    const open = (await openPlans(root)).flatMap((name) => readPlan(root, name) ?? []).sort((left, right) => right.changedAt - left.changedAt);
    if (open.length === 0) return undefined;
    return open.length === 1 ? judged(open[0], false) : { mode: "ask", plans: open.slice(0, 3).map((found) => found.plan), more: Math.max(0, open.length - 3) };
  } catch { // no-excuse-ok: catch -- when the records cannot be read the packet still runs, as before.
    return undefined;
  }
}

const referenceUrl = new URL("../skills/lit-crucible/references/premortem.md", import.meta.url);

const planningOnlyNote =
  "This turn runs on the planning-only agent: it can start no helper and edit nothing. Judge it yourself and say so in the reply. For FIX or STOP print the exact plan lines and write nothing; the user, or the run in its own agent, applies them.";

/** The text added after the packet activation when the plan or run is judged instead. */
export function crucibleModeText(judgement: CrucibleJudgement, planningOnly: boolean): string {
  if (judgement.mode === "ask") {
    const more = judgement.more > 0 ? `, and ${judgement.more} more` : "";
    return `Crucible mode: undecided. Several plans are open (${judgement.plans.join(", ")}${more}); ask which one in one question and stop. Name no mode yet.`;
  }
  if (judgement.mode === "missing") {
    return `Crucible mode: plan not found (${judgement.plan}). Say on the first reply line that lit-crucible could not read that plan (it is missing, outside the project, or has no task rows), ask for the right path in one question, and stop. Write no plan and judge no other plan.`;
  }
  const rows = `${judgement.plan}, ${judgement.ticked} ticked and ${judgement.open} open task row(s)${judgement.running ? ", run active in this session" : ""}`;
  const label = judgement.mode === "mid-run" ? "mid-run check" : "plan premortem";
  return [
    `Crucible mode: ${label} (${rows}). Name it on the first reply line.`,
    "This is no lit-plan turn: write no new plan, start no work until the verdict is given, and keep a running start-work run where it is; after CONTINUE, or a FIX you may apply, in this session's active run the work follows in the same turn. The packet phases above do not apply; follow this reference.",
    ...(planningOnly ? [planningOnlyNote] : []),
    readFileSync(referenceUrl, "utf8").trim()
  ].join("\n");
}
