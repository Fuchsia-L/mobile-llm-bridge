// Pull articles from a few RSS / scraped sources, normalize to
//   { source, title, url, summary, published_at }.
// Each source fails independently — one bad fetch does not block
// the others. No npm parser dep; tiny hand-rolled XML extraction.

const UA = 'Mozilla/5.0 (compatible; MobileLLMBridgeBot/1.0)';
const FETCH_TIMEOUT = 30000;

async function fetchText(url) {
  const res = await fetch(url, {
    headers: {
      'user-agent': UA,
      'accept': 'application/rss+xml, application/atom+xml, text/xml, text/html, */*',
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

function decodeEntities(s) {
  if (!s) return '';
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function stripTags(s) {
  return decodeEntities(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractTag(block, tag) {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i');
  const m = block.match(re);
  return m ? decodeEntities(m[1]).trim() : null;
}

function extractAtomLink(block) {
  const alt = block.match(/<link[^>]+rel=["']alternate["'][^>]+href=["']([^"']+)["']/i);
  if (alt) return alt[1];
  const any = block.match(/<link[^>]+href=["']([^"']+)["']/i);
  return any ? any[1] : null;
}

function parseFeedXml(xml, source) {
  const items = [];
  const blocks = [
    ...(xml.match(/<item\b[\s\S]*?<\/item>/gi) || []),
    ...(xml.match(/<entry\b[\s\S]*?<\/entry>/gi) || []),
  ];
  for (const block of blocks) {
    const title = stripTags(extractTag(block, 'title'));
    let link = extractTag(block, 'link');
    if (!link || link.startsWith('<')) link = extractAtomLink(block);
    const descRaw =
      extractTag(block, 'description') ||
      extractTag(block, 'summary') ||
      extractTag(block, 'content:encoded') ||
      extractTag(block, 'content');
    const summary = stripTags(descRaw).slice(0, 600);
    const pubStr =
      extractTag(block, 'pubDate') ||
      extractTag(block, 'published') ||
      extractTag(block, 'updated') ||
      extractTag(block, 'dc:date');
    const published_at = pubStr ? (Date.parse(pubStr) || null) : null;
    if (title && link) {
      items.push({ source, title, url: link.trim(), summary, published_at });
    }
  }
  return items;
}

async function fetchRss(url, source) {
  const xml = await fetchText(url);
  return parseFeedXml(xml, source);
}

async function fetchLessWrong() {
  // curated-rss = hand-curated, much higher signal than /all.
  return fetchRss('https://www.lesswrong.com/feed.xml?view=curated-rss', 'lesswrong');
}

async function fetchNature() {
  return fetchRss('https://www.nature.com/nature.rss', 'nature');
}

async function fetchOpenAI() {
  // The path moved at some point; try /news first, fall back to /blog.
  try {
    return await fetchRss('https://openai.com/news/rss.xml', 'openai');
  } catch {
    return fetchRss('https://openai.com/blog/rss.xml', 'openai');
  }
}

async function fetchAnthropic() {
  // No official RSS; scrape /news listing.
  const html = await fetchText('https://www.anthropic.com/news');
  const items = [];
  const seen = new Set();
  const linkRe = /<a\b[^>]*href=["'](\/news\/[^"'?#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = linkRe.exec(html)) !== null) {
    const path = m[1];
    if (seen.has(path)) continue;
    seen.add(path);
    const inner = m[2];
    let title = null;
    const h = inner.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
    if (h) title = stripTags(h[1]);
    if (!title) title = stripTags(inner).slice(0, 200);
    if (!title || title.length < 4) continue;
    items.push({
      source: 'anthropic',
      title,
      url: 'https://www.anthropic.com' + path,
      summary: '',
      published_at: null,
    });
    if (items.length >= 20) break;
  }
  return items;
}

// Per-source cap (descending by published_at).
// Some feeds dump hundreds of historical entries — capping keeps the
// LLM filter prompt bounded.
const PER_SOURCE_CAP = {
  lesswrong: 15,
  nature: 25,
  openai: 15,
  anthropic: 15,
};

function capAndSort(items, cap) {
  return items
    .sort((a, b) => (b.published_at || 0) - (a.published_at || 0))
    .slice(0, cap);
}

const SOURCES = [
  { name: 'lesswrong', fn: fetchLessWrong },
  { name: 'nature', fn: fetchNature },
  { name: 'openai', fn: fetchOpenAI },
  { name: 'anthropic', fn: fetchAnthropic },
];

export async function fetchAllSources() {
  const results = await Promise.allSettled(SOURCES.map(s => s.fn()));
  const items = [];
  const errors = [];
  results.forEach((r, i) => {
    const name = SOURCES[i].name;
    if (r.status === 'fulfilled') {
      const cap = PER_SOURCE_CAP[name] || 20;
      items.push(...capAndSort(r.value, cap));
    } else {
      errors.push({ source: name, error: r.reason?.message || String(r.reason) });
    }
  });
  return { items, errors };
}
