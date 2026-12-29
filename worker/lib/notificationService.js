import { hashString, fail, iso, inrText, jsonParse, clamp } from './util.js';

const MAX_NOTIFICATIONS = 200;
const MAX_SEEN_ARTICLES = 1500;
const NEWS_THROTTLE_MS = 30 * 60 * 1000;
const CREATOR_EARNING_THROTTLE_MS = 60 * 60 * 1000;

export class NotificationService {
  constructor(env) {
    this.env = env;
    this.db = env.DB;
    this.onNews = null;
  }

  async state(key, fallback) {
    const row = await this.db.prepare('SELECT value_json FROM notification_state WHERE key = ?').bind(key).first();
    return row ? jsonParse(row.value_json, fallback) : fallback;
  }

  async setState(key, value) {
    await this.db.prepare(
      'INSERT INTO notification_state (key,value_json) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json'
    ).bind(key, JSON.stringify(value)).run();
  }

  async create({ type = 'news', title = 'Knowin', body = '', url = null, articleId = null, data = null } = {}) {
    const now = Date.now();
    const id = 'n-' + hashString(`${now}|${title}|${Math.random()}`).toString(36) +
      Math.floor(Math.random() * 1e5).toString(36);
    const createdAt = iso(now);
    await this.db.prepare(
      'INSERT INTO notifications (id,type,title,body,url,article_id,data_json,read,created_at) VALUES (?,?,?,?,?,?,?,0,?)'
    ).bind(id, type, title, body, url, articleId, data ? JSON.stringify(data) : null, createdAt).run();
    await this.db.prepare(
      `DELETE FROM notifications WHERE id NOT IN (SELECT id FROM notifications ORDER BY created_at DESC LIMIT ${MAX_NOTIFICATIONS})`
    ).run();
    return { id, type, title, body, url, articleId, data, read: false, createdAt };
  }

  async list(limit = 50) {
    const lim = clamp(parseInt(limit, 10) || 50, 1, MAX_NOTIFICATIONS);
    const { results } = await this.db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT ?').bind(lim).all();
    return (results || []).map(rowFromDb);
  }

  async unreadCount() {
    const row = await this.db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE read = 0').first();
    return row?.c || 0;
  }

  async markRead(id) {
    const row = await this.db.prepare('SELECT * FROM notifications WHERE id = ?').bind(String(id || '')).first();
    if (!row) throw fail('Notification not found', 404);
    await this.db.prepare('UPDATE notifications SET read = 1 WHERE id = ?').bind(id).run();
    return rowFromDb({ ...row, read: 1 });
  }

  async markAllRead() {
    await this.db.prepare('UPDATE notifications SET read = 1 WHERE read = 0').run();
    return this.unreadCount();
  }

  /** Called after each news refresh. Returns created notification or null. */
  async onNewsRefreshed(articles = []) {
    const fresh = (articles || []).filter((a) => a && a.id).map((a) => a.id);
    if (!fresh.length) return null;
    const baselineDone = await this.state('baselineDone', false);
    const { results: seenRows } = await this.db.prepare('SELECT id FROM seen_articles').all();
    const seen = new Set((seenRows || []).map((r) => r.id));
    if (!baselineDone || (seen.size === 0 && fresh.length >= 20)) {
      const stmts = [this.db.prepare('DELETE FROM seen_articles'),
        ...fresh.slice(0, MAX_SEEN_ARTICLES).map((id) => this.db.prepare('INSERT OR IGNORE INTO seen_articles (id,seen_at) VALUES (?,?)').bind(id, Date.now()))];
      await this.db.batch(stmts);
      await this.setState('baselineDone', true);
      return null;
    }
    const newIds = fresh.filter((id) => !seen.has(id));
    if (!newIds.length) return null;
    const now = Date.now();
    await this.db.prepare('INSERT OR IGNORE INTO seen_articles (id,seen_at) VALUES (?,?)').bind(newIds[newIds.length - 1], now).run();
    await this.db.prepare(
      `DELETE FROM seen_articles WHERE id NOT IN (SELECT id FROM seen_articles ORDER BY seen_at DESC LIMIT ${MAX_SEEN_ARTICLES})`
    ).run();
    const lastNews = await this.db.prepare("SELECT created_at FROM notifications WHERE type = 'news' ORDER BY created_at DESC LIMIT 1").first();
    if (lastNews && now - Date.parse(lastNews.created_at) < NEWS_THROTTLE_MS) return null;
    const byId = new Map(articles.map((a) => [a.id, a]));
    const top = byId.get(newIds[newIds.length - 1]) || articles[0];
    const count = newIds.length;
    const isMany = count > 1;
    return this.create({
      type: 'news',
      title: isMany ? `📰 ${count} new stories on Knowin` : '📰 New story on Knowin',
      body: isMany ? `${top.title} (+${count - 1} more)` : top.title,
      url: top.url || null,
      articleId: top.id,
      data: { newCount: count, category: top.category || null },
    });
  }

  async handleCreatorEvent(evt = {}) {
    const key = String(evt.creatorId || 'creator');
    const now = Date.now();
    if (evt.type === 'creator_earning') {
      const pending = await this.db.prepare('SELECT * FROM creator_earning_pending WHERE creator_id = ?').bind(key).first();
      const points = (pending?.points || 0) + Number(evt.points || 0);
      const events = (pending?.events || 0) + 1;
      const articleId = evt.articleId || pending?.article_id || null;
      await this.db.prepare(
        `INSERT INTO creator_earning_pending (creator_id,points,events,since,article_id) VALUES (?,?,?,?,?)
         ON CONFLICT(creator_id) DO UPDATE SET points=excluded.points, events=excluded.events, article_id=excluded.article_id`
      ).bind(key, points, events, pending?.since || iso(now), articleId).run();
      const last = await this.db.prepare('SELECT at FROM creator_earning_last WHERE creator_id = ?').bind(key).first();
      if (last && now - last.at < CREATOR_EARNING_THROTTLE_MS) return null;
      return this.flushCreatorEarnings(key);
    }
    if (evt.type === 'creator_payout_requested') {
      await this.flushCreatorEarnings(key);
      const p = evt.payout || {};
      return this.create({
        type: 'payout',
        title: '🏦 Creator payout requested',
        body: `${inrText(p.amountPoints || 0)} payout to ${p.method === 'bank' ? 'bank' : 'UPI'} (${p.destination || ''}) is processing.`,
        url: null,
        data: { payoutId: p.id || null, creatorId: key },
      });
    }
    return null;
  }

  async flushCreatorEarnings(creatorId) {
    const pending = await this.db.prepare('SELECT * FROM creator_earning_pending WHERE creator_id = ?').bind(creatorId).first();
    if (!pending || !pending.points) return null;
    const notif = await this.create({
      type: 'earning',
      title: `💰 Your stories earned ${inrText(pending.points)}`,
      body: `${pending.events} view(s) & engagement(s) from readers credited to your wallet.`,
      url: null,
      articleId: pending.article_id || null,
      data: { creatorId, points: pending.points },
    });
    await this.db.batch([
      this.db.prepare('INSERT INTO creator_earning_last (creator_id,at) VALUES (?,?) ON CONFLICT(creator_id) DO UPDATE SET at=excluded.at').bind(creatorId, Date.now()),
      this.db.prepare('DELETE FROM creator_earning_pending WHERE creator_id = ?').bind(creatorId),
    ]);
    return notif;
  }

  async handleOpinionEvent(evt = {}) {
    const s = evt.submission || {};
    const p = evt.payout || {};
    if (evt.type === 'earning_approved') {
      const pts = Number(evt.points || 0);
      if (pts > 0) {
        return this.create({
          type: 'earning',
          title: '💰 Opinion approved — you earned!',
          body: `You earned ${inrText(pts)} for your opinion on “${s.articleTitle || ''}”.`,
          url: null, articleId: s.articleId || null,
          data: { submissionId: s.id || null, amountInr: pts / 10 },
        });
      }
      return this.create({
        type: 'earning',
        title: 'Opinion approved',
        body: 'Your opinion was approved, but your wallet is at its limit so no points were credited.',
        url: null, articleId: s.articleId || null,
        data: { submissionId: s.id || null, amountInr: 0 },
      });
    }
    if (evt.type === 'earning_rejected') {
      return this.create({
        type: 'earning',
        title: 'Opinion update',
        body: `Your opinion on “${s.articleTitle || ''}” was rejected. ${s.reviewNote || ''}`.trim(),
        url: null, articleId: s.articleId || null,
        data: { submissionId: s.id || null },
      });
    }
    if (evt.type === 'payout_requested') {
      return this.create({
        type: 'payout',
        title: '🏦 Payout requested',
        body: `${inrText(p.amountPoints || 0)} payout to ${p.method === 'bank' ? 'bank' : 'UPI'} (${p.destination || ''}) is processing.`,
        url: null,
        data: { payoutId: p.id || null, amountInr: (p.amountPoints || 0) / 10 },
      });
    }
    return null;
  }
}

function rowFromDb(r) {
  return {
    id: r.id, type: r.type, title: r.title, body: r.body,
    url: r.url ?? null, articleId: r.article_id ?? null,
    data: r.data_json ? jsonParse(r.data_json, null) : null,
    read: !!r.read, createdAt: r.created_at,
  };
}
