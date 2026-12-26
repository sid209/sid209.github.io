# Dot Circles API (Cloudflare Worker + D1)

Backend for Dot Circles accounts, posts, replies, follows and activity.

- Worker: `dotcircles-api`
- Database: D1 `dotcircles` (id in `wrangler.toml`)
- Live: https://dotcircles-api.dotcircles-proxy.workers.dev

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/v1/health` | – | liveness |
| POST | `/v1/auth/google` | – | `{ idToken }` → `{ token, user }` |
| POST | `/v1/auth/logout` | bearer | drop session |
| GET | `/v1/me` | bearer | profile + counts |
| PATCH | `/v1/me` | bearer | change handle / display name |
| GET | `/v1/feed?limit&before&author` | – | newest posts |
| POST | `/v1/posts` | bearer | create post (deduped by `clientId`) |
| DELETE | `/v1/posts/:id` | bearer | soft delete own post |
| GET/POST | `/v1/posts/:id/replies` | – / bearer | list / add reply |
| POST/DELETE | `/v1/posts/:id/like` | bearer | like / unlike |
| GET | `/v1/follows` | bearer | who you follow |
| POST/DELETE | `/v1/follows/:handle` | bearer | follow / unfollow |
| GET/POST | `/v1/activity` | bearer | activity log |
| POST | `/v1/sync` | bearer | batch push + feed pull |

`/v1/sync` body: `{ posts[], replies[], likes[], follows[], activity[] }`.
Everything is idempotent on client ids.

## Google setup (one-time)

1. Google Cloud Console → APIs & Services → OAuth consent screen: create an **External** app,
   add scope `openid`, `email`, `profile`, and add yourself as a test user.
2. Credentials → Create credentials → OAuth client ID:
   - **Web application** — this is the `GOOGLE_CLIENT_ID` used by the backend and by browser sign-in.
   - **Android** — package `com.dotcircles.app`, SHA-1
     `8E:F7:C8:D1:B3:3B:B8:0C:85:66:2F:84:92:D8:E5:D4:09:2A:03:C2`
     (the release keystore). Needed so the device can request an ID token.
3. Put the **Web** client id in:
   - `backend/wrangler.toml` → `GOOGLE_CLIENT_ID`, then `wrangler deploy`
   - `app/src/main/res/values/strings.xml` → `google_web_client_id`
   - `web/forum/remote-config.js` → `DOTCIRCLES_GOOGLE_CLIENT_ID` (browser sign-in only)

Until that is done, sign-in reports "not configured" and guest mode keeps working.

## Local development

```bash
cd backend
wrangler d1 execute dotcircles --local --file schema.sql
wrangler dev
```

## Deploy

```bash
cd backend
wrangler d1 execute dotcircles --remote --file schema.sql -y
wrangler deploy
```
