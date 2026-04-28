import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const DB_PATH = 'data/bridge.db';
mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');

// `responses` was historically called `shames` — kept the table name
// generic now. Rows here represent any agent decision (push, reply,
// skip, error) tied to either a phone event or a user reply.
db.exec(`
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app TEXT NOT NULL,
    event TEXT NOT NULL,
    ts INTEGER NOT NULL,
    source TEXT DEFAULT 'tasker',
    raw TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);
  CREATE INDEX IF NOT EXISTS idx_events_app_ts ON events(app, ts);

  CREATE TABLE IF NOT EXISTS responses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trigger_event_id INTEGER,
    ts INTEGER NOT NULL,
    app TEXT NOT NULL,
    action TEXT NOT NULL,
    message TEXT,
    reason TEXT,
    model TEXT,
    tg_message_id INTEGER,
    FOREIGN KEY (trigger_event_id) REFERENCES events(id)
  );
  CREATE INDEX IF NOT EXISTS idx_responses_ts ON responses(ts);

  CREATE TABLE IF NOT EXISTS replies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    response_id INTEGER,
    ts INTEGER NOT NULL,
    text TEXT NOT NULL,
    classified_as TEXT,
    FOREIGN KEY (response_id) REFERENCES responses(id)
  );

  CREATE TABLE IF NOT EXISTS allowlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app TEXT NOT NULL,
    until_ts INTEGER NOT NULL,
    reason TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_allowlist_app_until ON allowlist(app, until_ts);

  CREATE TABLE IF NOT EXISTS news_seen (
    url TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    source TEXT NOT NULL,
    summary TEXT,
    published_at INTEGER,
    first_seen_ts INTEGER NOT NULL,
    pushed INTEGER NOT NULL DEFAULT 0,
    pushed_ts INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_news_seen_pushed ON news_seen(pushed, first_seen_ts);

  CREATE TABLE IF NOT EXISTS news_pushes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    trigger TEXT,
    text TEXT NOT NULL,
    picks_json TEXT,
    tg_message_id INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_news_pushes_ts ON news_pushes(ts);
`);

export const queries = {
  insertEvent: db.prepare(`
    INSERT INTO events (app, event, ts, source, raw)
    VALUES (?, ?, ?, ?, ?)
  `),

  insertResponse: db.prepare(`
    INSERT INTO responses (trigger_event_id, ts, app, action, message, reason, model, tg_message_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `),

  insertReply: db.prepare(`
    INSERT INTO replies (response_id, ts, text, classified_as)
    VALUES (?, ?, ?, ?)
  `),

  insertAllow: db.prepare(`
    INSERT INTO allowlist (app, until_ts, reason)
    VALUES (?, ?, ?)
  `),

  isAllowed: db.prepare(`
    SELECT 1 AS ok FROM allowlist
    WHERE app = ? AND until_ts > ?
    LIMIT 1
  `),

  responseCountLastHour: db.prepare(`
    SELECT COUNT(*) as n FROM responses
    WHERE action = 'push' AND ts > ?
  `),

  recentResponses: db.prepare(`
    SELECT * FROM responses
    WHERE action = 'push' AND ts > ?
    ORDER BY ts DESC
    LIMIT ?
  `),

  recentOutgoing: db.prepare(`
    SELECT * FROM responses
    WHERE action IN ('push','reply') AND ts > ?
    ORDER BY ts ASC
  `),

  eventsInWindow: db.prepare(`
    SELECT * FROM events
    WHERE app = ? AND ts BETWEEN ? AND ?
    ORDER BY ts ASC
  `),

  recentEventsAllApps: db.prepare(`
    SELECT * FROM events
    WHERE ts > ?
    ORDER BY ts ASC
  `),

  upsertNewsSeen: db.prepare(`
    INSERT INTO news_seen (url, title, source, summary, published_at, first_seen_ts)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(url) DO NOTHING
  `),

  listUnpushedNews: db.prepare(`
    SELECT url, title, source, summary, published_at, first_seen_ts
    FROM news_seen
    WHERE pushed = 0 AND first_seen_ts > ?
    ORDER BY first_seen_ts DESC
  `),

  markNewsPushed: db.prepare(`
    UPDATE news_seen SET pushed = 1, pushed_ts = ? WHERE url = ?
  `),

  insertNewsPush: db.prepare(`
    INSERT INTO news_pushes (ts, trigger, text, picks_json, tg_message_id)
    VALUES (?, ?, ?, ?, ?)
  `),

  recentNewsPushes: db.prepare(`
    SELECT ts, trigger, text, picks_json
    FROM news_pushes
    WHERE ts > ?
    ORDER BY ts DESC
    LIMIT ?
  `),
};
