import { queries } from '../db.js';
import { config } from '../config.js';
import { handleReply } from '../agent/agent.js';

// POST /tg-webhook — primary bot webhook.
// The optional news bot uses /news-webhook on a different bot token,
// completely independent from this route.
export default async function tgWebhookRoute(fastify) {
  fastify.post('/tg-webhook', async (req, reply) => {
    const update = req.body || {};
    const msg = update.message;
    if (!msg || !msg.text) return { ok: true, skipped: 'no text' };

    if (String(msg.chat?.id) !== String(config.tg.chatId)) {
      fastify.log.warn({ chat_id: msg.chat?.id }, 'reply from unknown chat');
      return { ok: true, skipped: 'unknown chat' };
    }

    queries.insertReply.run(null, Date.now(), msg.text, null);
    handleReply(msg.text).catch(err => fastify.log.error({ err }, 'handleReply failed'));

    return { ok: true };
  });
}
