'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const NewsService = require('../newsService');
const OpinionService = require('../opinionService');
const FEEDS = require('../feeds');

const SAMPLE_XML = (title, link) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>
<title>Sample</title>
<item>
<title>${title}</title>
<description>यह एक नमूना विवरण है जो summary के लिए काफी लंबा है ताकि शब्द सीमा ठीक रहे।</description>
<link>${link}</link>
<pubDate>${new Date().toUTCString()}</pubDate>
<media:thumbnail width="240" height="135" url="https://ichef.bbci.co.uk/ace/ws/240/cpsprodpb/x/live/y.jpg"/>
</item>
</channel></rss>`;

async function withStubbedFetch(fn) {
  const original = global.fetch;
  const fetchedUrls = [];
  global.fetch = async (url) => {
    fetchedUrls.push(String(url));
    return {
      ok: true,
      status: 200,
      text: async () => SAMPLE_XML('नमूना खबर शीर्षक', 'https://example.com/story-1'),
    };
  };
  try {
    return await fn(fetchedUrls);
  } finally {
    global.fetch = original;
  }
}

test('every language refresh fetches ONLY that language\'s feeds', async () => {
  assert.ok(NewsService.SUPPORTED_LANGS.length >= 9);
  for (const lang of NewsService.SUPPORTED_LANGS) {
    await withStubbedFetch(async (urls) => {
      const svc = new NewsService();
      const snap = await svc.refresh({ lang, force: true });

      const allowed = new Set(
        FEEDS.filter((f) => (f.lang || 'en') === lang).map((f) => f.url)
      );
      assert.ok(allowed.size >= 1, `${lang}: registry must have at least one feed`);
      assert.ok(urls.length >= 1, `${lang}: refresh should fetch at least one feed`);
      for (const u of urls) {
        assert.ok(allowed.has(u), `${lang} mode fetched a feed of another language: ${u}`);
      }
      assert.equal(snap.lang, lang);
      assert.ok(snap.articles.length >= 1, `${lang}: should produce articles`);
      assert.ok(snap.articles.every((a) => a.lang === lang), `${lang}: all articles tagged ${lang}`);
      assert.match(snap.articles[0].image, /\/ace\/ws\/1280\//);
    });
  }
});

test('media:content and content:encoded images are extracted', () => {
  const svc = new NewsService();
  const feed = { id: 'x', name: 'X', defaultCategory: 'World' };
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel><title>t</title>
<item><title>Media content story</title><link>https://example.com/a</link><pubDate>${new Date().toUTCString()}</pubDate>
<media:content url="https://example.com/a.jpg" type="image/jpeg" width="690" height="390"/></item>
<item><title>Encoded image story</title><link>https://example.com/b</link><pubDate>${new Date().toUTCString()}</pubDate>
<content:encoded><![CDATA[<p>Text</p><p><img src="https://example.com/b.jpg" /></p>]]></content:encoded></item>
</channel></rss>`;
  const items = svc.parseFeed(xml, feed);
  assert.equal(items.length, 2);
  assert.equal(items[0].image, 'https://example.com/a.jpg');
  assert.equal(items[1].image, 'https://example.com/b.jpg');
});

test('opinion prompts can be filtered by language', () => {
  const tmp = path.join(os.tmpdir(), `briefly-prompts-lang-${Date.now()}.json`);
  const svc = new OpinionService({ dataPath: tmp });
  const articles = [
    { id: 'en1', title: 'English story one', short: 's', url: 'https://example.com/en1', image: null, category: 'World', source: 'BBC News', lang: 'en' },
    { id: 'hi1', title: 'हिंदी खबर एक', short: 's', url: 'https://www.bbc.com/hindi/articles/h1', image: null, category: 'India', source: 'BBC News हिंदी', lang: 'hi' },
    { id: 'ta1', title: 'தமிழ் செய்தி ஒன்று', short: 's', url: 'https://www.bbc.com/tamil/articles/t1', image: null, category: 'India', source: 'BBC News தமிழ்', lang: 'ta' },
  ];
  svc.ensurePrompts(articles);
  const hiPrompts = svc.getPrompts('hi');
  const enPrompts = svc.getPrompts('en');
  const taPrompts = svc.getPrompts('ta');
  assert.equal(hiPrompts.length, 1);
  assert.equal(hiPrompts[0].articleId, 'hi1');
  assert.equal(enPrompts.length, 1);
  assert.equal(enPrompts[0].articleId, 'en1');
  assert.equal(taPrompts.length, 1);
  assert.equal(taPrompts[0].articleId, 'ta1');
  assert.equal(svc.getPrompts().length, 3);
  try { fs.unlinkSync(tmp); } catch { /* ignore */ }
});
