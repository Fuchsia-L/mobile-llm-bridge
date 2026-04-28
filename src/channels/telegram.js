import { config } from '../config.js';

const { apiBase } = config.tg;

// opts may include { botToken, chatId, parse_mode, ... }
// Defaults: primary bot token / chatId. The optional news bot
// passes its own botToken to send via a separate channel.
export async function sendMessage(text, opts = {}) {
  const { botToken, chatId: chatIdOverride, ...rest } = opts;
  const token = botToken || config.tg.token;
  const targetChat = chatIdOverride || config.tg.chatId;

  const body = JSON.stringify({ chat_id: targetChat, text, ...rest });
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`${apiBase}/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(15000),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(`TG sendMessage failed: ${json.description}`);
      return json.result;
    } catch (err) {
      lastErr = err;
      if (attempt < 3) await new Promise(r => setTimeout(r, attempt * 2000));
    }
  }
  throw lastErr;
}

export async function setWebhook(url, { botToken } = {}) {
  const token = botToken || config.tg.token;
  const res = await fetch(`${apiBase}/bot${token}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, allowed_updates: ['message'] }),
  });
  return res.json();
}

export async function deleteWebhook({ botToken } = {}) {
  const token = botToken || config.tg.token;
  const res = await fetch(`${apiBase}/bot${token}/deleteWebhook`, { method: 'POST' });
  return res.json();
}

export async function getUpdates({ botToken } = {}) {
  const token = botToken || config.tg.token;
  const res = await fetch(`${apiBase}/bot${token}/getUpdates`);
  return res.json();
}
