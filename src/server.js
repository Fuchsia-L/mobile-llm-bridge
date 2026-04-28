import Fastify from 'fastify';
import { config } from './config.js';
import './db.js';
import phoneEventRoute from './routes/phone-event.js';
import tgWebhookRoute from './routes/tg-webhook.js';
import heartbeatRoute from './routes/heartbeat.js';
import newsRoute from './routes/news.js';
import newsWebhookRoute from './routes/news-webhook.js';

const app = Fastify({ logger: { level: 'info' } });

app.get('/health', async () => ({ ok: true, ts: Date.now(), tz: config.tz }));

await app.register(phoneEventRoute);
await app.register(tgWebhookRoute);
await app.register(heartbeatRoute);
await app.register(newsRoute);
await app.register(newsWebhookRoute);

try {
  await app.listen({ port: config.server.port, host: config.server.host });
  app.log.info(`mobile-llm-bridge on http://${config.server.host}:${config.server.port}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
