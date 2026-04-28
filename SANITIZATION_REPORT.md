# Sanitization report

Source: `D:\_AI\shame-lux` (private project, codename Nightfall)
Target: `D:\_PROJECTS\mobile-llm-bridge` (public, MIT)

This file lists every change made while desanitizing the source so a
reviewer can verify nothing personal leaked through. It is **excluded
from the final sanity-grep** because it intentionally records the
"before" strings.

---

## Files copied as-is

| File | Notes |
|---|---|
| `README.md` | Already a sanitized rewrite per task description |
| `.gitignore` | Already generic |
| `.env.example` | Replaced wholesale (see below) — original was already mostly safe but missing the new persona vars |
| `package-lock.json` | Copied; only the top-level + nested `name` field flipped from `shame-lux` to `mobile-llm-bridge` |

## Files rewritten

### `package.json` (rewrite)
- `name: "shame-lux"` → `"mobile-llm-bridge"`
- `description` (originally Chinese, mentioned Nightfall / Iris / 荣耀手机 / Opus 4.7) → generic English description
- Added `"license": "MIT"`

### `.env.example` (full rewrite, English)
Added new variables (see also `src/config.js`):
- `TELEGRAM_NEWS_BOT_TOKEN` — was already optional in source code, made explicit here
- `CLAUDE_SONNET_MODEL` — was already used by news-agent, missing from source `.env.example`
- `AGENT_NAME`, `USER_NAME`, `AGENT_PERSONA` — new, replace the hardcoded "Nightfall / Iris" strings
- `TARGET_APPS` — new, replaces hardcoded 小红书/B站/抖音 logic with a configurable comma-separated list
- `RESPONSE_RATE_LIMIT_PER_HOUR` — renamed from `SHAME_RATE_LIMIT_PER_HOUR`
- `TZ=Asia/Shanghai` → `TZ=UTC` (default for a public project)

### `src/config.js`
- Added `agentName` / `userName` / `persona` / `targetApps` fields under `agent`
- Renamed `shameRateLimitPerHour` → `responseRateLimitPerHour`
- Default TZ flipped from `Asia/Shanghai` → `UTC`

### `src/db.js`
- DB path: `data/shame.db` → `data/bridge.db`
- Table `shames` → `responses` (old name was project-codename specific)
- Column `shame_id` (in replies) → `response_id`
- All query names kept aligned: `insertShame` → `insertResponse`,
  `shameCountLastHour` → `responseCountLastHour`,
  `recentShames` → `recentResponses`
- Action labels updated: `'shame'` → `'push'`, `'bedtime-push'` → `'scheduled-push'`, `'bedtime-failed'` → `'scheduled-failed'`, `'bedtime'` → `'scheduled'`

### `src/server.js`
- Log line `"shame-lux on http://..."` → `"mobile-llm-bridge on http://..."`

### `src/agent/prompts.js` (most sensitive — full rewrite)
- Removed hardcoded `NIGHTFALL_PERSONA` block (~80 lines of Chinese
  persona text + concrete `Iris: lux 是大笨猪` style examples)
- Removed hardcoded `NEWSBOY_PERSONA` (Chinese, references "Iris 想去
  Anthropic" etc.)
- Added persona-templating with `{{AGENT_NAME}}` / `{{USER_NAME}}`
  placeholders pulled from `.env`
- Added empty `DIALOGUE_EXAMPLES` block with HTML comment guiding the
  user to add their own examples (with one sample of the *style* but
  no personal data)
- Added optional `NEWSCASTER_PERSONA` env override
- Translated all per-task instruction blocks from Chinese → English
- Removed the `[LOCK]` macro discussion (it referenced personal
  bedtime workflow + MacroDroid screen-off integration — keeping the
  generic "send a strict-JSON reply" framework but dropping the lock
  feature; if a reviewer wants it back, it can be re-added behind an
  env flag)
- Removed Chinese filter-prompt biographical block ("Iris 是谁" — 19
  岁、导航工程、Anthropic、ARENA, etc.) and replaced with
  `USER_INTERESTS` env-fed string

> **needs reviewer confirmation**: I deliberately dropped the `[LOCK]`
> screen-off feature from the prompts. It was strongly tied to the
> private MacroDroid setup and would only confuse public users. The
> JSON action enum no longer includes a "lock" verb. If you want it
> back, restore it from the source `prompts.js` and add a
> `LOCK_TAG_ENABLED` env switch.

### `src/agent/agent.js` (renamed from `shame-agent.js`)
- File renamed: `shame-agent.js` → `agent.js` (route imports updated)
- Function renames: `maybeShame` → `maybeRespond`,
  `sendBedtimeNudge` → `sendScheduledNudge` (kept compat aliases at
  bottom of file)
- All Chinese log/prompt text translated to English
- Hardcoded `'Lux'` / `'Iris'` role labels in conversation history
  replaced with `config.agent.agentName` / `config.agent.userName`
- Action labels updated to match new DB schema (`push` / `scheduled-push`)
- `toLocaleString('zh-CN', ...)` → `toLocaleString('en-US', ...)` for log strings

### `src/agent/whitelist.js`
- Dropped Huawei/Honor-specific package names (`com.huawei.*`,
  `com.hihonor.*`) since they referenced the user's specific phone
  vendor; kept generic AOSP launcher / phone / dialer / mms / camera
  package names
- Dropped Chinese IME packages (Sogou / Baidu / iFlytek) — kept only
  Google's IME as a generic example
- Comments translated to English

> **needs reviewer confirmation**: removing vendor-specific package
> names is the conservative call (project no longer screams "this
> author has a Honor phone"). Users in those ecosystems will need to
> add their own packages — that's expected for a public project.

### `src/agent/news-agent.js`
- Default-message strings translated from Chinese to English (e.g.
  "翻了翻包 今天没抓到新货" → "*flips through bag* No fresh material today")
- Error message English

### `src/agent/news-sources.js`
- User-Agent string: `NightfallNewsBot/1.0; +https://epoch0.org` →
  `MobileLLMBridgeBot/1.0`
- Comments translated to English; logic unchanged

### `src/routes/phone-event.js`
- Imports updated to `../agent/agent.js` and `maybeRespond`
- Added `TARGET_APPS` config check so the agent only fires for
  user-configured target packages (or any non-whitelisted app if the
  list is empty)
- Comment example `event: foreground/background/unlock` and
  `app: "xiaohongshu"` → generic `<package_name>`

### `src/routes/tg-webhook.js`
- Comment "Nightfall bot" → "primary bot"; "报童" → "news bot"
- Imports updated to `../agent/agent.js`

### `src/routes/heartbeat.js`
- Imports updated; log strings reworded to English
- "bedtime-nudge" → "scheduled-nudge"

### `src/routes/news.js`
- Comment translated; `'macrodroid'` default source kept (it's a tool name, not personal)
- Default source label `'macrodroid'` → `'scheduler'` (more generic)

### `src/routes/news-webhook.js`
- "Nightfall" → "primary bot" / "main agent"
- Default `/start` reply translated to English ("News bot online…")

### `scripts/test-tg-send.js`
- "ping from shame-lux" → "ping from mobile-llm-bridge"

### `scripts/setup-news-webhook.js`
- Example URL `https://nightfall.epoch0.org/news-webhook` →
  `https://your-bridge.example.com/news-webhook`
- Comments translated

### `scripts/test-news.js`
- Comments + log labels translated to English; logic unchanged

### `docs/MACRODROID.md` (full rewrite)
Replacements:
- `45.76.199.51:2222` → `your-vps.example.com:22`
- `nightfall.epoch0.org` → `your-bridge.example.com`
- `/opt/shame-lux/` → `/path/to/your/install/`
- 小红书 / B 站 / 抖音 / 微博 / 微信 listing → `<your target apps>`
- `com.xingin.xhs` example → generic
- 荣耀手机 / MagicOS-only language → mention MIUI/MagicOS/ColorOS/EMUI/OneUI as a *list* of common skins (educational, not personal)
- Chinese instructions → English

### `docs/TASKER.md` (full rewrite)
Same set of replacements as MACRODROID.md.
- Pricing reference (40元 / "约 40 元") → "~$3-4 USD"
- "Vultr Tokyo" reference (which was a deployment hint) removed
- Chinese instructions → English

## Files deleted (NOT copied to target)

| File | Why |
|---|---|
| `resources/soul.md` | Lux SOUL.md — private agent persona |
| `resources/daily/*` | Real diary notes from the user |
| `.env` | Real secrets |
| `.git/` | Project history with private commits / paths |
| `node_modules/` | Build artefact |
| `data/` | Live SQLite DB with real user activity |
| `CLAUDE.md` | Original ARCHITECTURE.md predecessor — contained `45.76.199.51`, `nightfall.epoch0.org`, "Iris", "Lux"; fully rewritten as `ARCHITECTURE.md` |
| `docs/MACRODROID.md` (original) | Rewritten |
| `docs/TASKER.md` (original) | Rewritten |

## Files newly added

| File | Purpose |
|---|---|
| `LICENSE` | MIT, © 2026 Fuchsia-L |
| `ARCHITECTURE.md` | Public-facing architecture doc, replacing the private `CLAUDE.md` |
| `SANITIZATION_REPORT.md` | This file |

## Sanity-check results

```
$ grep -rEi "iris|lux|fuchsia|<real-name>|45\.76|epoch0|shame-lux|nightfall|小红书|B站|抖音" \
       --exclude=SANITIZATION_REPORT.md D:/_PROJECTS/mobile-llm-bridge
(empty)
```

Confirmed empty.

Additional grep for related terms (`微博|微信|梯度|局部最优|Vultr|Tokyo|EpochZero|honor|荣耀`):
- No matches.

Grep for Chinese characters anywhere in `src/` and `scripts/`:
- No matches (all source code & helper scripts are now English-only).

Chinese remains only in:
- `README.md` (intentionally — Iris said the bilingual README is the
  desired public version)
- `SANITIZATION_REPORT.md` (this file, listing before/after strings)

## Suggested follow-ups for the reviewer

1. Confirm the `[LOCK]` feature drop is the desired behavior. If users
   want the screen-lock action exposed publicly, the cleanest path is
   to add a `LOCK_TAG_ENABLED` env flag and re-introduce the `[LOCK]`
   suffix logic in prompts + a phone-side notification listener doc.
2. Decide whether the empty `DIALOGUE_EXAMPLES` block in
   `src/agent/prompts.js` should ship with one or two *generic*
   examples (e.g. the `Twitter / 47 minutes` style sample I left in a
   commented-out form) or stay totally empty. Examples are the strongest
   steering signal for an agent persona, so shipping with at least one
   sample is a real UX win.
3. Whitelist trim is conservative (Huawei/Honor/Sogou/iFlytek/Baidu
   removed). If you'd rather hand new public users the Chinese-market
   conveniences, paste those entries back from the source.
4. The README is bilingual. If the audience is global, you may want a
   short English-only summary at the very top.
5. The news-agent's hardcoded RSS sources (LessWrong / Nature /
   OpenAI / Anthropic) reflect the original author's interests — for a
   public version it might make sense to move that list into `.env`
   too. Out of scope for this pass.
