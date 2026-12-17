// Q08: a finished lit-plan reply never lives only in chat. The planner has no write access, so LitOpenCode writes
// the draft itself at the turn end; an interview question needs no plan.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createPlanDraftSaver } from "../src/plan-draft-save.ts";

const plan = "# Parser cleanup\n\n## TODOs\n- [ ] 1. Split the lexer — Action: move it; Output: lexer.ts; Verification: npm test\n\nApprove this plan? Run /start-work to begin.";

function project() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-plan-draft-")));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("Q08: a lit-plan reply with task rows and an approval question is saved as a draft at the turn end", async () => {
  const p = project();
  try {
    const saver = createPlanDraftSaver({ projectRoot: p.dir, now: () => new Date("2026-12-16T10:00:00Z") });
    saver.text("ses", plan);
    const saved = await saver.turnEnd("ses", "lit-plan");
    assert.equal(saved.kind, "saved");
    assert.equal(saved.relativePath, path.join(".litopencode", "plans", "drafts", "2026-12-16-parser-cleanup.md"));
    assert.equal(fs.readFileSync(path.join(p.dir, saved.relativePath), "utf8"), `${plan}\n`);
    assert.match(saved.text, /not approved/u);
    assert.equal((await saver.turnEnd("ses", "lit-plan")).kind, "none", "one save per reply");
  } finally {
    p.cleanup();
  }
});

test("Q08: an interview question needs no plan; another agent's turn and a reply with no rows are left alone", async () => {
  const p = project();
  try {
    const saver = createPlanDraftSaver({ projectRoot: p.dir });
    saver.text("ses", "Before I plan this:\n\nQ1. Which database should it use?");
    assert.equal((await saver.turnEnd("ses", "lit-plan")).kind, "none");
    saver.text("ses", plan);
    assert.equal((await saver.turnEnd("ses", "build")).kind, "none");
    saver.text("ses", "No plan yet, just notes.");
    assert.equal((await saver.turnEnd("ses", "lit-plan")).kind, "none");
    assert.equal(fs.existsSync(path.join(p.dir, ".litopencode")), false);
  } finally {
    p.cleanup();
  }
});

test("Q08 must never: an existing draft with other text is not overwritten; the new draft gets its own name", async () => {
  const p = project();
  try {
    const saver = createPlanDraftSaver({ projectRoot: p.dir, now: () => new Date("2026-12-16T10:00:00Z") });
    const file = path.join(p.dir, ".litopencode", "plans", "drafts", "2026-12-16-parser-cleanup.md");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "hand-edited\n");
    saver.text("ses", plan);
    const saved = await saver.turnEnd("ses", "lit-plan");
    assert.equal(fs.readFileSync(file, "utf8"), "hand-edited\n");
    assert.equal(saved.relativePath, path.join(".litopencode", "plans", "drafts", "2026-12-16-parser-cleanup-2.md"));
  } finally {
    p.cleanup();
  }
});
