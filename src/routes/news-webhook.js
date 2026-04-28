import { config } from '../config.js';
import { pushNews } from '../agent/news-agent.js';
import { sendMessage } from '../channels/telegram.js';

// POST /news-webhook — webhook for the optional news bot.
// Fully separate from the primary bot's /tg-webhook.
//
// Only responds to /start (handshake — Telegram requires the user
// to /start the bot once before it can DM them) and /news (manual
// trigger). Anything else is ignored — this route never feeds into
// the main agent's handleReply.
export default async function newsWebhookRoute(fastify) {
  fastify.post('/news-webhook', async (req, reply) => {
    const update = req.body || {};
    const msg = update.message;
    if (!msg || !msg.text) return { ok: true, skipped: 'no text' };

    if (String(msg.chat?.id) !== String(config.tg.chatId)) {
      fastify.log.warn({ chat_id: msg.chat?.id }, 'news-webhook from unknown chat');
      return { ok: true, skipped: 'unknown chat' };
    }

    const text = msg.text.trim();

    if (/^\/start\b/i.test(text)) {
      sendMessage(
        '*shakes out the paper* News bot online. Daily digest auto-pushes; send /news to trigger manually.',
        { botToken: config.tg.newsBotToken }
      ).catch(err => fastify.log.error({ err: err.message }, 'start reply failed'));
      return { ok: true, handled: 'start' };
    }

    if (/^\/news\b/i.test(text)) {
      pushNews({ trigger: 'manual' })
        .then(r => fastify.log.info({ picks: r.picks?.length, candidates: r.candidates }, 'news pushed'))
        .catch(err => fastify.log.error({ err: err.message }, 'pushNews failed'));
      return { ok: true, triggered: 'news' };
    }

    return { ok: true, skipped: 'unknown command' };
  });
}
