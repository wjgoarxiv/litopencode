import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

const assetRoot = "docs/assets/readme";
// GitHub pages load assets by relative path; npm pages (copied over README.md / README-Ko-KR.md
// at pack time by tools/readme-for-npm.mjs) load the same files from the version-pinned package CDN.
const githubReadmes = ["README.md", "README-Ko-KR.md"];
const npmReadmes = ["README-npm.md", "README-npm-Ko-KR.md"];
const readmes = [...githubReadmes, ...npmReadmes];
const isEnglish = (file) => file === "README.md" || file === "README-npm.md";
// The landing README opens with one cover. The artwork that used to be stacked around it (ASCII mark,
// wordmark, clay mark) lives on the GitHub brand pages, with the cover and the social preview; they load
// it by paths relative to docs/.
const brandPages = { "README.md": "docs/brand.md", "README-Ko-KR.md": "docs/brand-Ko-KR.md" };
const COVER = "docs/assets/cover-motion.webp";
const STATIC_COVER = "docs/assets/cover.webp";
const STILL_COVER = "docs/assets/cover-motion-still.webp";
const text = (file) => fs.readFile(file, "utf8");
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const version = JSON.parse(await fs.readFile("package.json", "utf8")).version;
const npmCdn = `https://cdn.jsdelivr.net/npm/@litfamily/litopencode@${version}/docs/assets`;
const npmPackage = `https://cdn.jsdelivr.net/npm/@litfamily/litopencode@${version}/`;
const assetPrefix = (file) => githubReadmes.includes(file) ? "./docs/assets" : npmCdn;
// The motion film, made in Pretendard, comes in an English and a Korean version. The reduced-motion still is
// shared because both films end on the same English line.
const promoPins = {
  "promo.mp4": "a5986385ee8df2315cefa4368fdbb15b3c12a66df55bbc57cd8c6de7020f0dbc",
  "promo-preview.webp": "c8e81d9e238da6f61edf1ac201f056e98352cf48dc9ba6addba9046acf443303",
  "promo-still.webp": "784ad281ab4b1ff44a801b9e86af373e4c8db47af125c4cc71fc5260a01778eb",
  "promo-poster.webp": "ec83c4b4bb6917ab6f975ddcca63ec977fe4fe7b5e90cc12a61d3553353dca00",
  "promo-ko.mp4": "06d0793be5da2887546f73e8270dfa968a8f80cd4fda6958c1656160d8c3fdc0",
  "promo-ko-preview.webp": "5d0eb0d0ee30b3b3dbb4265144c66da024c7b9a77a54356bd4ee97895486c74a",
  "promo-ko-poster.webp": "217d9c51ddde772e19558f5f87afbe767bb281b15893e007ae621fa58f6eae3f"
};
// The Ignition robot art is gone from the repository; no page may show it again and the files must stay removed.
const removedArt = [
  "docs/assets/cover.svg",
  "docs/assets/cover.webp",
  "docs/assets/litopencode-ignition-1600.webp",
  "docs/assets/litopencode-continuity-1600.webp",
  "docs/assets/readme/litfamily-machines.png",
  "docs/assets/readme/poster.png",
  "docs/assets/readme/ignition-film.mp4",
  "docs/assets/readme/ignition-readme.gif"
];
const removedArtPattern = /litfamily-machines|ignition-film|ignition-readme|readme\/poster|ignition-1600|continuity-1600|cover\.svg|assets\/cover\.webp/u;

function assertOutlinedMark(svg, rows) {
  assert.match(svg, /<svg\b[^>]*role="img"[^>]*aria-labelledby="title description"/u);
  assert.match(svg, /<title id="title">[^<]+<\/title>/u);
  assert.match(svg, /<path\b/u);
  assert.doesNotMatch(svg, /<(?:image|text|script|foreignObject|use)\b|\b(?:href|on\w+)\s*=|url\s*\(|data:/iu);
  assert.deepEqual([...svg.matchAll(/<g aria-label="([^"]*)">/gu)].map((match) => match[1]), rows.filter((row) => row !== ""));
}

function assertReleaseBadge(svg, version) {
  assert.ok(svg.includes(`aria-label="release: ${version}"`));
  assert.ok(svg.includes(`<title>release: ${version}</title>`));
  assert.ok(svg.includes(`>${version}</text>`));
  assert.doesNotMatch(svg, /\bcandidate\b/iu);
  assert.doesNotMatch(svg, /\b(?:href|on\w+)\s*=|<script\b|https:\/\/(?!www\.w3\.org\/)/iu);
}

test("README motion keeps centered outlined ASCII and the exact copyable native lockup", async () => {
  const fixture = JSON.parse(await text("test/fixtures/lit-mark/ignition-b.json"));
  const wordmarkColumn = Math.max(...fixture.banner.map(({ text: row }) => row.length)) + 8;
  const rows = fixture.banner.map(({ text: row }, index) => index === 10
    ? row.trimEnd().padEnd(wordmarkColumn) + "litopencode"
    : row.trimEnd());
  const svg = await text(`${assetRoot}/ascii-readme.svg`);
  assertOutlinedMark(svg, rows);
  assert.equal(digest(await fs.readFile(`${assetRoot}/JetBrainsMono-OFL.txt`)), "a76abf002c49097d146e86740a3105a5d00450b1592e820a1109a8c5680cd697");
  for (const file of readmes) {
    const content = await text(file);
    const assets = assetPrefix(file);
    assert.ok(content.includes(COVER), file + ": repository cover must be present");
    assert.ok(!content.includes(STATIC_COVER), file + ": the static cover is no longer a separate README image");
    assert.ok(content.includes(STILL_COVER), file + ": motion still is the reduced-motion source");
    assert.match(content, /<picture><source media="\(prefers-reduced-motion: reduce\)" srcset="[^"]+cover-motion-still\.webp" \/><img src="[^"]+cover-motion\.webp" width="100%" alt="[^"]+" \/><\/picture><\/p>/u);
    const expectedAlt = isEnglish(file)
      ? "LitFamily motion cover: a terminal in a sunset look. LitOpenCode's round-cornered card frames the screen with its stage map, task gauge, skill pills, lanes and context gauge, a pixel LITFAMILY wordmark and a striped half-sunk sun fill the middle, the row of seven product names lights LITOPENCODE, and a /lit-loop prompt waits at the bottom."
      : "LitFamily 모션 커버: 노을빛 터미널 화면입니다. LitOpenCode의 모서리가 둥근 카드가 단계 지도, 작업 게이지, 스킬 알약, 레인, 컨텍스트 게이지와 함께 화면을 두르고, 가운데는 픽셀 글자 LITFAMILY와 줄무늬 해가 채우며, 일곱 제품 이름 줄에서 LITOPENCODE가 켜지고, 아래에서는 /lit-loop 프롬프트가 기다립니다.";
    assert.ok(content.includes('alt="' + expectedAlt + '"'), file + ": cover alt text is accurate and localized");
    assert.ok(content.includes('srcset="' + assets + '/cover-motion-still.webp"'), file);
    assert.ok(content.includes('src="' + assets + '/cover-motion.webp'), file);
    assert.doesNotMatch(content, /View the static (?:family )?cover|정지 (?:패밀리 )?표지 보기/u, file + ": the hidden hyperlink to the cover is gone");
    const heroClose = content.indexOf("</picture></p>");
    assert.ok(content.startsWith('<p align="center"><picture>'), file + ": the motion cover is the first thing on the page");
    assert.equal(content.slice(0, heroClose).split("<img ").length - 1, 1, file + ": the motion cover is the README's single leading picture");
    assert.ok(content.indexOf("# LitOpenCode\n", heroClose) > heroClose, file + ": the title follows the cover");
    for (const stacked of ["ascii-readme.svg", "litopencode-wordmark.svg", "litopencode-clay-icon.png", "litfamily-machines.png"]) {
      assert.ok(!content.includes(`/readme/${stacked}`), `${file}: ${stacked} no longer stacks on the landing page`);
    }
    if (githubReadmes.includes(file)) {
      const brand = await text(brandPages[file]);
      assert.ok(content.includes(`](./${brandPages[file]})`), `${file} links its brand page`);
      assert.ok(brand.includes('<p align="center"><img src="./assets/readme/ascii-readme.svg" width="480"'), `${brandPages[file]} shows the outlined ASCII mark`);
      assert.match(brand, /<p align="center"><picture><source media="\(prefers-reduced-motion: reduce\)" srcset="\.\/assets\/cover-motion-still\.webp" \/><img src="\.\/assets\/cover-motion\.webp" width="100%" alt="[^"]{60,}" \/><\/picture><\/p>/u, brandPages[file] + ": shows the sunset cover with its reduced-motion still");
      assert.match(brand, /<img src="\.\/assets\/social-preview\.png" width="\d+" alt="[^"]{60,}" \/>/u, brandPages[file] + ": shows the social preview");
      assert.doesNotMatch(brand, removedArtPattern, brandPages[file] + ": none of the removed Ignition art is mentioned");
      assert.ok(!/^## Ignition motion/mu.test(brand), brandPages[file] + ": has no Ignition motion section");
    }
    assert.doesNotMatch(content, removedArtPattern, file + ": the removed Ignition art is not shown");
    assert.equal(content.split("docs/assets/cover.webp").length - 1, 0, file + ": the static cover image no longer appears");
    const copy = content.match(/<details>\n<summary>[^<]+<\/summary>\n\n```text\n([\s\S]*?)\n```\n\n<\/details>/u)?.[1];
    assert.equal(copy, rows.join("\n"), `${file} copyable ASCII changed`);
    assert.ok(content.includes(`${assets}/readme/JetBrainsMono-OFL.txt`), file + ": the ASCII font license is linked");
    assert.doesNotMatch(content, /<!--[^]*?(?:visual draft|rerun native)/iu);
  }
  assert.throws(() => assertOutlinedMark(svg.replace("<path ", '<image href="https://example.invalid/mark.png" '), rows));
  assert.throws(() => assertOutlinedMark(svg.replace('aria-label="', 'aria-label="changed '), rows));
});

test("README motion and MIT badges stay local and identify the scoped release", async () => {
  const pkg = JSON.parse(await text("package.json"));
  const badge = await text(`${assetRoot}/badge-version.svg`);
  assertReleaseBadge(badge, pkg.version);
  assert.throws(() => assertReleaseBadge(badge.replaceAll(pkg.version, "9.8.7"), pkg.version));
  assert.throws(() => assertReleaseBadge(badge, "9.8.7"));
  const license = await text(`${assetRoot}/badge-license.svg`);
  assert.match(license, /aria-label="license: MIT"/u);
  assert.match(license, />MIT<\/text>/u);
  const liveBadges = [
    "https://img.shields.io/npm/dm/@litfamily/litopencode?label=downloads&color=D7F75B",
    "https://img.shields.io/github/stars/wjgoarxiv/litopencode?style=social"
  ];
  for (const file of readmes) {
    const content = await text(file);
    for (const name of ["badge-version.svg", "badge-license.svg"]) assert.ok(content.includes(`${assetRoot}/${name}`), `${file} shows ${name}`);
    // Download and star counts change daily, so those two badges come from shields.io; nothing else is remote.
    for (const badge of liveBadges) assert.ok(content.includes(`<img src="${badge}" alt="`), `${file} shows ${badge}`);
    assert.deepEqual([...new Set([...content.matchAll(/<img src="(https:\/\/img\.shields\.io\/[^"]+)"/gu)].map((match) => match[1]))].sort(), [...liveBadges].sort(), `${file}: only the download and star badges are remote`);
    assert.doesNotMatch(content, /unpublished local candidate|아직 공개되지 않은 로컬 후보|availability has not been established|현재 registry에서 설치할 수 있다는 뜻은 아닙니다/u);
    assert.match(content, /npm exec --package @litfamily\/litopencode@latest -- litopencode install/u);
  }
});

test("README motion uses all three licensed Lucide icons for meaningful local destinations", async () => {
  for (const name of ["book-open", "play", "shield-check"]) {
    const icon = await text(`${assetRoot}/lucide-${name}.svg`);
    assert.match(icon, /viewBox="0 0 24 24"/u);
    assert.match(icon, /stroke="#D7F75B"/u);
    assert.doesNotMatch(icon, /<script\b|\b(?:href|on\w+)\s*=/iu);
    for (const file of githubReadmes) assert.ok((await text(file)).includes(`./${assetRoot}/lucide-${name}.svg`), `${file} shows lucide-${name}`);
  }
  assert.equal(digest(await fs.readFile(`${assetRoot}/Lucide-LICENSE.txt`)), "b495047bd93a9b06913511076f504daba17d5bbeb3e0650f3bb53a4220329c57");
  for (const file of githubReadmes) {
    const content = await text(file);
    const guide = file === "README.md" ? "docs/guide.md" : "docs/guide-Ko-KR.md";
    const screensPage = file === "README.md" ? "docs/screens.md" : "docs/screens-Ko-KR.md";
    assert.ok(content.includes(`<a href="./${guide}"><img src="./${assetRoot}/lucide-book-open.svg"`), file);
    assert.ok(content.includes(`<a href="./${screensPage}"><img src="./${assetRoot}/lucide-play.svg"`), file);
    assert.ok(content.includes(`<a href="./LICENSE"><img src="./${assetRoot}/lucide-shield-check.svg"`), file);
    assert.ok(content.includes(`./${assetRoot}/Lucide-LICENSE.txt`), file);
  }
  // The npm card has no icon row, so it needs no icon license link.
  for (const file of npmReadmes) assert.doesNotMatch(await text(file), /lucide-/u, `${file} carries no Lucide icon`);
});

test("README motion resources have exact approved bytes and are reachable from both languages", async () => {
  for (const gone of removedArt) await assert.rejects(fs.access(gone), { code: "ENOENT" }, `${gone} is old art and stays removed`);
  const motionCover = await fs.readFile("docs/assets/cover-motion.webp");
  assert.ok(motionCover.length <= 2_621_440, "motion cover must stay under 2.5 MiB");
  assert.equal(digest(motionCover), "4b5e83c52adba7e9b5394043c701070c3dd3e420a0c1ee03696642176494cbca");
  const social = await fs.readFile("docs/assets/social-preview.png");
  assert.equal(social.subarray(1, 4).toString("ascii"), "PNG");
  assert.deepEqual([social.readUInt32BE(16), social.readUInt32BE(20)], [1280, 640], "the social preview is 1280x640");
  assert.equal(digest(social), "fc2ec29d8c170ba077848cd7844b23d4dbf8e43d3d284335ee5fbcc1ee2c2d9c");
  const githubDocs = ["docs/guide.md", "docs/guide-Ko-KR.md", "docs/skills.md", "docs/skills-Ko-KR.md", "docs/screens.md", "docs/screens-Ko-KR.md", "docs/brand.md", "docs/brand-Ko-KR.md"];
  for (const file of githubDocs) {
    const content = await text(file);
    const targets = [
      ...[...content.matchAll(/\]\(([^)\s]+)\)/gu)].map((match) => match[1]),
      ...[...content.matchAll(/\b(?:href|src|srcset)="([^"]+)"/gu)].map((match) => match[1])
    ];
    for (const target of targets) {
      if (target.startsWith("#") || target.startsWith("https://")) continue;
      assert.ok(target.startsWith("./") || target.startsWith("../"), `${file} relative target must start with ./ or ../: ${target}`);
      const local = decodeURI(path.posix.join("docs", target).split("#")[0]);
      assert.equal((await fs.stat(path.resolve(local))).isFile(), true, `${file} -> ${target}`);
    }
    assert.doesNotMatch(content, /cdn\.jsdelivr\.net/u, `${file} renders from the repository, not the package CDN`);
  }
  for (const file of readmes) {
    const content = await text(file);
    const github = githubReadmes.includes(file);
    const targets = [
      ...[...content.matchAll(/\]\(([^)\s]+)\)/gu)].map((match) => match[1]),
      ...[...content.matchAll(/\b(?:href|src|srcset)="([^"]+)"/gu)].map((match) => match[1])
    ];
    for (const target of targets) {
      if (target.startsWith("#") || target.startsWith("https://")) continue;
      assert.ok(github, `${file} contains a repo-relative npm README URL: ${target}`);
      assert.ok(target.startsWith("./"), `${file} relative target must start with ./: ${target}`);
      const local = decodeURI(target.slice(2).split("#")[0]);
      assert.equal((await fs.stat(path.resolve(local))).isFile(), true, `${file} -> ${target}`);
    }
    const imageTargets = [
      ...[...content.matchAll(/\]\(([^)\s]+\.(?:png|svg|gif|webp))\)/giu)].map((match) => match[1]),
      ...[...content.matchAll(/\b(?:src|srcset)="([^"]+)"/giu)].map((match) => match[1].split(/[\s,]/u)[0])
    ];
    for (const target of imageTargets) {
      if (target.startsWith("https://img.shields.io/")) continue;
      if (github) {
        assert.ok(target.startsWith("./"), `${file} image must use a relative path: ${target}`);
        continue;
      }
      assert.ok(target.startsWith(npmPackage), `${file} image must use the package CDN URL: ${target}`);
      const packagePath = new URL(target).pathname.split(`/npm/@litfamily/litopencode@${version}/`)[1];
      if (packagePath) assert.equal((await fs.stat(path.resolve(packagePath))).isFile(), true, `${file} -> ${target}`);
    }
    if (github) assert.doesNotMatch(content, /cdn\.jsdelivr\.net/u, `${file} renders from the repository, not the package CDN`);
  }
});


// The collapsed install prompt is text to paste, so it has a cap of its own beside the page's.
function assertLandingLength(content, file) {
  const prompt = content.match(/```text\n((?:(?!```)[\s\S])*?litopencode doctor(?:(?!```)[\s\S])*)```/u);
  assert.ok(prompt, `${file} has the install prompt`);
  const promptLines = prompt[1].trimEnd().split("\n").length;
  assert.ok(promptLines <= 30, `${file}: the install prompt stays short (${promptLines} lines)`);
  const lines = content.replace(prompt[0], "").split("\n").length;
  // The short landing page: details live in docs/, so the cap sits at the page's own length.
  assert.ok(lines <= 183, `${file} stays a short landing page (${lines} lines)`);
}

test("README places one cover, then the title, one-sentence pitch, install command and a first task", async () => {
  for (const file of readmes) {
    const content = await text(file);
    const intro = content.indexOf({
      "README.md": "**LitOpenCode is an add-on for OpenCode. It makes the agent check its own work before it says \"done\", and leaves a note so the next session starts where this one stopped.**",
      "README-Ko-KR.md": "**LitOpenCode는 OpenCode에 붙여 쓰는 추가 기능입니다. 에이전트가 \"다 됐어요\"라고 말하기 전에 자기 작업을 직접 확인하게 하고, 다음 세션이 이번 세션이 멈춘 곳에서 바로 시작하도록 기록을 남깁니다.**",
      "README-npm.md": "**LitOpenCode is an add-on for OpenCode. It makes the agent check its own work before it says \"done\", and leaves a note so the next session starts where this one stopped.**",
      "README-npm-Ko-KR.md": "**LitOpenCode는 OpenCode에 붙여 쓰는 추가 기능입니다. 에이전트가 \"다 됐어요\"라고 말하기 전에 자기 작업을 직접 확인하게 하고, 다음 세션이 이번 세션이 멈춘 곳에서 바로 시작하도록 기록을 남깁니다.**"
    }[file]);
    const setup = content.indexOf(githubReadmes.includes(file) ? (isEnglish(file) ? "## Install\n" : "## 설치\n") : (isEnglish(file) ? "## Quick start" : "## 빠르게 시작하기"));
    const install = content.indexOf("npm exec --package @litfamily/litopencode@latest -- litopencode install\n", setup);
    const firstTask = content.indexOf(String.fromCharCode(96).repeat(3) + "text\nlit ");
    const cover = content.indexOf(COVER);
    const title = content.indexOf("# LitOpenCode\n");
    assert.ok(cover >= 0 && cover < title, file + ": the motion cover leads, then the title");
    assert.ok(intro > title && setup > intro && install > setup && firstTask > install, file + ": pitch, install section, install command and first task follow in order");
    assert.equal(content.slice(title, intro).trim(), "# LitOpenCode", file + ": the pitch sentence sits right under the title");
    if (githubReadmes.includes(file)) {
      const demo = content.indexOf("<!-- demo-gif -->");
      assert.ok(demo > intro && demo < setup, file + ": the demo slot sits between the pitch and the install section");
      assertLandingLength(content, file);
      assert.throws(() => assertLandingLength(`${content}\n\n`, file), /short landing page/u);
      assert.throws(() => assertLandingLength(content.replace(/(litopencode doctor\n)/u, `$1${"   x\n".repeat(30)}`), file), /install prompt/u);
    }
  }
});

test("README promo film is embedded once per GitHub page with capped files and a reduced-motion still", async () => {
  const promo = {
    "docs/screens.md": { mp4: "promo.mp4", preview: "promo-preview.webp", still: "promo-still.webp", poster: "promo-poster.webp", treatment: "treatment.json", page: "index.html", other: "promo-ko" },
    "docs/screens-Ko-KR.md": { mp4: "promo-ko.mp4", preview: "promo-ko-preview.webp", still: "promo-still.webp", poster: "promo-ko-poster.webp", treatment: "treatment-ko.json", page: "index-ko.html", other: "promo-preview" }
  };
  for (const [name, expected] of Object.entries(promoPins)) assert.equal(digest(await fs.readFile(`${assetRoot}/${name}`)), expected, name);
  for (const file of Object.keys(promo)) {
    const film = promo[file];
    assert.ok((await fs.stat(`${assetRoot}/${film.mp4}`)).size <= 8 * 1024 * 1024, `${film.mp4} must stay under 8 MiB`);
    assert.ok((await fs.stat(`${assetRoot}/${film.preview}`)).size <= 2_621_440, `${film.preview} must stay under 2.5 MiB`);
    assert.ok((await fs.stat(`${assetRoot}/${film.still}`)).size <= 262_144, `${film.still} must stay small`);
    assert.ok((await fs.stat(`${assetRoot}/${film.poster}`)).size <= 262_144, `${film.poster} must stay small`);
    for (const name of [film.preview, film.still, film.poster]) {
      const bytes = await fs.readFile(`${assetRoot}/${name}`);
      assert.equal(bytes.subarray(0, 4).toString("ascii"), "RIFF", name);
      assert.equal(bytes.subarray(8, 12).toString("ascii"), "WEBP", name);
    }
    const mp4 = await fs.readFile(`${assetRoot}/${film.mp4}`);
    assert.equal(mp4.subarray(4, 8).toString("ascii"), "ftyp", `${film.mp4} is an MP4 container`);
    assert.ok((await fs.stat(`${assetRoot}/promo-source/${film.page}`)).size < 65_536, "editable film source stays small");
    const treatment = JSON.parse(await fs.readFile(`${assetRoot}/promo-source/${film.treatment}`, "utf8"));
    assert.ok(treatment.durationSec >= 15 && treatment.durationSec <= 25, "promo runs 15 to 25 seconds");
    assert.equal(treatment.format, "16:9");
    assert.ok(treatment.typePlan.faces.includes("Pretendard"), `${film.treatment} sets its copy in Pretendard`);
    assert.ok(!treatment.typePlan.faces.includes("Archivo"), `${film.treatment} no longer uses Archivo`);
    const source = await fs.readFile(`${assetRoot}/promo-source/${film.page}`, "utf8");
    assert.doesNotMatch(source, /font-weight:\s*(?!400|700)\d+|font:\s*(?!400|700)\d+/u, `${film.page} asks only for Pretendard weights 400 and 700`);
    assert.doesNotMatch(source, /Archivo/u, `${film.page} does not name Archivo`);
    const content = await text(file);
    const english = file === "docs/screens.md";
    const heading = english ? "## Watch it in motion" : "## 움직이는 화면으로 보기";
    const start = content.indexOf(heading);
    assert.ok(start > content.indexOf(english ? "## What you will see on screen" : "## 설치 후 화면에서 보이는 것"), `${file}: the promo follows the on-screen pictures`);
    const section = content.slice(start, content.indexOf("\n## ", start + 4));
    const picture = section.match(new RegExp(`<picture><source media="\\(prefers-reduced-motion: reduce\\)" srcset="\\./assets/readme/${film.still.replace(".", "\\.")}" /><img src="\\./assets/readme/${film.preview.replace(".", "\\.")}" width="100%" alt="([^"]+)" /></picture>`, "u"));
    assert.ok(picture, `${file}: promo uses the reduced-motion picture pattern`);
    for (const word of ["lit-loop", "lit-plan", "/lit-recap", "Keep the work lit."]) assert.ok(picture[1].includes(word), `${file}: alt text names ${word}`);
    assert.ok(section.includes(`](./assets/readme/${film.mp4})`), `${file}: the MP4 is linked separately`);
    assert.ok(section.includes("./assets/readme/promo-source/Pretendard-OFL.txt"), `${file}: the Pretendard license is linked`);
    assert.equal(content.split(film.preview).length - 1, 1, `${file}: the animated preview appears once`);
    assert.ok(!content.includes(`readme/${film.other}`), `${file}: shows its own film only`);
  }
  for (const file of githubReadmes) assert.doesNotMatch(await text(file), /promo/u, `${file}: the landing page links the screens page instead of embedding the promo`);
  assert.match(await fs.readFile(`${assetRoot}/promo-source/Pretendard-OFL.txt`, "utf8"), /SIL OPEN FONT LICENSE Version 1\.1/u);
  for (const file of npmReadmes) assert.doesNotMatch(await text(file), /promo/u, `${file}: the npm card does not embed the promo`);
  const ignore = await text(".npmignore");
  assert.ok(ignore.includes(`\n${assetRoot}/*\n`), "the README asset folder is excluded by default");
  for (const name of [...Object.keys(promoPins), "promo-source"]) {
    assert.ok(!ignore.includes(`!${assetRoot}/${name}`), `${name} is shown by the GitHub pages only, so .npmignore must not re-include it`);
  }
});
