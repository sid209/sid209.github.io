-- Knowin Cloudflare D1 schema ( Workers + D1 port of server/data/*.json )

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'Guest Reader',
  balance_points INTEGER NOT NULL DEFAULT 0,
  total_earned_points INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS prompts (
  id TEXT PRIMARY KEY,
  article_id TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  short TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  image TEXT,
  category TEXT NOT NULL DEFAULT 'World',
  source TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT 'en',
  question TEXT NOT NULL,
  reward_points INTEGER NOT NULL DEFAULT 40,
  total_spots INTEGER NOT NULL DEFAULT 15,
  claimed_spots INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_prompts_status_lang ON prompts(status, lang, created_at DESC);

CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  prompt_id TEXT NOT NULL,
  article_id TEXT NOT NULL,
  article_title TEXT NOT NULL,
  category TEXT NOT NULL,
  text TEXT NOT NULL,
  words INTEGER NOT NULL DEFAULT 0,
  chars INTEGER NOT NULL DEFAULT 0,
  quality_score INTEGER NOT NULL DEFAULT 0,
  quality_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending',
  reward_points INTEGER NOT NULL DEFAULT 0,
  reward_earned INTEGER NOT NULL DEFAULT 0,
  review_note TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_submissions_prompt ON submissions(prompt_id, status);
CREATE INDEX IF NOT EXISTS idx_submissions_created ON submissions(created_at DESC);

CREATE TABLE IF NOT EXISTS opinion_likes (
  submission_id TEXT NOT NULL,
  viewer TEXT NOT NULL,
  PRIMARY KEY (submission_id, viewer)
);

CREATE TABLE IF NOT EXISTS opinion_replies (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL,
  viewer TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_opinion_replies_sub ON opinion_replies(submission_id, created_at);

CREATE TABLE IF NOT EXISTS opinion_payouts (
  id TEXT PRIMARY KEY,
  amount_points INTEGER NOT NULL,
  amount_inr REAL NOT NULL,
  method TEXT NOT NULL,
  destination TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'processing',
  eta TEXT NOT NULL DEFAULT '2–3 business days',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  url TEXT,
  article_id TEXT,
  data_json TEXT,
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_type ON notifications(type, created_at DESC);

CREATE TABLE IF NOT EXISTS notification_state (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seen_articles (
  id TEXT PRIMARY KEY,
  seen_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS creator_earning_pending (
  creator_id TEXT PRIMARY KEY,
  points INTEGER NOT NULL DEFAULT 0,
  events INTEGER NOT NULL DEFAULT 0,
  since TEXT,
  article_id TEXT
);

CREATE TABLE IF NOT EXISTS creator_earning_last (
  creator_id TEXT PRIMARY KEY,
  at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS creators (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  site_url TEXT NOT NULL,
  feed_url TEXT UNIQUE NOT NULL,
  lang TEXT NOT NULL DEFAULT 'en',
  category TEXT NOT NULL DEFAULT 'World',
  description TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reason TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  feed_title TEXT NOT NULL DEFAULT '',
  earned_points INTEGER NOT NULL DEFAULT 0,
  withdrawn_points INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  engagements INTEGER NOT NULL DEFAULT 0,
  events_json TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_creators_email ON creators(email, status);
CREATE INDEX IF NOT EXISTS idx_creators_status ON creators(status);

CREATE TABLE IF NOT EXISTS creator_payouts (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL,
  amount_points INTEGER NOT NULL,
  method TEXT NOT NULL,
  destination TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'processing',
  eta TEXT NOT NULL DEFAULT '2–3 business days',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_creator_payouts_creator ON creator_payouts(creator_id, created_at DESC);

CREATE TABLE IF NOT EXISTS creator_seen (
  seen_key TEXT PRIMARY KEY,
  day TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_creator_seen_day ON creator_seen(day);

CREATE TABLE IF NOT EXISTS creator_daily_views (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  day TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_creator_daily_views_day ON creator_daily_views(day);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT 'Reader',
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comments_article ON comments(article_id, created_at DESC);

CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,
  lang TEXT NOT NULL,
  title TEXT NOT NULL,
  short TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  source_id TEXT NOT NULL DEFAULT '',
  source_home TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'World',
  url TEXT NOT NULL DEFAULT '',
  image TEXT,
  date TEXT,
  words INTEGER NOT NULL DEFAULT 0,
  tags_json TEXT NOT NULL DEFAULT '[]',
  rank INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_articles_lang_rank ON articles(lang, rank);

CREATE TABLE IF NOT EXISTS cache_meta (
  lang TEXT PRIMARY KEY,
  generated_at TEXT,
  source_status_json TEXT NOT NULL DEFAULT '{}',
  errors_json TEXT NOT NULL DEFAULT '[]',
  last_refresh_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS regional_cache (
  cache_key TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  payload_json TEXT NOT NULL
);
