import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createDeliverableHedgeGuard } from "../src/deliverable-hedge-guard.ts";
import { negationClusterFindings, parseRules, scanText } from "../skills/lit-humanizer/scripts/core.mjs";

// The humanizer skips internal files (plans, evidence, ledgers, handoff files, the product's dot state folders). It
// judges the path from the project root down, so a project that merely lives under such a folder is still scanned.
// The root is the nearest folder above the file that holds a `.git`; with none, the whole path counts.
const rules = parseRules(readFileSync(new URL("../skills/lit-humanizer/rules.json", import.meta.url), "utf8"));
const cases = JSON.parse(readFileSync(new URL("./fixtures/lit-humanizer/negation-cluster-cases.json", import.meta.url), "utf8"));
const cluster = cases.positive.find((fixture) => fixture.id.startsWith("p01-")).text;
const label = "Source: unrequested report\n";

async function withProjects(run) {
  const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-internal-path-")));
  const project = path.join(base, "plans", ".litscratch", "evidence", "proj");
  const loose = path.join(base, "plans", ".litscratch", "evidence", "loose");
  for (const folder of [".git", "docs", "plans", "evidence", ".litopencode"]) await fs.mkdir(path.join(project, folder), { recursive: true });
  await fs.mkdir(path.join(loose, "docs"), { recursive: true });
  try {
    await run({ project, loose });
  } finally {
    await fs.rm(base, { recursive: true, force: true });
  }
}

const write = (file, content) => ({ tool: "write", sessionID: "s", callID: "c", args: { filePath: file, content } });

test("the pre-write guard reads the path from the project root, so a project under plans/ and a dot folder is scanned", async () => {
  await withProjects(async ({ project, loose }) => {
    const guard = createDeliverableHedgeGuard({ projectRoot: project });
    try {
      await assert.rejects(guard.before(write(path.join(project, "docs", "a.md"), label)), /LIT_HUMANIZER_BLOCKED.*en-plain-meta-label/u, "docs/ in the project is scanned");
      await assert.rejects(guard.before(write(path.join(project, "docs", "a.md"), `${cluster}\n`)), /LIT_HUMANIZER_BLOCKED.*negation-cluster/u);
      for (const internal of ["plans/x.md", "evidence/notes.md", ".litopencode/x.md", "HANDOFF.md", "docs/ledgers/x.md"]) {
        await guard.before(write(path.join(project, internal), label));
      }
      await guard.before(write(path.join(loose, "docs", "a.md"), label));
    } finally {
      guard.dispose();
    }
  });
});

test("a .git placed inside an internal folder does not turn that folder into a project root", async () => {
  await withProjects(async ({ project }) => {
    await fs.mkdir(path.join(project, "plans", ".git"), { recursive: true });
    await fs.mkdir(path.join(project, ".litopencode", ".git"), { recursive: true });
    await fs.mkdir(path.join(project, "evidence", ".git"), { recursive: true });
    const guard = createDeliverableHedgeGuard({ projectRoot: project });
    try {
      for (const internal of ["plans/sub/x.md", ".litopencode/notes.md", "evidence/notes.md"]) {
        const file = path.join(project, internal);
        assert.deepEqual(scanText(label, rules, file), [], internal);
        assert.deepEqual(negationClusterFindings(cluster, file), [], internal);
        await guard.before(write(file, label));
      }
      await assert.rejects(guard.before(write(path.join(project, "docs", "a.md"), label)), /LIT_HUMANIZER_BLOCKED/u, "the real project root still counts");
    } finally {
      guard.dispose();
    }
  });
});

test("the command line reads a relative name and stdin as the text given, whatever folder it runs from", async () => {
  await withProjects(async ({ loose }) => {
    const work = path.join(loose, "work");
    await fs.mkdir(path.join(work, "docs"), { recursive: true });
    await fs.mkdir(path.join(work, "plans"), { recursive: true });
    await fs.writeFile(path.join(work, "docs", "a.md"), label);
    await fs.writeFile(path.join(work, "plans", "x.md"), label);
    const detect = fileURLToPath(new URL("../skills/lit-humanizer/scripts/detect.mjs", import.meta.url));
    const run = (args, input) => spawnSync(process.execPath, [detect, "--json", ...args], { cwd: work, input, encoding: "utf8" });
    const hits = (result) => JSON.parse(result.stdout).findings.map((finding) => finding.rule);
    assert.ok(hits(run([], label)).includes("en-plain-meta-label"), "stdin from a folder under plans/ with no .git above still reports");
    assert.ok(hits(run(["--path", "docs/a.md"], label)).includes("en-plain-meta-label"), "a relative label counts as given");
    assert.ok(hits(run(["docs/a.md"])).includes("en-plain-meta-label"), "a relative file from that folder still reports");
    assert.deepEqual(hits(run(["plans/x.md"])), [], "a relative name with plans in it is still internal");
    assert.deepEqual(hits(run(["--path", "plans/x.md"], label)), []);
  });
});

test("the scanner script reads the path from the project root too", async () => {
  await withProjects(async ({ project, loose }) => {
    const docs = path.join(project, "docs", "a.md");
    assert.ok(scanText(label, rules, docs).some((finding) => finding.rule === "en-plain-meta-label"), "docs/ in the project is scanned");
    assert.ok(negationClusterFindings(cluster, docs).length > 0);
    for (const internal of ["plans/x.md", "evidence/notes.md", ".litopencode/x.md", "HANDOFF.md", "docs/ledgers/x.md"]) {
      const file = path.join(project, internal);
      assert.deepEqual(scanText(label, rules, file), [], internal);
      assert.deepEqual(negationClusterFindings(cluster, file), [], internal);
    }
    const looseFile = path.join(loose, "docs", "a.md");
    assert.deepEqual(scanText(label, rules, looseFile), [], "with no .git above the file the whole path counts, as before");
    assert.deepEqual(negationClusterFindings(cluster, looseFile), []);
    assert.deepEqual(scanText(label, rules, "plans/notes.md"), [], "a relative path counts as given");
    assert.deepEqual(scanText(label, rules, "evidence/notes.md"), []);
  });
});
