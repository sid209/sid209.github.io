import { XMLParser } from 'fast-xml-parser';
import { SUPPORTED_LANGS } from './newsService.js';
import { CATEGORIES } from './classify.js';
import { hashString, fail, iso, dayKey, isPublicHttpUrl, jsonParse } from './util.js';

export const VIEW_POINTS = 2;
export const ENGAGE_POINTS = 10;
export const MIN_PAYOUT_POINTS = 5000;
export const POINTS_PER_RUPEE = 10;
const ENGAGEMENT_TYPES = ['read', 'save', 'share', 'like'];
const DAILY_VIEW_CAP_PER_ARTICLE = 500;
const MAX_PENDING_PER_EMAIL = 3;
const FEED_TIMEOUT_MS = 15000;

function textOf(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') return String(value['#text'] ?? value.value ?? '');
  return String(value);
}

async function defaultFeedValidator(feedUrl) {
  if (!isPublicHttpUrl(feedUrl)) throw fail('Feed URL must be a public http(s) address');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FEED_TIMEOUT_MS);
  try {
    const res = await fetch(feedUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'BrieflyNewsReader/1.0 (personal news aggregator)',
        Accept: 'application/rss+xml, application/xml, text/xml, */*' },
    });
    if (!res.ok) throw fail(`Your feed responded HTTP ${res.status}`);
    const xml = await res.text();
    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', parseTagValue: false,
      trimValues: true, removeNSPrefix: true, isArray: (name) => name === 'item' || name === 'entry' });
    const doc = parser.parse(xml);
    const root = doc?.rss || doc?.feed;
    if (!root) throw fail("That URL doesn't look like an RSS/Atom feed");
    const channel = root.channel || root;
    const items = Array.isArray(channel.item) ? channel.item : channel.item ? [channel.item]
      : Array.isArray(channel.entry) ? channel.entry : channel.entry ? [channel.entry] : [];
    if (!items.length) throw fail('The feed has no stories in it');
    return { ok: true, items: items.length, title: textOf(channel.title).trim() };
  } catch (err) {
    if (err.name === 'AbortError') throw fail('Your feed took too long to respond');
    throw err;
  } finally { clearTimeout(timer); }
}

export class CreatorService {
  constructor(env, notifications) {
    this.db = env.DB;
    this.notifications = notifications;
    this.validateFeed = defaultFeedValidator;
  }

  creatorFromDb(c) {
    return {
      id: c.id, name: c.name, siteUrl: c.site_url, feedUrl: c.feed_url,
      lang: c.lang, category: c.category, description: c.description, email: c.email,
      status: c.status, reason: c.reason, createdAt: c.created_at, reviewedAt: c.reviewed_at,
      feedTitle: c.feed_title,
      wallet: {
        earnedPoints: c.earned_points, withdrawnPoints: c.withdrawn_points,
        views: c.views, engagements: c.engagements,
      },
      payouts: [], events: jsonParse(c.events_json, []),
    };
  }

  walletOf(c) {
    return {
      earnedPoints: c.wallet.earnedPoints, withdrawnPoints: c.wallet.withdrawnPoints,
      availablePoints: Math.max(0, c.wallet.earnedPoints - c.wallet.withdrawnPoints),
      views: c.wallet.views, engagements: c.wallet.engagements,
      minPayoutPoints: MIN_PAYOUT_POINTS, minPayoutInr: MIN_PAYOUT_POINTS / POINTS_PER_RUPEE,
      pointsPerRupee: POINTS_PER_RUPEE,
    };
  }

  publicCreator(c) {
    const { email, payouts, events, ...safe } = c;
    return { ...safe, sourceId: 'creator-' + c.id, wallet: this.walletOf(c) };
  }

  async list(status = null) {
    const { results } = status
      ? await this.db.prepare('SELECT * FROM creators WHERE status = ? ORDER BY created_at DESC').bind(String(status)).all()
      : await this.db.prepare('SELECT * FROM creators ORDER BY created_at DESC').all();
    return (results || []).map((r) => this.publicCreator(this.creatorFromDb(r)));
  }

  async getFeeds() {
    const { results } = await this.db.prepare("SELECT * FROM creators WHERE status = 'approved'").all();
    return (results || []).map((r) => {
      const c = this.creatorFromDb(r);
      return {
        id: 'creator-' + c.id, name: c.name, home: c.siteUrl, url: c.feedUrl,
        defaultCategory: c.category || 'World', lang: c.lang || 'en', creatorId: c.id,
      };
    });
  }

  async submit({ name, siteUrl, feedUrl, lang, category, description, email } = {}) {
    const cleanName = String(name || '').trim();
    const cleanSite = String(siteUrl || '').trim();
    const cleanFeed = String(feedUrl || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanLang = String(lang || 'en').toLowerCase();
    const cleanCategory = CATEGORIES.find((c) => c.toLowerCase() === String(category || '').toLowerCase()) || 'World';
    const cleanDesc = String(description || '').trim().slice(0, 400);
    if (cleanName.length < 2 || cleanName.length > 60) throw fail('Blog name must be 2–60 characters');
    if (!isPublicHttpUrl(cleanSite)) throw fail('Website URL must be a public http(s) address');
    if (!isPublicHttpUrl(cleanFeed)) throw fail('RSS feed URL must be a public http(s) address');
    if (!SUPPORTED_LANGS.includes(cleanLang)) throw fail('Unsupported language');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw fail('A valid contact email is required');

    const { results: existingRows } = await this.db.prepare('SELECT * FROM creators WHERE email = ? OR feed_url = ?').bind(cleanEmail, cleanFeed).all();
    const existing = existingRows || [];
    if (existing.filter((c) => c.email === cleanEmail && c.status === 'pending').length >= MAX_PENDING_PER_EMAIL) {
      throw fail('Too many pending submissions for this email');
    }
    if (existing.some((c) => c.feed_url === cleanFeed && c.status !== 'rejected')) {
      throw fail('This feed has already been submitted', 409);
    }
    const validation = await this.validateFeed(cleanFeed);
    const id = `cr-${hashString(cleanFeed).toString(36)}`;
    const createdAt = iso(Date.now());
    await this.db.prepare(
      `INSERT INTO creators (id,name,site_url,feed_url,lang,category,description,email,status,reason,created_at,reviewed_at,feed_title)
       VALUES (?,?,?,?,?,?,?,?,'pending',NULL,?,NULL,?)`
    ).bind(id, cleanName, cleanSite, cleanFeed, cleanLang, cleanCategory, cleanDesc, cleanEmail,
      createdAt, validation?.title || '').run();
    const row = await this.db.prepare('SELECT * FROM creators WHERE id = ?').bind(id).first();
    return this.publicCreator(this.creatorFromDb(row));
  }

  async get(id) {
    const row = await this.db.prepare('SELECT * FROM creators WHERE id = ?').bind(String(id || '')).first();
    if (!row) throw fail('Creator not found', 404);
    return this.creatorFromDb(row);
  }

  async creatorForSourceId(sourceId, allowAll = false) {
    const raw = String(sourceId || '');
    const id = raw.startsWith('creator-') ? raw.slice(8) : raw;
    const row = await this.db.prepare('SELECT * FROM creators WHERE id = ?').bind(id).first();
    if (!row || (!allowAll && row.status !== 'approved')) return null;
    return this.creatorFromDb(row);
  }

  async review(id, { action, reason } = {}) {
    const c = await this.get(id);
    if (c.status !== 'pending') throw fail('This creator has already been reviewed', 409);
    if (!['approve', 'reject'].includes(action)) throw fail('Action must be "approve" or "reject"', 400);
    const status = action === 'approve' ? 'approved' : 'rejected';
    const finalReason = status === 'rejected' ? String(reason || 'Not a fit for the platform').slice(0, 200) : (reason ? String(reason).slice(0, 200) : null);
    await this.db.prepare('UPDATE creators SET status = ?, reason = ?, reviewed_at = ? WHERE id = ?')
      .bind(status, finalReason, iso(Date.now()), c.id).run();
    return { ...c, status, reason: finalReason, reviewedAt: iso(Date.now()) };
  }

  async recordEvent({ sourceId, articleId, type, viewer } = {}) {
    const c = await this.creatorForSourceId(sourceId);
    if (!c) return { credited: false, reason: 'not-creator-content' };
    const kind = String(type || 'view').toLowerCase();
    if (kind !== 'view' && !ENGAGEMENT_TYPES.includes(kind)) throw fail('Unknown event type', 400);
    if (!articleId) throw fail('articleId is required', 400);
    const now = Date.now(), day = dayKey(now);
    await this.db.prepare('DELETE FROM creator_seen WHERE day < ?').bind(dayKey(now - 24 * 3600 * 1000)).run();
    await this.db.prepare('DELETE FROM creator_daily_views WHERE day < ?').bind(day).run();
    const dailyKey = `${articleId}|${day}`;
    const daily = await this.db.prepare('SELECT count FROM creator_daily_views WHERE key = ?').bind(dailyKey).first();
    if ((daily?.count || 0) >= DAILY_VIEW_CAP_PER_ARTICLE) return { credited: false, reason: 'daily-cap' };
    const viewerHash = hashString(String(viewer || 'anon')).toString(36);
    const seenKey = `${day}|${kind}|${c.id}|${articleId}|${viewerHash}`;
    if (await this.db.prepare('SELECT 1 FROM creator_seen WHERE seen_key = ?').bind(seenKey).first()) {
      return { credited: false, reason: 'duplicate' };
    }
    const points = kind === 'view' ? VIEW_POINTS : ENGAGE_POINTS;
    const isView = kind === 'view';
    const evt = { type: kind, articleId: String(articleId), points, at: iso(now) };
    const events = [evt, ...c.events].slice(0, 100);
    await this.db.batch([
      this.db.prepare('INSERT INTO creator_seen (seen_key,day) VALUES (?,?)').bind(seenKey, day),
      this.db.prepare('INSERT INTO creator_daily_views (key,count,day) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1').bind(dailyKey, day),
      this.db.prepare('UPDATE creators SET earned_points = earned_points + ?, views = views + ?, engagements = engagements + ?, events_json = ? WHERE id = ?')
        .bind(points, isView ? 1 : 0, isView ? 0 : 1, JSON.stringify(events), c.id),
    ]);
    const wallet = this.walletOf({ ...c,
      earned_points: c.wallet.earnedPoints + points,
      views: c.wallet.views + (isView ? 1 : 0),
      engagements: c.wallet.engagements + (isView ? 0 : 1),
    });
    try {
      await this.notifications.handleCreatorEvent({
        type: 'creator_earning', creatorId: c.id, creatorName: c.name,
        articleId: String(articleId), points, kind, wallet,
      });
    } catch { /* ignore */ }
    return { credited: true, points, type: kind, wallet };
  }

  async dashboard(sourceId) {
    const c = await this.creatorForSourceId(sourceId, true);
    if (!c) throw fail('Creator not found', 404);
    const { results: payouts } = await this.db.prepare('SELECT * FROM creator_payouts WHERE creator_id = ? ORDER BY created_at DESC').bind(c.id).all();
    return {
      creator: this.publicCreator(c), wallet: this.walletOf(c),
      payouts: (payouts || []).map((p) => ({
        id: p.id, amountPoints: p.amount_points, method: p.method, destination: p.destination,
        status: p.status, eta: p.eta, createdAt: p.created_at,
      })),
      recentEvents: c.events.slice(0, 20),
      rules: {
        viewPoints: VIEW_POINTS, engagePoints: ENGAGE_POINTS, engagementTypes: ENGAGEMENT_TYPES,
        pointsPerRupee: POINTS_PER_RUPEE, minPayoutPoints: MIN_PAYOUT_POINTS,
        note: 'Earnings are demo points; real payouts require KYC and a payment provider.',
      },
    };
  }

  async requestPayout({ sourceId, amountPoints, method, destination } = {}) {
    const c = await this.creatorForSourceId(sourceId, true);
    if (!c) throw fail('Creator not found', 404);
    const amount = Math.round(Number(amountPoints) || 0);
    const available = Math.max(0, c.wallet.earnedPoints - c.wallet.withdrawnPoints);
    if (amount < MIN_PAYOUT_POINTS) throw fail(`Minimum withdrawal is ${MIN_PAYOUT_POINTS} points (₹500).`, 400);
    if (amount > available) throw fail('Insufficient balance for this withdrawal.', 400);
    if (!String(destination || '').trim()) throw fail('A payout destination is required.', 400);
    const payout = {
      id: `cp-${hashString(c.id + '|' + amount + '|' + Date.now()).toString(36)}`,
      amountPoints: amount, method: String(method || '').toLowerCase() === 'bank' ? 'bank' : 'upi',
      destination: String(destination).trim(), status: 'processing',
      eta: '2–3 business days', createdAt: iso(Date.now()),
    };
    await this.db.batch([
      this.db.prepare('UPDATE creators SET withdrawn_points = withdrawn_points + ? WHERE id = ?').bind(amount, c.id),
      this.db.prepare('INSERT INTO creator_payouts (id,creator_id,amount_points,method,destination,status,eta,created_at) VALUES (?,?,?,?,?,?,?,?)')
        .bind(payout.id, c.id, payout.amountPoints, payout.method, payout.destination, payout.status, payout.eta, payout.createdAt),
    ]);
    try {
      await this.notifications.handleCreatorEvent({ type: 'creator_payout_requested', creatorId: c.id, creatorName: c.name, payout });
    } catch { /* ignore */ }
    return { payout, dashboard: await this.dashboard(sourceId) };
  }
}
