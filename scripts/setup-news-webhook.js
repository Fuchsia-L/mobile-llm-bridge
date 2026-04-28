// One-shot helper to register the news-bot webhook with Telegram.
// Usage: node scripts/setup-news-webhook.js <full-webhook-url>
// Example:
//   node scripts/setup-news-webhook.js https://your-bridge.example.com/news-webhook
//
// Prerequisites:
//   - .env has TELEGRAM_NEWS_BOT_TOKEN set
//   - The corresponding bot exists in @BotFather
import { setWebhook } from '../src/channels/telegram.js';
import { config } from '../src/config.js';

const url = process.argv[2];
if (!url) {
  console.error('Usage: node scripts/setup-news-webhook.js <webhook-url>');
  process.exit(1);
}
if (!config.tg.newsBotToken) {
  console.error('TELEGRAM_NEWS_BOT_TOKEN missing in .env');
  process.exit(1);
}

const result = await setWebhook(url, { botToken: config.tg.newsBotToken });
console.log(JSON.stringify(result, null, 2));
