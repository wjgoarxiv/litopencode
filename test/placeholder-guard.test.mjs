import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// The CI step "No release-command placeholder guard" fails a push when a release command is spelled in one piece
// under these folders. This test reads that step's own term list and runs the same scan, so a local run fails first.
const root = fileURLToPath(new URL("..", import.meta.url));
const scanned = [".github", "package.json", "src", "test"];

function guardTerms() {
  const workflow = fs.readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8");
  const block = /terms=\(\n([\s\S]*?)\n\s*\)/u.exec(workflow)?.[1] ?? "";
  return block.split("\n").map((line) => [...line.matchAll(/"([^"]*)"/gu)].map((piece) => piece[1]).join("")).filter((term) => term !== "");
}

function filesUnder(target) {
  const full = path.join(root, target);
  if (!fs.existsSync(full)) return [];
  if (fs.statSync(full).isFile()) return [target];
  return fs.readdirSync(full).flatMap((name) => filesUnder(path.join(target, name)));
}

test("the CI placeholder guard lists the six release terms this test expects", () => {
  const terms = guardTerms();
  for (const part of [["npm publi", "sh"], ["NPM_", "TOKEN"], ["NODE_AUTH_", "TOKEN"], ["git pu", "sh"], ["git ta", "g"], ["--access publi", "c"]]) {
    assert.ok(terms.includes(part.join("")), `the workflow guard no longer lists ${part.join(" + ")}`);
  }
});

test("no release command is spelled in one piece under .github, package.json, src or test", () => {
  const terms = guardTerms();
  assert.ok(terms.length >= 6);
  const hits = [];
  for (const file of scanned.flatMap(filesUnder)) {
    if (path.basename(file) === "pack-report.json") continue;
    const text = fs.readFileSync(path.join(root, file), "utf8");
    for (const term of terms) if (text.includes(term)) hits.push(`${file}: ${term}`);
  }
  assert.deepEqual(hits, [], "CI would fail on these; build the word from parts or escape one letter");
});
