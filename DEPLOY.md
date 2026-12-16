# Deploying knowin

From "works on my PC" to "works on any phone" and into the Play Store.

- `com.knowin.news` · app name **knowin** · backend: Node (`server/`) · client: `android-app/`

---

## 1. Host the backend

The app needs a public HTTPS API. Any Node 18+ host works.

### Render (recommended for a first deploy)

1. Push this repo to GitHub.
2. [render.com](https://render.com) → **New → Web Service** → pick the repo.
3. Settings:
   - Runtime: **Node**
   - Build: `npm install`
   - Start: `npm start`
4. Environment variables:
   - `HOST=0.0.0.0` (Render sets `PORT` itself)
   - `ADMIN_KEY=<a long random secret>` (see §3)
   - `DATA_DIR=/var/data` (see next step)
5. Add a **persistent disk** (Render → Disks) mounted at `/var/data` and set
   `DATA_DIR=/var/data`. Without this, wallets reset on every deploy.
6. Deploy, then open `https://<your-service>.onrender.com/api/health` — expect JSON.

> Render's free plan spins down after ~15 min idle; the first request after that is slow.
> Railway / Fly.io / a VPS work the same way: run `npm start` with `DATA_DIR` on a volume.

## 2. Point the app at it

Rebuild with the hosted URL (HTTPS, no cleartext needed):

```powershell
cd android-app
$env:JAVA_HOME="C:\Program Files\Eclipse Adoptium\jdk-17.0.20.101-hotspot"
.\gradlew.bat assembleDebug -PBASE_URL=https://<your-service>.onrender.com/
```

Install `app\build\outputs\apk\debug\app-debug.apk` on a phone on a different network and check news, wallet, and notifications.

Cleartext HTTP is allowed **only** in debug builds (`app/src/debug/AndroidManifest.xml`); release builds are HTTPS-only.

## 3. Admin access

Moderation and demo tooling are admin-gated:

| Endpoint | Purpose |
|---|---|
| `POST /api/opinions/:id/review` | approve / reject opinions |
| `POST /api/creators/:id/review` | approve / reject creator blogs |
| `POST /api/notifications/test` | send a test notification |

- With `ADMIN_KEY` set, remote callers must send the header `x-admin-key: <key>`.
- Without it, only requests from loopback (local dev) are allowed.
- The app no longer ships moderator buttons.

Example:

```bash
curl -X POST https://<your-service>.onrender.com/api/opinions/<id>/review \
  -H "Content-Type: application/json" \
  -H "x-admin-key: $ADMIN_KEY" \
  -d '{"action":"approve"}'
```

## 4. Release signing (once)

```powershell
& "C:\Program Files\Eclipse Adoptium\jdk-17.0.20.101-hotspot\bin\keytool.exe" -genkeypair -v `
  -keystore knowin-release.keystore -alias knowin -keyalg RSA -keysize 2048 -validity 10000
```

Create `android-app/keystore.properties` (git-ignored, never share it):

```properties
storeFile=../knowin-release.keystore
storePassword=********
keyAlias=knowin
keyPassword=********
```

Back up the keystore **and** passwords. Losing them means you can never update the app.

## 5. Build the Play bundle

```powershell
cd android-app
.\gradlew.bat bundleRelease -PBASE_URL=https://<your-service>.onrender.com/
```

Output: `app\build\outputs\bundle\release\app-release.aab`

## 6. Google Play

1. Create a Play Console account (one-time **$25**).
2. **Create app**: knowin, free, app, default language.
3. Store listing: short + full description, 512×512 icon, 1024×500 feature
   graphic, 2–8 phone screenshots (e.g. home, story, earn, notifications).
4. **Privacy policy** URL (required: location permission, opinions, wallet).
   GitHub Pages can host a static policy page.
5. Complete content rating, target audience, ads declaration and the
   **Data safety** form (location, device ids, user content).
6. **Testing → Internal testing**: upload the `.aab`, add testers, install from
   the opt-in link.
7. Fix findings, then promote to **Production** (review usually takes days).

## 7. Share without the Play Store

```powershell
.\gradlew.bat assembleRelease -PBASE_URL=https://<your-service>.onrender.com/
```

Attach the APK to a GitHub Release (or send it directly). Users must allow
"install unknown apps".

## 8. Before a real launch

- [ ] Per-user accounts (today one shared wallet on the server)
- [ ] Real payouts (Razorpay Payouts etc.) + KYC, or clearly label points as demo
- [ ] FCM push instead of 15-minute WorkManager polling (optional)
- [ ] Backups of `DATA_DIR`
- [ ] Keep `targetSdk` current with Play's requirements
