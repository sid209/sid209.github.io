# Knowin Privacy Policy

Last updated: 17 December 2026

Knowin ("we", "our", "the app") is an Inshorts-style news aggregator Android app
(Package: `com.knowin.news`). This policy explains what data we collect, how we
use it, and the choices you have.

## Data we collect

**From you (local, on-device):**
- Language preference (one of 9 supported languages: English, हिंदी, ગુજરાતી, ಕನ್ನಡ, தமிழ், తెలుగు, বাংলা, ଓଡ଼ିଆ, मराठी).
- Interest picks (the categories you chose for the "For you" feed).
- Regional news selection: a state and/or city for local news (optional).
- Theme preference (light/dark).
- Lock-screen news toggle.
- Saved stories and read/hidden story IDs.

**From the backend API (when the app is used with the hosted service at
https://knowin-api.dotcircles-proxy.workers.dev):**
- News articles (title, body, category, source, image URLs, timestamps) and
  sources metadata.
- User-generated content you submit: "Your opinion" comments and prompts
  (article, text, timestamps), plus community likes/replies if you engage.
- Creator/opinion data: prompts, submissions, approvals/rejections, payouts
  (wallet balances, points), and leaderboards — the earning feature is
  currently hidden behind a feature flag.

**Device identifiers:**
- Notification token for push-style local notifications (Android).
- No advertising or analytics SDKs are included.

## How we use data
- To fetch and display news for your selected language, category, region and
  interests.
- To power search, saved stories, and the swipe/like/dislike/bookmark flow.
- To show notifications (news digests, lock-screen news, opinion/creator
  revenue alerts).
- To operate the opinion/creator program (community moderation: 5 likes + 2
  distinct repliers to approve an opinion).

## Location data
The app uses **approximate** and **precise** location only for the optional
"Local news" feature (state/city selection and near-you news). You can use the
Local screen without granting location (pick a state and city manually).

## Data sharing
We do not sell your data. Data is sent only to the backend API we host
(https://knowin-api.dotcircles-proxy.workers.dev) and stored in our Cloudflare
D1 database on Cloudflare's infrastructure. No third parties.

## Retention & deletion
- Local preferences can be cleared from the app's settings.
- Deleting the app and clearing app data removes local storage.
- Server-side data (stories, opinions, wallet, etc.) is retained for the
  lifetime of the service; use admin moderation endpoints (ADMIN_KEY) to
  remove specific items.

## Your rights
You may at any time:
- Switch language (each mode fetches only its own feeds).
- Toggle interests, theme, lock-screen news, and location use.
- Withdraw: the wallet is capped at ₹486; withdrawal minimum is ₹500
  (5,000 pts).

## Children
The app is intended for users 13 and older.

## Changes
We may update this policy; changes will be posted in the repository
(GitHub: sid209/sid209.github.io).
