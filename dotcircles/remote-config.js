/* Optional read-only GitHub server content.
   Set CIRCLES_GITHUB_POSTS_URL to a GitHub-hosted JSON file (circles-posts.json),
   e.g. raw.githubusercontent.com, *.github.io, or github.com. Keep this file
   free of user activity; it only holds a source URL. App-local + packaged
   content are used when it is blank or unreachable. */
// window.CIRCLES_GITHUB_POSTS_URL = 'https://raw.githubusercontent.com/YOUR_USERNAME/YOUR_REPO/main/dotcircles/circles-posts.json';
window.CIRCLES_GITHUB_POSTS_URL = window.CIRCLES_GITHUB_POSTS_URL || '';

/* Dot Circles API (Cloudflare Worker + D1). Accounts, posts, replies, follows
   and activity sync here when someone signs in with Google. */
window.DOTCIRCLES_API_BASE = window.DOTCIRCLES_API_BASE || 'https://dotcircles-api.dotcircles-proxy.workers.dev';

/* Google OAuth *Web* client id for browser sign-in (Google Cloud Console →
   Credentials → OAuth client ID → Web application). The Android app gets the
   same id from strings.xml (google_web_client_id) through the native bridge,
   so leave this empty for the app build. */
window.DOTCIRCLES_GOOGLE_CLIENT_ID = window.DOTCIRCLES_GOOGLE_CLIENT_ID || '543869690308-8r6hjh9oufcmc02r7s7kisbb1qj0hsrl.apps.googleusercontent.com';
