'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const NotificationService = require('../notificationService');
const NewsService = require('../newsService');

function makeService() {
  const tmp = path.join(os.tmpdir(), `briefly-notifs-${Date.now()}-${Math.random()}.json`);
  return { svc: new NotificationService({ dataPath: tmp }), tmp };
}

function cleanup(tmp) {
  try { fs.unlinkSync(tmp); } catch { /* may not exist */ }
}

test('no-image articles are filtered out', () => {
  const svc = new NewsService();
  const items = [
    { id: 'x1', title: 'With image', url: 'https://example.com/1', image: 'https://example.com/a.jpg' },
    { id: 'x2', title: 'Without image', url: 'https://example.com/2', image: null },
    { id: 'x3', title: 'Empty image', url: 'https://example.com/3', image: '' },
  ];
  const kept = svc.filter(items);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].id, 'x1');
});

test('news watcher baselines first load, then digests new stories once (throttled)', () => {
  const { svc, tmp } = makeService();
  const batch = (prefix, n) =>
    Array.from({ length: n }, (_, i) => ({
      id: `${prefix}${i}`,
      title: `${prefix} story ${i}`,
      url: `https://example.com/${prefix}${i}`,
      category: 'World',
    }));

  // First load: baseline only, no notification.
  assert.equal(svc.onNewsRefreshed(batch('a', 25)), null);
  assert.equal(svc.unreadCount(), 0);

  // Same articles again: nothing new.
  assert.equal(svc.onNewsRefreshed(batch('a', 25)), null);
  assert.equal(svc.unreadCount(), 0);

  // 3 new articles: one digest.
  const digest = svc.onNewsRefreshed([...batch('b', 3), ...batch('a', 25)]);
  assert.ok(digest);
  assert.equal(digest.type, 'news');
  assert.equal(digest.data.newCount, 3);
  assert.equal(svc.unreadCount(), 1);

  // Immediately more new articles: throttled, no second digest.
  assert.equal(svc.onNewsRefreshed(batch('c', 2)), null);
  assert.equal(svc.unreadCount(), 1);

  cleanup(tmp);
});

test('create + mark read + unread count', () => {
  const { svc, tmp } = makeService();
  const n1 = svc.create({ type: 'news', title: 'Hello', body: 'World' });
  const n2 = svc.create({ type: 'earning', title: 'Earned', body: '₹5 approved' });
  assert.equal(svc.unreadCount(), 2);
  assert.equal(svc.list()[0].id, n2.id);

  svc.markRead(n1.id);
  assert.equal(svc.unreadCount(), 1);

  svc.markAllRead();
  assert.equal(svc.unreadCount(), 0);

  assert.throws(() => svc.markRead('missing-id'), /not found/);
  cleanup(tmp);
});

test('opinion events become earning/payout notifications', () => {
  const { svc, tmp } = makeService();

  const approved = svc.handleOpinionEvent({
    type: 'earning_approved',
    submission: { id: 'sub1', articleTitle: 'Big Story', articleId: 'art1', rewardEarned: 55 },
  });
  assert.equal(approved.type, 'earning');
  assert.match(approved.body, /₹5\.50/);

  const payout = svc.handleOpinionEvent({
    type: 'payout_requested',
    payout: { id: 'pay1', amountPoints: 5000, amountInr: 500, method: 'upi', destination: 're***@okbank' },
  });
  assert.equal(payout.type, 'payout');
  assert.match(payout.body, /₹500\.00/);

  assert.equal(svc.unreadCount(), 2);
  cleanup(tmp);
});

test('creator revenue becomes one throttled digest, then a payout alert', () => {
  const { svc, tmp } = makeService();
  let nowMs = Date.UTC(2026, 11, 16, 10, 0, 0);
  svc.now = () => nowMs;

  const first = svc.handleCreatorEvent({ type: 'creator_earning', creatorId: 'c1', points: 5, kind: 'view', articleId: 'a1' });
  assert.equal(first.type, 'earning');
  assert.match(first.title, /₹0\.50/);
  assert.match(first.body, /1 view & engagement/);
  assert.equal(svc.unreadCount(), 1);

  // More revenue inside the hour is aggregated, not spammed.
  assert.equal(svc.handleCreatorEvent({ type: 'creator_earning', creatorId: 'c1', points: 5, kind: 'like', articleId: 'a1' }), null);
  assert.equal(svc.handleCreatorEvent({ type: 'creator_earning', creatorId: 'c1', points: 5, kind: 'view', articleId: 'a2' }), null);
  assert.equal(svc.unreadCount(), 1);

  // Next hour: the accumulated digest (15 points = ₹1.50) goes out.
  nowMs += 61 * 60 * 1000;
  const digest = svc.handleCreatorEvent({ type: 'creator_earning', creatorId: 'c1', points: 5, kind: 'view', articleId: 'a3' });
  assert.ok(digest);
  assert.match(digest.title, /₹1\.50/);
  assert.match(digest.body, /3 views & engagements/);
  assert.equal(svc.unreadCount(), 2);

  // A payout flushes any pending earnings, then posts the payout alert.
  svc.handleCreatorEvent({ type: 'creator_earning', creatorId: 'c1', points: 2, kind: 'view', articleId: 'a4' });
  const payout = svc.handleCreatorEvent({
    type: 'creator_payout_requested',
    creatorId: 'c1',
    payout: { id: 'cp1', amountPoints: 5000, method: 'upi', destination: 'me@upi' },
  });
  assert.equal(payout.type, 'payout');
  assert.match(payout.body, /₹500\.00/);
  assert.equal(svc.unreadCount(), 4, 'pending ₹0.20 digested, then the payout note');

  cleanup(tmp);
});
