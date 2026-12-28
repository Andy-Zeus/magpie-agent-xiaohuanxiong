# SenseTime Xiaohuanxiong · Magpie Agent Plugin

Connect 商汤小浣熊 (SenseTime Xiaohuanxiong desktop, box-agent runtime) to [Magpie](https://usemagpie.ai): pick a Magpie model for it on the Agents page, hand it the Library's instructions, MCP servers and skills, and read its conversations in a read-only page inside the Magpie window.

**Xiaohuanxiong desktop · Magpie agent plugin · MIT License**

```sh
magpie plugin add github:<owner>/magpie-agent-xiaohuanxiong
```

---

## Overview

Xiaohuanxiong keeps its own model settings, so anything Magpie changes has to land where the desktop app reads it. The plugin does three things:

- **Connect**: writes Magpie's gateway address, key and the chosen model into `config.yaml` and the new-session model binding, and restores every key on disconnect.
- **Library**: MCP servers go into `mcp.json`, skills into `agent/skills`, and instructions are injected into each request's system prompt by a gateway hook.
- **Sessions**: adds a read-only 「小浣熊会话」 page to the Magpie window.

## Why this plugin

| Capability | Editing the config by hand | This plugin |
| :--- | :---: | :---: |
| Model through Magpie's gateway | Fill in address, key, model | Pick once on the Agents page, or `magpie xiaohuanxiong <provider>/<model>` |
| Back to Xiaohuanxiong's own model | Remember the old values | `magpie xiaohuanxiong disconnect` restores them |
| Library MCP | Build `mcp.json` yourself | Tick it in the Library, written in Claude shape |
| Library skills | Copy folders yourself | Placed in `agent/skills` |
| Library instructions | No global instruction file to write | Injected by the gateway hook, for this agent only |
| Reading its conversations | Open `session.jsonl` yourself | A read-only page in the window |

## Features

- **Gateway wiring**: writes `api_base`, `api_key`, `provider`, `model`, `context_window`, `max_output_tokens`, plus the desktop's own `officev3.llm.remote_*`. Context and output limits are written only when positive, never as zero.
- **New-session model binding**: written to `default-session-model-binding.json` with `source: "profile"`, so the desktop does not pull its built-in model back.
- **Library**: MCP (`mcp.json`, Claude shape), skills (`agent/skills`), instructions (gateway hook; Anthropic, OpenAI Chat and Responses shapes all supported).
- **Three switches**: memory, language polish, skip plan approval, written at the top level of `config.yaml`.
- **Sessions page**: read-only snapshot, the latest 20 conversations on the left, messages on the right, long messages collapsed.

## Install

In Magpie (recommended): Plugins → add a plugin by repository, or:

```sh
magpie plugin add github:<owner>/magpie-agent-xiaohuanxiong
```

From a local folder:

```sh
magpie plugin add ./magpie-agent-xiaohuanxiong
```

After that the Agents page lists 「商汤小浣熊」 and the plugin group shows the 「小浣熊会话」 page.

## Usage

1. Pick a model for it on the Agents page:

   ```sh
   magpie xiaohuanxiong <provider>/<model>
   ```

2. Restart Xiaohuanxiong (or start a new conversation). It reads the config at startup; conversations already open keep their model.
3. Disconnect:

   ```sh
   magpie xiaohuanxiong disconnect
   ```

   Every key is restored to its previous value; keys that did not exist are removed.

With a model connected, that entry in its model picker reads `Magpie`.

## Commands

| What | Command |
| :--- | :--- |
| Pick a model | `magpie xiaohuanxiong <provider>/<model>` |
| Show the current wiring | `magpie xiaohuanxiong` |
| Disconnect and restore | `magpie xiaohuanxiong disconnect` |
| Memory | `magpie xiaohuanxiong memory true\|false` |
| Language polish | `magpie xiaohuanxiong polish true\|false` |
| Skip plan approval | `magpie xiaohuanxiong plan-approval true\|false` |
| Assign MCP | `magpie library mcp agents <server> xiaohuanxiong` |
| Assign a skill | `magpie library skill agents <skill> xiaohuanxiong` |

## What it writes

| File | Written |
| :--- | :--- |
| `~/.office-raccoon/agent/config/config.yaml` | `api_base`, `api_key`, `provider`, `model`, `context_window`, `max_output_tokens`, `officev3.llm.remote_*`, and the three switches |
| `~/.office-raccoon/user-data/default-session-model-binding.json` | `modelBinding.model`, `source`, `contextWindow`, `maxTokens`, `label` |
| `~/.office-raccoon/agent/config/mcp.json` | The Library's MCP servers (Claude shape) |
| `~/.office-raccoon/agent/skills` | The Library's skills |

`model-profiles.json` is left alone: the desktop computes it from `officev3.llm` when a session starts, and an outside write whose hash does not match is treated as invalid.

## How it works

```text
Magpie Agents page (商汤小浣熊)
├── Pick a model ──▶ xiaohuanxiong.agent.js (moejs)
│                    └── writes config.yaml + the session model binding
│
├── Every request ──▶ hooks.js
│                    └── injects the Library's instructions into system / instructions
│
├── Library ──▶ mcp.json, agent/skills
│
└── Sessions page
                 └── main.js (plugin host) reads sessions/*/session.jsonl
                     └── writes page/live.js, which the page shows read-only
```

The plugin host runs `main.js` when Magpie starts: it reads the session folder and writes `page/live.js`. That file holds personal data, is not published and is not committed; a Magpie restart rebuilds it.

## Notes

- **Do not change the model or address in Xiaohuanxiong's own model settings**: the desktop writes its own values back and the Magpie wiring stops working. Pick the model again to reconnect.
- **Magpie's own Sessions page cannot read these conversations**: it only lists gateway sessions. Reading local ones needs a reader inside Magpie for `~/.office-raccoon/agent/sessions/*/session.jsonl`; an agent plugin has no such entry. That is why the plugin ships its own read-only page.
- **The sessions page is a snapshot**: new conversations appear after a Magpie restart; each conversation shows its latest 60 messages, 4000 characters each.

## Repository layout

```text
xiaohuanxiong.agent.js   Agent descriptor and connect(), runs in moejs (no Node APIs)
hooks.js                 Gateway hook: injects the Library's instructions
main.js                  Plugin host entry: builds the sessions snapshot
page/                    The 「小浣熊会话」 page
icon.js / icon.png       Agent row and plugin card icons
test/                    19 test cases
```

Development:

```sh
npm test          # node --test, Node's built-in runner
```

No runtime dependencies; Node 20 or newer.

## License

[MIT](LICENSE)

**Links:** [简体中文](README.md) · English (this page) · [Changelog](CHANGELOG.md)
