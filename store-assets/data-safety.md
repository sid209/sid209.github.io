# Google Play — Data safety worksheet (accounts + Cloudflare sync) Dot Circles

**Code-derived draft; verify before submitting. Not legal advice.**

App version: **1.11.0 (versionCode 22)**, package `com.dotcircles.app`, free, **contains native AdMob full-screen ads after applicable consent** (plain interstitial before some game launches; rewarded interstitials to unlock posts beyond the 1 free daily post or +30 seconds in Planet Chaser).

## Data collected

**Guest mode collects nothing.** Without signing in, the app does not transmit, share, sell or back up forum user activity.

**Optional Google sign-in.** When the user signs in with Google, the app sends the Google ID token to the Dot Circles backend (`https://dotcircles-api.dotcircles-proxy.workers.dev`, Cloudflare Workers + D1) and stores:

| Data type | Purpose | Shared with |
| --- | --- | --- |
| Email address, name, profile picture URL, Google account ID | Account creation and sign-in | Cloudflare (hosting) |
| Posts and replies (text) | Core app functionality; visible to other signed-in users | Cloudflare |
| Likes, follows | Core app functionality | Cloudflare |
| In-app activity log (e.g. post created, reply posted, profile shared) | App functionality / analytics of the user's own actions | Cloudflare |
| Session token | Keep the user signed in (30-day expiry, stored on device) | — |

Users can sign out at any time, which stops syncing. Account deletion is available on request through the in-app contact form.

Google Mobile Ads SDK + UMP consent are included only for native ads; Google may process ad-request data (advertising ID, IP address, device/app information, diagnostics, consent state) under Google's ad/privacy policies. No forum content, account data or search text is passed to AdMob.

When configured, the web app also makes **read-only GET requests** to **GitHub-hosted website data + server content** (for example `raw.githubusercontent.com`, `*.github.io`, or `github.com`) for website code/assets and non-user forum posts. Nothing about the user's activity is added to GitHub or AdMob requests. The native AdsController sends only fixed placement names (`game_launch`, `extra_daily_post`, `planet_extra_time`) and opaque callback IDs internally. If GitHub website/server content is not configured, packaged read-only app-local content is used offline; ads require network/consent and simply proceed without an ad when unavailable.

| Data type | Collected by app? | Shared? | On-device notes |
|---|---|---|---|
| Generated username / user ID | Yes, generated locally | No | SQLite + frontend local storage; no name/email/phone/password; never sent |
| Device ID | Yes, generated locally | No | SharedPreferences; used only for local identity binding; never sent |
| User content (posts/replies/comments, contact/payout notes, reports) | Yes, created by user | No | app-local/frontend storage only; nothing is shown to other users; not uploaded |
| Uploaded files | Only files the user explicitly opens | No | read locally; nothing uploaded |
| Downloads | Only files the user explicitly saves | No | written to device Downloads |
| Engagement (views/likes/karma/comments/bonus) | Yes, local app state | No | local storage; no cloud sync; server-hosted engagement fetched read-only from GitHub for non-user content |
| Advertising ID | Yes — by Google Mobile Ads SDK | Yes — Google / ad partners under SDK ad serving | `AD_ID` permission declared; ads gated by UMP consent where required; app does not pass forum/identity data to AdMob |
| Device / app / diagnostics data for ads | Yes — by Google Mobile Ads SDK | Yes — Google / ad partners under SDK ad serving | Ad request can include IP, device/app, diagnostics and consent-state data; map exact Play Data safety categories from current Google disclosures before submitting |
| Diagnostics / crash / telemetry (app analytics) | No app analytics SDK | No | No Dot Circles analytics/telemetry SDK included |
| Personal info | No account fields required; anything a user types remains local | No | no email/name/phone required |

## Push notifications
- Local Android notifications for **post views**, **post likes**, **post replies/engagements**, **follows (new followers and follow confirmations)**, revenue-daily schedules, revenue earning increases, and simple local reminders.
- **5 scheduled revenue notifications per day**; post views/likes/replies/follows + revenue-increase + simple notifications are event-driven; view deltas accumulate per post and are emitted only at the daily view slots (00:00, 18:00, 21:00 local time).
- **8 notification kinds** across **3 channels** (`post_engagement_channel`, `follow_channel`, `revenue_channel`); **6 native emission call sites**.
- No Firebase/server push; no notification content or user activity is transmitted. Runtime inventory query `getPushNotificationSummary()`.

## Revenue honesty
- Karma-derived revenue = karma × 0.001. **No real-money payout is processed.**
- Payout information entered by the user remains on the device. No payout fields are sent anywhere.
- Apply any actual Play Console audience, content-rating, and listing requirements before publishing.

## UGC, moderation, deletion
- User-generated content is local to the device; it is not publicly visible to other users and no server-side moderation exists. Server-hosted content read from GitHub is read-only non-user content.
- `reportContent(...)` saves a local report. `clearLocalData()` / `deleteLocalAccount()` clear app-local storage.
- Downloads saved by the user must be removed separately from the device.
- No server-side account deletion or UGC moderation endpoint exists in this hybrid local + read-only GitHub build.

## Required actions before any external publication
Before external publication/release: replace Google test AdMob IDs with real AdMob app/ad-unit IDs; publish the exact AdMob `app-ads.txt` line at `https://dreamersanddoersdevs.com/app-ads.txt`; set Play Console **Contains ads**, complete Data safety answers for Google ad SDK data (advertising ID/device/advertising data as applicable), privacy policy URL, audience/content-rating/Families declarations, and consent/privacy-options behavior to match the shipped build. If accounts, cloud persistence, public UGC transmission, server-side moderation, telemetry, or real payouts are added later, update this document, privacy policy, permissions, app code, and Play Console answers again.
