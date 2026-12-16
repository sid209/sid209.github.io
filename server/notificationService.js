'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Notifications center.
 *
 * Two kinds of events reach the reader:
 *  - news:    a watcher compares each news refresh against previously seen
 *             article ids and creates one digest notification per batch.
 *  - earnings: opinion approve/reject + payout requests (via OpinionService.onEvent)
 *             and creator story revenue + creator payouts (via CreatorService.onEvent).
 *
 * Delivery: the in-app feed (GET /api/notifications) that the Android app polls
 * in the foreground and via a WorkManager periodic worker, turning new items
 * into local system notifications.
 */

const MAX_NOTIFICATIONS = 200;
const MAX_SEEN_ARTICLES = 1500;
const NEWS_THROTTLE_MS = 30 * 60 * 1000;
const CREATOR_EARNING_THROTTLE_MS = 60 * 60 * 1000;

const DEFAULT_STORE = () => ({
  notifications: [],
  seenArticleIds: [],
  baselineDone: false,
  pendingCreatorEarnings: {}, // creatorId -> { points, events, since, articleId }
  lastCreatorEarningAt: {}, // creatorId -> ms timestamp of the last digest
});

function hashString(str) {
  let h = 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

class NotificationService {
  constructor(opts = {}) {
    this.dataPath =
      opts.dataPath ||
      process.env.NOTIFICATIONS_DATA_PATH ||
      path.join(__dirname, 'data', 'notifications.json');
    this.now = opts.now || (() => Date.now());
    this.store = this.load();
    this._watchTimer = null;
  }

  load() {
    try {
      const raw = fs.readFileSync(this.dataPath, 'utf8');
      const parsed = JSON.parse(raw);
      // Fields left over from the removed web-push era.
      delete parsed.subscriptions;
      delete parsed.vapid;
      return { ...DEFAULT_STORE(), ...parsed };
    } catch {
      return DEFAULT_STORE();
    }
  }

  save() {
    const dir = path.dirname(this.dataPath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.dataPath}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(this.store, null, 2), 'utf8');
    fs.renameSync(tmp, this.dataPath);
  }

  reset() {
    this.store = DEFAULT_STORE();
    try { fs.unlinkSync(this.dataPath); } catch { /* ignore */ }
    this.save();
  }

  /* ---------------- core notifications ---------------- */

  create({ type = 'news', title, body = '', url = null, articleId = null, data = null } = {}) {
    const notif = {
      id: `n-${hashString(String(this.now()) + title + Math.random()).toString(36)}${Math.floor(Math.random() * 1e5).toString(36)}`,
      type,
      title: String(title || 'Knowin'),
      body: String(body || ''),
      url,
      articleId,
      data,
      read: false,
      createdAt: new Date(this.now()).toISOString(),
    };
    this.store.notifications.unshift(notif);
    if (this.store.notifications.length > MAX_NOTIFICATIONS) {
      this.store.notifications.length = MAX_NOTIFICATIONS;
    }
    this.save();
    return notif;
  }

  list(limit = 50) {
    return this.store.notifications.slice(0, Math.min(Math.max(limit, 1), 200));
  }

  unreadCount() {
    return this.store.notifications.filter((n) => !n.read).length;
  }

  markRead(id) {
    const notif = this.store.notifications.find((n) => n.id === id);
    if (!notif) {
      const err = new Error('Notification not found.');
      err.statusCode = 404;
      throw err;
    }
    notif.read = true;
    this.save();
    return notif;
  }

  markAllRead() {
    let changed = false;
    for (const n of this.store.notifications) {
      if (!n.read) { n.read = true; changed = true; }
    }
    if (changed) this.save();
    return this.unreadCount();
  }

  /* ---------------- news watcher ---------------- */

  /**
   * Compare the latest article list with what we've seen before.
   * First non-empty load only establishes the baseline (no spam).
   * Later refreshes with new articles create ONE digest notification,
   * throttled to at most one per NEWS_THROTTLE_MS.
   */
  onNewsRefreshed(articles = []) {
    const fresh = (articles || []).filter((a) => a && a.id);
    if (!fresh.length) return null;

    const seen = new Set(this.store.seenArticleIds);
    const isFirstLoad =
      !this.store.baselineDone || (seen.size === 0 && fresh.length >= 20);

    if (isFirstLoad) {
      this.store.seenArticleIds = fresh.map((a) => a.id).slice(0, MAX_SEEN_ARTICLES);
      this.store.baselineDone = true;
      this.save();
      return null;
    }

    const newOnes = fresh.filter((a) => !seen.has(a.id));
    // Remember everything we've now seen (bounded).
    const merged = [...new Set([...this.store.seenArticleIds, ...fresh.map((a) => a.id)])];
    this.store.seenArticleIds = merged.slice(-MAX_SEEN_ARTICLES);

    if (!newOnes.length) {
      this.save();
      return null;
    }

    void this.save();

    const lastNews = this.store.notifications.find((n) => n.type === 'news');
    if (lastNews && this.now() - new Date(lastNews.createdAt).getTime() < NEWS_THROTTLE_MS) {
      return null; // throttled — seen-set already updated
    }

    const top = newOnes[0];
    const extra = newOnes.length - 1;
    return this.create({
      type: 'news',
      title: extra > 0 ? `📰 ${newOnes.length} new stories on Knowin` : '📰 New story on Knowin',
      body: extra > 0 ? `${top.title} (+${extra} more)` : top.title,
      url: top.url || null,
      articleId: top.id,
      data: { newCount: newOnes.length, category: top.category || null },
    });
  }

  startNewsWatcher(getArticles, intervalMs = 60_000) {
    if (this._watchTimer) return;
    const tick = () => {
      try {
        this.onNewsRefreshed(getArticles() || []);
      } catch (err) {
        console.error('news watcher failed:', err.message || err);
      }
    };
    tick();
    this._watchTimer = setInterval(tick, intervalMs);
    if (typeof this._watchTimer.unref === 'function') this._watchTimer.unref();
  }

  stopNewsWatcher() {
    if (this._watchTimer) clearInterval(this._watchTimer);
    this._watchTimer = null;
  }

  /* ---------------- creator revenue events ---------------- */

  /**
   * Revenue notifications for creators.
   *  - creator_earning: views/engagements credit the wallet. Bursts are
   *    aggregated into one digest per creator, at most once an hour.
   *  - creator_payout_requested: withdrawal from the creator wallet.
   */
  handleCreatorEvent(evt = {}) {
    if (evt.type === 'creator_earning') {
      const key = String(evt.creatorId || 'creator');
      const pending = this.store.pendingCreatorEarnings[key] || {
        points: 0, events: 0, since: this.now(), articleId: null,
      };
      pending.points += Number(evt.points || 0);
      pending.events += 1;
      pending.articleId = evt.articleId || pending.articleId;
      this.store.pendingCreatorEarnings[key] = pending;

      const lastAt = this.store.lastCreatorEarningAt[key] || 0;
      if (this.now() - lastAt < CREATOR_EARNING_THROTTLE_MS) {
        this.save();
        return null;
      }
      return this.flushCreatorEarnings(key);
    }

    if (evt.type === 'creator_payout_requested' && evt.payout) {
      const p = evt.payout;
      // Announce anything earned since the last digest before the payout note.
      this.flushCreatorEarnings(String(evt.creatorId || 'creator'));
      return this.create({
        type: 'payout',
        title: '🏦 Creator payout requested',
        body: `₹${(Number(p.amountPoints || 0) / 10).toFixed(2)} payout to ${p.method === 'upi' ? 'UPI' : 'bank'} (${p.destination}) is processing.`,
        url: null,
        data: { payoutId: p.id, creatorId: evt.creatorId || null },
      });
    }
    return null;
  }

  flushCreatorEarnings(creatorId) {
    const pending = this.store.pendingCreatorEarnings[creatorId];
    if (!pending || !pending.points) return null;
    const inr = (pts) => `₹${(Number(pts || 0) / 10).toFixed(2)}`;
    const notif = this.create({
      type: 'earning',
      title: `💰 Your stories earned ${inr(pending.points)}`,
      body: `${pending.events} view${pending.events === 1 ? '' : 's'} & engagement${pending.events === 1 ? '' : 's'} from readers credited to your wallet.`,
      url: null,
      articleId: pending.articleId || null,
      data: { creatorId, points: pending.points },
    });
    this.store.lastCreatorEarningAt[creatorId] = this.now();
    delete this.store.pendingCreatorEarnings[creatorId];
    this.save();
    return notif;
  }

  /* ---------------- opinion events ---------------- */

  handleOpinionEvent(evt = {}) {
    const inr = (pts) => `₹${(Number(pts || 0) / 10).toFixed(2)}`;
    if (evt.type === 'earning_approved' && evt.submission) {
      const s = evt.submission;
      const earned = Number(s.rewardEarned || 0);
      if (earned <= 0) {
        return this.create({
          type: 'earning',
          title: 'Opinion approved',
          body: `Your opinion on “${s.articleTitle}” was approved, but your wallet is at its limit so no points were credited.`,
          url: null,
          articleId: s.articleId || null,
          data: { submissionId: s.id, amountInr: 0 },
        });
      }
      return this.create({
        type: 'earning',
        title: '💰 Opinion approved — you earned!',
        body: `You earned ${inr(s.rewardEarned)} for your opinion on “${s.articleTitle}”.`,
        url: null,
        articleId: s.articleId || null,
        data: { submissionId: s.id, amountInr: (s.rewardEarned || 0) / 10 },
      });
    }
    if (evt.type === 'earning_rejected' && evt.submission) {
      const s = evt.submission;
      return this.create({
        type: 'earning',
        title: 'Opinion update',
        body: `Your opinion on “${s.articleTitle}” was rejected. ${s.reviewNote || ''}`.trim(),
        url: null,
        articleId: s.articleId || null,
        data: { submissionId: s.id },
      });
    }
    if (evt.type === 'payout_requested' && evt.payout) {
      const p = evt.payout;
      return this.create({
        type: 'payout',
        title: '🏦 Payout requested',
        body: `${inr(p.amountPoints)} payout to ${p.method === 'upi' ? 'UPI' : 'bank'} (${p.destination}) is processing.`,
        url: null,
        data: { payoutId: p.id, amountInr: p.amountInr },
      });
    }
    return null;
  }
}

module.exports = NotificationService;
