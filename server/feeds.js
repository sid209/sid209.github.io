'use strict';

/**
 * Registry of public RSS/Atom feeds used by the aggregator.
 * All sources are free, no API key required, and are intended for
 * personal/non-commercial use (check each publisher's terms of use).
 */
module.exports = [
  {
    id: 'bbc-news',
    name: 'BBC News',
    home: 'https://www.bbc.com/news',
    url: 'https://feeds.bbci.co.uk/news/rss.xml',
    defaultCategory: 'World',
  },
  {
    id: 'bbc-world',
    name: 'BBC News — World',
    home: 'https://www.bbc.com/news/world',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    defaultCategory: 'World',
  },
  {
    id: 'bbc-business',
    name: 'BBC News — Business',
    home: 'https://www.bbc.com/news/business',
    url: 'https://feeds.bbci.co.uk/news/business/rss.xml',
    defaultCategory: 'Business',
  },
  {
    id: 'bbc-technology',
    name: 'BBC News — Technology',
    home: 'https://www.bbc.com/news/technology',
    url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
    defaultCategory: 'Technology',
  },
  {
    id: 'bbc-sport',
    name: 'BBC Sport',
    home: 'https://www.bbc.com/sport',
    url: 'https://feeds.bbci.co.uk/sport/rss.xml',
    defaultCategory: 'Sports',
  },
  {
    id: 'aljazeera',
    name: 'Al Jazeera',
    home: 'https://www.aljazeera.com',
    url: 'https://www.aljazeera.com/xml/rss/all.xml',
    defaultCategory: 'World',
  },
  {
    id: 'npr',
    name: 'NPR',
    home: 'https://www.npr.org',
    url: 'https://feeds.npr.org/1001/rss.xml',
    defaultCategory: 'World',
  },
  // ---- English viral / entertainment blogs --------------------------------
  {
    id: 'bored-panda',
    name: 'Bored Panda',
    home: 'https://www.boredpanda.com',
    url: 'https://www.boredpanda.com/feed/',
    defaultCategory: 'Viral',
  },
  {
    id: 'mashable',
    name: 'Mashable',
    home: 'https://mashable.com',
    url: 'https://mashable.com/feeds/rss/all',
    defaultCategory: 'Viral',
  },
  {
    id: 'upworthy',
    name: 'Upworthy',
    home: 'https://www.upworthy.com',
    url: 'https://www.upworthy.com/feed',
    defaultCategory: 'Viral',
  },
  {
    id: 'the-tab',
    name: 'The Tab',
    home: 'https://thetab.com',
    url: 'https://thetab.com/feed',
    defaultCategory: 'Viral',
  },
  // ---- English news -------------------------------------------------------
  {
    id: 'indian-express',
    name: 'The Indian Express',
    home: 'https://indianexpress.com',
    url: 'https://indianexpress.com/section/india/feed/',
    defaultCategory: 'India',
  },
  {
    id: 'hindustan-times',
    name: 'Hindustan Times',
    home: 'https://www.hindustantimes.com',
    url: 'https://www.hindustantimes.com/feeds/rss/india-news/rssfeed.xml',
    defaultCategory: 'India',
  },
  {
    id: 'the-guardian',
    name: 'The Guardian',
    home: 'https://www.theguardian.com',
    url: 'https://www.theguardian.com/world/rss',
    defaultCategory: 'World',
  },

  // ---- English tech news ---------------------------------------------------
  {
    id: 'the-verge',
    name: 'The Verge',
    home: 'https://www.theverge.com',
    url: 'https://www.theverge.com/rss/index.xml',
    defaultCategory: 'Technology',
  },
  {
    id: 'arstechnica',
    name: 'Ars Technica',
    home: 'https://arstechnica.com',
    url: 'https://feeds.arstechnica.com/arstechnica/index',
    defaultCategory: 'Technology',
  },

  // ---- Hindi ---------------------------------------------------------------
  {
    id: 'bbc-hindi',
    name: 'BBC News हिंदी',
    home: 'https://www.bbc.com/hindi',
    url: 'https://feeds.bbci.co.uk/hindi/rss.xml',
    defaultCategory: 'World',
    lang: 'hi',
  },
  {
    id: 'asianet-hindi',
    name: 'Asianet News हिंदी',
    home: 'https://hindi.asianetnews.com',
    url: 'https://hindi.asianetnews.com/rss',
    defaultCategory: 'India',
    lang: 'hi',
  },
  {
    id: 'satya-hindi',
    name: 'Satya Hindi',
    home: 'https://satyahindi.com',
    url: 'https://satyahindi.com/feed/',
    defaultCategory: 'India',
    lang: 'hi',
  },
  {
    id: 'better-india-hindi',
    name: 'The Better India हिंदी',
    home: 'https://hindi.thebetterindia.com',
    url: 'https://hindi.thebetterindia.com/feed/',
    defaultCategory: 'India',
    lang: 'hi',
  },
  {
    id: 'gaon-connection',
    name: 'Gaon Connection',
    home: 'https://www.gaonconnection.com',
    url: 'https://www.gaonconnection.com/feed/',
    defaultCategory: 'India',
    lang: 'hi',
  },
  // ---- Gujarati --------------------------------------------------------------
  {
    id: 'bbc-gujarati',
    name: 'BBC News ગુજરાતી',
    home: 'https://www.bbc.com/gujarati',
    url: 'https://feeds.bbci.co.uk/gujarati/rss.xml',
    defaultCategory: 'World',
    lang: 'gu',
  },
  {
    id: 'tv9-gujarati',
    name: 'TV9 ગુજરાતી',
    home: 'https://tv9gujarati.com',
    url: 'https://tv9gujarati.com/feed/',
    defaultCategory: 'India',
    lang: 'gu',
  },
  {
    id: 'chitralekha',
    name: 'Chitralekha',
    home: 'https://chitralekha.com',
    url: 'https://chitralekha.com/feed/',
    defaultCategory: 'India',
    lang: 'gu',
  },
  {
    id: 'better-india-gujarati',
    name: 'The Better India ગુજરાતી',
    home: 'https://gujarati.thebetterindia.com',
    url: 'https://gujarati.thebetterindia.com/feed/',
    defaultCategory: 'India',
    lang: 'gu',
  },
  // ---- Marathi ---------------------------------------------------------------
  {
    id: 'bbc-marathi',
    name: 'BBC News मराठी',
    home: 'https://www.bbc.com/marathi',
    url: 'https://feeds.bbci.co.uk/marathi/rss.xml',
    defaultCategory: 'World',
    lang: 'mr',
  },
  {
    id: 'pudhari',
    name: 'Pudhari',
    home: 'https://www.pudhari.news',
    url: 'https://www.pudhari.news/feed/',
    defaultCategory: 'India',
    lang: 'mr',
  },
  // ---- Tamil -----------------------------------------------------------------
  {
    id: 'bbc-tamil',
    name: 'BBC News தமிழ்',
    home: 'https://www.bbc.com/tamil',
    url: 'https://feeds.bbci.co.uk/tamil/rss.xml',
    defaultCategory: 'World',
    lang: 'ta',
  },
  {
    id: 'asianet-tamil',
    name: 'Asianet News தமிழ்',
    home: 'https://tamil.asianetnews.com',
    url: 'https://tamil.asianetnews.com/rss',
    defaultCategory: 'India',
    lang: 'ta',
  },
  {
    id: 'vikatan',
    name: 'Vikatan',
    home: 'https://www.vikatan.com',
    url: 'https://www.vikatan.com/feed/',
    defaultCategory: 'India',
    lang: 'ta',
  },
  // ---- Telugu ----------------------------------------------------------------
  {
    id: 'bbc-telugu',
    name: 'BBC News తెలుగు',
    home: 'https://www.bbc.com/telugu',
    url: 'https://feeds.bbci.co.uk/telugu/rss.xml',
    defaultCategory: 'World',
    lang: 'te',
  },
  {
    id: 'asianet-telugu',
    name: 'Asianet News తెలుగు',
    home: 'https://telugu.asianetnews.com',
    url: 'https://telugu.asianetnews.com/rss',
    defaultCategory: 'India',
    lang: 'te',
  },
  {
    id: 'tv9-telugu',
    name: 'TV9 తెలుగు',
    home: 'https://tv9telugu.com',
    url: 'https://tv9telugu.com/feed/',
    defaultCategory: 'India',
    lang: 'te',
  },
  {
    id: '10tv-telugu',
    name: '10TV తెలుగు',
    home: 'https://www.10tv.in',
    url: 'https://www.10tv.in/feed/',
    defaultCategory: 'India',
    lang: 'te',
  },
  {
    id: 'ntv-telugu',
    name: 'NTV తెలుగు',
    home: 'https://ntvtelugu.com',
    url: 'https://ntvtelugu.com/feed/',
    defaultCategory: 'India',
    lang: 'te',
  },
  // ---- Bengali ---------------------------------------------------------------
  {
    id: 'bbc-bengali',
    name: 'BBC News বাংলা',
    home: 'https://www.bbc.com/bengali',
    url: 'https://feeds.bbci.co.uk/bengali/rss.xml',
    defaultCategory: 'World',
    lang: 'bn',
  },
  {
    id: 'prothom-alo',
    name: 'Prothom Alo',
    home: 'https://www.prothomalo.com',
    url: 'https://www.prothomalo.com/feed/',
    defaultCategory: 'World',
    lang: 'bn',
  },
  {
    id: 'global-voices-bengali',
    name: 'Global Voices বাংলা',
    home: 'https://bn.globalvoices.org',
    url: 'https://bn.globalvoices.org/feed/',
    defaultCategory: 'World',
    lang: 'bn',
  },
  // ---- Odia ------------------------------------------------------------------
  // (OdishaTV's RSS publishes in English, so it is not part of the Odia feed.)
  {
    id: 'dharitri',
    name: 'Dharitri',
    home: 'https://www.dharitri.com',
    url: 'https://www.dharitri.com/feed/',
    defaultCategory: 'India',
    lang: 'or',
  },
  {
    id: 'odisha-sambad',
    name: 'Odisha Sambad',
    home: 'https://odishasambad.in',
    url: 'https://odishasambad.in/feed/',
    defaultCategory: 'India',
    lang: 'or',
  },
  // ---- Kannada ---------------------------------------------------------------
  {
    id: 'prajavani',
    name: 'Prajavani',
    home: 'https://www.prajavani.net',
    url: 'https://www.prajavani.net/feed',
    defaultCategory: 'India',
    lang: 'kn',
  },
  {
    id: 'asianet-kannada',
    name: 'Asianet News Kannada',
    home: 'https://kannada.asianetnews.com',
    url: 'https://kannada.asianetnews.com/rss',
    defaultCategory: 'India',
    lang: 'kn',
  },
];

// ---- Google News (all topics, per language edition) -------------------------
// Google has no Kannada/Odia editions (they silently fall back to Hindi), so
// those languages keep their native sources only.

const GOOGLE_LANGS = [
  { code: 'en', hl: 'en-IN', label: 'English' },
  { code: 'hi', hl: 'hi', label: 'हिंदी' },
  { code: 'gu', hl: 'gu', label: 'ગુજરાતી' },
  { code: 'ta', hl: 'ta', label: 'தமிழ்' },
  { code: 'te', hl: 'te', label: 'తెలుగు' },
  { code: 'bn', hl: 'bn', label: 'বাংলা' },
  { code: 'mr', hl: 'mr', label: 'मराठी' },
];

const GOOGLE_TOPICS = [
  { slug: 'WORLD', label: 'World', category: 'World' },
  { slug: 'NATION', label: 'India', category: 'India' },
  { slug: 'BUSINESS', label: 'Business', category: 'Business' },
  { slug: 'TECHNOLOGY', label: 'Technology', category: 'Technology' },
  { slug: 'ENTERTAINMENT', label: 'Entertainment', category: 'Entertainment' },
  { slug: 'SPORTS', label: 'Sports', category: 'Sports' },
  { slug: 'SCIENCE', label: 'Science', category: 'Technology' },
  { slug: 'HEALTH', label: 'Health', category: 'World' },
];

for (const lang of GOOGLE_LANGS) {
  const params = `hl=${lang.hl}&gl=IN&ceid=IN:${lang.code}`;
  module.exports.push({
    id: `google-news-${lang.code}`,
    name: `Google News · ${lang.label}`,
    home: 'https://news.google.com',
    url: `https://news.google.com/rss?${params}`,
    defaultCategory: 'World',
    lang: lang.code,
    google: true,
  });
  for (const topic of GOOGLE_TOPICS) {
    module.exports.push({
      id: `google-news-${lang.code}-${topic.slug.toLowerCase()}`,
      name: `Google News · ${lang.label} · ${topic.label}`,
      home: 'https://news.google.com',
      url: `https://news.google.com/rss/headlines/section/topic/${topic.slug}?${params}`,
      defaultCategory: topic.category,
      lang: lang.code,
      google: true,
    });
  }
}

/** Strip tracking params from a URL for dedup purposes. */
function normalizeUrl(url) {
  if (!url) return '';
  try {
    const u = new URL(url);
    u.search = '';
    u.hash = '';
    // Keep pathname, lowercase host
    u.hostname = u.hostname.toLowerCase();
    return u.toString().replace(/\/$/, '');
  } catch {
    return String(url).replace(/\/$/, '');
  }
}

module.exports.normalizeUrl = normalizeUrl;
