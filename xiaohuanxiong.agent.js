// 商汤小浣熊（桌面端 + box-agent 运行时）接入 magpie 的 agent 插件。
//
// 小浣熊的模型配置分三层，这个模块分别对待：
//
//   1. ~/.office-raccoon/agent/config/config.yaml
//      · 顶层 api_base / api_key / provider / model：box-agent 运行时自己读的
//      · officev3.llm.*：桌面端「模型设置」的持久化位置，新会话按它现算模型档案
//      → 由 connect() 写入
//
//   2. ~/.office-raccoon/user-data/default-session-model-binding.json
//      · modelBinding.model：新会话默认用哪个模型
//      → 由描述符的 startup 写入（模型）和常量键（source / 上下文档位 / 标签）
//
//   3. ~/.office-raccoon/agent/config/model-profiles.json
//      · 桌面端创建会话时按 officev3.llm 现算的「冻结档案」，依据 profileRevision 哈希
//      → 不写：桌面端自己生成；写进去反而会因为哈希对不上被判为无效
//
// 资源库（Library）给它的东西：
//   · MCP：~/.office-raccoon/agent/config/mcp.json，形状是 {"mcpServers":{…}}
//     （magpie 的 "claude" 格式；小浣熊把 type 为 http 的条目归一到 streamable_http）
//   · Skills：~/.office-raccoon/agent/skills（SKILL.md 目录）
//   · 全局指令：小浣熊没有「每次对话前读一个 Markdown」的入口，故不声明 instructions
//
// 运行环境是 magpie 的 moejs：没有 Node API、不能 import 插件以外的文件、
// 加载与 connect() 各只有一秒。所以这个文件是纯函数式的映射，不做任何 I/O。

import { ICON } from "./icon.js";

const HOME = "~/.office-raccoon";
const CONFIG = `${HOME}/agent/config/config.yaml`;
const BINDING = `${HOME}/user-data/default-session-model-binding.json`;
const MCP = `${HOME}/agent/config/mcp.json`;
const SKILLS = `${HOME}/agent/skills`;

// 写入默认会话绑定的显示名；同时是 magpie 判断「还是我接的线」的标记
const LABEL = "Magpie";

export const agent = {
  id: "xiaohuanxiong",
  name: "商汤小浣熊",
  aliases: ["raccoon"],
  // Agent 行读描述符里的 icon；package.json 的 magpie.icon 只给插件卡片用
  icon: ICON,
  // 小浣熊没有放上 PATH 的命令行，用配置目录判断是否已安装
  dir: HOME,
  config: CONFIG,
  format: "yaml",
  startup: {
    config: BINDING,
    format: "json",
    model: "modelBinding.model",
    keys: {
      // 桌面端只认 builtin / profile 两种来源，model 必须非空。
      // 必须是 profile：桌面端的 recoverUnavailableBuiltin 只对 builtin 生效，
      // 一发现模型不在它的内置目录里，就会把默认模型改回内置的（实测会覆盖我们的接线）。
      "modelBinding.source": "profile",
      // 置空：上下文窗口与输出上限回落到 officev3.llm（connect 按模型写入）
      "modelBinding.contextWindow": null,
      "modelBinding.maxTokens": null,
      label: LABEL,
    },
  },
  // 请求没带这个 agent 的 key 时，按 User-Agent 认领用量
  ua: ["raccoon", "box-agent"],
  website: "https://xiaohuanxiong.com",
  description:
    "SenseTime's Xiaohuanxiong desktop assistant (box-agent runtime): magpie picks the model for new sessions through its config.yaml and default session model binding.",
  descriptions: {
    zh: "商汤小浣熊桌面端（box-agent 运行时）：在 magpie 选模型，写入它的 config.yaml 与新会话默认模型绑定。",
  },
  notice:
    "小浣熊在启动时读取模型配置：请重启小浣熊（或新开会话）后生效。Restart Xiaohuanxiong (or start a new session) to use the new model.",
  // 资源库：MCP 服务器与技能（小浣熊没有全局指令文件，故不给 instructions）
  library: {
    mcp: MCP,
    mcpFormat: "claude",
    skills: SKILLS,
  },
  // 小浣熊自己的设置，行内可改；值写在 config.yaml 顶层
  settings: [
    {
      key: "memory",
      type: "toggle",
      path: "enable_memory",
      default: false,
      label: "Memory",
      labels: { zh: "记忆" },
      hint: "Let Xiaohuanxiong keep and recall memories across sessions.",
      hints: { zh: "允许小浣熊跨会话保存并回忆记忆。" },
    },
    {
      key: "polish",
      type: "toggle",
      path: "enable_language_polish",
      default: true,
      label: "Language polish",
      labels: { zh: "语言润色" },
      hint: "Polish the wording of replies before they are shown.",
      hints: { zh: "回复展示前先做一遍语言润色。" },
    },
    {
      key: "plan-approval",
      type: "toggle",
      path: "auto_skip_plan_approval",
      default: true,
      advanced: true,
      label: "Skip plan approval",
      labels: { zh: "跳过计划确认" },
      hint: "Start executing a plan without waiting for your approval. Off asks first.",
      hints: { zh: "计划生成后直接执行，不再等你确认；关闭后每次先询问。" },
    },
  ],
};

// 把网关地址、密钥和模型写进小浣熊的两个配置面。
export function connect({ gateway, model }) {
  if (!gateway || typeof gateway.v1 !== "string" || !gateway.v1) {
    throw new Error("magpie 网关没有给出 /v1 地址，无法接入小浣熊。");
  }
  if (typeof gateway.key !== "string" || !gateway.key) {
    throw new Error("magpie 网关没有给出这个 Agent 的 key，无法接入小浣熊。");
  }
  const id = typeof model?.id === "string" ? model.id : "";
  const out = {
    // box-agent 运行时顶层配置（命令行 / ACP 直接启动时读这里）
    api_base: gateway.v1,
    api_key: gateway.key,
    provider: "openai",
    // 桌面端「模型设置」的持久化位置（桌面端新会话按这里现算档案）
    "officev3.llm.remote_provider": "openai",
    "officev3.llm.remote_base_url": gateway.v1,
    "officev3.llm.remote_api_key": gateway.key,
    "officev3.llm.remote_model_id": id,
    "officev3.llm.user_configured": true,
  };
  if (id) out.model = id;
  if (Number.isInteger(model?.context) && model.context > 0) {
    out["officev3.llm.context_window"] = model.context;
    out.context_window = model.context;
  }
  if (Number.isInteger(model?.output) && model.output > 0) {
    out["officev3.llm.max_output_tokens"] = model.output;
    out.max_output_tokens = model.output;
  }
  return out;
}
