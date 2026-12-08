# UGC moderation + account deletion (local-only build)

**Honest status:** this app contains local scaffolding only. User-generated content is not published to other users, sent to a server, or retained outside app-local storage. No server-side moderation or external account data exists to remove.

## What is implemented

- `window.reportContent(category, id, reason)` saves a **local** report in `localStorage` (`circles_reports_v1`); nothing is sent for review.
- `window.clearLocalData()` clears on-device `localStorage` / `sessionStorage`.
- `window.deleteLocalAccount()` clears on-device account data and local forum state.
- `clearLocalData` / `deleteLocalAccount` do not need to remove server records because no server records are created.
- Locally created posts, replies, karma, activity, drafts, reports, contact notes, payout notes, and generated identity are stored only on this device.
- Any files explicitly saved to Downloads or opened from local storage remain separate user files; delete them with the device file manager.

## Requirements if publishing public UGC or adding a server

1. **Moderation:** route reports to a reviewer, add report/block, content removal, community guidelines, objectionable-content policy, and admin tooling.
2. **Account/data deletion:** implement deletion of all account records, generated identity, local/cloud content, engagement, and activity; expose in-app + public-URL deletion requests if required.
3. **UGC policy:** terms, contact, child-safety, platform, and regional requirements as applicable.
4. **Update disclosures:** privacy policy, Play Console data-safety, permissions, and local-only claims must match actual behavior.

## Play Console

For this local-only build, answer UGC/data-sharing questions according to actual Play listing behavior. A public UGC product that later syncs content requires server-side moderation and deletion before publication.
