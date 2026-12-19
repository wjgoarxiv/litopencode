import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createCommandActivationHook } from "../src/commands.ts";

// OpenCode 1 keeps the parts of every session in one table keyed by part id and reads them back in id order:
// a repeated id takes the part away from the new message.
async function withProject(run) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "litopencode-part-ids-")));
  try {
    await run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const request = { slug: "fix-add", approved: true, markdown: "# Fix add\n\n## TODOs\n\n- [ ] 1. Fix add — Action: a; Output: b; Verification: c\n" };

for (const [command, args, parts] of [
  ["start-work", "", 1],
  ["start-work", `save-plan ${JSON.stringify(request)}`, 1],
  ["start-work", "save-plan nonsense", 1],
  ["start-work", "resume nonsense", 1],
  ["start-work", "status", 2],
  ["wikify-query", "parser", 2],
  ["lit-loop", "fix the parser until npm test passes", 1],
  ["review-work", "", 1],
  ["lit-handoff", "auto on", 1]
]) {
  test(`/${command} ${args.slice(0, 18)}: two sessions get different part ids, stored in the order they were added`, async () => {
    await withProject(async (dir) => {
      const hook = createCommandActivationHook(dir, { autoHandoffRoute: async () => "on", knowledgeCaptureEnabled: true });
      const ids = [];
      for (const sessionID of ["ses_a", "ses_b"]) {
        const output = { parts: [] };
        await hook({ command, sessionID, arguments: args }, output);
        assert.ok(output.parts.length >= parts, `${output.parts.length} parts`);
        const own = output.parts.map((part) => part.id);
        for (const id of own) assert.match(id, new RegExp(`^prt_litopencode_${command.replaceAll("-", "_")}_[A-Za-z0-9_]+$`, "u"));
        assert.deepEqual([...own].sort(), own, "id order is the order they were added");
        ids.push(...own);
      }
      assert.equal(new Set(ids).size, ids.length, ids.join("\n"));
    });
  });
}

test("no source file gives the host a fixed part or message id", () => {
  const root = path.join(import.meta.dirname, "..", "src");
  const found = fs.readdirSync(root, { recursive: true }).filter((name) => name.endsWith(".ts")).flatMap((name) =>
    fs.readFileSync(path.join(root, name), "utf8").split("\n").map((line) => ({ at: `${name}: ${line.trim()}`, line })).filter(({ line }) => /["'`](?:prt|msg)_/u.test(line)));
  assert.ok(found.length > 5, "the sweep sees the ids");
  assert.deepEqual(found.filter(({ line }) => !/\$\{(?:idSuffix\(|sha256\(|unique\})/u.test(line)).map(({ at }) => at), []);
});
