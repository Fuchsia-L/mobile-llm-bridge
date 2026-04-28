import { sendScheduledNudge } from '../agent/agent.js';

// POST /heartbeat-awake
// Phone-side automation pings this when the screen is still on at a
// configured time (e.g. a bedtime check). Body may include:
//   { triggerTime?: "23:00" | "23:10" | ... }
export default async function heartbeatRoute(fastify) {
  fastify.post('/heartbeat-awake', async (req, reply) => {
    const { triggerTime } = req.body || {};
    sendScheduledNudge({ triggerTime }).catch(err => {
      fastify.log.error({ err }, 'sendScheduledNudge failed');
    });
    return { ok: true, triggered: 'scheduled-nudge', triggerTime: triggerTime || null };
  });
}
