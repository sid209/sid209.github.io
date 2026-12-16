# knowin — Android app

Native Android client for the knowin news aggregator (backend in `../`).
Kotlin + Jetpack Compose (Material 3), MVVM, Retrofit + Gson, Coil images.

Package: `com.briefly.news` · minSdk 26 · target/compile SDK 35 · JDK 17

## Screens

- **Home** — language menu on top (English, हिंदी, ગુજરાતી, ಕನ್ನಡ, தமிழ்,
  తెలుగు, বাংলা, ଓଡ଼ିଆ, मराठी; persisted), then the search bar (typing switches
  the feed to in-place results), live HD-image feed from the backend (each
  language mode loads only its own feeds), category chips with counts,
  pull-to-refresh, unread dots, tap → detail. The feed **infinite-scrolls**
  (next page loads at the end). Swiping works inside the opened story: right =
  like (saved + creator engagement), left = dislike (hidden from the feed) —
  either way the **next story opens immediately**. The story page also has a
  **"Your opinion"** comment box (post + read comments).
- **Local** — state + city news near you: *Use my location* (asks for location
  permission, matches your coordinates to the nearest Indian city) or pick a
  state and city from the dropdowns; the selection is remembered. Shows city
  stories, then state-wide stories.
- **Categories** — tile grid (India, Politics, World, Business, Technology,
  Entertainment, Sports, Viral).
- **Earn** — 💰 paid opinions: wallet hero (10 pts = ₹1), paid prompts with
  rewards/spots/expiry, opinion editor with live word-count + quality meter,
  pending → approve/reject review (demo moderator buttons), payout requests
  (UPI/bank, min ₹500), leaderboard. Wallet balance also shows in the top bar.
- **Notifications** — 🔔 bell with unread badge and a notifications screen
  (news digests + earning alerts, including creator story revenue), plus background **local system
  notifications** posted by a WorkManager periodic worker (15 min) on the
  “Breaking news” and “Wallet & earnings” channels.
- **Saved** — bookmarked stories (persisted locally), read state persists.
- **Creator tracking** — opening a story sends a *view* and saving/reading the
  original sends an *engagement* (`/api/track`, stable per-install viewer id),
  so creator blogs get paid for Android readers. The creator program
  (blog submissions, dashboard, payouts) is API-only: see the endpoints in
  the root README.
- **Article detail** — hero image, brief, earn banner for prompted stories,
  save toggle, “Read original” opens a Chrome Custom Tab.
- Dark mode follows system, with a manual toggle in the top bar.

## Build

Prerequisites: JDK 17 (Gradle 8.9 + AGP 8.7 do **not** run on JDK 25 — if
`JAVA_HOME` points at a newer JDK, set it to 17 first, e.g. in PowerShell:

```powershell
$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-17.0.20.101-hotspot"
```

Then, from this `android-app/` folder:

```powershell
.\gradlew.bat assembleDebug
# APK: app\build\outputs\apk\debug\app-debug.apk
```

`assembleRelease` also works (unsigned unless you configure a signing key).

## Backend URL (BASE_URL)

The app talks to the Node server in `../server`. The URL is baked in at build
time via the `BASE_URL` Gradle property / `BuildConfig.BASE_URL`:

| Target | Build command | Notes |
|---|---|---|
| **Emulator** (default) | `.\gradlew.bat assembleDebug` | Default `http://10.0.2.2:4599/` reaches the PC from the emulator |
| **Physical phone, same Wi-Fi** | `.\gradlew.bat assembleDebug -PBASE_URL=http://192.168.1.10:4599/` | Use your PC's LAN IP; start server with `HOST=0.0.0.0` (below) |
| **Physical phone via USB** | `.\gradlew.bat assembleDebug -PBASE_URL=http://127.0.0.1:4599/` then `adb reverse tcp:4599 tcp:4599` | Works on any network while USB is connected |

The pre-built `knowin-debug.apk` in this folder was built for
`http://192.168.29.230:4599/` (this dev PC's LAN IP at build time) — rebuild
with your own IP if yours differs.

Server side for phone access:

```powershell
# in the repo root
$env:HOST = "0.0.0.0"; npm start
# allow inbound on the Private network (one-time, run PowerShell as Administrator):
netsh advfirewall firewall add rule name="Briefly dev server 4599" dir=in action=allow protocol=TCP localport=4599 profile=private
```

Install on a connected phone/emulator:

```powershell
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

## Structure

```
app/src/main/java/com/briefly/news/
  MainActivity.kt          entry point (edge-to-edge, themed)
  BrieflyApplication.kt    Coil setup
  data/
    Models.kt              API models (articles, wallet, prompts, payouts…)
    ApiService.kt          Retrofit client + friendly error mapping
    BrieflyPrefs.kt        saved/read ids + theme (SharedPreferences)
  ui/
    BrieflyViewModel.kt    feed/search/saved/Earn state + actions
    BrieflyApp.kt          app shell: top bar, bottom nav, routing
    Components.kt          article cards, chips, formatters, Custom Tabs
    screens/FeedScreens.kt home, categories, search, saved, detail
    screens/EarnScreens.kt earn home, opinion editor, withdraw
    theme/Theme.kt         Material 3 light/dark color schemes
```

Open the `android-app/` folder in Android Studio to run/debug (it imports as
a standard Gradle project; the wrapper is included).
