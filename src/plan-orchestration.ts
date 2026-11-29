// Who runs each row of a plan. A plan whose rows all run in the main session says so in one line,
// `Orchestration: single lane`. A plan that hands a row to an OpenCode `task` subagent or to the user, or that
// runs rows at the same time, must say before work starts what each row waits for, who runs it, where, and how
// its result comes back: a dependency matrix and a `## Orchestration` section. `/start-work save-plan` refuses a
// plan with findings (durable-plan.ts), and review-work's plan review audits the same parts.
import { litOpenCodeSpecialistAgents } from "./agents/specialists.ts";

export const singleLaneLine = "Orchestration: single lane";
export const matrixColumns = Object.freeze(["Row", "Needs first", "Same lane as", "Runs with", "Who must act besides the agent"]);
export const executorColumns = Object.freeze(["Row", "Executor", "Why", "Fallback"]);
export const courierColumns = Object.freeze(["Row", "Question", "Where to ask", "Answer file", "Meanwhile", "If no answer"]);
export const orchestrationParts = Object.freeze(["Executors", "Isolation", "Concurrency", "Hand-back", "Watchdog", "Courier rows", "Guard notes"]);

/** The OpenCode `task` subagents this product registers; a plan may hand a row only to one of these. */
export const taskSubagentIds: readonly string[] = Object.freeze(litOpenCodeSpecialistAgents.filter((agent) => agent.mode === "subagent").map((agent) => agent.id));

type Executor = { readonly name: string; readonly delegate: boolean; readonly matches: (cell: string) => boolean };

const executors: readonly Executor[] = [
  { name: "main session", delegate: false, matches: (cell) => /^(?:the )?main session\b/iu.test(cell) },
  { name: "a task subagent (one of the registered ids)", delegate: true, matches: (cell) => namesSubagent(cell) },
  { name: "the user", delegate: false, matches: (cell) => /^(?:the )?(?:user|maintainer)\b/iu.test(cell) }
];

function namesSubagent(cell: string): boolean {
  const words = cell.toLowerCase().match(/[a-z][a-z0-9-]*/gu) ?? [];
  return words.some((word) => taskSubagentIds.includes(word));
}

// Words in a checklist row that hand it to someone else or run it beside another row.
const delegateWords = /\b(?:sub-?agents?|task tool|second agent|teammates?|in parallel|parallel lanes?)\b/iu;
const emptyCell = /^(?:|-|—|none|n\/a|no)$/iu;

/** The plan's lines outside fenced code blocks; fenced text is an example, never a declaration. */
function visibleLines(text: string): string[] {
  const out: string[] = [];
  let fence: string | undefined;
  for (const line of text.split(/\r?\n/u)) {
    const marker = /^\s*(```+|~~~+)/u.exec(line)?.[1];
    if (marker !== undefined) {
      if (fence === undefined) fence = marker[0];
      else if (marker[0] === fence) fence = undefined;
      continue;
    }
    if (fence === undefined) out.push(line);
  }
  return out;
}

/** The lines under a `##` or `###` heading, up to the next heading of the same or a higher level. */
function section(lines: readonly string[], title: string, from = 0): string[] | undefined {
  const pattern = new RegExp(`^(#{2,3}) ${title.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}\\s*$`, "iu");
  const start = lines.findIndex((line, index) => index >= from && pattern.test(line));
  if (start === -1) return undefined;
  const depth = (/^#+/u.exec(lines[start]) as RegExpExecArray)[0].length;
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const heading = /^(#+) /u.exec(line);
    if (heading !== null && heading[1].length <= depth) break;
    body.push(line);
  }
  return body;
}

type Table = { readonly header: readonly string[]; readonly rows: readonly Readonly<Record<string, string>>[] };

const cellsOf = (line: string): string[] => line.trim().replace(/^\|/u, "").replace(/\|$/u, "").split("|").map((cell) => cell.trim());
const isTableLine = (line: string): boolean => /^\s*\|.*\|\s*$/u.test(line);
const isRuleLine = (line: string): boolean => /^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/u.test(line);

function firstTable(block: readonly string[]): Table | undefined {
  const at = block.findIndex(isTableLine);
  if (at === -1) return undefined;
  const header = cellsOf(block[at]);
  const rows: Record<string, string>[] = [];
  for (const line of block.slice(at + 1)) {
    if (!isTableLine(line)) break;
    if (isRuleLine(line)) continue;
    const values = cellsOf(line);
    rows.push(Object.fromEntries(header.map((name, index) => [name, values[index] ?? ""])));
  }
  return { header, rows };
}

const missing = (table: Table, columns: readonly string[]): string[] => columns.filter((column) => !table.header.includes(column));

/** Row ids a cell names: `3`, `2, 4`, `rows 5 to 7`, `1-3`. A range wider than 200 rows is ignored. */
function rowIds(cell: string): string[] {
  const ids = new Set<string>();
  for (const raw of cell.split(/,|\band\b/u)) {
    const part = raw.trim().replace(/^rows?\s+/iu, "");
    const range = /^(\d+)\s*(?:to|-|–)\s*(\d+)$/u.exec(part);
    if (range !== null) {
      const first = Number(range[1]);
      const last = Number(range[2]);
      if (last - first <= 200) for (let row = first; row <= last; row += 1) ids.add(String(row));
    } else if (/^\d+$/u.test(part)) ids.add(part);
  }
  return [...ids];
}

/** Numbers of the plan's implementation rows: column-zero `- [ ] N.` lines outside fences. */
function planRows(lines: readonly string[]): string[] {
  return lines.map((line) => /^- \[[ xX]\] (\d+)\. /u.exec(line)?.[1]).filter((row): row is string => row !== undefined);
}

/** True when the plan shows that someone besides the main session runs a row, or that rows run together. */
export function planDelegates(text: string): boolean {
  const lines = visibleLines(text);
  if (lines.some((line) => /^## Orchestration\s*$/u.test(line) || /^#{2,3} Dependency matrix\s*$/iu.test(line))) return true;
  let inRow = false;
  for (const line of lines) {
    if (/^- \[[ xX]\] F?\d+\. /u.test(line)) inRow = true;
    else if (!/^\s+\S/u.test(line)) inRow = false;
    if (inRow && delegateWords.test(line)) return true;
  }
  return false;
}

export type OrchestrationCheck = { readonly ok: boolean; readonly findings: readonly string[]; readonly delegates: boolean };

/** Everything a delegating plan still lacks, one finding per missing part. A single-lane plan passes. */
export function checkPlanOrchestration(text: string): OrchestrationCheck {
  const findings: string[] = [];
  const lines = visibleLines(text);
  const singleLane = lines.some((line) => line.trim() === singleLaneLine);
  const sectionAt = lines.findIndex((line) => /^## Orchestration\s*$/u.test(line));
  const delegates = planDelegates(text);
  if (singleLane) {
    if (sectionAt !== -1) findings.push(`the plan says "${singleLaneLine}" and also has a ## Orchestration section; keep one of them`);
    else if (delegates) findings.push(`the plan says "${singleLaneLine}" but a row hands work to someone else or runs beside another row; write the ## Orchestration section instead`);
    return { ok: findings.length === 0, findings, delegates };
  }
  if (!delegates) return { ok: true, findings, delegates };

  const rows = planRows(lines);
  const matrix = lines
    .flatMap((line, index) => (/^#{2,3} Dependency matrix\s*$/iu.test(line) ? [firstTable(section(lines, "Dependency matrix", index) ?? [])] : []))
    .find((table) => table !== undefined && table.rows.length > 0);
  if (matrix === undefined) {
    findings.push(`a "Dependency matrix" table with the columns ${matrixColumns.join(" | ")}`);
  } else if (missing(matrix, matrixColumns).length > 0) {
    findings.push(`the dependency matrix lacks the column(s) ${missing(matrix, matrixColumns).join(", ")}`);
  } else {
    const lanes = new Map<string, Readonly<Record<string, string>>>();
    for (const row of matrix.rows) for (const id of rowIds(row.Row)) lanes.set(id, row);
    const absent = rows.filter((id) => !lanes.has(id));
    if (absent.length > 0) findings.push(`the dependency matrix has no line for row(s) ${absent.join(", ")}`);
    for (const [id, row] of lanes) {
      const lane = row["Same lane as"];
      if (emptyCell.test(lane)) continue;
      for (const other of rowIds(row["Runs with"])) {
        const peer = lanes.get(other);
        if (peer !== undefined && other !== id && peer["Same lane as"].toLowerCase() === lane.toLowerCase()) {
          findings.push(`rows ${id} and ${other} run together but share the lane "${lane}"; one writer per checkout`);
        }
      }
    }
  }

  if (sectionAt === -1) {
    findings.push(`a ## Orchestration section (parts: ${orchestrationParts.join(", ")}), or the single line "${singleLaneLine}" when nobody else works on the plan`);
    return { ok: false, findings, delegates };
  }
  const body = section(lines, "Orchestration", sectionAt) ?? [];
  const part = (title: string): string[] | undefined => section(body, title);
  for (const title of orchestrationParts) {
    const lines = part(title);
    if (lines === undefined) findings.push(`the part ### ${title} under ## Orchestration`);
    else if (!lines.some((line) => line.trim() !== "")) findings.push(`text under ### ${title}, which is empty`);
  }

  const executorPart = part("Executors");
  const table = executorPart === undefined ? undefined : firstTable(executorPart);
  if (executorPart !== undefined && (table === undefined || table.rows.length === 0)) {
    findings.push(`a table under ### Executors with the columns ${executorColumns.join(" | ")}`);
  } else if (table !== undefined) {
    const lacking = missing(table, executorColumns);
    if (lacking.length > 0) findings.push(`the executors table lacks the column(s) ${lacking.join(", ")}`);
    else {
      const named = new Set(table.rows.flatMap((row) => rowIds(row.Row)));
      const absent = rows.filter((id) => !named.has(id));
      if (absent.length > 0) findings.push(`an executor for row(s) ${absent.join(", ")}`);
      const choices = `the main session, the user, or a task subagent (${taskSubagentIds.join(", ")})`;
      for (const row of table.rows) {
        const kind = executors.find((executor) => executor.matches(row.Executor));
        if (kind === undefined) {
          findings.push(`row ${row.Row} names the executor "${row.Executor}", which LitOpenCode cannot launch; use ${choices}`);
          continue;
        }
        if (emptyCell.test(row.Why)) findings.push(`a reason for the executor of row ${row.Row}`);
        if (kind.delegate && emptyCell.test(row.Fallback)) findings.push(`a fallback for row ${row.Row}, which is handed to a task subagent`);
        else if (kind.delegate && !executors.some((executor) => executor.matches(row.Fallback))) {
          findings.push(`row ${row.Row} falls back to "${row.Fallback}", which LitOpenCode cannot launch; use ${choices}`);
        }
      }
    }
  }

  const courier = part("Courier rows");
  const firstText = courier?.find((line) => line.trim() !== "");
  const courierTable = courier === undefined ? undefined : firstTable(courier);
  if (firstText !== undefined && (courierTable !== undefined || !/^\s*none\b/iu.test(firstText))) {
    if (courierTable === undefined || courierTable.rows.length === 0) findings.push(`### Courier rows as "none" or a table with the columns ${courierColumns.join(" | ")}`);
    else if (missing(courierTable, courierColumns).length > 0) findings.push(`the courier table lacks the column(s) ${missing(courierTable, courierColumns).join(", ")}`);
    else {
      for (const row of courierTable.rows) {
        const empty = courierColumns.filter((column) => column === "Meanwhile" ? row[column].trim() === "" : emptyCell.test(row[column]));
        if (empty.length > 0) findings.push(`${empty.join(", ")} for courier row ${row.Row === "" ? "?" : row.Row}`);
      }
    }
  }
  return { ok: findings.length === 0, findings, delegates };
}

/** The save-plan refusal: each finding names a missing part. */
export function describeOrchestrationFindings(findings: readonly string[]): string {
  return [
    "The plan hands rows to someone besides the main session (or runs rows together), so it must say who runs each row before work starts. Add:",
    ...findings.map((finding) => `- ${finding}`),
    `A plan whose rows all run in the main session needs only the line "${singleLaneLine}".`
  ].join("\n");
}
