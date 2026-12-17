import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { managedSkillDiscoveryDescription } from "../src/cli/managed-skill-assets.ts";
import {
  defaultAgentIds,
  litOpenCodeAgents,
  litOpenCodeSpecialistAgents,
  recommendedAgentIds,
  registerLitOpenCodeAgents
} from "../src/agents.ts";
import { litTool, litworkTool, reviewWorkTool, startWorkTool } from "../src/tools.ts";
import { defaultGlobalConfigFile, mergeConfigs } from "../src/config.ts";
import { litRouteReferencePath } from "../src/activation-prompt-utils.ts";
import { planLitAgents } from "../src/v2/agents.ts";
import { diagnoseModelRoutes } from "../src/model-route-policy.ts";
import { withNamedReferences } from "../test-support/named-references.mjs";

const guardedTokens = [
  ["o", "mo"].join(""),
  ["lazy", "codex"].join(""),
  ["oh-my-open", "agent"].join(""),
  ["oh-my-open", "code"].join(""),
  ["sisyphus", "labs"].join(""),
  ["lazy", "claude"].join(""),
  ["code-yeong", "yu"].join(""),
  ["u", "lw"].join(""),
  ["ultra", "work"].join(""),
  ["ultra", "goal"].join("")
];
const guardedPattern = new RegExp(guardedTokens.map((token) => "\\b" + token + "\\b").join("|"), "i");

function flattenText(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(flattenText).join("\n");
  if (value && typeof value === "object") return Object.values(value).map(flattenText).join("\n");
  return "";
}

function promptLines(prompt) {
  return prompt.split("\n").map((line) => line.trim()).filter(Boolean);
}

function assertPromptContainsAll(prompt, snippets, label) {
  for (const snippet of snippets) {
    assert.match(prompt, new RegExp(snippet, "i"), `${label} should mention ${snippet}`);
  }
}

test("LitOpenCode exposes plan, implement, and loop primary default agents plus recommended role aliases", () => {
  assert.deepEqual(defaultAgentIds, ["lit-loop", "lit-plan", "lit-implement"]);
  assert.deepEqual(recommendedAgentIds, [
    "lit-loop",
    "lit-plan",
    "lit-implement",
    "lit-architect",
    "lit-forge",
    "lit-oracle",
    "lit-prover",
    "lit-sentinel",
    "lit-librarian"
  ]);

  const defaults = litOpenCodeAgents.filter((agent) => agent.defaultRole);
  assert.deepEqual(
    defaults.map((agent) => agent.id),
    defaultAgentIds
  );
  for (const agent of defaults) {
    assert.equal(agent.recommended, true, `${agent.id} should be recommended`);
    assert.match(agent.summary, /recommended/i, `${agent.id} should document the recommendation`);
    assert.equal(agent.mode, "primary", `${agent.id} should be a primary OpenCode agent`);
  }

  const recommendedRoles = litOpenCodeAgents.filter((agent) => agent.tier === "role");
  assert.deepEqual(
    recommendedRoles.map((agent) => agent.id),
    ["lit-architect", "lit-forge", "lit-oracle", "lit-prover", "lit-sentinel", "lit-librarian"]
  );
  assert.equal(recommendedRoles.every((agent) => agent.recommended), true);
  assert.equal(recommendedRoles.every((agent) => agent.mode === "subagent"), true);
});

test("LitOpenCode includes every upstream specialist as a brand-clean adapted entry", () => {
  assert.deepEqual(
    litOpenCodeSpecialistAgents.filter((agent) => agent.tier === "specialist").map((agent) => agent.id),
    [
      "lit-explorer",
      "lit-archive-researcher",
      "lit-verdict-oracle",
      "lit-strategy-planner",
      "lit-forge-worker",
      "lit-systems-architect",
      "lit-critical-reviewer",
      "lit-context-cartographer",
      "lit-persistence-runner",
      "lit-ideator",
      "lit-korean-prose-editor",
      "lit-korean-style-analyzer",
      "lit-meaning-preservation-auditor",
      "lit-native-flow-reviewer",
      "lit-polish-orchestrator"
    ]
  );
  assert.equal(litOpenCodeSpecialistAgents.filter((agent) => agent.tier === "specialist").every((agent) => !agent.recommended), true);
});

test("agent ids are unique and every registry entry is safe structured data", () => {
  const ids = litOpenCodeAgents.map((agent) => agent.id);
  assert.equal(new Set(ids).size, ids.length);

  for (const agent of litOpenCodeAgents) {
    assert.equal(typeof agent.id, "string");
    assert.equal(typeof agent.name, "string");
    assert.equal(typeof agent.summary, "string");
    assert.equal(Array.isArray(agent.tools), true);
    assert.equal(Object.isFrozen(agent.tools), true);
    assert.ok(promptLines(agent.prompt).length >= 5, `${agent.id} should expose a deep static prompt`);
    assert.ok(agent.prompt.length >= 320, `${agent.id} prompt should carry role, evidence, and stop guidance`);
    assert.equal(guardedPattern.test(flattenText(agent)), false, `${agent.id} should be brand-clean`);
  }
});

test("agent registry can be merged into an OpenCode config object", () => {
  const config = {
    agent: {
      existing: {
        description: "keep me"
      }
    }
  };

  registerLitOpenCodeAgents(config);

  assert.equal(config.agent.existing.description, "keep me");
  assert.equal(config.default_agent, "lit-loop");
  assert.equal(config.agent.build.hidden, true);
  assert.equal(config.agent.plan.hidden, true);
  assert.equal(config.agent["lit-plan"].description.includes("LitOpenCode"), true);
  assert.equal(config.agent["lit-plan"].color, "#FACC15");
  assert.equal(config.agent["lit-plan"].permission.edit, "deny");
  assert.equal(config.agent["lit-plan"].permission.bash, "deny");
  assert.equal(config.agent["lit-plan"].permission.task, "deny");
  assert.equal(config.agent["lit-plan"].tools.task, false);
  assert.match(config.agent["lit-plan"].prompt, /must not implement/i);
  assert.match(config.agent["lit-plan"].prompt, /explicit user confirmation/i);
  assert.match(config.agent["lit-plan"].prompt, /start-work/);
  assert.match(config.agent["lit-plan"].prompt, /lit-implement/);
  assert.match(config.agent["lit-plan"].prompt, /do not call the start-work tool from lit-plan/i);
  assert.match(config.agent["lit-plan"].prompt, /run \/start-work/i);
  assert.match(config.agent["lit-plan"].prompt, /review-work/);
  assert.equal(config.agent["lit-implement"].mode, "all");
  assert.equal(config.agent["lit-implement"].color, "#FB923C");
  assert.match(config.agent["lit-implement"].prompt, /approved plan/i);
  assert.match(config.agent["lit-implement"].prompt, /do not redesign/i);
  assert.match(config.agent["lit-implement"].prompt, /review-work/i);
  assert.equal(config.agent["lit-loop"].mode, "all");
  assert.equal(config.agent["lit-loop"].color, "#FF5A1F");
  assert.match(withNamedReferences(config.agent["lit-loop"].prompt), /subagents/i);
  assert.match(withNamedReferences(config.agent["lit-loop"].prompt), /exist at all/i);
  assert.match(config.agent["lit-plan"].prompt, /exist at all/i);
  assert.match(config.agent["lit-implement"].prompt, /exist at all/i);
  assert.match(config.agent["lit-critical-reviewer"].prompt, /need to exist|already cover/i);
  assert.equal(config.agent["lit-architect"].mode, "subagent");
  assert.equal("hidden" in config.agent["lit-architect"], false);
  assert.equal(config.agent["lit-forge-worker"].mode, "subagent");
  assert.equal("hidden" in config.agent["lit-forge-worker"], false);
  assert.equal(guardedPattern.test(flattenText(config.agent)), false);
});

test("bounded lit mode overrides durable loop defaults and tool guidance", () => {
  const loop = litOpenCodeAgents.find((agent) => agent.id === "lit-loop");
  assert.ok(loop);
  assert.match(loop.prompt, /A small self-contained task: make the smallest complete change/i);
  assert.doesNotMatch(withNamedReferences(loop.prompt), /lit-task-mode/i, "no prompt names a marker the plugin no longer injects");
  assert.match(withNamedReferences(loop.prompt), /Do not call the task, lit, litwork, start-work, or review-work tools/i);
  assert.match(withNamedReferences(loop.prompt), /Do not preload the workflow skills or agent roster/i);
  assert.match(withNamedReferences(loop.prompt), /consult at most one narrowly relevant skill only if inspection reveals a specific gap/i);
  assert.match(withNamedReferences(loop.prompt), /only for a task that inherently spans multiple turns|when the user explicitly asks/i);

  assert.match(litTool.description, /bare lit activation is automatic/i);
  assert.doesNotMatch(litTool.description, /bounded direct work/i);
  assert.match(litworkTool.description, /only when the user asks for persistent tracking/i);
  assert.match(startWorkTool.description, /only through explicit/i);
  assert.match(reviewWorkTool.description, /only when the user explicitly requests/i);
});

test("lit-loop loads the matching skill before it inspects the workspace", () => {
  const loop = litOpenCodeAgents.find((agent) => agent.id === "lit-loop");
  assert.ok(loop);
  assert.doesNotMatch(loop.prompt, /Do not load skill documentation before inspecting/i);
  const skillFirst = loop.prompt.search(/load that skill with the skill tool first/i);
  const thenInspect = loop.prompt.search(/then inspect the workspace/i);
  assert.ok(skillFirst >= 0, "lit-loop prompt must tell the model to load the matching skill first");
  assert.ok(thenInspect > skillFirst, "workspace inspection must come after the skill load");
  assert.match(loop.prompt, /Plain questions[^.]*need no skill/i);
});

test("agent registry ships the Astra lead/review routes and ordinary Luna helper routes", () => {
  const config = {};
  const defaults = defaultGlobalConfigFile();

  registerLitOpenCodeAgents(config);

  for (const agent of litOpenCodeAgents) {
    const category = agent.id === "lit-loop" ? "planning" : defaults.agents[agent.id].category;
    const expected = category === "planning" || category === "review"
      ? { model: "openai/gpt-6.3-astra", variant: "xhigh" }
      : { model: "openai/gpt-6-luna", variant: agent.id === "lit-ideator" ? "none" : "max" };
    assert.equal(config.agent[agent.id].model, expected.model, `${agent.id} should use its shipped model default`);
    assert.equal(config.agent[agent.id].variant, expected.variant, `${agent.id} should use its shipped effort default`);
    if (expected.model === "openai/gpt-6.3-astra") assert.equal(config.agent[agent.id].reasoningEffort, "xhigh");
  }
});

test("agent registry applies LitOpenCode model routing overrides", () => {
  const config = {};
  const litConfig = mergeConfigs(defaultGlobalConfigFile(), {
    categories: {
      execution: {
        provider: "openai",
        model: "gpt-lit-loop",
        reasoningEffort: "high",
        textVerbosity: "medium"
      }
    },
    agents: {
      "lit-loop": {
        temperature: 0.2,
        maxTokens: 4096,
        promptAppend: "Use the local litopencode.json routing policy.",
        tools: { bash: false },
        permission: { bash: "ask" }
      }
    }
  });

  registerLitOpenCodeAgents(config, litConfig);

  assert.equal(config.agent["lit-loop"].model, "openai/gpt-lit-loop");
  assert.equal("provider" in config.agent["lit-loop"], false);
  assert.equal(config.agent["lit-loop"].reasoningEffort, "high");
  assert.equal(config.agent["lit-loop"].textVerbosity, "medium");
  assert.equal(config.agent["lit-loop"].temperature, 0.2);
  assert.equal(config.agent["lit-loop"].maxTokens, 4096);
  assert.equal(config.agent["lit-loop"].tools.bash, false);
  assert.equal(config.agent["lit-loop"].permission.bash, "ask");
  assert.match(config.agent["lit-loop"].prompt, /local litopencode\.json routing policy/);
});

test("agent registry rejects a Luna route OpenCode cannot run, without silent fallback", () => {
  // Given: explicit unsafe agent routes that ordinary config loading must not rewrite.
  const unsafeRoutes = [
    { model: "gpt-5.6-luna", variant: "high", reasoningEffort: "low" },
    { model: "gpt-5.6-luna", variant: "minimal" }
  ];

  for (const route of unsafeRoutes) {
    const litConfig = mergeConfigs(defaultGlobalConfigFile(), {
      agents: { "lit-loop": { provider: "openai", ...route } }
    });

    // When/Then: registration fails with the unsafe model named instead of substituting a default.
    assert.throws(
      () => registerLitOpenCodeAgents({}, litConfig),
      /unsafe.*lit-loop.*gpt-5\.6-luna/i
    );
  }
});

test("Luna diagnostics inspect both explicit effort fields, accept every host effort and reject conflicts", () => {
  const diagnostics = diagnoseModelRoutes({
    "minimal-variant": {
      provider: "openai",
      model: "gpt-5.6-luna",
      variant: "minimal",
      reasoningEffort: "high"
    },
    "minimal-reasoning": {
      provider: "openai",
      model: "gpt-5.6-luna",
      variant: "high",
      reasoningEffort: "minimal"
    },
    "safe-conflict": {
      provider: "openai",
      model: "gpt-5.6-luna",
      variant: "high",
      reasoningEffort: "xhigh"
    },
    "valid-none": { provider: "openai", model: "gpt-5.6-luna", variant: "none" },
    "valid-low": { provider: "openai", model: "gpt-5.6-luna", variant: "low" },
    "valid-xhigh": { provider: "openai", model: "gpt-5.6-luna", reasoningEffort: "xhigh" }
  });

  assert.deepEqual(diagnostics, [
    {
      agentId: "minimal-variant",
      code: "model_effort_unsupported",
      model: "openai/gpt-5.6-luna",
      effort: "variant=minimal, reasoningEffort=high"
    },
    {
      agentId: "minimal-variant",
      code: "model_effort_conflict",
      model: "openai/gpt-5.6-luna",
      effort: "variant=minimal, reasoningEffort=high"
    },
    {
      agentId: "minimal-reasoning",
      code: "model_effort_unsupported",
      model: "openai/gpt-5.6-luna",
      effort: "variant=high, reasoningEffort=minimal"
    },
    {
      agentId: "minimal-reasoning",
      code: "model_effort_conflict",
      model: "openai/gpt-5.6-luna",
      effort: "variant=high, reasoningEffort=minimal"
    },
    {
      agentId: "safe-conflict",
      code: "model_effort_conflict",
      model: "openai/gpt-5.6-luna",
      effort: "variant=high, reasoningEffort=xhigh"
    }
  ]);
});

test("lit-plan route overrides cannot weaken planning-only edit and bash guards", () => {
  const config = {};
  const litConfig = mergeConfigs(defaultGlobalConfigFile(), {
    agents: {
      "lit-plan": {
        tools: { edit: true, bash: true },
        permission: { edit: "allow", bash: "allow" }
      }
    }
  });

  registerLitOpenCodeAgents(config, litConfig);

  assert.equal(config.agent["lit-plan"].permission.edit, "deny");
  assert.equal(config.agent["lit-plan"].permission.bash, "deny");
  assert.equal(config.agent["lit-plan"].tools.write, false);
  assert.equal(config.agent["lit-plan"].tools.edit, false);
  assert.equal(config.agent["lit-plan"].tools.bash, false);
  assert.equal(config.agent["lit-plan"].tools.task, false);
  assert.equal(config.agent["lit-plan"].permission.task, "deny");
});

test("the lit route's own reference folder is readable without a question, and the user's rules still win", () => {
  const folder = path.join(path.dirname(litRouteReferencePath), "*");
  const registered = (permission) => {
    const config = permission === undefined ? {} : { permission };
    registerLitOpenCodeAgents(config, defaultGlobalConfigFile());
    return config.permission;
  };
  assert.deepEqual(registered(undefined), { external_directory: { [folder]: "allow" } });
  // The host takes the last matching rule, so ours has to come before every rule the user wrote.
  assert.deepEqual(Object.keys(registered({ "*": "deny" })), ["external_directory", "*"]);
  assert.deepEqual(Object.entries(registered({ external_directory: { "*": "deny" } }).external_directory), [[folder, "allow"], ["*", "deny"]]);
  for (const own of ["ask", "deny", { external_directory: "deny" }]) assert.deepEqual(registered(own), own);
  const rules = planLitAgents(defaultGlobalConfigFile()).agents.get("lit-loop").permissions;
  assert.ok(rules.some((rule) => rule.action === "external_directory" && rule.resource === folder && rule.effect === "allow"));
});

test("YOLO permission mode allows execution surfaces while preserving lit-plan deny guards", () => {
  const config = {
    permission: {
      bash: "ask"
    }
  };
  const litConfig = mergeConfigs(defaultGlobalConfigFile(), {
    permissionMode: "yolo"
  });

  registerLitOpenCodeAgents(config, litConfig);

  assert.deepEqual(config.permission, {
    bash: "allow",
    edit: "allow",
    webfetch: "allow",
    external_directory: "allow"
  });
  assert.equal("task" in config.permission, false);
  assert.equal(config.agent["lit-loop"].permission.task, "allow");
  assert.equal(config.agent["lit-implement"].permission.task, "allow");
  assert.equal(config.agent["lit-loop"].permission.bash, "allow");
  assert.equal(config.agent["lit-loop"].permission.edit, "allow");
  assert.equal(config.agent["lit-implement"].permission.bash, "allow");
  assert.equal(config.agent["lit-implement"].permission.edit, "allow");
  assert.equal(config.agent["lit-plan"].permission.edit, "deny");
  assert.equal(config.agent["lit-plan"].permission.bash, "deny");
  assert.equal(config.agent["lit-plan"].tools.write, false);
  assert.equal(config.agent["lit-plan"].tools.edit, false);
  assert.equal(config.agent["lit-plan"].tools.bash, false);
  assert.equal(config.agent["lit-plan"].tools.task, false);
  assert.equal(config.agent["lit-plan"].permission.task, "deny");
});

test("balanced permission mode allows automation while asking for dangerous bash patterns", () => {
  const config = {
    permission: {
      bash: "ask",
      read: "ask"
    }
  };
  const litConfig = mergeConfigs(defaultGlobalConfigFile(), {
    permissionMode: "balanced"
  });

  registerLitOpenCodeAgents(config, litConfig);

  assert.deepEqual(config.permission.bash, {
    "*": "allow",
    "rm -rf": "ask",
    "rm -rf *": "ask",
    "rm -fr": "ask",
    "rm -fr *": "ask",
    "sudo *": "ask",
    "chmod -R *": "ask",
    "chown -R *": "ask",
    "dd *": "ask",
    "mkfs *": "ask"
  });
  assert.equal(config.permission.edit, "allow");
  assert.equal("task" in config.permission, false);
  assert.equal(config.permission.webfetch, "allow");
  assert.equal(config.permission.read, "ask");
  assert.equal(config.agent["lit-loop"].permission.task, "allow");
  assert.equal(config.agent["lit-loop"].permission.bash, "allow");
  assert.equal(config.agent["lit-implement"].permission.bash, "allow");
  assert.equal(config.agent["lit-plan"].permission.edit, "deny");
  assert.equal(config.agent["lit-plan"].permission.bash, "deny");
  assert.equal(config.agent["lit-plan"].permission.task, "deny");
  assert.equal(config.agent["lit-plan"].tools.task, false);
});

test("balanced permission mode preserves existing bash safety rules", () => {
  const config = {
    permission: {
      bash: {
        "*": "ask",
        [["git", "push *"].join(" ")]: "ask"
      }
    }
  };
  const litConfig = mergeConfigs(defaultGlobalConfigFile(), {
    permissionMode: "balanced"
  });

  registerLitOpenCodeAgents(config, litConfig);

  assert.equal(config.permission.bash["*"], "ask");
  assert.equal(config.permission.bash[["git", "push *"].join(" ")], "ask");
  assert.equal(config.permission.bash["rm -rf *"], "ask");
  assert.equal(config.permission.edit, "allow");
  assert.equal(config.agent["lit-plan"].permission.bash, "deny");
});

test("balanced permission mode never downgrades existing dangerous bash deny rules", () => {
  const config = {
    permission: {
      bash: {
        "rm -rf *": "deny",
        "sudo *": "deny"
      }
    }
  };
  const litConfig = mergeConfigs(defaultGlobalConfigFile(), {
    permissionMode: "balanced"
  });

  registerLitOpenCodeAgents(config, litConfig);

  assert.equal(config.permission.bash["rm -rf *"], "deny");
  assert.equal(config.permission.bash["sudo *"], "deny");
  assert.equal(config.permission.bash["rm -fr *"], "ask");
  assert.equal(config.permission.edit, "allow");
  assert.equal(config.agent["lit-plan"].permission.bash, "deny");
});

test("YOLO permission mode preserves an explicit top-level task policy behind the runtime guard", () => {
  const config = {
    permission: "ask"
  };
  const litConfig = mergeConfigs(defaultGlobalConfigFile(), {
    permissionMode: "yolo"
  });

  registerLitOpenCodeAgents(config, litConfig);

  assert.equal(config.permission.bash, "allow");
  assert.equal(config.permission.edit, "allow");
  assert.equal(config.permission.task, "ask");
  assert.equal(config.permission.webfetch, "allow");
  assert.equal(config.permission.read, "ask");
  assert.equal(config.permission.external_directory, "allow");
  assert.equal(config.permission.skill, "ask");
  assert.equal(config.agent["lit-plan"].permission.edit, "deny");
  assert.equal(config.agent["lit-plan"].permission.bash, "deny");
});

test("LitOpenCode agents encode reference-grade OpenCode-native workflow contracts", () => {
  const byId = new Map(litOpenCodeAgents.map((agent) => [agent.id, agent]));

  assertPromptContainsAll(byId.get("lit-plan").prompt, [
    "explore-before-ask",
    "approval gate",
    "one bounded objective",
    "explicit non-goals",
    "action, output, and verification",
    "dependencies and order",
    "DoneClaim",
    "proportionate",
    "lit-implement",
    "collect",
    "verify",
    "design",
    "adversarial",
    "synthesize",
    "dirty worktree",
    "stale state",
    "misleading success output",
    "prompt injection"
  ], "lit-plan");

  assertPromptContainsAll(byId.get("lit-implement").prompt, [
    "approved plan",
    "do not redesign",
    "verifiable slices",
    "DoneClaim",
    "independent verifier",
    "review-work"
  ], "lit-implement");

  assertPromptContainsAll(withNamedReferences(byId.get("lit-loop").prompt), [
    "delegate only independent slices",
    "DoneClaim",
    "independent verifier",
    "FullyDone",
    "cleanup receipt",
    "adversarial QA"
  ], "lit-loop");

  assertPromptContainsAll(byId.get("lit-prover").prompt, [
    "malformed input",
    "cancel/resume",
    "stale state",
    "dirty worktree",
    "misleading success output",
    "prompt injection"
  ], "lit-prover");

  assertPromptContainsAll(byId.get("lit-sentinel").prompt, [
    "goal/constraints",
    "real-surface QA",
    "code quality",
    "security",
    "context/docs/package",
    "all lanes"
  ], "lit-sentinel");

  assertPromptContainsAll(byId.get("lit-librarian").prompt, [
    "SHA-pinned",
    "official docs",
    "date awareness",
    "source-backed"
  ], "lit-librarian");
});

test("agent-roster carries the parallel-lane coordination rules and is described by the fan-out moment", async () => {
  const body = await fs.readFile(path.join("skills", "agent-roster", "SKILL.md"), "utf8");

  // lit-team was recorded as a named non-port: the donor's mechanism is thread binding through a
  // bundled state CLI, and this host exposes no thread primitive. The genuine remainder that no
  // existing surface covered lives here instead of in a skill that could never run.
  assert.match(body, /Parallel Lane Coordination/);
  assert.match(body, /depth-one/i, "the delegation model must be stated, not assumed");
  assert.match(body, /non-overlapping/i, "lanes need disjoint slices");
  for (const state of ["pending", "active", "reported", "blocked", "archived"]) {
    assert.match(body, new RegExp(`\`${state}\``), `per-lane state ${state} must be named`);
  }
  assert.match(body, /\.litopencode\/litgoal/, "lane state belongs in the existing ledger, not a second store");
  assert.match(body, /cleanup receipt/i, "the aggregate completion claim must require one per lane");
  // The donor's own anti-pattern: do not invent subagent machinery the host does not expose.
  assert.match(body, /exposes no thread primitive/i);

  // The discovery description is what makes it reachable at the moment it is needed, so it must name
  // the fan-out trigger rather than echo the skill's own name.
  const description = managedSkillDiscoveryDescription("agent-roster");
  assert.match(description, /about to be split across several lanes|fans out/i);
  assert.doesNotMatch(description, /^Trigger when the user asks for agent-roster/);
});

test("the two primary agents have no step limit; the long background specialists keep a high one", () => {
  // OpenCode stops an agent at its step limit and asks for a summary. The user watches the two
  // primary agents and can stop them, so they carry no limit; a background specialist keeps one.
  const byId = new Map(litOpenCodeAgents.map((agent) => [agent.id, agent]));
  const unlimited = ["lit-loop", "lit-implement"];
  const longRunning = ["lit-forge", "lit-persistence-runner"];
  const target = {};
  registerLitOpenCodeAgents(target, defaultGlobalConfigFile());
  for (const id of unlimited) {
    assert.equal(byId.get(id).maxSteps, undefined, `${id} declares no limit`);
    assert.equal("maxSteps" in target.agent[id], false, `${id} is registered without the field`);
    assert.equal("steps" in planLitAgents(defaultGlobalConfigFile()).agents.get(id), false, `${id} on OpenCode 2`);
  }
  for (const id of longRunning) {
    assert.ok(byId.get(id).maxSteps >= 200, `${id}: ${byId.get(id).maxSteps}`);
    assert.ok(target.agent[id].maxSteps >= 200, `${id} as registered`);
  }
  for (const agent of litOpenCodeSpecialistAgents) if (!longRunning.includes(agent.id)) assert.ok(agent.maxSteps < 200, `${agent.id} keeps its own limit`);
  assert.equal(byId.get("lit-plan").maxSteps, 12, "the planner keeps its short limit");
});
