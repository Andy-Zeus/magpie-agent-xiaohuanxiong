// magpie 网关请求钩子：把资源库（Library）的指令交给小浣熊。
//
// 小浣熊自身没有「全局指令文件」：box-agent 只在会话工作区的根目录读
// AGENTS.md（box_agent/acp/project_context.py），所以 Library 没法像给
// Claude Code、Codex 那样写一个文件进去。这里在网关层补上：每次小浣熊的
// 请求经过 magpie 时，把 Library 里给它的指令加进系统提示词。
//
// 这个文件跑在 magpie 的插件宿主（Bun）里，可以读文件；只在 agent 是
// xiaohuanxiong 时改动请求，其他 agent 原样放过。

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const AGENT = "xiaohuanxiong";

function readText(path) {
  try {
    return readFileSync(path, "utf8").replace(/\r\n/g, "\n").trim();
  } catch {
    return "";
  }
}

function libraryDir() {
  const base = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, "magpie", "library");
}

function setPath(dir, id) {
  return id === "default" ? join(dir, "instructions.md") : join(dir, "instruction-sets", `${id}.md`);
}

// 资源库给这个 agent 的指令：开着的每个指令集，加上这个 agent 自己的追加
// （instructions/<agent>.md）。是否给它按 library.json：each 为真表示每个
// agent 都有，否则看 agents 列表。
export function instructionsFor(agent, dir = libraryDir()) {
  const raw = readText(join(dir, "..", "library.json")) || readText(join(dir, "library.json"));
  let meta = null;
  try {
    meta = raw ? JSON.parse(raw) : null;
  } catch {
    meta = null;
  }
  const instructions = meta?.instructions;
  if (instructions) {
    const listed = Array.isArray(instructions.agents) && instructions.agents.includes(agent);
    if (!instructions.each && !listed) return "";
  }
  const sets = Array.isArray(instructions?.sets) && instructions.sets.length
    ? instructions.sets
    : [{ id: "default", on: true }];
  const parts = [];
  for (const set of sets) {
    if (set?.on === false) continue;
    const text = readText(setPath(dir, set?.id || "default"));
    if (text) parts.push(text);
  }
  const extra = readText(join(dir, "instructions", `${agent}.md`));
  if (extra) parts.push(extra);
  return parts.join("\n\n");
}

function textOf(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .filter((part) => part && part.type === "text" && typeof part.text === "string")
      .map((part) => part.text)
      .join("");
  }
  return "";
}

// 已经加过就跳过：系统提示词以这段文字开头
function bound(text, current) {
  return current.startsWith(text);
}

function withText(content, text) {
  if (Array.isArray(content)) {
    if (!content.length) return [{ type: "text", text }];
    if (content[0]?.type === "text") {
      return [{ ...content[0], text: `${text}\n\n${content[0].text ?? ""}` }, ...content.slice(1)];
    }
    return [{ type: "text", text }, ...content];
  }
  const current = typeof content === "string" ? content : "";
  return current ? `${text}\n\n${current}` : text;
}

// 把指令放进请求的系统提示词；没有可放的地方或已经加过时返回 undefined。
function inject(body, text) {
  // Anthropic Messages
  if (typeof body.system === "string") {
    if (bound(text, body.system)) return;
    body.system = withText(body.system, text);
    return body;
  }
  if (Array.isArray(body.system)) {
    const first = body.system[0];
    if (first && bound(text, textOf(first))) return;
    body.system = [withText(first?.content ?? "", text), ...body.system.slice(1)];
    return body;
  }
  // OpenAI Responses
  if (!Array.isArray(body.messages) && typeof body.instructions === "string") {
    if (bound(text, body.instructions)) return;
    body.instructions = withText(body.instructions, text);
    return body;
  }
  // OpenAI Chat Completions
  if (Array.isArray(body.messages)) {
    const first = body.messages[0];
    if (first && (first.role === "system" || first.role === "developer")) {
      if (bound(text, textOf(first.content))) return;
      first.content = withText(first.content, text);
      return body;
    }
    body.messages.unshift({ role: "system", content: text });
    return body;
  }
}

export async function onRequest(body, ctx) {
  const agent = ctx?.agent || ctx?.caller?.agent;
  let out;
  if (agent === AGENT && body && typeof body === "object") {
    const text = instructionsFor(AGENT);
    if (text) out = inject(body, text);
  }
  return out;
}
