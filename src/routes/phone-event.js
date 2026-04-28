import { queries } from '../db.js';
import { maybeRespond } from '../agent/agent.js';
import { isWhitelisted } from '../agent/whitelist.js';
import { config } from '../config.js';

// POST /phone-event
// body: { app: "<package_name>", event: "foreground"|"background"|"unlock", ts?: number }
export default async function phoneEventRoute(fastify) {
  fastify.post('/phone-event', async (req, reply) => {
    const { app, event, ts, ...rest } = req.body || {};
    if (!app || !event) {
      return reply.code(400).send({ error: 'app and event are required' });
    }
    const stamp = Number(ts) || Date.now();
    const row = queries.insertEvent.run(app, event, stamp, 'tasker', JSON.stringify(rest));

    // Hard-whitelist early return: log the event but skip the LLM
    // call (saves tokens + latency).
    const appLower = String(app).toLowerCase();
    const targets = config.agent.targetApps;
    const isTarget = targets.size === 0 || targets.has(appLower);

    if (event === 'foreground' && !isWhitelisted(app) && isTarget) {
      maybeRespond({ eventId: row.lastInsertRowid, app, ts: stamp }).catch(err => {
        fastify.log.error({ err }, 'agent failed');
      });
    }

    return { ok: true, eventId: row.lastInsertRowid, whitelisted: isWhitelisted(app) };
  });
}
