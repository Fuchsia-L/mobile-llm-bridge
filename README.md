# mobile-llm-bridge

> Android phone event → public reverse proxy → local Fastify → LLM agent → Telegram bot pipeline

A self-hostable bridge that lets phone-side automation (Tasker /
MacroDroid) hand events off to an LLM agent, which in turn talks to
the user via a Telegram bot. The agent is fully persona-customizable
via `.env` — no code changes needed to make it your own.

## Architecture

```
Android (Tasker / MacroDroid)
  ↓ HTTPS POST /phone-event { app, event, ts }
Public reverse proxy (your VPS, nginx + HTTPS)
  ↓ SSH reverse tunnel
Local Fastify (port 3001)
  ├─ SQLite: events / responses / replies / allowlist / news_*
  ├─ LLM Agent (any OpenAI-compatible / Anthropic-protocol endpoint)
  │   · loads .env-driven persona + recent context
  │   · decides: respond? what to say?
  └─ Telegram Bot API
      ├─ sendMessage → user chat
      └─ webhook /tg-webhook ← user replies (feedback loop)
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full data-flow walkthrough.

## Engineering notes

- **Offline-tolerant**: events keep landing in SQLite even if the LLM
  proxy is unreachable; failed agent calls are logged as `skipped`
  with a reason.
- **Rate-limited**: configurable per-hour cap on agent pushes
  (`RESPONSE_RATE_LIMIT_PER_HOUR`).
- **Time-zone safe**: timestamps stored as UTC ms; rendering uses the
  `TZ` env var.
- **Secrets in env only**: all config lives in `.env`, which is
  `.gitignore`d.
- **Feedback loop**: replies through the Telegram webhook can opt to
  allowlist specific apps for N hours.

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
│   └── news-sources.js    RSS / scrape adapters
└── channels/
    └── telegram.js        Bot API client
data/                       runtime SQLite (gitignored)
docs/
├── TASKER.md
└── MACRODROID.md
```

## Local development

```bash
npm install
cp .env.example .env   # fill in Telegram tokens / chat id / LLM proxy
npm run dev
```

Test that Telegram sending works:

```bash
npm run test-tg
```

## Deployment

The local Fastify process is exposed to the public internet via an
SSH reverse tunnel into a VPS that runs nginx (with a Let's Encrypt
cert) as a reverse proxy. Tasker / MacroDroid POSTs to the public
HTTPS subdomain.

## Configuration

See [.env.example](.env.example) for every available variable. The
**three persona variables** (`AGENT_NAME`, `USER_NAME`,
`AGENT_PERSONA`) plus optional `TARGET_APPS` are usually all you
need to fork-and-go.

## License

MIT — see [LICENSE](LICENSE).
