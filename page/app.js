const data = window.__XIAOHUANXIONG_SESSIONS__;
const sessions = data && Array.isArray(data.sessions) ? data.sessions : [];
const meta = document.getElementById("meta");
const filter = document.getElementById("filter");
const list = document.getElementById("list");
const thread = document.getElementById("thread");
let selected = sessions.length ? sessions[0].id : "";
let shown = sessions;

function pad(value) {
  return String(value).padStart(2, "0");
}

function when(ms) {
  if (!ms) return "";
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function short(ms) {
  if (!ms) return "";
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameYear = date.getFullYear() === now.getFullYear();
  const day = `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return sameYear ? day : `${date.getFullYear()}-${day}`;
}

function base(path) {
  if (!path) return "";
  const parts = String(path).split(/[\\/]/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : path;
}

function renderList() {
  list.replaceChildren();
  for (const session of shown) {
    const item = document.createElement("li");
    item.className = session.id === selected ? "on" : "";
    item.tabIndex = 0;

    const title = document.createElement("span");
    title.className = "title";
    title.textContent = session.title;

    const sub = document.createElement("span");
    sub.className = "sub";
    const parts = [short(session.updatedAt), base(session.cwd), `${session.messages.length} 条`].filter(Boolean);
    sub.textContent = parts.join(" · ");

    item.append(title, sub);
    const pick = () => {
      selected = session.id;
      renderList();
      renderThread();
    };
    item.addEventListener("click", pick);
    item.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        pick();
      }
    });
    list.append(item);
  }
  if (!shown.length) {
    const item = document.createElement("li");
    item.className = "none";
    item.textContent = sessions.length ? "没有匹配的会话。" : "还没有快照。";
    list.append(item);
  }
}

function renderThread() {
  const session = sessions.find((item) => item.id === selected);
  thread.replaceChildren();
  if (!session) {
    const hint = document.createElement("p");
    hint.className = "empty";
    hint.textContent = "从左边选一个会话。";
    thread.append(hint);
    return;
  }

  const head = document.createElement("div");
  head.className = "head";
  const title = document.createElement("h2");
  title.textContent = session.title;
  const sub = document.createElement("p");
  const parts = [when(session.createdAt), session.cwd].filter(Boolean);
  sub.textContent = parts.join(" · ");
  head.append(title, sub);

  const body = document.createElement("div");
  body.className = "messages";
  for (const message of session.messages) {
    const article = document.createElement("article");
    article.className = message.role;

    const who = document.createElement("div");
    who.className = "who";
    who.textContent = message.role === "user" ? "你" : "小浣熊";
    if (message.time) {
      const time = document.createElement("time");
      time.textContent = short(message.time);
      who.append(" ", time);
    }

    const text = document.createElement("div");
    text.className = "text";
    text.textContent = message.text;

    article.append(who, text);
    if (message.text.length > 600) {
      text.classList.add("long");
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "toggle";
      toggle.textContent = "展开";
      toggle.addEventListener("click", () => {
        const open = text.classList.toggle("long");
        toggle.textContent = open ? "展开" : "收起";
      });
      article.append(toggle);
    }
    if (message.more) {
      const more = document.createElement("div");
      more.className = "more";
      more.textContent = "后面还有内容，这里只到 4000 字。";
      article.append(more);
    }
    if (message.tools) {
      const tools = document.createElement("div");
      tools.className = "tools";
      tools.textContent = `调用了 ${message.tools} 次工具`;
      article.append(tools);
    }
    body.append(article);
  }
  if (!session.messages.length) {
    const hint = document.createElement("p");
    hint.className = "empty";
    hint.textContent = "这个会话还没有消息。";
    body.append(hint);
  }

  thread.append(head, body);
}

if (!sessions.length) {
  meta.textContent = data
    ? "快照里没有会话。插件宿主在 Magpie 启动时生成它，重启 Magpie 后再打开本页。"
    : "读不到快照文件 page/sessions.js。";
} else {
  const bits = [`近 ${sessions.length} 个会话`];
  if (data.total > sessions.length) bits.push(`共 ${data.total} 个`);
  if (data.generatedAt) bits.push(`快照 ${when(data.generatedAt)}`);
  meta.textContent = bits.join(" · ") + " · 只读";
}

filter.addEventListener("input", () => {
  const needle = filter.value.trim().toLowerCase();
  shown = needle
    ? sessions.filter((session) => `${session.title} ${session.cwd}`.toLowerCase().includes(needle))
    : sessions;
  renderList();
});

renderList();
renderThread();
