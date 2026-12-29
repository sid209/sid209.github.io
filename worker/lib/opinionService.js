import { hashString, fail, iso, dayKey, pointsToInr, jsonParse, maskDestination, wordSet, jaccard } from './util.js';

export const POINTS_PER_RUPEE = 10;
export const MIN_PAYOUT_POINTS = 5000;
export const MAX_WALLET_POINTS = 4860;
export const COMMUNITY_LIKES_TO_APPROVE = 5;
export const COMMUNITY_REPLIES_TO_APPROVE = 2;
const MAX_REPLY_CHARS = 300;
const MAX_REPLIES_PER_OPINION = 50;
const DAILY_SUBMISSION_LIMIT = 10;
const MIN_WORDS = 15;
const MIN_CHARS = 80;
const MAX_CHARS = 1500;
const PROMPT_TTL_MS = 48 * 60 * 60 * 1000;
const MAX_ACTIVE_PROMPTS = 14;

const REWARD_BY_CATEGORY = {
  India: 50, Politics: 60, World: 45, Business: 55,
  Technology: 50, Entertainment: 35, Sports: 40,
};
const QUESTION_BY_CATEGORY = {
  India: 'How will this affect ordinary people in India? Share your honest opinion.',
  Politics: 'Who benefits and who loses from this development? Give your honest take.',
  World: 'Why does this matter globally? Share your honest opinion.',
  Business: 'What does this mean for businesses and consumers? Share your honest opinion.',
  Technology: 'How will this change everyday life or work? Share your honest opinion.',
  Entertainment: 'What do you think of this? Share your honest opinion.',
  Sports: 'What did you make of this? Share your honest opinion.',
};
const LEADERBOARD_SEED = [
  { name: 'Priya Sharma', totalEarnedPoints: 18450, opinions: 412 },
  { name: 'Aarav Mehta', totalEarnedPoints: 15230, opinions: 358 },
  { name: 'Meera Nair', totalEarnedPoints: 12980, opinions: 301 },
  { name: 'Rohan Kapoor', totalEarnedPoints: 9840, opinions: 244 },
  { name: 'Kabir Singh', totalEarnedPoints: 7620, opinions: 187 },
  { name: 'Ananya Iyer', totalEarnedPoints: 5480, opinions: 129 },
];

export function scoreOpinion(text) {
  const clean = String(text || '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const sentences = clean.split(/[.!?]+/).filter((s) => s.trim().length > 3).length;
  const uniqueRatio = wordCount ? new Set(words.map((w) => w.toLowerCase())).size / wordCount : 0;
  const capsRatio = clean.length ? (clean.match(/[A-Z]/g) || []).length / clean.length : 0;
  const linkCount = (clean.match(/https?:\/\/|www\./gi) || []).length;
  let score = Math.min(wordCount / 60, 1) * 50 + Math.min(sentences / 4, 1) * 25 + uniqueRatio * 25;
  if (capsRatio > 0.4) score -= 20;
  score -= linkCount * 10;
  if (/(.)\1{4,}/.test(clean)) score -= 10;
  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    wordCount, sentenceCount: sentences,
    uniqueRatio: Math.round(uniqueRatio * 100) / 100,
  };
}

export class OpinionService {
  constructor(env, notifications) {
    this.db = env.DB;
    this.notifications = notifications;
  }

  async user() {
    let u = await this.db.prepare('SELECT * FROM users WHERE id = ?').bind('you').first();
    if (!u) {
      await this.db.prepare('INSERT INTO users (id,name,balance_points,total_earned_points) VALUES (?,?,0,0)').bind('you', 'Guest Reader').run();
      u = { id: 'you', name: 'Guest Reader', balance_points: 0, total_earned_points: 0 };
    }
    return u;
  }

  async ensureUser() { return this.user(); }

  promptFromDb(p) {
    return {
      id: p.id, articleId: p.article_id, title: p.title, short: p.short, url: p.url,
      image: p.image ?? null, category: p.category, source: p.source, lang: p.lang,
      question: p.question, rewardPoints: p.reward_points, totalSpots: p.total_spots,
      claimedSpots: p.claimed_spots, status: p.status, createdAt: p.created_at, expiresAt: p.expires_at,
    };
  }

  submissionFromDb(s) {
    return {
      id: s.id, promptId: s.prompt_id, articleId: s.article_id, articleTitle: s.article_title,
      category: s.category, text: s.text, words: s.words, chars: s.chars,
      qualityScore: s.quality_score, quality: jsonParse(s.quality_json, {}),
      status: s.status, rewardPoints: s.reward_points, rewardEarned: s.reward_earned,
      reviewNote: s.review_note, createdAt: s.created_at, reviewedAt: s.reviewed_at,
    };
  }

  async ensurePrompts(articles = []) {
    const db = this.db, nowMs = Date.now(), nowIso = iso(nowMs);
    await db.prepare("UPDATE prompts SET status = 'closed' WHERE status = 'active' AND expires_at < ?").bind(nowIso).run();
    const { results: allPrompts } = await db.prepare('SELECT * FROM prompts').all();
    const prompts = (allPrompts || []).map((p) => this.promptFromDb(p));
    const knownArticleIds = new Set(prompts.map((p) => p.articleId));
    const active = prompts.filter((p) => p.status === 'active');
    let activeCount = active.length;
    const activeByLang = {};
    for (const p of active) activeByLang[p.lang || 'en'] = (activeByLang[p.lang || 'en'] || 0) + 1;
    const capForLang = (lang) => (lang === 'en' ? 8 : 2);

    const candidates = [], seenCats = new Set();
    if (activeCount < MAX_ACTIVE_PROMPTS && articles.length) {
      for (const a of articles) {
        if (knownArticleIds.has(a.id)) continue;
        if (!seenCats.has(a.category)) { candidates.push(a); seenCats.add(a.category); }
      }
      for (const a of articles) {
        if (knownArticleIds.has(a.id)) continue;
        if (!candidates.includes(a)) candidates.push(a);
      }
    }
    const stmts = [];
    for (const article of candidates) {
      if (activeCount >= MAX_ACTIVE_PROMPTS) break;
      const articleLang = article.lang || 'en';
      if ((activeByLang[articleLang] || 0) >= capForLang(articleLang)) continue;
      const rewardPoints = REWARD_BY_CATEGORY[article.category] || 40;
      const h = hashString(article.id + article.url);
      const totalSpots = 15 + (h % 46);
      const claimedSpots = Math.floor((h % 40) / 100 * totalSpots);
      const prompt = {
        id: `op-${h.toString(36)}`, articleId: article.id, title: article.title,
        short: article.short || '', url: article.url, image: article.image || null,
        category: article.category || 'World', source: article.source || '', lang: articleLang,
        question: QUESTION_BY_CATEGORY[article.category] || 'What is your take on this story? Who is affected, and why does it matter?',
        rewardPoints, totalSpots, claimedSpots, status: 'active',
        createdAt: nowIso, expiresAt: iso(nowMs + PROMPT_TTL_MS),
      };
      stmts.push(db.prepare(
        `INSERT OR IGNORE INTO prompts (id,article_id,title,short,url,image,category,source,lang,question,reward_points,total_spots,claimed_spots,status,created_at,expires_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(prompt.id, prompt.articleId, prompt.title, prompt.short, prompt.url, prompt.image,
        prompt.category, prompt.source, prompt.lang, prompt.question, prompt.rewardPoints,
        prompt.totalSpots, prompt.claimedSpots, prompt.status, prompt.createdAt, prompt.expiresAt));
      knownArticleIds.add(article.id);
      activeCount++;
      activeByLang[articleLang] = (activeByLang[articleLang] || 0) + 1;
    }
    if (stmts.length) await db.batch(stmts);
    return this.getPrompts();
  }

  async getPrompts(lang = null) {
    const db = this.db;
    const { results } = lang
      ? await db.prepare("SELECT * FROM prompts WHERE status = 'active' AND lang = ? ORDER BY created_at DESC").bind(lang).all()
      : await db.prepare("SELECT * FROM prompts WHERE status = 'active' ORDER BY created_at DESC").all();
    const { results: subs } = await db.prepare('SELECT prompt_id,status,created_at FROM submissions ORDER BY created_at DESC').all();
    const myLatest = new Map();
    for (const s of subs || []) if (!myLatest.has(s.prompt_id)) myLatest.set(s.prompt_id, s.status);
    const now = Date.now();
    return (results || []).map((p) => {
      const prompt = this.promptFromDb(p);
      const myStatus = myLatest.get(prompt.id);
      const activeSub = myStatus && myStatus !== 'rejected' ? myStatus : null;
      const spotsLeft = Math.max(0, prompt.totalSpots - prompt.claimedSpots);
      return {
        ...prompt, lang: prompt.lang === 'hi' ? 'hi' : 'en', spotsLeft,
        progressPct: prompt.totalSpots ? Math.round((prompt.claimedSpots / prompt.totalSpots) * 100) : 0,
        rewardInr: pointsToInr(prompt.rewardPoints),
        submitted: Boolean(activeSub), mySubmissionStatus: activeSub,
        isFull: spotsLeft <= 0, isExpired: Date.parse(prompt.expiresAt) < now,
      };
    });
  }

  async walletSummary() {
    const u = await this.user();
    const { results: subs } = await dbAll(this.db, 'SELECT reward_points,status FROM submissions');
    const { results: payouts } = await dbAll(this.db, 'SELECT amount_points FROM opinion_payouts');
    const pendingPoints = (subs || []).filter((s) => s.status === 'pending').reduce((a, s) => a + (s.reward_points || 0), 0);
    const withdrawnPoints = (payouts || []).reduce((a, p) => a + (p.amount_points || 0), 0);
    return {
      name: u.name, availablePoints: u.balance_points, availableInr: pointsToInr(u.balance_points),
      pendingPoints, pendingInr: pointsToInr(pendingPoints),
      totalEarnedPoints: u.total_earned_points, totalEarnedInr: pointsToInr(u.total_earned_points),
      withdrawnPoints, withdrawnInr: pointsToInr(withdrawnPoints),
      pointsPerRupee: POINTS_PER_RUPEE, minPayoutPoints: MIN_PAYOUT_POINTS,
      minPayoutInr: pointsToInr(MIN_PAYOUT_POINTS),
      maxWalletPoints: MAX_WALLET_POINTS, maxWalletInr: pointsToInr(MAX_WALLET_POINTS),
    };
  }

  async getMe() {
    const u = await this.user();
    const { results: subs } = await dbAll(this.db, 'SELECT * FROM submissions ORDER BY created_at DESC');
    const { results: payouts } = await dbAll(this.db, 'SELECT * FROM opinion_payouts ORDER BY created_at DESC');
    const submissions = (subs || []).map((s) => ({ ...this.submissionFromDb(s),
      rewardInr: pointsToInr(s.reward_points || 0), earnedInr: pointsToInr(s.reward_earned || 0) }));
    const todayKey = dayKey(Date.now());
    const todayCount = submissions.filter((s) => String(s.createdAt || '').slice(0, 10) === todayKey).length;
    return {
      wallet: await this.walletSummary(),
      submissions,
      payouts: (payouts || []).map((p) => ({
        id: p.id, amountPoints: p.amount_points, amountInr: pointsToInr(p.amount_points),
        method: p.method, destination: p.destination, status: p.status,
        eta: p.eta, createdAt: p.created_at,
      })),
      stats: {
        approvedCount: submissions.filter((s) => s.status === 'approved').length,
        pendingCount: submissions.filter((s) => s.status === 'pending').length,
        rejectedCount: submissions.filter((s) => s.status === 'rejected').length,
        todayCount, dailyLimit: DAILY_SUBMISSION_LIMIT,
        dailyRemaining: Math.max(0, DAILY_SUBMISSION_LIMIT - todayCount),
      },
      rules: {
        minWords: MIN_WORDS, minChars: MIN_CHARS, maxChars: MAX_CHARS,
        pointsPerRupee: POINTS_PER_RUPEE, minPayoutPoints: MIN_PAYOUT_POINTS,
        maxWalletPoints: MAX_WALLET_POINTS,
        communityLikesToApprove: COMMUNITY_LIKES_TO_APPROVE,
        communityRepliesToApprove: COMMUNITY_REPLIES_TO_APPROVE,
      },
    };
  }

  async getOverview(lang = null) {
    return { prompts: await this.getPrompts(lang), ...(await this.getMe()), leaderboard: await this.getLeaderboard() };
  }

  async getLeaderboard() {
    const u = await this.user();
    const approved = await this.db.prepare("SELECT COUNT(*) AS c FROM submissions WHERE status = 'approved'").first();
    const mine = {
      name: 'You', totalEarnedPoints: u.total_earned_points,
      totalEarnedInr: pointsToInr(u.total_earned_points), opinions: approved?.c || 0, isYou: true,
    };
    const everyone = [
      ...LEADERBOARD_SEED.map((x) => ({ ...x, totalEarnedInr: pointsToInr(x.totalEarnedPoints), isYou: false })),
      mine,
    ].sort((a, b) => b.totalEarnedPoints - a.totalEarnedPoints);
    return everyone.map((x, i) => ({ ...x, rank: i + 1 }));
  }

  async submitOpinion({ promptId, text } = {}) {
    const db = this.db, now = Date.now(), nowIso = iso(now);
    return db.batch ? this._submitOpinion({ promptId, text, now, nowIso }) : null;
  }

  async _submitOpinion({ promptId, text, now, nowIso }) {
    const db = this.db;
    const p = await db.prepare('SELECT * FROM prompts WHERE id = ?').bind(String(promptId || '')).first();
    if (!p) throw fail('Opinion prompt not found.', 404);
    const prompt = this.promptFromDb(p);
    if (prompt.status !== 'active') throw fail('This paid opinion is closed.', 400);
    if (Date.parse(prompt.expiresAt) < now) throw fail('This paid opinion has expired.', 400);
    if (prompt.totalSpots - prompt.claimedSpots <= 0) throw fail('All spots for this opinion are claimed.', 400);

    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    const words = clean ? clean.split(/\s+/).filter(Boolean).length : 0;
    if (clean.length < MIN_CHARS || words < MIN_WORDS) {
      throw fail(`Your opinion is too short. Please write at least ${MIN_WORDS} words (${MIN_CHARS}+ characters) — thoughtful opinions earn faster.`, 400);
    }
    if (clean.length > MAX_CHARS) throw fail(`Please keep your opinion under ${MAX_CHARS} characters.`, 400);

    const { results: mine } = await db.prepare('SELECT * FROM submissions ORDER BY created_at DESC').all();
    if ((mine || []).some((s) => s.prompt_id === prompt.id && s.status !== 'rejected')) {
      throw fail('You have already submitted an opinion for this story.', 400);
    }
    const todayKey = dayKey(now);
    if ((mine || []).filter((s) => String(s.created_at).slice(0, 10) === todayKey).length >= DAILY_SUBMISSION_LIMIT) {
      throw fail(`Daily limit reached (${DAILY_SUBMISSION_LIMIT} opinions/day). Come back tomorrow to keep earning.`, 400);
    }
    const myWords = wordSet(clean);
    for (const prev of mine || []) {
      if (jaccard(myWords, wordSet(prev.text)) > 0.85) {
        throw fail('This looks too similar to an opinion you already submitted. Please write a fresh, original take.', 400);
      }
    }
    const quality = scoreOpinion(clean);
    const submission = {
      id: `sub-${hashString(clean + String(now)).toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
      promptId: prompt.id, articleId: prompt.articleId, articleTitle: prompt.title,
      category: prompt.category, text: clean, words, chars: clean.length,
      qualityScore: quality.score, quality, status: 'pending',
      rewardPoints: prompt.rewardPoints, rewardEarned: 0, reviewNote: null,
      createdAt: nowIso, reviewedAt: null,
    };
    await db.prepare(
      `INSERT INTO submissions (id,prompt_id,article_id,article_title,category,text,words,chars,quality_score,quality_json,status,reward_points,reward_earned,review_note,created_at,reviewed_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,NULL,?,NULL)`
    ).bind(submission.id, submission.promptId, submission.articleId, submission.articleTitle,
      submission.category, submission.text, submission.words, submission.chars,
      submission.qualityScore, JSON.stringify(quality), submission.status,
      submission.rewardPoints, submission.createdAt).run();
    return submission;
  }

  async reviewSubmission(id, { action, reason } = {}) {
    const db = this.db, nowIso = iso(Date.now());
    const s = await db.prepare('SELECT * FROM submissions WHERE id = ?').bind(String(id || '')).first();
    if (!s) throw fail('Opinion not found.', 404);
    if (s.status !== 'pending') throw fail('This opinion has already been reviewed.', 409);
    const prompt = await db.prepare('SELECT * FROM prompts WHERE id = ?').bind(s.prompt_id).first();
    const u = await this.user();

    let credited = 0, reviewNote = null, status = null;
    const stmts = [];
    if (action === 'approve') {
      if (prompt && prompt.total_spots - prompt.claimed_spots <= 0) throw fail('No spots left on this prompt.', 400);
      const room = Math.max(0, MAX_WALLET_POINTS - u.balance_points);
      credited = Math.min(s.reward_points, room);
      status = 'approved';
      reviewNote = credited < s.reward_points
        ? `Approved, but the wallet cap (₹${pointsToInr(MAX_WALLET_POINTS)}) left room for only ₹${pointsToInr(credited)}.`
        : (reason || 'Approved — thank you for your opinion!');
      stmts.push(db.prepare('UPDATE users SET balance_points = balance_points + ?, total_earned_points = total_earned_points + ? WHERE id = ?').bind(credited, credited, 'you'));
      if (prompt) {
        const nextSpots = prompt.claimed_spots + 1;
        stmts.push(db.prepare('UPDATE prompts SET claimed_spots = ?, status = ? WHERE id = ?')
          .bind(nextSpots, nextSpots >= prompt.total_spots ? 'closed' : 'active', prompt.id));
      }
    } else if (action === 'reject') {
      status = 'rejected';
      reviewNote = reason || 'Rejected — it did not meet our quality guidelines. Try adding more detail.';
    } else throw fail('Action must be "approve" or "reject".', 400);

    stmts.push(db.prepare('UPDATE submissions SET status = ?, reward_earned = ?, reviewed_at = ?, review_note = ? WHERE id = ?')
      .bind(status, credited, nowIso, reviewNote, s.id));
    await db.batch(stmts);

    const submission = { ...this.submissionFromDb(s), status, rewardEarned: credited, reviewedAt: nowIso, reviewNote };
    try {
      await this.notifications.handleOpinionEvent({
        type: action === 'approve' ? 'earning_approved' : 'earning_rejected',
        submission, points: submission.rewardEarned || 0,
      });
    } catch { /* notifications must never break earning flow */ }
    return submission;
  }

  async communitySummary(submissionId) {
    const likesRow = await this.db.prepare('SELECT COUNT(*) AS c FROM opinion_likes WHERE submission_id = ?').bind(submissionId).first();
    const { results: replies } = await dbAll(this.db, 'SELECT viewer FROM opinion_replies WHERE submission_id = ?', [submissionId]);
    const likes = likesRow?.c || 0;
    const replyReaders = new Set((replies || []).map((r) => r.viewer || 'anon')).size;
    return {
      likes, replies: (replies || []).length, replyReaders,
      likesNeeded: Math.max(0, COMMUNITY_LIKES_TO_APPROVE - likes),
      repliesNeeded: Math.max(0, COMMUNITY_REPLIES_TO_APPROVE - replyReaders),
    };
  }

  async maybeCommunityApprove(sub) {
    if (sub.status !== 'pending') return false;
    const c = await this.communitySummary(sub.id);
    if (c.likesNeeded > 0 || c.repliesNeeded > 0) return false;
    try {
      await this.reviewSubmission(sub.id, {
        action: 'approve', reason: `Approved by the community (${c.likes} likes, ${c.replies} replies).`,
      });
      return true;
    } catch { return false; }
  }

  async findSubmission(id) {
    const s = await this.db.prepare('SELECT * FROM submissions WHERE id = ?').bind(String(id || '')).first();
    if (!s) throw fail('Opinion not found.', 404);
    return this.submissionFromDb(s);
  }

  async likeOpinion(id, viewer) {
    const sub = await this.findSubmission(id);
    if (sub.status === 'rejected') throw fail('This opinion is closed.', 409);
    const v = String(viewer || '').trim().slice(0, 80);
    if (v.length < 2) throw fail('A viewer id is required to like.', 400);
    const existing = await this.db.prepare('SELECT 1 FROM opinion_likes WHERE submission_id = ? AND viewer = ?').bind(sub.id, v).first();
    const liked = !existing;
    if (liked) await this.db.prepare('INSERT INTO opinion_likes (submission_id,viewer) VALUES (?,?)').bind(sub.id, v).run();
    else await this.db.prepare('DELETE FROM opinion_likes WHERE submission_id = ? AND viewer = ?').bind(sub.id, v).run();
    const fresh = await this.findSubmission(sub.id);
    await this.maybeCommunityApprove(fresh);
    const updated = await this.findSubmission(sub.id);
    return { id: updated.id, liked, status: updated.status, rewardEarned: updated.rewardEarned || 0,
      ...(await this.communitySummary(updated.id)) };
  }

  async replyToOpinion(id, { viewer, text } = {}) {
    const sub = await this.findSubmission(id);
    if (sub.status === 'rejected') throw fail('This opinion is closed.', 409);
    const clean = String(text || '').trim().slice(0, MAX_REPLY_CHARS);
    if (clean.length < 2) throw fail('Write a reply first.', 400);
    const cBefore = await this.communitySummary(sub.id);
    if (cBefore.replies >= MAX_REPLIES_PER_OPINION) throw fail('This opinion has enough replies already.', 409);
    const v = String(viewer || 'anon').trim().slice(0, 80) || 'anon';
    const now = Date.now();
    const reply = { id: `rep-${hashString(clean + v + String(now)).toString(36)}`, viewer: v, text: clean, createdAt: iso(now) };
    await this.db.prepare('INSERT INTO opinion_replies (id,submission_id,viewer,text,created_at) VALUES (?,?,?,?,?)')
      .bind(reply.id, sub.id, reply.viewer, reply.text, reply.createdAt).run();
    await this.maybeCommunityApprove(sub);
    const updated = await this.findSubmission(sub.id);
    return { id: updated.id, reply, status: updated.status, rewardEarned: updated.rewardEarned || 0,
      ...(await this.communitySummary(updated.id)) };
  }

  async getCommunityOpinions({ limit = 30 } = {}) {
    const max = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const { results: subs } = await dbAll(this.db, "SELECT * FROM submissions WHERE status != 'rejected' ORDER BY created_at DESC LIMIT ?", [max]);
    const out = [];
    for (const s of subs || []) {
      const { results: replies } = await dbAll(this.db, 'SELECT * FROM opinion_replies WHERE submission_id = ? ORDER BY created_at DESC LIMIT 5', [s.id]);
      out.push({
        id: s.id, promptId: s.prompt_id, articleId: s.article_id, articleTitle: s.article_title,
        category: s.category, text: s.text, words: s.words, status: s.status,
        rewardPoints: s.reward_points, rewardEarned: s.reward_earned,
        rewardInr: pointsToInr(s.reward_points || 0), earnedInr: pointsToInr(s.reward_earned || 0),
        createdAt: s.created_at, reviewedAt: s.reviewed_at, reviewNote: s.review_note,
        ...(await this.communitySummary(s.id)),
        recentReplies: (replies || []).reverse().map((r) => ({ id: r.id, viewer: r.viewer, text: r.text, createdAt: r.created_at })),
      });
    }
    return out;
  }

  getCommunityRules() {
    return {
      likesToApprove: COMMUNITY_LIKES_TO_APPROVE, repliesToApprove: COMMUNITY_REPLIES_TO_APPROVE,
      maxReplyChars: MAX_REPLY_CHARS, maxWalletPoints: MAX_WALLET_POINTS,
      maxWalletInr: pointsToInr(MAX_WALLET_POINTS),
    };
  }

  async requestPayout({ amountPoints, method, destination } = {}) {
    const db = this.db;
    const amount = Number(amountPoints);
    if (!Number.isFinite(amount) || !Number.isInteger(amount)) throw fail('Enter a valid points amount.', 400);
    if (amount < MIN_PAYOUT_POINTS) throw fail(`Minimum withdrawal is ${MIN_PAYOUT_POINTS} points (₹${pointsToInr(MIN_PAYOUT_POINTS).toFixed(2)}). Keep earning!`, 400);
    const u = await this.user();
    if (amount > u.balance_points) throw fail('Insufficient balance for this withdrawal.', 400);
    if (!['upi', 'bank'].includes(method)) throw fail('Choose a payout method: UPI or bank transfer.', 400);
    const dest = String(destination || '').trim();
    if (method === 'upi' && !/^[\w.\-]{2,}@[a-zA-Z][a-zA-Z0-9]{1,}$/.test(dest)) throw fail('Enter a valid UPI ID (e.g. name@okhdfcbank).', 400);
    if (method === 'bank' && !/^\d{8,18}$/.test(dest.replace(/[\s-]/g, ''))) throw fail('Enter a valid bank account number (8–18 digits).', 400);
    const now = Date.now();
    const payout = {
      id: `pay-${hashString(dest + String(now) + amount).toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
      amountPoints: amount, amountInr: pointsToInr(amount), method,
      destination: maskDestination(method, dest), status: 'processing',
      eta: '2–3 business days', createdAt: iso(now),
    };
    await db.batch([
      db.prepare('UPDATE users SET balance_points = balance_points - ? WHERE id = ?').bind(amount, 'you'),
      db.prepare('INSERT INTO opinion_payouts (id,amount_points,amount_inr,method,destination,status,eta,created_at) VALUES (?,?,?,?,?,?,?,?)')
        .bind(payout.id, payout.amountPoints, payout.amountInr, payout.method, payout.destination, payout.status, payout.eta, payout.createdAt),
    ]);
    try { await this.notifications.handleOpinionEvent({ type: 'payout_requested', payout }); } catch { /* ignore */ }
    return payout;
  }
}

async function dbAll(db, sql, params = []) {
  return db.prepare(sql).bind(...params).all();
}
