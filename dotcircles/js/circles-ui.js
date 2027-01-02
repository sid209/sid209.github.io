/**
 * Dot Circles — front page UI logic.
 *
 * The layout and visual language come from the reference build
 * (sidebar-free top bar, category tiles, thread rows with karma/revenue
 * badges, activity card, post view). Data is the same local model the rest
 * of the site uses:
 *   - circles-posts.json     seeded/published threads (category → [thread])
 *   - localStorage `my_local_posts`  posts written by this device
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- constants
  const CAT_ORDER = ['general', 'journey', 'tools', 'coupons', 'testers_reviews', 'lounge', 'qa', 'competitions', 'games'];
  const CAT_LABELS = {
    general: 'General', journey: 'Journeys', tools: 'Verified Tools', coupons: 'Coupons & Trials',
    testers_reviews: 'Testers & Reviews', lounge: 'Lounge', qa: 'Q & A', competitions: 'Competitions', games: 'Games'
  };
  const CATEGORY_ICONS = {
    general: 'fa-comments', journey: 'fa-seedling', tools: 'fa-screwdriver-wrench', coupons: 'fa-ticket',
    testers_reviews: 'fa-clipboard-check', lounge: 'fa-mug-hot', qa: 'fa-circle-question',
    competitions: 'fa-trophy', games: 'fa-dice'
  };
  const KARMA_WEIGHTS = { views: 1, likes: 5, replies: 10 };
  // Karma to revenue: 10,000 karma = $10 (karma x 0.001). Matches the
  // category pages and the Android revenue notification.
  const REVENUE_PER_KARMA = 10 / 10000;
  const PAYOUT_TARGET = 80;
  const POSTS_KEY = 'my_local_posts';
  const IDENTITY_KEY = 'dotcircles_identity_name';
  const THEME_KEY = 'dotcircles_theme';
  const READ_KEY = 'dotcircles_read_posts';

  // -------------------------------------------------------------------- state
  let threads = {};              // { category: [thread, ...] }
  let selectedCategory = null;
  let currentPost = null;
  let readPosts = loadJson(READ_KEY, {});

  // ------------------------------------------------------------------- helpers
  function $(id) { return document.getElementById(id); }
  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function saveJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }
  function parseCount(value) {
    if (typeof value === 'number') return value;
    const s = String(value == null ? 0 : value).trim().toLowerCase();
    if (s.endsWith('k')) return parseFloat(s) * 1000;
    if (s.endsWith('m')) return parseFloat(s) * 1000000;
    return parseFloat(s) || 0;
  }
  function formatViews(value) {
    const n = parseCount(value);
    if (n >= 1000) {
      const k = n / 1000;
      return (k >= 10 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, '')) + 'k';
    }
    return Math.round(n).toLocaleString('en-US');
  }
  function formatKarma(amount) {
    if (amount >= 1000) return (amount / 1000).toFixed(1) + 'k';
    return Math.round(amount).toLocaleString('en-US');
  }
  function formatRevenue(amount) {
    if (amount >= 1000) return '$' + (amount / 1000).toFixed(1) + 'k';
    if (amount > 0 && amount < 0.01) return '$' + amount.toFixed(3);
    return '$' + amount.toFixed(2);
  }
  function timeAgo(timestamp) {
    const diff = Date.now() - Number(timestamp || 0);
    if (!isFinite(diff) || diff < 0) return 'just now';
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    if (d > 0) return d + ' day' + (d > 1 ? 's' : '') + ' ago';
    if (h > 0) return h + ' hour' + (h > 1 ? 's' : '') + ' ago';
    if (m > 0) return m + ' minute' + (m > 1 ? 's' : '') + ' ago';
    return 'just now';
  }
  function bodyToHtml(text) {
    return String(text || '')
      .trim()
      .split(/\n{2,}/)
      .map(p => '<p>' + escapeHtml(p).replace(/\n/g, '<br>') + '</p>')
      .join('') || '<p></p>';
  }
  function stripTags(html) {
    return String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function identity() {
    try { return (localStorage.getItem(IDENTITY_KEY) || '').trim(); } catch (e) { return ''; }
  }
  function hasIdentity() { return !!identity(); }
  function authorName() { return identity() || 'guest'; }
  function isMine(thread) {
    const me = identity().toLowerCase();
    return !!me && String(thread.author || '').toLowerCase() === me;
  }
  function calculateKarma(thread) {
    if (thread.status && thread.status !== 'approved') return 0;
    return Math.round(
      parseCount(thread.views) * KARMA_WEIGHTS.views +
      (Number(thread.likes) || 0) * KARMA_WEIGHTS.likes +
      (Number(thread.comments) || 0) * KARMA_WEIGHTS.replies +
      (Number(thread.bonusKarma) || 0)
    );
  }
  function revenueOf(thread) { return calculateKarma(thread) * REVENUE_PER_KARMA; }
  function threadCategory(thread) {
    if (thread.category && CAT_LABELS[thread.category]) return thread.category;
    for (const cat of Object.keys(threads)) {
      if ((threads[cat] || []).some(t => t.id === thread.id)) return cat;
    }
    return 'general';
  }

  // -------------------------------------------------------------------- toast
  let toastTimer = null;
  function showToast(message, isError) {
    const toast = $('toast');
    const text = $('toast-text');
    if (!toast || !text) { return; }
    text.textContent = message;
    const icon = toast.querySelector('i');
    if (icon) {
      icon.className = isError ? 'fas fa-exclamation-circle' : 'fas fa-check-circle';
      icon.style.color = isError ? 'var(--red)' : 'var(--green)';
    }
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
  }

  // ------------------------------------------------------------------- data
  function normalizeThread(raw, cat) {
    const t = Object.assign({}, raw || {});
    t.id = String(t.id || ('t' + Math.random().toString(36).slice(2, 9)));
    t.category = cat;
    t.icon = 'fas ' + (CATEGORY_ICONS[cat] || CATEGORY_ICONS.general);
    t.title = t.title || 'Untitled';
    t.author = t.author || 'member';
    t.views = String(t.views == null ? '0' : t.views);
    t.likes = Number(t.likes) || 0;
    t.comments = Number(t.comments) || 0;
    t.time = t.time || timeAgo(t.createdAt);
    t.lastReply = t.lastReply || t.author;
    t.replies = Array.isArray(t.replies) ? t.replies : [];
    t.body = t.body || '<p></p>';
    return t;
  }

  function mergeThread(cat, thread) {
    const list = threads[cat] || (threads[cat] = []);
    const idx = list.findIndex(t => String(t.id) === String(thread.id));
    if (idx >= 0) {
      // keep live engagement metrics from the published copy
      list[idx] = Object.assign({}, list[idx], thread);
    } else {
      list.push(thread);
    }
  }

  function loadLocalPosts() {
    let posts = loadJson(POSTS_KEY, []);
    if (!Array.isArray(posts)) posts = [];
    posts.forEach(p => {
      const cat = CAT_LABELS[p.category] ? p.category : 'general';
      mergeThread(cat, normalizeThread(p, cat));
    });
  }

  function loadSeeded(callback) {
    fetch('circles-posts.json?t=' + Date.now())
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data && typeof data === 'object') {
          Object.keys(data).forEach(cat => {
            if (cat === 'exportedAt') return;
            const key = CAT_LABELS[cat] ? cat : null;
            if (!key || !Array.isArray(data[cat])) return;
            data[cat].forEach(t => mergeThread(key, normalizeThread(t, key)));
          });
        }
      })
      .catch(() => {})
      .finally(() => { if (callback) callback(); });
  }

  function allThreads() {
    const out = [];
    Object.keys(threads).forEach(cat => (threads[cat] || []).forEach(t => out.push({ thread: t, cat })));
    return out;
  }

  function myThreads() {
    return allThreads().filter(x => isMine(x.thread));
  }

  // ------------------------------------------------------------------ render
  function catClass(cat) {
    // CSS ships classes cat-testers; our ids use testers_reviews
    return cat === 'testers_reviews' ? 'testers' : cat;
  }

  function renderCategoryGrid() {
    const grid = $('category-grid');
    if (!grid) return;
    grid.innerHTML = CAT_ORDER.map(cat => {
      const isGames = cat === 'games';
      const click = isGames ? 'showGamesView()' : `selectCategory('${cat}')`;
      const count = isGames ? '3 games' : (threads[cat] || []).filter(t => t.status !== 'under_review').length + ' posts';
      return `<button class="category-tile cat-${catClass(cat)}${selectedCategory === cat ? ' active' : ''}" onclick="${click}">
        <span class="category-tile-icon"><i class="fas ${CATEGORY_ICONS[cat]}"></i></span>
        <span class="category-tile-name">${CAT_LABELS[cat]}</span>
        <span class="category-tile-count">${count}</span>
      </button>`;
    }).join('');
  }

  function renderThreadRow(thread, cat, showCategory) {
    const pinned = !!thread.pinned;
    const karma = calculateKarma(thread);
    const revenue = revenueOf(thread);
    const mine = isMine(thread);
    const unread = !readPosts[thread.id];
    const catChip = showCategory
      ? `<span class="thread-cat ${catClass(cat)}">${CAT_LABELS[cat] || cat}</span>` : '';
    const del = mine && !pinned
      ? `<button class="thread-delete" onclick="event.stopPropagation(); deletePost('${cat}','${escapeHtml(thread.id)}')" title="Delete post"><i class="fas fa-trash"></i></button>` : '';
    const metrics = pinned
      ? `<span><i class="fas fa-comment"></i> ${thread.comments}</span><span><i class="fas fa-heart"></i> ${thread.likes}</span>`
      : `<span><i class="fas fa-comment"></i> ${thread.comments}</span>
         <span><i class="fas fa-heart"></i> ${thread.likes}</span>
         <span class="earnings-badge" title="Karma from views, likes and replies"><i class="fas fa-star"></i> ${formatKarma(karma)}</span>
         <span class="revenue-badge" title="Revenue earned from this post's karma"><i class="fas fa-dollar-sign"></i> ${formatRevenue(revenue)}</span>`;
    return `<div class="thread-item${pinned ? ' is-pinned' : ''}${unread ? ' is-unread' : ''}" data-thread-id="${escapeHtml(thread.id)}" onclick="openPost('${cat}','${escapeHtml(thread.id)}')">
      <div class="thread-avatar"><i class="fas ${CATEGORY_ICONS[cat] || 'fa-comments'}"></i></div>
      <div class="thread-info">
        <div class="thread-title">
          ${unread ? '<span class="unread-dot" aria-label="New"></span>' : ''}
          <a href="javascript:void(0)">${escapeHtml(thread.title)}</a>
          ${pinned ? '<span class="thread-pin"><i class="fas fa-thumbtack"></i> Pinned</span>' : ''}
        </div>
        <div class="thread-meta">
          ${catChip}
          <span><i class="fas fa-user"></i> ${escapeHtml(thread.author)}</span>
          <span><i class="fas fa-eye"></i> ${formatViews(thread.views)} views</span>
          <span><i class="fas fa-clock"></i> ${escapeHtml(thread.time)}</span>
        </div>
      </div>
      <div class="thread-stats">
        ${metrics}
        ${del}
      </div>
      <div class="last-post"><i class="fas fa-reply"></i> ${escapeHtml(thread.lastReply)}</div>
    </div>`;
  }

  function sortedThreads(cat) {
    const list = (threads[cat] || []).slice();
    return list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  }

  function renderCategoryThreads(cat) {
    const feed = $('category-feed');
    const list = $('category-threads');
    const title = $('category-feed-title');
    if (!feed || !list) return;
    if (!cat) { feed.hidden = true; return; }
    feed.hidden = false;
    if (title) title.textContent = CAT_LABELS[cat] || cat;
    const rows = sortedThreads(cat);
    list.innerHTML = rows.length
      ? rows.map(t => renderThreadRow(t, cat)).join('')
      : '<div class="empty-state">No posts in this circle yet. Be the first to post.</div>';
  }

  function renderActivityCard() {
    const mine = myThreads();
    const posts = mine.length;
    const replies = mine.reduce((sum, x) => sum + (Number(x.thread.comments) || 0), 0);
    const karma = mine.reduce((sum, x) => sum + calculateKarma(x.thread), 0);
    const earned = mine.reduce((sum, x) => sum + revenueOf(x.thread), 0);
    const set = (id, val) => { const el = $(id); if (el) el.textContent = val; };
    set('my-posts', posts);
    set('my-responses', replies);
    set('my-karma', formatKarma(karma));
    set('my-revenue', formatRevenue(earned));
    const fill = $('payout-fill');
    const label = $('payout-text');
    const pct = Math.min(99, (earned / PAYOUT_TARGET) * 100);
    if (fill) fill.style.width = (pct || 0).toFixed(1) + '%';
    if (label) label.textContent = `${formatRevenue(earned)} of $${PAYOUT_TARGET} payout`;

    const card = $('activity-card');
    if (card) {
      const title = card.querySelector('.activity-title');
      const actions = card.querySelector('.activity-actions');
      if (!hasIdentity()) {
        if (title) title.innerHTML = '<i class="fas fa-user-plus"></i> Start earning';
        if (actions) actions.innerHTML = '<button class="activity-cta" onclick="openIdentityPrompt()"><i class="fas fa-user-plus"></i> Set username to post</button>';
      } else {
        if (title) title.innerHTML = '<i class="fas fa-user-astronaut"></i> Your activity';
        if (actions) actions.innerHTML =
          '<button class="activity-cta" onclick="openComposeModal()"><i class="fas fa-pen"></i> New post</button>' +
          '<button class="activity-link" onclick="showMyPosts()">My posts</button>';
      }
    }
  }

  function renderAccountChip() {
    const name = identity();
    const badge = $('user-badge');
    if (badge) {
      badge.innerHTML = `<span class="user-avatar"><i class="fas fa-user"></i></span>
        <span class="user-name">@${escapeHtml(name || 'guest')}</span>`;
    }
  }

  function renderAll() {
    renderCategoryGrid();
    renderActivityCard();
    renderAccountChip();
    if (selectedCategory) renderCategoryThreads(selectedCategory);
  }

  // -------------------------------------------------------------- navigation
  function showView(which) {
    ['forum-view', 'post-view', 'games-view'].forEach(id => {
      const el = $(id);
      if (el) el.style.display = (id === which) ? 'block' : 'none';
    });
    const tab = document.querySelector('.app-tabbar .tab-item[data-tab="home"]');
    document.querySelectorAll('.app-tabbar .tab-item').forEach(t => t.classList.remove('active'));
    if (which === 'forum-view' && tab) tab.classList.add('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function selectCategory(cat) {
    if (selectedCategory === cat) { clearCategorySelection(); return; }
    selectedCategory = cat;
    renderCategoryGrid();
    renderCategoryThreads(cat);
    const grid = $('category-grid');
    if (grid) grid.hidden = true;
    const feed = $('category-feed');
    if (feed) feed.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function clearCategorySelection() {
    selectedCategory = null;
    renderCategoryGrid();
    const grid = $('category-grid');
    if (grid) grid.hidden = false;
    const feed = $('category-feed');
    if (feed) feed.hidden = true;
  }

  function showMyPosts() {
    if (!hasIdentity()) { openIdentityPrompt(); return; }
    selectedCategory = null;
    const grid = $('category-grid');
    const feed = $('category-feed');
    const list = $('category-threads');
    const title = $('category-feed-title');
    if (grid) grid.hidden = true;
    if (feed) feed.hidden = false;
    if (title) title.textContent = 'Your posts';
    const mine = myThreads();
    if (list) {
      list.innerHTML = mine.length
        ? mine.map(x => renderThreadRow(x.thread, x.cat)).join('')
        : '<div class="empty-state">You have not posted yet. Tap <strong>Post</strong> to start a conversation.</div>';
    }
    if (feed) feed.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function markRead(id) { readPosts[id] = true; saveJson(READ_KEY, readPosts); }

  // ---------------------------------------------------------------- post view
  function renderReply(reply) {
    return `<div class="reply-item">
      <div class="reply-avatar"><i class="fas fa-user"></i></div>
      <div class="reply-content">
        <div class="reply-author">${escapeHtml(reply.author || 'member')}</div>
        <div class="reply-text">${escapeHtml(reply.body || '')}</div>
      </div>
    </div>`;
  }

  function openPost(cat, id) {
    const thread = (threads[cat] || []).find(t => String(t.id) === String(id));
    if (!thread) return;
    markRead(thread.id);
    currentPost = { cat, id };
    const karma = calculateKarma(thread);
    const revenue = revenueOf(thread);
    const mine = isMine(thread);
    const pinned = !!thread.pinned;
    const replies = (thread.replies || []).map(renderReply).join('');

    const karmaCard = pinned ? '' : `<div class="earnings-card">
        <div class="earnings-card-header"><i class="fas fa-star"></i><span>Post karma</span>
          <strong class="earnings-total">${formatKarma(karma)}</strong></div>
        <div class="earnings-breakdown">
          <div class="earnings-row"><span><i class="fas fa-eye"></i> Views (${formatViews(thread.views)})</span><span>+${formatKarma(parseCount(thread.views))}</span></div>
          <div class="earnings-row"><span><i class="fas fa-heart"></i> Likes (${thread.likes})</span><span>+${formatKarma(thread.likes * KARMA_WEIGHTS.likes)}</span></div>
          <div class="earnings-row"><span><i class="fas fa-comment"></i> Replies (${thread.comments})</span><span>+${formatKarma(thread.comments * KARMA_WEIGHTS.replies)}</span></div>
        </div>
        <div class="karma-revenue"><span><i class="fas fa-dollar-sign"></i> Revenue earned</span><strong>${formatRevenue(revenue)}</strong></div>
      </div>`;

    const shareBtn = `<button class="delete-btn" onclick="sharePostLink()" title="Share this post"><i class="fas fa-share-nodes"></i> Share</button>`;
    const likeBtn = pinned ? ''
      : `<button class="delete-btn${thread.liked ? ' liked' : ''}" onclick="toggleLike('${cat}','${escapeHtml(thread.id)}')" title="Like this post"><i class="fas fa-heart"></i> <span>${thread.liked ? 'Liked' : 'Like'}</span></button>`;
    const deleteBtn = mine && !pinned
      ? `<button class="delete-btn" onclick="deletePost('${cat}','${escapeHtml(thread.id)}')"><i class="fas fa-trash"></i> Delete</button>` : '';

    const container = $('post-container');
    container.innerHTML = `<div class="post-header">
        <div class="post-title-row">
          <h1 class="post-title">${escapeHtml(thread.title)}</h1>
          ${likeBtn}${shareBtn}${deleteBtn}
        </div>
        <div class="post-meta-row">
          <span><i class="fas fa-user"></i> <span class="author">@${escapeHtml(thread.author)}</span></span>
          <span><i class="fas fa-eye"></i> ${formatViews(thread.views)} views</span>
          ${pinned ? '<span><i class="fas fa-thumbtack"></i> Pinned post</span>' : `<span><i class="fas fa-clock"></i> ${escapeHtml(thread.time)}</span>`}
          <span><i class="fas fa-comment"></i> ${thread.comments} responses</span>
          <span><i class="fas fa-heart"></i> ${thread.likes} likes</span>
        </div>
        ${karmaCard}
      </div>
      <div class="post-body">${thread.body}</div>
      <div class="post-replies">
        <div class="replies-header"><i class="fas fa-comments"></i> Responses <span class="reply-count">${thread.comments}</span></div>
        ${replies || '<div class="empty-state">No responses yet. Start the conversation.</div>'}
      </div>
      <div class="reply-form">
        <h4><i class="fas fa-comment-dots"></i> Join the conversation</h4>
        <textarea id="reply-input" placeholder="Add your voice..."></textarea>
        <div class="reply-submit-row">
          <span class="hint"><i class="fas fa-info-circle"></i> Be kind and constructive</span>
          <button class="submit-btn" onclick="submitReply('${cat}','${escapeHtml(thread.id)}')"><i class="fas fa-paper-plane"></i> Respond</button>
        </div>
      </div>`;
    showView('post-view');
  }

  function toggleLike(cat, id) {
    const thread = (threads[cat] || []).find(t => String(t.id) === String(id));
    if (!thread) return;
    thread.liked = !thread.liked;
    thread.likes = Math.max(0, (Number(thread.likes) || 0) + (thread.liked ? 1 : -1));
    persistThread(cat, thread);
    openPost(cat, id);
    showToast(thread.liked ? 'Liked. Thanks for the love.' : 'Like removed.');
  }

  function persistThread(cat, thread) {
    // local user posts live in my_local_posts; seeded ones only get an overlay
    saveJson('dotcircles_thread_overlay', Object.assign(loadJson('dotcircles_thread_overlay', {}), { [thread.id]: { likes: thread.likes, liked: !!thread.liked } }));
  }

  function sharePostLink() {
    const url = window.location.href;
    if (navigator.share) { navigator.share({ title: document.title, url }).catch(() => {}); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => showToast('Post link copied to clipboard.')).catch(() => showToast('Could not copy the link.', true));
      return;
    }
    window.prompt('Copy this post link:', url);
  }

  // -------------------------------------------------------------- new posts
  function openComposeModal() {
    if (!hasIdentity()) { openIdentityPrompt(); return; }
    const modal = $('compose-modal');
    if (!modal) return;
    const limit = $('compose-limit');
    if (limit) limit.textContent = '1 free post per day';
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
  }
  function closeComposeModal() {
    const modal = $('compose-modal');
    if (modal) modal.classList.remove('active');
    document.body.style.overflow = '';
  }

  function submitCompose() {
    if (!hasIdentity()) { openIdentityPrompt(); return; }
    const cat = $('compose-circle').value;
    const titleEl = $('compose-title');
    const bodyEl = $('compose-body');
    const isRich = !!(bodyEl && bodyEl.isContentEditable);
    const title = titleEl.value.trim();
    const text = isRich ? (bodyEl.textContent || '').trim() : bodyEl.value.trim();
    const html = isRich
      ? (bodyEl.innerHTML.trim() && /<[a-z]/i.test(bodyEl.innerHTML) ? bodyEl.innerHTML.trim() : bodyToHtml(text))
      : bodyToHtml(text);
    let ok = true;
    if (!title) { titleEl.style.borderColor = 'var(--red)'; setTimeout(() => { titleEl.style.borderColor = ''; }, 800); ok = false; }
    if (!text) { bodyEl.style.borderColor = 'var(--red)'; setTimeout(() => { bodyEl.style.borderColor = ''; }, 800); ok = false; }
    if (!ok) { showToast('Add a title and some content to post', true); return; }

    const post = {
      id: 'u' + Date.now(),
      category: cat,
      title,
      body: html,
      author: authorName(),
      createdAt: Date.now()
    };

    // Send to backend for two-step review (harmful content → monetization)
    apiRequest('/v1/posts', {
      method: 'POST',
      body: post
    }).then(function (data) {
      // data.id, data.createdAt, data.status='under_review', data.reviewStage='harmful_content'
      // Add local fallback copy in pending state
      const posts = loadJson(POSTS_KEY, []);
      const list = Array.isArray(posts) ? posts : [];
      // Mark as pending review locally; the server has the authoritative copy
      const pendingPost = Object.assign({}, post, { id: data.id, status: 'under_review', reviewStage: 'harmful_content' });
      list.unshift(pendingPost);
      saveJson(POSTS_KEY, list);
      mergeThread(cat, normalizeThread(pendingPost, cat));

      titleEl.value = '';
      if (isRich) bodyEl.innerHTML = ''; else bodyEl.value = '';
      closeComposeModal();
      clearCategorySelection();
      renderAll();
      showToast('Post submitted for review. Awaiting approval.');
    }).catch(function (e) {
      // Fallback: save locally if backend fails
      const posts = loadJson(POSTS_KEY, []);
      const list = Array.isArray(posts) ? posts : [];
      list.unshift(post);
      saveJson(POSTS_KEY, list);
      mergeThread(cat, normalizeThread(post, cat));

      titleEl.value = '';
      if (isRich) bodyEl.innerHTML = ''; else bodyEl.value = '';
      closeComposeModal();
      clearCategorySelection();
      renderAll();
      showToast('Post saved locally. Backend error: ' + (e && e.message ? e.message : 'unknown'), true);
    });
  }

  function submitReply(cat, id) {
    if (!hasIdentity()) { openIdentityPrompt(); return; }
    const input = $('reply-input');
    const body = input ? input.value.trim() : '';
    if (!body) { showToast('Write a response first.', true); return; }
    const thread = (threads[cat] || []).find(t => String(t.id) === String(id));
    if (!thread) return;
    thread.replies = thread.replies || [];
    thread.replies.push({ author: authorName(), body });
    thread.comments = (Number(thread.comments) || 0) + 1;
    thread.lastReply = authorName();
    // keep local posts in sync
    const posts = loadJson(POSTS_KEY, []);
    const local = Array.isArray(posts) ? posts.find(p => String(p.id) === String(id)) : null;
    if (local) {
      local.replies = thread.replies;
      local.comments = thread.comments;
      saveJson(POSTS_KEY, posts);
    }
    openPost(cat, id);
    showToast('Response added.');
  }

  function deletePost(cat, id) {
    const thread = (threads[cat] || []).find(t => String(t.id) === String(id));
    if (!thread || !isMine(thread)) return;
    if (!window.confirm('Delete this post?')) return;
    threads[cat] = (threads[cat] || []).filter(t => String(t.id) !== String(id));
    const posts = loadJson(POSTS_KEY, []);
    saveJson(POSTS_KEY, (Array.isArray(posts) ? posts : []).filter(p => String(p.id) !== String(id)));
    clearCategorySelection();
    renderAll();
    showView('forum-view');
    showToast('Post deleted.');
  }

  // ------------------------------------------------------------- identity UI
  function openIdentityPrompt() {
    const current = identity();
    const name = window.prompt('Choose a username (no sign-in needed):', current || '');
    if (name == null) return;
    const clean = name.trim().slice(0, 20);
    if (!clean) { showToast('Enter a username to continue.', true); return; }
    try { localStorage.setItem(IDENTITY_KEY, clean); } catch (e) {}
    renderAll();
    renderAccountChip();
    showToast('Welcome, @' + clean + '.');
  }

  // ------------------------------------------------------------------ games
  function showGamesView() {
    showView('games-view');
  }

  // ------------------------------------------------------------------ theme
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
    const btn = $('theme-btn');
    if (btn) btn.innerHTML = theme === 'dark' ? '<i class="fas fa-sun"></i>' : '<i class="fas fa-moon"></i>';
  }
  function toggleTheme() {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
  }

  // ----------------------------------------------------------------- search
  function filterThreads(term) {
    const q = String(term || '').trim().toLowerCase();
    if (!q) { clearCategorySelection(); return; }
    const grid = $('category-grid');
    const feed = $('category-feed');
    const list = $('category-threads');
    const title = $('category-feed-title');
    const matches = allThreads().filter(x => ((x.thread.title || '') + ' ' + (x.thread.author || '') + ' ' + stripTags(x.thread.body)).toLowerCase().includes(q));
    if (grid) grid.hidden = true;
    if (feed) feed.hidden = false;
    if (title) title.textContent = `Search: “${term}”`;
    if (list) {
      list.innerHTML = matches.length
        ? matches.map(x => renderThreadRow(x.thread, x.cat, true)).join('')
        : '<div class="empty-state">No posts match your search.</div>';
    }
  }
  function syncSearch(value) {
    const main = $('search-input');
    const mobile = $('search-input-mobile');
    if (main) main.value = value;
    if (mobile) mobile.value = value;
    filterThreads(value);
  }

  // -------------------------------------------------------------------- init
  function init() {
    let savedTheme = null;
    try { savedTheme = localStorage.getItem(THEME_KEY); } catch (e) {}
    applyTheme(savedTheme || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));

    loadLocalPosts();
    loadSeeded(() => { renderAll(); });
    renderAll();

    // public API for inline handlers
    Object.assign(window, {
      selectCategory, clearCategorySelection, showMyPosts, openPost, openComposeModal,
      closeComposeModal, submitCompose, submitReply, deletePost, toggleLike, sharePostLink,
      openIdentityPrompt, showGamesView, toggleTheme, filterThreads, syncSearch, showView
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
