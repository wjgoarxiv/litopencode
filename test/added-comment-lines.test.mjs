// Q05: the added-comment extractor that feeds the comment-checker skill after an edit.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addedCommentLines, addedCommentNote } from "../src/added-comment-lines.ts";

test("Q05: a whole-line comment added in a .js file is handed over", () => {
  assert.deepEqual(addedCommentLines("edit", { filePath: "a.js", oldString: "const x = 1;", newString: "// sets x\nconst x = 1;" }), ["// sets x"]);
});

test("Q05: a trailing comment after code is not handed over, and the note states the whole-line limit", () => {
  assert.deepEqual(addedCommentLines("edit", { filePath: "a.js", oldString: "", newString: "const x = 1; // sets x" }), []);
  const note = addedCommentNote("edit", { filePath: "a.js", oldString: "", newString: "// one\nconst x = 1; // two" });
  assert.match(note, /whole-line comments only; a comment after code on the same line is not listed/u);
});

test("Q05: an existing comment kept while code is added hands over nothing", () => {
  assert.equal(addedCommentNote("edit", { filePath: "a.ts", oldString: "// keep\nf();", newString: "// keep\nf();\ng();" }), undefined);
});

test("Q05: a Python `# note` line is handed over, and block-comment continuation lines too", () => {
  assert.deepEqual(addedCommentLines("write", { filePath: "m.py", content: "# note\nx = 1\n" }), ["# note"]);
  assert.deepEqual(addedCommentLines("edit", { filePath: "a.ts", oldString: "", newString: "/**\n * Explains.\n */\nf();" }), ["/**", "* Explains.", "*/"]);
  assert.deepEqual(addedCommentLines("apply_patch", { patchText: "*** Begin Patch\n*** Update File: b.go\n+// added\n+x := 1\n-// gone\n*** End Patch" }), ["// added"]);
  assert.deepEqual(addedCommentLines("bash", { command: "echo" }), [], "an unknown tool shape gives nothing");
});

test("Q05 must never: the note lists lines and the limit, with no verdict on any comment", () => {
  const note = addedCommentNote("edit", { filePath: "a.js", oldString: "", newString: "// sets x\nconst x = 1;" });
  assert.match(note, /comment-checker/u);
  assert.match(note, /^- \/\/ sets x$/mu);
  assert.doesNotMatch(note, /\b(?:good|bad|useless|redundant|keep this|delete this|fine)\b/iu);
});
