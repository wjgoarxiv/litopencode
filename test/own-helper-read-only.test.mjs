// 9.136: a skill helper joins the start-work guard's own-helper table only when it is proven read-only here.
// The proof is two-sided: the source calls no write, network or process API beyond the named, fixed ones,
// and a real run leaves its working folder and its own skill folder byte-identical.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { classifyShellCommand } from "../src/autopilot-shell.ts";

const skillsDir = path.resolve("skills");

const writeApis = /\b(?:writeFile|writeFileSync|appendFile|appendFileSync|mkdir|mkdirSync|mkdtemp|mkdtempSync|rename|renameSync|unlink|unlinkSync|rm|rmSync|rmdir|rmdirSync|copyFile|copyFileSync|cp|cpSync|createWriteStream|truncate|truncateSync|symlink|symlinkSync|link|linkSync|chmod|chmodSync|utimes|utimesSync|open|openSync)\s*\(/u;
const networkApis = /node:(?:net|http|https|http2|dns|tls|dgram|worker_threads|vm|cluster)|\bfetch\s*\(|\bWebSocket\b|\bXMLHttpRequest\b/u;
const processApis = /\b(?:exec|execSync|execFile|execFileSync|spawn|fork)\s*\(/u;

const proven = [
  {
    skill: "ultra-brainstorm",
    script: "estimate.mjs",
    spawns: [],
    run: (cwd) => [
      { args: ["100"], input: "" },
      { args: ["100", "--json"], input: "" },
      { args: ["--answer"], input: "300명 (Recommended)\n" }
    ]
  },
  {
    skill: "lit-humanizer",
    script: "detect.mjs",
    spawns: ["python3 extractor next to the script", "pdftotext on the named file, text to stdout"],
    run: (cwd) => [
      { args: ["--json", path.join(cwd, "sample.md")], input: "" },
      { args: ["--json", "-"], input: "이것은 예시 문장입니다. 가장 중요한 점은 결과입니다.\n" }
    ]
  }
];

function sourceOf(skill, script) {
  return fs.readFileSync(path.join(skillsDir, skill, "scripts", script), "utf8");
}

function snapshot(folder) {
  const rows = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else {
        const stat = fs.statSync(full);
        rows.push(`${path.relative(folder, full)} ${stat.size} ${stat.mtimeMs} ${createHash("sha256").update(fs.readFileSync(full)).digest("hex")}`);
      }
    }
  };
  walk(folder);
  return rows;
}

for (const { skill, script, spawns, run } of proven) {
  test(`9.136: ${skill}/${script} source calls no write or network API`, () => {
    const source = sourceOf(skill, script);
    assert.doesNotMatch(source, writeApis);
    assert.doesNotMatch(source, networkApis);
    assert.doesNotMatch(source, processApis);
    const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/gu)].map((match) => match[1]);
    assert.ok(imports.every((name) => ["node:fs", "node:path", "node:url", "node:child_process", "./core.mjs"].includes(name)), imports.join(", "));
    assert.equal(source.includes("node:child_process"), spawns.length > 0, "child_process only where a fixed extractor is named");
    const spawnCalls = [...source.matchAll(/spawnSync\(([^,]+),/gu)].map((match) => match[1].trim());
    assert.equal(spawnCalls.length, spawns.length, `fixed spawns: ${spawns.join("; ")}`);
    for (const call of spawnCalls) assert.match(call, /^(?:process\.platform === 'win32' \? 'python' : 'python3'|'pdftotext')$/u, call);
  });

  test(`9.136: ${skill}/${script} leaves its folder and the working folder byte-identical`, () => {
    const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-readonly-")));
    try {
      fs.writeFileSync(path.join(work, "sample.md"), "가장 중요한 점은 결과가 아니라 과정입니다.\n");
      const skillFolder = path.join(skillsDir, skill);
      const before = { work: snapshot(work), skill: snapshot(skillFolder) };
      for (const { args, input } of run(work)) {
        const result = spawnSync(process.execPath, [path.join(skillFolder, "scripts", script), ...args], { cwd: work, input, encoding: "utf8" });
        assert.ok(result.status === 0 || result.status === 1, `${args.join(" ")} exited ${result.status}: ${result.stderr}`);
      }
      assert.deepEqual(snapshot(work), before.work);
      assert.deepEqual(snapshot(skillFolder), before.skill);
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  });
}

test("9.136: lit-humanizer/core.mjs, which detect.mjs imports, calls no write, network or process API and imports only fs and path", () => {
  const source = sourceOf("lit-humanizer", "core.mjs");
  assert.doesNotMatch(source, writeApis);
  assert.doesNotMatch(source, networkApis);
  assert.doesNotMatch(source, /(?<![.\w])(?:exec|execSync|execFile|execFileSync|spawn|fork)\s*\(/u, "a regex .exec( call is not a process call");
  const imports = [...source.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/gu)].map((match) => match[1]);
  assert.ok(imports.every((name) => ["node:fs", "node:path", "fs", "path"].includes(name)), imports.join(", "));
});

test("9.136: the python extractor detect.mjs starts only reads one archive and prints text", () => {
  const source = fs.readFileSync(path.join(skillsDir, "lit-humanizer", "scripts", "extract_office_text.py"), "utf8");
  assert.doesNotMatch(source, /\bopen\s*\(|write_text|write_bytes|\bsubprocess\b|\bsocket\b|\bshutil\b|\bos\.|\.extract\(|\.extractall\(|ZipFile\([^)]*['"][wa]['"]/u);
  assert.match(source, /zipfile/u);
});

test("9.136: the guard runs the proven read-only helpers from the installed skills folder and parks the rest", () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-helper-project-")));
  const outside = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-helper-outside-")));
  const configHome = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-helper-config-")));
  const previousConfig = process.env.XDG_CONFIG_HOME;
  const previousDir = process.env.OPENCODE_CONFIG_DIR;
  process.env.XDG_CONFIG_HOME = configHome;
  delete process.env.OPENCODE_CONFIG_DIR;
  const skills = path.join(configHome, "opencode", "skills");
  const plant = (base, id, file) => {
    fs.mkdirSync(path.join(base, id, "scripts"), { recursive: true });
    fs.writeFileSync(path.join(base, id, "scripts", file), "process.exit(0);\n");
    return path.join(base, id, "scripts", file);
  };
  const ctx = { cwd: root, projectRoot: root, grants: ["read", "write", "execute"].map((action) => ({ action, root })), doneCheck: "node check.mjs" };
  try {
    for (const { skill, script } of proven) {
      const installed = plant(skills, skill, script);
      assert.equal(classifyShellCommand(`node ${installed} 100`, ctx).kind, "allow", installed);
      const copy = plant(path.join(outside, "skills"), skill, script);
      assert.notEqual(classifyShellCommand(`node ${copy} 100`, ctx).kind, "allow", `a copy elsewhere: ${copy}`);
    }
    const detect = plant(skills, "lit-humanizer", "detect.mjs");
    assert.notEqual(classifyShellCommand(`node ${detect} --rules ${path.join(outside, "rules.json")} x.md`, ctx).kind, "allow", "an argument outside the grants still faces them");
    for (const [skill, script] of [["browser-drive", "capability-probe.mjs"], ["lit-humanizer", "guard-scan.mjs"], ["lit-humanizer", "test-fixtures.mjs"]]) {
      const installed = plant(skills, skill, script);
      assert.notEqual(classifyShellCommand(`node ${installed}`, ctx).kind, "allow", `${skill}/${script} stays an ordinary script`);
    }
  } finally {
    if (previousConfig === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previousConfig;
    if (previousDir !== undefined) process.env.OPENCODE_CONFIG_DIR = previousDir;
    for (const dir of [root, outside, configHome]) fs.rmSync(dir, { recursive: true, force: true });
  }
});
