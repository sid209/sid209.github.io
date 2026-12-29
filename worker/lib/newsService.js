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
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    if (value['#text'] != null) return String(value['#text']);
    if (value['@_type'] === 'text/html' && value['#text']) return String(value['#text']);
    return String(value['#text'] ?? value.value ?? '');
  }
  return String(value);
}

function getLink(raw) {
  let link = '';
  if (raw.link != null) {
    if (typeof raw.link === 'string') link = raw.link;
    else if (raw.link['@_href']) link = raw.link['@_href'];
    else if (raw.link.href) link = raw.link.href;
    else if (raw.link['#text']) link = raw.link['#text'];
    else link = getText(raw.link);
  }
  if (!link && raw.guid) link = getText(raw.guid);
  if (!link && raw.url) link = getText(raw.url);
  return link ? link.trim() : '';
}

function normalizeUrlForDedup(url) {
  return String(url || '').replace(/^https?:\/\//i, '').replace(/^www\./, '')
    .replace(/^feeds\.bbci\.co\.uk\//, 'bbc.co.uk/').toLowerCase();
}

function normalizeTitleForDedup(title) {
  return String(title || '').toLowerCase().replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ').trim().slice(0, 140);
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
    return (Array.isArray(items) ? items : [items]).map((raw) => this.normalizeItem(raw, feed)).filter(Boolean);
  }

  normalizeItem(raw, feed) {
    if (!raw) return null;
    let title = getText(raw.title);
    const googlePublisher = feed.google ? getText(raw.source).trim() : '';
    if (googlePublisher && title.endsWith(` - ${googlePublisher}`)) {
      title = title.slice(0, -(googlePublisher.length + 3)).trim();
    }
    const description = getText(raw.description || raw.summary || raw['content:encoded'] || raw.encoded ||
      raw.content || raw['dc:description'] || raw.excerpt);
    const url = getLink(raw);
    if (!title || !url) return null;
    const rawDate = getText(raw.pubDate || raw.published || raw.updated || raw.date);
    const date = rawDate ? new Date(rawDate) : null;
    const image = this.extractImage(raw);
    const short = summarize(description || title, 60);
    const longText = stripHtml(description || title);
    const sourceDefault = feed.defaultCategory || 'World';
    const category = classify({ title, description: stripHtml(short) || '', sourceDefault, url });
    const story = {
      id: makeShortId(url, title), title: title.replace(/\s+/g, ' ').trim(),
      short, body: longText || short,
      source: googlePublisher || feed.name, sourceId: feed.id,
      lang: feed.lang || 'en', sourceHome: feed.home, category, url,
      image: image ? upgradeImageUrl(image) : null,
      date: date && !isNaN(date.getTime()) ? date.toISOString() : null,
      words: wordCount(short), tags: [sourceDefault],
    };
    if (story.date && Date.now() - new Date(story.date).getTime() > MAX_AGE_MS) return null;
    return story;
  }

  extractImage(raw) {
    if (raw.thumbnail) {
      const t = raw.thumbnail;
      const url = typeof t === 'string' ? t : t['@_url'] || t.url || (typeof t === 'object' ? getText(t) : '');
      if (url) return url;
    }
    if (raw.thumbnails) {
      const arr = Array.isArray(raw.thumbnails) ? raw.thumbnails : [raw.thumbnails];
      for (const t of arr) {
        const url = typeof t === 'string' ? t : t?.['@_url'] || t?.url;
        if (url) return url;
      }
    }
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
    if (raw.enclosure) {
      const enc = raw.enclosure;
      const url = typeof enc === 'string' ? enc : enc['@_url'] || enc.url;
      if (url) return url;
    }
    if (raw.image) {
      const img = raw.image;
      const url = typeof img === 'string' ? img : img['@_url'] || img.url || (typeof img === 'object' ? getText(img) : '');
      if (url) return url;
    }
    const content = getText(raw['content:encoded'] || raw.encoded || raw.content);
    if (content) {
      const m = content.match(/<img[^>]+(?:data-)?src=['"]([^'"]+)['"]/i);
      if (m && m[1] && !m[1].startsWith('undefined') && !m[1].includes('tracking')) return m[1];
    }
    const desc = getText(raw.description || raw.summary || raw.content);
    const m2 = desc.match(/(https?:\/\/[^"'\s<>]+\.(?:jpg|jpeg|png|webp|gif)[^"'\s<>]*)/i);
    if (m2) return m2[1];
    return null;
  }

  deduplicate(items) {
    const seen = new Map(), seenTitles = new Set();
    for (const item of items) {
      const urlKey = item.url ? normalizeUrlForDedup(item.url) : '';
      const titleKey = normalizeTitleForDedup(item.title);
      const key = urlKey || titleKey;
      if (!key) continue;
      const fromGoogle = String(item.sourceId || '').startsWith('google-news');
      if (fromGoogle && titleKey && seenTitles.has(titleKey)) continue;
      if (seen.has(key)) {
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

  filter(items) {
    const cutoff = Date.now() - MAX_AGE_MS;
    return items.filter((it) => {
      if (!it.title || !it.url || !it.image) return false;
      const t = it.title.toLowerCase();
      if (/^download now/.test(t)) return false;
      if (/^find out more here/.test(t)) return false;
      if (/^\s*$/.test(it.title)) return false;
      if (it.date) {
        const ts = new Date(it.date).getTime();
        if (isNaN(ts) || ts < cutoff) return false;
        if (ts > Date.now() + 6 * 60 * 60 * 1000) return false;
      }
      return true;
    });
  }

  rank(items) {
    const sorted = items.sort((a, b) =>
      (b.date ? new Date(b.date).getTime() : 0) - (a.date ? new Date(a.date).getTime() : 0));
    const isGoogle = (it) => String(it.sourceId || '').startsWith('google-news');
    const maxGoogle = Math.floor(MAX_ITEMS * 0.6);
    const googleList = sorted.filter(isGoogle).slice(0, maxGoogle);
    const nativeList = sorted.filter((it) => !isGoogle(it));
    const out = [];
    let gi = 0, ni = 0;
    while (out.length < MAX_ITEMS && (gi < googleList.length || ni < nativeList.length)) {
      for (let k = 0; k < 3 && gi < googleList.length; k++) out.push(googleList[gi++]);
      for (let k = 0; k < 2 && ni < nativeList.length; k++) out.push(nativeList[ni++]);
    }
    return out.slice(0, MAX_ITEMS);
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
      // Never wipe a populated cache with an empty/rate-limited refresh.
      if (!ranked.length) {
        const existing = await db.prepare('SELECT COUNT(*) AS c FROM articles WHERE lang = ?').bind(l).first();
        if ((existing?.c || 0) > 0) {
          await db.prepare(
            `INSERT INTO cache_meta (lang,generated_at,source_status_json,errors_json,last_refresh_at)
             VALUES (?,?,?,?,?)
             ON CONFLICT(lang) DO UPDATE SET source_status_json=excluded.source_status_json,
               errors_json=excluded.errors_json, last_refresh_at=excluded.last_refresh_at`
          ).bind(l, meta?.generated_at || null, JSON.stringify(sourceStatus), JSON.stringify(errors), Date.now()).run();
          return this.getSnapshot(l);
        }
      }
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
