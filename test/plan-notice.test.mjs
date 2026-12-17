// X23: the first turn of a session is told the newest saved plan and its open rows, once.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { persistApprovedPlan } from "../src/durable-plan.ts";
import { createPlanNotice } from "../src/plan-notice.ts";

async function project() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-plan-notice-")));
  const save = (slug, rows) => persistApprovedPlan(dir, { schemaVersion: 1, requestId: `req-${slug}`, revision: 1, slug, approved: true, markdown: `# ${slug}\n\n## TODOs\n${rows.join("\n")}\n\nOrchestration: single lane\n` });
  return { dir, save, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("X23: the first turn names the newest saved plan with its open rows, once per session", async () => {
  const p = await project();
  try {
    await p.save("alpha", ["- [ ] 1. one", "- [x] 2. two"]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await p.save("beta", ["- [ ] 1. one", "- [ ] 2. two"]);
    const notice = createPlanNotice({ projectRoot: p.dir, ownerOf: async () => undefined });
    const first = await notice.systemText("ses");
    assert.equal(first.length, 1);
    assert.match(first[0], /^Newest saved plan: \.litopencode\/plans\/beta\.md \(2 open rows\)/u);
    assert.deepEqual(await notice.systemText("ses"), [], "once per session");
  } finally {
    p.cleanup();
  }
});

test("X23 must never: a session that runs a plan is not pointed at a newer one", async () => {
  const p = await project();
  try {
    await p.save("beta", ["- [ ] 1. one"]);
    const notice = createPlanNotice({ projectRoot: p.dir, ownerOf: async () => "ses_run" });
    assert.deepEqual(await notice.systemText("ses_run"), []);
    assert.equal((await notice.systemText("ses_other")).length, 1);
  } finally {
    p.cleanup();
  }
});

test("X23: no plans folder, a symlinked plan or an unreadable state give no notice and no error", async () => {
  const p = await project();
  try {
    const notice = createPlanNotice({ projectRoot: p.dir, ownerOf: async () => { throw new Error("unreadable"); } });
    assert.deepEqual(await notice.systemText("ses"), []);
    fs.mkdirSync(path.join(p.dir, ".litopencode", "plans"), { recursive: true });
    fs.writeFileSync(path.join(p.dir, "elsewhere.md"), "# x\n- [ ] 1. a\n");
    fs.symlinkSync(path.join(p.dir, "elsewhere.md"), path.join(p.dir, ".litopencode", "plans", "linked.md"));
    const plain = createPlanNotice({ projectRoot: p.dir, ownerOf: async () => undefined });
    assert.deepEqual(await plain.systemText("ses2"), []);
  } finally {
    p.cleanup();
  }
});
