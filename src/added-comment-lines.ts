// Q05: after an edit, the whole-line comments it added are handed to the model with a pointer to the
// comment-checker skill. This is an extractor, not a judge: it lists lines and never says whether one should stay.
// New means present in the new text and not in the old, in order. A comment after code on the same line is not
// found, and the note says so. An unknown tool shape gives nothing.
import path from "node:path";

const slash = new Set([".js", ".mjs", ".cjs", ".jsx", ".ts", ".mts", ".cts", ".tsx", ".c", ".h", ".cc", ".cpp", ".hpp", ".go", ".rs", ".java", ".kt", ".kts", ".swift", ".cs", ".php", ".scala", ".dart", ".css", ".scss", ".less"]);
const hash = new Set([".py", ".rb", ".sh", ".bash", ".zsh", ".yaml", ".yml", ".toml", ".pl", ".r", ".ex", ".exs"]);
const dash = new Set([".sql", ".lua", ".hs"]);
const markup = new Set([".html", ".htm", ".xml", ".svg", ".vue", ".svelte", ".md"]);

function isComment(ext: string, line: string): boolean {
  if (line === "") return false;
  if (slash.has(ext)) return /^(?:\/\/|\/\*|\*\/?|\*)/u.test(line) && !/^\*\*\w/u.test(line);
  if (hash.has(ext)) return line.startsWith("#") && !line.startsWith("#!");
  if (dash.has(ext)) return line.startsWith("--");
  if (markup.has(ext)) return line.startsWith("<!--");
  return false;
}

function pairs(tool: string, args: unknown): Array<{ readonly file: string; readonly before: string; readonly after: string }> {
  if (typeof args !== "object" || args === null) return [];
  const record = args as Record<string, unknown>;
  const file = typeof record.filePath === "string" ? record.filePath : typeof record.path === "string" ? record.path : undefined;
  if (tool === "edit" && file !== undefined && typeof record.newString === "string") {
    return [{ file, before: typeof record.oldString === "string" ? record.oldString : "", after: record.newString }];
  }
  if (tool === "write" && file !== undefined && typeof record.content === "string") return [{ file, before: "", after: record.content }];
  if (tool === "multiedit" && file !== undefined && Array.isArray(record.edits)) {
    return record.edits.flatMap((entry) => {
      const edit = typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>) : {};
      return typeof edit.newString === "string" ? [{ file, before: typeof edit.oldString === "string" ? edit.oldString : "", after: edit.newString }] : [];
    });
  }
  const patch = typeof record.patchText === "string" ? record.patchText : typeof record.patch === "string" ? record.patch : undefined;
  if ((tool === "apply_patch" || tool === "patch") && patch !== undefined) {
    const out: Array<{ file: string; before: string; after: string }> = [];
    let current: { file: string; before: string[]; after: string[] } | undefined;
    for (const line of patch.split("\n")) {
      const header = /^(?:\*\*\* (?:Add|Update) File: |\+\+\+ b\/)(.+)$/u.exec(line);
      if (header !== null) {
        if (current !== undefined) out.push({ file: current.file, before: current.before.join("\n"), after: current.after.join("\n") });
        current = { file: header[1].trim(), before: [], after: [] };
      } else if (current !== undefined && line.startsWith("+") && !line.startsWith("+++")) current.after.push(line.slice(1));
      else if (current !== undefined && line.startsWith("-") && !line.startsWith("---")) current.before.push(line.slice(1));
    }
    if (current !== undefined) out.push({ file: current.file, before: current.before.join("\n"), after: current.after.join("\n") });
    return out;
  }
  return [];
}

export function addedCommentLines(tool: string, args: unknown): readonly string[] {
  const lines: string[] = [];
  for (const { file, before, after } of pairs(tool, args)) {
    const ext = path.extname(file).toLowerCase();
    const old = new Set(before.split("\n").map((line) => line.trim()));
    for (const raw of after.split("\n")) {
      const line = raw.trim();
      if (isComment(ext, line) && !old.has(line)) lines.push(line);
    }
  }
  return lines;
}

/** The note added to an edit's result, or undefined when the edit added no whole-line comment. */
export function addedCommentNote(tool: string, args: unknown): string | undefined {
  const lines = addedCommentLines(tool, args).slice(0, 20);
  if (lines.length === 0) return undefined;
  return [
    "LitOpenCode: this edit added these comment lines. Load the comment-checker skill and judge each one against it (whole-line comments only; a comment after code on the same line is not listed):",
    ...lines.map((line) => `- ${line}`)
  ].join("\n");
}
