// Core agent: 3 entry points
//   - maybeRespond({ eventId, app, ts })   — phone foreground event
//   - sendScheduledNudge({ triggerTime })  — heartbeat-awake nudge
//   - handleReply(text)                    — user replied to the bot

import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';
import { queries } from '../db.js';
import { sendMessage } from '../channels/telegram.js';
import {
  buildSystemPrompt,
  buildReplySystemPrompt,
  buildBedtimeSystemPrompt,
} from './prompts.js';
import { db } from '../db.js';

const client = new Anthropic({
  baseURL: config.claude.proxyUrl,
  apiKey: config.claude.proxyKey,
});

const HOUR = 3600 * 1000;

// Retry wrapper for proxy/tunnel glitches — connection errors are
// expected when the upstream proxy or reverse tunnel is mid-reconnect.
// 3 attempts with linear backoff.
async function callLLM({ system, userPrompt, maxTokens = 800 }) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await client.messages.create({
        model: config.claude.model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: userPrompt }],
      });
    } catch (err) {
      lastErr = err;
      console.error(`callLLM attempt ${attempt}/3 failed: ${err.message}`);
      if (attempt < 3) await new Promise(r => setTimeout(r, attempt * 3000));
    }
  }
  throw lastErr;
}

export async function maybeRespond({ eventId, app, ts }) {
  // Rate-limit gate
  const { n } = queries.responseCountLastHour.get(ts - HOUR);
  if (n >= config.agent.responseRateLimitPerHour) {
    queries.insertResponse.run(eventId, ts, app, 'skip', null, 'rate-limited', config.claude.model, null);
    return;
  }

  // Allowlist gate
  if (queries.isAllowed.get(app, ts)) {
    queries.insertResponse.run(eventId, ts, app, 'skip', null, 'app-allowlisted', config.claude.model, null);
    return;
  }

  // Build context for the agent
  const recentEvents = queries.recentEventsAllApps.all(ts - 2 * HOUR);
  const recentResponses = queries.recentResponses.all(ts - 24 * HOUR, 10);

  const userPrompt = `
## Current event
\`\`\`json
${JSON.stringify({ eventId, app, ts, ts_local: new Date(ts).toLocaleString('en-US', { timeZone: config.tz }) }, null, 2)}
\`\`\`

## Recent 2h events
\`\`\`json
${JSON.stringify(recentEvents, null, 2)}
\`\`\`

## Recent 24h response history (avoid repeating yourself)
\`\`\`json
${JSON.stringify(recentResponses.map(s => ({ ts: s.ts, app: s.app, message: s.message })), null, 2)}
\`\`\`

Decide. Strict JSON output.
  `.trim();

  let decision;
  try {
    const resp = await callLLM({ system: buildSystemPrompt(), userPrompt, maxTokens: 800 });
    const text = resp.content?.[0]?.text || '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    decision = jsonMatch ? JSON.parse(jsonMatch[0]) : { action: 'skip', reason: 'parse-failed: ' + text.slice(0, 100) };
  } catch (err) {
    queries.insertResponse.run(eventId, ts, app, 'skip', null, `llm-error: ${err.message}`, config.claude.model, null);
    return;
  }

  if (decision.action !== 'push') {
    queries.insertResponse.run(eventId, ts, app, 'skip', null, decision.reason || 'agent-skip', config.claude.model, null);
    return;
  }

  // Send to Telegram
  try {
    const result = await sendMessage(decision.message);
    queries.insertResponse.run(eventId, ts, app, 'push', decision.message, decision.reason || '', config.claude.model, result.message_id);
  } catch (err) {
    queries.insertResponse.run(eventId, ts, app, 'skip', decision.message, `tg-error: ${err.message}`, config.claude.model, null);
  }
}

export async function sendScheduledNudge({ triggerTime } = {}) {
  const now = Date.now();

  // Rate limit: skip if we already pushed a scheduled nudge in the last 30 min
  const recent = db.prepare(
    `SELECT * FROM responses WHERE app = 'scheduled' AND action = 'scheduled-push' AND ts > ? ORDER BY ts DESC LIMIT 1`
  ).get(now - 30 * 60 * 1000);
  if (recent) {
    queries.insertResponse.run(null, now, 'scheduled', 'skip', null, 'rate-limited (30min)', config.claude.model, null);
    return;
  }

  const outgoing = queries.recentOutgoing.all(now - 6 * HOUR);
  const recentApps = queries.recentResponses.all(now - 6 * HOUR, 10);

  const userPrompt = `
## Current trigger
\`\`\`json
${JSON.stringify({
  trigger: 'heartbeat-awake',
  ts: now,
  ts_local: new Date(now).toLocaleString('en-US', { timeZone: config.tz }),
  triggerTime: triggerTime || 'unknown',
}, null, 2)}
\`\`\`

## Recent 6h apps the user has been on (non-whitelisted)
\`\`\`json
${JSON.stringify(recentApps.map(s => ({ ts: new Date(s.ts).toLocaleString('en-US', { timeZone: config.tz }), app: s.app, msg: s.message?.slice(0, 60) })), null, 2)}
\`\`\`

## Recent 6h messages you've sent
\`\`\`json
${JSON.stringify(outgoing.map(s => ({ ts: new Date(s.ts).toLocaleString('en-US', { timeZone: config.tz }), kind: s.action, text: s.message?.slice(0, 80) })), null, 2)}
\`\`\`

Compose the nudge. Strict JSON output.
  `.trim();

  let decision;
  try {
    const resp = await callLLM({ system: buildBedtimeSystemPrompt(), userPrompt, maxTokens: 500 });
    const respText = resp.content?.[0]?.text || '';
    const jsonMatch = respText.match(/\{[\s\S]*\}/);
    decision = jsonMatch ? JSON.parse(jsonMatch[0]) : { action: 'skip', reason: 'parse-failed' };
  } catch (err) {
    console.error('sendScheduledNudge llm-error:', err.message);
    queries.insertResponse.run(null, now, 'scheduled', 'skip', null, `llm-error: ${err.message}`, config.claude.model, null);
    return;
  }

  if (decision.action !== 'push' || !decision.message) {
    queries.insertResponse.run(null, now, 'scheduled', 'skip', null, decision.reason || 'agent-skip', config.claude.model, null);
    return;
  }

  try {
    const result = await sendMessage(decision.message);
    queries.insertResponse.run(null, now, 'scheduled', 'scheduled-push', decision.message, decision.reason || '', config.claude.model, result.message_id);
  } catch (err) {
    console.error('sendScheduledNudge send failed:', err.message);
    queries.insertResponse.run(null, now, 'scheduled', 'scheduled-failed', decision.message, `send-err: ${err.message}`, config.claude.model, null);
  }
}

export async function handleReply(text) {
  // Short-circuit noise: bot commands, pure emoji, empty
  if (/^\/(start|help)\b/.test(text)) return;
  if (text.trim().length === 0) return;

  const now = Date.now();
  const outgoing = queries.recentOutgoing.all(now - 6 * HOUR);
  const recentReplies = db.prepare(
    `SELECT * FROM replies WHERE ts > ? ORDER BY ts ASC`
  ).all(now - 6 * HOUR);

  const agentName = config.agent.agentName;
  const userName = config.agent.userName;

  // Build conversation history (interleaved by ts)
  const history = [
    ...outgoing.map(s => ({ ts: s.ts, role: agentName, text: s.message || '(...)', kind: s.action, app: s.app })),
    ...recentReplies.map(r => ({ ts: r.ts, role: userName, text: r.text })),
  ].sort((a, b) => a.ts - b.ts);

  const userPrompt = `
## Recent 6h conversation history (sorted by ts)

\`\`\`json
${JSON.stringify(history, null, 2)}
\`\`\`

## The new message you must respond to

"${text}"

Current time: ${new Date(now).toLocaleString('en-US', { timeZone: config.tz })}

Strict JSON output.
  `.trim();

  let decision;
  try {
    const resp = await callLLM({ system: buildReplySystemPrompt(), userPrompt, maxTokens: 800 });
    const respText = resp.content?.[0]?.text || '';
    const jsonMatch = respText.match(/\{[\s\S]*\}/);
    decision = jsonMatch ? JSON.parse(jsonMatch[0]) : { action: 'silent', reason: 'parse-failed' };
  } catch (err) {
    console.error('handleReply llm-error:', err.message);
    queries.insertResponse.run(null, Date.now(), 'reply', 'reply-failed', null, `llm-error after retries: ${err.message}`, config.claude.model, null);
    return;
  }

  // Optional allowlist
  if (decision.allowlist_app) {
    const hours = Number(decision.allowlist_hours) || 1;
    queries.insertAllow.run(decision.allowlist_app, now + hours * HOUR, `reply: ${text.slice(0, 60)}`);
  }

  if (decision.action === 'reply' && decision.message) {
    try {
      const result = await sendMessage(decision.message);
      queries.insertResponse.run(null, Date.now(), 'reply', 'reply', decision.message, decision.reason || '', config.claude.model, result.message_id);
    } catch (err) {
      console.error('handleReply send failed:', err.message);
      queries.insertResponse.run(null, Date.now(), 'reply', 'reply-failed', decision.message, `send-err: ${err.message}`, config.claude.model, null);
    }
  } else {
    queries.insertResponse.run(null, Date.now(), 'reply', 'silent', null, decision.reason || 'silent', config.claude.model, null);
  }
}

// Backwards-compat aliases (for any old import paths in user scripts)
export const maybeShame = maybeRespond;
export const sendBedtimeNudge = sendScheduledNudge;
