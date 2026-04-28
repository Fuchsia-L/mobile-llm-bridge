# AUDIT_REPORT (Sanitization Pass 2)

Independent audit of worker's sanitization pass.
Source: `D:\_AI\shame-lux` (private)
Target: `D:\_PROJECTS\mobile-llm-bridge`
Worker report: `SANITIZATION_REPORT.md` (excluded from grep below)

---

## 1. Sensitive Info Re-check

All greps run with `--exclude=SANITIZATION_REPORT.md`. Every match
listed below is **inside that excluded file** — i.e. zero leaks in
real source / docs / config.

| Pattern | Result |
|---|---|
| `iris\|lux\|fuchsia\|<real-name>\|fuchsia-l\|nightfall\|shame-lux\|lumi` (case-insensitive) | **0 hits** |
| `梯度下降\|局部最优\|epoch0\|EpochZero` (case-insensitive) | 0 hits in real files (6 in SANITIZATION_REPORT only) |
| `45\.76\|Vultr\|Tokyo\|/opt/shame-lux\|D:\\_AI\|/d/_AI` | 0 hits in real files (6 in SANITIZATION_REPORT only) |
| `@IRIS\|IRIS_have_this\|sleep_bot` | 0 hits |
| `小红书\|B站\|抖音\|微博\|微信` | 0 hits in real files (3 in SANITIZATION_REPORT only) |
| `荣耀\|honor\|华为\|huawei` (case-insensitive) | 0 hits in real files (7 in SANITIZATION_REPORT only) |
| `gho_\|ghp_\|sk-[A-Za-z0-9]{20,}\|6[0-9]{8,}:[A-Za-z0-9_-]{30,}` (token shapes) | 0 hits |
| `Sogou\|Baidu\|iFlytek\|xiaohongshu\|xingin\|douyin\|bilibili\|weibo\|wechat` (case-insensitive) | 0 hits in real files (4 in SANITIZATION_REPORT only) |
| `CLAUDE\.md\|new_home\|_AI` | only `.gitignore` line `CLAUDE.md` (intentional ignore rule) + SANITIZATION_REPORT |
| Any CJK character `[一-鿿]` in `src/` | 0 |
| Any CJK character `[一-鿿]` in `scripts/` | 0 |
| Any CJK character `[一-鿿]` in `docs/` | 0 |

**Verdict**: clean. No PII / private path / project-codename
residue in deliverable files. The CJK content present in `README.md`
was Chinese before this pass; I rewrote `README.md` in English (see
section 4 below) so the entire deliverable is now monolingual
English — `SANITIZATION_REPORT.md` is the only file that intentionally
keeps the "before" strings.

**Fix actions taken**: none required for sensitive info; all greps
were already empty.

---

## 2. Code Integrity

### Syntax check (`node --check`)

```
src/server.js              OK
src/db.js                  OK
src/config.js              OK
src/agent/agent.js         OK
src/agent/prompts.js       OK
src/agent/whitelist.js     OK
src/agent/news-agent.js    OK
src/agent/news-sources.js  OK
src/channels/telegram.js   OK
src/routes/heartbeat.js    OK
src/routes/news-webhook.js OK
src/routes/news.js         OK
src/routes/phone-event.js  OK
src/routes/tg-webhook.js   OK
scripts/setup-news-webhook.js OK
scripts/test-news.js       OK
scripts/test-tg-send.js    OK
```

All 17 JS files parse clean on Node 24.11.

### Import / reference integrity

Every internal `import` resolves:

- `src/server.js` imports all 5 route modules — all exist.
- `src/routes/*.js` imports from `../agent/agent.js` — file exists
  (renamed from `shame-agent.js`); exports `maybeRespond`,
  `sendScheduledNudge`, `handleReply`. All used. Also exports
  back-compat aliases `maybeShame` / `sendBedtimeNudge`.
- `src/agent/agent.js` imports `buildSystemPrompt`,
  `buildReplySystemPrompt`, `buildBedtimeSystemPrompt` from
  `./prompts.js` — all three exist.
- `src/agent/news-agent.js` imports
  `buildNewsFilterSystemPrompt`, `buildNewsCasterSystemPrompt` from
  `./prompts.js` — both exist.
- No dangling references to the removed `shame-agent.js` filename
  anywhere in `src/` or `scripts/`. (The README originally had one;
  fixed in section 4.)

### Persona injection (`AGENT_PERSONA` etc.)

Confirmed end-to-end:

`config.js` reads `process.env.AGENT_NAME / USER_NAME / AGENT_PERSONA`
→ `prompts.js#buildPersona()` interpolates `{{AGENT_NAME}}` /
`{{USER_NAME}}` into either the user-supplied persona or a generic
fallback → `agent.js` and `news-agent.js` call the prompt builders
on every LLM request. Falls back gracefully when env vars are unset.

### Dangling personal-path references

`grep` for `D:/_AI/new_home/CLAUDE.md` style absolute paths inside
deliverable files: **none** found.

**Fix actions taken**:

- `package.json` had a `"test-event"` script pointing at
  `scripts/test-phone-event.js` that **does not exist**. Replaced it
  with `"test-news"` → `scripts/test-news.js` (which does exist).

---

## 3. Reviewer Points (worker flagged 4)

### 3.1 `[LOCK]` feature dropped

**My judgment**: agree with the drop. `[LOCK]` was a screen-off
verb wired to a private MacroDroid lock-screen routine; restoring it
on a public project would mean shipping a half-feature (the JS side
emits `[LOCK]` but nothing on the phone side listens unless the user
configures their own intent). Cleaner to ship without it and let
power users add it back.

If a generic "lock" is wanted later, it should be **a generic action
verb in the JSON enum** (e.g. `{"action": "lock", ...}`) plus a
phone-side recipe in the docs, **not** a `[LOCK]` token suffix.

**Needs fix?** No (defer to main session).

### 3.2 `DIALOGUE_EXAMPLES` empty

**My judgment**: a single neutral example beats empty. Examples are
the strongest steering signal a persona has, and shipping with an
empty block almost guarantees first-time forks behave generically
no matter what `AGENT_PERSONA` says.

Suggested neutral example to drop in (still illustrative without
being weirdly opinionated):

```
{{USER_NAME}}: How long was I on Twitter today?
{{AGENT_NAME}}: 47 minutes across 6 sessions. Want to keep going?

{{USER_NAME}}: Why are you bothering me again?
{{AGENT_NAME}}: Third foreground in 20 minutes. You asked me to flag this.
```

Two tiny exchanges, no project-codename residue, demonstrates both
"reactive push" and "reply" tasks.

**Needs fix?** No (worker chose to leave empty deliberately, defer
to main session).

### 3.3 Whitelist trimmed (Huawei/Honor/Sogou/Baidu/iFlytek removed)

**My judgment**: the conservative trim is correct **for a generic
public seed list**, but the file should at least call out vendor
package families as commented placeholders so users know what to
add for their own ecosystem. Right now the file's example coverage
is biased toward Western Android (ChatGPT, Claude, Bard, Bing,
Cursor, VSCode) — a global audience would benefit from a few
commented-out hints for the major Chinese OEMs without actually
seeding them as active entries.

**Needs fix?** No code change required for safety, but a "see also"
comment would be a polish item. Defer to main session.

### 3.4 News RSS sources hardcoded

**My judgment**: yes, these should move to `.env`. Hardcoding
LessWrong / Nature / OpenAI / Anthropic into `news-sources.js`
makes the digest pipeline opinionated about subject area; a generic
fork would want to swap them. Reasonable refactor:

- `.env`: `NEWS_FEEDS=lesswrong:https://...,nature:https://...`
- `news-sources.js`: parse, group by source, keep the per-source
  cap map keyed by name with a default.
- The Anthropic-news scraper (HTML, not RSS) is special — leave it
  as an opt-in toggle.

Out-of-scope for *this* sanitization pass (no PII risk; just config
tidiness). Worth a follow-up issue once the project is public.

**Needs fix?** No (defer).

---

## 4. README / ARCHITECTURE

### `README.md` — REWRITTEN BY AUDITOR

The version the worker shipped was the old Chinese `README.md` from
the source repo, **not** an updated rewrite. Specifically it had:

1. Stale file-structure listing `agent/shame-agent.js` (file
   doesn't exist — was renamed to `agent.js`); didn't mention
   `whitelist.js`, `news-agent.js`, `news-sources.js`, or the three
   new routes (`heartbeat.js`, `news.js`, `news-webhook.js`).
2. License footer said "Personal use, no license attached. Fork
   freely." — directly contradicts the MIT `LICENSE` file and
   `package.json` (`"license": "MIT"`).
3. Entirely Chinese. SANITIZATION_REPORT note 4 (worker self-noted)
   even flagged that an English version would be better for a public
   audience.

**Action taken**: rewrote `README.md` in English, fixed the file
structure to match the actual layout, fixed the license line to
"MIT — see LICENSE", aligned wording with `ARCHITECTURE.md`.

### `ARCHITECTURE.md`

Read end-to-end against the actual code. **Accurate**: data flow,
file structure, persona / env mechanism, table list, allowlist
mechanic — all match the source. No personal-info leaks. Customization
checklist mentions all the right env vars.

One minor stale bit (didn't fix, low priority): the listed file
structure shows `news-sources.js` with the comment
`# LessWrong / Nature / OpenAI / Anthropic` — that's accurate for
now but if reviewer-point 3.4 above is acted on, the comment would
need updating too.

### Reproducibility

Walking the README → ARCHITECTURE → docs/TASKER.md → docs/MACRODROID.md
path, a fresh user can:

1. clone, `npm install`, copy `.env.example`
2. fill in two TG tokens + chat id + LLM proxy URL/key
3. follow Tasker or MacroDroid setup
4. expose 3001 via SSH reverse tunnel

Reproducible. The one external requirement that's lightly documented
is the LLM proxy endpoint shape (`@anthropic-ai/sdk` against an
OpenAI-compatible upstream). ARCHITECTURE mentions this; README now
links to ARCHITECTURE.

### `.gitignore` cleanup

Removed a stray `$null` line at the end (artifact from a PowerShell
redirect, not a real ignore pattern).

---

## 5. .env.example Completeness

### Variable cross-check

Greppd every `process.env.X` reference in `src/` and `scripts/`,
matched against `.env.example`:

| Variable | Used in | In .env.example before audit? |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | config.js (required) | yes |
| `TELEGRAM_CHAT_ID` | config.js (required) | yes |
| `TELEGRAM_NEWS_BOT_TOKEN` | config.js, news-agent.js | yes |
| `CLAUDE_PROXY_URL` | config.js | yes |
| `CLAUDE_PROXY_KEY` | config.js (required) | yes |
| `CLAUDE_MODEL` | config.js | yes |
| `CLAUDE_SONNET_MODEL` | config.js | yes |
| `PORT` | config.js | yes |
| `HOST` | config.js | yes |
| `AGENT_NAME` | config.js → prompts.js | yes |
| `USER_NAME` | config.js → prompts.js | yes |
| `AGENT_PERSONA` | config.js → prompts.js | yes |
| `TARGET_APPS` | config.js → phone-event.js | yes |
| `RESPONSE_RATE_LIMIT_PER_HOUR` | config.js → agent.js | yes |
| `BACKFILL_ON_STARTUP` | config.js | yes |
| `TZ` | config.js | yes |
| `NODE_ENV` | (none — only fastify reads) | yes (informational) |
| `NEWSCASTER_PERSONA` | prompts.js (news-only) | **NO — added** |
| `USER_INTERESTS` | prompts.js (news filter) | **NO — added** |

### Comment quality

The original `.env.example` was already well-commented (sections,
explanations of how each block plugs into the runtime, where to
fetch tokens). The two missing variables I added got a similar-style
comment block describing what they do and that they only matter when
the news pipeline is enabled.

**Fix actions taken**:

- Added `NEWSCASTER_PERSONA=` and `USER_INTERESTS=` with a comment
  block explaining they govern the optional digest bot.

---

## Verdict

**READY TO PUSH** ✅

After this audit's edits, the deliverable has:

- Zero PII / private-path / project-codename residue in any
  deliverable file (only `SANITIZATION_REPORT.md` retains "before"
  strings, by design).
- Clean `node --check` on every JS file.
- All `import`s resolve; no dangling references to renamed files.
- `.env.example` covers every `process.env.X` the code touches.
- `README.md` accurate, English, license-consistent.
- `package.json` scripts all point at files that exist.

### Decisions deferred to main session

1. `[LOCK]` action: leave dropped, or re-introduce as a generic
   verb with phone-side docs?
2. `DIALOGUE_EXAMPLES`: ship empty, or include the two-line generic
   sample suggested in §3.2?
3. Whitelist seed: leave Western-skewed, or add commented-out
   placeholders for major Chinese OEMs?
4. RSS feeds: hardcoded for v0.0.1, or move to `.env` before push?
   (no PII risk, just config polish)

### Files modified by this audit

- `D:\_PROJECTS\mobile-llm-bridge\README.md` — full rewrite (English,
  accurate file structure, MIT license footer)
- `D:\_PROJECTS\mobile-llm-bridge\.env.example` — added
  `NEWSCASTER_PERSONA` and `USER_INTERESTS`
- `D:\_PROJECTS\mobile-llm-bridge\.gitignore` — removed stray `$null`
- `D:\_PROJECTS\mobile-llm-bridge\package.json` — replaced broken
  `test-event` script with `test-news`
- `D:\_PROJECTS\mobile-llm-bridge\AUDIT_REPORT.md` — this file (new)
