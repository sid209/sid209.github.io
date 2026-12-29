import { XMLParser } from 'fast-xml-parser';
import FEEDS, { normalizeUrl as normalizeFeedUrl } from './feeds.js';
import { summarize, makeShortId, stripHtml, wordCount, upgradeImageUrl } from './summarize.js';
import { classify, CATEGORIES } from './classify.js';
import { jsonParse } from './util.js';

export const SUPPORTED_LANGS = ['en', 'hi', 'gu', 'kn', 'ta', 'te', 'bn', 'or', 'mr'];
export const normalizeLang = (lang) => (SUPPORTED_LANGS.includes(String(lang || '').toLowerCase())
  ? String(lang).toLowerCase() : 'en');

const MAX_AGE_MS = 48 * 60 * 60 * 1000;
const MAX_ITEMS = 220;
const REFRESH_TTL_MS = 10 * 60 * 1000;
const FEED_TIMEOUT_MS = 15000;
const HEADERS = {
  'User-Agent': 'BrieflyNewsReader/1.0 (personal news aggregator)',
  Accept: 'application/rss+xml, application/xml, text/xml, */*',
};

function textOf(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) return textOf(v[0]);
  if (typeof v === 'object') return textOf(v['#text'] || v['@_href'] || '');
  return '';
}

function getText(value) {
  return stripHtml(textOf(value)).replace(/\s+/g, ' ').trim();
}

function getLink(raw) {
  const link = raw?.link;
  if (typeof link === 'string') return link.trim();
  if (Array.isArray(link)) {
    const alt = link.find((l) => (typeof l === 'object' && (l['@_rel'] === 'alternate' || !l['@_rel'])) || typeof l === 'string');
    return textOf(alt && typeof alt === 'object' ? alt['@_href'] : alt).trim();
  }
  if (link && typeof link === 'object') return textOf(link['@_href'] || link['#text']).trim();
  return textOf(raw?.guid || raw?.id).trim();
}

function normalizeUrlForDedup(url) {
  try {
    const u = new URL(String(url || ''));
    return (u.hostname.replace(/^www\./, '').replace(/^feeds\.bbci\.co\.uk$/, 'bbc.co.uk') +
      u.pathname.replace(/\/$/, '') + u.search).toLowerCase();
  } catch { return ''; }
}

function normalizeTitleForDedup(title) {
  return String(title || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097F]+/g, '').slice(0, 140);
}

export function rankByInterests(articles, interests) {
  const wanted = String(interests || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!wanted.length) return articles;
  return [...articles].sort((a, b) => {
    const ai = wanted.indexOf(String(a.category || '').toLowerCase());
    const bi = wanted.indexOf(String(b.category || '').toLowerCase());
    const ar = ai < 0 ? 999 : ai;
    const br = bi < 0 ? 999 : bi;
    if (ar !== br) return ar - br;
    return new Date(b.date || 0) - new Date(a.date || 0);
  });
}

export class NewsService {
  constructor(env) {
    this.env = env;
    this.extraFeeds = null;
    this.refreshingLangs = new Set();
  }

  setExtraFeeds(fn) { this.extraFeeds = fn; }

  async allFeeds(lang = 'en') {
    const l = normalizeLang(lang);
    const list = FEEDS.filter((f) => normalizeLang(f.lang || 'en') === l);
    const extraRaw = this.extraFeeds ? await this.extraFeeds() : [];
    const extra = (Array.isArray(extraRaw) ? extraRaw : []).filter((f) => normalizeLang(f.lang || 'en') === l);
    return [...list, ...extra];
  }

  async fetchFeed(feed) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FEED_TIMEOUT_MS);
    try {
      const res = await fetch(feed.url, { signal: controller.signal, headers: HEADERS });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.text();
    } catch (err) {
      const wrapped = new Error(`${feed.id}: ${err.name === 'AbortError' ? 'timeout' : (err.message || 'fetch failed')}`);
      wrapped.sourceId = feed.id;
      throw wrapped;
    } finally { clearTimeout(timer); }
  }

  parseFeed(xml, feed) {
    const parser = new XMLParser({
      ignoreAttributes: false, attributeNamePrefix: '@_', parseTagValue: false,
      trimValues: true, removeNSPrefix: true,
      isArray: (name) => name === 'item' || name === 'entry',
      processEntities: { maxTotalExpansions: 100000 },
    });
    const doc = parser.parse(xml);
    const root = doc?.rss || doc?.feed || {};
    const channel = root.channel || root;
    const items = channel.item || channel.entry || [];
    return (Array.isArray(items) ? items : [items]).map((raw) => this.normalizeItem(raw, feed));
  }

  normalizeItem(raw, feed) {
    let title = getText(raw?.title);
    if (feed.id && String(feed.id).startsWith('gn-')) title = title.replace(/\s+-\s+[^-]+$/, '').trim();
    const link = getLink(raw);
    const dateRaw = textOf(raw?.pubDate || raw?.published || raw?.updated || raw?.['dc:date']);
    const date = dateRaw && !isNaN(Date.parse(dateRaw)) ? new Date(dateRaw).toISOString() : null;
    const description = getText(raw?.description || raw?.summary || raw?.content || raw?.['content:encoded']);
    const body = summarize(description, 60);
    const short = body || title;
    const image = upgradeImageUrl(this.extractImage(raw)) || feed.image || null;
    const category = (feed.defaultCategory && classify({ title, description, sourceDefault: feed.defaultCategory, url: link }))
      || classify({ title, description, url: link }) || 'World';
    return {
      id: makeShortId(link || title, title),
      title, short, body,
      source: feed.name || textOf(channelTitle(raw, feed)) || 'News',
      sourceId: feed.id || '',
      lang: feed.lang || 'en',
      sourceHome: feed.home || '',
      category, url: link, image, date,
      words: wordCount(short),
      tags: [feed.defaultCategory || 'World'],
    };
  }

  extractImage(raw) {
    const html = [textOf(raw?.['media:content']?.['@_url']),
      textOf(raw?.['media:thumbnail']?.['@_url']),
      textOf(raw?.enclosure?.['@_url']),
      textOf(raw?.description || raw?.summary || raw?.content || raw?.['content:encoded']),
      textOf(raw?.['media:group']?.['media:thumbnail']?.['@_url']),
      textOf(raw?.['media:group']?.['media:content']?.['@_url'])].join(' ');
    const img = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (img && /^https?:\/\//i.test(img[1])) return img[1];
    const url = html.match(/https?:\/\/[^\s"'<>)]+\.(?:jpg|jpeg|png|webp|gif)(?:\?[^\s"'<>)]*)?/i);
    if (url) return url[0];
    const any = html.match(/https?:\/\/[^\s"'<>)]+/i);
    return any && /\.(?:jpg|jpeg|png|webp|gif)|image|photo|thumb|media/i.test(any[0]) ? any[0] : null;
  }

  deduplicate(items) {
    const seenUrl = new Set(), seenTitle = new Set(), byId = new Map();
    for (const a of items) {
      const uk = normalizeUrlForDedup(a.url);
      const tk = normalizeTitleForDedup(a.title);
      if (!uk && !tk) continue;
      if (tk && String(a.sourceId || '').startsWith('gn-') && seenTitle.has(tk)) continue;
      if (uk && seenUrl.has(uk)) {
        const prev = byId.get(uk);
        if (prev && new Date(a.date || 0) > new Date(prev.date || 0)) {
          byId.set(uk, a);
          if (tk) seenTitle.add(tk);
        }
        continue;
      }
      if (uk) seenUrl.add(uk);
      if (tk) seenTitle.add(tk);
      byId.set(uk || tk, a);
    }
    return [...byId.values()];
  }

  filter(items) {
    const now = Date.now();
    return items.filter((a) => {
      if (!a.title || !a.url || !a.image) return false;
      const t = a.title.toLowerCase();
      if (t.startsWith('download now') || t.startsWith('find out more here')) return false;
      if (a.date) {
        const d = Date.parse(a.date);
        if (d < now - MAX_AGE_MS || d > now + 6 * 3600 * 1000) return false;
      }
      return true;
    });
  }

  rank(items) {
    const sorted = items.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    const google = sorted.filter((a) => String(a.sourceId || '').startsWith('gn-'));
    const native = sorted.filter((a) => !String(a.sourceId || '').startsWith('gn-'));
    const maxGoogle = Math.floor(MAX_ITEMS * 0.6);
    const g = google.slice(0, maxGoogle);
    const out = [];
    let gi = 0, ni = 0;
    while (out.length < MAX_ITEMS && (gi < g.length || ni < native.length)) {
      for (let k = 0; k < 3 && gi < g.length && out.length < MAX_ITEMS; k++) out.push(g[gi++]);
      for (let k = 0; k < 2 && ni < native.length && out.length < MAX_ITEMS; k++) out.push(native[ni++]);
    }
    return out;
  }

  async refresh({ force = false, lang = 'en' } = {}) {
    const l = normalizeLang(lang);
    const db = this.env.DB;
    const meta = await db.prepare('SELECT * FROM cache_meta WHERE lang = ?').bind(l).first();
    const lastAt = meta?.last_refresh_at || 0;
    if (!force && lastAt && Date.now() - lastAt < REFRESH_TTL_MS) return this.getSnapshot(l);
    if (this.refreshingLangs.has(l)) return this.getSnapshot(l);
    this.refreshingLangs.add(l);
    try {
      const feeds = await this.allFeeds(l);
      const results = await Promise.allSettled(feeds.map((f) => this.fetchFeed(f)));
      const items = [];
      const sourceStatus = {};
      const errors = [];
      results.forEach((r, i) => {
        const feed = feeds[i];
        if (r.status === 'fulfilled') {
          try {
            const parsed = this.parseFeed(r.value, feed);
            sourceStatus[feed.id] = { ok: true, count: parsed.length };
            items.push(...parsed);
          } catch (err) {
            sourceStatus[feed.id] = { ok: false, error: err.message || 'parse failed' };
            errors.push(`${feed.id}: ${err.message || 'parse failed'}`);
          }
        } else {
          const msg = r.reason?.message || 'fetch failed';
          sourceStatus[feed.id] = { ok: false, error: msg };
          errors.push(msg);
        }
      });
      const ranked = this.rank(this.filter(this.deduplicate(items)));
      const generatedAt = new Date().toISOString();
      const stmts = [
        db.prepare('DELETE FROM articles WHERE lang = ?').bind(l),
        ...ranked.map((a, i) => db.prepare(
          `INSERT INTO articles (id,lang,title,short,body,source,source_id,source_home,category,url,image,date,words,tags_json,rank)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        ).bind(a.id, l, a.title, a.short, a.body, a.source, a.sourceId || '', a.sourceHome || '',
          a.category, a.url, a.image, a.date, a.words || 0, JSON.stringify(a.tags || []), i)),
        db.prepare(
          `INSERT INTO cache_meta (lang,generated_at,source_status_json,errors_json,last_refresh_at)
           VALUES (?,?,?,?,?)
           ON CONFLICT(lang) DO UPDATE SET generated_at=excluded.generated_at,
             source_status_json=excluded.source_status_json, errors_json=excluded.errors_json,
             last_refresh_at=excluded.last_refresh_at`
        ).bind(l, generatedAt, JSON.stringify(sourceStatus), JSON.stringify(errors), Date.now()),
      ];
      for (let i = 0; i < stmts.length; i += 90) await db.batch(stmts.slice(i, i + 90));
      return this.getSnapshot(l);
    } finally { this.refreshingLangs.delete(l); }
  }

  async getSnapshot(lang = 'en') {
    const l = normalizeLang(lang);
    const db = this.env.DB;
    const meta = await db.prepare('SELECT * FROM cache_meta WHERE lang = ?').bind(l).first();
    const { results } = await db.prepare('SELECT * FROM articles WHERE lang = ? ORDER BY rank ASC').bind(l).all();
    const articles = (results || []).map((r) => ({
      id: r.id, title: r.title, short: r.short, body: r.body, source: r.source,
      sourceId: r.source_id, lang: r.lang, sourceHome: r.source_home, category: r.category,
      url: r.url, image: r.image, date: r.date, words: r.words, tags: jsonParse(r.tags_json, []),
    }));
    const categories = {}, byCategory = {};
    for (const a of articles) {
      categories[a.category] = (categories[a.category] || 0) + 1;
      (byCategory[a.category] ||= []).push(a);
    }
    return {
      lang: l, articles, categories, byCategory,
      generatedAt: meta?.generated_at || null,
      sourceStatus: jsonParse(meta?.source_status_json, {}),
      errors: jsonParse(meta?.errors_json, []),
      lastRefreshAt: meta?.last_refresh_at || null,
    };
  }

  async getAll(lang = 'en') { return (await this.getSnapshot(lang)).articles; }

  async search(query, limit = 40, lang = 'en') {
    const terms = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    const articles = await this.getAll(lang);
    const now = Date.now();
    return articles.map((a) => {
      const title = String(a.title || '').toLowerCase();
      const hay = `${title} ${a.short || ''} ${a.source || ''}`.toLowerCase();
      if (!terms.every((t) => hay.includes(t))) return null;
      let score = 0;
      for (const t of terms) {
        if (title.includes(t)) score += 10;
        else score += 4;
        let idx = -1;
        while ((idx = hay.indexOf(t, idx + 1)) >= 0) score++;
      }
      if (a.date) score += 2 * Math.max(0, 1 - (now - Date.parse(a.date)) / MAX_AGE_MS);
      return { a, score };
    }).filter(Boolean).sort((x, y) => y.score - x.score).slice(0, limit).map((x) => x.a);
  }

  async byId(id) {
    if (!id) return null;
    const row = await this.env.DB.prepare('SELECT * FROM articles WHERE id = ? LIMIT 1').bind(String(id)).first();
    if (!row) return null;
    return {
      id: row.id, title: row.title, short: row.short, body: row.body, source: row.source,
      sourceId: row.source_id, lang: row.lang, sourceHome: row.source_home, category: row.category,
      url: row.url, image: row.image, date: row.date, words: row.words, tags: jsonParse(row.tags_json, []),
    };
  }
}

function channelTitle(raw, feed) { return feed?.name || ''; }
export { CATEGORIES };
