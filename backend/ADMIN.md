# Admin notes: moderation console

Console URL: **https://dreamersanddoersdevs.com/dot-circles/admin.html**

## Access

- One shared admin token, stored as a Cloudflare Worker secret:
  `cd backend && wrangler secret put ADMIN_TOKEN`
- `ADMIN_TOKEN` must **not** be declared in `[vars]` — an empty var shadows the secret
  (this bit us once; the worker silently reported the admin as unauthorised).
- The token is kept in `sessionStorage` only, and the page is `noindex`.
- Never publish the token. Put `admin.html` behind Cloudflare Access if you want a login
  in front of it.

## What it does

| Action | Effect |
| --- | --- |
| List reports (open / actioned / dismissed / all) | `GET /v1/admin/reports?status=` |
| **Remove post** | Soft-deletes the post (`deleted_at`), hides it from every feed, marks the report `actioned` |
| **Dismiss** | Marks the report `dismissed`; content stays |
| **Reopen** | Returns a resolved report to `open` |

Each card shows the report reason, reporter, post author, the post title and body
(struck through if already removed).

## API

```
GET  /v1/admin/reports?status=open|actioned|dismissed|all&limit=100
POST /v1/admin/reports/:id   { "action": "remove-post" | "dismiss" | "reopen" }
```

Both require the `x-admin-token` header. CORS allows the token header for the
listed origins.

## Related user-facing controls

- **Report** on every post that isn't yours (signed-in reports go to the backend).
- **Block** on every post that isn't yours — hides that creator's posts everywhere
  and stores the handle in `dc_blocked_v1` on the device.
- Account sheet lists blocked creators with an unblock button.
