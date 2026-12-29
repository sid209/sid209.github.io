import { nearestRegion, getRegion, listRegions } from './regions.js';
import { fail, jsonParse } from './util.js';

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_STATE_ARTICLES = 40;
const MAX_CITY_ARTICLES = 20;

export class RegionalService {
  constructor(env, newsService) {
    this.db = env.DB;
    this.news = newsService;
  }

  getRegions() { return listRegions(); }

  reverseGeocode(lat, lon) {
    const la = Number(lat), lo = Number(lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) {
      throw fail('Invalid latitude or longitude', 400);
    }
    return nearestRegion(la, lo);
  }

  feedsFor(state) {
    const feeds = [];
    if (state.hindu) {
      feeds.push({
        id: 'regional-hindu-' + state.hindu,
        name: `The Hindu · ${state.name}`,
        url: `https://www.thehindu.com/news/national/${state.hindu}/feeder/default.rss`,
        defaultCategory: 'India', lang: 'en',
      });
    }
    for (const c of state.cities || []) {
      if (c.ie) feeds.push({
        id: 'regional-ie-' + c.ie,
        name: `Indian Express · ${c.name}`,
        url: `https://indianexpress.com/section/cities/${c.ie}/feed/`,
        defaultCategory: 'India', lang: 'en',
      });
    }
    return feeds;
  }

  async getNews({ state: stateName, city: cityName } = {}) {
    const state = getRegion(String(stateName || ''));
    if (!state) throw fail('Unknown state', 404);
    const city = String(cityName || state.cities?.[0]?.name || '');
    const key = `${state.name}|${city}`;
    const cached = await this.db.prepare('SELECT * FROM regional_cache WHERE cache_key = ?').bind(key).first();
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return jsonParse(cached.payload_json, null);

    const feeds = this.feedsFor(state);
    const results = await Promise.allSettled(feeds.map((f) => this.news.fetchFeed(f)));
    const items = [];
    const sourceStatus = {};
    results.forEach((r, i) => {
      const feed = feeds[i];
      if (r.status === 'fulfilled') {
        try {
          const parsed = this.news.parseFeed(r.value, feed);
          sourceStatus[feed.id] = { ok: true, count: parsed.length };
          items.push(...parsed);
        } catch (err) {
          sourceStatus[feed.id] = { ok: false, error: err.message || 'parse failed' };
        }
      } else {
        sourceStatus[feed.id] = { ok: false, error: r.reason?.message || 'fetch failed' };
      }
    });
    const ranked = this.news.rank(this.news.filter(this.news.deduplicate(items)));
    const cityFeedIds = new Set(feeds.filter((f) => f.name.includes(city)).map((f) => f.id));
    const cityLower = city.toLowerCase();
    const cityArticles = ranked.filter((a) =>
      cityFeedIds.has(a.sourceId) || `${a.title} ${a.short}`.toLowerCase().includes(cityLower)
    ).slice(0, MAX_CITY_ARTICLES);
    const payload = {
      state: state.name, city,
      generatedAt: new Date().toISOString(),
      counts: { state: Math.min(ranked.length, MAX_STATE_ARTICLES), city: cityArticles.length },
      sourceStatus, cityArticles, stateArticles: ranked.slice(0, MAX_STATE_ARTICLES),
    };
    await this.db.prepare(
      'INSERT INTO regional_cache (cache_key,at,payload_json) VALUES (?,?,?) ON CONFLICT(cache_key) DO UPDATE SET at=excluded.at,payload_json=excluded.payload_json'
    ).bind(key, Date.now(), JSON.stringify(payload)).run();
    return payload;
  }
}
