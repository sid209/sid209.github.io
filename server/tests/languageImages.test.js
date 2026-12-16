'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { upgradeImageUrl } = require('../summarize');
const { classify } = require('../classify');
const NewsService = require('../newsService');

test('stories without an image are filtered out', () => {
  const svc = new NewsService();
  const now = new Date().toISOString();
  const kept = svc.filter([
    { title: 'No image at all', url: 'https://example.com/a', image: null, date: now },
    { title: 'Empty image', url: 'https://example.com/b', image: '', date: now },
    { title: 'Has an image', url: 'https://example.com/c', image: 'https://example.com/c.jpg', date: now },
  ]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].title, 'Has an image');
});

test('BBC ace standard thumbnails upgrade to 1280 HD', () => {
  const url = 'https://ichef.bbci.co.uk/ace/standard/240/cpsprodpb/abc/live/img.jpg';
  assert.equal(
    upgradeImageUrl(url),
    'https://ichef.bbci.co.uk/ace/standard/1280/cpsprodpb/abc/live/img.jpg'
  );
});

test('BBC ace ws thumbnails upgrade to 1280 HD', () => {
  const url = 'https://ichef.bbci.co.uk/ace/ws/240/cpsprodpb/29aa/live/x.jpg';
  assert.equal(
    upgradeImageUrl(url),
    'https://ichef.bbci.co.uk/ace/ws/1280/cpsprodpb/29aa/live/x.jpg'
  );
});

test('BBC ic images upgrade to 1280x720', () => {
  const url = 'https://ichef.bbci.co.uk/images/ic/240x135/p0pt66tr.jpg';
  assert.equal(upgradeImageUrl(url), 'https://ichef.bbci.co.uk/images/ic/1280x720/p0pt66tr.jpg');
});

test('already-large images are untouched', () => {
  const url = 'https://npr.brightspotcdn.com/dims3/default/strip/false/crop/3874x2583+0+0/resize/3874x2583!/quality/85/format/webp/?url=x';
  assert.equal(upgradeImageUrl(url), url);
  const bbc = 'https://ichef.bbci.co.uk/ace/standard/1280/cpsprodpb/abc/live/img.jpg';
  assert.equal(upgradeImageUrl(bbc), bbc);
  assert.equal(upgradeImageUrl(null), null);
  assert.equal(upgradeImageUrl(''), '');
});

test('generic small dimension segments scale to HD width', () => {
  const url = 'https://cdn.example.com/images/320x180/story.jpg';
  assert.equal(upgradeImageUrl(url), 'https://cdn.example.com/images/1280x720/story.jpg');
});

test('Hindi headlines classify into categories', () => {
  const cases = [
    ['आईपीएल में खेल बदल गया, क्रिकेट टीम ने मैच जीता', 'Sports'],
    ['दिल्ली में विधानसभा चुनाव की तारीखों का ऐलान', 'India'],
    ['शेयर बाजार में तेज़ी, कारोबार में रिकॉर्ड बढ़त', 'Business'],
    ['कृत्रिम बुद्धिमत्ता और नई तकनीक से बदलेगा भविष्य', 'Technology'],
    ['बॉलीवुड फिल्म में अभिनेता का गाना हुआ वायरल', 'Entertainment'],
    ['संसद में सरकार ने नई नीति का प्रस्ताव पेश किया', 'Politics'],
  ];
  for (const [title, expected] of cases) {
    const got = classify({ title, description: '', sourceDefault: 'World', url: 'https://www.bbc.com/hindi/articles/x' });
    assert.equal(got, expected, `expected ${expected} for “${title}”, got ${got}`);
  }
});
