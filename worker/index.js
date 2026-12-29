import { NewsService, SUPPORTED_LANGS, rankByInterests } from './lib/newsService.js';
import { NotificationService } from './lib/notificationService.js';
import { OpinionService } from './lib/opinionService.js';
import { CreatorService } from './lib/creatorService.js';
import { CommentService } from './lib/commentService.js';
import { RegionalService } from './lib/regionalService.js';
import { CATEGORIES } from './lib/classify.js';
import { json, fail, clamp } from './lib/util.js';

const langOf = (url, body = {}) => {
  const raw = String(url.searchParams.get('lang') || body.lang || 'en').toLowerCase();
  return SUPPORTED_LANGS.includes(raw) ? raw : 'en';
};

function buildServices(env) {
  const notifications = new NotificationService(env);
  const news = new NewsService(env);
  const opinions = new OpinionService(env, notifications);
  const creators = new CreatorService(env, notifications);
  const comments = new CommentService(env);
  const regional = new RegionalService(env, news);
  news.setExtraFeeds(() => creators.getFeeds());
  return { news, opinions, notifications, creators, comments, regional };
}

async function ensureOpinionPrompts(svc, lang = 'en') {
  const requested = SUPPORTED_LANGS.includes(lang) ? lang : 'en';
  const [enSnap, langSnap] = await Promise.all([
    svc.news.refresh(),
    requested === 'en' ? svc.news.refresh() : svc.news.refresh({ lang: requested }),
  ]);
  return svc.opinions.ensurePrompts([...langSnap.articles.slice(0, 12), ...enSnap.articles]);
}

async function handleRefresh(svc, lang, force = false) {
  const snap = await svc.news.refresh({ force });
  const langSnap = lang === 'en' ? snap : await svc.news.refresh({ force, lang });
  await svc.opinions.ensurePrompts([...langSnap.articles.slice(0, 12), ...snap.articles]);
  await svc.notifications.onNewsRefreshed([...snap.articles, ...langSnap.articles]);
  return { snap, langSnap };
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (err) {
      const status = err?.statusCode || 500;
      if (status >= 500) console.error('Knowin worker error:', err);
      return json({ error: err?.message && status < 500 ? err.message : 'Internal server error' }, status);
    }
  },

  // Cron trigger (every 10 min): refreshes news, prompts and notification digests.
  async scheduled(_controller, env) {
    const svc = buildServices(env);
    // Sequential to avoid triggering publisher rate limits across languages.
    for (const lang of ['en', 'hi']) {
      try {
        await handleRefresh(svc, lang, true);
      } catch (err) {
        console.error(`Cron refresh failed for ${lang}:`, err?.message || err);
      }
    }
  },
};

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const svc = buildServices(env);
  const ADMIN_KEY = String(env.ADMIN_KEY || '');
  let body = {};
  if (method === 'POST' || method === 'PUT') {
    try { body = await request.json(); } catch { body = {}; }
  }
  const requireAdmin = () => {
    if (!ADMIN_KEY) throw fail('Admin key required', 403);
    const given = String(request.headers.get('x-admin-key') || body.adminKey || '');
    if (given !== ADMIN_KEY) throw fail('Admin key required', 403);
  };
  const viewerOf = () => String(body.viewer || request.headers.get('x-viewer') ||
    `${request.headers.get('cf-connecting-ip') || 'ip'}|${request.headers.get('user-agent') || ''}`).slice(0, 200);

  // ---- Health & categories ----
  if (path === '/' && method === 'GET') return json({ name: 'Knowin', platform: 'android', api: '/api/health' });
  if (path === '/api/health' && method === 'GET') {
    await svc.news.refresh();
    await svc.news.refresh({ lang: 'hi' });
    const snap = await svc.news.getSnapshot('en');
    const languages = {};
    for (const code of SUPPORTED_LANGS) {
      const s = await svc.news.getSnapshot(code);
      languages[code] = { articles: s.articles.length, generatedAt: s.generatedAt };
    }
    return json({ ok: true, articles: snap.articles.length, generatedAt: snap.generatedAt,
      lastRefreshAt: snap.lastRefreshAt, sourceStatus: snap.sourceStatus, errors: snap.errors,
      categories: snap.categories, languages });
  }
  if (path === '/api/categories' && method === 'GET') {
    const lang = langOf(url, body);
    const snap = await svc.news.refresh({ lang });
    return json({ categories: CATEGORIES.map((c) => ({ id: c.toLowerCase(), name: c, count: snap.categories[c] || 0 })),
      generatedAt: snap.generatedAt, lang });
  }
  const catdetail = path.match(/^\/api\/categories\/([^/]+)$/);
  if (catdetail && method === 'GET') {
    const lang = langOf(url, body);
    const snap = await svc.news.refresh({ lang });
    const id = decodeURIComponent(catdetail[1]).toLowerCase();
    const name = CATEGORIES.find((c) => c.toLowerCase() === id);
    if (!name) throw fail('Unknown category', 404);
    const articles = snap.articles.filter((a) => a.category.toLowerCase() === id);
    return json({ category: name, count: articles.length, articles: articles.slice(0, 60) });
  }

  // ---- News ----
  if (path === '/api/news' && method === 'GET') {
    const lang = langOf(url, body);
    const snap = await svc.news.refresh({ lang });
    let articles = snap.articles;
    const category = url.searchParams.get('category') || 'all';
    const q = url.searchParams.get('q') || '';
    const sort = url.searchParams.get('sort') || 'newest';
    const interests = url.searchParams.get('interests') || '';
    if (category && category !== 'all') articles = articles.filter((a) => a.category.toLowerCase() === category.toLowerCase());
    if (q.trim()) {
      const ql = q.trim().toLowerCase();
      articles = articles.filter((a) => `${a.title} ${a.short} ${a.source}`.toLowerCase().includes(ql));
    }
    if (sort === 'oldest') articles = [...articles].sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
    if (interests) articles = rankByInterests(articles, interests);
    const lim = clamp(parseInt(url.searchParams.get('limit'), 10) || 60, 1, 100);
    const off = Math.max(parseInt(url.searchParams.get('offset'), 10) || 0, 0);
    return json({ generatedAt: snap.generatedAt, sourceStatus: snap.sourceStatus,
      total: articles.length, limit: lim, offset: off, lang, articles: articles.slice(off, off + lim) });
  }
  if (path === '/api/search' && method === 'GET') {
    const q = url.searchParams.get('q') || '';
    const lang = langOf(url, body);
    await svc.news.refresh({ lang });
    const results = await svc.news.search(q, 40, lang);
    return json({ query: q, count: results.length, lang, articles: results });
  }
  const articleMatch = path.match(/^\/api\/article\/([^/]+)$/);
  if (articleMatch && method === 'GET') {
    const id = decodeURIComponent(articleMatch[1]);
    await svc.news.refresh();
    let article = await svc.news.byId(id);
    if (!article) {
      await svc.news.refresh({ lang: 'hi' });
      article = await svc.news.byId(id);
    }
    if (!article) throw fail('Not found', 404);
    return json({ article });
  }
  if (path === '/api/refresh' && method === 'POST') {
    const lang = langOf(url, body);
    const { snap, langSnap } = await handleRefresh(svc, lang, true);
    return json({ ok: true, articles: snap.articles.length, lang,
      langArticles: langSnap.articles.length, generatedAt: snap.generatedAt,
      sourceStatus: snap.sourceStatus, errors: snap.errors });
  }

  // ---- Regional ----
  if (path === '/api/regions' && method === 'GET') return json({ regions: svc.regional.getRegions() });
  if (path === '/api/geo/reverse' && method === 'GET') {
    return json(svc.regional.reverseGeocode(url.searchParams.get('lat'), url.searchParams.get('lon')));
  }
  if (path === '/api/regional' && method === 'GET') {
    return json(await svc.regional.getNews({ state: url.searchParams.get('state'), city: url.searchParams.get('city') }));
  }

  // ---- Paid opinions ----
  if (path === '/api/opinions' && method === 'GET') {
    const lang = langOf(url, body);
    await ensureOpinionPrompts(svc, lang);
    return json(await svc.opinions.getOverview(lang));
  }
  if (path === '/api/opinions/prompts' && method === 'GET') {
    const lang = langOf(url, body);
    await ensureOpinionPrompts(svc, lang);
    const prompts = await svc.opinions.getPrompts(lang);
    return json({ prompts, count: prompts.length, lang });
  }
  if (path === '/api/opinions/me' && method === 'GET') return json(await svc.opinions.getMe());
  if (path === '/api/opinions/leaderboard' && method === 'GET') return json({ leaderboard: await svc.opinions.getLeaderboard() });
  if (path === '/api/opinions/community' && method === 'GET') {
    const limit = parseInt(url.searchParams.get('limit'), 10) || 30;
    return json({ opinions: await svc.opinions.getCommunityOpinions({ limit }), rules: svc.opinions.getCommunityRules() });
  }
  const opLike = path.match(/^\/api\/opinions\/([^/]+)\/like$/);
  if (opLike && method === 'POST') return json(await svc.opinions.likeOpinion(decodeURIComponent(opLike[1]), body.viewer));
  const opReply = path.match(/^\/api\/opinions\/([^/]+)\/reply$/);
  if (opReply && method === 'POST') return json(await svc.opinions.replyToOpinion(decodeURIComponent(opReply[1]), body));
  if (path === '/api/opinions/submit' && method === 'POST') {
    const submission = await svc.opinions.submitOpinion(body);
    return json({ submission, me: await svc.opinions.getMe(), prompts: await svc.opinions.getPrompts(langOf(url, body)) }, 201);
  }
  const opReview = path.match(/^\/api\/opinions\/([^/]+)\/review$/);
  if (opReview && method === 'POST') {
    requireAdmin();
    const submission = await svc.opinions.reviewSubmission(decodeURIComponent(opReview[1]), body);
    return json({ submission, me: await svc.opinions.getMe(), prompts: await svc.opinions.getPrompts(langOf(url, body)) });
  }
  if (path === '/api/opinions/payout' && method === 'POST') {
    const payout = await svc.opinions.requestPayout(body);
    return json({ payout, me: await svc.opinions.getMe() }, 201);
  }

  // ---- Comments ----
  if (path === '/api/comments' && method === 'GET') {
    const articleId = String(url.searchParams.get('articleId') || '');
    return json({ articleId, count: await svc.comments.countFor(articleId), comments: await svc.comments.list(articleId) });
  }
  if (path === '/api/comments' && method === 'POST') {
    const comment = await svc.comments.add(body);
    return json({ comment, count: await svc.comments.countFor(comment.articleId) }, 201);
  }

  // ---- Creators ----
  if (path === '/api/creators' && method === 'GET') {
    return json({ creators: await svc.creators.list(url.searchParams.get('status')) });
  }
  if (path === '/api/creators/submit' && method === 'POST') return json({ creator: await svc.creators.submit(body) }, 201);
  const crReview = path.match(/^\/api\/creators\/([^/]+)\/review$/);
  if (crReview && method === 'POST') {
    requireAdmin();
    const creator = await svc.creators.review(decodeURIComponent(crReview[1]), body);
    if (creator.status === 'approved') {
      try { await svc.news.refresh({ force: true, lang: creator.lang }); } catch { /* ignore */ }
    }
    return json({ creator });
  }
  if (path === '/api/creators/dashboard' && method === 'GET') {
    return json(await svc.creators.dashboard(String(url.searchParams.get('sourceId') || '')));
  }
  if (path === '/api/creators/payout' && method === 'POST') {
    const result = await svc.creators.requestPayout(body);
    return json({ payout: result.payout, dashboard: result.dashboard }, 201);
  }
  if (path === '/api/track' && method === 'POST') {
    const article = body.articleId ? await svc.news.byId(String(body.articleId)) : null;
    if (!article) return json({ credited: false, reason: 'unknown-article' });
    return json(await svc.creators.recordEvent({
      sourceId: article.sourceId, articleId: article.id, type: body.type || 'view', viewer: viewerOf(),
    }));
  }

  // ---- Notifications ----
  if (path === '/api/notifications' && method === 'GET') {
    const limit = parseInt(url.searchParams.get('limit'), 10) || 50;
    return json({ notifications: await svc.notifications.list(limit), unreadCount: await svc.notifications.unreadCount() });
  }
  if (path === '/api/notifications/unread-count' && method === 'GET') {
    return json({ unreadCount: await svc.notifications.unreadCount() });
  }
  const notifRead = path.match(/^\/api\/notifications\/([^/]+)\/read$/);
  if (notifRead && method === 'POST') {
    const notification = await svc.notifications.markRead(decodeURIComponent(notifRead[1]));
    return json({ notification, unreadCount: await svc.notifications.unreadCount() });
  }
  if (path === '/api/notifications/read-all' && method === 'POST') {
    return json({ unreadCount: await svc.notifications.markAllRead() });
  }
  if (path === '/api/notifications/test' && method === 'POST') {
    requireAdmin();
    const notification = await svc.notifications.create({
      type: 'news', title: '🔔 Test notification', body: 'Push notifications are working for Knowin.', url: '/',
    });
    return json({ notification, unreadCount: await svc.notifications.unreadCount() }, 201);
  }

  if (path.startsWith('/api')) throw fail('Not found', 404);
  return json({ error: 'Not found' }, 404);
}
