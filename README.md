# Knowin

**Know in 30 sec.**

A news aggregator app like **Inshorts**: it pulls headlines from multiple
sources (BBC News, BBC Sport, Al Jazeera, NPR, The Guardian, The Indian
Express, Hindustan Times, The Verge, Ars Technica, viral blogs like Bored
Panda, Mashable, Upworthy and The Tab, plus regional publishers in 9
languages), summarizes every story
into a short ≤60-word brief, and presents them in a fast, mobile-style feed.
Readers also earn money for their take on the news (**paid opinions**), and
publishers get paid for views and engagement on their blogs (**creator program**).

## Run it

The product is the **Android app**; this repo also contains the Node backend
API it talks to. The web version was removed.

```bash
npm install
npm start          # API server on http://127.0.0.1:4599 (bind HOST=0.0.0.0 for LAN)
npm test           # backend unit tests
npm run dev        # restart on file changes
```

Install the app from `android-app/knowin-debug.apk` (or build it, see below) and
point it at this server's address.

Environment: `HOST` (bind address, default `127.0.0.1`), `PORT` (default `4599`),
`DATA_DIR` (wallet/creator/comment/notification JSON store, default `server/data`),
`ADMIN_KEY` (protects moderation endpoints). Hosting and release steps: [DEPLOY.md](DEPLOY.md).

Demo mode (never active in production):

```powershell
$env:SIMULATE_REVIEWS="1"; npm start   # auto-approves submitted opinions after ~8 s
```

so the full earn flow (wallet credit + earning notification) runs by itself on local data.

## Features

- **Top stories feed** — live articles from RSS feeds, deduplicated, ranked
  newest-first, each summarized to ≤60 words with source, time and word count.
  Image-less stories are filtered out everywhere, and BBC's 240px thumbnails
  are upscaled to **HD (1280px)** at ingestion.
- **Infinite scroll & swipe** — the feed pages in more stories as you reach the
  bottom. Swiping works **inside an opened story**: **right = like** (saved,
  and pays the creator an engagement) and **left = dislike** (hidden from your
  feed, persisted) — either way the **next story opens straight away**, and
  only after the last one do you return to the feed.
- **Your opinion** — every story page has a comment box: post your take and
  see other readers' opinions on that story (stored server-side).
- **Local news (state + city)** — a **Local** tab: tap *Use my location* (or pick
  a state and city) to see city stories and state-wide stories near you. Device
  coordinates are matched to the nearest city in a built-in directory of all
  Indian states/UTs (no external geocoder); regional editions of The Hindu and
  Indian Express are aggregated per region.
- **9 languages** — header language menu (persisted): **English, हिंदी,
  ગુજરાતી, ಕನ್ನಡ, தமிழ், తెలుగు, বাংলা, ଓଡ଼ିଆ, मराठी** (`?lang=en|hi|gu|kn|ta|te|bn|or|mr`
  on the API). Each language mode fetches **only its own feeds** — BBC News
  plus major local publishers: Asianet News (Hindi/Tamil/Telugu), TV9
  (Gujarati/Telugu), 10TV, NTV, Pudhari, Vikatan, Prothom Alo, Prajavani +
  Asianet Kannada, Dharitri + Odisha Sambad, and local blogs (Satya Hindi,
  The Better India हिंदी/ગુજરાતી, Gaon Connection, Chitralekha, Global
  Voices বাংলা) — never mixed across languages. Search, chips, tab labels
  and headings follow the selected language, and Earn prompts match it too.
- **Google News RSS** — Google News is aggregated for every topic (World,
  India, Business, Technology, Entertainment, Sports, Science, Health) in
  each language edition it actually publishes (English, Hindi, Gujarati,
  Tamil, Telugu, Bengali, Marathi; Google has no Kannada/Odia editions, so
  those stay on their native sources). Publisher names come from Google's
  `<source>` tag and headlines are de-duplicated against the publishers' own
  feeds. Since Google's RSS never includes images and the app shows only
  image-bearing stories, Google-only stories are hidden; the feeds remain
  configured so they can be re-enabled by relaxing the image rule.
- **Viral & more sources** — a **Viral** category fed by viral-topic blogs
  (Bored Panda, Mashable, Upworthy, The Tab), plus The Verge and Ars Technica
  for tech coverage.
- **Notifications** — 🔔 bell with unread badge and a notifications screen:
  breaking-news digests (new stories detected on each refresh) plus earning
  alerts (opinion approved/rejected, payout requested, creator story revenue
  and creator payouts). The app posts **local system notifications**
  (WorkManager polling, news + earnings channels).
- **Categories** — India, Politics, World, Business, Technology,
  Entertainment, Sports, Viral (auto-classified from headline + summary +
  source, with keyword rules for every supported script).
- **Search** — keyword search across headlines and summaries with suggestions.
- **Saved stories** — bookmark anything; read/unread state persists locally.
- **Detail page** — tap a card for the full brief plus "Read original".
- **Dark mode**, pull-refresh button, unread badges, offline-friendly
  placeholders for stories without images.

## 💰 Get paid for opinions (new)

Readers earn points for writing a genuine opinion on a news story.

| | |
|---|---|
| **Conversion** | 10 points = ₹1 |
| **Reward per approved opinion** | 35–60 pts (₹3.50–₹6.00), by category |
| **Minimum withdrawal** | 5,000 pts = ₹500 (UPI or bank) |
| **Daily limit** | 10 opinions/day |

### How it works

1. **Pick a paid opinion** in the **Earn** tab (or tap the earn banner inside
   any article). Each prompt is tied to a live story, shows its reward, spots
   remaining and expiry (48h).
2. **Write your take** — at least 15 words / 80 characters, in your own words.
   A live quality meter (word count + quality score) guides you.
3. **Review** — submissions start as *Pending*. A moderator approves or
   rejects them (this demo includes Approve/Reject buttons so you can see the
   full loop). Approved opinions instantly credit your wallet.
4. **Withdraw** — once you reach ₹500, request a payout to UPI or a bank
   account. Requests appear under *Payouts* as `processing`.

Anti-gaming built in: one active opinion per prompt, duplicate/copy-paste
detection against your past opinions, daily cap, length rules, and a quality
score (length, structure, vocabulary, spam penalties).

> **Demo note:** payouts in this build create `processing` requests in the
> app's local data store. Putting it into real production means wiring the
> payout step to a provider (e.g. Razorpay Payouts / UPI) with KYC checks —
> the points, review and withdrawal-request flow here is the same shape.

### Earn API

```
GET  /api/opinions                        overview: prompts + wallet + history + leaderboard
GET  /api/opinions/prompts                active paid prompts
GET  /api/opinions/me                     wallet, submissions, payouts, stats
GET  /api/opinions/leaderboard            top earners
POST /api/opinions/submit                 { promptId, text }            → 201 pending submission
POST /api/opinions/:id/review             { action: "approve"|"reject", reason? }
POST /api/opinions/payout                 { amountPoints, method: "upi"|"bank", destination }
```

## 📰 Creator program (get paid for your blog)

Run a website or blog? Add it to Knowin and earn when readers **view** and
**engage** with your stories. Submitting validates that your URL is a public
RSS/Atom feed (and blocks private/localhost addresses); approved blogs become
regular feeds on the platform.

| | |
|---|---|
| **Per view** (story opened) | 2 pts = ₹0.20 |
| **Per engagement** (read original, save, share) | 10 pts = ₹1.00 |
| **Minimum withdrawal** | 5,000 pts = ₹500 (UPI or bank) |

Anti-fraud: credits are deduped per reader, per story, per type, per day, with
a daily cap of creditable views per story.

```
GET  /api/creators                       all creators (?status=pending|approved|rejected)
POST /api/creators/submit                { name, siteUrl, feedUrl, lang, category, description, email }
POST /api/creators/:id/review            { action: "approve"|"reject", reason? }
GET  /api/creators/dashboard?sourceId=   wallet (views, engagements, ₹), payouts, recent events
POST /api/creators/payout                { sourceId, amountPoints, method, destination }
POST /api/track                         { articleId, type: "view"|"read"|"save"|"share", viewer }
```

The Android app tracks views when a story is opened and engagements when the
original is read or the story is saved, with a stable per-install viewer id.

## Other API

```
GET /api/health        source status + counts
GET /api/news          ?category=&q=&limit=&offset=&sort=newest|oldest
GET /api/search?q=     ranked search results
GET /api/article/:id   single story
GET /api/categories    category counts
POST /api/refresh      force-refetch all feeds
GET /api/regions                      states/UTs + their cities (for pickers)
GET /api/geo/reverse?lat=&lon=         nearest state/city for coordinates
GET /api/regional?state=&city=         city stories + state-wide stories
```

## 📱 Android app

A native Android client (Kotlin + Jetpack Compose) lives in
[`android-app/`](android-app/) — same feed, search, saved stories, and the
full Earn/paid-opinions flow, built against this API. A ready-to-install
debug APK is at `android-app/knowin-debug.apk`; see
[`android-app/README.md`](android-app/README.md) for build instructions
(including how to point it at your PC for a physical phone).

## Project structure

```
server/
  index.js           Express app + API routes
  newsService.js     fetch/parse/dedupe/rank RSS feeds
  feeds.js           source registry
  summarize.js       ≤60-word summarizer, HTML stripping
  classify.js        category classifier
  opinionService.js  paid opinions: prompts, wallet, review, payouts (JSON store)
  creatorService.js  creator program: blog submissions, view/engagement earnings
  regions.js         Indian states/UTs + cities with coordinates
  regionalService.js state+city news for a location (The Hindu / Indian Express)
  tests/             node:test suites (opinions, creators, languages, regions)
```

Data note: opinion/wallet state persists in `server/data/opinions.json` and
creator state in `server/data/creators.json` (created on first run). Delete
those files to reset the demo wallets.
