// Usage:
//   node scripts/test-news.js dry    — don't push to TG, just print
//   node scripts/test-news.js send   — push for real (will markPushed)
//   node scripts/test-news.js fetch  — only run fetchAllSources, no LLM
import { pushNews } from '../src/agent/news-agent.js';
import { fetchAllSources } from '../src/agent/news-sources.js';

const mode = process.argv[2] || 'dry';

if (mode === 'fetch') {
  const { items, errors } = await fetchAllSources();
  const bySource = {};
  for (const it of items) {
    bySource[it.source] = (bySource[it.source] || 0) + 1;
  }
  console.log('fetched counts:', bySource);
  console.log('errors:', errors);
  console.log('\n--- first 3 titles per source ---');
  const seen = {};
  for (const it of items) {
    seen[it.source] = (seen[it.source] || 0) + 1;
    if (seen[it.source] <= 3) {
      console.log(`[${it.source}] ${it.title}`);
      console.log(`    ${it.url}`);
    }
  }
  process.exit(0);
}

console.log(`mode: ${mode}`);
const t0 = Date.now();
const result = await pushNews({ dryRun: mode === 'dry' });
console.log(`\ntook ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log('fetched:', result.fetched);
console.log('candidates:', result.candidates);
console.log('picks:', result.picks?.length || 0);
if (result.errors?.length) console.log('source errors:', result.errors);
console.log('\n--- pushed text ---');
console.log(result.text);
console.log('--------------------');
if (mode === 'dry') console.log('(dry run, not sent to TG, not markPushed)');
else console.log(`sent to TG, message_id=${result.tg_message_id}`);
