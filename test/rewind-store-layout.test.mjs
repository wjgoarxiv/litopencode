import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildStore } from "../test-support/rewind-store.mjs";
import { collect, openSqlite, renderBrief } from "../skills/lit-adhd/scripts/rewind.mjs";

// A suite run inside a herdr pane must not count the real panes as lanes.
delete process.env.HERDR_ENV;

const NOW = Date.parse("2026-12-21T12:00:00Z");

async function repo(run) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-layout-")));
  try {
    execFileSync("git", ["-C", dir, "init", "-q", "-b", "main"], { stdio: "ignore" });
    await run(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function store(dir, tables) {
  const { DatabaseSync } = await import("node:sqlite");
  const file = path.join(dir, "store.db");
  const db = new DatabaseSync(file);
  for (const sql of tables) db.exec(sql);
  db.close();
  return file;
}

// The rewind error users saw: a store without the `session` table (another OpenCode layout, or an empty file).
for (const [name, tables] of [
  ["a store that holds only session_v2", ["CREATE TABLE session_v2 (id TEXT PRIMARY KEY, directory TEXT, title TEXT)"]],
  ["an empty store", []],
]) {
  test(`${name} falls back instead of failing with no such table`, async () => {
    await repo(async (dir) => {
      const file = await store(dir, tables);
      const opened = await openSqlite(file);
      assert.match(opened.error ?? "", /another layout|could not/u);
      const report = await collect({ root: dir, db: file, storage: path.join(dir, "no-storage"), now: NOW });
      assert.equal(report.source.store, "none");
      assert.doesNotMatch(report.source.note ?? "", /no such table/u);
      assert.ok(renderBrief(report).length > 0, "a card is still drawn");
    });
  });
}

test("a store with the expected tables is read as before", async () => {
  await repo(async (dir) => {
    const file = path.join(dir, "store.db");
    buildStore(file, { sessions: [{ id: "ses_a", directory: dir, title: "Port the exporter", created: NOW - 60_000, updated: NOW - 30_000, messages: [{ role: "user", parts: [{ type: "text", text: "port it", role: "user" }] }] }] });
    const report = await collect({ root: dir, db: file, now: NOW });
    assert.equal(report.source.store, "sqlite");
    assert.equal(report.source.note, undefined);
    assert.equal(report.groups[0]?.sessions?.length, 1);
  });
});
