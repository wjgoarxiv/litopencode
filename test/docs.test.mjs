import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { laneBudgets } from "../src/rules/engine.ts";

const requiredDocs = [
  "README.md",
  "README-Ko-KR.md",
  "README-npm.md",
  "README-npm-Ko-KR.md",
  "docs/reference.md",
  "docs/reference-Ko-KR.md",
  "CHANGELOG.md",
  "docs/migration.md",
  "docs/release-checklist.md"
];
// The corpus floor is hand-owned policy in skills.lock.json (npm run gen:skills-lock keeps it as written).
const skillsLockPolicy = JSON.parse(readFileSync(new URL("../skills.lock.json", import.meta.url), "utf8")).policy;
const topLevelSkillCorpusWordTarget = skillsLockPolicy.corpusWordFloor;
const minimumTopLevelSkillDocs = skillsLockPolicy.minSkillDocs;
const requiredSkillContractHeadings = [
  "## #contract.activation",
  "## #contract.inputs",
  "## #contract.mode_matrix",
  "## #contract.procedure",
  "## #contract.outputs",
  "## #contract.evidence",
  "## #contract.hard_stops",
  "## #contract.anti_patterns"
];
const guardedPattern = new RegExp([
  ["o", "mo"].join(""),
  ["oh-my-open", "agent"].join(""),
  ["oh-my-open", "code"].join(""),
  ["sisyphus", "labs"].join(""),
  ["lazy", "codex"].join(""),
  ["lazy", "claude"].join(""),
  ["code-yeong", "yu"].join(""),
  ["u", "lw"].join(""),
  ["ultra", "work"].join(""),
  ["ultra", "goal"].join("")
].map((token) => "\\b" + token + "\\b").join("|"), "i");
const placeholderOnlyPattern = /\b(?:TODO|TBD|placeholder|stub)\b/i;
const evidenceBoundaryPattern = /\b(?:blocked|hard stop|failure)\b/i;
const canonicalSkillIds = [
  "workflow-loop",
  "litgoal",
  "agent-roster",
  "lit-plan",
  "start-work",
  "review-work",
  "litresearch",
  "reference-benchmark-claims",
  "native-goal-verdict",
  "doctor-installer",
  "frontend-ui-ux",
  "search-workflow-ideas",
  "lit-fetch",
  "release-guardrails",
  "lit-init",
  "lit-crucible",
  "lit-brainstorm",
  "lit-hijack",
  "lit-adhd",
  "refactor",
  "lit-burnoff",
  "lit-burnoff-file",
  "autoconference",
  "autoresearch",
  "comment-checker",
  "lit-code",
  "debugging",
  "lit-commit",
  "lsp",
  "lsp-setup",
  "rules",
  "deep-interview",
  "structural-search",
  "lit-humanizer",
  "ultra-brainstorm",
  "lit-team",
  "lit-handoff",
  "lit-scientific-visualization",
  "litwork",
  "tool-guards",
  "visual-qa",
  "wikify"
];

function boundedToken(text, token) {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`, "i").test(text);
}

function markdownSection(text, heading) {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = text.match(new RegExp(`^## ${escaped}\\s*$([\\s\\S]*?)(?=^##\\s|\\Z)`, "m"));
  assert.ok(match, `expected documentation to contain a ${heading} section`);
  return match[1];
}

async function readText(filePath) {
  return await fs.readFile(filePath, "utf8");
}

async function readOptionalText(filePath) {
  try {
    return await readText(filePath);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return "";
    throw error;
  }
}

function assertContainsAll(text, labels) {
  for (const label of labels) {
    assert.match(text, new RegExp(label, "i"), `expected docs to mention ${label}`);
  }
}

function formattedBudget(value) {
  return value.toLocaleString("en-US");
}

function assertReferenceRuleBudgets(readme) {
  const rulesDescription = readme.match(/^- repository rules engine with two lanes:[\s\S]*?(?=^- session-scoped)/mu)?.[0] ?? "";
  const staticPerRule = formattedBudget(laneBudgets.static.perRule);
  const staticTotal = formattedBudget(laneBudgets.static.total);
  const dynamicPerRule = formattedBudget(laneBudgets.dynamic.perRule);
  const dynamicTotal = formattedBudget(laneBudgets.dynamic.total);

  assert.ok(
    rulesDescription.includes(`static lane has a final encoded per-rule limit of ${staticPerRule} characters`),
    `Reference should document runtime static per-rule limit ${staticPerRule}`
  );
  assert.ok(
    rulesDescription.includes(`static total remains ${staticTotal}`),
    `Reference should document runtime static total ${staticTotal}`
  );
  assert.ok(
    rulesDescription.includes(`dynamic lane has a final encoded per-rule limit of ${dynamicPerRule} characters`),
    `Reference should document runtime dynamic per-rule limit ${dynamicPerRule}`
  );
  assert.ok(
    rulesDescription.includes(`total limit of ${dynamicTotal} characters`),
    `Reference should document runtime dynamic total ${dynamicTotal}`
  );
}

async function listTopLevelSkillDocs() {
  const entries = await fs.readdir("skills", { withFileTypes: true });
  const skillDocs = [];
  const skillDirs = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));

  for (const skillId of skillDirs) {
    const skillPath = path.join("skills", skillId, "SKILL.md");
    try {
      const stat = await fs.stat(skillPath);
      if (stat.isFile()) {
        skillDocs.push({ skillId, skillPath, text: await readText(skillPath) });
      }
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") {
        throw error;
      }
    }
  }

  return skillDocs;
}

function countWhitespaceWords(text) {
  return (text.match(/\S+/g) ?? []).length;
}

function assertSkillContractShape(skillPath, text) {
  const headingPositions = requiredSkillContractHeadings.map((heading) => {
    const index = text.indexOf(heading);
    assert.notEqual(index, -1, `${skillPath} should include ${heading}`);
    return index;
  });

  const firstH2 = text.match(/^##\s+/m);
  assert.equal(
    firstH2?.index,
    headingPositions[0],
    `${skillPath} should be contract-first: first h2 must be ${requiredSkillContractHeadings[0]}`
  );

  assert.deepEqual(
    [...headingPositions].sort((left, right) => left - right),
    headingPositions,
    `${skillPath} should keep required contract headings in schema order`
  );
  assert.match(
    text,
    /```(?:yaml|json)\n[\s\S]*?contract_schema_version:[\s\S]*?```|```json\n[\s\S]*?"contract_schema_version"[\s\S]*?```/,
    `${skillPath} should contain a fenced yaml/json contract schema block`
  );
  assert.match(
    text,
    /^\|\s*(?:Field|Mode|Step|Surface)\s*\|.+\|\s*$/m,
    `${skillPath} should contain a markdown contract table`
  );
}

test("required W5 documentation files exist", async () => {
  for (const filePath of requiredDocs) {
    const stat = await fs.stat(filePath);
    assert.equal(stat.isFile(), true, `${filePath} should be a file`);
  }
});

test("README links resolve to local docs", async () => {
  const version = JSON.parse(await readText("package.json")).version;
  const npmPackage = `https://cdn.jsdelivr.net/npm/@litfamily/litopencode@${version}/`;
  for (const file of ["README.md", "README-npm.md"]) {
    const readme = await readText(file);
    const links = [...readme.matchAll(/\[[^\]]+\]\(([^)]+\.md)(?:#[^)]+)?\)/gu)]
      .map((match) => match[1].startsWith(npmPackage) ? match[1].slice(npmPackage.length) : match[1].replace(/^\.\//u, ""));

    assert.ok(links.includes("docs/migration.md"), `${file} should link migration docs`);
    assert.ok(links.includes("CHANGELOG.md"), `${file} should link the changelog`);
    assert.ok(links.includes("docs/reference.md"), `${file} should link the detailed operational reference`);
    if (file === "README-npm.md") {
      assert.ok(!links.includes("docs/release-checklist.md"), "npm README must not link the excluded repository-only release checklist");
    }

    for (const link of links.filter((target) => !/^https?:\/\//u.test(target))) {
      await fs.stat(path.resolve(link));
    }
  }
});

test("bilingual entry paths and operational references keep local document links reachable", async () => {
  const version = JSON.parse(await readText("package.json")).version;
  const npmPackage = `https://cdn.jsdelivr.net/npm/@litfamily/litopencode@${version}/`;
  for (const file of ["README.md", "README-Ko-KR.md", "README-npm.md", "README-npm-Ko-KR.md", "docs/reference.md", "docs/reference-Ko-KR.md", "docs/guide.md", "docs/guide-Ko-KR.md", "docs/skills.md", "docs/skills-Ko-KR.md", "docs/screens.md", "docs/screens-Ko-KR.md", "docs/brand.md", "docs/brand-Ko-KR.md"]) {
    const content = await readText(file);
    for (const [, target] of content.matchAll(/\[[^\]]+\]\(([^)]+\.md)(?:#[^)]+)?\)/gu)) {
      if (target.startsWith(npmPackage)) {
        const packagePath = target.slice(npmPackage.length).split("#")[0];
        assert.equal((await fs.stat(path.resolve(packagePath))).isFile(), true, `${file} -> ${target}`);
      } else if (/^https?:\/\//u.test(target)) continue;
      else assert.equal((await fs.stat(path.resolve(path.dirname(file), target))).isFile(), true, `${file} -> ${target}`);
    }
  }
});

test("model docs pin the host effort ranges for every OpenAI row", async () => {
  const documents = Object.fromEntries(await Promise.all([
    ["reference", "docs/reference.md"],
    ["referenceKo", "docs/reference-Ko-KR.md"],
    ["migration", "docs/migration.md"],
    ["checklist", "docs/release-checklist.md"]
  ].map(async ([name, file]) => [name, (await readText(file)).replace(/\s+/gu, " ")])));

  assert.ok(/GPT-6\.2 Astra, GPT-6\.2 Sol, GPT-6 Astra and GPT-6\.1 Sol accept `low`, `medium`, `high`, `xhigh`, and `max`\./u.test(documents.reference), "English reference should state the Astra/Sol host range");
  assert.ok(/GPT-6 Luna, GPT-6 Sol, and the GPT-5\.6 rows accept `none`, `low`, `medium`, `high`, `xhigh`, and `max`\. No model accepts `ultra`; a saved `ultra` route runs as `max`/u.test(documents.reference), "English reference should state the host range for the other rows");
  assert.ok(/GPT-6\.2 Astra, GPT-6\.2 Sol, GPT-6 Astra, GPT-6\.1 Sol은 `low`, `medium`, `high`, `xhigh`, `max`를 지원합니다\./u.test(documents.referenceKo), "Korean reference should state the Astra/Sol host range");
  assert.ok(/GPT-6 Luna, GPT-6 Sol, GPT-5\.6 계열은 `none`, `low`, `medium`, `high`, `xhigh`, `max`를 지원합니다\. `ultra`를 지원하는 모델은 없습니다\./u.test(documents.referenceKo), "Korean reference should state the host range for the other rows");
  assert.ok(/GPT-6\.2 Astra, GPT-6\.2 Sol, GPT-6 Astra and GPT-6\.1 Sol accept `low`, `medium`, `high`, `xhigh`, and `max`; GPT-6 Luna, GPT-6 Sol, and the GPT-5\.6 rows accept `none`, `low`, `medium`, `high`, `xhigh`, and `max`\. No model accepts `ultra`\. A saved route set to `ultra` keeps running as `max`/u.test(documents.migration), "migration docs should state the host ranges");
  assert.ok(/accepts GPT-6 Luna\/xhigh and GPT-5\.6 Luna\/xhigh, moves a managed route set to `ultra` to `max` with a backup/u.test(documents.checklist), "active checklist should follow the host ranges");
  for (const text of Object.values(documents)) assert.doesNotMatch(text, /GPT-5\.6 Luna (?:accepts only|는 `high`와 `max`만)/u, "the old GPT-5.6 Luna limit is gone");
  assert.doesNotMatch(documents.reference, /Luna plus `?xhigh` is (?:rejected|forbidden)/iu);
  assert.doesNotMatch(documents.referenceKo, /Luna와 `xhigh` 조합도 허용하지 않습니다/u);
  assert.doesNotMatch(documents.migration, /LUNA plus xhigh is forbidden/iu);
});

test("bilingual quick starts preserve executable package names and resolve the repository cover", async () => {
  for (const gone of ["docs/assets/cover.svg", "docs/assets/cover.webp"]) {
    await assert.rejects(fs.access(gone), { code: "ENOENT" }, `${gone} is old cover art and stays removed`);
  }
  const still = await fs.readFile("docs/assets/cover-motion-still.webp");
  assert.equal(still.subarray(0, 4).toString("ascii"), "RIFF");
  assert.equal(still.subarray(8, 12).toString("ascii"), "WEBP");
  assert.equal(createHash("sha256").update(still).digest("hex"), "25ceb979392bc0ade45a2e77d67e5c5ef59a2cfd71f6eb7c5d8bcbf550e00f98");
  const npmAssets = "https://cdn.jsdelivr.net/npm/@litfamily/litopencode@1.1.26/docs/assets";
  const pages = [
    { file: "README.md", assets: "./docs/assets", english: true, github: true },
    { file: "README-Ko-KR.md", assets: "./docs/assets", english: false, github: true },
    { file: "README-npm.md", assets: npmAssets, english: true, github: false },
    { file: "README-npm-Ko-KR.md", assets: npmAssets, english: false, github: false }
  ];
  for (const { file, assets, english, github } of pages) {
    const content = await readText(file);
    const alt = english
      ? "LitFamily motion cover: a terminal in a sunset look. LitOpenCode's round-cornered card frames the screen with its stage map, task gauge, skill pills, lanes and context gauge, a pixel LITFAMILY wordmark and a striped half-sunk sun fill the middle, the row of eight product names lights LITOPENCODE, and a /lit-loop prompt waits at the bottom."
      : "LitFamily 모션 커버: 노을빛 터미널 화면입니다. LitOpenCode의 모서리가 둥근 카드가 단계 지도, 작업 게이지, 스킬 알약, 레인, 컨텍스트 게이지와 함께 화면을 두르고, 가운데는 픽셀 글자 LITFAMILY와 줄무늬 해가 채우며, 여덟 제품 이름 줄에서 LITOPENCODE가 켜지고, 아래에서는 /lit-loop 프롬프트가 기다립니다.";
    assert.ok(content.includes('<source media="(prefers-reduced-motion: reduce)" srcset="' + assets + '/cover-motion-still.webp" />'), file);
    assert.ok(content.includes('<img src="' + assets + '/cover-motion.webp" width="100%" alt="' + alt + '" />'), file);
    assert.doesNotMatch(content, /docs\/assets\/cover\.webp/u, file + ": the motion cover replaces the separate static cover");
    assert.doesNotMatch(content, /View the static (?:family )?cover|정지 (?:패밀리 )?표지 보기/u);
    if (github) {
      // The family art moved off the landing page to the brand page, which the landing page links.
      const brandPage = english ? "docs/brand.md" : "docs/brand-Ko-KR.md";
      const brand = await readText(brandPage);
      assert.ok(content.includes(`](./${brandPage})`), file + ": links the brand page");
      assert.ok(brand.includes('srcset="./assets/cover-motion-still.webp"') && brand.includes('<img src="./assets/cover-motion.webp"'), brandPage + ": shows the sunset cover");
      assert.ok(brand.includes('<img src="./assets/social-preview.png"'), brandPage + ": shows the social preview");
      assert.doesNotMatch(brand, /litfamily-machines|ignition-film|ignition-readme|readme\/poster|cover\.svg|assets\/cover\.webp/u, brandPage + ": none of the old art is mentioned");
    }
    assert.doesNotMatch(content, /raw\.githubusercontent/u);
    assert.match(content, /npm exec --package @litfamily\/litopencode@latest -- litopencode install/u);
    assert.match(content, /```text\nlit [^\n]+\n```/u);
    assert.match(content, /npm uninstall -g @litfamily\/litopencode/u);
    assert.match(content, /LITOPENCODE_NO_AUTO_UPDATE=1/u);
    assert.doesNotMatch(content, /explicit apply command|명시적인 apply 명령/u, file);
  }
  // Skill learning is retired (see docs/reference.md "Skill learning state"). The landing pages stay
  // short, so the user guides say so instead of describing its old apply command and POSIX/Windows boundaries.
  for (const [guide, english] of [["docs/guide.md", true], ["docs/guide-Ko-KR.md", false]]) {
    const content = await readText(guide);
    assert.match(content, english ? /Skill learning has been removed\./u : /스킬 학습 기능은 제거되었습니다\./u, guide);
    assert.doesNotMatch(content, /explicit apply command|명시적인 apply 명령/u, guide);
  }
});

test("operational reference documents lane-specific final encoded rule budgets", async () => {
  const readme = await readText("docs/reference.md");
  const staticTotal = formattedBudget(laneBudgets.static.total);
  const mutated = readme.replace(`static total remains ${staticTotal}`, "static total remains 99,000");

  assert.doesNotMatch(readme, /Per-rule cap 12,000 characters/u, "Reference must not describe one uniform per-rule cap");
  assertReferenceRuleBudgets(readme);
  assert.match(readme, /complete rule fragments,\s+XML entities, and code points/iu);
  assert.match(readme, /bounded digest\/omission rule\s+fragment/iu);
  assert.notEqual(mutated, readme, "mutation fixture should replace the documented static total");
  assert.throws(() => assertReferenceRuleBudgets(mutated), new RegExp(`runtime static total ${staticTotal}`, "u"));
});

test("migration docs cover package, environment, state, and vocabulary moves", async () => {
  const migration = await readText("docs/migration.md");

  assertContainsAll(migration, [
    "package",
    "litopencode",
    "environment",
    "LITOPENCODE_",
    "\\.litopencode/litgoal",
    "native goal",
    "vocabulary",
    "legacy"
  ]);
});

test("release checklist documents no-publication guardrails and required gates", async () => {
  const checklist = await readText("docs/release-checklist.md");

  assertContainsAll(checklist, [
    "publication",
    "HUMAN-ONLY",
    ["npm", "publish --access", "public"].join(" "),
    "push",
    "tag",
    "auth token",
    "native goal verdict",
    "scan:legacy-tokens",
    "check:version",
    "check:pack-payload",
    "pack --dry-run"
  ]);
  assert.doesNotMatch(checklist, /The completed final wave drove/iu);
  assert.match(checklist, /must run.*npm test.*npm run typecheck/is);
});

const b12ProbeContract = [
  {
    alias: "qa:negative-gate-matrix",
    command: "node tools/run-negative-gate-matrix.mjs",
    tableIdentity: "qa:negative-gate-matrix"
  },
  {
    alias: "qa:installed-resource-tamper",
    command: "node tools/run-installed-resource-tamper-probe.mjs",
    tableIdentity: "qa:installed-resource-tamper"
  },
  {
    alias: "qa:behavior-replacement",
    command: "node tools/run-behavior-replacement-probes.mjs",
    tableIdentity: "qa:behavior-replacement"
  },
  {
    alias: undefined,
    command: "node tools/run-wikify-surface-probe.mjs",
    tableIdentity: "node tools/run-wikify-surface-probe.mjs"
  }
];
const b12CountWords = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const b12ForbiddenPreflightHandoff = /\bHANDOFF\.md\b|\b(?:per[-\s]?repository|repository[-\s]?local|repository|local)\b[^\n]*\bhandoff\b|\bhandoff\b[^\n]*\b(?:per[-\s]?repository|repository[-\s]?local|repository|local)\b/iu;
const b12RequiredGateCommands = [
  "npm run build",
  "npm test",
  "npm test",
  "npm run typecheck",
  "npm run check:managed-skill-manifest",
  "npm run scan:legacy-tokens",
  "npm run check:version",
  "npm run check:pack-payload",
  "npm run qa:negative-gate-matrix",
  "npm run qa:installed-resource-tamper",
  "npm run qa:behavior-replacement",
  "npm run qa:rules-glob-differential",
  "npm pack --dry-run --json"
];
const b12SummaryStructureError = "Required Gates must contain exactly one qa:real-surface summary line as the first nonblank prose line after its closing fence";

function parseRequiredGateStructure(requiredGates) {
  const lines = requiredGates.split("\n");
  const openingLines = lines.map((line, index) => (line === "```sh" ? index : -1)).filter((index) => index >= 0);
  const closingLines = lines.map((line, index) => (line === "```" ? index : -1)).filter((index) => index >= 0);
  assert.equal(openingLines.length, 1, "Required Gates must contain exactly one unindented ```sh opening line");
  assert.equal(closingLines.length, 1, "Required Gates must contain exactly one unindented ``` closing line");
  const openingIndex = openingLines[0];
  const closingIndex = closingLines[0];
  assert.ok(openingIndex < closingIndex, "Required Gates command block must close after it opens");

  const commandLines = lines.slice(openingIndex + 1, closingIndex);
  assert.equal(
    commandLines.filter((line) => line.includes("qa:real-surface")).length,
    0,
    b12SummaryStructureError
  );
  assert.deepEqual(
    commandLines.filter((line) => line.trim() !== ""),
    b12RequiredGateCommands,
    "Required Gates command block must parse under the exact repository structure"
  );
  return lines.slice(closingIndex + 1);
}

function assertB12ReleaseChecklist(checklist, packageJson) {
  const preflight = checklist.match(/^## Preflight\n([\s\S]*?)(?=^## Required Gates)/m)?.[1];
  assert.ok(preflight, "release checklist should contain a Preflight section");
  assert.doesNotMatch(
    preflight,
    b12ForbiddenPreflightHandoff,
    "Preflight must not grant authority to a local, repository, or per-repository handoff"
  );
  assert.match(preflight, /authoritative family handoff from the umbrella root/iu);

  const packageProbes = packageJson.scripts["qa:real-surface"]
    .split(" && ")
    .filter((command) => command !== "npm run build");
  assert.deepEqual(
    packageProbes,
    b12ProbeContract.map(({ command }) => command),
    "package.json must keep the four exact probe command forms"
  );
  for (const { alias, command } of b12ProbeContract) {
    if (alias === undefined) continue;
    assert.equal(packageJson.scripts[alias], command, "qa alias bodies must match their direct probe commands");
  }
  assert.deepEqual(
    Object.keys(packageJson.scripts).filter((name) => /^qa:.*wikify/iu.test(name)),
    [],
    "the Wikify direct probe must not gain a qa alias"
  );
  const qaSection = checklist.match(/^## Replacement Real-Surface QA\n([\s\S]*?)(?=^## Packed Artifact Probe)/m)?.[1];
  assert.ok(qaSection, "release checklist should contain the replacement QA section");
  const requiredGates = checklist.match(/^## Required Gates\n([\s\S]*?)(?=^## Replacement Real-Surface QA)/m)?.[1];
  assert.ok(requiredGates, "release checklist should contain the Required Gates section");
  const allSummaryLines = requiredGates.split("\n").filter((line) => line.includes("qa:real-surface"));
  assert.equal(allSummaryLines.length, 1, b12SummaryStructureError);
  const proseAfterClosingFence = parseRequiredGateStructure(requiredGates);
  const summaryLines = proseAfterClosingFence.filter((line) => line.includes("qa:real-surface"));
  assert.equal(summaryLines.length, 1, b12SummaryStructureError);

  const documentedProbes = [...qaSection.matchAll(/^\|\s*`([^`]+)`\s*\|/gmu)].map((match) => match[1]);
  const expectedProbes = b12ProbeContract.map(({ tableIdentity }) => tableIdentity);
  assert.deepEqual(
    documentedProbes,
    expectedProbes,
    "checklist probes must match package.json in order"
  );
  assert.ok(packageProbes.includes("node tools/run-wikify-surface-probe.mjs"));
  assert.ok(documentedProbes.includes("node tools/run-wikify-surface-probe.mjs"));

  const quotedProbes = expectedProbes.map((probe) => `\`${probe}\``);
  const summaryProbeList = quotedProbes.length > 1
    ? `${quotedProbes.slice(0, -1).join(", ")}, and ${quotedProbes.at(-1)}`
    : quotedProbes[0];
  const expectedSummary = `\`npm run qa:real-surface\` builds once and then runs the ${b12CountWords[packageProbes.length]} probes in this order: ${summaryProbeList}.`;
  assert.equal(summaryLines[0], expectedSummary, b12SummaryStructureError);
  assert.equal(
    proseAfterClosingFence.find((line) => line.trim() !== ""),
    expectedSummary,
    b12SummaryStructureError
  );
}

test("release checklist follows the authoritative handoff and real-surface probe contract", async () => {
  const checklist = await readText("docs/release-checklist.md");
  const packageJson = JSON.parse(await readText("package.json"));
  assertB12ReleaseChecklist(checklist, packageJson);

  const staleChecklistAlias = checklist.replace(
    "| `qa:behavior-replacement` |",
    "| `qa:behavior-replacement-probe` |"
  );
  assert.throws(
    () => assertB12ReleaseChecklist(staleChecklistAlias, packageJson),
    /checklist probes must match package\.json in order/u,
    "a stale checklist probe alias must fail"
  );

  const stalePackageSuffix = {
    ...packageJson,
    scripts: {
      ...packageJson.scripts,
      "qa:real-surface": packageJson.scripts["qa:real-surface"].replace(
        "run-behavior-replacement-probes.mjs",
        "run-behavior-replacement-probe.mjs"
      )
    }
  };
  assert.throws(
    () => assertB12ReleaseChecklist(checklist, stalePackageSuffix),
    /package\.json must keep the four exact probe command forms/u,
    "a stale package probe suffix must fail"
  );

  const staleAliasBody = {
    ...packageJson,
    scripts: {
      ...packageJson.scripts,
      "qa:behavior-replacement": "node tools/run-behavior-replacement-probes.mjs --stale"
    }
  };
  assert.throws(
    () => assertB12ReleaseChecklist(checklist, staleAliasBody),
    /qa alias bodies must match their direct probe commands/u,
    "a stale qa alias body must fail"
  );

  const duplicateSummary = checklist.replace(
    "`npm run qa:real-surface` builds once and then runs the four probes",
    "A copied note says `qa:real-surface` runs four probes.\n\n`npm run qa:real-surface` builds once and then runs the three probes"
  );
  assert.throws(
    () => assertB12ReleaseChecklist(duplicateSummary, packageJson),
    /exactly one qa:real-surface summary line/u,
    "an unrelated qa:real-surface line must not satisfy the count check"
  );

  const validSummaryLine = checklist.split("\n").find((line) => line.startsWith("`npm run qa:real-surface`"));
  assert.ok(validSummaryLine, "the valid checklist must contain the qa:real-surface prose summary");
  const preFenceDuplicateSummary = checklist.replace(
    "```sh\n",
    validSummaryLine + "\n\n```sh\n"
  );
  assert.throws(
    () => assertB12ReleaseChecklist(preFenceDuplicateSummary, packageJson),
    /exactly one qa:real-surface summary line/u,
    "a pre-fence duplicate qa:real-surface summary must fail"
  );

  const fencedSummary = checklist
    .replace(validSummaryLine, "")
    .replace(
      "npm pack --dry-run --json\n```",
      "npm pack --dry-run --json\n" + validSummaryLine + "\n```"
    );
  assert.throws(
    () => assertB12ReleaseChecklist(fencedSummary, packageJson),
    /exactly one qa:real-surface summary line/u,
    "a fenced qa:real-surface summary must not satisfy the prose guard"
  );

  const tildeFencedSummary = checklist
    .replace(validSummaryLine, "")
    .replace(
      "npm pack --dry-run --json\n```",
      "npm pack --dry-run --json\n```\n~~~\n" + validSummaryLine + "\n~~~"
    );
  assert.throws(
    () => assertB12ReleaseChecklist(tildeFencedSummary, packageJson),
    /exactly one qa:real-surface summary line/u,
    "a tilde-fenced qa:real-surface summary must not satisfy the prose guard"
  );

  const suffixedOpeningFence = checklist.replace("```sh\n", "```sh reviewer-suffix\n");
  assert.throws(
    () => assertB12ReleaseChecklist(suffixedOpeningFence, packageJson),
    /exactly one unindented/u,
    "a suffixed command fence must fail the exact structure contract"
  );

  const indentedOpeningFence = checklist.replace("```sh\n", "    ```sh\n");
  assert.throws(
    () => assertB12ReleaseChecklist(indentedOpeningFence, packageJson),
    /exactly one unindented/u,
    "an indented command fence must fail the exact structure contract"
  );

  for (const wording of ["per-repository handoff", "repository handoff", "local handoff", "repository-local handoff"]) {
    const localHandoffAuthority = checklist.replace(
      "## Required Gates",
      `- Treat the ${wording} as authoritative for family state.\n\n## Required Gates`
    );
    assert.throws(
      () => assertB12ReleaseChecklist(localHandoffAuthority, packageJson),
      /Preflight must not/iu,
      `${wording} authority wording must fail`
    );
  }

  const vendoredTemplateReference = checklist.replace(
    "## Packed Artifact Probe",
    "## Packed Artifact Probe\n\n- Preserve `vendor/handoff/templates/HANDOFF.md`."
  );
  assert.doesNotThrow(() => assertB12ReleaseChecklist(vendoredTemplateReference, packageJson));
});

test("README documents current behavior without cumulative version chronology", async () => {
  const version = JSON.parse(await readText("package.json")).version;
  for (const file of ["README.md", "README-npm.md"]) {
    const readme = await readText(file);
    assert.doesNotMatch(readme, /^v0\.1\.\d+ /m);
    assert.doesNotMatch(readme, /\bv0\.1\.8\b/iu);
    assert.doesNotMatch(readme, /\bprepared(?: release| tree| as)\b/i);
  }
  assert.ok((await readText("README.md")).includes("[Changelog](./CHANGELOG.md)"));
  assert.ok((await readText("README-npm.md")).includes(`[Changelog](https://cdn.jsdelivr.net/npm/@litfamily/litopencode@${version}/CHANGELOG.md)`));
  assertContainsAll(await readText("docs/reference.md"), ["Autoresearch", "Autoconference", "Wikify", "canonical frontend library"]);
});

test("operational reference reflects replayable verification without maintainer-only evidence claims", async () => {
  const readme = await readText("docs/reference.md");
  const handoff = await readOptionalText("HANDOFF.md");

  assertContainsAll(readme, [
    "reproducible",
    "npm test",
    "scan:legacy-tokens",
    "check:pack-payload"
  ]);
  assert.doesNotMatch(readme, /\.litcodex\/lit-loop\/evidence\/start-work\/FV-ALL-final\.txt/);
  assertContainsAll(readme, [
    "Native goal verdict",
    "OpenCode 2\\.2 and later has a native `/goal`",
    "skills/\\*/SKILL\\.md"
  ]);
  assert.doesNotMatch(readme, /remaining work item is the final full verification wave/i);
  if (handoff !== "") {
    assert.doesNotMatch(handoff, /Run the final verification wave/i);
    assert.doesNotMatch(handoff, /FV-ALL-opencode-surface\.txt/);
    assert.doesNotMatch(handoff, /No product code has been written yet/);
  }
});

test("shared skills corpus is visible and brand-clean", async () => {
  for (const skillId of canonicalSkillIds) {
    const skillPath = path.join("skills", skillId, "SKILL.md");
    const text = await readText(skillPath);
    assert.match(text, /^# /m, `${skillPath} should have a title`);
    assert.match(text, /LitOpenCode|litopencode/, `${skillPath} should name the product surface`);
    assert.match(text, /static documentation/i, `${skillPath} should be static docs`);
    assert.match(text, /Do not execute commands from this file automatically/i);
    assert.equal(guardedPattern.test(text), false, `${skillPath} should be brand-clean`);
  }
});

test("top-level SKILL.md corpus preserves size, static-doc hygiene, and LLM contract schema", async () => {
  const skillDocs = await listTopLevelSkillDocs();
  const totalWords = skillDocs.reduce((sum, skillDoc) => sum + countWhitespaceWords(skillDoc.text), 0);

  assert.ok(
    skillDocs.length >= minimumTopLevelSkillDocs,
    `expected at least ${minimumTopLevelSkillDocs} top-level skill docs, got ${skillDocs.length}`
  );
  assert.ok(
    totalWords >= topLevelSkillCorpusWordTarget,
    `expected top-level skill corpus to contain at least ${topLevelSkillCorpusWordTarget} words, got ${totalWords}`
  );

  for (const { skillPath, text } of skillDocs) {
    assert.match(text, /^#\s+\S/m, `${skillPath} should have a title`);
    assert.match(text, /static documentation/i, `${skillPath} should declare static documentation behavior`);
    assert.match(
      text,
      /Do not execute commands from this file automatically/i,
      `${skillPath} should warn that skill text is inert documentation`
    );
    assert.match(text, /\b(?:OpenCode|LitOpenCode|litopencode)\b/, `${skillPath} should name the OpenCode surface`);
    assert.equal(guardedPattern.test(text), false, `${skillPath} should be brand-clean`);
    assert.doesNotMatch(text, placeholderOnlyPattern, `${skillPath} should not contain placeholder-only wording`);
    assertSkillContractShape(skillPath, text);
  }
});

test("docs describe the OpenCode-native workflow contract precisely", async () => {
  const readme = await readText("docs/reference.md");
  const litPlan = await readText("skills/lit-plan/SKILL.md");
  const startWork = await readText("skills/start-work/SKILL.md");
  const reviewWork = await readText("skills/review-work/SKILL.md");
  const agentRoster = await readText("skills/agent-roster/SKILL.md");

  assertContainsAll(readme, [
    "OpenCode-native",
    "practical delivery discipline",
    "objective-achievable",
    "adaptive detail",
    "maximum safe subagent delegation",
    "DoneClaim",
    "five-lane review"
  ]);
  assertContainsAll(litPlan, [
    "one bounded objective",
    "explicit non-goals",
    "action, output, and verification",
    "dependencies and order",
    "resolved or gated",
    "failure or decision branches",
    "DoneClaim",
    "proportionate",
    "SDD-like",
    "no padding"
  ]);
  assertContainsAll(startWork, [
    "maximum safe subagent delegation",
    "DoneClaim",
    "independent verifier",
    "FullyDone",
    "cleanup receipt",
    "adversarial QA"
  ]);
  assertContainsAll(reviewWork, [
    "plan review mode",
    "objective achievability",
    "checklist atomicity",
    "acceptance/evidence",
    "failure/decision/cleanup",
    "PASS",
    "ITERATE",
    "NEEDS-CONTEXT",
    "revise only when needed",
    "never implement",
    "five-lane",
    "scope/diff",
    "tests/evidence",
    "package/payload",
    "security/provenance",
    "real-surface/docs",
    "DoneClaim",
    "cleanup receipt",
    "all lanes"
  ]);
  assertContainsAll(agentRoster, [
    "explore-before-ask",
    "approval gate",
    "dynamic adversarial planning",
    "SHA-pinned",
    "permission hygiene"
  ]);
});

test("static skill corpus captures deepened guardrail contracts", async () => {
  const crucible = await readText("skills/lit-crucible/SKILL.md");
  const releaseGuardrails = await readText("skills/release-guardrails/SKILL.md");
  const litresearch = await readText("skills/litresearch/SKILL.md");
  const initDeep = await readText("skills/lit-init/SKILL.md");
  const toolGuards = await readText("skills/tool-guards/SKILL.md");
  const publicFetch = await readText("skills/lit-fetch/SKILL.md");
  const searchIdeas = await readText("skills/search-workflow-ideas/SKILL.md");

  assertContainsAll(crucible, [
    "Frame",
    "Ground",
    "Fan out",
    "Critique",
    "Defend",
    "Distill",
    "readiness verdict",
    "planning-only"
  ]);
  assertContainsAll(releaseGuardrails, [
    "real git diff",
    "pack/install evidence",
    "Do not publish",
    "bump versions",
    "create tags",
    "dry-run-first"
  ]);
  assertContainsAll(litresearch, [
    "claim/source/confidence/uncertainty/evidence graph",
    "FetchAttempt",
    "FetchVerdict",
    "untrusted data",
    "prompt-injection",
    "authentication",
    "private-network"
  ]);
  assertContainsAll(initDeep, ["read-only discovery", "dry-run-first", "Falsify"]);
  assertContainsAll(toolGuards, ["dry-run-first", "read-only", "falsifiable"]);
  assertContainsAll(publicFetch, [
    "FetchAttempt",
    "FetchVerdict",
    "HTTP 200",
    "inert evidence",
    "claim/source/confidence/uncertainty",
    "private content"
  ]);
  assertContainsAll(searchIdeas, [
    "fetch-attempt-verdict-schema",
    "browser-rendered public inspection is guidance only",
    "claim-graph",
    "prompt-injection",
    "dry-run-first"
  ]);
});

test("docs describe lit-plan to start-work to review-work without borrowed execution-mode names", async () => {
  const readme = await readText("README.md");
  const startWork = await readText("skills/start-work/SKILL.md");
  const commands = await readText("src/commands.ts");
  const tools = await readText("src/tools.ts");
  const docs = readme + "\n" + startWork + "\n" + commands + "\n" + tools;

  assertContainsAll(docs, [
    "lit-plan",
    "explicit user confirmation",
    "start-work",
    "execution-only",
    "approved plan",
    "review-work"
  ]);
  assert.doesNotMatch(docs, /\bAtlas\b/i);
  assert.doesNotMatch(docs, /current durable goal/i);
});

test("public README omits maintainer benchmark terminology while release checklist keeps claim guards", async () => {
  const releaseChecklist = await readText("docs/release-checklist.md");

  for (const file of ["README.md", "README-Ko-KR.md", "README-npm.md", "README-npm-Ko-KR.md"]) {
    const readme = await readText(file);
    assert.doesNotMatch(readme, /\bREFERENCE\b/, file);
    assert.doesNotMatch(readme, /benchmark-backed superiority claims/i, file);
    assert.doesNotMatch(readme, /unconditional all-task superiority/i, file);
    assert.doesNotMatch(readme, /^v0\.1\.\d+ /m, file);
  }
  assertContainsAll(releaseChecklist, [
    "benchmark-backed superiority",
    "classifyReferenceSuperiorityClaim",
    "benchmarkGateAllowsStrongClaim",
    "universal",
    "blocked"
  ]);
});

test("operational reference Runtime Skills catalog exactly matches the actual top-level skill directories", async () => {
  const readme = await readText("docs/reference.md");
  const runtimeSkillsSection = markdownSection(readme, "Runtime Skills");
  const actualSkillIds = (await listTopLevelSkillDocs()).map(({ skillId }) => skillId).sort();
  const catalogSkillIds = [...runtimeSkillsSection.matchAll(/^- <code>([a-z0-9]+(?:-[a-z0-9]+)*)<\/code>$/gm)]
    .map((match) => match[1])
    .sort();

  assert.equal(new Set(catalogSkillIds).size, catalogSkillIds.length, "Runtime Skills catalog should not repeat ids");
  assert.deepEqual(
    catalogSkillIds,
    actualSkillIds,
    "Runtime Skills catalog should exactly match skills/*/SKILL.md; additions, omissions, and stale ids must fail"
  );
});

test("release docs do not hard-code a stale top-level skill count", async () => {
  const releaseChecklist = await readText("docs/release-checklist.md");

  for (const file of ["README.md", "README-npm.md"]) {
    assert.doesNotMatch(await readText(file), /\b\d+-skill Runtime Skills catalog\b/i, file);
  }
  assert.doesNotMatch(releaseChecklist, /\ball \d+ actual top-level `skills\/\*\/SKILL\.md` directories\b/i);
});

test("every top-level skill pairs evidence with a blocked/hard-stop/failure boundary", async () => {
  const skillDocs = await listTopLevelSkillDocs();

  for (const { skillPath, text } of skillDocs) {
    assert.ok(boundedToken(text, "evidence"), `${skillPath} should mention evidence`);
    assert.match(
      text,
      evidenceBoundaryPattern,
      `${skillPath} should pair evidence with a blocked/hard-stop/failure outcome`
    );
  }
});

const outputChannelByGenre = new Map([
  ["client_deliverable", ["reply"]],
  ["internal_analysis", ["designated_section", "reply"]],
  ["audit_report", ["methodology_paragraph", "reply"]],
  ["working_note", ["inline", "reply"]],
  ["no_artifact", ["reply"]]
]);

test("every top-level skill declares where its limitations are written", async () => {
  const skillDocs = await listTopLevelSkillDocs();
  assert.ok(skillDocs.length > 0, "expected a skill corpus to enumerate");

  for (const { skillPath, text } of skillDocs) {
    assert.ok(text.includes("#contract.output_channels"), `${skillPath} must declare #contract.output_channels directly`);
    const declaring = skillPath;
    const body = text;

    const genre = body.match(/^artifact_genre:\s*(\S+)\s*$/mu)?.[1];
    assert.ok(
      genre !== undefined,
      `${declaring} must declare artifact_genre under #contract.output_channels`
    );
    const allowedChannels = outputChannelByGenre.get(genre);
    assert.ok(allowedChannels, `${declaring} declares unknown artifact_genre "${genre}"`);

    const channel = body.match(/^limitations_channel:\s*(\S+)\s*$/mu)?.[1];
    assert.ok(allowedChannels.includes(channel), `${declaring} routes ${genre} limitations to "${channel}"`);
  }
});

test("the landing pages and the reference say how OpenCode 1 and OpenCode 2 are supported side by side", async () => {
  for (const file of ["README.md", "README-npm.md"]) {
    const text = await readText(file);
    assert.match(text, /OpenCode 1 \(1\.18\.29 or later\), OpenCode 2, or both side by side/u, file);
    assert.doesNotMatch(text, /does not support it yet/u, file);
  }
  for (const file of ["README-Ko-KR.md", "README-npm-Ko-KR.md"]) {
    const text = await readText(file);
    assert.match(text, /OpenCode 1\(1\.18\.29 이상\)과 OpenCode 2/u, file);
    assert.doesNotMatch(text, /아직 지원하지 않습니다/u, file);
  }
  const reference = await readText("docs/reference.md");
  assert.match(reference, /^## OpenCode 2$/mu);
  assertContainsAll(reference, ["`--host auto`", "`opencode2`", "prompt.footer.status", "🔥 LIT IGNITED", "cli.json", "`command/<id>.md`", "`permissions`", "`opencode plugin update`", "`execute`", "`--host v1`"]);
  const referenceKo = await readText("docs/reference-Ko-KR.md");
  assert.match(referenceKo, /^## OpenCode 2$/mu);
  assertContainsAll(referenceKo, ["`--host auto`", "`opencode2`", "prompt.footer.status", "🔥 LIT IGNITED", "cli.json", "`command/<id>.md`", "`permissions`", "`execute`", "`--host v1`"]);
});

test("the GitHub and npm pages count the LitFamily as its eight members", async () => {
  const members = ["LitClaude", "LitHermes", "LitCodex", "LitOpenCode", "LitGrok", "LitMuse", "LitGravity", "LitPi"];
  for (const file of ["README.md", "README-Ko-KR.md", "README-npm.md", "README-npm-Ko-KR.md", "docs/brand.md", "docs/brand-Ko-KR.md"]) {
    const content = await readText(file);
    assert.doesNotMatch(content, /\bfive (?:armored|robots?|products|machines)\b|다섯 (?:로봇|중장갑|제품)/iu, `${file} still counts five`);
  }
  for (const file of ["docs/brand.md", "docs/brand-Ko-KR.md"]) {
    const content = await readText(file);
    for (const member of members) assert.ok(content.includes(member), `${file} names ${member}`);
    assert.match(content, /\beight\b|여덟/u, `${file} counts eight`);
  }
});

test("R7: the start-work limits list writes down the accepted gh read risk", async () => {
  const reference = await readText("docs/reference.md");
  const limits = reference.slice(reference.indexOf("Gaps, written down rather than faked:"));
  assert.match(limits, /Accepted risk: `gh` reads run for any guarded session/u);
});

test("R6: README table rows stay one per line, and the guide's Done-when paragraph matches the yes / yes goal question", async () => {
  for (const file of ["README.md", "README-Ko-KR.md"]) {
    const content = await readText(file);
    assert.doesNotMatch(content, /^\|.*\|\| \S.*\|$/mu, `${file} has two table rows fused on one line`);
  }
  for (const file of ["docs/guide.md", "docs/guide-Ko-KR.md"]) {
    const paragraph = (await readText(file)).split("\n").find((line) => line.includes("`## Done when`")) ?? "";
    assert.match(paragraph, /\(yes \/ yes goal \/ no\)/u, `${file} names the offer question`);
    assert.match(paragraph, /goal: native/u, `${file} says which plans get the (yes / edit / no) question`);
  }
});

test("R07: the changelog states the `go` window the code uses (2 hours), not the old 30 minutes", async () => {
  const { consentTtlMs } = await import("../src/goal-pipeline.ts");
  assert.equal(consentTtlMs, 2 * 60 * 60_000);
  const text = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
  const recent = text.slice(0, text.indexOf("\n## 1.0.69"));
  const entry = recent.split("\n").find((line) => line.startsWith("- `go` answers the plan approval question"));
  assert.ok(entry !== undefined);
  assert.match(entry, /2-hour window/u);
  assert.doesNotMatch(entry, /30-minute/u);
});
