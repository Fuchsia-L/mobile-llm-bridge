import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';
import { queries } from '../db.js';
import { sendMessage } from '../channels/telegram.js';
import { fetchAllSources } from './news-sources.js';
import { buildNewsFilterSystemPrompt, buildNewsCasterSystemPrompt } from './prompts.js';

const client = new Anthropic({
  baseURL: config.claude.proxyUrl,
  apiKey: config.claude.proxyKey,
});

async function callLLM({ model, system, userPrompt, maxTokens = 1500, temperature }) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const params = {
        model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: userPrompt }],
      };
      if (typeof temperature === 'number') params.temperature = temperature;
      return await client.messages.create(params);
    } catch (err) {
      lastErr = err;
      console.error(`[news] callLLM(${model}) attempt ${attempt}/3: ${err.message}`);
      if (attempt < 3) await new Promise(r => setTimeout(r, attempt * 3000));
    }
  }
  throw lastErr;
}

const DAY = 24 * 3600 * 1000;
const LOOKBACK_MS = 7 * DAY;

function truncateForPrompt(items, maxChars = 40000) {
  const out = [];
  let size = 0;
  for (const it of items) {
    const line = JSON.stringify({ title: it.title, summary: (it.summary || '').slice(0, 300) });
    if (size + line.length > maxChars) break;
    out.push(it);
    size += line.length;
  }
  return out;
}

function parseJsonLoose(text) {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('no JSON object in response');
  return JSON.parse(m[0]);
}

// Fallback: the LLM occasionally embeds bare double-quotes in `reason`
// fields, which breaks strict JSON parsing. We can still salvage the
// numeric idx/novelty/surprise fields via regex; losing `reason`
// doesn't impact the main pipeline.
function fallbackExtractPicks(text) {
  const picks = [];
  const re = /"idx"\s*:\s*(\d+)[\s\S]*?"novelty"\s*:\s*(\d+)[\s\S]*?"surprise"\s*:\s*(\d+)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    picks.push({
      idx: Number(m[1]),
      novelty: Number(m[2]),
      surprise: Number(m[3]),
      reason: '(parse fallback)',
    });
  }
  return { picks };
}

export async function pushNews({ dryRun = false, trigger = 'manual' } = {}) {
  const now = Date.now();

  if (!dryRun && !config.tg.newsBotToken) {
    throw new Error('TELEGRAM_NEWS_BOT_TOKEN not configured — news bot disabled');
  }

  const { items: fresh, errors } = await fetchAllSources();
  if (errors.length) console.error('[news] source errors:', errors);

  for (const it of fresh) {
    queries.upsertNewsSeen.run(it.url, it.title, it.source, it.summary || '', it.published_at, now);
  }

  const candidates = queries.listUnpushedNews.all(now - LOOKBACK_MS);
  if (candidates.length === 0) {
    const msg = '*flips through bag* No fresh material today. Catch you later.';
    if (!dryRun) await sendMessage(msg, { botToken: config.tg.newsBotToken });
    return { text: msg, picks: [], candidates: 0, fetched: fresh.length, errors };
  }

  const trimmed = truncateForPrompt(candidates, 40000).map((it, idx) => ({
    idx,
    source: it.source,
    title: it.title,
    summary: (it.summary || '').slice(0, 300),
    url: it.url,
  }));

  const filterResp = await callLLM({
    model: config.claude.sonnetModel,
    system: buildNewsFilterSystemPrompt(),
    userPrompt: JSON.stringify(trimmed),
    maxTokens: 2000,
  });
  const filterText = filterResp.content?.[0]?.text || '';
  let parsed;
  try {
    parsed = parseJsonLoose(filterText);
  } catch (err) {
    console.warn('[news] strict JSON parse failed, trying regex fallback:', err.message);
    parsed = fallbackExtractPicks(filterText);
    if (!parsed.picks?.length) {
      console.error('[news] fallback found 0 picks. raw:', filterText.slice(0, 500));
      throw new Error('filter parse failed');
    }
  }

  const picks = (parsed.picks || [])
    .map(p => ({ ...p, item: trimmed[p.idx] }))
    .filter(p => p.item);

  if (picks.length === 0) {
    const msg = '*finished a pass* Nothing in the pile today is worth printing. Skipping.';
    if (!dryRun) await sendMessage(msg, { botToken: config.tg.newsBotToken });
    return { text: msg, picks: [], candidates: candidates.length, fetched: fresh.length, errors };
  }

  const casterInput = picks.map(p => ({
    source: p.item.source,
    title: p.item.title,
    summary: p.item.summary,
    url: p.item.url,
    filter_reason: p.reason,
  }));

  const casterResp = await callLLM({
    model: config.claude.model,
    system: buildNewsCasterSystemPrompt(),
    userPrompt: JSON.stringify(casterInput, null, 2),
    maxTokens: 4000,
    temperature: 1,
  });

  let text = casterResp.content?.[0]?.text?.trim() || '';
  if (!text) text = '*shakes pen* Out of ink. Try tomorrow.';
  if (text.length > 4000) text = text.slice(0, 3990) + '…';

  if (dryRun) {
    return { text, picks: casterInput, candidates: candidates.length, fetched: fresh.length, errors };
  }

  const tgResult = await sendMessage(text, { botToken: config.tg.newsBotToken });
  const pushTs = Date.now();
  for (const p of picks) {
    queries.markNewsPushed.run(pushTs, p.item.url);
  }

  queries.insertNewsPush.run(
    pushTs,
    trigger,
    text,
    JSON.stringify(casterInput.map(p => ({ source: p.source, title: p.title, url: p.url }))),
    tgResult?.message_id || null,
  );

  return {
    text,
    picks: casterInput,
    candidates: candidates.length,
    fetched: fresh.length,
    errors,
    tg_message_id: tgResult?.message_id,
  };
}
