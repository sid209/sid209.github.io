'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const OpinionService = require('../opinionService');

function makeService() {
  const tmp = path.join(os.tmpdir(), `briefly-opinions-${Date.now()}-${Math.random()}.json`);
  return { svc: new OpinionService({ dataPath: tmp }), tmp };
}

const ARTICLES = [
  { id: 'a1', title: 'India opens rare-earth magnet facility', short: 'India currently imports all rare-earth magnets.', url: 'https://example.com/india', image: null, category: 'India', source: 'BBC News' },
  { id: 'a2', title: 'Tesla self-driving approved for EU', short: 'Tesla says approval is a positive step.', url: 'https://example.com/tesla', image: null, category: 'Technology', source: 'BBC News' },
];

const GOOD_TEXT =
  'I think this is a welcome step because India depends far too much on imports for such critical components. Creating domestic capacity should improve supply security, create skilled jobs and give local manufacturers more bargaining power over time.';

test('ensurePrompts creates paid prompts from articles', () => {
  const { svc, tmp } = makeService();
  const prompts = svc.ensurePrompts(ARTICLES);
  assert.equal(prompts.length, 2);
  const india = prompts.find((p) => p.category === 'India');
  assert.ok(india.rewardPoints > 0);
  assert.ok(india.spotsLeft > 0);
  assert.ok(india.question.length > 10);
  fs.unlinkSync(tmp);
});

test('short opinions are rejected', () => {
  const { svc, tmp } = makeService();
  const [prompt] = svc.ensurePrompts(ARTICLES);
  assert.throws(() => svc.submitOpinion({ promptId: prompt.id, text: 'Too short.' }), /too short/);
  fs.unlinkSync(tmp);
});

test('valid opinion is pending, approval credits wallet, double review fails', () => {
  const { svc, tmp } = makeService();
  const prompts = svc.ensurePrompts(ARTICLES);
  const prompt = prompts.find((p) => p.category === 'India');
  const sub = svc.submitOpinion({ promptId: prompt.id, text: GOOD_TEXT });
  assert.equal(sub.status, 'pending');
  assert.ok(sub.qualityScore > 0 && sub.qualityScore <= 100);
  assert.equal(svc.walletSummary().availablePoints, 0);
  assert.equal(svc.walletSummary().pendingPoints, prompt.rewardPoints);

  const reviewed = svc.reviewSubmission(sub.id, { action: 'approve' });
  assert.equal(reviewed.status, 'approved');
  assert.equal(reviewed.rewardEarned, prompt.rewardPoints);
  assert.equal(svc.walletSummary().availablePoints, prompt.rewardPoints);
  assert.equal(svc.walletSummary().totalEarnedPoints, prompt.rewardPoints);

  assert.throws(() => svc.reviewSubmission(sub.id, { action: 'approve' }), /already been reviewed/);
  fs.unlinkSync(tmp);
});

test('duplicate prompt submission and duplicate text are rejected', () => {
  const { svc, tmp } = makeService();
  const prompts = svc.ensurePrompts(ARTICLES);
  const [first] = prompts;
  const second = prompts.find((p) => p.id !== first.id);
  svc.submitOpinion({ promptId: first.id, text: GOOD_TEXT });

  assert.throws(
    () => svc.submitOpinion({ promptId: first.id, text: GOOD_TEXT.replace('welcome', 'great') }),
    /already submitted/
  );
  assert.throws(
    () => svc.submitOpinion({ promptId: second.id, text: GOOD_TEXT }),
    /too similar/
  );
  fs.unlinkSync(tmp);
});

test('rejected opinions earn nothing', () => {
  const { svc, tmp } = makeService();
  const [prompt] = svc.ensurePrompts(ARTICLES);
  const sub = svc.submitOpinion({ promptId: prompt.id, text: GOOD_TEXT });
  svc.reviewSubmission(sub.id, { action: 'reject', reason: 'Needs more detail.' });
  assert.equal(svc.walletSummary().availablePoints, 0);
  assert.equal(svc.getMe().stats.rejectedCount, 1);
  fs.unlinkSync(tmp);
});

test('payout enforces ₹500 minimum and deducts balance', () => {
  const { svc, tmp } = makeService();
  svc.store.user.balancePoints = 10000;
  svc.save();

  // 500 points (₹50) is now below the ₹500 minimum.
  assert.throws(
    () => svc.requestPayout({ amountPoints: 500, method: 'upi', destination: 'reader@okhdfcbank' }),
    /Minimum withdrawal is 5000 points/
  );
  assert.throws(
    () => svc.requestPayout({ amountPoints: 5000, method: 'upi', destination: 'not-an-upi' }),
    /valid UPI/
  );

  const payout = svc.requestPayout({ amountPoints: 5000, method: 'upi', destination: 'reader@okhdfcbank' });
  assert.equal(payout.status, 'processing');
  assert.equal(payout.amountInr, 500);
  assert.ok(payout.destination.includes('***@'));
  assert.equal(svc.walletSummary().availablePoints, 5000);
  fs.unlinkSync(tmp);
});

test('leaderboard includes the current user ranked by earnings', () => {
  const { svc, tmp } = makeService();
  const board = svc.getLeaderboard();
  const me = board.find((u) => u.isYou);
  assert.ok(me);
  assert.ok(board.length >= 7);
  for (let i = 1; i < board.length; i++) {
    assert.ok(board[i - 1].totalEarnedPoints >= board[i].totalEarnedPoints);
  }
  try { fs.unlinkSync(tmp); } catch { /* file may not have been written */ }
});
