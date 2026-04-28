import 'dotenv/config';

const required = (name) => {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env: ${name}`);
  return v;
};

const splitList = (s) =>
  (s || '')
    .split(',')
    .map(x => x.trim().toLowerCase())
    .filter(Boolean);

export const config = {
  tg: {
    token: required('TELEGRAM_BOT_TOKEN'),
    chatId: required('TELEGRAM_CHAT_ID'),
    newsBotToken: process.env.TELEGRAM_NEWS_BOT_TOKEN || '',
    apiBase: 'https://api.telegram.org',
  },
  claude: {
    proxyUrl: process.env.CLAUDE_PROXY_URL || 'http://localhost:8765',
    proxyKey: required('CLAUDE_PROXY_KEY'),
    model: process.env.CLAUDE_MODEL || 'claude-opus-4-7',
    sonnetModel: process.env.CLAUDE_SONNET_MODEL || 'claude-sonnet-4-6',
  },
  server: {
    port: Number(process.env.PORT || 3001),
    host: process.env.HOST || '127.0.0.1',
  },
  agent: {
    // Display names interpolated into prompts.
    agentName: process.env.AGENT_NAME || 'Assistant',
    userName: process.env.USER_NAME || 'User',
    // Optional persona block. If empty, a minimal generic fallback is used.
    persona: process.env.AGENT_PERSONA || '',
    // Target app package names that *should* trigger the agent.
    // Empty list = no extra restriction (agent decides for any
    // non-whitelisted app).
    targetApps: new Set(splitList(process.env.TARGET_APPS)),
    responseRateLimitPerHour: Number(process.env.RESPONSE_RATE_LIMIT_PER_HOUR || 2),
    backfillOnStartup: process.env.BACKFILL_ON_STARTUP === 'true',
  },
  tz: process.env.TZ || 'UTC',
};
