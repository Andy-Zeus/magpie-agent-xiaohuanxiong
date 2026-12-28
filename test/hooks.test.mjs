// 网关 hook 的测试：指令注入、去重、其他 agent 不受影响。
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { instructionsFor, onRequest } from "../hooks.js";

const AGENT = "xiaohuanxiong";
const TEXT = "Always answer in Chinese.";

function library({ each = true, agents = [], sets = [{ id: "default", on: true }] } = {}) {
  const root = mkdtempSync(join(tmpdir(), "magpie-lib-"));
  const dir = join(root, "magpie", "library");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(root, "magpie", "library.json"), JSON.stringify({ instructions: { each, agents, sets } }));
  writeFileSync(join(dir, "instructions.md"), TEXT + "\n");
  return { root, dir };
}

test("instructions: given to every agent when each is on", () => {
  const { root, dir } = library();
  try {
    assert.equal(instructionsFor(AGENT, dir), TEXT);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("instructions: nothing when not each and not listed", () => {
  const { root, dir } = library({ each: false, agents: [] });
  try {
    assert.equal(instructionsFor(AGENT, dir), "");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("instructions: listed agent, sets and its own additions", () => {
  const { root, dir } = library({ each: false, agents: [AGENT], sets: [{ id: "default", on: true }] });
  try {
    mkdirSync(join(dir, "instruction-sets"), { recursive: true });
    writeFileSync(join(dir, "instruction-sets", "work.md"), "Use tables.\n");
    writeFileSync(join(root, "magpie", "library.json"), JSON.stringify({
      instructions: { each: false, agents: [AGENT], sets: [{ id: "default", on: true }, { id: "work", on: true }, { id: "off", on: false }] },
    }));
    mkdirSync(join(dir, "instructions"), { recursive: true });
    writeFileSync(join(dir, "instructions", `${AGENT}.md`), "Prefer 中文.\n");
    assert.equal(instructionsFor(AGENT, dir), `${TEXT}\n\nUse tables.\n\nPrefer 中文.`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("hook: OpenAI chat, system message, and only once", async () => {
  const { root } = library();
  const old = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = root;
  try {
    const body = { model: "x", messages: [{ role: "system", content: "You are helpful." }, { role: "user", content: "hi" }] };
    const out = await onRequest(body, { agent: AGENT });
    assert.equal(out.messages[0].content, `${TEXT}\n\nYou are helpful.`);
    // 第二轮把同一段对话再发一次：不再重复注入
    await onRequest(out, { agent: AGENT });
    assert.equal(out.messages[0].content, `${TEXT}\n\nYou are helpful.`);
  } finally {
    process.env.XDG_CONFIG_HOME = old;
    rmSync(root, { recursive: true, force: true });
  }
});

test("hook: adds a system message when there is none", async () => {
  const { root } = library();
  const old = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = root;
  try {
    const body = { messages: [{ role: "user", content: "hi" }] };
    const out = await onRequest(body, { agent: AGENT });
    assert.deepEqual(out.messages[0], { role: "system", content: TEXT });
    assert.equal(out.messages.length, 2);
  } finally {
    process.env.XDG_CONFIG_HOME = old;
    rmSync(root, { recursive: true, force: true });
  }
});

test("hook: Anthropic system string and OpenAI Responses instructions", async () => {
  const { root } = library();
  const old = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = root;
  try {
    const anthropic = { system: "Be brief.", messages: [{ role: "user", content: "hi" }] };
    assert.equal((await onRequest(anthropic, { agent: AGENT })).system, `${TEXT}\n\nBe brief.`);
    const responses = { instructions: "Be brief.", input: [] };
    assert.equal((await onRequest(responses, { agent: AGENT })).instructions, `${TEXT}\n\nBe brief.`);
  } finally {
    process.env.XDG_CONFIG_HOME = old;
    rmSync(root, { recursive: true, force: true });
  }
});

test("hook: leaves other agents and empty libraries alone", async () => {
  const { root } = library();
  const old = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = root;
  try {
    const other = { messages: [{ role: "user", content: "hi" }] };
    assert.equal(await onRequest(other, { agent: "codex" }), undefined);
    assert.equal(other.messages.length, 1);

    rmSync(join(root, "magpie", "library", "instructions.md"));
    const plain = { messages: [{ role: "user", content: "hi" }] };
    assert.equal(await onRequest(plain, { agent: AGENT }), undefined);
    assert.equal(plain.messages.length, 1);
  } finally {
    process.env.XDG_CONFIG_HOME = old;
    rmSync(root, { recursive: true, force: true });
  }
});
