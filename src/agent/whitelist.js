// Apps that NEVER trigger the agent — they are not candidates in any
// context. Events are still logged so you can see usage patterns,
// but the LLM call is skipped (saves tokens + latency).
//
// Customize freely. Keep system / launcher / IME apps in here so a
// foreground event from "the user opened settings" doesn't burn a
// model call.
export const HARD_WHITELIST = new Set([
  // AI chat clients (you probably don't want the agent shaming
  // the user for talking to other LLMs)
  'com.openai.chatgpt',
  'com.anthropic.claude',
  'com.google.android.apps.bard',
  'com.google.android.apps.ai',
  'com.microsoft.bing',
  'com.perplexity.app',

  // IMEs
  'com.google.android.inputmethod',
  'com.google.android.inputmethod.pinyin',

  // Launchers / home screens
  'com.android.launcher',
  'com.android.launcher3',

  // System apps
  'com.android.settings',
  'com.android.phone',
  'com.android.dialer',
  'com.android.mms',
  'com.android.camera',

  // Dev / work tooling
  'com.termux',
  'com.juicessh.app',
  'com.connectbot',
  'com.microsoft.vscode',
  'dev.cursor.cursor',
]);

export function isWhitelisted(app) {
  if (!app) return false;
  return HARD_WHITELIST.has(app.toLowerCase());
}
