import { pushNews } from '../agent/news-agent.js';

// POST /news-trigger
// Called by a scheduled phone-side trigger (e.g. "every morning at 7:50").
// Runs async, returns immediately.
export default async function newsRoute(fastify) {
  fastify.post('/news-trigger', async (req, reply) => {
    const source = req.body?.source || 'scheduler';
    pushNews({ trigger: 'schedule' })
      .then(r => fastify.log.info({ picks: r.picks?.length, candidates: r.candidates, fetched: r.fetched }, 'news pushed'))
      .catch(err => fastify.log.error({ err: err.message }, 'pushNews failed'));
    return { ok: true, triggered: 'news', source };
  });
}
