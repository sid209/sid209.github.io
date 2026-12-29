# Knowin — Store Listing (Google Play)

## App identity
- **Package name:** `com.knowin.news`
- **App name:** Knowin
- **Application ID:** `com.knowin.news`
- **Version:** 1.0.0 (versionCode 1)
- **Developer:** Knowin
- **Category:** News, Lifestyle
- **Language:** English (default), हिंदी, ગુજરાતી, ಕನ್ನಡ, தமிழ், తెలుగు, বাংলা, ଓଡ଼ିଆ, मराठी
- **Play listing language:** English (default)

## Short description (≤80 chars)
"Daily news, interests, opinions and local stories — in 9 Indian languages."

## Full description (Play Store policy: 4000 chars max)
Knowin is an Inshorts-style news aggregator: a swipeable feed of the day's top
stories, plus opinions, creator payouts and lock-screen news.

Features:
- Swipe through top stories (green/right to open, red/left to skip); every story
  has an image or is not shown.
- 9 languages: English, हिंदी, ગુજરાતી, ಕನ್ನಡ, தமிழ், తెలుగు, বাংলা, ଓଡ଼ିଆ, मराठी —
  each mode fetches only its own feeds.
- Interest-based feed: pick topics (India, Politics, World, Business, Technology,
  Entertainment, Sports, Viral) and your picks are ranked first in the feed.
- "Your opinion": post paid opinions on stories; approved opinions credit your
  wallet (community approval = 5 likes + 2 distinct repliers).
- Creator program: earn for views and engagement (currently hidden behind a
  feature flag).
- Local / regional news by state and city (near you).
- Lock-screen news: silent image-rich notification card, refreshed every 30 min.
- Notifications for news digests and opinion/creator revenue.
- Wallet capped at ₹486; withdrawal minimum ₹500 (5,000 pts).

## Required assets (per DEPLOY.md §6)
- 512×512 app icon (red rounded square, white "iB" glyph)
- 1024×500 feature graphic
- 2–8 phone screenshots (home, story, categories/interests, local, earn/notifications)
- Privacy policy URL (required: location permission, opinions, wallet)

## Notes
- Backend API: https://knowin-api.dotcircles-proxy.workers.dev (or local http://127.0.0.1:4599)
- The `.aab` is `android-app/app/build/outputs/bundle/release/app-release.aab`
