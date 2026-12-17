'use strict';

const path = require('path');
const express = require('express');
const NewsService = require('./newsService');
const { SUPPORTED_LANGS, rankByInterests } = require('./newsService');
const OpinionService = require('./opinionService');
const NotificationService = require('./notificationService');
const CreatorService = require('./creatorService');
const RegionalService = require('./regionalService');
const CommentService = require('./commentService');
const { CATEGORIES } = require('./classify');

const PORT = process.env.PORT || 4599;
const HOST = process.env.HOST || '127.0.0.1';
// Wallets, creators, comments and notifications live here. On a host with a
// persistent disk (Render/Railway/Fly), point DATA_DIR at the mounted volume.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const ADMIN_KEY = String(process.env.ADMIN_KEY || '');
// Dev-only: auto-approve submitted opinions so the full earn flow (wallet
// credit + earning notification) can be demonstrated on local data.
// Never active in production.
const SIMULATE_REVIEWS =
  process.env.SIMULATE_REVIEWS === '1' && process.env.NODE_ENV !== 'production';
const SIMULATE_REVIEW_DELAY_MS = Number(process.env.SIMULATE_REVIEW_DELAY_MS || 8000);

const service = new NewsService();
const opinions = new OpinionService({ dataPath: path.join(DATA_DIR, 'opinions.json') });
const notifications = new NotificationService({
  dataPath: process.env.NOTIFICATIONS_DATA_PATH || path.join(DATA_DIR, 'notifications.json'),
});
const creators = new CreatorService({ dataPath: path.join(DATA_DIR, 'creators.json') });
const regional = new RegionalService({ newsService: service });
const comments = new CommentService({ dataPath: path.join(DATA_DIR, 'comments.json') });

// Approved creator blogs join the aggregator as regular feeds.
service.setExtraFeeds(() => creators.getFeeds());

// Earning events (approve / reject / payout) become notifications.
opinions.onEvent = (evt) => {
  try {
    notifications.handleOpinionEvent(evt);
  } catch (err) {
    console.error('notification from opinion event failed:', err.message || err);
  }
};

// Creator revenue (story views/engagements + creator payouts) notifies too.
creators.onEvent = (evt) => {
  try {
    notifications.handleCreatorEvent(evt);
  } catch (err) {
    console.error('notification from creator event failed:', err.message || err);
  }
};

function handleOpinionError(err, res) {
  const status = err.statusCode || 400;
  res.status(status).json({ error: err.message || 'Request failed' });
}

async function ensureOpinionPrompts(lang = 'en') {
  const requested = SUPPORTED_LANGS.includes(lang) ? lang : 'en';
  const [enSnap, langSnap] = await Promise.all([
    service.refresh(),
    requested === 'en' ? service.refresh() : service.refresh({ lang: requested }),
  ]);
  // Requested-language prompts first so they are not crowded out by the English cap.
  return opinions.ensurePrompts([...langSnap.articles.slice(0, 12), ...enSnap.articles]);
}

function langOf(req) {
  const raw = String((req.query && req.query.lang) || (req.body && req.body.lang) || 'en').toLowerCase();
  return SUPPORTED_LANGS.includes(raw) ? raw : 'en';
}
const app = express();
app.disable('x-powered-by');
app.use(express.json());

// Admin-only actions (moderation, demo tooling). Set ADMIN_KEY on the server;
// remote callers must send it as the x-admin-key header. Without a configured
// key, only a server bound to loopback (local development) allows admin calls:
// behind a hosting proxy the socket looks local, so the bind address decides.
function isLoopbackHost() {
  return HOST === '127.0.0.1' || HOST === 'localhost' || HOST === '::1';
}
function requireAdmin(req, res, next) {
  if (ADMIN_KEY) {
    const given = String(req.headers['x-admin-key'] || (req.body && req.body.adminKey) || '');
    if (given && given === ADMIN_KEY) return next();
    return res.status(403).json({ error: 'Admin key required' });
  }
  if (isLoopbackHost()) return next();
  return res.status(403).json({ error: 'Admin key required' });
}

// ---- API --------------------------------------------------------------------

app.get('/api/health', async (req, res) => {
  const snap = await service.refresh();
  await service.refresh({ lang: 'hi' });
  const languages = {};
  for (const code of SUPPORTED_LANGS) {
    const s = service.getSnapshot(code);
    languages[code] = { articles: s.articles.length, generatedAt: s.generatedAt };
  }
  languages.en = { articles: snap.articles.length, generatedAt: snap.generatedAt };
  res.json({
    ok: true,
    articles: snap.articles.length,
    generatedAt: snap.generatedAt,
    lastRefreshAt: snap.lastRefreshAt,
    sourceStatus: snap.sourceStatus,
    errors: snap.errors,
    categories: snap.categories,
    languages,
  });
});

app.get('/api/categories', async (req, res) => {
  const lang = langOf(req);
  const snap = await service.refresh({ lang });
  res.json({
    categories: CATEGORIES.map((c) => ({
      id: c.toLowerCase(),
      name: c,
      count: snap.categories[c] || 0,
    })),
    generatedAt: snap.generatedAt,
    lang,
  });
});

app.get('/api/news', async (req, res) => {
  const { category = 'all', q = '', limit = '60', offset = '0', sort = 'newest', interests = '' } = req.query;
  const lang = langOf(req);
  const snap = await service.refresh({ lang });
  let articles = snap.articles;

  if (category && category !== 'all') {
    articles = articles.filter((a) => a.category.toLowerCase() === category.toLowerCase());
  }
  if (q && q.trim()) {
    const qLower = q.trim().toLowerCase();
    articles = articles.filter((a) => `${a.title} ${a.short} ${a.source}`.toLowerCase().includes(qLower));
  }
  if (sort === 'oldest') {
    articles = [...articles].sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
  }
  if (interests) {
    articles = rankByInterests(articles, interests);
  }

  const lim = Math.min(Math.max(parseInt(limit, 10) || 60, 1), 100);
  const off = Math.max(parseInt(offset, 10) || 0, 0);
  res.json({
    generatedAt: snap.generatedAt,
    sourceStatus: snap.sourceStatus,
    total: articles.length,
    limit: lim,
    offset: off,
    lang,
    articles: articles.slice(off, off + lim),
  });
});

app.get('/api/search', async (req, res) => {
  const q = req.query.q || '';
  const lang = langOf(req);
  await service.refresh({ lang });
  const results = service.search(q, 40, lang);
  res.json({ query: q, count: results.length, lang, articles: results });
});

app.get('/api/article/:id', async (req, res) => {
  await service.refresh();
  let article = service.byId(req.params.id);
  if (!article) {
    await service.refresh({ lang: 'hi' });
    article = service.byId(req.params.id);
  }
  if (!article) return res.status(404).json({ error: 'Not found' });
  res.json({ article });
});

app.post('/api/refresh', async (req, res) => {
  const lang = langOf(req);
  const snap = await service.refresh({ force: true });
  const langSnap = lang === 'en' ? snap : await service.refresh({ force: true, lang });
  opinions.ensurePrompts([...langSnap.articles.slice(0, 12), ...snap.articles]);
  res.json({
    ok: true,
    articles: snap.articles.length,
    lang,
    langArticles: langSnap.articles.length,
    generatedAt: snap.generatedAt,
    sourceStatus: snap.sourceStatus,
    errors: snap.errors,
  });
});

app.get('/api/categories/:id', async (req, res) => {
  const lang = langOf(req);
  const snap = await service.refresh({ lang });
  const id = req.params.id.toLowerCase();
  const name = CATEGORIES.find((c) => c.toLowerCase() === id);
  if (!name) return res.status(404).json({ error: 'Unknown category' });
  const articles = snap.articles.filter((a) => a.category.toLowerCase() === id);
  res.json({ category: name, count: articles.length, articles: articles.slice(0, 60) });
});

// ---- Regional news (state + city for a location) -----------------------------

app.get('/api/regions', (req, res) => {
  res.json({ regions: regional.getRegions() });
});

app.get('/api/geo/reverse', (req, res) => {
  try {
    res.json(regional.reverseGeocode(req.query.lat, req.query.lon));
  } catch (err) { handleOpinionError(err, res); }
});

app.get('/api/regional', async (req, res) => {
  try {
    res.json(await regional.getNews({ state: req.query.state, city: req.query.city }));
  } catch (err) { handleOpinionError(err, res); }
});

// ---- Paid opinions -----------------------------------------------------------

app.get('/api/opinions', async (req, res) => {
  try {
    const lang = langOf(req);
    await ensureOpinionPrompts(lang);
    res.json(opinions.getOverview(lang));
  } catch (err) { handleOpinionError(err, res); }
});

app.get('/api/opinions/prompts', async (req, res) => {
  try {
    const lang = langOf(req);
    await ensureOpinionPrompts(lang);
    const prompts = opinions.getPrompts(lang);
    res.json({ prompts, count: prompts.length, lang });
  } catch (err) { handleOpinionError(err, res); }
});

app.get('/api/opinions/me', async (req, res) => {
  try {
    res.json(opinions.getMe());
  } catch (err) { handleOpinionError(err, res); }
});

app.get('/api/opinions/leaderboard', async (req, res) => {
  try {
    res.json({ leaderboard: opinions.getLeaderboard() });
  } catch (err) { handleOpinionError(err, res); }
});

// Readers react to opinions: enough likes + distinct repliers approves them.
app.get('/api/opinions/community', (req, res) => {
  const limit = parseInt(req.query.limit, 10) || 30;
  res.json({ opinions: opinions.getCommunityOpinions({ limit }), rules: opinions.getCommunityRules() });
});

app.post('/api/opinions/:id/like', (req, res) => {
  try {
    const { viewer } = req.body || {};
    res.json(opinions.likeOpinion(req.params.id, viewer));
  } catch (err) { handleOpinionError(err, res); }
});

app.post('/api/opinions/:id/reply', (req, res) => {
  try {
    const { viewer, text } = req.body || {};
    res.json(opinions.replyToOpinion(req.params.id, { viewer, text }));
  } catch (err) { handleOpinionError(err, res); }
});

app.post('/api/opinions/submit', async (req, res) => {
  try {
    const { promptId, text } = req.body || {};
    const submission = opinions.submitOpinion({ promptId, text });
    if (SIMULATE_REVIEWS) {
      // Pretend a moderator approves it a few seconds later: credits the
      // wallet and emits the earning notification through the normal flow.
      const timer = setTimeout(() => {
        try {
          opinions.reviewSubmission(submission.id, { action: 'approve' });
          console.log(`[simulate] approved opinion ${submission.id}`);
        } catch (err) {
          console.error('[simulate] review failed:', err.message || err);
        }
      }, SIMULATE_REVIEW_DELAY_MS);
      if (typeof timer.unref === 'function') timer.unref();
    }
    res.status(201).json({ submission, me: opinions.getMe(), prompts: opinions.getPrompts(langOf(req)) });
  } catch (err) { handleOpinionError(err, res); }
});

app.post('/api/opinions/:id/review', requireAdmin, async (req, res) => {
  try {
    const { action, reason } = req.body || {};
    const submission = opinions.reviewSubmission(req.params.id, { action, reason });
    res.json({ submission, me: opinions.getMe(), prompts: opinions.getPrompts(langOf(req)) });
  } catch (err) { handleOpinionError(err, res); }
});

app.post('/api/opinions/payout', async (req, res) => {
  try {
    const { amountPoints, method, destination } = req.body || {};
    const payout = opinions.requestPayout({ amountPoints, method, destination });
    res.status(201).json({ payout, me: opinions.getMe() });
  } catch (err) { handleOpinionError(err, res); }
});

// ---- Reader comments ("your opinion") --------------------------------------------

app.get('/api/comments', (req, res) => {
  const articleId = String(req.query.articleId || '');
  res.json({ articleId, count: comments.countFor(articleId), comments: comments.list(articleId) });
});

app.post('/api/comments', (req, res) => {
  try {
    const { articleId, name, text } = req.body || {};
    const comment = comments.add({ articleId, name, text });
    res.status(201).json({ comment, count: comments.countFor(comment.articleId) });
  } catch (err) { handleOpinionError(err, res); }
});

// ---- Creator program -----------------------------------------------------------

function viewerOf(req) {
  const raw = (req.body && req.body.viewer) || req.get('x-viewer') || `${req.ip}|${req.get('user-agent') || ''}`;
  return String(raw).slice(0, 200);
}

app.get('/api/creators', (req, res) => {
  const status = req.query.status ? String(req.query.status) : null;
  res.json({ creators: creators.list(status) });
});

app.post('/api/creators/submit', async (req, res) => {
  try {
    const creator = await creators.submit(req.body || {});
    res.status(201).json({ creator });
  } catch (err) { handleOpinionError(err, res); }
});

app.post('/api/creators/:id/review', requireAdmin, async (req, res) => {
  try {
    const { action, reason } = req.body || {};
    const creator = creators.review(req.params.id, { action, reason });
    if (creator.status === 'approved') {
      // Surface the new source in the feed immediately.
      try { await service.refresh({ force: true, lang: creator.lang }); } catch { /* ignore */ }
    }
    res.json({ creator });
  } catch (err) { handleOpinionError(err, res); }
});

app.get('/api/creators/dashboard', (req, res) => {
  try {
    res.json(creators.dashboard(String(req.query.sourceId || '')));
  } catch (err) { handleOpinionError(err, res); }
});

app.post('/api/creators/payout', (req, res) => {
  try {
    const { sourceId, amountPoints, method, destination } = req.body || {};
    const payout = creators.requestPayout({ sourceId, amountPoints, method, destination });
    res.status(201).json({ payout, dashboard: creators.dashboard(sourceId) });
  } catch (err) { handleOpinionError(err, res); }
});

// Views & engagement on stories (only creator-owned sources earn, deduped server-side).
app.post('/api/track', (req, res) => {
  try {
    const { articleId, type } = req.body || {};
    const article = articleId ? service.byId(String(articleId)) : null;
    if (!article) return res.json({ credited: false, reason: 'unknown-article' });
    const result = creators.recordEvent({
      sourceId: article.sourceId,
      articleId: article.id,
      type: type || 'view',
      viewer: viewerOf(req),
    });
    res.json(result);
  } catch (err) { handleOpinionError(err, res); }
});

// ---- Notifications & Web Push --------------------------------------------------

app.get('/api/notifications', (req, res) => {
  const limit = parseInt(req.query.limit, 10) || 50;
  res.json({ notifications: notifications.list(limit), unreadCount: notifications.unreadCount() });
});

app.get('/api/notifications/unread-count', (req, res) => {
  res.json({ unreadCount: notifications.unreadCount() });
});

app.post('/api/notifications/:id/read', (req, res) => {
  try {
    const notif = notifications.markRead(req.params.id);
    res.json({ notification: notif, unreadCount: notifications.unreadCount() });
  } catch (err) { handleOpinionError(err, res); }
});

app.post('/api/notifications/read-all', (req, res) => {
  notifications.markAllRead();
  res.json({ unreadCount: notifications.unreadCount() });
});

app.post('/api/notifications/test', requireAdmin, (req, res) => {
  const notif = notifications.create({
    type: 'news',
    title: '🔔 Test notification',
    body: 'Push notifications are working for Knowin.',
    url: '/',
  });
  res.status(201).json({ notification: notif, unreadCount: notifications.unreadCount() });
});

// The web version was removed; the API is what the Android app talks to.
app.get('/', (req, res) => {
  res.json({ name: 'Knowin', platform: 'android', api: '/api/health' });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  // eslint-disable-next-line no-unused-vars
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Internal server error' });
});

const server = app.listen(PORT, HOST, async () => {
  console.log(`Knowin running at http://${HOST}:${PORT}`);
  // Kick off initial refresh in background
  service.refresh({ force: true }).then((snap) => {
    console.log(`Initial load: ${snap.articles.length} articles (${Object.keys(snap.sourceStatus).length} sources)`);
    const prompts = opinions.ensurePrompts(snap.articles);
    console.log(`Paid opinions: ${prompts.length} active prompts`);
    notifications.onNewsRefreshed(snap.articles);
    notifications.startNewsWatcher(() => service.getAll());
    service.refresh({ lang: 'hi' }).then((hiSnap) => {
      console.log(`Hindi load: ${hiSnap.articles.length} articles`);
      opinions.ensurePrompts(hiSnap.articles);
    }).catch((err) => console.error('Hindi initial refresh failed:', err));
  }).catch((err) => console.error('Initial refresh failed:', err));
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use — is another instance running?`);
    process.exit(1);
  }
  throw err;
});

// Background refresh every 10 minutes
setInterval(() => {
  service
    .refresh()
    .then(async (snap) => {
      const hiSnap = await service.refresh({ lang: 'hi' });
      opinions.ensurePrompts([...hiSnap.articles.slice(0, 12), ...snap.articles]);
    })
    .catch((err) => console.error('Background refresh failed:', err));
}, 10 * 60 * 1000);

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
