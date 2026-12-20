import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { litRecapPromptInjection } from "../src/activation.ts";
import { adhdViewForPrompt, promptForChatActivationMode } from "../src/activation-routing.ts";
import { ensureCommandAliases } from "../src/cli/command-aliases.ts";
import { ensureNativeSkills } from "../src/cli/native-skill-install.ts";
import { createCommandActivationHook, findLitOpenCodeCommand } from "../src/commands.ts";
import { detectChatActivationMode, findLitOpenCodeFeature, findLitOpenCodeRuntimeSkill } from "../src/index.ts";

const moved = "lit-recap moved into lit-adhd (lit adhd recap).";

async function withTempDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-lit-recap-test-"));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("the old recap words open lit-adhd and its lookalikes stay inert", () => {
  for (const accepted of ["lit recap", "litrecap", "recap", "recap this session", "리캡", "please 리캡 해줘", "lit-recap", "/litrecap now", "lit adhd recap"]) {
    assert.equal(detectChatActivationMode(accepted), "lit-adhd", accepted);
  }
  for (const rejected of ["recapture the flag", "recapitalize it", "리캡처 해줘", "리캡션", "`recap`", "```\nrecap\n```"]) {
    assert.notEqual(detectChatActivationMode(rejected), "lit-adhd", rejected);
  }
  assert.equal(detectChatActivationMode("/lit-recap please"), undefined, "a slash mention is the command's job");
});

// 9.200: a route word counts only as a word of its own; inside a path, file name, URL or a joined name it never picks a route.
test("route words inside paths, file names, URLs and joined names pick no route", () => {
  assert.equal(detectChatActivationMode("lit continue /x/2026-12-19-recap-readme/RESUME.md"), "lit-loop");
  assert.equal(detectChatActivationMode("lit continue HANDOFF.md"), "lit-loop");
  assert.equal(detectChatActivationMode("recap-oc2닫아줘"), undefined);
  assert.equal(detectChatActivationMode("lit fix docs/review-notes.md"), "lit-loop");
  for (const name of ["lit fix review-work.md", "lit fix docs/review-work.md", "lit fix docs/comprehend.md", "lit fix src/refactor.ts", "lit continue recap.md"]) {
    assert.equal(detectChatActivationMode(name), "lit-loop", name);
  }
  for (const inert of ["see /x/recap-readme/a.md", "https://example.com/recap/foo", "open recap.md", "see recap_notes", "리캡.md 열어줘"]) {
    assert.notEqual(detectChatActivationMode(inert), "lit-adhd", inert);
  }
  assert.equal(detectChatActivationMode("lit fix src/start-work.ts"), "lit-loop", "a file name is not the start-work word");
  assert.equal(adhdViewForPrompt("lit continue /x/2026-12-19-recap-readme/RESUME.md").view, "card");
});

// 9.200 addition: ordinary compound words and slash-joined alternatives keep the route they had at HEAD (the last release); only names lose it.
test("compound words and slash alternatives keep their route; names never route", () => {
  const sameAsBefore = [
    ["lit code-review this PR", "lit-loop"], ["lit self-review my diff", "lit-loop"], ["lit re-plan this", "lit-loop"], ["lit 코드-리뷰 해줘", "lit-loop"],
    ["lit plan/review this", "lit-plan"], ["lit 리뷰/수정해줘", "lit-loop"], ["lit 계획/리뷰 해줘", "lit-loop"], ["lit research/review this", "lit-research"],
    ["lit review/plan this", "review-work"], ["lit review-work", "review-work"], ["lit review-plan x.md", "review-work"], ["lit plan.", "lit-plan"],
    ["lit plan: the thing", "lit-plan"], ["lit review해줘", "review-work"], ["lit goal, set it", "litgoal"], ["lit research the topic", "lit-research"],
    ["review-work plans/x.md", "review-work"], ["lit review my_review_notes", "review-work"], ["lit review https://x.y/review", "review-work"],
    ["lit fix docs/review", "lit-loop"], ["lit fix src/plan/index.ts", "lit-loop"], ["lit docs/review 해줘", "lit-loop"], ["lit fix plan-b.md", "lit-loop"],
    ["lit fix my_review_notes", "lit-loop"], ["lit fix https://x.y/review", "lit-loop"], ["plan-b.md", undefined]
  ];
  for (const [prompt, route] of sameAsBefore) assert.equal(detectChatActivationMode(prompt), route, prompt);
  // At HEAD these named files and paths picked a route; they are names now.
  const nowNames = ["lit plan-b.md fix", "lit plan/index.ts fix", "lit review-notes.md 고쳐줘", "lit plan/", "lit review/plan.md", "recap-oc2"];
  const was = ["lit-plan", "lit-plan", "review-work", "lit-plan", "review-work", "lit-adhd"];
  nowNames.forEach((prompt, index) => {
    assert.notEqual(detectChatActivationMode(prompt), was[index], prompt);
    assert.ok(["lit-loop", undefined].includes(detectChatActivationMode(prompt)), prompt);
  });
});

// One slash rule: in the token right after `lit`, a first part that is a route word stands when the token has no extension,
// no `://`, no backslash and no empty part. HEAD (last release) routes of the same prompts are the baseline.
test("a route word that opens the token after lit keeps its route through a slash list; extensions, URLs and empty parts do not", () => {
  const kept = [
    ["lit review/fix this", "review-work"], ["lit review/tidy this", "review-work"], ["lit plan/design this", "lit-plan"],
    ["lit research/notes this", "lit-research"], ["lit goal/setup now", "litgoal"]
  ];
  for (const [prompt, route] of kept) assert.equal(detectChatActivationMode(prompt), route, prompt);
  // These picked a route at HEAD (review-work, lit-plan) and name a path, a URL or an empty part now.
  for (const prompt of ["lit review/notes.md", "lit plan/x.md", "lit review/ this", "lit review//x this", "lit review\\fix this", "lit review://x"]) {
    assert.equal(detectChatActivationMode(prompt), "lit-loop", prompt);
  }
  // Elsewhere in the prompt the earlier rule stays.
  for (const prompt of ["lit fix docs/review", "lit fix src/plan/index.ts"]) assert.equal(detectChatActivationMode(prompt), "lit-loop", prompt);
});

// After review: a token of letters, digits and hyphens is an ordinary compound and keeps its HEAD (last release) route; a name is
// an extension, a slash, an underscore or a URL. The dot joins a name only before an ASCII letter, digit, `_` or `-`.
test("hyphen compounds, dots, parentheses and marked forms keep their HEAD route; only names lose it", () => {
  const head = [
    ["lit plan-only, no code: auth module", "lit-plan"], ["lit plan-first approach", "lit-plan"], ["lit plan-and-build this", "lit-plan"], ["lit plan-review this", "lit-plan"],
    ["lit review-only: no edits", "review-work"], ["lit review-and-fix this", "review-work"], ["lit research-heavy topic", "lit-research"],
    ["lit research-backed answer", "lit-research"], ["lit goal-driven fix", "litgoal"], ["lit plan-b", "lit-plan"], ["lit q3-plan", "lit-loop"],
    ["lit post-merge-review", "lit-loop"],
    ["lit review.고쳐줘", "review-work"], ["lit plan.고쳐줘", "lit-plan"], ["lit review.", "review-work"], ["lit... fix this", "lit-loop"],
    ["lit review(src/a.ts)", "review-work"], ["lit review:src/a.ts", "review-work"], ["lit plan(x)", "lit-plan"], ["lit plan:x", "lit-plan"],
    ["$lit review this", "review-work"], ["lit: review this", "review-work"], ["lit, review this", "review-work"], ["$lit plan-only", "lit-plan"],
    ["lit: plan-only", "lit-plan"], ["lit, plan-only", "lit-plan"], ["lit src/a.ts리뷰해줘", "lit-loop"], ["lit API/DB계획 세워줘", "lit-loop"],
    ["lit src/a.ts리캡", "lit-loop"], ["리캡-x", "lit-adhd"], ["a-리캡", "lit-adhd"], ["recap.해줘", "lit-adhd"], ["lit.고쳐줘", "lit-loop"]
  ];
  for (const [prompt, route] of head) assert.equal(detectChatActivationMode(prompt), route, prompt);
  // These named a file, a URL or an underscore name; they picked a route at HEAD and none now.
  const named = ["lit plan-b.md", "lit review_notes", "lit review-and-fix_x", "lit review.md", "lit review.fix", "lit plan.b", "$lit review.md", "lit fix docs/lit-plan", "lit fix https://x.y/lit-plan"];
  for (const prompt of named) assert.ok(["lit-loop", undefined].includes(detectChatActivationMode(prompt)), prompt);
  for (const prompt of ["lit fix docs/lit-plan", "lit fix https://x.y/lit-plan", "lit fix src/lit-review.ts"]) assert.equal(detectChatActivationMode(prompt), "lit-loop", prompt);
  for (const prompt of ["recap.md", "a.recap", "리캡.md", "recap-oc2", "lit recap-oc2"]) assert.notEqual(detectChatActivationMode(prompt), "lit-adhd", prompt);
});

// X5: bare `recap` followed by Hangul is recap only for a request particle, never for a word that merely starts with it.
test("recap followed by Korean routes only for a request particle", () => {
  for (const prompt of ["recap해줘", "recap을 보여줘", "recap를 보여줘", "recap좀", "recap보여줘"]) assert.equal(detectChatActivationMode(prompt), "lit-adhd", prompt);
  for (const prompt of ["recap컴포넌트 고쳐줘", "recap은 빼고 README를 고쳐줘"]) assert.equal(detectChatActivationMode(prompt), undefined, prompt);
});

// B narrowed: the language word counts only when nothing but language words and at most one id follow recap.
test("a language word counts only when nothing else follows the recap word but an id", () => {
  assert.equal(adhdViewForPrompt("lit recap english homework session").lang, "ko");
  assert.equal(adhdViewForPrompt("lit recap en please").lang, "ko");
  assert.equal(adhdViewForPrompt("lit recap english.").lang, "en");
  assert.equal(adhdViewForPrompt("lit recap english ses_4f2a9c").lang, "en");
  assert.deepEqual(adhdViewForPrompt("lit recap ses_4f2a9c homework"), { view: "recap", movedFrom: true, lang: "ko", recapSession: "ses_4f2a9c" }, "an id right after recap is still the session");
  assert.equal(adhdViewForPrompt("lit recap english ses_4f2a9c ses_5b3d8e").lang, "ko", "two ids is not a language request");
});

// O3: one long token with many route words must not cost time quadratic in its length.
test("a very long token with many route words is read in a bounded time", () => {
  const paths = Array.from({ length: 4000 }, (_, index) => `lit/src/recap/file${index}.ts`).join(",");
  const shapes = [paths, "recap/".repeat(20000), "lit review/".repeat(1) + "lit-review/".repeat(8000), "lit-plan-".repeat(12000), `lit ${"review-".repeat(15000)}x`];
  for (const prompt of shapes) {
    const started = process.hrtime.bigint();
    detectChatActivationMode(prompt);
    adhdViewForPrompt(prompt);
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    assert.ok(ms < 1500, `${prompt.slice(0, 30)}... took ${ms.toFixed(0)} ms`);
  }
});

// Another product's review found these four; they already hold here (HEAD routes are the baseline), so the test only pins them.
test("a session id on the next line, an unrelated word after a language word, long punctuation runs and bracketed route words behave as at HEAD", () => {
  assert.deepEqual(adhdViewForPrompt("lit recap\nses_4f2a9c"), { view: "recap", movedFrom: true, lang: "ko", recapSession: "ses_4f2a9c" });
  assert.deepEqual(adhdViewForPrompt("lit adhd recap\n  ses_4f2a9c english"), { view: "recap", movedFrom: false, lang: "en", recapSession: "ses_4f2a9c" });
  assert.equal(adhdViewForPrompt("lit adhd recap english homework").lang, "ko");
  assert.equal(adhdViewForPrompt("lit adhd recap english\nhomework").lang, "ko");
  for (const [prompt, route] of [["lit review,src/a.ts", "review-work"], ["lit [review](src/a.ts)", "review-work"], ["lit [plan](x)", "lit-plan"], ["lit (review) this", "review-work"], ["lit <review> x", "review-work"], ["lit review;x", "review-work"], ["lit review!x", "review-work"], ["lit review=x", "review-work"]]) {
    assert.equal(detectChatActivationMode(prompt), route, prompt);
  }
  for (const prompt of [".".repeat(20000), `lit ${".".repeat(20000)}`, `lit review${".".repeat(20000)}`, `lit ${",".repeat(20000)}`, `lit ${".,;:!?".repeat(4000)}`, `lit ${"[review](x)".repeat(2000)}`, `lit.${"lit.".repeat(5000)}`, `recap${".".repeat(20000)}`]) {
    const started = process.hrtime.bigint();
    detectChatActivationMode(prompt);
    adhdViewForPrompt(prompt);
    assert.ok(Number(process.hrtime.bigint() - started) / 1e6 < 500, `${prompt.slice(0, 20)}...`);
  }
});

// W3: the punctuation after a word that follows recap is stripped in linear time.
test("a long run of punctuation inside a word after recap is read in a bounded time", () => {
  for (const dots of [".", "!", "?", ".!?"]) {
    const prompt = `lit adhd recap ${dots.repeat(60000)}x`;
    const started = process.hrtime.bigint();
    adhdViewForPrompt(prompt);
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    assert.ok(ms < 150, `${JSON.stringify(dots)} took ${ms.toFixed(0)} ms`);
  }
  assert.equal(adhdViewForPrompt("lit adhd recap english!!!").lang, "en");
});

test("the recap words keep working as words of their own", () => {
  for (const accepted of ["recap", "lit recap", "lit-recap", "litrecap", "lit adhd recap", "recap 보여줘", "recap해줘", "recap.", "recap, please", "(recap)", "리캡", "리캡 보여줘"]) {
    assert.equal(detectChatActivationMode(accepted), "lit-adhd", accepted);
  }
});

// 9.202: a language word after recap picks the language, never a session id.
test("a language word after recap picks the language; a real session id still opens that session; both work together", () => {
  for (const word of ["en", "english", "영어로", "--en"]) {
    assert.deepEqual(adhdViewForPrompt(`lit adhd recap ${word}`), { view: "recap", movedFrom: false, lang: "en" }, word);
  }
  for (const word of ["ko", "korean", "한국어로", "--ko"]) {
    assert.deepEqual(adhdViewForPrompt(`lit adhd recap ${word}`), { view: "recap", movedFrom: false, lang: "ko" }, word);
  }
  assert.equal(adhdViewForPrompt("lit adhd recap in English").lang, "en");
  assert.deepEqual(adhdViewForPrompt("lit adhd recap ses_4f2a9c"), { view: "recap", movedFrom: false, lang: "ko", recapSession: "ses_4f2a9c" });
  assert.deepEqual(adhdViewForPrompt("lit adhd recap english ses_4f2a9c"), { view: "recap", movedFrom: false, lang: "en", recapSession: "ses_4f2a9c" });
  assert.deepEqual(adhdViewForPrompt("lit adhd recap ses_4f2a9c ko"), { view: "recap", movedFrom: false, lang: "ko", recapSession: "ses_4f2a9c" });
  assert.deepEqual(adhdViewForPrompt("lit adhd recap en ses_4f2a9c"), { view: "recap", movedFrom: false, lang: "en", recapSession: "ses_4f2a9c" });
  assert.deepEqual(adhdViewForPrompt("lit adhd"), { view: "card", movedFrom: false, lang: "ko" }, "a stray en elsewhere is not a language");
  assert.equal(adhdViewForPrompt("lit adhd 자세히 en").lang, "ko");
  assert.match(promptForChatActivationMode("lit-adhd", "lit adhd recap english"), /Language for this request: en\. Pass --lang en\./u);
});

test("each wording picks its lit-adhd view, and only the old words add the moved note", () => {
  assert.deepEqual(adhdViewForPrompt("lit adhd"), { view: "card", movedFrom: false, lang: "ko" });
  assert.deepEqual(adhdViewForPrompt("lit adhd 자세히"), { view: "detail", movedFrom: false, lang: "ko" });
  assert.deepEqual(adhdViewForPrompt("lit adhd recap"), { view: "recap", movedFrom: false, lang: "ko" });
  assert.deepEqual(adhdViewForPrompt("lit adhd recap ses_4f2a9c"), { view: "recap", movedFrom: false, lang: "ko", recapSession: "ses_4f2a9c" });
  assert.deepEqual(adhdViewForPrompt("lit recap"), { view: "recap", movedFrom: true, lang: "ko" });
  assert.match(promptForChatActivationMode("lit-adhd", "lit recap"), /View for this request: recap\. Add --recap --moved --format md\. Show the collector's output from its first line/u);
  assert.match(promptForChatActivationMode("lit-adhd", "lit adhd recap ses_4f2a9c"), /Add --recap ses_4f2a9c\. Show/u);
  assert.doesNotMatch(promptForChatActivationMode("lit-adhd", "lit adhd recap"), /--moved/u);
  assert.match(promptForChatActivationMode("lit-adhd", "lit adhd"), /View for this request: card/u);
});

test("/lit-recap stays a read-only command that opens the recap view with the moved note", async () => {
  await withTempDir(async (dir) => {
    const command = findLitOpenCodeCommand("lit-recap");
    assert.equal(command?.slash, "/lit-recap");
    assert.equal(command.readOnly, true);
    assert.ok(litRecapPromptInjection.includes("Add --recap --moved --format md."));
    const output = { parts: [] };
    await createCommandActivationHook(dir)({ command: "/lit-recap", sessionID: "session-recap", arguments: "" }, output);
    const part = output.parts.at(-1);
    assert.equal(part.metadata.litopencode.command, "lit-recap");
    assert.equal(part.metadata.litopencode.mode, "lit-adhd");
    assert.ok(part.text.includes("Add --recap --moved --format md."));
    assert.match(part.text, /skill name: lit-adhd/u);
    assert.match(part.text, /LitOpenCode session id for --session: session-recap/u);
  });
});

test("/lit-adhd detail and /lit-adhd recap pick their views from the arguments", async () => {
  await withTempDir(async (dir) => {
    const hook = createCommandActivationHook(dir);
    for (const [args, view] of [["", "card"], ["detail", "detail"], ["recap", "recap"]]) {
      const output = { parts: [] };
      await hook({ command: "/lit-adhd", sessionID: "s1", arguments: args }, output);
      assert.match(output.parts.at(-1).text, new RegExp(`View for this request: ${view}\\.`, "u"), args);
    }
  });
});

test("the lit-recap skill is gone from the catalog; its command alias remains and points at lit-adhd", async () => {
  assert.equal(findLitOpenCodeRuntimeSkill("lit-recap"), undefined);
  assert.equal(findLitOpenCodeFeature("lit-recap"), undefined);
  await assert.rejects(fs.access(path.resolve("skills/lit-recap")));
  assert.ok(findLitOpenCodeFeature("lit-adhd").bindings.some((binding) => /\/lit-recap/u.test(binding.surface)));
  await withTempDir(async (dir) => {
    await ensureCommandAliases(dir);
    const alias = await fs.readFile(path.join(dir, "command", "lit-recap.md"), "utf8");
    assert.match(alias, /^litopencodeGenerated: true$/mu);
    assert.ok(alias.includes("Add --recap --moved --format md."));
  });
});

test("an install removes the lit-recap copy an earlier install wrote and keeps a user-owned one", async () => {
  const metadata = JSON.parse(await fs.readFile(path.resolve("package.json"), "utf8"));
  await withTempDir(async (dir) => {
    const old = path.join(dir, "skills", "lit-recap");
    await fs.mkdir(old, { recursive: true });
    await fs.writeFile(path.join(old, "SKILL.md"), "---\nname: lit-recap\ndescription: old\nlitopencodeGenerated: true\n---\n\n# Lit Recap\n");
    await ensureNativeSkills(dir, { name: metadata.name, version: metadata.version, packageRoot: path.resolve(".") });
    await assert.rejects(fs.access(old), "the managed copy is removed");
  });
});

test("the collector prints the moved note as the first line of the recap view (code-owned, not model-placed)", async () => {
  await withTempDir(async (dir) => {
    const { execFileSync } = await import("node:child_process");
    const run = (...extra) => execFileSync(process.execPath, [path.resolve("skills/lit-adhd/scripts/rewind.mjs"), "--brief", "--root", dir, "--db", path.join(dir, "none.db"), "--storage", path.join(dir, "none"), "--recap", ...extra], { encoding: "utf8" });
    assert.equal(run("--moved").split("\n")[0], moved);
    assert.notEqual(run().split("\n")[0], moved);
  });
});

test("lit-adhd language is picked by code: Korean unless the prompt asks for English", async () => {
  const { promptForChatActivationMode } = await import("../src/activation-routing.ts");
  const cases = [
    ["lit adhd", "ko"],
    ["lit adhd what should I do next", "ko"],
    ["lit adhd show me where things stand please", "ko"],
    ["lit adhd 자세히", "ko"],
    ["lit adhd --en", "en"],
    ["lit adhd in English", "en"],
    ["lit adhd 영어로", "en"],
    ["lit recap --en", "en"],
  ];
  for (const [prompt, lang] of cases) {
    const text = promptForChatActivationMode("lit-adhd", prompt);
    assert.match(text, new RegExp(`Language for this request: ${lang}\\. Pass --lang ${lang}\\.`, "u"), prompt);
    assert.doesNotMatch(text, /en for an English request/u, "the model never guesses the language");
  }
  const command = { parts: [] };
  await createCommandActivationHook(process.cwd())({ command: "/lit-adhd", sessionID: "ses_l", arguments: "next steps" }, command);
  assert.match(command.parts.at(-1).text, /Pass --lang ko\./u);
});
