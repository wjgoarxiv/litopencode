// The helper ladder of a typed `lit` work prompt (src/route-ladder.ts): at most one Route line (explore,
// parallel, fan-out, review; single adds none). Each helper rung must reach recall >= 0.85 and near-miss false
// positives <= 0.10 on the dev half and on the sealed held-out half of test/fixtures/route-ladder, and the
// line reaches the model through the registered chat.message hook only for a `lit` work route.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { routeLineForPrompt } from "../src/activation-routing.ts";
import { routeLadderLine, routeRung, routeRungs } from "../src/route-ladder.ts";
import { createLitOpenCodePlugin } from "../src/server.ts";

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "route-ladder");
const load = (name) => JSON.parse(readFileSync(path.join(fixtures, `${name}.json`), "utf8"));

function score(items) {
  const out = {};
  for (const rung of routeRungs.filter((r) => r !== "single")) {
    const should = items.filter((item) => item.rung === rung);
    const near = items.filter((item) => item.near_miss_of === rung);
    out[rung] = {
      recall: should.filter((item) => routeRung(item.prompt) === rung).length / should.length,
      nearMissFp: near.length === 0 ? 0 : near.filter((item) => routeRung(item.prompt) === rung).length / near.length
    };
  }
  const single = items.filter((item) => item.rung === "single");
  out.singleKept = single.filter((item) => routeRung(item.prompt) === "single").length / single.length;
  return out;
}

describe("route ladder gate", () => {
  test("the held-out half is still sealed", () => {
    const sealed = readFileSync(path.join(fixtures, "heldout.sha256"), "utf8").trim().split(/\s+/u)[0];
    assert.equal(createHash("sha256").update(readFileSync(path.join(fixtures, "heldout.json"))).digest("hex"), sealed);
  });

  for (const half of ["dev", "heldout"]) {
    test(`${half}: every helper rung reaches recall >= 0.85 with near-miss FP <= 0.10, and small prompts stay single`, () => {
      const s = score(load(half));
      for (const rung of ["explore", "parallel", "fan-out", "review"]) {
        assert.ok(s[rung].recall >= 0.85, `${half} ${rung} recall ${s[rung].recall}`);
        assert.ok(s[rung].nearMissFp <= 0.1, `${half} ${rung} near-miss FP ${s[rung].nearMissFp}`);
      }
      assert.ok(s.singleKept >= 0.9, `${half} single kept ${s.singleKept}`);
    });
  }
});

// Pre-mortem: a risky word alone must not turn a button colour or a release note into a review run.
describe("review fires on risky changes, not on risky words", () => {
  const surface = [
    "lit write the release notes for this version",
    "lit make the login button blue",
    "lit fix the typo on the password reset page",
    "lit update the deploy docs",
    "lit rename the auth folder to accounts",
    "lit 로그인 버튼 색 바꿔줘",
    "lit 배포 문서 오타 고쳐줘",
    "lit add a comment above the token check"
  ];
  const risky = [
    "lit migrate the orders table to the new schema without losing rows",
    "lit harden the session handling in auth/session.py",
    "lit fix the token expiry check so expired tokens are refused",
    "lit encrypt the stored api keys",
    "lit fix the password hashing to use a salt",
    "lit 인증 로직 보안 강화해줘",
    "lit 결제 금액 계산 버그 고쳐줘",
    "lit write the database migration that splits the users table"
  ];
  for (const prompt of surface) test(`no review: ${prompt}`, () => assert.notEqual(routeRung(prompt), "review"));
  for (const prompt of risky) test(`review: ${prompt}`, () => assert.equal(routeRung(prompt), "review"));
  test("explanation questions stay single, even about risky code", () => {
    for (const prompt of ["lit explain what the auth module does", "lit what is the migration runner for?", "lit 인증 모듈이 뭔지 설명해줘"]) {
      assert.equal(routeRung(prompt), "single", prompt);
    }
  });
});

describe("review F2 cases: real prompts land on the right rung", () => {
  const cases = [
    ["lit bump lodash in the api, web and cli packages", "parallel"],
    ["lit add a health endpoint to the orders, payments and inventory services", "parallel"],
    ["lit update the core, ui and server packages to node 22", "parallel"],
    ["lit fix the auth bypass in the comments api", "review"],
    ["lit migrate the notes table to the new schema without losing data", "review"],
    ["lit fix the security hole in the docs upload endpoint", "review"],
    ["lit 검색 api 인증 우회 고쳐줘", "review"],
    ["lit 색인 마이그레이션 해줘", "review"],
    ["lit fix the author field parsing bug", "single"],
    ["lit fix the leak where we never release the file handle", "single"],
    ["lit update the 2024 test fixtures", "single"],
    ["lit make the 404 pages link back home", "single"],
    ["lit fix the crash when every app starts", "single"],
    ["lit fix the bug where all imported modules reload twice", "single"],
    // Ordinary words in a list are not units of work.
    ["lit fix the search, sort, filter order in the toolbar", "single"],
    ["lit let users, admins, guests see the help link", "single"]
  ];
  for (const [prompt, rung] of cases) test(`${rung}: ${prompt}`, () => assert.equal(routeRung(prompt), rung));
});

describe("route line text", () => {
  test("single gets no line; every helper rung names OpenCode's own helper and says `lit` is the request", () => {
    assert.equal(routeLadderLine("single"), undefined);
    for (const rung of ["explore", "parallel", "fan-out", "review"]) {
      const line = routeLadderLine(rung);
      assert.match(line, new RegExp(`^Route: ${rung}\\.`, "u"));
      assert.match(line, /task tool/u);
      assert.match(line, /Typing `lit` is the user's request for this routing, subagents included\.$/u);
    }
    assert.match(routeLadderLine("explore"), /subagent_type explore/u);
    assert.match(routeLadderLine("parallel"), /git worktree/u);
    assert.match(routeLadderLine("fan-out"), /yes/u);
    assert.match(routeLadderLine("review"), /reviewer/u);
    assert.match(routeLadderLine("review"), /about five minutes[^.]*no exhaustive sweeps/u, "the reviewer's brief carries a limit");
  });

  test("only work routes, only typed `lit`, never the planning-only lit-plan agent", () => {
    const wide = "lit audit the whole repository for functions without docstrings";
    assert.match(routeLineForPrompt("lit-loop", wide, "build") ?? "", /^Route: explore\./u);
    assert.equal(routeLineForPrompt("lit-loop", wide, "lit-plan"), undefined);
    assert.equal(routeLineForPrompt("review-work", wide, "build"), undefined);
    assert.equal(routeLineForPrompt("lit-research", wide, "build"), undefined);
    assert.equal(routeLineForPrompt("lit-loop", "audit the whole repository for functions without docstrings", "build"), undefined);
  });
});

// The registered OpenCode 1 plugin, not the module alone.
async function withPlugin(fn) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "litopencode-route-ladder-")));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = path.join(dir, "xdg");
  const client = {
    session: { get: async ({ path: requestPath }) => ({ data: { id: requestPath.id } }), promptAsync: async () => ({ data: {} }) },
    tui: { showToast: async () => ({ data: true }) }
  };
  const hooks = await createLitOpenCodePlugin(async () => ({ status: "skipped" }))({ directory: dir, worktree: dir, client });
  let n = 0;
  const send = async (text) => {
    n += 1;
    const sessionID = `ses_ladder_${n}`;
    const output = { message: { id: `m${n}`, sessionID, role: "user" }, parts: [{ id: `p${n}`, sessionID, messageID: `m${n}`, type: "text", text }] };
    await hooks["chat.message"]({ sessionID, messageID: `m${n}`, agent: "build" }, output);
    return output.parts.slice(1).map((part) => part.text).join("\n");
  };
  try {
    await fn(send);
  } finally {
    await hooks.dispose();
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("v1 chat.message: a lit repo-wide audit gets `Route: explore.`; a plain prompt and a lit typo fix get no Route line", async () => {
  await withPlugin(async (send) => {
    assert.match(await send("lit audit the whole repository for functions without docstrings"), /^Route: explore\./mu);
    assert.doesNotMatch(await send("lit fix the typo in README"), /^Route: /mu);
    assert.doesNotMatch(await send("audit the whole repository for functions without docstrings"), /^Route: /mu);
  });
});
