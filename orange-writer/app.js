/* ---------- Orange Writer app - part A ---------- */
const RATES={view:0.012,like:0.05,comment:0.10,share:0.15,follower:0.03,minute:0.01};
const CATEGORIES=["Writing","Earnings","Feedback","Help","Off-topic"];
let articles=[],threads=[],commentsStore={};
const Auth={users:[],session:null};
const viewedArticles=new Set();
/* ---------- helpers ---------- */
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function plural(n,one,many){return Math.abs(Number(n)||0)===1?one:many;}
function money(n){return "$"+Number(n||0).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});}
function compact(n){n=Math.max(0,Math.floor(n||0));if(n>=1e6)return (n/1e6).toFixed(1).replace(/\.0$/,"")+"M";if(n>=1000)return (n/1000).toFixed(1).replace(/\.0$/,"")+"K";return String(n);}
function initials(n){const p=String(n||"?").trim().split(/\s+/);return p.length>=2?(p[0][0]+p[1][0]).toUpperCase():String(n||"?").slice(0,2).toUpperCase();}
const AV_COLORS=["#E07A3F","#3B82F6","#D97706","#059669","#7C3AED","#DC2626","#0891B2","#DB2777"];
function colorOf(n){let h=0;const s=String(n||"?");for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;return AV_COLORS[h%AV_COLORS.length];}
function relTime(ts){const d=Date.now()-ts;const m=Math.floor(d/60000);if(m<1)return "just now";if(m<60)return m+"m ago";const h=Math.floor(m/60);if(h<24)return h+"h ago";const dd=Math.floor(h/24);if(dd<7)return dd+"d ago";return new Date(ts).toLocaleDateString("en-US",{month:"short",day:"numeric"});}
function richText(t){let s=esc(t==null?"":t);s=s.replace(/(https?:\/\/[^\s<]+)/g,function(m){let trail="";while(/[.,;:!?)]$/.test(m)){trail=m.slice(-1)+trail;m=m.slice(0,-1);}return '<a href="'+m+'" target="_blank" rel="noopener noreferrer">'+m+"</a>"+trail;});return s.replace(/\n/g,"<br>");}
function addLinkAtCursor(ta){const s=ta.selectionStart??ta.value.length,e=ta.selectionEnd??ta.value.length;const before=ta.value.slice(0,s);const sep=(s>0&&!/\s$/.test(before))?" ":"";ta.value=before+sep+"https://"+ta.value.slice(e);const p=s+sep.length+"https://".length;ta.focus();ta.setSelectionRange(p,p);}
/* ---------- author ---------- */
let authorName="";
function currentAuthor(){return authorName||"You";}
function loadAuthorName(){try{authorName=localStorage.getItem("ow_name")||"";}catch(e){authorName="";}}
function saveAuthorName(){try{if(authorName)localStorage.setItem("ow_name",authorName);else localStorage.removeItem("ow_name");}catch(e){}}
function dataLoad(){try{articles=JSON.parse(localStorage.getItem("ow_articles")||"[]");}catch(e){}try{threads=JSON.parse(localStorage.getItem("ow_threads")||"[]");}catch(e){}try{commentsStore=JSON.parse(localStorage.getItem("ow_comments")||"{}");}catch(e){}}
function dataSave(){localStorage.setItem("ow_articles",JSON.stringify(articles));localStorage.setItem("ow_threads",JSON.stringify(threads));localStorage.setItem("ow_comments",JSON.stringify(commentsStore));}
function toast(msg){const t=document.getElementById("toast");t.textContent=msg;t.classList.add("show");clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove("show"),2200);}
/* ---------- sheet helpers ---------- */
function openSheet(id){
  const s=document.getElementById(id);
  s.classList.add("open");
  const b=document.getElementById(id.replace("Sheet","Backdrop"));
  if(b)b.classList.add("open");
}
function closeSheet(id){
  const s=document.getElementById(id);
  s.classList.remove("open");
  s.style.display="none";
  const b=document.getElementById(id.replace("Sheet","Backdrop"));
  if(b){b.classList.remove("open");b.style.display="none";}
}
/* ---------- earnings ---------- */
function articleEarnings(a){return (a.views||0)*RATES.view+(a.likes||0)*RATES.like+(a.comments||0)*RATES.comment+(a.shares||0)*RATES.share+(a.followers||0)*RATES.follower+(a.minutes||0)*RATES.minute;}
function threadEarnings(t){const rl=(t.replies||[]).reduce((s,r)=>s+(r.likes||0),0);return (t.views||0)*RATES.view+(t.replies||[]).length*RATES.comment+rl*RATES.like;}
function totals(){let views=0,likes=0,comments=0,shares=0,followers=0,minutes=0;articles.forEach(a=>{views+=a.views||0;likes+=a.likes||0;comments+=a.comments||0;shares+=a.shares||0;followers+=a.followers||0;minutes+=a.minutes||0;});threads.forEach(t=>{views+=t.views||0;comments+=(t.replies||[]).length;likes+=t.replies.reduce((s,r)=>s+(r.likes||0),0);});const earnings=views*RATES.view+likes*RATES.like+comments*RATES.comment+shares*RATES.share+followers*RATES.follower+minutes*RATES.minute;return{views,likes,comments,shares,followers,minutes,earnings};}
/* ---------- render feed ---------- */
function cardHTML(a){
  return `
  <article class="card" data-id="${a.id}" data-open-article="${a.id}" title="Read this story">
    <div class="card-body">
      <div class="byline">
        <span class="avatar" style="background:${colorOf(a.author)}">${esc(initials(a.author))}</span>
        <span class="bname">${esc(a.author)}</span>
        <span class="bmeta">${esc(relTime(a.createdAt))}</span>${a.editedAt?'<span class="bmeta">edited '+esc(relTime(a.editedAt))+'</span>':''}
      </div>
      <h2 class="card-title">${esc(a.title)}${a.isNew?'<span class="badge-new">New</span>':''}</h2>
      <p class="card-sub">${esc(a.sub||a.title)}</p>
    </div>
    <div class="thumb" style="background:${esc(a.thumb||"linear-gradient(135deg,#FFB86B,#FF6B00)")}"></div>
    <div class="card-foot">
      <div class="stats">
        <span class="stat" title="Views"><b>${a.views}</b><i>views</i></span>
        <button class="stat like${a.liked?' liked':''}" data-like="${a.id}" title="Like"><b>${a.likes}</b><i>likes</i></button>
        <button class="stat" data-comment="${a.id}" title="Comments"><b>${a.comments}</b><i>comments</i></button>
        <button class="stat" data-share="${a.id}" title="Share"><b>${a.shares}</b><i>shares</i></button>
        <span class="stat stat-followers" title="Followers"><b>${a.followers}</b><i>followers</i></span>
      </div>
      <div class="card-side"><div class="earn">${money(articleEarnings(a))}</div></div>
    </div>
  </article>`;
}
function renderFeed(){
  const el=document.getElementById("homeView");
  const list=[...articles].sort((a,b)=>b.createdAt-a.createdAt);
  el.innerHTML=list.length?list.map(cardHTML).join(""):'<div class="empty-state"><h3>No stories yet</h3><p>Write your first story and start earning from every view, like, comment, share, follower and minute read.</p><button class="btn btn-primary" data-open-write>Write your first story</button></div>';
}
/* ---------- render forum list ---------- */
function threadCardHTML(t){
  return `<article class="thread-card" data-thread="${t.id}">
  <div class="thread-top"><span class="thread-cat">${esc(t.category)}</span><span class="thread-time">${esc(relTime(t.createdAt))}</span></div>
  <h3 class="thread-title">${esc(t.title)}</h3>
  <p class="thread-body">${esc((t.body||"").slice(0,120))}</p>
  <div class="thread-foot">
    <div class="thread-author"><span class="avatar" style="background:${colorOf(t.author)}">${esc(initials(t.author))}</span><span>${esc(t.author)}</span></div>
    <div class="thread-stats"><span class="ts"><b>${t.views}</b> ${plural(t.views,'view','views')}</span><span class="ts"><b>${(t.replies||[]).length}</b> ${plural((t.replies||[]).length,'reply','replies')}</span><span class="earn">${money(threadEarnings(t))}</span></div>
  </div>
</article>`;
}
function renderForumList(){
  const el=document.getElementById("forumView");
  const head='<div class="forum-head"><div><h2>Forum</h2><p>The writers\' room — ask, answer, share links.</p></div><button class="btn btn-primary forum-new-btn" data-open-thread>Start a conversation</button></div>';
  if(!threads.length){
    el.innerHTML=head+'<div class="empty-state"><h3>No conversations yet</h3><p>Be the first to start a discussion. Links are welcome in replies.</p><button class="btn btn-outline" data-open-thread>Start a conversation</button></div>';
    return;
  }
  el.innerHTML=head+[...threads].sort((a,b)=>b.createdAt-a.createdAt).map(threadCardHTML).join("");
}
/* ---------- view switching ---------- */
function setView(v){
  document.body.classList.remove("view-home","view-forum","view-thread","view-wallet","view-profile","view-article");
  document.body.classList.add("view-"+v);
  document.querySelectorAll(".view-panel").forEach(function(p){p.classList.toggle("active",p.id===v+"View");});
  document.querySelectorAll(".nav-item").forEach(function(n){n.classList.toggle("active",n.dataset.nav===v);});
  if(v==="forum")renderForumList();
  if(v==="thread")renderThreadView();
  if(v==="wallet")renderWallet();
  if(v==="profile")renderProfile();
  if(v==="article")renderArticleView();
}
/* ---------- wallet ---------- */
function renderWallet(){
  const t=totals();
  const rows=[
    ["Views",t.views,t.views*RATES.view,"views","👁","view"],
    ["Likes",t.likes,t.likes*RATES.like,"likes","❤","like"],
    ["Comments",t.comments,t.comments*RATES.comment,"comments & replies","💬","comment"],
    ["Shares",t.shares,t.shares*RATES.share,"shares","↗","share"],
    ["Followers",t.followers,t.followers*RATES.follower,"followers","👤","follower"],
    ["Minutes",t.minutes,t.minutes*RATES.minute,"min read","⏱","min read"]
  ];
  const max=Math.max(1,Math.max.apply(null,rows.map(function(r){return r[2];})));
  let bd=rows.map(function(r){
    return `<div class="bd-row">
  <div class="bd-ico">${r[4]}</div>
  <div class="bd-main">
    <div class="bd-top"><span class="bd-label">${r[0]}</span><span class="bd-amt">${money(r[2])}</span></div>
    <div class="bd-bar"><span style="width:${r[2]>0?Math.max(4,(r[2]/max)*100):0}%"></span></div>
    <div class="bd-count">${compact(r[1])} ${r[1]===1?r[5]:r[3]}</div>
  </div>
</div>`;
  }).join("");
  const el=document.getElementById("walletView");
  el.innerHTML=`
  <div class="wallet-hero">
    <div class="label">This month's earnings</div>
    <div class="amount">${money(t.earnings)}</div>
    <div class="delta">Updated live from views, likes, comments, shares, followers and reading time.</div>
  </div>
  <div class="panel">
    <div class="panel-label">Breakdown</div>
    ${bd}
  </div>`;
}
/* ---------- profile ---------- */
function renderProfile(){
  const u=currentAuthor();
  const mine=articles.filter(a=>a.author===u);
  let body=`
  <div class="profile-head"><div class="profile-avatar" style="background:${colorOf(u)}">${esc(initials(u))}</div><h2>${esc(u)}</h2><p>${esc(u==="You"?"Guest user":"@"+u.toLowerCase())}</p><button class="profile-edit" data-open-name><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4.2L19 9.2a2.3 2.3 0 0 0-3.2-3.2L5 16.8V20z"/><path d="M14.6 7.4l3 3"/></svg>Edit username</button></div>
  <div class="profile-stats"><div class="pstat"><b>${mine.length}</b><span>Stories</span></div><div class="pstat"><b>${compact(totals().views)}</b><span>Views</span></div><div class="pstat"><b>${money(totals().earnings)}</b><span>Earned</span></div></div>
  <div class="panel"><div class="panel-label">Your stories</div>`;
  if(mine.length){
    mine.forEach(function(a){
      body+=`
  <div class="pstory">
    <div class="pstory-main" data-open-article="${a.id}" role="button" tabindex="0" title="Read this story">
      <div class="pstory-t">${esc(a.title)}</div>
      <div class="pstory-m">${compact(a.views)} ${plural(a.views,'view','views')} · ${compact(a.likes)} ${plural(a.likes,'like','likes')} · ${compact(a.comments)} ${plural(a.comments,'comment','comments')} · ${compact(a.shares)} ${plural(a.shares,'share','shares')}</div>
    </div>
    <div class="pstory-actions">
      <div class="earn">${money(articleEarnings(a))}</div>
      <button class="pstory-btn" data-edit="${a.id}" title="Edit story" aria-label="Edit ${esc(a.title)}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4.2L19 9.2a2.3 2.3 0 0 0-3.2-3.2L5 16.8V20z"/><path d="M14.6 7.4l3 3"/></svg>
      </button>
      <button class="pstory-btn" data-share="${a.id}" title="Share this story" aria-label="Share ${esc(a.title)}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15.5V4.5"/><path d="M8.3 8.2 12 4.5l3.7 3.7"/><path d="M5.5 13.5v4.5a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-4.5"/></svg>
      </button>
      <button class="pstory-btn pstory-del" data-delete="${a.id}" title="Delete story" aria-label="Delete ${esc(a.title)}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15"/><path d="M9.5 7V4.8h5V7"/><path d="M6.5 7l.9 11.2a2 2 0 0 0 2 1.8h5.2a2 2 0 0 0 2-1.8L17.5 7"/><path d="M10.2 10.8v5.4M13.8 10.8v5.4"/></svg>
      </button>
    </div>
  </div>`;
    });
  }else{
    body+='<p style="font-family:var(--sans);font-size:13px;color:var(--muted)">Nothing published yet.</p>';
  }
  
  document.getElementById("profileView").innerHTML=body;
}
/* ---------- thread view ---------- */
let currentThreadId=null;
function openThreadView(id){currentThreadId=id;const t=threads.find(x=>x.id===id);if(t){t.views++;dataSave();}setView("thread");renderThreadView();}
function replyHTML(r){
  return `<div class="reply">
  <div class="reply-head"><span class="avatar" style="background:${colorOf(r.author)}">${esc(initials(r.author))}</span><span class="reply-author">${esc(r.author)}</span><span class="reply-time">${esc(relTime(r.createdAt))}</span></div>
  <div class="reply-text rich-text">${richText(r.text)}</div>
  <div class="reply-foot"><button class="reply-like${r.liked?' liked':''}" data-reply-like="${r.id}">${r.likes||0}</button></div>
</div>`;
}
function renderThreadView(){
  const el=document.getElementById("threadView");
  const t=threads.find(x=>x.id===currentThreadId);
  if(!t){el.innerHTML="";return;}
  let html=`<div class="thread-back" data-back-to-forum>&larr; Back to forum</div>`;
  html+=`<div class="td-card"><div class="td-top"><span class="thread-cat">${esc(t.category)}</span></div><h1 class="td-title">${esc(t.title)}</h1><div class="td-meta"><span class="avatar" style="background:${colorOf(t.author)}">${esc(initials(t.author))}</span><span>${esc(t.author)} · ${esc(relTime(t.createdAt))}</span></div><div class="td-body rich-text">${richText(t.body)}</div><div class="td-stats"><span class="ts"><b>${t.views}</b> ${plural(t.views,"view","views")}</span><span class="ts"><b>${(t.replies||[]).length}</b> ${plural((t.replies||[]).length,"reply","replies")}</span><span class="earn">${money(threadEarnings(t))}</span></div></div>`;
  html+='<div class="replies-head"><h4>Replies</h4><span>'+(t.replies||[]).length+'</span></div>';
  html+='<div>'+(t.replies||[]).map(replyHTML).join("")+'</div>';
  html+='<div class="reply-form"><textarea id="replyInput" placeholder="Write a reply…"></textarea><div class="reply-form-foot"><button class="link-btn" data-insert-link="replyInput">&#128279; Add link</button><button class="btn btn-primary" data-reply-submit>Post reply</button></div></div>';
  el.innerHTML=html;
}
function submitReply(){const ta=document.getElementById("replyInput");const text=ta.value.trim();if(!text)return;const t=threads.find(x=>x.id===currentThreadId);if(!t)return;t.replies.push({id:Date.now(),author:currentAuthor(),text,createdAt:Date.now(),likes:0,liked:false});dataSave();renderThreadView();toast("Reply posted");}
function toggleReplyLike(id){const t=threads.find(x=>x.id===currentThreadId);if(!t)return;const r=t.replies.find(x=>x.id===id);if(!r)return;if(r.liked){r.likes--;r.liked=false;}else{r.likes++;r.liked=true;}dataSave();renderThreadView();}
/* ---------- comments ---------- */
let currentCommentArticleId=null;
function openComments(articleId){const a=articles.find(x=>x.id===articleId);if(!a)return;if(!viewedArticles.has(articleId)){viewedArticles.add(articleId);a.views++;dataSave();}currentCommentArticleId=articleId;document.getElementById("commentPreview").innerHTML="Story: "+esc(a.title)+" · "+esc(a.author);renderCommentList();openSheet("commentSheet");}
function renderCommentList(){const list=(commentsStore[currentCommentArticleId]||[]);const el=document.getElementById("commentList");if(!list.length){el.innerHTML='<div class="empty-state"><h3>No comments yet</h3><p>Be the first to respond. Links are welcome.</p></div>';return;}el.innerHTML=list.map(function(c){return `<div class="comment-item"><div class="comment-body"><div class="comment-head"><span class="comment-author">${esc(c.author)}</span><span class="comment-time">${esc(relTime(c.createdAt))}</span></div><div class="comment-text rich-text">${richText(c.text)}</div></div></div>`;}).join("");}
function submitComment(){const ta=document.getElementById("cInput");const text=ta.value.trim();if(!text)return;const a=articles.find(x=>x.id===currentCommentArticleId);if(!a)return;if(!commentsStore[a.id])commentsStore[a.id]=[];commentsStore[a.id].push({id:Date.now(),author:currentAuthor(),text,createdAt:Date.now()});a.comments++;dataSave();ta.value="";renderCommentList();renderFeed();toast("Comment posted");}
/* ---------- write sheet ---------- */
let selectedCategory="Writing";
function openWriteSheet(){document.getElementById("wTitle").value="";document.getElementById("wSub").value="";document.getElementById("wBody").value="";openSheet("writeSheet");}
function submitWrite(){const title=document.getElementById("wTitle").value.trim();if(!title){toast("Add a title");return;}const sub=document.getElementById("wSub").value.trim();const body=document.getElementById("wBody").value.trim();articles.unshift({id:Date.now(),author:currentAuthor(),title,sub:sub||title,body,createdAt:Date.now(),views:0,likes:0,comments:0,shares:0,followers:0,minutes:0,liked:false,isNew:true,thumb:"linear-gradient(135deg,#FFB86B,#FF6B00)"});dataSave();closeSheet("writeSheet");setView("home");renderFeed();toast("Story published");}
/* ---------- thread sheet ---------- */
function openThreadSheet(){document.getElementById("tTitle").value="";document.getElementById("tBody").value="";selectedCategory="Writing";renderCategoryPills();openSheet("threadSheet");}
function renderCategoryPills(){const el=document.getElementById("tCats");el.innerHTML=CATEGORIES.map(function(c){return `<button class="chip${c===selectedCategory?" active":""}" data-cat="${c}">${c}</button>`;}).join("");}
function submitThread(){const title=document.getElementById("tTitle").value.trim();if(!title){toast("Add a title");return;}const body=document.getElementById("tBody").value.trim();threads.unshift({id:Date.now(),title,body:body||"No text yet",category:selectedCategory,author:currentAuthor(),createdAt:Date.now(),views:0,replies:[]});dataSave();closeSheet("threadSheet");currentThreadId=threads[0].id;setView("thread");renderThreadView();toast("Conversation started");}
/* ---------- edit username ---------- */
function openNameSheet(){
  document.getElementById("nInput").value=authorName;
  document.getElementById("nHint").textContent="3–20 characters — letters, numbers or underscores.";
  document.getElementById("nHint").classList.remove("bad");
  openSheet("nameSheet");
  setTimeout(function(){document.getElementById("nInput").focus();},320);
}
function submitName(){
  const inp=document.getElementById("nInput");
  const hint=document.getElementById("nHint");
  const name=inp.value.trim();
  if(!/^[a-zA-Z0-9_]{3,20}$/.test(name)){
    hint.textContent="Use 3–20 letters, numbers or underscores (no spaces).";
    hint.classList.add("bad");
    inp.focus();
    return;
  }
  const old=currentAuthor();
  if(name===old){closeSheet("nameSheet");toast("That is already your username");return;}
  authorName=name;
  saveAuthorName();
  // rename everything the writer already published
  let changed=0;
  articles.forEach(function(a){if(a.author===old){a.author=name;changed++;}});
  threads.forEach(function(t){
    if(t.author===old){t.author=name;changed++;}
    (t.replies||[]).forEach(function(r){if(r.author===old){r.author=name;changed++;}});
  });
  Object.keys(commentsStore).forEach(function(k){
    (commentsStore[k]||[]).forEach(function(c){if(c.author===old){c.author=name;changed++;}});
  });
  dataSave();
  closeSheet("nameSheet");
  renderAll();
  if(document.body.classList.contains("view-article"))renderArticleView();
  toast("Username changed to "+name);
}

/* ---------- read a story (writer view) ---------- */
let currentArticleId=null;
function openArticle(id){
  const a=articles.find(x=>x.id===id);
  if(!a)return;
  currentArticleId=id;
  if(!viewedArticles.has(id)){viewedArticles.add(id);a.views++;dataSave();}
  setView("article");
  window.scrollTo(0,0);
}
function renderArticleView(){
  const el=document.getElementById("articleView");
  const a=articles.find(x=>x.id===currentArticleId);
  if(!a){el.innerHTML='<div class="empty-state"><h3>Story not found</h3><p>It may have been deleted.</p><button class="btn btn-outline" data-open-dashboard>Back to dashboard</button></div>';return;}
  const words=String(a.body||a.sub||"").trim().split(/\s+/).filter(Boolean).length;
  const mins=Math.max(1,Math.round(words/200));
  el.innerHTML='<div class="thread-back" data-open-dashboard>&larr; Back to dashboard</div>'
    +'<article class="reader-article in-app">'
    +'<div class="reader-kicker">Your story</div>'
    +'<h1 class="reader-title">'+esc(a.title)+'</h1>'
    +(a.sub?'<p class="reader-sub">'+esc(a.sub)+'</p>':'')
    +'<div class="reader-byline"><span class="avatar" style="background:'+colorOf(a.author)+'">'+esc(initials(a.author))+'</span>'
    +'<span class="bname">'+esc(a.author)+'</span><span class="bmeta">'+esc(relTime(a.createdAt))+'</span>'
    +(a.editedAt?'<span class="bmeta">edited '+esc(relTime(a.editedAt))+'</span>':'')
    +'<span class="bmeta">'+mins+' min read</span></div>'
    +'<div class="reader-body rich-text">'+richText(a.body||a.sub||"")+'</div>'
    +'<div class="article-stats"><span class="ts"><b>'+a.views+'</b> '+plural(a.views,'view','views')+'</span>'
    +'<span class="ts"><b>'+a.likes+'</b> '+plural(a.likes,'like','likes')+'</span>'
    +'<span class="ts"><b>'+a.comments+'</b> '+plural(a.comments,'comment','comments')+'</span>'
    +'<span class="ts"><b>'+a.shares+'</b> '+plural(a.shares,'share','shares')+'</span>'
    +'<span class="earn" style="margin-left:auto">'+money(articleEarnings(a))+'</span></div>'
    +'<div class="article-actions">'
    +'<button class="btn btn-outline" data-edit="'+a.id+'">Edit</button>'
    +'<button class="btn btn-outline" data-share="'+a.id+'">Share</button>'
    +'<button class="btn btn-outline btn-danger-line" data-delete="'+a.id+'">Delete</button>'
    +'</div></article>';
}

/* ---------- delete story ---------- */
let deletingArticleId=null;
function openDeleteSheet(id){
  const a=articles.find(x=>x.id===id);
  if(!a)return;
  deletingArticleId=id;
  document.getElementById("deleteNote").textContent='\u201C'+a.title+'\u201D and its comments and earnings will be removed from your dashboard.';
  openSheet("deleteSheet");
}
function confirmDelete(){
  const id=deletingArticleId;
  const i=articles.findIndex(x=>x.id===id);
  if(i<0){closeSheet("deleteSheet");return;}
  articles.splice(i,1);
  delete commentsStore[id];
  dataSave();
  closeSheet("deleteSheet");
  const wasReading=currentArticleId===id;
  if(wasReading)currentArticleId=null;
  if(wasReading||document.body.classList.contains("view-profile"))setView("profile");
  renderFeed();renderWallet();renderProfile();
  toast("Story deleted");
}

/* ---------- edit story ---------- */
let editingArticleId=null;
function openEditSheet(id){
  const a=articles.find(x=>x.id===id);
  if(!a)return;
  editingArticleId=id;
  document.getElementById("eTitle").value=a.title||"";
  document.getElementById("eSub").value=a.sub||"";
  document.getElementById("eBody").value=a.body||"";
  openSheet("editSheet");
  setTimeout(function(){document.getElementById("eTitle").focus();},320);
}
function submitEdit(){
  const a=articles.find(x=>x.id===editingArticleId);
  if(!a)return;
  const title=document.getElementById("eTitle").value.trim();
  if(!title){toast("Add a title");return;}
  const sub=document.getElementById("eSub").value.trim();
  const body=document.getElementById("eBody").value.trim();
  a.title=title;
  a.sub=sub||title;
  a.body=body;
  a.editedAt=Date.now();
  dataSave();
  closeSheet("editSheet");
  renderFeed();
  renderProfile();
  if(document.body.classList.contains("view-article"))renderArticleView();
  toast("Story updated");
}

/* ---------- sharing ---------- */
function b64urlEncode(str){
  const bytes=new TextEncoder().encode(str);
  let bin="";
  for(let i=0;i<bytes.length;i++)bin+=String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
function b64urlDecode(s){
  let t=String(s).replace(/-/g,"+").replace(/_/g,"/");
  while(t.length%4)t+="=";
  const bin=atob(t);
  const bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
function readerLink(a){
  const payload={v:1,t:a.title,s:a.sub||"",b:a.body||"",au:a.author||"You",c:a.createdAt||Date.now(),m:a.minutes||0,e:a.editedAt||0};
  return location.origin+location.pathname+"?story="+b64urlEncode(JSON.stringify(payload));
}
let shareTarget="";
function openShareSheet(a){
  shareTarget=readerLink(a);
  document.getElementById("shareLink").value=shareTarget;
  openSheet("shareSheet");
}
function renderReader(raw){
  document.body.classList.add("reader-mode");
  const el=document.getElementById("readerArticle");
  let st=null;
  try{st=JSON.parse(b64urlDecode(raw));}catch(e){}
  if(!st||!st.t){
    el.innerHTML='<div class="reader-missing"><h2>Story not found</h2><p>This link looks incomplete. Ask the writer to send it again.</p></div>';
    return;
  }
  document.title=st.t+" — Orange Writer";
  const words=String(st.b||st.s||"").trim().split(/\s+/).filter(Boolean).length;
  const mins=Math.max(1,Math.round(words/200));
  el.innerHTML='<div class="reader-kicker">Shared story</div>'
    +'<h1 class="reader-title">'+esc(st.t)+'</h1>'
    +(st.s?'<p class="reader-sub">'+esc(st.s)+'</p>':'')
    +'<div class="reader-byline"><span class="avatar" style="background:'+colorOf(st.au)+'">'+esc(initials(st.au))+'</span>'
    +'<span class="bname">'+esc(st.au)+'</span><span class="bmeta">'+esc(relTime(st.c))+'</span>'+(st.e?'<span class="bmeta">edited</span>':'')+'<span class="bmeta">'+mins+' min read</span></div>'
    +'<div class="reader-body">'+richText(st.b||st.s||"")+'</div>'
    +'<div class="reader-foot"><p>Shared from Orange Writer</p><a href="./">Read more stories →</a></div>';
}

/* search */
function renderSearch(q){
  const query=q.trim().toLowerCase();
  const el=document.getElementById("searchBody");
  if(!query){el.innerHTML="";return;}
  let html="";
  const ar=articles.filter(a=>(a.title+" "+a.author+" "+a.sub).toLowerCase().includes(query));
  const tr=threads.filter(t=>(t.title+" "+t.author+" "+t.body+" "+t.category).toLowerCase().includes(query));
  if(ar.length){
    html+='<h4>Stories</h4>';
    ar.forEach(a=>{html+='<button class="search-item" data-search-result data-comment="'+a.id+'"><b>'+esc(a.title)+'</b><span>'+esc(a.author)+' · '+compact(a.views)+' views · '+money(articleEarnings(a))+'</span></button>';});
  }
  if(tr.length){
    html+='<h4>Conversations</h4>';
    tr.forEach(t=>{html+='<button class="search-item" data-search-result data-thread="'+t.id+'">'+'<b>'+esc(t.title)+'</b>'+'<span>'+esc(t.category)+' · '+compact((t.replies||[]).length)+' '+plural((t.replies||[]).length,'reply','replies')+' · '+money(threadEarnings(t))+'</span></button>';});
  }
  if(!html)html='<div class="empty-state"><h3>No matches</h3><p>Try another word — a title, a writer, or a topic.</p></div>';
  el.innerHTML=html;
}
function openSearch(){document.getElementById("searchOverlay").classList.add("open");}
function closeSearch(){document.getElementById("searchOverlay").classList.remove("open");}
document.getElementById("searchBtn").addEventListener("click",openSearch);
document.getElementById("searchCloseBtn").addEventListener("click",closeSearch);
document.getElementById("searchInput").addEventListener("input",function(){renderSearch(this.value);});
/* backdrops */
["writeBackdrop","commentBackdrop","threadBackdrop","shareBackdrop","editBackdrop","deleteBackdrop","nameBackdrop"].forEach(function(id){
  document.getElementById(id).addEventListener("click",function(){closeSheet(id.replace("Backdrop","Sheet"));});
});
/* share sheet actions */
document.getElementById("shareClose").addEventListener("click",function(){closeSheet("shareSheet");});
function copyText(text){
  try{
    const ta=document.createElement("textarea");
    ta.value=text;ta.setAttribute("readonly","");
    ta.style.position="fixed";ta.style.top="-1000px";ta.style.opacity="0";
    document.body.appendChild(ta);
    ta.select();ta.setSelectionRange(0,text.length);
    const ok=document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  }catch(e){return false;}
}
document.getElementById("shareCopy").addEventListener("click",function(){
  const link=shareTarget;
  const el=document.getElementById("shareLink");
  if(!link){toast("No link yet");return;}
  const ok=copyText(link);
  if(ok){toast("Link copied — readers see only this story");return;}
  el.focus();el.select();
  toast("Link selected — press Copy or use your copy shortcut");
});
document.getElementById("shareOpen").addEventListener("click",function(){
  if(shareTarget)window.open(shareTarget,"_blank","noopener");
});
/* main delegated click */
document.addEventListener("click",function(e){
  const t=e.target;
  if(t.closest("[data-search-result]"))closeSearch();
  const like=t.closest("[data-like]");if(like){
    const a=articles.find(x=>x.id===Number(like.dataset.like));
    if(a){if(a.liked){a.likes--;a.liked=false;}else{a.likes++;a.liked=true;}dataSave();renderFeed();}
    return;
  }
  const editBtn=t.closest("[data-edit]");if(editBtn){openEditSheet(Number(editBtn.dataset.edit));return;}
  const delBtn=t.closest("[data-delete]");if(delBtn){openDeleteSheet(Number(delBtn.dataset.delete));return;}
  const nameBtn=t.closest("[data-open-name]");if(nameBtn){openNameSheet();return;}
  const share=t.closest("[data-share]");if(share){
    const a=articles.find(x=>x.id===Number(share.dataset.share));
    if(a){a.shares++;dataSave();renderFeed();if(document.body.classList.contains("view-profile"))renderProfile();openShareSheet(a);}
    return;
  }
  const cmt=t.closest("[data-comment]");if(cmt){openComments(Number(cmt.dataset.comment));return;}
  const wt=t.closest("[data-open-write]");if(wt){openWriteSheet();return;}
  const ot=t.closest("[data-open-thread]");if(ot){openThreadSheet();return;}
  const th=t.closest("[data-thread]");if(th){openThreadView(Number(th.dataset.thread));return;}
  const rsub=t.closest("[data-reply-submit]");if(rsub){submitReply();return;}
  const rlike=t.closest("[data-reply-like]");if(rlike){toggleReplyLike(Number(rlike.dataset.replyLike));return;}
  const back=t.closest("[data-back-to-forum]");if(back){setView("forum");return;}
  const dash=t.closest("[data-open-dashboard]");if(dash){setView("profile");return;}
  const artOpen=t.closest("[data-open-article]");if(artOpen){openArticle(Number(artOpen.dataset.openArticle));return;}
  const cat=t.closest("[data-cat]");if(cat){selectedCategory=cat.dataset.cat;renderCategoryPills();return;}
  const nav=t.closest("[data-nav]");if(nav){const v=nav.dataset.nav;if(v==="write"){openWriteSheet();return;}setView(v);return;}
  if(t.id==="writeClose"){closeSheet("writeSheet");return;}
  if(t.id==="commentClose"){closeSheet("commentSheet");return;}
  if(t.id==="threadClose"){closeSheet("threadSheet");return;}
  if(t.id==="cPost"){submitComment();return;}
  if(t.id==="threadPost"){submitThread();return;}
  if(t.id==="writePublish"){submitWrite();return;}
  if(t.id==="editClose"){closeSheet("editSheet");return;}
  if(t.id==="editSave"){submitEdit();return;}
  if(t.id==="deleteClose"||t.id==="deleteCancel"){closeSheet("deleteSheet");return;}
  if(t.id==="deleteConfirm"){confirmDelete();return;}
  if(t.id==="nameClose"){closeSheet("nameSheet");return;}
  if(t.id==="nameSave"){submitName();return;}
  if(t.id==="avatarBtn"){setView("profile");return;}
});
/* insert link */
document.addEventListener("click",function(e){
  const b=e.target.closest("[data-insert-link]");
  if(b){const ta=document.getElementById(b.dataset.insertLink);if(ta)addLinkAtCursor(ta);}
});
function renderAll(){renderFeed();renderForumList();renderThreadView();renderWallet();renderProfile();const av=document.getElementById("avatarBtn");if(av)av.textContent=initials(currentAuthor());}

/* boot */
(function boot(){
  const params=new URLSearchParams(location.search);
  const shared=params.get("story")||(location.hash.indexOf("#story=")===0?location.hash.slice(7):"");
  if(shared){renderReader(shared);return;}
  loadAuthorName();
  dataLoad();
  document.body.classList.add("authed");
  setView("home");
  renderAll();
})();
