import { hashString, fail, iso, clamp } from './util.js';

const MAX_TEXT = 500, MIN_TEXT = 2, MAX_PER_ARTICLE = 200, MAX_NAME = 30;

export class CommentService {
  constructor(env) { this.db = env.DB; }

  async add({ articleId, name, text } = {}) {
    const id = String(articleId || '').trim();
    if (!id) throw fail('articleId is required', 400);
    const clean = String(text || '').trim();
    if (clean.length < MIN_TEXT || clean.length > MAX_TEXT) throw fail(`Comment must be ${MIN_TEXT}–${MAX_TEXT} characters`, 400);
    const count = await this.db.prepare('SELECT COUNT(*) AS c FROM comments WHERE article_id = ?').bind(id).first();
    if ((count?.c || 0) >= MAX_PER_ARTICLE) throw fail('This story has reached its comment limit', 409);
    const now = Date.now();
    const comment = {
      id: 'cm-' + hashString(`${id}|${clean}|${now}`).toString(36),
      articleId: id, name: String(name || '').trim().slice(0, MAX_NAME) || 'Reader',
      text: clean, createdAt: iso(now),
    };
    await this.db.prepare('INSERT INTO comments (id,article_id,name,text,created_at) VALUES (?,?,?,?,?)')
      .bind(comment.id, comment.articleId, comment.name, comment.text, comment.createdAt).run();
    return comment;
  }

  async list(articleId, limit = 30) {
    const lim = clamp(Number(limit) || 30, 1, 100);
    const { results } = articleId
      ? await this.db.prepare('SELECT * FROM comments WHERE article_id = ? ORDER BY created_at DESC LIMIT ?').bind(String(articleId), lim).all()
      : await this.db.prepare('SELECT * FROM comments ORDER BY created_at DESC LIMIT ?').bind(lim).all();
    return (results || []).map((r) => ({
      id: r.id, articleId: r.article_id, name: r.name, text: r.text, createdAt: r.created_at,
    }));
  }

  async countFor(articleId) {
    const r = await this.db.prepare('SELECT COUNT(*) AS c FROM comments WHERE article_id = ?').bind(String(articleId || '')).first();
    return r?.c || 0;
  }
}
