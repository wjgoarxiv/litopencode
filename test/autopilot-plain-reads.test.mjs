// B-GUARD-FULL Part 1: docker listing forms, ps process listing, and find -newer* date forms are
// treated as plain reads and allowed by the shell guard without parking or holding.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { classifyShellCommand } from "../src/autopilot-shell.ts";

function project(grants = ["read", "write", "execute"]) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-plain-reads-")));
  fs.mkdirSync(path.join(root, "src"));
  fs.writeFileSync(path.join(root, "src", "a.mjs"), "export {};\n");
  const ctx = (extra = {}) => ({
    cwd: root,
    projectRoot: root,
    grants: grants.map((action) => ({ action, root })),
    doneCheck: "node check.mjs",
    ...extra
  });
  return { root, ctx, cleanup: () => { fs.rmSync(root, { recursive: true, force: true }); } };
}

test("docker: ps and images listing flags are allowed as plain reads", () => {
  const p = project();
  try {
    for (const command of [
      "docker ps",
      "docker ps -a",
      "docker ps --all",
      "docker ps -q",
      "docker ps --quiet",
      "docker ps --no-trunc",
      "docker ps -a --no-trunc",
      "docker ps --format '{{.Names}}'",
      "docker ps --format '{{.ID}} {{.Status}}'",
      "docker ps --filter name=bench",
      "docker ps --filter name=bench --no-trunc",
      "docker ps -a --filter status=running --format '{{.Names}}'",
      "docker ps -n 5",
      "docker images",
      "docker images -a",
      "docker images -q",
      "docker images --digests",
      "docker images --filter dangling=true",
      "docker images --format '{{.Repository}}:{{.Tag}}'",
    ]) {
      assert.equal(classifyShellCommand(command, p.ctx()).kind, "allow", command);
    }
  } finally {
    p.cleanup();
  }
});

test("docker: non-listing verbs and unexpected operands are not allowed", () => {
  const p = project();
  try {
    for (const command of [
      "docker run alpine",
      "docker run -it alpine sh",
      "docker rm bench",
      "docker exec bench sh",
      "docker logs bench",
      "docker inspect bench",
      "docker system prune",
      "docker pull alpine",
      "docker build .",
      "docker stop bench",
      "docker ps bench",
    ]) {
      assert.notEqual(classifyShellCommand(command, p.ctx()).kind, "allow", command);
    }
  } finally {
    p.cleanup();
  }
});

test("ps: standard listing forms are allowed as plain reads", () => {
  const p = project();
  try {
    for (const command of [
      "ps aux",
      "ps ax",
      "ps ux",
      "ps -a",
      "ps -A",
      "ps -ax",
      "ps -p 123",
      "ps -p 123,456",
      "ps -o pid,command",
      "ps aux -o pid,command",
      "ps ax -o pid,%cpu,command",
    ]) {
      assert.equal(classifyShellCommand(command, p.ctx()).kind, "allow", command);
    }
  } finally {
    p.cleanup();
  }
});

test("ps: forms that expose environment variables are refused", () => {
  const p = project();
  try {
    for (const command of [
      "ps auxe",
      "ps -e",
      "ps -E",
      "ps eww",
      "ps -o pid -e",
      "ps aux -e",
    ]) {
      assert.notEqual(classifyShellCommand(command, p.ctx()).kind, "allow", command);
    }
  } finally {
    p.cleanup();
  }
});

test("ps: piped into a read-only filter is allowed", () => {
  const p = project();
  try {
    assert.equal(classifyShellCommand("ps aux | grep -c '[h]arbor'", p.ctx()).kind, "allow");
    assert.equal(classifyShellCommand("ps aux | grep opencode", p.ctx()).kind, "allow");
    assert.equal(classifyShellCommand("ps ax | wc -l", p.ctx()).kind, "allow");
  } finally {
    p.cleanup();
  }
});

test("find: -newer*t date forms and -newer*[aBcm] file forms are allowed", () => {
  const p = project();
  try {
    for (const command of [
      "find . -newermt 2026-12-13",
      "find . -newermt 2026-12-13 -name '*.mjs'",
      "find src -newermt 2026-01-01 -type f",
      "find . -newerat 2026-12-01 -type f",
      "find . -newermm src/a.mjs",
      "find . -neweram src/a.mjs -type f",
    ]) {
      assert.equal(classifyShellCommand(command, p.ctx()).kind, "allow", command);
    }
  } finally {
    p.cleanup();
  }
});

test("find: -newer forms with shell expansions or destructive flags are not allowed", () => {
  const p = project();
  try {
    for (const command of [
      "find . -newermt $(date +%Y-%m-%d)",
      "find . -newermt `date`",
      "find . -newermt 2026-12-13 -delete",
      "find . -newermt 2026-12-13 -exec rm {} \\;",
    ]) {
      assert.notEqual(classifyShellCommand(command, p.ctx()).kind, "allow", command);
    }
  } finally {
    p.cleanup();
  }
});
