# Google Play — Data safety worksheet (hybrid local + read-only GitHub Dot Circles)

**Code-derived draft; verify before submitting. Not legal advice.**

App version: **1.4.1 (versionCode 15)**, package `com.dotcircles.app`, free, **contains no ads**.

## Data collected

**No user activity is collected, transmitted, shared, sold, or backed up by the app. No server or third-party analytics/advertising SDK is included.** No app user content is sent anywhere.

When configured, the app makes **read-only GET requests** to **GitHub-hosted website data + server content** (for example `raw.githubusercontent.com`, `*.github.io`, or `github.com`) for website code/assets, non-user forum posts, replies, and engagement. Nothing about the user's local posts, replies, karma, revenue, likes, views, preferences, drafts, reports, contact notes, payout notes, or other generated activity is added to the request. If GitHub website/server content is not configured, packaged read-only app-local content is used offline.

| Data type | Collected by app? | Shared? | On-device notes |
|---|---|---|---|
| Generated username / user ID | Yes, generated locally | No | SQLite + frontend local storage; no name/email/phone/password; never sent |
| Device ID | Yes, generated locally | No | SharedPreferences; used only for local identity binding; never sent |
| User content (posts/replies/comments, contact/payout notes, reports) | Yes, created by user | No | app-local/frontend storage only; nothing is shown to other users; not uploaded |
| Uploaded files | Only files the user explicitly opens | No | read locally; nothing uploaded |
| Downloads | Only files the user explicitly saves | No | written to device Downloads |
| Engagement (views/likes/karma/comments/bonus) | Yes, local app state | No | local storage; no cloud sync; server-hosted engagement fetched read-only from GitHub for non-user content |
| Advertising ID | No | No | no advertising ID |
| Diagnostics / crash / telemetry | No | No | not collected |
| Personal info | No account fields required; anything a user types remains local | No | no email/name/phone required |

## Push notifications
- Local Android notifications for **post views**, **post likes**, revenue-daily schedules, revenue earning increases, and simple local reminders.
- **5 scheduled revenue notifications per day**; post views/likes + revenue-increase + simple notifications are event-driven.
- **5 notification kinds** across **2 channels** (`post_engagement_channel`, `revenue_channel`); **4 native emission call sites**.
- No Firebase/server push; no notification content or user activity is transmitted. Runtime inventory query `getPushNotificationSummary()`.

## Revenue honesty
- Karma-derived revenue = karma × 0.022. **No real-money payout is processed.**
- Payout information entered by the user remains on the device. No payout fields are sent anywhere.
- Apply any actual Play Console audience, content-rating, and listing requirements before publishing.

## UGC, moderation, deletion
- User-generated content is local to the device; it is not publicly visible to other users and no server-side moderation exists. Server-hosted content read from GitHub is read-only non-user content.
- `reportContent(...)` saves a local report. `clearLocalData()` / `deleteLocalAccount()` clear app-local storage.
- Downloads saved by the user must be removed separately from the device.
- No server-side account deletion or UGC moderation endpoint exists in this hybrid local + read-only GitHub build.

## Required actions before any external publication
If you add accounts, cloud persistence, advertising, public UGC transmission, server-side moderation, telemetry, or payouts later, update this document, privacy policy, permissions, app code, and Play Console data-safety answers to match actual behavior.
