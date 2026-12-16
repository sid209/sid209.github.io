'use strict';

const NewsService = require('./newsService');
const { nearestRegion, getRegion, listRegions } = require('./regions');

/**
 * Regional news: state + city stories for a chosen location.
 *
 * A state's feed set is The Hindu's state edition (state-wide) plus the
 * Indian Express city edition of every city we have one for. City stories are
 * the city edition's items plus state stories that mention the city by name.
 * Snapshots are cached per state+city for 10 minutes.
 */

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_STATE_ARTICLES = 40;
const MAX_CITY_ARTICLES = 20;

function fail(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

class RegionalService {
  constructor({ newsService, now } = {}) {
    this.news = newsService || new NewsService();
    this._now = typeof now === 'function' ? now : () => Date.now();
    this.cache = new Map();
  }

  now() {
    return this._now();
  }

  getRegions() {
    return listRegions();
  }

  /** Map coordinates to the nearest state + city. */
  reverseGeocode(lat, lon) {
    const la = Number(lat);
    const lo = Number(lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) {
      throw fail('Valid lat and lon are required');
    }
    return nearestRegion(la, lo);
  }

  feedsFor(state) {
    const feeds = [];
    if (state.hindu) {
      feeds.push({
        id: `regional-hindu-${state.hindu}`,
        name: `The Hindu · ${state.name}`,
        url: `https://www.thehindu.com/news/national/${state.hindu}/feeder/default.rss`,
        defaultCategory: 'India',
        lang: 'en',
      });
    }
    for (const c of state.cities) {
      if (c.ie) {
        feeds.push({
          id: `regional-ie-${c.ie}`,
          name: `Indian Express · ${c.name}`,
          url: `https://indianexpress.com/section/cities/${c.ie}/feed/`,
          defaultCategory: 'India',
          lang: 'en',
        });
      }
    }
    return feeds;
  }

  async getNews({ state: stateName, city: cityName } = {}) {
    const found = getRegion(stateName, cityName);
    if (!found) throw fail('Unknown state or city', 404);
    const { state, city } = found;

    const key = `${state.name}|${city.name}`;
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < CACHE_TTL_MS) return hit.payload;

    const feeds = this.feedsFor(state);
    const results = await Promise.allSettled(feeds.map((f) => this.news.fetchFeed(f)));

    const items = [];
    const sourceStatus = {};
    for (const r of results) {
      if (r.status === 'fulfilled') {
        sourceStatus[r.value.sourceId] = { ok: true, count: r.value.items.length };
        items.push(...r.value.items);
      } else {
        const id = r.reason && r.reason.sourceId ? r.reason.sourceId : 'unknown';
        sourceStatus[id] = { ok: false, error: String(r.reason && r.reason.message ? r.reason.message : r.reason) };
      }
    }

    const ranked = this.news.rank(this.news.filter(this.news.deduplicate(items)));
    const cityFeedId = city.ie ? `regional-ie-${city.ie}` : null;
    const cityNeedle = city.name.toLowerCase();
    const cityArticles = ranked
      .filter((a) => (cityFeedId && a.sourceId === cityFeedId) ||
        `${a.title} ${a.short}`.toLowerCase().includes(cityNeedle))
      .slice(0, MAX_CITY_ARTICLES);

    const payload = {
      state: state.name,
      city: city.name,
      generatedAt: new Date(this.now()).toISOString(),
      counts: { state: Math.min(ranked.length, MAX_STATE_ARTICLES), city: cityArticles.length },
      sourceStatus,
      cityArticles,
      stateArticles: ranked.slice(0, MAX_STATE_ARTICLES),
    };
    this.cache.set(key, { at: this.now(), payload });
    return payload;
  }
}

module.exports = RegionalService;
