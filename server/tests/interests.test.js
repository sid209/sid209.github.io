'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { rankByInterests } = require('../newsService');

const ARTICLES = [
  { id: 'a1', category: 'World' },
  { id: 'a2', category: 'Technology' },
  { id: 'a3', category: 'Sports' },
  { id: 'a4', category: 'Technology' },
  { id: 'a5', category: 'India' },
];

test('stories from the reader interests come first, order preserved inside groups', () => {
  const ranked = rankByInterests(ARTICLES, ['technology', 'sports']);
  assert.deepEqual(ranked.map((a) => a.id), ['a2', 'a3', 'a4', 'a1', 'a5']);
  assert.equal(ranked.length, ARTICLES.length, 'nothing is dropped');
});

test('no interests means no change', () => {
  assert.equal(rankByInterests(ARTICLES, []), ARTICLES);
  assert.deepEqual(rankByInterests(ARTICLES, ''), ARTICLES);
});

test('accepts a comma separated string and ignores unknown interests', () => {
  const ranked = rankByInterests(ARTICLES, 'india,unknown');
  assert.equal(ranked[0].id, 'a5');
  assert.equal(ranked.length, ARTICLES.length);
});

test('interest matching is case insensitive', () => {
  const ranked = rankByInterests(ARTICLES, 'TECHNOLOGY');
  assert.deepEqual(ranked.slice(0, 2).map((a) => a.id), ['a2', 'a4']);
});
