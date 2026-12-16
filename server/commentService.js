'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Reader comments ("your opinion") on stories.
 * Simple JSON store: [{ id, articleId, name, text, createdAt }].
 */

const MAX_TEXT = 500;
const MIN_TEXT = 2;
const MAX_PER_ARTICLE = 200;
const MAX_NAME = 30;

function fail(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function hashString(str) {
  let h = 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

class CommentService {
  constructor({ dataPath, now } = {}) {
    this.dataPath = dataPath || path.join(__dirname, 'data', 'comments.json');
    this._now = typeof now === 'function' ? now : () => Date.now();
    this.store = this.load();
  }

  now() {
    return this._now();
  }

  load() {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.dataPath, 'utf8'));
      return { comments: Array.isArray(parsed.comments) ? parsed.comments : [] };
    } catch {
      return { comments: [] };
    }
  }

  persist() {
    fs.mkdirSync(path.dirname(this.dataPath), { recursive: true });
    fs.writeFileSync(this.dataPath, JSON.stringify(this.store, null, 2));
  }

  add({ articleId, name, text } = {}) {
    const id = String(articleId || '').trim();
    const clean = String(text || '').trim();
    if (!id) throw fail('articleId is required');
    if (clean.length < MIN_TEXT) throw fail('Write at least a couple of characters');
    if (clean.length > MAX_TEXT) throw fail(`Keep it under ${MAX_TEXT} characters`);
    const forArticle = this.store.comments.filter((c) => c.articleId === id);
    if (forArticle.length >= MAX_PER_ARTICLE) throw fail('This story has reached its comment limit', 409);

    const comment = {
      id: `cm-${hashString(`${id}|${clean}|${this.now()}`).toString(36)}`,
      articleId: id,
      name: String(name || '').trim().slice(0, MAX_NAME) || 'Reader',
      text: clean,
      createdAt: new Date(this.now()).toISOString(),
    };
    this.store.comments.unshift(comment);
    this.persist();
    return comment;
  }

  list(articleId, limit = 30) {
    const id = String(articleId || '').trim();
    return this.store.comments
      .filter((c) => !id || c.articleId === id)
      .slice(0, Math.min(Math.max(Number(limit) || 30, 1), 100));
  }

  countFor(articleId) {
    return this.store.comments.filter((c) => c.articleId === articleId).length;
  }
}

module.exports = CommentService;
