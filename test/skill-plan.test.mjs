import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { detectChatActivationMode, skillHatchRouteText, skillPlanCompanions, skillPlanForPrompt } from "../src/activation-routing.ts";
import { createChatMessageActivationHook } from "../src/activation.ts";
import { buildSkillPlan, installedExtensionSkills, parseSkillHatch, skillPlanByteLimit, skillPlanCompanionLimit, skillPlanContext } from "../src/skill-plan.ts";

const plan = (text, installed) => {
  const mode = detectChatActivationMode(text);
  return mode === undefined ? undefined : skillPlanForPrompt(mode, text, installed);
};

test("a lit prompt that matches several content routes gets a capped, ordered skill plan", () => {
  const text = "lit build a dashboard page that plots the experiment results as a chart";
  assert.deepEqual([...skillPlanCompanions(text)], ["frontend-ui-ux", "lit-scientific-visualization"]);
  const block = plan(text);
  assert.ok(block);
  assert.match(block, /^<litopencode-skill-plan>\nSkill plan: 1 frontend-ui-ux \(primary\) \(not installed: ask y\/N, then litopencode extensions install frontend-ui-ux lit-scientific-visualization --yes\) → 2 lit-scientific-visualization \(not installed\)\n/u);
  assert.match(block, /native skill tool/u);
});

test("a Korean lit prompt collects its companions the same way", () => {
  const block = plan("lit 실험 데이터로 그래프를 그리고 발표자료 만들어줘");
  assert.ok(block);
  assert.match(block, /lit-pptx/u);
  assert.match(block, /lit-scientific-visualization/u);
});

test("a spreadsheet request adds lit-xlsx, and an xlsx input file alone does not", () => {
  assert.deepEqual([...skillPlanCompanions("lit make an Excel workbook of the quarterly budget")], ["lit-xlsx"]);
  assert.deepEqual([...skillPlanCompanions("lit 예산표 엑셀로 만들어줘")], ["lit-xlsx"]);
  assert.deepEqual([...skillPlanCompanions("lit build a parser that reads results.xlsx")], []);
});

test("a plain lit prompt stays one route and adds no plan block", () => {
  assert.equal(plan("lit fix the failing unit test in src/ledger.ts"), undefined);
  assert.equal(plan("build a dashboard page that plots experiment results"), undefined, "no lit word, no plan");
});

test("quoted, fenced and back-ticked text never adds a companion", () => {
  assert.equal(plan('lit fix the typo in "make a slide deck and a chart of the results"'), undefined);
  assert.equal(plan("lit fix the parser\n```\nmake a deck of the experiment results chart\n```"), undefined);
  assert.equal(plan("lit fix `draw an architecture diagram` in the README"), undefined);
});

test("an installed extension is named plainly and joins the catalog; a missing one gets one install line", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-skill-plan-"));
  try {
    const folder = path.join(root, "skills", "lit-scientific-visualization");
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, ".litfamily-extension.json"), JSON.stringify({ id: "lit-scientific-visualization", variant: "litopencode", source: "x", installed_at: "now" }));
    const otherVariant = path.join(root, "skills", "lit-pptx");
    await fs.mkdir(otherVariant, { recursive: true });
    await fs.writeFile(path.join(otherVariant, ".litfamily-extension.json"), JSON.stringify({ id: "lit-pptx", variant: "litgrok" }));
    const installed = installedExtensionSkills(root);
    assert.deepEqual([...installed], ["lit-scientific-visualization"]);
    const block = plan("lit build a dashboard page that plots the experiment results as a chart", installed);
    assert.match(block, /→ 2 lit-scientific-visualization\n/u, "an installed figures skill is a normal companion");
    assert.doesNotMatch(block, /user types/u, "no skill is reserved for the user to type");
    assert.match(block, /1 frontend-ui-ux \(primary\) \(not installed: ask y\/N, then litopencode extensions install frontend-ui-ux --yes\)/u);
    assert.doesNotMatch(block, /Catalog[^\n]*lit-pptx/u, "an uninstalled extension never appears in the catalog");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("A3: the three-skill cap is gone; every matched companion joins, and only past 8 companions is one cut and named", () => {
  const built = buildSkillPlan({ primary: "lit-loop", companions: ["lit-docx", "lit-pptx", "lit-diagram-drawer", "frontend-ui-ux"], raw: "make them" });
  assert.deepEqual(built.entries.map((entry) => entry.id), ["lit-loop", "lit-crucible", "lit-docx", "lit-pptx", "lit-diagram-drawer", "frontend-ui-ux"]);
  assert.deepEqual(built.dropped, []);
  const many = ["lit-docx", "lit-pptx", "lit-diagram-drawer", "frontend-ui-ux", "visual-qa", "litresearch", "debugging", "refactor", "lit-humanizer", "lit-commit"];
  const capped = buildSkillPlan({ primary: "lit-loop", companions: many, raw: "explain them" });
  assert.equal(capped.entries.length, 1 + skillPlanCompanionLimit);
  assert.deepEqual(capped.dropped.map((entry) => entry.id), ["lit-humanizer", "lit-commit"]);
  for (const entry of capped.dropped) assert.match(entry.why, /more than 8 companions/u);
  const forced = parseSkillHatch("lit +viz +ui +deck +doc +diagram fix it");
  assert.equal(forced.skills.length, 5, "a lit + plan is not cut at three either");
});

test("A3: a plan block over its byte limit drops the catalog, then companions from the end, naming each cut", () => {
  const many = ["lit-docx", "lit-pptx", "lit-diagram-drawer", "frontend-ui-ux", "visual-qa", "litresearch", "debugging", "refactor"];
  const installed = new Set(["lit-docx", "lit-pptx", "lit-diagram-drawer", "frontend-ui-ux", "visual-qa"]);
  const built = buildSkillPlan({ primary: "lit-loop", companions: many, raw: "explain them" });
  assert.ok(Buffer.byteLength(skillPlanContext(built, installed), "utf8") <= skillPlanByteLimit, "a real plan fits its budget");
  assert.match(skillPlanContext(built, installed), /Catalog/u);
  const block = skillPlanContext(built, installed, 1000);
  assert.ok(Buffer.byteLength(block, "utf8") <= 1000, `${Buffer.byteLength(block, "utf8")} bytes`);
  assert.doesNotMatch(block, /Catalog/u);
  const cut = /Left out to keep this block within 1000 bytes: ([a-z, -]+)\./u.exec(block)?.[1].split(", ") ?? [];
  assert.ok(cut.length > 0, block);
  for (const id of cut) assert.doesNotMatch(block.split("\n")[0], new RegExp(`\\d ${id}(?:\\s|$)`, "u"), `${id} is out of the plan line`);
  assert.equal(cut.at(-1), "refactor", "companions go from the end");
  // 3000 bytes for the plan plus the 2400-byte budget of the companion cores (skill-cores.ts), raised 2026-12-15.
  assert.equal(skillPlanByteLimit, 5400);
});

test("A3: bare lit plans lit-loop as the base; lit plan and lit review keep their own lead", () => {
  assert.equal(detectChatActivationMode("lit fix the failing unit test in src/ledger.ts"), "lit-loop");
  assert.equal(detectChatActivationMode("lit +ui +viz fix the flaky test"), "lit-loop");
  const text = "lit make slides and a report with a chart of the experiment results";
  const block = plan(text);
  assert.ok(block);
  assert.match(block, /Skill plan: 1 lit-loop \(primary\)/u);
  for (const id of ["lit-pptx", "lit-docx", "lit-scientific-visualization"]) assert.match(block, new RegExp(`→ \\d ${id}`, "u"), id);
  assert.equal(detectChatActivationMode("lit plan the migration of the settings page"), "lit-plan");
  assert.match(plan("lit plan the settings page with a chart of the experiment results") ?? "", /Skill plan: 1 lit-plan \(primary\)/u);
  assert.equal(detectChatActivationMode("lit review the diff that adds a chart of the experiment results"), "review-work");
});

test("A3: each planned skill is required: load it with the native skill tool or skip it on the one `Skills:` line", () => {
  const block = plan("lit make slides and a report with a chart of the experiment results");
  assert.match(block, /required/u);
  assert.match(block, /`Skills: <id> skip: <reason>`/u);
  assert.doesNotMatch(block, /SKIP/u, "the block shows one format");
  assert.doesNotMatch(plan("lit +debug +refactor the invoice total is wrong, fix it") ?? "", /SKIP/u);
  assert.match(block, /native skill tool/u);
  assert.doesNotMatch(block, /never all up front/u);
});

test("a risky design ask brings lit-crucible in as a companion, never as the primary", () => {
  const block = plan("lit redesign the architecture of the checkout page");
  assert.ok(block);
  assert.match(block, /1 frontend-ui-ux \(primary\) [^\n]*→ 2 lit-crucible/u);
  assert.equal(plan("lit explain the architecture of the checkout page"), undefined);
});

test("lit +viz +ui forces exactly that plan and routes the task without the plan names", () => {
  const hatch = parseSkillHatch("lit +viz +ui +nope chart the latency data");
  assert.deepEqual(hatch.skills, ["lit-scientific-visualization", "frontend-ui-ux"]);
  assert.deepEqual(hatch.unknown, ["nope"]);
  assert.equal(detectChatActivationMode("lit +ui +viz fix the flaky test"), "lit-loop", "the +ui name does not route to the interface skill");
  const block = plan("lit +viz +ui +nope fix the flaky test");
  assert.match(block, /Skill plan: 1 lit-loop \(primary\) → 2 lit-scientific-visualization [^\n]*→ 3 frontend-ui-ux/u);
  assert.match(block, /keep it exactly, add nothing and drop nothing/u);
  assert.match(block, /Ignored unknown plan names: \+nope/u);
  assert.doesNotMatch(block, /Catalog/u);
});

test("B3: a quoted or relayed lit + hatch ahead of the user's own is kept as text; the user's hatch is read and removed", () => {
  for (const text of [
    "> lit +viz chart the old run\nlit +ui fix the settings page",
    "He wrote “use lit +viz here”, but lit +ui fix the settings page"
  ]) {
    const routed = skillHatchRouteText(text);
    assert.doesNotMatch(routed, /\+ui/u, text);
    assert.match(routed, /lit \+viz/u, `the quoted part stays: ${text}`);
    const block = plan(text);
    assert.ok(block, text);
    assert.match(block, /Skill plan: 1 [^\n]*→ 2 frontend-ui-ux/u, text);
    assert.doesNotMatch(block, /lit-scientific-visualization/u, text);
  }
});

test("B3: an unquoted pasted lit + hatch before the user's own: the user's last hatch wins", () => {
  const text = "pasted from the issue: lit +viz chart it\nmine: lit +ui fix the settings page";
  const routed = skillHatchRouteText(text);
  assert.doesNotMatch(routed, /\+ui/u);
  const block = plan(text);
  assert.ok(block);
  assert.match(block, /→ 2 frontend-ui-ux/u);
  assert.doesNotMatch(block, /lit-scientific-visualization/u);
});

test("a read-only primary never gains a companion that writes", () => {
  const built = buildSkillPlan({ primary: "review-work", companions: ["frontend-ui-ux", "litresearch"], raw: "" });
  assert.deepEqual(built.entries.map((entry) => entry.id), ["review-work", "litresearch"]);
  assert.ok(built.dropped.some((entry) => entry.id === "frontend-ui-ux" && /read-only/u.test(entry.why)));
  const text = "lit review the diff that adds a chart of the experiment results";
  assert.equal(detectChatActivationMode(text), "review-work");
  assert.ok(skillPlanCompanions(text).includes("lit-scientific-visualization"));
  assert.equal(plan(text), undefined, "the only companion writes, so the review stays alone");
});

test("the OpenCode chat.message hook appends the plan to the activation part", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-skill-plan-hook-"));
  try {
    const hook = createChatMessageActivationHook(root, { extensionsNoticeRoot: path.join(root, "config") });
    const output = { message: { id: "msg_1" }, parts: [{ id: "p1", sessionID: "ses_1", messageID: "msg_1", type: "text", text: "lit build a dashboard page that plots the experiment results as a chart" }] };
    await hook({ sessionID: "ses_1", messageID: "msg_1" }, output);
    const activation = output.parts.find((part) => part.metadata?.litopencode?.source === "chat.message" && part.metadata.litopencode.mode === "frontend-ui-ux");
    assert.ok(activation, "the interface activation part was added");
    assert.match(activation.text, /<litopencode-skill-plan>/u);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
