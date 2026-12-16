'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { nearestRegion, getRegion, listRegions } = require('../regions');
const RegionalService = require('../regionalService');

test('nearestRegion maps coordinates to the right state and city', () => {
  const blr = nearestRegion(12.97, 77.59);
  assert.equal(blr.state, 'Karnataka');
  assert.equal(blr.city, 'Bengaluru');
  assert.ok(blr.distanceKm < 5);

  const mum = nearestRegion(19.08, 72.88);
  assert.equal(mum.state, 'Maharashtra');
  assert.equal(mum.city, 'Mumbai');

  const del = nearestRegion(28.61, 77.21);
  assert.equal(del.state, 'Delhi');
  assert.equal(del.city, 'New Delhi');
});

test('getRegion is case-insensitive and rejects unknown places', () => {
  assert.equal(getRegion('karnataka', 'bengaluru').city.name, 'Bengaluru');
  assert.equal(getRegion('Karnataka').city.name, 'Bengaluru', 'defaults to the first city');
  assert.equal(getRegion('Karnataka', 'Atlantis'), null);
  assert.equal(getRegion('Narnia'), null);
});

test('the directory lists states with their cities', () => {
  const regions = listRegions();
  assert.ok(regions.length >= 30);
  const karnataka = regions.find((r) => r.name === 'Karnataka');
  assert.ok(karnataka.cities.includes('Bengaluru'));
});

function stubNewsService() {
  const calls = [];
  return {
    calls,
    fetchFeed: async (feed) => {
      calls.push(feed.url);
      return {
        sourceId: feed.id,
        items: [
          {
            id: `${feed.id}-1`,
            title: feed.id.includes('ie-bangalore') ? 'Bengaluru metro expansion approved' : 'Karnataka budget session begins',
            short: 'Sample summary text.',
            url: `https://example.com/${feed.id}`,
            image: 'https://example.com/img.jpg',
            sourceId: feed.id,
            source: feed.name,
            category: 'India',
            date: new Date().toISOString(),
          },
        ],
      };
    },
    deduplicate: (items) => items,
    filter: (items) => items,
    rank: (items) => items,
  };
}

test('regional news aggregates state feeds and separates city stories', async () => {
  const news = stubNewsService();
  const svc = new RegionalService({ newsService: news });

  const payload = await svc.getNews({ state: 'Karnataka', city: 'Bengaluru' });
  assert.equal(payload.state, 'Karnataka');
  assert.equal(payload.city, 'Bengaluru');
  assert.ok(payload.stateArticles.length >= 2, 'state edition + city editions');
  assert.ok(payload.cityArticles.length >= 1);
  assert.ok(payload.cityArticles.every((a) => a.sourceId === 'regional-ie-bangalore' || /bengaluru/i.test(a.title)));
  assert.ok(news.calls.some((u) => u.includes('thehindu.com')));
  assert.ok(news.calls.some((u) => u.includes('indianexpress.com')));

  // second call is served from cache
  const callsBefore = news.calls.length;
  await svc.getNews({ state: 'Karnataka', city: 'Bengaluru' });
  assert.equal(news.calls.length, callsBefore);
});

test('unknown regions are rejected', async () => {
  const svc = new RegionalService({ newsService: stubNewsService() });
  await assert.rejects(() => svc.getNews({ state: 'Narnia', city: 'Nowhere' }), /Unknown state or city/);
  assert.throws(() => svc.reverseGeocode('abc', 77), /Valid lat and lon/);
});
