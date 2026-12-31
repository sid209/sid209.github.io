/**
 * Dot Circles API — Cloudflare Worker + D1.
 *
 * Auth: Google ID token (native Android Credential Manager or Google Identity
 * Services on the web) exchanged for a bearer session token.
 *
 * Nothing is served from here except JSON for the app.
 */

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_BODY_BYTES = 256 * 1024;
const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

/* ---------------- helpers ---------------- */

const enc = new TextEncoder();

/** Deterministic dot-circle profile picture, mirroring the app's generator. */
const AVATAR_PALETTE = [
  ['#f54e00', '#ffb38a'], ['#e11d74', '#ff9ec7'], ['#7c3aed', '#c4b5fd'],
  ['#0ea5e9', '#93e2ff'], ['#10b981', '#a7f3d0'], ['#f59e0b', '#fde68a'],
  ['#ef4444', '#fca5a5'], ['#6366f1', '#c7d2fe'], ['#14b8a6', '#99f6e4']
];

function hashHandle(handle) {
  let h = 2166136261;
  const s = String(handle || 'guest').toLowerCase();
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function generatedAvatar(handle) {
  const h = hashHandle(handle);
  const [c1, c2] = AVATAR_PALETTE[h % AVATAR_PALETTE.length];
  const rnd = (n) => {
    let x = (h ^ (n * 2654435761)) >>> 0;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    return x;
  };
  const cells = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      if ((rnd(y * 5 + x) % 100) >= 55) continue;
      cells.push([x, y]);
      if (x < 2) cells.push([4 - x, y]);
    }
  }
  const size = 64, cell = size / 5, r = cell * 0.36;
  let dots = '';
  for (const [cx, cy] of cells) {
    dots += `<circle cx="${(cx * cell + cell / 2).toFixed(1)}" cy="${(cy * cell + cell / 2).toFixed(1)}" r="${r}" fill="${cy % 2 ? c2 : '#ffffff'}" fill-opacity="${cy % 2 ? 0.95 : 0.85}"/>`;
  }
  const ring = h % 3 === 0 ? '#ffffff' : c2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`
    + `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>`
    + `<rect width="${size}" height="${size}" rx="32" fill="url(#g)"/>`
    + `<circle cx="32" cy="32" r="27" fill="none" stroke="${ring}" stroke-opacity="0.35" stroke-width="2"/>`
    + dots + '</svg>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...extraHeaders }
  });
}

function b64urlToBytes(s) {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlDecodeToString(s) {
  return new TextDecoder().decode(b64urlToBytes(s));
}

function toHex(buf) {
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(text) {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

function nowMs() {
  return Date.now();
}

function cleanHandle(raw) {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 32);
}

// Guest identities are generated on the device as `dev_<uuid>.circles` and can
// be up to 64 characters. cleanHandle() truncates to 32, so guests use this
// validator instead. Returns null when the value is not a valid guest handle.
function cleanGuestHandle(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s.length > 64) return null;
  if (!/^dev_[a-z0-9-]{1,52}\.circles$/.test(s)) return null;
  return s;
}

function isGuestUser(u) {
  return !!(u && typeof u.google_sub === 'string' && u.google_sub.startsWith('guest:'));
}

function reviewStageOf(approvalMode) {
  return approvalMode === 'monetization' ? 'monetization' : 'harmful_content';
}

async function uniqueHandle(env, base) {
  let root = cleanHandle(base) || 'creator';
  if (root.length < 3) root = root + Math.random().toString(36).slice(2, 6);
  for (let i = 0; i < 8; i++) {
    const candidate = i === 0 ? root : `${root.slice(0, 26)}${i}`;
    const hit = await env.DB.prepare('SELECT id FROM users WHERE handle = ?').bind(candidate).first();
    if (!hit) return candidate;
  }
  return `${root.slice(0, 20)}${Math.random().toString(36).slice(2, 8)}`;
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const ok = allowed.includes('*') || allowed.includes(origin);
  return {
    'access-control-allow-origin': ok ? (origin || '*') : (allowed[0] || 'null'),
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'authorization,content-type,x-admin-token',
    'access-control-max-age': '86400',
    vary: 'Origin'
  };
}

async function readJson(request) {
  const len = Number(request.headers.get('content-length') || 0);
  if (len > MAX_BODY_BYTES) throw new Error('body_too_large');
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new Error('body_too_large');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('bad_json');
  }
}

/* ---------------- Google ID token verification ---------------- */

let certCache = { at: 0, keys: [] };

async function googleKeys(force = false) {
  const ttl = 60 * 60 * 1000;
  if (!force && certCache.keys.length && nowMs() - certCache.at < ttl) return certCache.keys;
  const res = await fetch(GOOGLE_CERTS_URL, { cf: { cacheTtl: 3600 } });
  if (!res.ok) throw new Error('google_certs_unavailable');
  const data = await res.json();
  certCache = { at: nowMs(), keys: Array.isArray(data.keys) ? data.keys : [] };
  return certCache.keys;
}

async function verifyGoogleIdToken(idToken, env) {
  const clientId = env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new Error('google_not_configured');
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw new Error('bad_token');

  const header = JSON.parse(b64urlDecodeToString(parts[0]));
  const payload = JSON.parse(b64urlDecodeToString(parts[1]));
  if (header.alg !== 'RS256') throw new Error('bad_alg');

  let keys = await googleKeys();
  let jwk = keys.find(k => k.kid === header.kid);
  if (!jwk) {
    keys = await googleKeys(true);
    jwk = keys.find(k => k.kid === header.kid);
  }
  if (!jwk) throw new Error('unknown_key');

  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    b64urlToBytes(parts[2]),
    enc.encode(`${parts[0]}.${parts[1]}`)
  );
  if (!valid) throw new Error('bad_signature');

  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  const allowedAud = [clientId, ...String(env.GOOGLE_EXTRA_AUDIENCES || '').split(',').map(s => s.trim())].filter(Boolean);
  if (!audiences.some(a => allowedAud.includes(a))) throw new Error('bad_audience');
  if (!GOOGLE_ISSUERS.includes(payload.iss)) throw new Error('bad_issuer');
  if (!payload.exp || payload.exp * 1000 < nowMs()) throw new Error('token_expired');
  if (!payload.sub) throw new Error('no_subject');

  return payload;
}

/* ---------------- sessions ---------------- */

async function createSession(env, userId, request) {
  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const at = nowMs();
  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?,?,?,?,?)'
  ).bind(tokenHash, userId, at, at + SESSION_TTL_MS, String(request.headers.get('user-agent') || '').slice(0, 200)).run();
  return token;
}

async function currentUser(request, env) {
  const header = request.headers.get('authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(header);
  if (!m) return null;
  const tokenHash = await sha256Hex(m[1].trim());
  const row = await env.DB.prepare(
    `SELECT s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`
  ).bind(tokenHash).first();
  if (!row) return null;
  if (row.expires_at < nowMs()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }
  await env.DB.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').bind(nowMs(), row.id).run();
  return row;
}

function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    handle: u.handle,
    name: u.name || u.handle,
    email: u.email || null,
    picture: u.picture || null,
    createdAt: u.created_at,
    isGuest: isGuestUser(u)
  };
}

/* ---------------- serialization ---------------- */

async function feedPosts(env, { limit = 30, before = 0, authorId = null } = {}) {
  const params = [];
  let where = "p.deleted_at IS NULL AND p.status = 'approved'";
  if (before) {
    where += ' AND p.created_at < ?';
    params.push(before);
  }
  if (authorId) {
    where += ' AND p.user_id = ?';
    params.push(authorId);
  }
  const rows = await env.DB.prepare(
    `SELECT p.id, p.client_id, p.category, p.title, p.body, p.created_at, p.views,
            u.id AS author_id, u.handle AS author, u.name AS author_name, u.picture AS author_picture,
            u.google_sub AS author_sub,
            p.approval_mode AS approval_mode,
            (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS likes,
            (SELECT COUNT(*) FROM replies r WHERE r.post_id = p.id AND r.status = 'approved') AS replies
       FROM posts p JOIN users u ON u.id = p.user_id
      WHERE ${where}
      ORDER BY p.created_at DESC
      LIMIT ?`
  ).bind(...params, Math.min(Math.max(Number(limit) || 30, 1), 100)).all();
  return (rows.results || []).map(r => ({
    id: r.id,
    clientId: r.client_id || null,
    category: r.category,
    title: r.title,
    body: r.body,
    createdAt: r.created_at,
    views: r.views || 0,
    likes: r.likes || 0,
    replies: r.replies || 0,
    approvalMode: r.approval_mode || null,
    author: {
      id: r.author_id,
      handle: r.author,
      name: r.author_name || r.author,
      picture: r.author_picture || null,
      isGuest: String(r.author_sub || '').startsWith('guest:')
    }
  }));
}

async function enforceRateLimit(env, userId, action, maxPerWindow = 20, windowMs = 60000) {
  const now = nowMs();
  const key = `${userId}:${action}:${Math.floor(now / windowMs)}`;
  const row = await env.DB.prepare('SELECT count FROM rate_limits WHERE key = ?').bind(key).first();
  const count = row ? row.count + 1 : 1;
  await env.DB.prepare(
    'INSERT INTO rate_limits (key, window_start, count) VALUES (?,?,?) '
    + 'ON CONFLICT(key) DO UPDATE SET count = count + 1, window_start = excluded.window_start'
  ).bind(key, now, count).run();
  if (count > maxPerWindow) throw new Error('rate_limited');
}


/* ---------------- admin: post/reply approval ---------------- */

async function handleAdminPending(request, env) {
  const postRows = await env.DB.prepare(
    `SELECT p.id, p.category, p.title, p.body, p.created_at, p.status, p.approval_mode,
            u.id AS author_id, u.handle AS author, u.name AS author_name, u.google_sub AS author_sub
       FROM posts p JOIN users u ON u.id = p.user_id
      WHERE p.status = 'under_review' AND p.deleted_at IS NULL
      ORDER BY p.created_at DESC`
  ).all();
  const replyRows = await env.DB.prepare(
    `SELECT r.id, r.text, r.created_at, r.post_id, r.status, r.approval_mode,
            u.id AS author_id, u.handle AS author, u.name AS author_name, u.google_sub AS author_sub,
            p.title AS post_title, p.status AS post_status
       FROM replies r JOIN users u ON u.id = r.user_id
       LEFT JOIN posts p ON p.id = r.post_id
      WHERE r.status = 'under_review'
      ORDER BY r.created_at DESC`
  ).all();
  return json({
    posts: (postRows.results || []).map(r => {
      const mode = r.approval_mode || null;
      return {
        kind: 'post', id: r.id, category: r.category, title: r.title, body: r.body,
        createdAt: r.created_at,
        author: {
          id: r.author_id, handle: r.author, name: r.author_name || r.author,
          isGuest: String(r.author_sub || '').startsWith('guest:')
        },
        reviewStage: reviewStageOf(mode), approvalMode: mode
      };
    }),
    replies: (replyRows.results || []).map(r => {
      const mode = r.approval_mode || null;
      return {
        kind: 'reply', id: r.id, text: r.text, createdAt: r.created_at, postId: r.post_id,
        postTitle: r.post_title || null, postStatus: r.post_status || null,
        author: {
          id: r.author_id, handle: r.author, name: r.author_name || r.author,
          isGuest: String(r.author_sub || '').startsWith('guest:')
        },
        reviewStage: reviewStageOf(mode), approvalMode: mode
      };
    })
  });
}

async function handleAdminItemAction(request, env, id, kind) {
  const body = await readJson(request);
  const action = String(body.action || '');
  const table = kind === 'post' ? 'posts' : 'replies';
  const row = await env.DB.prepare(`SELECT id, status, approval_mode FROM ${table} WHERE id = ?`).bind(id).first();
  if (!row) return json({ error: 'not_found' }, 404);
  const status = String(row.status || '');
  const mode = row.approval_mode || null;
  const stage = reviewStageOf(mode);
  const isPending = status === 'under_review';

  // Legacy single-step actions are gone: every item must pass both stages in order.
  if (action === 'approve-simple' || action === 'reject' || action === 'rejected') {
    return json({ error: 'legacy_action_disabled' }, 400);
  }

  // --- Stage 1: general review (harmful content) ---
  // Approving the content moves the item to Stage 2: it stays in the pending queue
  // as status 'under_review' with approval_mode 'monetization'.
  if (action === 'approved' || action === 'reject-content') {
    if (!isPending) return json({ error: 'not_pending' }, 404);
    if (stage !== 'harmful_content') {
      return json({ error: 'wrong_stage', message: 'Stage 1 (harmful-content) review is already complete for this item.' }, 409);
    }
    if (action === 'approved') {
      await env.DB.prepare('UPDATE ' + table + ' SET status = ?, approval_mode = ? WHERE id = ?').bind('under_review', 'monetization', id).run();
      return json({ ok: true, id, status: 'under_review', approvalMode: 'monetization', reviewStage: 'monetization' });
    }
    await env.DB.prepare('UPDATE ' + table + ' SET status = ?, approval_mode = NULL WHERE id = ?').bind('rejected', id).run();
    if (kind === 'post') {
      // Replies to a rejected post can never be shown; close out any still-pending
      // replies so they do not linger in the moderation queue.
      await env.DB.prepare("UPDATE replies SET status = 'rejected', approval_mode = NULL WHERE post_id = ? AND status = 'under_review'").bind(id).run();
    }
    return json({ ok: true, id, status: 'rejected', approvalMode: null });
  }

  // --- Stage 2: monetization review ---
  if (action === 'approve-monetization' || action === 'reject-monetization') {
    if (!isPending) return json({ error: 'not_pending' }, 404);
    if (stage !== 'monetization') {
      return json({ error: 'wrong_stage', message: 'Stage 1 (harmful-content) review must be completed before monetization review.' }, 409);
    }
    if (action === 'approve-monetization') {
      // Replies are reviewed independently; never bulk-approve them here.
      await env.DB.prepare('UPDATE ' + table + ' SET status = ?, approval_mode = ? WHERE id = ?').bind('approved', 'monetization', id).run();
      return json({ ok: true, id, status: 'approved', approvalMode: 'monetization', reviewStage: 'monetization' });
    }
    await env.DB.prepare('UPDATE ' + table + " SET status = 'approved', approval_mode = 'rejected_monetization' WHERE id = ?").bind(id).run();
    return json({ ok: true, id, status: 'approved', approvalMode: 'rejected_monetization', monetized: false, reviewStage: 'monetization' });
  }

  return json({ error: 'unknown_action' }, 400);
}

/* ---------------- route handlers ---------------- */

async function handleGoogleAuth(request, env) {
  const body = await readJson(request);
  const payload = await verifyGoogleIdToken(body.idToken, env);
  const now = nowMs();

  let user = await env.DB.prepare('SELECT * FROM users WHERE google_sub = ?').bind(payload.sub).first();
  const isNew = !user;
  if (!user) {
    const id = crypto.randomUUID();
    const email = payload.email || null;
    const base = (email ? email.split('@')[0] : payload.name || 'creator');
    const handle = await uniqueHandle(env, base);
    // Every account gets a generated profile picture derived from its handle.
    const picture = payload.picture || generatedAvatar(handle);
    await env.DB.prepare(
      'INSERT INTO users (id, google_sub, email, name, picture, handle, created_at, last_seen_at) VALUES (?,?,?,?,?,?,?,?)'
    ).bind(id, payload.sub, email, payload.name || null, picture, handle, now, now).run();
    user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  } else {
    const fallback = user.picture || generatedAvatar(user.handle);
    await env.DB.prepare('UPDATE users SET email = COALESCE(?, email), name = COALESCE(?, name), picture = COALESCE(?, picture), last_seen_at = ? WHERE id = ?')
      .bind(payload.email || null, payload.name || null, payload.picture || fallback, now, user.id).run();
    user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
  }

  const token = await createSession(env, user.id, request);
  return json({ token, user: publicUser(user), isNew });
}

/**
 * Guest session exchange.
 *
 * The browser/device already owns a local `dev_<uuid>.circles` identity and a
 * randomly generated secret. The server derives a stable subject from both and
 * returns a normal bearer session, so guest posts/replies enter the same
 * sync + two-stage moderation pipeline as Google accounts.
 */
async function handleGuestAuth(request, env) {
  const ip = String(request.headers.get('cf-connecting-ip')
    || (request.headers.get('x-forwarded-for') || '').split(',')[0]
    || 'unknown').trim().slice(0, 80);
  await enforceRateLimit(env, 'guest-auth:' + ip, 'auth', 30, 60000);
  const body = await readJson(request);
  const handle = cleanGuestHandle(body.guestId);
  const secret = String(body.secret || '');
  if (!handle) return json({ error: 'invalid_guest_id' }, 400);
  if (secret.length < 16 || secret.length > 256) return json({ error: 'invalid_guest_secret' }, 400);

  const sub = 'guest:' + await sha256Hex(handle + ':' + secret);
  const now = nowMs();
  let user = await env.DB.prepare('SELECT * FROM users WHERE google_sub = ?').bind(sub).first();
  let created = false;
  if (!user) {
    const existingHandle = await env.DB.prepare('SELECT id FROM users WHERE handle = ?').bind(handle).first();
    if (existingHandle) return json({ error: 'guest_identity_taken' }, 409);
    const id = crypto.randomUUID();
    const picture = generatedAvatar(handle);
    await env.DB.prepare(
      'INSERT INTO users (id, google_sub, email, name, picture, handle, created_at, last_seen_at) VALUES (?,?,?,?,?,?,?,?)'
    ).bind(id, sub, null, handle, picture, handle, now, now).run();
    user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
    created = true;
  } else {
    await env.DB.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').bind(now, user.id).run();
  }

  const token = await createSession(env, user.id, request);
  return json({ token, user: publicUser(user), isNew: created });
}

async function handleMe(request, env) {
  const me = await currentUser(request, env);
  if (!me) return json({ error: 'unauthorized' }, 401);
  const counts = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM posts WHERE user_id = ? AND deleted_at IS NULL AND status = 'approved') AS posts,
       (SELECT COUNT(*) FROM replies WHERE user_id = ? AND status = 'approved') AS replies,
       (SELECT COUNT(*) FROM follows WHERE follower_id = ?) AS following,
       (SELECT COUNT(*) FROM follows WHERE creator_id = ?) AS followers`
  ).bind(me.id, me.id, me.id, me.id).first();
  return json({ user: publicUser(me), counts: counts || {} });
}

async function handlePatchMe(request, env) {
  const me = await currentUser(request, env);
  if (!me) return json({ error: 'unauthorized' }, 401);
  const body = await readJson(request);
  const name = body.name != null ? String(body.name).slice(0, 60) : null;
  let handle = null;
  if (body.handle != null) {
    handle = cleanHandle(body.handle);
    if (handle.length < 3) return json({ error: 'handle_too_short' }, 400);
    const taken = await env.DB.prepare('SELECT id FROM users WHERE handle = ? AND id <> ?').bind(handle, me.id).first();
    if (taken) return json({ error: 'handle_taken' }, 409);
  }
  await env.DB.prepare('UPDATE users SET name = COALESCE(?, name), handle = COALESCE(?, handle) WHERE id = ?')
    .bind(name, handle, me.id).run();
  const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(me.id).first();
  return json({ user: publicUser(fresh) });
}

/**
 * Account search: people registered on Dot Circles, not content.
 * Public fields only (handle, display name, picture).
 */
async function handleUserSearch(request, env, url) {
  const q = cleanHandle(url.searchParams.get('q') || '');
  if (q.length < 2) return json({ users: [] });
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 8, 1), 25);
  const like = `%${q}%`;
  const prefix = `${q}%`;
  const rows = await env.DB.prepare(
    `SELECT u.handle, u.name, u.picture,
            (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL AND p.status = 'approved') AS posts
       FROM users u
      WHERE u.handle LIKE ? OR LOWER(COALESCE(u.name, '')) LIKE ?
      ORDER BY (u.handle = ?) DESC, (u.handle LIKE ?) DESC, posts DESC, u.handle ASC
      LIMIT ?`
  ).bind(like, like, q, prefix, limit).all();
  return json({
    users: (rows.results || []).map(r => ({
      handle: r.handle,
      name: r.name || r.handle,
      picture: r.picture || null,
      posts: r.posts || 0
    }))
  });
}

async function handleFeed(request, env, url) {
  const limit = url.searchParams.get('limit');
  const before = Number(url.searchParams.get('before') || 0);
  const author = url.searchParams.get('author');
  let authorId = null;
  if (author) {
    const u = await env.DB.prepare('SELECT id FROM users WHERE handle = ?').bind(cleanHandle(author)).first();
    if (!u) return json({ posts: [] });
    authorId = u.id;
  }
  const posts = await feedPosts(env, { limit, before, authorId });
  return json({ posts, nextBefore: posts.length ? posts[posts.length - 1].createdAt : null });
}

async function handleCreatePost(request, env) {
  const me = await currentUser(request, env);
  if (!me) return json({ error: 'unauthorized' }, 401);
  await enforceRateLimit(env, me.id, 'post', 10);
  const body = await readJson(request);
  const title = String(body.title || '').trim().slice(0, 200);
  const text = String(body.body || '').trim().slice(0, 20000);
  const category = cleanHandle(body.category) || 'lounge';
  if (!title || !text) return json({ error: 'title_and_body_required' }, 400);

  const clientId = body.clientId ? String(body.clientId).slice(0, 80) : null;
  const now = nowMs();
  if (clientId) {
    const existing = await env.DB.prepare('SELECT id FROM posts WHERE user_id = ? AND client_id = ?').bind(me.id, clientId).first();
    if (existing) return json({ id: existing.id, deduped: true });
  }
  const id = crypto.randomUUID();
  await env.DB.prepare(
    'INSERT INTO posts (id, user_id, client_id, category, title, body, created_at, updated_at, views, status, approval_mode) VALUES (?,?,?,?,?,?,?,?,0,?,?)'
  ).bind(id, me.id, clientId, category, title, text, now, now, 'under_review', null).run();
  return json({ id, createdAt: now, status: 'under_review', reviewStage: 'harmful_content' });
}

async function handleDeletePost(request, env, id) {
  const me = await currentUser(request, env);
  if (!me) return json({ error: 'unauthorized' }, 401);
  const post = await env.DB.prepare('SELECT id, user_id FROM posts WHERE id = ?').bind(id).first();
  if (!post) return json({ error: 'not_found' }, 404);
  if (post.user_id !== me.id) return json({ error: 'forbidden' }, 403);
  await env.DB.prepare('UPDATE posts SET deleted_at = ? WHERE id = ?').bind(nowMs(), id).run();
  return json({ ok: true });
}

async function handleView(request, env, postId) {
  const row = await env.DB.prepare("UPDATE posts SET views = views + 1 WHERE id = ? AND deleted_at IS NULL AND status = 'approved' RETURNING views")
    .bind(postId).first();
  return json({ views: row ? row.views : 0 });
}

async function handleReplies(request, env, url, postId) {
  if (request.method === 'GET') {
    const post = await env.DB.prepare("SELECT id FROM posts WHERE id = ? AND status = 'approved' AND deleted_at IS NULL").bind(postId).first();
    if (!post) return json({ replies: [] });
    const rows = await env.DB.prepare(
      `SELECT r.id, r.text, r.created_at, u.id AS author_id, u.handle AS author, u.name AS author_name
         FROM replies r JOIN users u ON u.id = r.user_id
        WHERE r.post_id = ? AND r.status = 'approved' ORDER BY r.created_at ASC LIMIT 500`
    ).bind(postId).all();
    return json({
      replies: (rows.results || []).map(r => ({
        id: r.id, text: r.text, createdAt: r.created_at,
        author: { id: r.author_id, handle: r.author, name: r.author_name || r.author }
      }))
    });
  }
  const me = await currentUser(request, env);
  if (!me) return json({ error: 'unauthorized' }, 401);
  const body = await readJson(request);
  const text = String(body.text || '').trim().slice(0, 4000);
  if (!text) return json({ error: 'text_required' }, 400);
  const post = await env.DB.prepare('SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL AND status = ?').bind(postId, 'approved').first();
  if (!post) return json({ error: 'not_found' }, 404);
  const clientId = body.clientId ? String(body.clientId).slice(0, 80) : null;
  if (clientId) {
    const dup = await env.DB.prepare('SELECT id FROM replies WHERE user_id = ? AND client_id = ?').bind(me.id, clientId).first();
    if (dup) return json({ id: dup.id, deduped: true });
  }
  const id = crypto.randomUUID();
  const now = nowMs();
  await env.DB.prepare('INSERT INTO replies (id, post_id, user_id, client_id, text, created_at, status, approval_mode) VALUES (?,?,?,?,?,?,?,?)')
    .bind(id, postId, me.id, clientId, text, now, 'under_review', null).run();
  return json({ id, createdAt: now, status: 'under_review', approvalMode: null, reviewStage: 'harmful_content' });
}

async function handleLike(request, env, postId) {
  const me = await currentUser(request, env);
  if (!me) return json({ error: 'unauthorized' }, 401);
  const target = await env.DB.prepare("SELECT id FROM posts WHERE id = ? AND status = 'approved' AND deleted_at IS NULL").bind(postId).first();
  if (!target) return json({ error: 'not_found' }, 404);
  if (request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM likes WHERE post_id = ? AND user_id = ?').bind(postId, me.id).run();
  } else {
    await env.DB.prepare('INSERT OR IGNORE INTO likes (post_id, user_id, created_at) VALUES (?,?,?)')
      .bind(postId, me.id, nowMs()).run();
  }
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM likes WHERE post_id = ?').bind(postId).first();
  return json({ likes: count ? count.n : 0, liked: request.method !== 'DELETE' });
}

async function handleFollow(request, env, handle) {
  const me = await currentUser(request, env);
  if (!me) return json({ error: 'unauthorized' }, 401);
  const target = await env.DB.prepare('SELECT id, handle FROM users WHERE handle = ?').bind(cleanHandle(handle)).first();
  if (!target) return json({ error: 'not_found' }, 404);
  if (target.id === me.id) return json({ error: 'cannot_follow_self' }, 400);
  if (request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM follows WHERE follower_id = ? AND creator_id = ?').bind(me.id, target.id).run();
  } else {
    await env.DB.prepare('INSERT OR IGNORE INTO follows (follower_id, creator_id, created_at) VALUES (?,?,?)')
      .bind(me.id, target.id, nowMs()).run();
  }
  const rows = await env.DB.prepare(
    `SELECT u.handle FROM follows f JOIN users u ON u.id = f.creator_id WHERE f.follower_id = ? ORDER BY f.created_at DESC`
  ).bind(me.id).all();
  return json({ following: (rows.results || []).map(r => r.handle), followingCount: (rows.results || []).length });
}

async function handleFollowing(request, env) {
  const me = await currentUser(request, env);
  if (!me) return json({ error: 'unauthorized' }, 401);
  const rows = await env.DB.prepare(
    `SELECT u.handle, u.name, u.picture, f.created_at
       FROM follows f JOIN users u ON u.id = f.creator_id
      WHERE f.follower_id = ? ORDER BY f.created_at DESC LIMIT 200`
  ).bind(me.id).all();
  const handles = await env.DB.prepare(
    'SELECT handle FROM followed_handles WHERE user_id = ? ORDER BY created_at DESC LIMIT 200'
  ).bind(me.id).all();
  return json({ following: rows.results || [], followedHandles: (handles.results || []).map(r => r.handle) });
}

async function handleReports(request, env) {
  const me = await currentUser(request, env);
  if (!me) return json({ error: 'unauthorized' }, 401);
  await enforceRateLimit(env, me.id, 'report', 10);
  const body = await readJson(request);
  const id = String(body.id || crypto.randomUUID()).slice(0, 80);
  await env.DB.prepare(
    'INSERT OR IGNORE INTO reports (id, user_id, category, post_id, reason, created_at) VALUES (?,?,?,?,?,?)'
  ).bind(id, me.id, String(body.category || '').slice(0, 60), String(body.id || '').slice(0, 80),
    String(body.reason || '').slice(0, 500), nowMs()).run();
  return json({ ok: true });
}

/* ---------------- admin ---------------- */

function isAdmin(request, env) {
  const expected = String(env.ADMIN_TOKEN || '');
  if (!expected) return false;
  const given = String(request.headers.get('x-admin-token') || '');
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

async function handleAdminReports(request, env, url) {
  const status = url.searchParams.get('status') || 'open';
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 50, 1), 200);
  const rows = await env.DB.prepare(
    `SELECT r.id, r.category, r.post_id, r.reason, r.created_at, r.status,
            u.handle AS reporter,
            p.title AS post_title, p.body AS post_body, p.deleted_at,
            a.handle AS author
       FROM reports r
       LEFT JOIN users u ON u.id = r.user_id
       LEFT JOIN posts p ON p.id = r.post_id
       LEFT JOIN users a ON a.id = p.user_id
      WHERE (? = 'all' OR r.status = ?)
      ORDER BY r.created_at DESC
      LIMIT ?`
  ).bind(status, status, limit).all();
  return json({ reports: rows.results || [] });
}

async function handleAdminReportAction(request, env, reportId) {
  const body = await readJson(request);
  const action = String(body.action || '');
  const now = nowMs();
  if (action === 'remove-post') {
    const rep = await env.DB.prepare('SELECT post_id FROM reports WHERE id = ?').bind(reportId).first();
    if (rep && rep.post_id) {
      await env.DB.prepare('UPDATE posts SET deleted_at = ? WHERE id = ?').bind(now, rep.post_id).run();
    }
    await env.DB.prepare("UPDATE reports SET status = 'actioned', resolved_at = ? WHERE id = ?").bind(now, reportId).run();
    return json({ ok: true, action: 'remove-post' });
  }
  if (action === 'dismiss') {
    await env.DB.prepare("UPDATE reports SET status = 'dismissed', resolved_at = ? WHERE id = ?").bind(now, reportId).run();
    return json({ ok: true, action: 'dismiss' });
  }
  if (action === 'reopen') {
    await env.DB.prepare("UPDATE reports SET status = 'open', resolved_at = NULL WHERE id = ?").bind(reportId).run();
    return json({ ok: true, action: 'reopen' });
  }
  return json({ error: 'unknown_action' }, 400);
}

async function handleDeleteAccount(request, env) {
  const me = await currentUser(request, env);
  if (!me) return json({ error: 'unauthorized' }, 401);
  // Delete every row the account owns. D1 does not enable foreign_keys by
  // default for this connection, so the cascade cannot be relied on.
  await env.DB.batch([
    env.DB.prepare('DELETE FROM likes WHERE user_id = ?').bind(me.id),
    env.DB.prepare('DELETE FROM replies WHERE user_id = ?').bind(me.id),
    env.DB.prepare('DELETE FROM follows WHERE follower_id = ? OR creator_id = ?').bind(me.id, me.id),
    env.DB.prepare('DELETE FROM followed_handles WHERE user_id = ?').bind(me.id),
    env.DB.prepare('DELETE FROM activity WHERE user_id = ?').bind(me.id),
    env.DB.prepare('DELETE FROM posts WHERE user_id = ?').bind(me.id),
    env.DB.prepare('UPDATE reports SET user_id = NULL WHERE user_id = ?').bind(me.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(me.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(me.id)
  ]);
  return json({ ok: true });
}

async function handleActivity(request, env) {
  const me = await currentUser(request, env);
  if (!me) return json({ error: 'unauthorized' }, 401);
  if (request.method === 'GET') {
    const rows = await env.DB.prepare(
      'SELECT id, type, detail, created_at FROM activity WHERE user_id = ? ORDER BY created_at DESC LIMIT 200'
    ).bind(me.id).all();
    return json({ activity: rows.results || [] });
  }
  const body = await readJson(request);
  const items = Array.isArray(body.items) ? body.items.slice(0, 200) : [];
  const now = nowMs();
  for (const item of items) {
    if (!item || !item.type) continue;
    await env.DB.prepare('INSERT OR IGNORE INTO activity (id, user_id, type, detail, created_at) VALUES (?,?,?,?,?)')
      .bind(String(item.id || crypto.randomUUID()), me.id, String(item.type).slice(0, 40),
        JSON.stringify(item.detail || {}).slice(0, 2000), Number(item.ts) || now).run();
  }
  return json({ accepted: items.length });
}

/**
 * One-shot sync: pushes local items and returns the server feed + profile.
 * Everything is idempotent via client ids.
 */
async function handleSync(request, env) {
  const me = await currentUser(request, env);
  if (!me) return json({ error: 'unauthorized' }, 401);
  await enforceRateLimit(env, me.id, 'sync', 60);
  const body = await readJson(request);
  const now = nowMs();
  const results = { posts: 0, replies: 0, likes: 0, follows: 0, activity: 0, deletes: 0 };

  for (const rawId of (Array.isArray(body.deletes) ? body.deletes : []).slice(0, 50)) {
    const id = String(rawId || '').slice(0, 80);
    if (!id) continue;
    const res = await env.DB.prepare('UPDATE posts SET deleted_at = ? WHERE id = ? AND user_id = ?')
      .bind(now, id, me.id).run();
    if (res && res.meta && res.meta.changes) results.deletes++;
  }

  for (const p of (Array.isArray(body.posts) ? body.posts : []).slice(0, 100)) {
    const title = String(p.title || '').trim().slice(0, 200);
    const text = String(p.body || '').trim().slice(0, 20000);
    if (!title || !text) continue;
    const clientId = String(p.clientId || p.id || '').slice(0, 80) || null;
    if (!clientId) continue;
    const dup = await env.DB.prepare('SELECT id FROM posts WHERE user_id = ? AND client_id = ?').bind(me.id, clientId).first();
    if (dup) continue;
    // New content always starts in moderation (stage 1: harmful-content review),
    // whatever status the client sent. Admins release it from the dashboard.
    const pStatus = 'under_review';
    const pMode = null;
    await env.DB.prepare(
      'INSERT INTO posts (id, user_id, client_id, category, title, body, created_at, updated_at, views, status, approval_mode) VALUES (?,?,?,?,?,?,?,?,0,?,?)'
    ).bind(crypto.randomUUID(), me.id, clientId, cleanHandle(p.category) || 'lounge', title, text,
      Number(p.createdAt) || now, Number(p.createdAt) || now, pStatus, pMode).run();
    results.posts++;
  }

  for (const r of (Array.isArray(body.replies) ? body.replies : []).slice(0, 200)) {
    const postRef = String(r.postClientId || '').slice(0, 80);
    const text = String(r.text || '').trim().slice(0, 4000);
    if (!postRef || !text) continue;
    // Accept either a local client id, a server id, or the client's "srv_<id>"
    // mirror of a post that lives on the server (other people's posts).
    // Replies can only attach to approved, visible posts.
    const candidates = [postRef];
    if (postRef.startsWith('srv_')) candidates.push(postRef.slice(4));
    let post = null;
    for (const ref of candidates) {
      post = await env.DB.prepare("SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL AND status = 'approved'").bind(ref).first();
      if (post) break;
      post = await env.DB.prepare("SELECT id FROM posts WHERE user_id = ? AND client_id = ? AND deleted_at IS NULL AND status = 'approved'").bind(me.id, ref).first();
      if (post) break;
    }
    if (!post) continue;
    const clientId = String(r.clientId || r.id || '').slice(0, 80) || null;
    if (clientId) {
      const dup = await env.DB.prepare('SELECT id FROM replies WHERE user_id = ? AND client_id = ?').bind(me.id, clientId).first();
      if (dup) continue;
    }
    const rStatus = 'under_review';
    const rMode = null;
    await env.DB.prepare('INSERT INTO replies (id, post_id, user_id, client_id, text, created_at, status, approval_mode) VALUES (?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), post.id, me.id, clientId, text, Number(r.createdAt) || now, rStatus, rMode).run();
    results.replies++;
  }

  for (const like of (Array.isArray(body.likes) ? body.likes : []).slice(0, 200)) {
    const rawRef = String(like.postId || '').slice(0, 80);
    if (!rawRef) continue;
    const refs = rawRef.startsWith('srv_') ? [rawRef, rawRef.slice(4)] : [rawRef];
    let post = null;
    for (const ref of refs) {
      post = await env.DB.prepare("SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL AND status = 'approved'").bind(ref).first();
      if (post) break;
      post = await env.DB.prepare("SELECT id FROM posts WHERE user_id = ? AND client_id = ? AND deleted_at IS NULL AND status = 'approved'").bind(me.id, ref).first();
      if (post) break;
    }
    if (!post) continue;
    await env.DB.prepare('INSERT OR IGNORE INTO likes (post_id, user_id, created_at) VALUES (?,?,?)')
      .bind(post.id, me.id, now).run();
    results.likes++;
  }

  for (const handle of (Array.isArray(body.follows) ? body.follows : []).slice(0, 100)) {
    const clean = cleanHandle(handle);
    if (!clean) continue;
    const target = await env.DB.prepare('SELECT id FROM users WHERE handle = ?').bind(clean).first();
    if (target) {
      if (target.id === me.id) continue;
      await env.DB.prepare('INSERT OR IGNORE INTO follows (follower_id, creator_id, created_at) VALUES (?,?,?)')
        .bind(me.id, target.id, now).run();
    } else {
      // Shipped/seeded creators have no account; still record the follow.
      await env.DB.prepare('INSERT OR IGNORE INTO followed_handles (user_id, handle, created_at) VALUES (?,?,?)')
        .bind(me.id, clean, now).run();
    }
    results.follows++;
  }

  for (const item of (Array.isArray(body.activity) ? body.activity : []).slice(0, 300)) {
    if (!item || !item.type) continue;
    await env.DB.prepare('INSERT OR IGNORE INTO activity (id, user_id, type, detail, created_at) VALUES (?,?,?,?,?)')
      .bind(String(item.id || crypto.randomUUID()), me.id, String(item.type).slice(0, 40),
        JSON.stringify(item.detail || {}).slice(0, 2000), Number(item.ts) || now).run();
    results.activity++;
  }

  const posts = await feedPosts(env, { limit: 50 });
  const follows = await env.DB.prepare('SELECT creator_id FROM follows WHERE follower_id = ?').bind(me.id).all();
  const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(me.id).first();

  // Return the caller's own content (including pending/rejected items) so the
  // client can reconcile local post/reply review state after syncing.
  const myPostRows = await env.DB.prepare(
    `SELECT id, client_id, category, title, created_at, status, approval_mode
       FROM posts
      WHERE user_id = ? AND deleted_at IS NULL
      ORDER BY created_at DESC LIMIT 200`
  ).bind(me.id).all();
  const myReplyRows = await env.DB.prepare(
    `SELECT r.id, r.client_id, r.post_id, r.text, r.created_at, r.status, r.approval_mode,
            p.client_id AS post_client_id
       FROM replies r JOIN posts p ON p.id = r.post_id
      WHERE r.user_id = ? AND p.deleted_at IS NULL
      ORDER BY r.created_at DESC LIMIT 300`
  ).bind(me.id).all();

  return json({
    user: publicUser(fresh),
    accepted: results,
    posts,
    followingIds: (follows.results || []).map(r => r.creator_id),
    mine: {
      posts: (myPostRows.results || []).map(p => {
        const mode = p.approval_mode || null;
        return {
          id: p.id, clientId: p.client_id || null, category: p.category, title: p.title,
          createdAt: p.created_at, status: p.status, approvalMode: mode, reviewStage: reviewStageOf(mode)
        };
      }),
      replies: (myReplyRows.results || []).map(r => {
        const mode = r.approval_mode || null;
        return {
          id: r.id, clientId: r.client_id || null, postId: r.post_id,
          postClientId: r.post_client_id || null, text: r.text, createdAt: r.created_at,
          status: r.status, approvalMode: mode, reviewStage: reviewStageOf(mode)
        };
      })
    },
    serverTime: now
  });
}

/* ---------------- router ---------------- */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const send = res => {
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries(cors)) headers.set(k, v);
      return new Response(res.body, { status: res.status, headers });
    };

    try {
      const path = url.pathname.replace(/\/+$/, '') || '/';
      const method = request.method;

      if (path === '/' || path === '/v1/health') {
        return send(json({ ok: true, service: 'dotcircles-api', time: nowMs() }));
      }

      if (path === '/v1/auth/google' && method === 'POST') return send(await handleGoogleAuth(request, env));
      if (path === '/v1/auth/guest' && method === 'POST') return send(await handleGuestAuth(request, env));

      if (path === '/v1/auth/logout' && method === 'POST') {
        const header = request.headers.get('authorization') || '';
        const m = /^Bearer\s+(.+)$/i.exec(header);
        if (m) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(m[1].trim())).run();
        return send(json({ ok: true }));
      }

      if (path === '/v1/me') {
        if (method === 'GET') return send(await handleMe(request, env));
        if (method === 'PATCH') return send(await handlePatchMe(request, env));
      }

      if (path === '/v1/feed' && method === 'GET') return send(await handleFeed(request, env, url));
      if (path === '/v1/users' && method === 'GET') return send(await handleUserSearch(request, env, url));
      if (path === '/v1/posts' && method === 'POST') return send(await handleCreatePost(request, env));

      const postMatch = /^\/v1\/posts\/([^/]+)$/.exec(path);
      if (postMatch && method === 'DELETE') return send(await handleDeletePost(request, env, decodeURIComponent(postMatch[1])));

      const repliesMatch = /^\/v1\/posts\/([^/]+)\/replies$/.exec(path);
      if (repliesMatch) return send(await handleReplies(request, env, url, decodeURIComponent(repliesMatch[1])));

      const likeMatch = /^\/v1\/posts\/([^/]+)\/like$/.exec(path);
      if (likeMatch && (method === 'POST' || method === 'DELETE')) {
        return send(await handleLike(request, env, decodeURIComponent(likeMatch[1])));
      }

      const viewMatch = /^\/v1\/posts\/([^/]+)\/view$/.exec(path);
      if (viewMatch && method === 'POST') {
        return send(await handleView(request, env, decodeURIComponent(viewMatch[1])));
      }

      const followMatch = /^\/v1\/follows\/([^/]+)$/.exec(path);
      if (followMatch && (method === 'POST' || method === 'DELETE')) {
        return send(await handleFollow(request, env, decodeURIComponent(followMatch[1])));
      }

      if (path === '/v1/follows' && method === 'GET') return send(await handleFollowing(request, env));
      if (path === '/v1/activity') return send(await handleActivity(request, env));
      if (path === '/v1/sync' && method === 'POST') return send(await handleSync(request, env));
      if (path === '/v1/reports' && method === 'POST') return send(await handleReports(request, env));
      if (path === '/v1/me' && method === 'DELETE') return send(await handleDeleteAccount(request, env));

      if (path.startsWith('/v1/admin/')) {
        if (!isAdmin(request, env)) return send(json({ error: 'unauthorized' }, 401));
        if (path === '/v1/admin/reports' && method === 'GET') return send(await handleAdminReports(request, env, url));
        const adminReport = /^\/v1\/admin\/reports\/([^/]+)$/.exec(path);
        if (adminReport && method === 'POST') {
          return send(await handleAdminReportAction(request, env, decodeURIComponent(adminReport[1])));
        }
        if (path === '/v1/admin/pending' && method === 'GET') return send(await handleAdminPending(request, env));
        const adminPostAction = /^\/v1\/admin\/posts\/([^/]+)\/action$/.exec(path);
        if (adminPostAction && method === 'POST') return send(await handleAdminItemAction(request, env, decodeURIComponent(adminPostAction[1]), 'post'));
        const adminReplyAction = /^\/v1\/admin\/replies\/([^/]+)\/action$/.exec(path);
        if (adminReplyAction && method === 'POST') return send(await handleAdminItemAction(request, env, decodeURIComponent(adminReplyAction[1]), 'reply'));
        return send(json({ error: 'not_found' }, 404));
      }

      return send(json({ error: 'not_found' }, 404));
    } catch (err) {
      const message = err && err.message ? err.message : 'server_error';
      const status = message === 'unauthorized' ? 401
        : message === 'rate_limited' ? 429
        : message === 'body_too_large' ? 413
        : message === 'handle_taken' ? 409
        : 500;
      return send(json({ error: message }, status));
    }
  }
};
