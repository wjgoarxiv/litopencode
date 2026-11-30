import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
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
