import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { defaultGlobalConfigFile, mergeConfigs } from "../src/config.ts";
import { selectedLitConfig } from "../src/cli/model-policy.ts";
import { modelMenuRows, resolveModelRoute } from "../src/cli/model-catalog.ts";
import { litOpenCodeAgents, registerLitOpenCodeAgents, toOpenCodeAgentConfig } from "../src/agents/registry.ts";
import { diagnoseModelRoutes } from "../src/model-route-policy.ts";
import { runCli, withTempDir } from "../test-support/cli-fixture.ts";

// OpenCode 1.18.35 offers these for gpt-6-astra and gpt-6.1-sol, and 1.19.5 the same for gpt-6.2-astra and
// gpt-6.2-sol; OpenAI publishes the same list for gpt-6.3-astra; gpt-6-luna and gpt-6-sol add none.
const astraEfforts = ["low", "medium", "high", "xhigh", "max"];
const withNone = ["none", ...astraEfforts];
const leadCategories = ["planning", "review"];
const helperCategories = ["execution", "research"];

function route(provider, model, effort) {
  return { provider, model, effort };
}

test("Given the OpenAI menu, when Astra is requested, then every host-supported effort is offered", () => {
  const astra = modelMenuRows("openai").find((row) => row.model === "gpt-6-astra");
  assert.ok(astra);
  assert.equal(astra.effort, "xhigh");
  assert.deepEqual(astra.efforts, astraEfforts);
  for (const effort of astraEfforts) {
    assert.deepEqual(resolveModelRoute("openai", "gpt-6-astra", effort, "--model"), route("openai", "gpt-6-astra", effort));
  }
  assert.throws(() => resolveModelRoute("openai", "gpt-6-astra-fast", "xhigh", "--model"), /not offered|gpt-6-astra-fast/u);
});

test("Given the GPT-6 OpenAI catalog, when Sol and Luna are requested, then their effort contracts are enforced", () => {
  const sol = modelMenuRows("openai").find((row) => row.model === "gpt-6.2-sol");
  const luna = modelMenuRows("openai").find((row) => row.model === "gpt-6-luna");
  assert.ok(sol);
  assert.ok(luna);
  assert.equal(sol.effort, "xhigh");
  assert.equal(sol.hint, "coding lead (recommended alternative)");
  assert.deepEqual(sol.efforts, astraEfforts);
  assert.deepEqual(luna.efforts, withNone);
  assert.deepEqual(resolveModelRoute("openai", "gpt-6.2-sol", "max", "--model"), route("openai", "gpt-6.2-sol", "max"));
  assert.deepEqual(resolveModelRoute("openai", "gpt-6-luna", "none", "--model"), route("openai", "gpt-6-luna", "none"));
  assert.throws(() => resolveModelRoute("openai", "gpt-6.2-sol", "ultra", "--model"), /must be one of|ultra/u);
  assert.throws(() => resolveModelRoute("openai", "gpt-6.2-sol", "none", "--model"), /accepts effort|none/u);
  assert.throws(() => resolveModelRoute("openai", "gpt-6.2-sol-fast", "xhigh", "--model"), /not offered|gpt-6\.2-sol-fast/u);
});

test("Given the GPT-6.3 and GPT-6.2 rows, when the menu is read, then GPT-6.3 Astra is the xhigh lead and every row takes low to max with exact ids", () => {
  const rows = modelMenuRows("openai");
  assert.deepEqual([rows[0].model, rows[0].effort, rows[0].hint], ["gpt-6.3-astra", "xhigh", "frontier reasoning (recommended lead)"]);
  assert.deepEqual([rows[1].model, rows[1].effort], ["gpt-6.2-sol", "xhigh"]);
  for (const model of ["gpt-6.3-astra", "gpt-6.2-astra", "gpt-6.2-sol"]) {
    const row = rows.find((candidate) => candidate.model === model);
    assert.deepEqual(row?.efforts, astraEfforts, model);
    for (const effort of astraEfforts) {
      assert.deepEqual(resolveModelRoute("openai", model, effort, "--model"), route("openai", model, effort));
      assert.deepEqual(diagnoseModelRoutes({ [effort]: { provider: "openai", model, variant: effort } }), [], model + "/" + effort);
    }
    assert.throws(() => resolveModelRoute("openai", model + "-fast", "xhigh", "--model"), /not offered/u, model);
  }
  assert.throws(() => resolveModelRoute("openai", "gpt-6.3-astra", "none", "--model"), /gpt-6\.3-astra accepts effort low, medium, high, xhigh, max \(got none\)/u);
  assert.throws(() => resolveModelRoute("openai", "gpt-6.3-astra", "ultra", "--model"), /must be one of|ultra/u);
  for (const model of ["gpt-6.3-astra", "gpt-6.2-astra"]) {
    assert.deepEqual(
      diagnoseModelRoutes({ lead: { provider: "openai", model, variant: "none" } }).map((diagnostic) => diagnostic.code),
      ["astra_effort_unsupported"],
      model
    );
  }
  assert.deepEqual(
    diagnoseModelRoutes({ lead: { provider: "openai", model: "gpt-6.2-sol", variant: "none" } }).map((diagnostic) => diagnostic.code),
    ["model_effort_unsupported"]
  );
});

test("Given gpt-6.2-astra, gpt-6-astra and gpt-6.1-sol from an existing config, when requested or registered, then they stay accepted as the previous generation", () => {
  for (const model of ["gpt-6.2-astra", "gpt-6-astra", "gpt-6.1-sol"]) {
    const row = modelMenuRows("openai").find((candidate) => candidate.model === model);
    assert.ok(row, model);
    assert.match(row.hint, /previous generation/u);
    assert.deepEqual(row.efforts, astraEfforts, model);
    assert.deepEqual(resolveModelRoute("openai", model, "xhigh", "--model"), route("openai", model, "xhigh"));
  }
  assert.deepEqual(
    diagnoseModelRoutes({ lead: { provider: "openai", model: "gpt-6-astra", variant: "none" } }).map((diagnostic) => diagnostic.code),
    ["astra_effort_unsupported"]
  );
  const agent = litOpenCodeAgents.find((candidate) => candidate.id === "lit-loop");
  assert.ok(agent);
  for (const model of ["gpt-6.2-astra", "gpt-6-astra"]) {
    const projected = toOpenCodeAgentConfig(agent, { provider: "openai", model, variant: "high" });
    assert.deepEqual([projected.model, projected.variant, projected.reasoningEffort], ["openai/" + model, "high", "high"]);
  }
});

test("Given an existing gpt-6-astra route, when install runs without a model choice, then the route is kept byte for byte", async () => {
  await withTempDir(async (dir) => {
    const filePath = path.join(dir, "litopencode.json");
    const existing = {
      categories: {
        planning: { provider: "openai", model: "gpt-6-astra", variant: "xhigh", textVerbosity: "medium" },
        execution: { provider: "openai", model: "gpt-6-luna", variant: "max", textVerbosity: "medium" },
        review: { provider: "openai", model: "gpt-6-astra", variant: "xhigh", textVerbosity: "medium" },
        research: { provider: "openai", model: "gpt-6-luna", variant: "max", textVerbosity: "medium" }
      }
    };
    const before = JSON.stringify(existing, null, 2) + "\n";
    await fs.writeFile(filePath, before);
    const result = runCli(["install", "--root", dir, "--no-model-prompt"], { env: { ...process.env, NO_COLOR: "1", OPENAI_API_KEY: "test-only-sentinel" } });
    assert.equal(result.status, 0, result.stderr);
    const written = JSON.parse(await fs.readFile(filePath, "utf8"));
    assert.deepEqual(written.categories, existing.categories);
    const target = {};
    registerLitOpenCodeAgents(target, mergeConfigs(defaultGlobalConfigFile(), written));
    assert.equal(target.agent["lit-plan"].model, "openai/gpt-6-astra");
    assert.equal(target.agent["lit-plan"].reasoningEffort, "xhigh");
  });
});

test("Given gpt-6-sol from an existing config, when it is requested or diagnosed, then it stays accepted as the previous generation", () => {
  const previous = modelMenuRows("openai").find((row) => row.model === "gpt-6-sol");
  assert.ok(previous);
  assert.match(previous.hint, /previous generation/u);
  assert.notEqual(previous.hint, "coding lead (recommended alternative)");
  assert.deepEqual(previous.efforts, withNone);
  assert.deepEqual(resolveModelRoute("openai", "gpt-6-sol", "none", "--model"), route("openai", "gpt-6-sol", "none"));
  assert.throws(() => resolveModelRoute("openai", "gpt-6-sol-fast", "xhigh", "--model"), /not offered|gpt-6-sol-fast/u);
  for (const model of ["gpt-6-sol", "gpt-6.1-sol", "gpt-6.2-sol"]) {
    assert.deepEqual(diagnoseModelRoutes({ ok: { provider: "openai", model, variant: "xhigh" } }), [], model);
    assert.deepEqual(
      diagnoseModelRoutes({ bad: { provider: "openai", model, variant: "ultra" } }).map((diagnostic) => diagnostic.code),
      ["model_effort_unsupported"],
      model
    );
  }
});

test("Given a fresh OpenAI provider, when the config hook registers, then every Astra and Sol id carries native capability metadata", () => {
  const target = {};
  registerLitOpenCodeAgents(target);
  assert.equal(target.provider.openai.models["gpt-6.3-astra"].name, "GPT-6.3 Astra");
  assert.equal(target.provider.openai.models["gpt-6.2-astra"].name, "GPT-6.2 Astra");
  assert.equal(target.provider.openai.models["gpt-6.2-sol"].name, "GPT-6.2 Sol");
  assert.equal(target.provider.openai.models["gpt-6-astra"].name, "GPT-6 Astra");
  assert.equal(target.provider.openai.models["gpt-6.1-sol"].name, "GPT-6.1 Sol");
  assert.equal(target.provider.openai.models["gpt-6-sol"].name, "GPT-6 Sol");
});

test("Given fresh config, when defaults are materialized, then lead and helper defaults stay split", () => {
  const config = defaultGlobalConfigFile();
  for (const id of leadCategories) {
    assert.deepEqual(config.categories[id], { provider: "openai", model: "gpt-6.3-astra", variant: "xhigh", textVerbosity: "medium" });
  }
  for (const id of helperCategories) {
    assert.deepEqual(config.categories[id], { provider: "openai", model: "gpt-6-luna", variant: "max", textVerbosity: "medium" });
  }
});

test("Given a lead-only install selection, when config is projected, then helpers retain their existing routes", () => {
  const existing = {
    categories: {
      execution: { provider: "xai", model: "grok-4.6", variant: "xhigh", providerOptions: { keep: true } },
      research: { provider: "openai", model: "gpt-5.6-luna", variant: "max", temperature: 0.2 }
    }
  };
  const projected = selectedLitConfig(existing, { provider: "openai", model: "gpt-6-astra", effort: "xhigh" });
  assert.equal(projected.categories.execution.provider, "xai");
  assert.equal(projected.categories.execution.model, "grok-4.6");
  assert.equal(projected.categories.execution.variant, "xhigh");
  assert.deepEqual(projected.categories.execution.providerOptions, { keep: true });
  assert.equal(projected.categories.research.model, "gpt-5.6-luna");
  assert.equal(projected.categories.research.temperature, 0.2);
  for (const id of leadCategories) {
    assert.equal(projected.categories[id].model, "gpt-6-astra");
    assert.equal(projected.categories[id].variant, "xhigh");
  }
});

test("Given explicit Astra helper selection, when config is projected, then helpers use the exact Astra effort", () => {
  const projected = selectedLitConfig(null, {
    provider: "openai",
    model: "gpt-6-astra",
    effort: "xhigh",
    helper: route("openai", "gpt-6-astra", "max")
  });
  for (const id of leadCategories) {
    assert.equal(projected.categories[id].model, "gpt-6-astra");
    assert.equal(projected.categories[id].variant, "xhigh");
  }
  for (const id of helperCategories) {
    assert.equal(projected.categories[id].model, "gpt-6-astra");
    assert.equal(projected.categories[id].variant, "max");
  }
});

test("Given fresh runtime registration, when agents are registered, then the lead is Astra and helpers remain Luna", () => {
  const target = {};
  registerLitOpenCodeAgents(target);
  assert.equal(target.default_agent, "lit-loop");
  assert.equal(target.agent["lit-loop"].model, "openai/gpt-6.3-astra");
  assert.equal(target.agent["lit-loop"].variant, "xhigh");
  assert.equal(target.agent["lit-loop"].reasoningEffort, "xhigh");
  for (const id of ["lit-implement", "lit-forge", "lit-librarian", "lit-explorer"]) {
    assert.equal(target.agent[id].model, "openai/gpt-6-luna", id);
    assert.equal(target.agent[id].variant, "max", id);
  }
});

test("Given each Astra effort, when the native agent projection runs, then reasoningEffort carries the exact value", () => {
  const agent = litOpenCodeAgents.find((candidate) => candidate.id === "lit-loop");
  assert.ok(agent);
  for (const effort of astraEfforts) {
    const projected = toOpenCodeAgentConfig(agent, {
      provider: "openai",
      model: "gpt-6-astra",
      variant: effort,
      temperature: 0.2,
      topP: 0.7
    });
    assert.equal(projected.model, "openai/gpt-6-astra");
    assert.equal(projected.variant, effort);
    assert.equal(projected.reasoningEffort, effort);
    assert.equal(projected.temperature, 0.2);
    assert.equal(projected.top_p, 0.7);
  }
});

test("Given an unsupported Astra effort or conflicting native fields, when routes are diagnosed, then registration fails closed", () => {
  assert.deepEqual(
    diagnoseModelRoutes({ unsupported: { provider: "openai", model: "gpt-6-astra", variant: "none" } }).map((diagnostic) => diagnostic.code),
    ["astra_effort_unsupported"]
  );
  assert.deepEqual(
    diagnoseModelRoutes({ conflict: { provider: "openai", model: "gpt-6-astra", variant: "high", reasoningEffort: "medium" } }).map((diagnostic) => diagnostic.code),
    ["astra_effort_conflict"]
  );
  for (const effort of astraEfforts) {
    assert.deepEqual(diagnoseModelRoutes({ [effort]: { provider: "openai", model: "gpt-6-astra", variant: effort } }), []);
  }
});

test("Given explicit old routes, when runtime registration runs, then route and special-agent overrides are preserved", () => {
  const litConfig = mergeConfigs(defaultGlobalConfigFile(), {
    agents: {
      "lit-loop": {
        provider: "openai",
        model: "gpt-5.6-luna",
        variant: "max",
        temperature: 0.2,
        topP: 0.7,
        providerOptions: { keep: true }
      }
    }
  });
  const target = {
    agent: {
      momus: { model: "openai/gpt-5.6-luna", variant: "max", temperature: 0.1, tools: { read: true } },
      "litwork-reviewer": { model: "openai/gpt-5.6-terra", variant: "high", topP: 0.6 }
    }
  };
  registerLitOpenCodeAgents(target, litConfig);
  assert.equal(target.agent["lit-loop"].model, "openai/gpt-5.6-luna");
  assert.equal(target.agent["lit-loop"].variant, "max");
  assert.equal(target.agent["lit-loop"].temperature, 0.2);
  assert.equal(target.agent["lit-loop"].top_p, 0.7);
  assert.deepEqual(target.agent["lit-loop"].providerOptions, { keep: true });
  assert.equal(target.agent.momus.model, "openai/gpt-5.6-luna");
  assert.equal(target.agent.momus.variant, "max");
  assert.equal(target.agent.momus.temperature, 0.1);
  assert.deepEqual(target.agent.momus.tools, { read: true });
  assert.equal(target.agent["litwork-reviewer"].model, "openai/gpt-5.6-terra");
  assert.equal(target.agent["litwork-reviewer"].variant, "high");
  assert.equal(target.agent["litwork-reviewer"].topP, 0.6);
});

test("Given an existing OpenAI provider, when the config hook registers, then only missing native Astra metadata is added", () => {
  const oldModel = { id: "gpt-5.6-luna", name: "Luna", custom: { keep: true } };
  const target = {
    provider: {
      openai: {
        npm: "custom-openai-provider",
        options: { baseURL: "http://localhost" },
        models: { "gpt-5.6-luna": oldModel }
      }
    }
  };
  registerLitOpenCodeAgents(target);
  assert.equal(target.provider.openai.npm, "custom-openai-provider");
  assert.deepEqual(target.provider.openai.options, { baseURL: "http://localhost" });
  assert.deepEqual(target.provider.openai.models["gpt-5.6-luna"], oldModel);
  assert.deepEqual(target.provider.openai.models["gpt-6-astra"], {
    name: "GPT-6 Astra",
    reasoning: true,
    temperature: false,
    tool_call: true
  });
});

test("Given partial Astra metadata, when the config hook registers, then only absent capability keys are filled", () => {
  const target = {
    provider: {
      openai: {
        models: {
          "gpt-6-astra": { name: "Local Astra", temperature: true, custom: { keep: true } }
        }
      }
    }
  };
  registerLitOpenCodeAgents(target);
  assert.deepEqual(target.provider.openai.models["gpt-6-astra"], {
    name: "Local Astra",
    reasoning: true,
    temperature: true,
    tool_call: true,
    custom: { keep: true }
  });
});

test("Given the installed CLI, when Astra lead and Luna helper are explicit, then the written routes stay separate", async () => {
  await withTempDir(async (dir) => {
    const result = runCli([
      "install",
      "--root",
      dir,
      "--provider",
      "openai",
      "--model",
      "gpt-6-astra",
      "--effort",
      "xhigh",
      "--subagent-model",
      "openai/gpt-5.6-luna",
      "--subagent-effort",
      "max"
    ], { env: { ...process.env, NO_COLOR: "1", OPENAI_API_KEY: "test-only-sentinel" } });
    assert.equal(result.status, 0, result.stderr);
    const written = JSON.parse(await fs.readFile(path.join(dir, "litopencode.json"), "utf8"));
    for (const id of leadCategories) assert.deepEqual(written.categories[id], { provider: "openai", model: "gpt-6-astra", variant: "xhigh", textVerbosity: "medium" });
    for (const id of helperCategories) assert.deepEqual(written.categories[id], { provider: "openai", model: "gpt-5.6-luna", variant: "max", textVerbosity: "medium" });
  });
});
