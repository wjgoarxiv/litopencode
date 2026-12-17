// The helper ladder of a typed `lit` work prompt. Helpers earn their cost in a few task shapes only: reading
// across many files (one explore subagent keeps the main context small), separate units of work (one subagent
// per unit, a git worktree per writer), many similar items (a batched fan-out, asked first because it costs a
// multiple of the tokens) and risky changes (one fresh-context reviewer before the end). Everything else stays
// single, so coupled edits and small tasks are never split. The rung is read from the prompt words alone and
// each rung is held to recall >= 0.85 and near-miss false positives <= 0.10 on test/fixtures/route-ladder
// (the dev half and the sealed held-out half). activation-routing.ts adds the line to work routes only.
export type RouteRung = "single" | "explore" | "parallel" | "fan-out" | "review";

export const routeRungs: readonly RouteRung[] = Object.freeze(["single", "explore", "parallel", "fan-out", "review"]);

// "lit explain …", "what is …": a question about the code, answered in place.
const explanationAsk = /^\s*lit\s+(?:what\s+(?:is|are|does)|explain|describe|why\b)|\bwhat\s+is\s+an?\b|설명해|뭐야|뭔지/iu;
// A change whose mistakes are costly. Strong risk (security holes, migrations, data loss) is reviewed whatever
// else the prompt touches; weak risk (auth, money, release, deploy) only when the change is not a surface one.
const strongRisk = /\bmigrat\w*|\bsecurity\b|\bsecure\b|\binsecure\b|\bbypass\w*|\bvulnerab\w*|\binjection\b|\bcredential|\bencrypt\w*|\bwithout\s+losing\b|\bkeep\s+all\s+rows\b|\bdata\s+loss\b|마이그레이션|보안|우회|취약|암호화|데이터\s?손실/iu;
const weakRisk = /\bauth(?:n|z|entication|enticat\w*|ori[sz]ation|ori[sz]e[sd]?)?\b|\bpassword|\bexpir\w*\s+tokens?\b|\btoken\s+(?:check|comparison|expiry)|\breleases?\b(?!\s+(?:the|a|an|its|their|our|my|this|that|it|them)\b)|\bdeploy\w*|\blogin\b|\bsession\s+handling\b|인증|결제|배포/iu;
// A risky word on a surface or text change (release notes, a login button, a typo on the password page).
// 색 alone is colour; inside 검색 (search) or 색인 (index) it is not.
const surfaceChange = /\b(?:notes?|docs?|documentation|readme|changelog|typos?|comments?|colou?rs?|buttons?|styles?|css|labels?|wording|icons?|rename)\b|오타|문서|주석|(?<![가-힣])색(?!인)|버튼|문구/iu;
// A year, or an HTTP status before pages or errors, is not a count of items.
const itemCount = String.raw`(?!(?:19|20)\d\d\b)(?![45]\d\d\s+(?:pages?|errors?|responses?|status\w*|handlers?)\b)[1-9]\d{1,3}`;
const manySimilarItems = new RegExp(String.raw`\b(?:all\s+)?(?:${itemCount}|dozens\s+of|hundreds\s+of)\s+(?:\w+\s+){0,2}(?:files|pages|records|items|endpoints|tests|fixtures|modules|components)\b|\bdozens\s+of\b|\bhundreds\s+of\b|수십\s?개|수백\s?개`, "iu");
const unitNoun = String.raw`(?:packages?|services?|modules?|apps?|repos(?:itories)?|crates?|components|workspaces?)`;
// "when every app starts" or "where all imported modules reload" describe a bug, not units of work.
const notCondition = String.raw`(?<!\b(?:when|whenever|where|if|while|after|before|once)\s+(?:\w+\s+){0,2})`;
const separateUnits = new RegExp(String.raw`${notCondition}\b(?:each|every|all)\s+(?:of\s+the\s+)?(?:\w+\s+){0,2}${unitNoun}\b|\bin\s+parallel\b|\b(?:one|a)\s+(?:package|service|module)\s+at\s+a\s+time\b|\b[\w-]+,\s*[\w-]+,?\s+(?:and|&)\s+[\w-]+\s+${unitNoun}\b|(?:각|모든)\s?(?:패키지|서비스|모듈)|병렬`, "iu");
const repoWideRead = /\bfind\s+(?:all|every)\b|\blist\s+every\b|\bmap\s+(?:out\s+)?(?:how|which|where)\b|\btrace\s+how\b[^.?!]*\b(?:across|through)\b|\baudit\s+(?:the\s+)?(?:whole\s+)?(?:repo|repository|codebase|project)\b|\bacross\s+the\s+(?:repo|repository|codebase)\b|\bwhole\s+(?:repo|repository|codebase)\b|(?:코드베이스|저장소|레포)\s?전체/iu;
const changeVerb = /\b(?:fix|harden|migrate|encrypt|change|update|upgrade|split|rename|add|remove|delete|replace|rewrite|refactor|convert|implement)\b|고쳐|바꿔|수정|추가|삭제/iu;

/** The rung of one prompt; "single" unless a signal fires. Precedence: review, fan-out, parallel, explore. */
export function routeRung(prompt: string): RouteRung {
  const text = prompt.replace(/`[^`]*`/gu, " ");
  if (explanationAsk.test(text)) return "single";
  // Reading across the repo with no change asked is exploring, even when the subject is a risky one.
  const repoWide = repoWideRead.test(text);
  if (repoWide && !changeVerb.test(text)) return "explore";
  if (strongRisk.test(text) || (weakRisk.test(text) && !surfaceChange.test(text))) return "review";
  if (manySimilarItems.test(text)) return "fan-out";
  if (separateUnits.test(text)) return "parallel";
  return repoWide ? "explore" : "single";
}

const request = "Typing `lit` is the user's request for this routing, subagents included.";
const routeLines: Readonly<Record<Exclude<RouteRung, "single">, string>> = Object.freeze({
  explore: `Route: explore. The task reads across many files. One explore subagent (OpenCode's task tool with subagent_type explore; the subagent tool on OpenCode 2) does the reading and returns a short list with file:line; the edits and the answer stay with you. ${request}`,
  parallel: `Route: parallel. The task names separate units. Shared pieces the units need come first, done by you; then each independent unit goes to its own general subagent through the task tool, one call per unit, all in one message, and a unit that writes files works in its own git worktree that you create and name in its prompt; then you merge and run every unit's tests yourself. Units that edit the same files stay with you. ${request}`,
  "fan-out": `Route: fan-out. Many similar items. Ask the user once, in one line: \`Route: fan-out, ~<n> subagents, about <k>x the tokens of doing it alone. yes?\`, and start the subagents (task tool calls in batches, all of a batch in one message) only on yes; until then, and on no, work through the items yourself. ${request}`,
  review: `Route: review. The change is risky (data, security, auth or release). Before finishing, one fresh-context reviewer (a general subagent through the task tool) gets the task, the diff and the check commands, and reports only concrete failures with the input that shows them. Its brief sets a limit: about five minutes, the likeliest failures first, no exhaustive sweeps, then report what it has. Fix what it confirms, rerun the checks, then finish. ${request}`
});

/** The Route line of a rung, or undefined for single. */
export function routeLadderLine(rung: RouteRung): string | undefined {
  return rung === "single" ? undefined : routeLines[rung];
}

/** The routed modes that are work routes. Review, research, plan and deliverable routes have their own shape. */
export const ladderModes: ReadonlySet<string> = new Set(["lit-loop", "lit-task", "debugging", "refactor", "structural-search"]);
