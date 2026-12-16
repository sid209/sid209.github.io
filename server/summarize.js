'use strict';

/** Strip HTML tags and decode common entities. */
function stripHtml(html) {
  if (!html) return '';
  let s = String(html);
  s = s.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  s = s.replace(/<style[\s\S]*?<\/style>/gi, ' ');
  s = s.replace(/<img[^>]*\/?>/gi, ' ');
  s = s.replace(/<[^>]+>/g, ' ');
  s = s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#8217;|&#8216;/gi, "'")
    .replace(/&#8220;|&#8221;/gi, '"')
    .replace(/&#8211;|&#8212;/gi, '-')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
  return s;
}

/** Split text into sentences (rough but good enough for news copy). */
function splitSentences(text) {
  if (!text) return [];
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 15);
}

function wordCount(text) {
  return String(text || '').split(/\s+/).filter(Boolean).length;
}

/**
 * Build a bite-sized "short" from raw text, aiming for <= 60 words,
 * keeping full sentences where possible.
 */
function summarize(raw, maxWords = 60) {
  const text = stripHtml(raw);
  if (!text) return '';
  if (wordCount(text) <= maxWords) return text;

  const sentences = splitSentences(text);
  const kept = [];
  let count = 0;
  for (const sentence of sentences) {
    const w = wordCount(sentence);
    if (count + w > maxWords) {
      // Truncate this sentence at the word limit only if nothing kept yet
      if (kept.length === 0) {
        kept.push(sentence.split(/\s+/).slice(0, maxWords).join(' ').replace(/\s+$/, '') + '…');
        count = maxWords;
      }
      break;
    }
    kept.push(sentence);
    count += w;
    if (count >= maxWords * 0.6) break;
  }

  let short = kept.join(' ').trim();
  if (!short) {
    short = text.split(/\s+/).slice(0, maxWords).join(' ').trim() + '…';
  }
  if (wordCount(short) > maxWords) {
    short = short.split(/\s+/).slice(0, maxWords).join(' ').trim() + '…';
  }
  return short;
}

/**
 * Upgrade small CDN image URLs to HD.
 * BBC ichef serves arbitrary widths via /ace/standard/<w>/ and
 * /ace/ws/<w>/ (verified: 1280 works, 1080 does not), plus an
 * /images/ic/<w>x<h>/ service. Other CDNs with small dimension
 * segments (e.g. /320x180/) are scaled up proportionally.
 * Already-large images are returned untouched.
 */
function upgradeImageUrl(url) {
  if (!url || typeof url !== 'string') return url;
  let u = url;

  if (u.includes('ichef.bbci.co.uk')) {
    u = u.replace(/(\/ace\/(?:standard|ws)\/)(\d+)(\/)/, (m, pre, w) => {
      const width = parseInt(w, 10);
      return width > 0 && width <= 640 ? `${pre}1280/` : m;
    });
    u = u.replace(/\/images\/ic\/(\d+)x(\d+)\//, (m, w) => {
      const width = parseInt(w, 10);
      return width > 0 && width <= 480 ? '/images/ic/1280x720/' : m;
    });
    return u;
  }

  // Generic small dimension segment, e.g. /320x180/ or /640/120 no-op.
  u = u.replace(/\/(\d{3,4})x(\d{3,4})(?=[/?#]|$)/, (m, w, h) => {
    const width = parseInt(w, 10);
    const height = parseInt(h, 10);
    if (!(width >= 120 && width <= 480) || !(height > 0)) return m;
    const scale = 1280 / width;
    const newH = Math.min(1440, Math.round(height * scale));
    return `/1280x${newH}`;
  });
  return u;
}

function makeShortId(url, title) {
  const key = `${url || ''}|${title || ''}`.toLowerCase();
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) >>> 0;
  }
  return `a-${h.toString(36)}`;
}

module.exports = { stripHtml, splitSentences, wordCount, summarize, makeShortId, upgradeImageUrl };
