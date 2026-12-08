/* Optional read-only GitHub server content.
   Set CIRCLES_GITHUB_POSTS_URL to a GitHub-hosted JSON file (circles-posts.json),
   e.g. raw.githubusercontent.com, *.github.io, or github.com. Keep this file
   free of user activity; it only holds a source URL. App-local + packaged
   content are used when it is blank or unreachable. */
// window.CIRCLES_GITHUB_POSTS_URL = 'https://raw.githubusercontent.com/YOUR_USERNAME/YOUR_REPO/main/web/forum/circles-posts.json';
window.CIRCLES_GITHUB_POSTS_URL = window.CIRCLES_GITHUB_POSTS_URL || '';
