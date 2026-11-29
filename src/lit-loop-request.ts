// A bare `lit <task>` routes to lit-loop, the base loop, so its activation and skill plan are lit-loop's. Only an
// explicit loop request (`lit loop …`, or words that ask for long or multi-turn work) also takes lit-loop's
// resume and native-goal behaviour; a bounded bare lit keeps what it had as lit-task: it resumes no paused loop
// and starts no native goal by itself. `sessionMode` is the mode those two decisions read.
const loopWord = /(?:^|[^a-z0-9])(?:lit|litwork|litopencode)[\s_-]+loop(?![a-z0-9])/u;
const longWork = /\b(?:long[- ]running (?:task|work|project)|multi[- ]turn|across (?:multiple )?turns|over (?:multiple|several) turns|in-depth research|durable (?:workflow|goal|task|state|ledger)|continue until (?:all|every)\b)/u;

export function explicitLitLoopRequest(text: string): boolean {
  const lower = text.toLowerCase();
  return loopWord.test(lower) || longWork.test(lower);
}

/** The mode a re-entry or native-goal decision reads for a routed prompt: a bounded bare lit reads as lit-task. */
export function sessionMode<T extends string>(mode: T, text: string): T | "lit-task" {
  return mode === "lit-loop" && !explicitLitLoopRequest(text) ? "lit-task" : mode;
}
