import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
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

// The workflow step as written: its bash text, run against small folders instead of the repository.
function guardStepText() {
  const lines = fs.readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8").split("\n");
  const start = lines.findIndex((line) => line.includes("name: No release-command placeholder guard"));
  assert.ok(start >= 0, "the workflow has the guard step");
  const run = lines.findIndex((line, index) => index > start && /^\s+run: \|\s*$/u.test(line));
  const indent = /^(\s*)/u.exec(lines[run + 1])[1].length;
  const body = [];
  for (let index = run + 1; index < lines.length && (lines[index].trim() === "" || /^(\s*)/u.exec(lines[index])[1].length >= indent); index += 1) body.push(lines[index].slice(indent));
  return body.join("\n");
}

function runGuardIn(folders, planted) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-guard-"));
  try {
    for (const folder of folders) {
      if (folder === "package.json") fs.writeFileSync(path.join(dir, folder), "{}\n");
      else {
        fs.mkdirSync(path.join(dir, folder), { recursive: true });
        fs.writeFileSync(path.join(dir, folder, "file.txt"), `${planted ?? "harmless"}\n`);
      }
    }
    return spawnSync("bash", ["-e", "-c", guardStepText()], { cwd: dir, encoding: "utf8" });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("the guard step scans exactly the folders this test scans, and a missing folder fails it instead of passing", (t) => {
  const grep = guardStepText().split("\n").find((line) => line.includes("grep -R"));
  assert.ok(grep !== undefined);
  assert.deepEqual(grep.slice(grep.indexOf('"$term"') + '"$term"'.length).split(/;|\|\|/u)[0].trim().split(/\s+/u), scanned);
  for (const target of scanned) assert.ok(fs.existsSync(path.join(root, target)), `${target} exists, so the scan reads something`);
  assert.ok(filesUnder("src").length > 0 && filesUnder("test").length > 0 && filesUnder(".github").length > 0);
  const clean = runGuardIn(scanned);
  if (clean.error?.code === "ENOENT" || process.platform === "win32") {
    t.skip("bash is not available here");
    return;
  }
  assert.equal(clean.status, 0, `a clean tree passes: ${clean.stderr}`);
  assert.match(clean.stdout, /placeholder guard passed/u);
  const planted = runGuardIn(scanned, ["git pu", "sh origin HEAD"].join(""));
  assert.notEqual(planted.status, 0, "a release command in one piece fails the step");
  for (const missing of scanned) {
    const result = runGuardIn(scanned.filter((target) => target !== missing));
    assert.notEqual(result.status, 0, `a missing ${missing} must fail the step, not pass it`);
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
