# Architecture

`mobile-llm-bridge` is a self-hostable pipeline that turns Android-side
events (app foregrounded, screen still on, scheduled triggers) into
LLM-driven Telegram messages, with a feedback loop from the user.

## Purpose

- Give a phone-side automation tool (Tasker / MacroDroid) a generic
  HTTP target for "something happened on the phone".
- Let an LLM agent decide whether (and how) to react in natural
  language, on a single configurable Telegram chat.
- Keep the LLM call configurable — any OpenAI-compatible chat
  completion endpoint speaking the Anthropic SDK protocol works
  (a local OAuth proxy, the official API, etc.).
- Survive the realities of self-hosting: PC offline windows, reverse
  tunnels mid-reconnect, app-side rate limits.

## Diagram

```
Android (Tasker / MacroDroid)
  ↓ HTTPS POST /phone-event { app, event, ts }
Public reverse proxy (your VPS, nginx + LE)
  ↓ SSH reverse tunnel (or direct, if PC has a public IP)
Local Fastify (port 3001)
  ├── SQLite: events / responses / replies / allowlist / news_*
  ├── Agent (LLM via configurable proxy)
  │     · loads persona + recent context
  │     · decides: respond? what to say?
  └── Telegram Bot API
        ├── sendMessage → user chat
        └── webhook /tg-webhook ← user replies (feedback loop)
```

## Data flow

1. Phone event fires (app foreground, scheduled timer, etc.).
2. Tasker / MacroDroid POSTs JSON to the bridge.
3. Bridge logs the event in SQLite. Whitelisted apps (system,
   launcher, IME, etc.) are logged but the agent is *not* invoked.
4. Agent loads recent events (2h window) + recent agent responses
   (24h window) and asks the LLM for a JSON decision:
   `{ action: "push" | "skip", message?, reason }`.
5. On `push`, the bridge sends the message via Telegram Bot API and
   logs the response.
6. If the user replies, the Telegram webhook stores the reply and the
   agent runs in "reply" mode — it can opt to allowlist the current
   app for N hours, reply in character, or stay silent.

## Key constraints

- **Stateless persona**: persona is loaded from `.env` (no on-disk
  identity files). Set `AGENT_PERSONA`, `AGENT_NAME`, `USER_NAME`.
- **Offline-tolerant**: if the LLM proxy is unreachable, the agent
  records a `skipped` row (with the reason) and returns. Events are
  still stored, so a backfill job can replay them later.
- **Rate-limited**: configurable per-hour cap on agent pushes
  (`RESPONSE_RATE_LIMIT_PER_HOUR`).
- **Time-zone safe**: all timestamps are stored as UTC ms; rendering
  uses the `TZ` env var.
- **Single chat target**: the bot only sends to one configured
  `TELEGRAM_CHAT_ID`. Webhooks coming from any other chat are ignored.
- **Secrets in env only**: no token / key is ever committed; `.env`
  is in `.gitignore`.

## File structure

```
src/
├── server.js              Fastify entry
├── db.js                  SQLite schema + prepared queries
├── config.js              .env loader / defaults
├── routes/
│   ├── phone-event.js     POST /phone-event
│   ├── tg-webhook.js      POST /tg-webhook        (primary bot)
│   ├── heartbeat.js       POST /heartbeat-awake   (scheduled nudge)
│   ├── news.js            POST /news-trigger      (cron-style)
│   └── news-webhook.js    POST /news-webhook      (news bot)
├── agent/
│   ├── agent.js           main agent (3 entry points)
│   ├── prompts.js         persona templating + per-task prompts
│   ├── whitelist.js       hard-skip set (launchers, IMEs, …)
│   ├── news-agent.js      optional digest pipeline
│   └── news-sources.js    LessWrong / Nature / OpenAI / Anthropic
└── channels/
    └── telegram.js        Bot API client
data/                       runtime SQLite (gitignored)
docs/
├── TASKER.md
└── MACRODROID.md
```

## Optional: news / digest channel

A second Telegram bot (set `TELEGRAM_NEWS_BOT_TOKEN`) can push a
filtered RSS digest on a schedule. It is fully isolated from the main
agent — separate webhook (`/news-webhook`), separate persona, and the
two never share state beyond the SQLite file.

## Customization checklist

1. Pick / register two Telegram bots (one main, one optional news).
2. `.env`: fill in tokens, chat id, LLM proxy URL+key, model name.
3. `.env`: set `AGENT_NAME` / `USER_NAME` / `AGENT_PERSONA`.
4. `src/agent/whitelist.js`: add or remove package names.
5. `src/agent/prompts.js`: drop your own conversation samples into
   the `DIALOGUE_EXAMPLES` block (strongest steering signal).
6. Phone side: follow `docs/TASKER.md` *or* `docs/MACRODROID.md`.
