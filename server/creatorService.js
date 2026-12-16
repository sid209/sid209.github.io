'use strict';

const fs = require('fs');
const path = require('path');
const { XMLParser } = require('fast-xml-parser');
const { SUPPORTED_LANGS } = require('./newsService');
const { CATEGORIES } = require('./classify');

/**
 * Creator program.
 *
 * Publishers submit their website/blog and its RSS feed. Approved feeds join
 * the aggregator and their stories are attributed back to the creator via the
 * article's sourceId (`creator-<creatorId>`). Every time one of their stories
 * is opened (a view) or readers engage with it (read the original, save it),
 * the creator's wallet earns points.
 *
 * 10 points = ₹1, withdrawals from 5,000 points (₹500).
 * Anti-fraud: one credit per viewer per article per type per day, plus a
 * daily cap of creditable views per article.
 */

const POINTS_PER_RUPEE = 10;
const MIN_PAYOUT_POINTS = 5000; // ₹500
const VIEW_POINTS = 2; // ₹0.20 per view
const ENGAGE_POINTS = 10; // ₹1.00 per engagement
const ENGAGEMENT_TYPES = ['read', 'save', 'share', 'like'];
const DAILY_VIEW_CAP_PER_ARTICLE = 500;
const MAX_PENDING_PER_EMAIL = 3;
const FEED_TIMEOUT_MS = 15000;

function fail(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function hashString(str) {
  let h = 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function dayKey(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function textOf(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') return String(value['#text'] ?? value.value ?? '');
  return String(value);
}

function isPublicHttpUrl(raw) {
  let u;
  try { u = new URL(String(raw)); } catch { return false; }
  if (!/^https?:$/.test(u.protocol)) return false;
  if (u.username || u.password) return false;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (host === '::1' || host === '0.0.0.0') return false;
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10 || a === 127 || a === 0) return false;
    if (a === 192 && b === 168) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 169 && b === 254) return false;
  }
  return true;
}

async function defaultFeedValidator(feedUrl) {
  if (!isPublicHttpUrl(feedUrl)) throw fail('Feed URL must be a public http(s) address');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FEED_TIMEOUT_MS);
  try {
    const res = await fetch(feedUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'BrieflyNewsReader/1.0 (personal news aggregator)',
        Accept: 'application/rss+xml, application/xml, text/xml, */*',
      },
    });
    if (!res.ok) throw fail(`Your feed responded HTTP ${res.status}`);
    const xml = await res.text();
    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: '@_',
      parseTagValue: false,
      trimValues: true,
      removeNSPrefix: true,
      isArray: (name) => name === 'item' || name === 'entry',
    });
    const doc = parser.parse(xml);
    const root = doc.rss || doc.feed;
    if (!root) throw fail("That URL doesn't look like an RSS/Atom feed");
    const channel = root.channel || root;
    const items = Array.isArray(channel.item) ? channel.item
      : channel.item ? [channel.item]
        : Array.isArray(channel.entry) ? channel.entry
          : channel.entry ? [channel.entry] : [];
    if (!items.length) throw fail('The feed has no stories in it');
    return { ok: true, items: items.length, title: textOf(channel.title).trim() };
  } catch (err) {
    if (err.name === 'AbortError') throw fail('Your feed took too long to respond');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

class CreatorService {
  constructor({ dataPath, now, feedValidator } = {}) {
    this.dataPath = dataPath || path.join(__dirname, 'data', 'creators.json');
    this._now = typeof now === 'function' ? now : () => Date.now();
    this.validateFeed = feedValidator || defaultFeedValidator;
    this.onEvent = null; // notifications hook (never allowed to break earning flow)
    this.store = this.load();
  }

  now() { return this._now(); }

  load() {
    const base = {
      creators: [],
      seen: {},
      dailyDay: '',
      dailyViews: {},
    };
    try {
      const raw = fs.readFileSync(this.dataPath, 'utf8');
      const parsed = JSON.parse(raw);
      return { ...base, ...parsed };
    } catch {
      return base;
    }
  }

  persist() {
    fs.mkdirSync(path.dirname(this.dataPath), { recursive: true });
    fs.writeFileSync(this.dataPath, JSON.stringify(this.store, null, 2));
  }

  // ---- submissions --------------------------------------------------------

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

    const pendingForEmail = this.store.creators.filter(
      (c) => c.email === cleanEmail && c.status === 'pending'
    ).length;
    if (pendingForEmail >= MAX_PENDING_PER_EMAIL) throw fail('Too many pending submissions for this email');

    const existing = this.store.creators.find((c) => c.feedUrl === cleanFeed && c.status !== 'rejected');
    if (existing) throw fail('This feed has already been submitted', 409);

    const validation = await this.validateFeed(cleanFeed);

    const creator = {
      id: `cr-${hashString(cleanFeed).toString(36)}`,
      name: cleanName,
      siteUrl: cleanSite,
      feedUrl: cleanFeed,
      lang: cleanLang,
      category: cleanCategory,
      description: cleanDesc,
      email: cleanEmail,
      status: 'pending',
      reason: null,
      createdAt: new Date(this.now()).toISOString(),
      reviewedAt: null,
      feedTitle: validation && validation.title ? validation.title : '',
      wallet: { earnedPoints: 0, withdrawnPoints: 0, views: 0, engagements: 0 },
      payouts: [],
      events: [],
    };
    this.store.creators.unshift(creator);
    this.persist();
    return this.publicCreator(creator);
  }

  get(id) {
    const creator = this.store.creators.find((c) => c.id === id);
    if (!creator) throw fail('Creator not found', 404);
    return creator;
  }

  publicCreator(c) {
    return {
      id: c.id,
      name: c.name,
      siteUrl: c.siteUrl,
      feedUrl: c.feedUrl,
      lang: c.lang,
      category: c.category,
      description: c.description,
      status: c.status,
      reason: c.reason,
      sourceId: `creator-${c.id}`,
      createdAt: c.createdAt,
      feedTitle: c.feedTitle,
      wallet: this.walletOf(c),
    };
  }

  walletOf(c) {
    const w = c.wallet || { earnedPoints: 0, withdrawnPoints: 0, views: 0, engagements: 0 };
    return {
      earnedPoints: w.earnedPoints,
      withdrawnPoints: w.withdrawnPoints,
      availablePoints: Math.max(0, w.earnedPoints - w.withdrawnPoints),
      views: w.views,
      engagements: w.engagements,
      minPayoutPoints: MIN_PAYOUT_POINTS,
      minPayoutInr: MIN_PAYOUT_POINTS / POINTS_PER_RUPEE,
      pointsPerRupee: POINTS_PER_RUPEE,
    };
  }

  list(status = null) {
    return this.store.creators
      .filter((c) => !status || c.status === status)
      .map((c) => this.publicCreator(c));
  }

  /** Approved creators become live feeds for the aggregator. */
  getFeeds() {
    return this.store.creators
      .filter((c) => c.status === 'approved')
      .map((c) => ({
        id: `creator-${c.id}`,
        name: c.name,
        home: c.siteUrl,
        url: c.feedUrl,
        defaultCategory: c.category || 'World',
        lang: c.lang || 'en',
        creatorId: c.id,
      }));
  }

  creatorForSourceId(sourceId) {
    if (!sourceId || !String(sourceId).startsWith('creator-')) return null;
    const id = String(sourceId).slice('creator-'.length);
    return this.store.creators.find((c) => c.id === id && c.status === 'approved') || null;
  }

  review(id, { action, reason } = {}) {
    const creator = this.get(id);
    const act = String(action || '').toLowerCase();
    if (act !== 'approve' && act !== 'reject') throw fail("Action must be 'approve' or 'reject'");
    if (creator.status !== 'pending') throw fail('This submission has already been reviewed', 409);
    creator.status = act === 'approve' ? 'approved' : 'rejected';
    creator.reason = act === 'reject' ? String(reason || '').trim().slice(0, 200) || 'Not a fit for the platform' : null;
    creator.reviewedAt = new Date(this.now()).toISOString();
    this.persist();
    return this.publicCreator(creator);
  }

  // ---- views & engagement ---------------------------------------------------

  recordEvent({ sourceId, articleId, type, viewer } = {}) {
    const creator = this.creatorForSourceId(sourceId);
    if (!creator) return { credited: false, reason: 'not-creator-content' };

    const kind = String(type || 'view').toLowerCase();
    if (kind !== 'view' && !ENGAGEMENT_TYPES.includes(kind)) {
      throw fail('Unknown event type');
    }
    const article = String(articleId || '').trim();
    if (!article) throw fail('articleId is required');
    const viewerHash = hashString(String(viewer || 'anon')).toString(36);
    const day = dayKey(this.now());

    // fresh day: prune old dedupe keys and reset daily view counters
    if (this.store.dailyDay !== day) {
      this.store.dailyDay = day;
      this.store.dailyViews = {};
      const keepDays = new Set([day, dayKey(this.now() - 24 * 3600 * 1000)]);
      this.store.seen = Object.fromEntries(
        Object.entries(this.store.seen).filter(([k]) => keepDays.has(k.split('|')[0]))
      );
    }

    if (kind === 'view') {
      const capKey = `${article}|${day}`;
      const count = this.store.dailyViews[capKey] || 0;
      if (count >= DAILY_VIEW_CAP_PER_ARTICLE) return { credited: false, reason: 'daily-cap' };
    }

    const seenKey = `${day}|${kind}|${creator.id}|${article}|${viewerHash}`;
    if (this.store.seen[seenKey]) return { credited: false, reason: 'duplicate' };
    this.store.seen[seenKey] = true;

    const points = kind === 'view' ? VIEW_POINTS : ENGAGE_POINTS;
    creator.wallet.earnedPoints += points;
    if (kind === 'view') {
      creator.wallet.views += 1;
      this.store.dailyViews[`${article}|${day}`] = (this.store.dailyViews[`${article}|${day}`] || 0) + 1;
    } else {
      creator.wallet.engagements += 1;
    }
    creator.events.unshift({ type: kind, articleId: article, points, at: new Date(this.now()).toISOString() });
    creator.events = creator.events.slice(0, 100);
    this.persist();
    if (this.onEvent) {
      try {
        this.onEvent({
          type: 'creator_earning',
          creatorId: creator.id,
          creatorName: creator.name,
          articleId: article,
          points,
          kind,
          wallet: this.walletOf(creator),
        });
      } catch { /* notifications must never break earning flow */ }
    }
    return { credited: true, points, type: kind, wallet: this.walletOf(creator) };
  }

  // ---- dashboard & payouts ---------------------------------------------------

  dashboard(sourceId) {
    const creator = this.creatorForSourceId(sourceId) || this.store.creators.find((c) => `creator-${c.id}` === sourceId);
    if (!creator) throw fail('Creator not found', 404);
    return {
      creator: this.publicCreator(creator),
      wallet: this.walletOf(creator),
      payouts: creator.payouts || [],
      recentEvents: (creator.events || []).slice(0, 20),
      rules: {
        viewPoints: VIEW_POINTS,
        engagePoints: ENGAGE_POINTS,
        engagementTypes: ENGAGEMENT_TYPES,
        pointsPerRupee: POINTS_PER_RUPEE,
        minPayoutPoints: MIN_PAYOUT_POINTS,
        note: 'Views and engagements are credited once per reader per story per day.',
      },
    };
  }

  requestPayout({ sourceId, amountPoints, method, destination } = {}) {
    const creator = this.creatorForSourceId(sourceId) || this.store.creators.find((c) => `creator-${c.id}` === sourceId);
    if (!creator) throw fail('Creator not found', 404);
    const wallet = this.walletOf(creator);
    const amount = Math.round(Number(amountPoints) || 0);
    if (amount < MIN_PAYOUT_POINTS) throw fail(`Minimum withdrawal is ${MIN_PAYOUT_POINTS} points (₹${MIN_PAYOUT_POINTS / POINTS_PER_RUPEE})`);
    if (amount > wallet.availablePoints) throw fail('Not enough available earnings');
    const dest = String(destination || '').trim();
    if (!dest) throw fail('A UPI ID or bank account is required');
    const payMethod = String(method || 'upi').toLowerCase() === 'bank' ? 'bank' : 'upi';
    creator.wallet.withdrawnPoints += amount;
    const payout = {
      id: `cp-${hashString(`${creator.id}|${amount}|${this.now()}`).toString(36)}`,
      amountPoints: amount,
      method: payMethod,
      destination: dest,
      status: 'processing',
      eta: '2–3 business days',
      createdAt: new Date(this.now()).toISOString(),
    };
    creator.payouts.unshift(payout);
    this.persist();
    if (this.onEvent) {
      try {
        this.onEvent({
          type: 'creator_payout_requested',
          creatorId: creator.id,
          creatorName: creator.name,
          payout: { ...payout },
        });
      } catch { /* notifications must never break payout flow */ }
    }
    return payout;
  }
}

module.exports = CreatorService;
module.exports.VIEW_POINTS = VIEW_POINTS;
module.exports.ENGAGE_POINTS = ENGAGE_POINTS;
module.exports.MIN_PAYOUT_POINTS = MIN_PAYOUT_POINTS;
module.exports.POINTS_PER_RUPEE = POINTS_PER_RUPEE;
