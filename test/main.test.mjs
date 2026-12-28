import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const MAIN = join(dirname(dirname(fileURLToPath(import.meta.url))), "main.js");

function line(event) {
  return JSON.stringify(event) + "\n";
}

function fixture(root, name, events) {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "session.jsonl"), events.map(line).join(""), "utf8");
  return dir;
}

function read(file) {
  // The snapshot is a JS assignment, the same thing the page loads.
  const script = [
    'const fs = require("node:fs")',
    "globalThis.window = {}",
    "eval(fs.readFileSync(process.argv[1], \"utf8\"))",
    "process.stdout.write(JSON.stringify(window.__XIAOHUANXIONG_SESSIONS__))",
  ].join(";");
  const code = execFileSync(process.execPath, ["-e", script, file], { encoding: "utf8" });
  return JSON.parse(code);
}

function run(root, out) {
  execFileSync(process.execPath, [MAIN], {
    env: { ...process.env, XIAOHUANXIONG_SESSIONS_DIR: root, XIAOHUANXIONG_PAGE_DATA: out },
    encoding: "utf8",
  });
}

test("writes a snapshot of the sessions magpie does not read itself", () => {
  const root = mkdtempSync(join(tmpdir(), "xhz-sessions-"));
  const out = join(root, "sessions.js");
  try {
    fixture(root, "a", [
      { type: "session", version: 1, id: "aaa", createdAt: 1000, cwd: "d:\\work" },
      { type: "session/title", seq: 3, time: 1100, data: { title: "标题一" } },
      { type: "user/message", seq: 4, time: 1200, data: { role: "user", content: "第一个问题" } },
      { type: "tool/call", seq: 5, time: 1300, data: {} },
      { type: "assistant/message", seq: 6, time: 1400, data: { message: { role: "assistant", content: "回答", tool_calls: [{ id: "1" }] } } },
    ]);
    fixture(root, "b", [
      { type: "session", version: 1, id: "bbb", createdAt: 2000, cwd: "d:\\other" },
      { type: "user/message", seq: 1, time: 2100, data: { role: "user", content: "没有标题的会话" } },
    ]);
    mkdirSync(join(root, "c"), { recursive: true });

    run(root, out);
    const data = read(out);

    assert.equal(data.total, 2);
    assert.equal(data.sessions.length, 2);
    const first = data.sessions.find((session) => session.id === "aaa");
    assert.equal(first.title, "标题一");
    assert.equal(first.cwd, "d:\\work");
    assert.equal(first.messages.length, 2);
    assert.equal(first.messages[1].tools, 1);
    assert.deepEqual(first.messages.map((message) => message.role), ["user", "assistant"]);
    const second = data.sessions.find((session) => session.id === "bbb");
    assert.equal(second.title, "没有标题的会话");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("leaves a snapshot younger than a minute alone", () => {
  const root = mkdtempSync(join(tmpdir(), "xhz-throttle-"));
  const out = join(root, "sessions.js");
  try {
    fixture(root, "a", [
      { type: "session", version: 1, id: "aaa", createdAt: 1000, cwd: "d:\\work" },
      { type: "user/message", seq: 1, time: 1100, data: { role: "user", content: "旧" } },
    ]);
    run(root, out);
    const first = statSync(out).mtimeMs;
    fixture(root, "a", [
      { type: "session", version: 1, id: "aaa", createdAt: 1000, cwd: "d:\\work" },
      { type: "user/message", seq: 1, time: 1100, data: { role: "user", content: "新" } },
      { type: "user/message", seq: 2, time: 1200, data: { role: "user", content: "又一句" } },
    ]);
    run(root, out);
    assert.equal(statSync(out).mtimeMs, first);
    assert.equal(read(out).sessions[0].messages.length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
