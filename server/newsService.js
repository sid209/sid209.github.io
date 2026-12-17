'use strict';

const { XMLParser } = require('fast-xml-parser');
const FEEDS = require('./feeds');
const { summarize, makeShortId, stripHtml, wordCount, upgradeImageUrl } = require('./summarize');
const { classify, CATEGORIES } = require('./classify');

const MAX_AGE_MS = 48 * 60 * 60 * 1000; // keep items from last 48h
const MAX_ITEMS = 220;

// English, Hindi, Gujarati, Kannada, Tamil, Telugu, Bengali, Odia, Marathi.
const SUPPORTED_LANGS = ['en', 'hi', 'gu', 'kn', 'ta', 'te', 'bn', 'or', 'mr'];

function normalizeLang(lang) {
  return SUPPORTED_LANGS.includes(lang) ? lang : 'en';
}

/**
 * Interest-based ranking: stories whose category matches one of the reader's
 * interests come first; everything else keeps its order after them.
 * The sort is stable, so the feed's newest-first order is preserved in groups.
 */
function rankByInterests(articles = [], interests = []) {
  const list = Array.isArray(interests) ? interests : String(interests || '').split(',');
  const wanted = new Set(
    list.map((i) => String(i || '').trim().toLowerCase()).filter(Boolean)
  );
  if (!wanted.size) return articles;
  const rank = (a) => (wanted.has(String((a && a.category) || '').toLowerCase()) ? 0 : 1);
  return [...articles].sort((a, b) => rank(a) - rank(b));
}

function emptyCache() {
  return {
    articles: [],
    byId: new Map(),
    generatedAt: null,
    sourceStatus: {},
    errors: [],
  };
}

class NewsService {
  constructor() {
    this.caches = Object.fromEntries(SUPPORTED_LANGS.map((l) => [l, emptyCache()]));
    // Back-compat alias for the default (English) cache.
    this.cache = this.caches.en;
    this.refreshingLangs = new Set();
    this.lastRefreshAtByLang = {};
    // Optional provider of extra feeds (e.g. approved creator blogs).
    this.extraFeeds = null;
    // Legacy single-value fields kept in sync for any external readers.
    this.refreshing = false;
    this.lastRefreshAt = null;
  }

  /** Register a function returning extra feeds to aggregate (creator blogs). */
  setExtraFeeds(provider) {
    this.extraFeeds = typeof provider === 'function' ? provider : null;
  }

  allFeeds() {
    const extra = this.extraFeeds ? this.extraFeeds() : [];
    return [...FEEDS, ...(Array.isArray(extra) ? extra : [])];
  }

  async refresh({ force = false, lang = 'en' } = {}) {
    const normalizedLang = normalizeLang(lang);
    if (this.refreshingLangs.has(normalizedLang)) return this.getSnapshot(normalizedLang);
    // Skip if refreshed recently (unless forced)
    const lastAt = this.lastRefreshAtByLang[normalizedLang];
    if (!force && lastAt && Date.now() - lastAt < 10 * 60 * 1000) {
      return this.getSnapshot(normalizedLang);
    }
    this.refreshingLangs.add(normalizedLang);
    if (normalizedLang === 'en') this.refreshing = true;
    try {
      const langFeeds = this.allFeeds().filter((f) => normalizeLang(f.lang || 'en') === normalizedLang);
      const results = await Promise.allSettled(langFeeds.map((f) => this.fetchFeed(f)));
      const articles = [];
      const sourceStatus = {};
      const errors = [];
      for (const r of results) {
        if (r.status === 'fulfilled') {
          sourceStatus[r.value.sourceId] = { ok: true, count: r.value.items.length };
          articles.push(...r.value.items);
        } else {
          errors.push(String(r.reason && r.reason.message ? r.reason.message : r.reason));
          sourceStatus[r.reason && r.reason.sourceId ? r.reason.sourceId : 'unknown'] = {
            ok: false,
            error: String(r.reason && r.reason.message ? r.reason.message : r.reason),
          };
        }
      }
      const deduped = this.deduplicate(articles);
      const filtered = this.filter(deduped);
      const scored = this.rank(filtered);

      const byId = new Map();
      for (const a of scored) byId.set(a.id, a);

      const langCache = {
        articles: scored,
        byId,
        generatedAt: new Date().toISOString(),
        sourceStatus,
        errors,
      };
      this.caches[normalizedLang] = langCache;
      if (normalizedLang === 'en') {
        this.cache = langCache;
        this.lastRefreshAt = Date.now();
      }
      this.lastRefreshAtByLang[normalizedLang] = Date.now();
    } finally {
      this.refreshingLangs.delete(normalizedLang);
      if (normalizedLang === 'en') this.refreshing = false;
    }
    return this.getSnapshot(normalizedLang);
  }

  async fetchFeed(feed) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(feed.url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'BrieflyNewsReader/1.0 (personal news aggregator)',
          Accept: 'application/rss+xml, application/xml, text/xml, */*',
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = await res.text();
      const items = this.parseFeed(xml, feed);
      return { sourceId: feed.id, sourceName: feed.name, items, url: feed.url };
    } catch (err) {
      const e = new Error(`${feed.id}: ${err.message}`);
      e.sourceId = feed.id;
      throw e;
    } finally {
      clearTimeout(timeout);
    }
  }

  parseFeed(xml, feed) {
    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: '@_',
      parseTagValue: false,
      trimValues: true,
      // Strip namespaces like <media:thumbnail> to plain keys
      removeNSPrefix: true,
      isArray: (name) => name === 'item' || name === 'entry',
      // Google News descriptions are full of escaped HTML; keep entity
      // decoding but allow more expansions than the conservative default.
      processEntities: { maxTotalExpansions: 100000 },
    });
    const doc = parser.parse(xml);
    const root = doc.rss || doc.feed;
    if (!root) return [];

    const channel = root.channel || root;
    let items = [];
    if (Array.isArray(channel.item)) items = channel.item;
    else if (channel.item) items = [channel.item];
    else if (Array.isArray(channel.entry)) items = channel.entry;
    else if (channel.entry) items = [channel.entry];

    const out = [];
    for (const raw of items) {
      const item = this.normalizeItem(raw, feed);
      if (item) out.push(item);
    }
    return out;
  }

  normalizeItem(raw, feed) {
    if (!raw) return null;
    let title = this.getText(raw.title);
    // Google News appends " - Publisher" to every headline; we carry the
    // publisher separately, so strip it for a clean title (and better dedup).
    const googlePublisher = feed.google ? this.getText(raw.source).trim() : '';
    if (googlePublisher && title.endsWith(` - ${googlePublisher}`)) {
      title = title.slice(0, -(googlePublisher.length + 3)).trim();
    }
    const description = this.getText(raw.description || raw.summary || raw['content:encoded'] || raw.encoded || raw.content || raw['dc:description'] || raw.excerpt);
    const url = this.getLink(raw);
    if (!title || !url) return null;

    const rawDate = this.getText(raw.pubDate || raw.published || raw.updated || raw.date);
    const date = rawDate ? new Date(rawDate) : null;
    const image = this.extractImage(raw);

    const short = summarize(description || title, 60);
    const longText = stripHtml(description || title);

    const sourceDefault = feed.defaultCategory || 'World';
    const category = classify({
      title,
      description: stripHtml(short) || '',
      sourceDefault,
      url,
    });

    const story = {
      id: makeShortId(url, title),
      title: title.replace(/\s+/g, ' ').trim(),
      short,
      body: longText || short,
      source: googlePublisher || feed.name,
      sourceId: feed.id,
      lang: feed.lang || 'en',
      sourceHome: feed.home,
      category,
      url,
      image: image ? upgradeImageUrl(image) : null,
      date: date && !isNaN(date.getTime()) ? date.toISOString() : null,
      words: wordCount(short),
      tags: [feed.defaultCategory || 'World'],
    };
    // Only keep sensible dates
    if (story.date && Date.now() - new Date(story.date).getTime() > MAX_AGE_MS) return null;
    return story;
  }

  getText(value) {
    if (value == null) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'object') {
      if (value['#text'] != null) return String(value['#text']);
      if (value['@_type'] === 'text/html' && value['#text']) return String(value['#text']);
      return String(value['#text'] ?? value.value ?? '');
    }
    return String(value);
  }

  getLink(raw) {
    let link = '';
    if (raw.link != null) {
      if (typeof raw.link === 'string') link = raw.link;
      else if (raw.link['@_href']) link = raw.link['@_href'];
      else if (raw.link.href) link = raw.link.href;
      else if (raw.link['#text']) link = raw.link['#text'];
      else link = this.getText(raw.link);
    }
    if (!link && raw.guid) link = this.getText(raw.guid);
    if (!link && raw.url) link = this.getText(raw.url);
    return link ? link.trim() : '';
  }

  extractImage(raw) {
    // BBC media:thumbnail
    if (raw.thumbnail) {
      const t = raw.thumbnail;
      const url = typeof t === 'string' ? t : t['@_url'] || t.url || (typeof t === 'object' ? this.getText(t) : '');
      if (url) return url;
    }
    if (raw.thumbnails) {
      const arr = Array.isArray(raw.thumbnails) ? raw.thumbnails : [raw.thumbnails];
      for (const t of arr) {
        const url = typeof t === 'string' ? t : t['@_url'] || t.url;
        if (url) return url;
      }
    }
    // media:content (namespace is stripped, so it can arrive as `content`;
    // Atom's <content> is HTML text, so only take object/URL forms)
    const mediaContent = raw['media:content'] || raw.content;
    if (mediaContent) {
      const arr = Array.isArray(mediaContent) ? mediaContent : [mediaContent];
      for (const mc of arr) {
        if (!mc) continue;
        const url = typeof mc === 'string'
          ? (/^https?:\/\/\S+\.(?:jpe?g|png|webp|gif)(?:\?\S*)?$/i.test(mc) ? mc : '')
          : mc['@_url'] || mc.url;
        if (url) return url;
      }
    }
    // <enclosure url="...">
    if (raw.enclosure) {
      const enc = raw.enclosure;
      const url = typeof enc === 'string' ? enc : enc['@_url'] || enc.url;
      if (url) return url;
    }
    // <image>
    if (raw.image) {
      const img = raw.image;
      const url = typeof img === 'string' ? img : img['@_url'] || img.url || (typeof img === 'object' ? this.getText(img) : '');
      if (url) return url;
    }
    // First <img src> inside content:encoded (NPR, Dharitri, many WordPress feeds)
    const content = this.getText(raw['content:encoded'] || raw.encoded || raw.content);
    if (content) {
      const m = content.match(/<img[^>]+(?:data-)?src=['"]([^'"]+)['"]/i);
      if (m && m[1] && !m[1].startsWith('undefined') && !m[1].includes('tracking')) return m[1];
    }
    // Simple heuristic: first https:// image-ish URL in description
    const desc = this.getText(raw.description || raw.summary || raw.content);
    const m2 = desc.match(/(https?:\/\/[^"'\s<>]+\.(?:jpg|jpeg|png|webp|gif)[^"'\s<>]*)/i);
    if (m2) return m2[1];
    return null;
  }

  deduplicate(items) {
    const seen = new Map();
    const seenTitles = new Set();
    for (const item of items) {
      const urlKey = item.url ? this.normalizeUrlForDedup(item.url) : '';
      const titleKey = this.normalizeTitleForDedup(item.title);
      const key = urlKey || titleKey;
      if (!key) continue;
      // Google News re-lists stories we already have from the publisher's own
      // feed (different URL, same headline) - drop the Google copy.
      const fromGoogle = String(item.sourceId || '').startsWith('google-news');
      if (fromGoogle && titleKey && seenTitles.has(titleKey)) continue;
      if (seen.has(key)) {
        // keep the more recent one
        const existing = seen.get(key);
        const newer = new Date(item.date || 0).getTime() > new Date(existing.date || 0).getTime();
        if (newer) seen.set(key, item);
        continue;
      }
      seen.set(key, item);
      if (titleKey) seenTitles.add(titleKey);
    }
    return [...seen.values()];
  }

  normalizeUrlForDedup(url) {
    return url.replace(/^https?:\/\//i, '').replace(/^www\./, '').replace(/^feeds\.bbci\.co\.uk\//, 'bbc.co.uk/').toLowerCase();
  }

  normalizeTitleForDedup(title) {
    return String(title)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);
  }

  filter(items) {
    const cutoff = Date.now() - MAX_AGE_MS;
    return items.filter((it) => {
      if (!it.title || !it.url) return false;
      // Every story must have an image - if there's no image, don't show it.
      if (!it.image) return false;
      // Skip "App Store/Download" ads-ish items
      const t = it.title.toLowerCase();
      if (/^download now/.test(t)) return false;
      if (/^find out more here/.test(t)) return false;
      if (/^\s*$/.test(it.title)) return false;
      if (it.date) {
        const ts = new Date(it.date).getTime();
        if (isNaN(ts) || ts < cutoff) return false;
        if (ts > Date.now() + 6 * 60 * 60 * 1000) return false; // invalid future
      }
      return true;
    });
  }

  rank(items) {
    const sorted = items.sort((a, b) => {
      const da = a.date ? new Date(a.date).getTime() : 0;
      const db = b.date ? new Date(b.date).getTime() : 0;
      return db - da;
    });
    // Google News supplies the bulk of fresh stories, but blend it with the
    // native-language publishers instead of letting it bury them: 3 Google
    // stories for every 2 native ones, each group in date order.
    const isGoogle = (it) => String(it.sourceId || '').startsWith('google-news');
    const maxGoogle = Math.floor(MAX_ITEMS * 0.6);
    const googleList = sorted.filter(isGoogle).slice(0, maxGoogle);
    const nativeList = sorted.filter((it) => !isGoogle(it));
    const out = [];
    let gi = 0;
    let ni = 0;
    while (out.length < MAX_ITEMS && (gi < googleList.length || ni < nativeList.length)) {
      for (let k = 0; k < 3 && gi < googleList.length; k++) out.push(googleList[gi++]);
      for (let k = 0; k < 2 && ni < nativeList.length; k++) out.push(nativeList[ni++]);
    }
    return out.slice(0, MAX_ITEMS);
  }

  getSnapshot(lang = 'en') {
    const normalizedLang = normalizeLang(lang);
    const cache = this.caches[normalizedLang] || emptyCache();
    const articles = cache.articles;
    const categories = {};
    const counts = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
    for (const a of articles) {
      counts[a.category] = (counts[a.category] || 0) + 1;
      (categories[a.category] = categories[a.category] || []).push(a);
    }
    return {
      lang: normalizedLang,
      articles,
      categories: counts,
      byCategory: categories,
      generatedAt: cache.generatedAt,
      sourceStatus: cache.sourceStatus,
      errors: cache.errors,
      lastRefreshAt: this.lastRefreshAtByLang[normalizedLang] || null,
    };
  }

  getAll(lang = 'en') {
    return this.getSnapshot(lang).articles;
  }

  search(query, limit = 40, lang = 'en') {
    if (!query || !query.trim()) return [];
    const q = query.trim().toLowerCase();
    const terms = q.split(/\s+/);
    const scored = this.getAll(lang)
      .map((a) => {
        const text = `${a.title} ${a.short} ${a.source}`.toLowerCase();
        let score = 0;
        for (const term of terms) {
          const idx = text.indexOf(term);
          if (idx >= 0) {
            score += a.title.toLowerCase().includes(term) ? 10 : 4;
            score += text.split(term).length - 1;
          } else return null;
        }
        // boost recent
        const recency = a.date ? Math.max(0, 1 - (Date.now() - new Date(a.date).getTime()) / (24 * 3600 * 1000)) : 0;
        return { article: a, score: score + recency * 2 };
      })
      .filter(Boolean)
      .sort((x, y) => y.score - x.score);
    return scored.slice(0, limit).map((s) => s.article);
  }

  byId(id) {
    for (const cache of Object.values(this.caches)) {
      const hit = cache.byId.get(id);
      if (hit) return hit;
    }
    return null;
  }
}

module.exports = NewsService;
module.exports.normalizeLang = normalizeLang;
module.exports.rankByInterests = rankByInterests;
module.exports.SUPPORTED_LANGS = SUPPORTED_LANGS;
