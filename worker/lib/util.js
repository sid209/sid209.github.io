// Shared helpers ported verbatim from server/*.js

export function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

export function fail(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export const iso = (ms) => new Date(ms).toISOString();
export const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);

export const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);
export const jsonParse = (s, fallback) => {
  try { return JSON.parse(s); } catch { return fallback; }
};

export function isPublicHttpUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
    if (host === '::1' || host === '0.0.0.0' || host.startsWith('::ffff:')) return false;
    const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (m) {
      const [a, b] = [Number(m[1]), Number(m[2])];
      if (a === 10 || a === 127 || a === 0) return false;
      if (a === 192 && b === 168) return false;
      if (a === 172 && b >= 16 && b <= 31) return false;
      if (a === 169 && b === 254) return false;
    }
    return true;
  } catch { return false; }
}

export function wordSet(text) {
  return new Set(String(text || '').toLowerCase().match(/[a-z0-9\u0900-\u097F]+/g) || []);
}

export function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / (a.size + b.size - inter);
}

export function maskDestination(method, destination) {
  const d = String(destination || '').trim();
  if (method === 'bank') return '••••' + d.replace(/[\s-]/g, '').slice(-4);
  const at = d.indexOf('@');
  if (at > 0) return d.slice(0, 2) + '***' + d.slice(at);
  return d.slice(0, 2) + '***';
}

export const pointsToInr = (points) => Math.round((points / 10) * 100) / 100;
export const inrText = (points) => '₹' + (points / 10).toFixed(2);
