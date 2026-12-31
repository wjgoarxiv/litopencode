#!/usr/bin/env node
// Stands in for the `tern` program in the installer tests: `plugin dir|install|remove` on FAKE_TERN_DIR, with Tern's own
// refusals. Every call is a line in FAKE_TERN_LOG. FAKE_TERN_FAIL=<verb> makes that verb fail.
import fs from "node:fs";
import path from "node:path";

const [group, verb, ...rest] = process.argv.slice(2);
const { FAKE_TERN_DIR: plugins, FAKE_TERN_LOG: log, FAKE_TERN_FAIL: broken } = process.env;
fs.appendFileSync(log, `${[group, verb, ...rest].join(" ")}\n`);

function refuse(words) {
  process.stderr.write(`tern plugin: ${words}\n`);
  process.exit(1);
}

if (group !== "plugin" || broken === verb) refuse(`${verb} does not work`);
if (verb === "dir") {
  process.stdout.write(`${JSON.stringify({ dir: plugins })}\n`);
} else if (verb === "install") {
  const [source] = rest;
  const id = /^id = "(.+)"$/mu.exec(fs.readFileSync(path.join(source, "plugin.toml"), "utf8"))[1];
  const target = path.join(plugins, id);
  if (fs.existsSync(`${target}.path`)) refuse(`${id} is linked; use unlink first`);
  if (fs.existsSync(target) && !rest.includes("--force")) refuse(`${id} is already installed; --force replaces it`);
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(source, target, { recursive: true });
} else if (verb === "remove") {
  fs.rmSync(path.join(plugins, rest[0]), { recursive: true });
} else {
  refuse("takes other arguments");
}
