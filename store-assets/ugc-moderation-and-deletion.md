# UGC moderation + user blocking + account deletion

Posts and replies become public when signed in with Google. Guests keep content
on-device only.

## Reporting

- Every post you did not write shows **Report**.
- Reasons: spam, harassment/hate, sexual, violence, illegal, other — plus optional notes.
- Signed-in reports are stored in D1 (`reports`); guests keep reports locally.
- Reviews happen in the moderation console (`admin.html`), where each report shows
  the reporter, the author and the full post body.

## Blocking

- Every post you did not write shows **Block**. Blocking hides that creator's posts
  in the feed, Following and Trending, and persists on the device (`dc_blocked_v1`).
- The account sheet lists blocked creators with one-tap unblock.

## Enforcement

| Action | Who | Effect |
| --- | --- | --- |
| Remove post | moderator | `deleted_at` set; hidden from every feed; report marked `actioned` |
| Dismiss report | moderator | report marked `dismissed`; content stays |
| Delete own post | author | soft delete, propagated to the backend |
| Delete account | user | removes account, posts, replies, likes, follows, activity, sessions |

Repeat abuse is handled by removing the account, which cascades to all of its content.

## Account and data deletion

| Who | In-app path | Effect |
| --- | --- | --- |
| Signed-in user | Account sheet → *Delete my account and server data* | `DELETE /v1/me` |
| Guest | Account sheet → *Delete everything stored on this device* | clears all local storage |

Privacy page: `https://dreamersanddoersdevs.com/dotcircles/privacy.html`

## Content

Text posts, links (bare domains like `example.com` are auto-linked) and GIFs.
Users cannot upload images. Moderation is reactive: reports are reviewed in the
console, offending posts removed, accounts deleted on repeat abuse.
