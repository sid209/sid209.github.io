'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Paid Opinions service.
 *
 * Readers earn points for writing a genuine opinion on a news story.
 * 10 points = ₹1. Approved opinions credit the wallet; points can be
 * withdrawn (demo payout requests — in production these would be sent
 * to a payment provider such as Razorpay/UPI after KYC).
 *
 * Anti-gaming: minimum length, per-prompt uniqueness, duplicate-text
 * detection, daily submission cap, and a quality score per opinion.
 */

const POINTS_PER_RUPEE = 10;
const MIN_PAYOUT_POINTS = 5000; // ₹500
const MAX_WALLET_POINTS = 4860; // ₹486 hard cap on the reader wallet
const COMMUNITY_LIKES_TO_APPROVE = 5;
const COMMUNITY_REPLIES_TO_APPROVE = 2; // distinct readers replying
const MAX_REPLY_CHARS = 300;
const MAX_REPLIES_PER_OPINION = 50;
const DAILY_SUBMISSION_LIMIT = 10;
const MIN_WORDS = 15;
const MIN_CHARS = 80;
const MAX_CHARS = 1500;
const PROMPT_TTL_MS = 48 * 60 * 60 * 1000;
const MAX_ACTIVE_PROMPTS = 14;

const REWARD_BY_CATEGORY = {
  India: 50,
  Politics: 60,
  World: 45,
  Business: 55,
  Technology: 50,
  Entertainment: 35,
  Sports: 40,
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

function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wordSet(text) {
  return new Set(normalizeText(text).split(' ').filter(Boolean));
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  const union = a.size + b.size - inter;
  return union ? inter / union : 0;
}

/** Rough quality score 0–100 used to guide reviewers (and shown to the writer). */
function scoreOpinion(text) {
  const clean = String(text || '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const sentences = clean.split(/[.!?]+/).filter((s) => s.trim().length > 3).length;
  const uniqueRatio = wordCount ? new Set(words.map((w) => w.toLowerCase())).size / wordCount : 0;
  const capsRatio = clean.length ? (clean.match(/[A-Z]/g) || []).length / clean.length : 0;
  const linkCount = (clean.match(/https?:\/\/|www\./gi) || []).length;

  let score = 0;
  score += Math.min(wordCount / 60, 1) * 50; // up to 50 pts for length (~60 words ideal)
  score += Math.min(sentences / 4, 1) * 25; // up to 25 pts for structure
  score += uniqueRatio * 25; // vocabulary variety
  if (capsRatio > 0.4) score -= 20; // shouting
  score -= linkCount * 10; // links look like spam
  if (/(.)\1{4,}/.test(clean)) score -= 10; // repeated characters spam

  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    wordCount,
    sentenceCount: sentences,
    uniqueRatio: Math.round(uniqueRatio * 100) / 100,
  };
}

function maskDestination(method, destination) {
  const dest = String(destination || '').trim();
  if (method === 'upi') {
    const [user, bank] = dest.split('@');
    const visible = (user || '').slice(0, 2);
    return `${visible}***@${bank || ''}`;
  }
  const digits = dest.replace(/\D/g, '');
  return `••••${digits.slice(-4)}`;
}

const DEFAULT_STORE = () => ({
  user: {
    id: 'you',
    name: 'Guest Reader',
    balancePoints: 0,
    totalEarnedPoints: 0,
    submissions: [],
    payouts: [],
  },
  prompts: [],
});

class OpinionService {
  constructor(opts = {}) {
    this.dataPath =
      opts.dataPath ||
      process.env.OPINIONS_DATA_PATH ||
      path.join(__dirname, 'data', 'opinions.json');
    this.now = opts.now || (() => Date.now());
    /** Optional callback(event) — wired by the server to create notifications. */
    this.onEvent = null;
    this.store = this.load();
  }

  load() {
    try {
      const raw = fs.readFileSync(this.dataPath, 'utf8');
      const parsed = JSON.parse(raw);
      const base = DEFAULT_STORE();
      const user = { ...base.user, ...(parsed.user || {}) };
      // Older stores predate community reactions.
      user.submissions = (user.submissions || []).map((s) => ({
        ...s,
        likes: Array.isArray(s.likes) ? s.likes : [],
        replies: Array.isArray(s.replies) ? s.replies : [],
      }));
      return {
        user,
        prompts: Array.isArray(parsed.prompts) ? parsed.prompts : [],
      };
    } catch {
      return DEFAULT_STORE();
    }
  }

  save() {
    const dir = path.dirname(this.dataPath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.dataPath}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(this.store, null, 2), 'utf8');
    fs.renameSync(tmp, this.dataPath);
  }

  reset() {
    this.store = DEFAULT_STORE();
    try { fs.unlinkSync(this.dataPath); } catch { /* not necessary */ }
    this.save();
  }

  pointsToInr(points) {
    return Math.round((points / POINTS_PER_RUPEE) * 100) / 100;
  }

  /* ---------------- prompts ---------------- */

  ensurePrompts(articles = []) {
    const nowMs = this.now();
    let changed = false;

    // Expire old prompts
    for (const p of this.store.prompts) {
      if (p.status === 'active' && new Date(p.expiresAt).getTime() < nowMs) {
        p.status = 'closed';
        changed = true;
      }
    }

    const knownArticleIds = new Set(this.store.prompts.map((p) => p.articleId));
    let activeCount = this.store.prompts.filter((p) => p.status === 'active').length;
    // Per-language caps so English prompts never crowd out other languages.
    const activeByLang = {};
    for (const p of this.store.prompts) {
      if (p.status !== 'active') continue;
      const l = p.lang || 'en';
      activeByLang[l] = (activeByLang[l] || 0) + 1;
    }
    const capForLang = (lang) => (lang === 'en' ? 8 : 2);

    if (activeCount < MAX_ACTIVE_PROMPTS && articles.length) {
      // Prefer category diversity: first unseen category first, then fill.
      const candidates = [];
      const seenCats = new Set();
      for (const a of articles) {
        if (knownArticleIds.has(a.id)) continue;
        if (!seenCats.has(a.category)) { candidates.push(a); seenCats.add(a.category); }
      }
      for (const a of articles) {
        if (knownArticleIds.has(a.id)) continue;
        if (!candidates.includes(a)) candidates.push(a);
      }

      for (const article of candidates) {
        if (activeCount >= MAX_ACTIVE_PROMPTS) break;
        const articleLang = article.lang || 'en';
        if ((activeByLang[articleLang] || 0) >= capForLang(articleLang)) continue;
        const rewardPoints = REWARD_BY_CATEGORY[article.category] || 40;
        const h = hashString(article.id + article.url);
        const totalSpots = 15 + (h % 46); // 15–60 spots
        // Simulate community readers who already claimed some spots.
        const claimedSpots = Math.floor((h % 40) / 100 * totalSpots);
        const prompt = {
          id: `op-${h.toString(36)}`,
          articleId: article.id,
          title: article.title,
          short: article.short || '',
          url: article.url,
          image: article.image || null,
          category: article.category || 'World',
          source: article.source || '',
          lang: article.lang || 'en',
          question:
            QUESTION_BY_CATEGORY[article.category] ||
            'What is your take on this story? Who is affected, and why does it matter?',
          rewardPoints,
          totalSpots,
          claimedSpots,
          status: 'active',
          createdAt: new Date(nowMs).toISOString(),
          expiresAt: new Date(nowMs + PROMPT_TTL_MS).toISOString(),
        };
        this.store.prompts.unshift(prompt);
        knownArticleIds.add(article.id);
        activeCount++;
        activeByLang[articleLang] = (activeByLang[articleLang] || 0) + 1;
        changed = true;
      }
    }

    if (changed) this.save();
    return this.getPrompts();
  }

  decoratePrompt(prompt) {
    const mySubmission = [...this.store.user.submissions]
      .reverse()
      .find((s) => s.promptId === prompt.id);
    const myActiveSubmission =
      mySubmission && mySubmission.status !== 'rejected' ? mySubmission : null;
    const spotsLeft = Math.max(0, prompt.totalSpots - prompt.claimedSpots);
    return {
      ...prompt,
      lang: prompt.lang === 'hi' ? 'hi' : 'en',
      spotsLeft,
      progressPct: prompt.totalSpots ? Math.round((prompt.claimedSpots / prompt.totalSpots) * 100) : 0,
      rewardInr: this.pointsToInr(prompt.rewardPoints),
      submitted: Boolean(myActiveSubmission),
      mySubmissionStatus: myActiveSubmission ? myActiveSubmission.status : null,
      isFull: spotsLeft <= 0,
      isExpired: new Date(prompt.expiresAt).getTime() < this.now(),
    };
  }

  getPrompts(lang = null) {
    return this.store.prompts
      .filter((p) => p.status === 'active')
      .filter((p) => !lang || (p.lang || 'en') === lang)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map((p) => this.decoratePrompt(p));
  }

  /* ---------------- wallet & history ---------------- */

  walletSummary() {
    const user = this.store.user;
    const pendingPoints = user.submissions
      .filter((s) => s.status === 'pending')
      .reduce((sum, s) => sum + (s.rewardPoints || 0), 0);
    const withdrawnPoints = user.payouts.reduce((sum, p) => sum + (p.amountPoints || 0), 0);
    return {
      name: user.name,
      availablePoints: user.balancePoints,
      availableInr: this.pointsToInr(user.balancePoints),
      pendingPoints,
      pendingInr: this.pointsToInr(pendingPoints),
      totalEarnedPoints: user.totalEarnedPoints,
      totalEarnedInr: this.pointsToInr(user.totalEarnedPoints),
      withdrawnPoints,
      withdrawnInr: this.pointsToInr(withdrawnPoints),
      pointsPerRupee: POINTS_PER_RUPEE,
      minPayoutPoints: MIN_PAYOUT_POINTS,
      minPayoutInr: this.pointsToInr(MIN_PAYOUT_POINTS),
      maxWalletPoints: MAX_WALLET_POINTS,
      maxWalletInr: this.pointsToInr(MAX_WALLET_POINTS),
    };
  }

  getMe() {
    const user = this.store.user;
    const todayKey = new Date(this.now()).toISOString().slice(0, 10);
    const todayCount = user.submissions.filter(
      (s) => String(s.createdAt || '').slice(0, 10) === todayKey
    ).length;
    return {
      wallet: this.walletSummary(),
      submissions: [...user.submissions]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map((s) => ({
          ...s,
          rewardInr: this.pointsToInr(s.rewardPoints || 0),
          earnedInr: this.pointsToInr(s.rewardEarned || 0),
        })),
      payouts: [...user.payouts]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map((p) => ({ ...p, amountInr: this.pointsToInr(p.amountPoints || 0) })),
      stats: {
        approvedCount: user.submissions.filter((s) => s.status === 'approved').length,
        pendingCount: user.submissions.filter((s) => s.status === 'pending').length,
        rejectedCount: user.submissions.filter((s) => s.status === 'rejected').length,
        todayCount,
        dailyLimit: DAILY_SUBMISSION_LIMIT,
        dailyRemaining: Math.max(0, DAILY_SUBMISSION_LIMIT - todayCount),
      },
      rules: {
        minWords: MIN_WORDS,
        minChars: MIN_CHARS,
        maxChars: MAX_CHARS,
        pointsPerRupee: POINTS_PER_RUPEE,
        minPayoutPoints: MIN_PAYOUT_POINTS,
        maxWalletPoints: MAX_WALLET_POINTS,
        communityLikesToApprove: COMMUNITY_LIKES_TO_APPROVE,
        communityRepliesToApprove: COMMUNITY_REPLIES_TO_APPROVE,
      },
    };
  }

  getOverview(lang = null) {
    return {
      prompts: this.getPrompts(lang),
      ...this.getMe(),
      leaderboard: this.getLeaderboard(),
    };
  }

  getLeaderboard() {
    const user = this.store.user;
    const mine = {
      name: 'You',
      totalEarnedPoints: user.totalEarnedPoints,
      totalEarnedInr: this.pointsToInr(user.totalEarnedPoints),
      opinions: user.submissions.filter((s) => s.status === 'approved').length,
      isYou: true,
    };
    const everyone = [
      ...LEADERBOARD_SEED.map((u) => ({
        ...u,
        totalEarnedInr: this.pointsToInr(u.totalEarnedPoints),
        isYou: false,
      })),
      mine,
    ].sort((a, b) => b.totalEarnedPoints - a.totalEarnedPoints);
    return everyone.map((u, i) => ({ ...u, rank: i + 1 }));
  }

  /* ---------------- submissions ---------------- */

  submitOpinion({ promptId, text } = {}) {
    const prompt = this.store.prompts.find((p) => p.id === promptId);
    if (!prompt) throw fail('Opinion prompt not found.', 404);
    if (prompt.status !== 'active') throw fail('This paid opinion is closed.', 400);
    if (new Date(prompt.expiresAt).getTime() < this.now()) throw fail('This paid opinion has expired.', 400);

    const spotsLeft = prompt.totalSpots - prompt.claimedSpots;
    if (spotsLeft <= 0) throw fail('All spots for this opinion are claimed.', 400);

    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    const words = clean ? clean.split(/\s+/).filter(Boolean).length : 0;

    if (clean.length < MIN_CHARS || words < MIN_WORDS) {
      throw fail(
        `Your opinion is too short. Please write at least ${MIN_WORDS} words (${MIN_CHARS}+ characters) — thoughtful opinions earn faster.`,
        400
      );
    }
    if (clean.length > MAX_CHARS) {
      throw fail(`Please keep your opinion under ${MAX_CHARS} characters.`, 400);
    }

    const user = this.store.user;

    const already = user.submissions.find(
      (s) => s.promptId === prompt.id && s.status !== 'rejected'
    );
    if (already) throw fail('You have already submitted an opinion for this story.', 400);

    const todayKey = new Date(this.now()).toISOString().slice(0, 10);
    const todayCount = user.submissions.filter(
      (s) => String(s.createdAt || '').slice(0, 10) === todayKey
    ).length;
    if (todayCount >= DAILY_SUBMISSION_LIMIT) {
      throw fail(`Daily limit reached (${DAILY_SUBMISSION_LIMIT} opinions/day). Come back tomorrow to keep earning.`, 400);
    }

    // Duplicate / copy-paste detection against the reader's own past opinions
    const myWords = wordSet(clean);
    for (const prev of user.submissions) {
      if (jaccard(myWords, wordSet(prev.text)) > 0.85) {
        throw fail('This looks too similar to an opinion you already submitted. Please write a fresh, original take.', 400);
      }
    }

    const quality = scoreOpinion(clean);
    const submission = {
      id: `sub-${hashString(clean + String(this.now())).toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
      promptId: prompt.id,
      articleId: prompt.articleId,
      articleTitle: prompt.title,
      category: prompt.category,
      text: clean,
      words,
      chars: clean.length,
      qualityScore: quality.score,
      quality: quality,
      status: 'pending',
      rewardPoints: prompt.rewardPoints,
      rewardEarned: 0,
      reviewNote: null,
      createdAt: new Date(this.now()).toISOString(),
      reviewedAt: null,
      likes: [],
      replies: [],
    };
    user.submissions.push(submission);
    this.save();
    return submission;
  }

  reviewSubmission(id, { action, reason } = {}) {
    const user = this.store.user;
    const submission = user.submissions.find((s) => s.id === id);
    if (!submission) throw fail('Opinion not found.', 404);
    if (submission.status !== 'pending') throw fail('This opinion has already been reviewed.', 409);

    const prompt = this.store.prompts.find((p) => p.id === submission.promptId);
    const nowIso = new Date(this.now()).toISOString();

    if (action === 'approve') {
      if (prompt && prompt.totalSpots - prompt.claimedSpots <= 0) {
        throw fail('No spots left on this prompt.', 400);
      }
      // The wallet can never go above the cap (₹486).
      const room = Math.max(0, MAX_WALLET_POINTS - user.balancePoints);
      const credited = Math.min(submission.rewardPoints, room);
      submission.status = 'approved';
      submission.rewardEarned = credited;
      submission.reviewedAt = nowIso;
      submission.reviewNote = credited < submission.rewardPoints
        ? `Approved, but the wallet cap (₹${this.pointsToInr(MAX_WALLET_POINTS)}) left room for only ₹${this.pointsToInr(credited)}.`
        : (reason || 'Approved — thank you for your opinion!');
      user.balancePoints += credited;
      user.totalEarnedPoints += credited;
      if (prompt) {
        prompt.claimedSpots += 1;
        if (prompt.claimedSpots >= prompt.totalSpots) prompt.status = 'closed';
      }
    } else if (action === 'reject') {
      submission.status = 'rejected';
      submission.rewardEarned = 0;
      submission.reviewedAt = nowIso;
      submission.reviewNote = reason || 'Rejected — it did not meet our quality guidelines. Try adding more detail.';
    } else {
      throw fail('Action must be "approve" or "reject".', 400);
    }

    this.save();
    if (this.onEvent) {
      try {
        this.onEvent({
          type: action === 'approve' ? 'earning_approved' : 'earning_rejected',
          submission: { ...submission },
          points: submission.rewardEarned || 0,
        });
      } catch { /* notifications must never break earning flow */ }
    }
    return submission;
  }

  /* ---------------- community reactions ---------------- */

  findSubmission(id) {
    const sub = this.store.user.submissions.find((s) => s.id === id);
    if (!sub) throw fail('Opinion not found.', 404);
    return sub;
  }

  communitySummary(sub) {
    const likes = (sub.likes || []).length;
    const replyReaders = new Set((sub.replies || []).map((r) => r.viewer || 'anon')).size;
    return {
      likes,
      replies: (sub.replies || []).length,
      replyReaders,
      likesNeeded: Math.max(0, COMMUNITY_LIKES_TO_APPROVE - likes),
      repliesNeeded: Math.max(0, COMMUNITY_REPLIES_TO_APPROVE - replyReaders),
    };
  }

  /** Readers decide: enough likes + distinct repliers auto-approve the opinion. */
  maybeCommunityApprove(sub) {
    if (sub.status !== 'pending') return false;
    const c = this.communitySummary(sub);
    if (c.likesNeeded > 0 || c.repliesNeeded > 0) return false;
    try {
      this.reviewSubmission(sub.id, {
        action: 'approve',
        reason: `Approved by the community (${c.likes} likes, ${c.replies} replies).`,
      });
      return true;
    } catch {
      return false; // e.g. no spots left or wallet cap reached
    }
  }

  likeOpinion(id, viewer) {
    const sub = this.findSubmission(id);
    if (sub.status === 'rejected') throw fail('This opinion is closed.', 409);
    const v = String(viewer || '').trim().slice(0, 80);
    if (v.length < 2) throw fail('A viewer id is required to like.', 400);
    sub.likes = Array.isArray(sub.likes) ? sub.likes : [];
    const idx = sub.likes.indexOf(v);
    if (idx >= 0) sub.likes.splice(idx, 1);
    else sub.likes.push(v);
    this.save();
    this.maybeCommunityApprove(sub);
    return { id: sub.id, liked: idx < 0, status: sub.status, rewardEarned: sub.rewardEarned || 0, ...this.communitySummary(sub) };
  }

  replyToOpinion(id, { viewer, text } = {}) {
    const sub = this.findSubmission(id);
    if (sub.status === 'rejected') throw fail('This opinion is closed.', 409);
    const clean = String(text || '').trim().slice(0, MAX_REPLY_CHARS);
    if (clean.length < 2) throw fail('Write a reply first.', 400);
    sub.replies = Array.isArray(sub.replies) ? sub.replies : [];
    if (sub.replies.length >= MAX_REPLIES_PER_OPINION) throw fail('This opinion has enough replies already.', 409);
    const v = String(viewer || 'anon').trim().slice(0, 80) || 'anon';
    const reply = {
      id: `rep-${hashString(clean + v + String(this.now())).toString(36)}`,
      viewer: v,
      text: clean,
      createdAt: new Date(this.now()).toISOString(),
    };
    sub.replies.push(reply);
    this.save();
    this.maybeCommunityApprove(sub);
    return { id: sub.id, reply, status: sub.status, rewardEarned: sub.rewardEarned || 0, ...this.communitySummary(sub) };
  }

  getCommunityOpinions({ limit = 30 } = {}) {
    const max = Math.min(Math.max(Number(limit) || 30, 1), 100);
    return [...this.store.user.submissions]
      .filter((s) => s.status !== 'rejected')
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, max)
      .map((s) => ({
        id: s.id,
        promptId: s.promptId,
        articleId: s.articleId,
        articleTitle: s.articleTitle,
        category: s.category,
        text: s.text,
        words: s.words,
        status: s.status,
        rewardPoints: s.rewardPoints,
        rewardEarned: s.rewardEarned,
        rewardInr: this.pointsToInr(s.rewardPoints || 0),
        earnedInr: this.pointsToInr(s.rewardEarned || 0),
        createdAt: s.createdAt,
        reviewedAt: s.reviewedAt,
        reviewNote: s.reviewNote,
        ...this.communitySummary(s),
        recentReplies: (s.replies || []).slice(-5),
      }));
  }

  getCommunityRules() {
    return {
      likesToApprove: COMMUNITY_LIKES_TO_APPROVE,
      repliesToApprove: COMMUNITY_REPLIES_TO_APPROVE,
      maxReplyChars: MAX_REPLY_CHARS,
      maxWalletPoints: MAX_WALLET_POINTS,
      maxWalletInr: this.pointsToInr(MAX_WALLET_POINTS),
    };
  }

  /* ---------------- payouts ---------------- */

  requestPayout({ amountPoints, method, destination } = {}) {
    const user = this.store.user;
    const amount = Number(amountPoints);
    if (!Number.isFinite(amount) || !Number.isInteger(amount)) {
      throw fail('Enter a valid points amount.', 400);
    }
    if (amount < MIN_PAYOUT_POINTS) {
      throw fail(
        `Minimum withdrawal is ${MIN_PAYOUT_POINTS} points (₹${this.pointsToInr(MIN_PAYOUT_POINTS).toFixed(2)}). Keep earning!`,
        400
      );
    }
    if (amount > user.balancePoints) {
      throw fail('Insufficient balance for this withdrawal.', 400);
    }
    if (!['upi', 'bank'].includes(method)) {
      throw fail('Choose a payout method: UPI or bank transfer.', 400);
    }
    const dest = String(destination || '').trim();
    if (method === 'upi' && !/^[\w.\-]{2,}@[a-zA-Z][a-zA-Z0-9]{1,}$/.test(dest)) {
      throw fail('Enter a valid UPI ID (e.g. name@okhdfcbank).', 400);
    }
    if (method === 'bank') {
      const digits = dest.replace(/[\s-]/g, '');
      if (!/^\d{8,18}$/.test(digits)) {
        throw fail('Enter a valid bank account number (8–18 digits).', 400);
      }
    }

    const payout = {
      id: `pay-${hashString(dest + String(this.now()) + amount).toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
      amountPoints: amount,
      amountInr: this.pointsToInr(amount),
      method,
      destination: maskDestination(method, dest),
      status: 'processing',
      eta: '2–3 business days',
      createdAt: new Date(this.now()).toISOString(),
    };
    user.balancePoints -= amount;
    user.payouts.push(payout);
    this.save();
    if (this.onEvent) {
      try {
        this.onEvent({ type: 'payout_requested', payout: { ...payout } });
      } catch { /* notifications must never break payout flow */ }
    }
    return payout;
  }
}

module.exports = OpinionService;
module.exports.POINTS_PER_RUPEE = POINTS_PER_RUPEE;
module.exports.MIN_PAYOUT_POINTS = MIN_PAYOUT_POINTS;
module.exports.MAX_WALLET_POINTS = MAX_WALLET_POINTS;
module.exports.COMMUNITY_LIKES_TO_APPROVE = COMMUNITY_LIKES_TO_APPROVE;
module.exports.COMMUNITY_REPLIES_TO_APPROVE = COMMUNITY_REPLIES_TO_APPROVE;
module.exports.scoreOpinion = scoreOpinion;
