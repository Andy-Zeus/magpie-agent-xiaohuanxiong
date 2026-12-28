// magpie plugin host entry: writes page/live.js, the read-only snapshot
// behind the "小浣熊会话" page. Magpie runs this at startup; the host can start
// more than once, so a snapshot younger than a minute is left alone.
import { closeSync, existsSync, openSync, readdirSync, readSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SESSIONS = process.env.XIAOHUANXIONG_SESSIONS_DIR || join(homedir(), ".office-raccoon", "agent", "sessions");
const OUT = process.env.XIAOHUANXIONG_PAGE_DATA || join(HERE, "page", "live.js");
const SESSIONS_SHOWN = 20;
const MESSAGES_SHOWN = 60;
const TEXT_SHOWN = 4000;
const HEAD_BYTES = 96 * 1024;
const TAIL_BYTES = 2 * 1024 * 1024;
const MIN_AGE_MS = 60 * 1000;

function readSlice(file, start, length) {
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.allocUnsafe(length);
    const read = readSync(fd, buf, 0, length, start);
    return buf.subarray(0, read).toString("utf8");
  } finally {
    closeSync(fd);
  }
}

// JSONL events, skipping the line a byte-bounded slice cut in half.
function events(text, dropFirst) {
  const lines = text.split("\n");
  if (dropFirst) lines.shift();
  const out = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length < 2 || trimmed[0] !== "{") continue;
    try {
      out.push(JSON.parse(trimmed));
    } catch {}
  }
  return out;
}

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts = [];
  for (const part of content) {
    if (typeof part === "string") parts.push(part);
    else if (part && typeof part.text === "string") parts.push(part.text);
  }
  return parts.join("\n");
}

function messageOf(event) {
  if (event.type === "user/message") {
    const data = event.data || {};
    return {
      role: "user",
      seq: event.seq,
      time: event.time,
      text: textOf(data.content !== undefined ? data.content : data.message && data.message.content),
    };
  }
  if (event.type === "assistant/message") {
    const message = (event.data || {}).message || {};
    return {
      role: "assistant",
      seq: event.seq,
      time: event.time,
      text: textOf(message.content),
      tools: Array.isArray(message.tool_calls) ? message.tool_calls.length : 0,
    };
  }
  return null;
}

function clip(text) {
  const value = String(text || "").trim();
  if (value.length <= TEXT_SHOWN) return { text: value, more: false };
  return { text: value.slice(0, TEXT_SHOWN), more: true };
}

function snapshot(dir) {
  const file = join(dir, "session.jsonl");
  const size = statSync(file).size;
  const head = readSlice(file, 0, Math.min(size, HEAD_BYTES));
  const tailStart = Math.max(0, size - TAIL_BYTES);
  const tail = tailStart === 0 ? head : readSlice(file, tailStart, TAIL_BYTES);

  const eventsIn = tailStart === 0 ? events(head) : events(head).concat(events(tail, true));
  let id = basename(dir);
  let cwd = "";
  let createdAt = 0;
  let title = "";
  const bySeq = new Map();

  for (const event of eventsIn) {
    if (event.type === "session") {
      if (typeof event.id === "string" && event.id) id = event.id;
      if (typeof event.cwd === "string") cwd = event.cwd;
      if (typeof event.createdAt === "number") createdAt = event.createdAt;
      continue;
    }
    if (event.type === "session/title") {
      const value = (event.data || {}).title;
      if (typeof value === "string" && value.trim()) title = value.trim();
      continue;
    }
    const message = messageOf(event);
    if (message && typeof message.seq === "number") bySeq.set(message.seq, message);
  }

  const messages = [...bySeq.values()].sort((a, b) => a.seq - b.seq).slice(-MESSAGES_SHOWN);
  const kept = [];
  for (const message of messages) {
    const body = clip(message.text);
    if (!body.text && !message.tools) continue;
    kept.push({
      role: message.role,
      time: message.time || 0,
      text: body.text,
      more: body.more,
      tools: message.tools || 0,
    });
  }

  const lastTime = kept.length ? kept[kept.length - 1].time : 0;
  if (!title) {
    const first = kept.find((m) => m.role === "user" && m.text);
    if (first) title = first.text.split("\n")[0].slice(0, 60);
  }

  return {
    id,
    title: title || "未命名会话",
    cwd,
    createdAt,
    updatedAt: Math.max(createdAt, lastTime),
    messages: kept,
  };
}

function collect() {
  if (!existsSync(SESSIONS)) return { sessions: [], total: 0 };
  const dirs = [];
  for (const entry of readdirSync(SESSIONS, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = join(SESSIONS, entry.name, "session.jsonl");
    try {
      dirs.push({ dir: join(SESSIONS, entry.name), mtime: statSync(file).mtimeMs });
    } catch {}
  }
  dirs.sort((a, b) => b.mtime - a.mtime);

  const sessions = [];
  for (const entry of dirs.slice(0, SESSIONS_SHOWN)) {
    try {
      sessions.push(snapshot(entry.dir));
    } catch {}
  }
  sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  return { sessions, total: dirs.length };
}

function fresh(now) {
  try {
    const data = statSync(OUT).mtimeMs;
    return now - data < MIN_AGE_MS;
  } catch {
    return false;
  }
}

function main() {
  try {
    if (fresh(Date.now())) return;
    const { sessions, total } = collect();
    const payload = {
      generatedAt: Date.now(),
      sessionsDir: SESSIONS,
      total,
      shown: sessions.length,
      sessions,
    };
    writeFileSync(OUT, "window.__XIAOHUANXIONG_SESSIONS__ = " + JSON.stringify(payload) + ";\n", "utf8");
  } catch (error) {
    console.error("[xiaohuanxiong] sessions snapshot:", error && error.message ? error.message : error);
  }
}

main();
