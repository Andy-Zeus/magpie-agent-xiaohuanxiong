// magpie 的 agent 插件在 moejs 里加载（没有 Node API），
// 但这些测试跑在 Node 里：模块本身是纯 ESM，可直接 import。
import test from "node:test";
import assert from "node:assert/strict";

import { agent, connect } from "../xiaohuanxiong.agent.js";

const HOME = "~/.office-raccoon";

test("descriptor: id / name / aliases", () => {
  assert.match(agent.id, /^[a-z0-9][a-z0-9._-]{0,63}$/);
  assert.equal(agent.name, "商汤小浣熊");
  assert.deepEqual(agent.aliases, ["raccoon"]);
});

test("descriptor: the row carries its own icon", () => {
  // 插件卡片的图标在 package.json 的 magpie.icon；Agent 行读的是描述符里的 icon
  assert.match(agent.icon, /^data:image\/png;base64,/);
});

test("descriptor: detection and model file", () => {
  assert.equal(agent.dir, HOME);
  assert.equal(agent.config, `${HOME}/agent/config/config.yaml`);
  assert.equal(agent.format, "yaml");
  // 小浣熊没有放上 PATH 的命令行，检测只能靠目录
  assert.equal(agent.bin, undefined);
});

test("descriptor: new sessions take their model from the binding file", () => {
  assert.equal(agent.model, undefined, "a startup agent writes no model into connect's file");
  const s = agent.startup;
  assert.equal(s.config, `${HOME}/user-data/default-session-model-binding.json`);
  assert.equal(s.format, "json");
  assert.equal(s.model, "modelBinding.model");
  // 桌面端只认 builtin / profile。必须是 profile：builtin 会触发桌面端的
  // recoverUnavailableBuiltin，把不在内置目录里的模型改回内置模型。
  assert.equal(s.keys["modelBinding.source"], "profile");
  // 空值：上下文档位回落到 officev3.llm，由 connect 按模型写入
  assert.equal(s.keys["modelBinding.contextWindow"], null);
  assert.equal(s.keys["modelBinding.maxTokens"], null);
  assert.ok(typeof s.keys.label === "string" && s.keys.label.length > 0);
  // 第一个字符串键是 magpie 判断“线还接着”的标记，必须存在
  const firstString = Object.keys(s.keys).sort().find((k) => typeof s.keys[k] === "string");
  assert.equal(firstString, "label");
});

test("descriptor: Library covers MCP and skills, but not instructions", () => {
  assert.equal(agent.library.mcp, `${HOME}/agent/config/mcp.json`);
  assert.equal(agent.library.mcpFormat, "claude");
  assert.equal(agent.library.skills, `${HOME}/agent/skills`);
  // 小浣熊没有“每次对话前读一个 Markdown”的入口，声明了也写不进去
  assert.equal(agent.library.instructions, undefined);
});

test("descriptor: settings are real config.yaml keys and not magpie's own", () => {
  const reserved = new Set(["model", "provider", "effort", "subagent"]);
  const known = new Set([
    "enable_memory",
    "enable_language_polish",
    "auto_skip_plan_approval",
  ]);
  assert.ok(agent.settings.length > 0);
  for (const s of agent.settings) {
    assert.ok(!reserved.has(s.key), `${s.key} is magpie's own field`);
    assert.ok(known.has(s.path), `${s.path} is not a config.yaml key`);
    assert.ok(["toggle", "choice", "text"].includes(s.type));
    assert.ok(s.label);
    assert.ok(s.labels?.zh);
  }
});

test("connect: writes the gateway into both of Xiaohuanxiong's config faces", () => {
  const out = connect({
    gateway: { url: "http://127.0.0.1:3425", v1: "http://127.0.0.1:3425/v1", key: "magpie-xiaohuanxiong" },
    model: { id: "acme/coder", name: "Coder", context: 200000, output: 32000 },
  });
  assert.equal(out.api_base, "http://127.0.0.1:3425/v1");
  assert.equal(out.api_key, "magpie-xiaohuanxiong");
  assert.equal(out.provider, "openai");
  assert.equal(out.model, "acme/coder");
  assert.equal(out["officev3.llm.remote_provider"], "openai");
  assert.equal(out["officev3.llm.remote_base_url"], "http://127.0.0.1:3425/v1");
  assert.equal(out["officev3.llm.remote_api_key"], "magpie-xiaohuanxiong");
  assert.equal(out["officev3.llm.remote_model_id"], "acme/coder");
  assert.equal(out["officev3.llm.user_configured"], true);
  assert.equal(out["officev3.llm.context_window"], 200000);
  assert.equal(out["officev3.llm.max_output_tokens"], 32000);
  assert.equal(out.context_window, 200000);
  assert.equal(out.max_output_tokens, 32000);
  // 桌面端靠这个开关区分“自建地址”和“官方预设”，插件不能改
  assert.equal(out["officev3.llm.use_default_remote_preset"], undefined);
});

test("connect: no model id means no model keys", () => {
  const out = connect({
    gateway: { url: "http://127.0.0.1:3425", v1: "http://127.0.0.1:3425/v1", key: "magpie-xiaohuanxiong" },
    model: { id: "", context: 0, output: 0 },
  });
  assert.equal(out.model, undefined);
  assert.equal(out["officev3.llm.remote_model_id"], "");
  assert.equal(out.context_window, undefined);
  assert.equal(out.max_output_tokens, undefined);
});

test("connect: unknown or bad capacities are left out, never zero", () => {
  const out = connect({
    gateway: { url: "http://127.0.0.1:3425", v1: "http://127.0.0.1:3425/v1", key: "k" },
    model: { id: "acme/coder", context: -1, output: 1.5 },
  });
  assert.equal(out["officev3.llm.context_window"], undefined);
  assert.equal(out["officev3.llm.max_output_tokens"], undefined);
});

test("connect: refuses a gateway without an address or a key", () => {
  assert.throws(() => connect({ gateway: { key: "k" }, model: { id: "a/b" } }), /v1/);
  assert.throws(() => connect({ gateway: { v1: "http://127.0.0.1:3425/v1" }, model: { id: "a/b" } }), /key/);
  assert.throws(() => connect({}), /v1/);
});
