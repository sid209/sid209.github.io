'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const CreatorService = require('../creatorService');

function makeService(overrides = {}) {
  const tmp = path.join(os.tmpdir(), `briefly-creators-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  let nowMs = Date.UTC(2026, 11, 16, 10, 0, 0);
  const svc = new CreatorService({
    dataPath: tmp,
    now: () => nowMs,
    feedValidator: async () => ({ ok: true, items: 5, title: 'My Blog' }),
    ...overrides,
  });
  return {
    svc,
    tmp,
    advanceDay: () => { nowMs += 24 * 3600 * 1000; },
    cleanup: () => { try { fs.unlinkSync(tmp); } catch { /* ignore */ } },
  };
}

const VALID = {
  name: 'Tech Notes',
  siteUrl: 'https://example.com',
  feedUrl: 'https://example.com/rss.xml',
  lang: 'en',
  category: 'Technology',
  description: 'A blog about tech',
  email: 'me@example.com',
};

test('submission validates input and rejects duplicates', async () => {
  const { svc, cleanup } = makeService();
  await assert.rejects(() => svc.submit({ ...VALID, name: '' }), /Blog name/);
  await assert.rejects(() => svc.submit({ ...VALID, siteUrl: 'not-a-url' }), /Website URL/);
  await assert.rejects(() => svc.submit({ ...VALID, feedUrl: 'http://localhost:4599/rss' }), /RSS feed URL/);
  await assert.rejects(() => svc.submit({ ...VALID, lang: 'xx' }), /Unsupported language/);
  await assert.rejects(() => svc.submit({ ...VALID, email: 'nope' }), /email/);

  const created = await svc.submit(VALID);
  assert.equal(created.status, 'pending');
  assert.equal(created.sourceId, `creator-${created.id}`);
  await assert.rejects(() => svc.submit(VALID), /already been submitted/);
  cleanup();
});

test('a failing feed check blocks the submission', async () => {
  const { svc, cleanup } = makeService({
    feedValidator: async () => { throw Object.assign(new Error('Your feed responded HTTP 404'), { statusCode: 400 }); },
  });
  await assert.rejects(() => svc.submit(VALID), /HTTP 404/);
  assert.equal(svc.list().length, 0);
  cleanup();
});

test('approval makes the creator feed part of the aggregator', async () => {
  const { svc, cleanup } = makeService();
  const c = await svc.submit(VALID);
  assert.equal(svc.getFeeds().length, 0, 'pending feeds are not aggregated');

  const approved = svc.review(c.id, { action: 'approve' });
  assert.equal(approved.status, 'approved');
  const feeds = svc.getFeeds();
  assert.equal(feeds.length, 1);
  assert.equal(feeds[0].url, VALID.feedUrl);
  assert.equal(feeds[0].lang, 'en');
  assert.equal(feeds[0].defaultCategory, 'Technology');
  assert.ok(svc.creatorForSourceId(feeds[0].id));
  assert.equal(svc.creatorForSourceId('bbc-news'), null);

  assert.throws(() => svc.review(c.id, { action: 'reject' }), /already been reviewed/);
  cleanup();
});

test('views credit once per reader per story per day', async () => {
  const { svc, advanceDay, cleanup } = makeService();
  const c = await svc.submit(VALID);
  svc.review(c.id, { action: 'approve' });
  const sourceId = `creator-${c.id}`;

  const first = svc.recordEvent({ sourceId, articleId: 'a1', type: 'view', viewer: 'reader-1' });
  assert.equal(first.credited, true);
  assert.equal(first.points, CreatorService.VIEW_POINTS);

  const duplicate = svc.recordEvent({ sourceId, articleId: 'a1', type: 'view', viewer: 'reader-1' });
  assert.equal(duplicate.credited, false);
  assert.equal(duplicate.reason, 'duplicate');

  const otherReader = svc.recordEvent({ sourceId, articleId: 'a1', type: 'view', viewer: 'reader-2' });
  assert.equal(otherReader.credited, true);

  advanceDay();
  const nextDay = svc.recordEvent({ sourceId, articleId: 'a1', type: 'view', viewer: 'reader-1' });
  assert.equal(nextDay.credited, true, 'same reader counts again on a new day');

  const wallet = svc.dashboard(sourceId).wallet;
  assert.equal(wallet.views, 3);
  assert.equal(wallet.earnedPoints, 3 * CreatorService.VIEW_POINTS);
  cleanup();
});

test('engagement earns more, and non-creator content earns nothing', async () => {
  const { svc, cleanup } = makeService();
  const c = await svc.submit(VALID);
  svc.review(c.id, { action: 'approve' });
  const sourceId = `creator-${c.id}`;

  const read = svc.recordEvent({ sourceId, articleId: 'a1', type: 'read', viewer: 'r1' });
  assert.equal(read.credited, true);
  assert.equal(read.points, CreatorService.ENGAGE_POINTS);
  const dupRead = svc.recordEvent({ sourceId, articleId: 'a1', type: 'read', viewer: 'r1' });
  assert.equal(dupRead.credited, false);
  const save = svc.recordEvent({ sourceId, articleId: 'a1', type: 'save', viewer: 'r1' });
  assert.equal(save.credited, true, 'saving is a separate engagement');

  const ignored = svc.recordEvent({ sourceId: 'bbc-news', articleId: 'a9', type: 'view', viewer: 'r1' });
  assert.equal(ignored.credited, false);
  assert.equal(ignored.reason, 'not-creator-content');

  assert.equal(svc.dashboard(sourceId).wallet.engagements, 2);
  cleanup();
});

test('payout enforces the ₹500 minimum and deducts from available earnings', async () => {
  const { svc, cleanup } = makeService();
  const c = await svc.submit(VALID);
  svc.review(c.id, { action: 'approve' });
  const sourceId = `creator-${c.id}`;

  // below the withdrawal floor
  assert.throws(() => svc.requestPayout({ sourceId, amountPoints: 100, method: 'upi', destination: 'me@upi' }), /Minimum withdrawal/);
  // at the floor but with no earnings yet
  assert.throws(() => svc.requestPayout({ sourceId, amountPoints: 5000, method: 'upi', destination: 'me@upi' }), /Not enough available earnings/);

  // 500 engagements × 10 pts = 5,000 pts
  for (let i = 0; i < 500; i++) {
    svc.recordEvent({ sourceId, articleId: `e${i}`, type: 'read', viewer: `r${i}` });
  }
  const wallet = svc.dashboard(sourceId).wallet;
  assert.equal(wallet.availablePoints, 5000);

  const payout = svc.requestPayout({ sourceId, amountPoints: 5000, method: 'upi', destination: 'me@upi' });
  assert.equal(payout.status, 'processing');
  const after = svc.dashboard(sourceId);
  assert.equal(after.wallet.availablePoints, 0);
  assert.equal(after.payouts.length, 1);
  cleanup();
});

test('credited revenue and payouts emit notification events', async () => {
  const { svc, cleanup } = makeService();
  const events = [];
  svc.onEvent = (evt) => events.push(evt);
  const c = await svc.submit(VALID);
  svc.review(c.id, { action: 'approve' });
  const sourceId = `creator-${c.id}`;

  svc.recordEvent({ sourceId, articleId: 'a1', type: 'view', viewer: 'r1' });
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'creator_earning');
  assert.equal(events[0].points, CreatorService.VIEW_POINTS);

  // A duplicate view earns nothing, so it emits nothing.
  svc.recordEvent({ sourceId, articleId: 'a1', type: 'view', viewer: 'r1' });
  assert.equal(events.length, 1);

  // A listener that throws must never break the earning flow.
  svc.onEvent = () => { throw new Error('boom'); };
  const stillCredited = svc.recordEvent({ sourceId, articleId: 'a2', type: 'view', viewer: 'r1' });
  assert.equal(stillCredited.credited, true);

  svc.onEvent = (evt) => events.push(evt);
  for (let i = 0; i < 500; i++) {
    svc.recordEvent({ sourceId, articleId: `e${i}`, type: 'read', viewer: `r${i}` });
  }
  svc.requestPayout({ sourceId, amountPoints: 5000, method: 'upi', destination: 'me@upi' });
  const payoutEvt = events[events.length - 1];
  assert.equal(payoutEvt.type, 'creator_payout_requested');
  assert.equal(payoutEvt.payout.amountPoints, 5000);
  cleanup();
});
