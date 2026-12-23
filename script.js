{
// =====================================================
// 방명록
//  - claude.ai에 올린 페이지: 서버(db)에 저장 → 페이지를 여는 모든 사람이 함께 봄
//    guestbook/<사용자 id> 문서 하나에 그 사람의 글 목록(entries)을 담음
//    (규칙: 모두 읽기 · 각자 자기 문서만 쓰기 · 주인은 모든 글 정리 가능)
//  - 파일을 더블클릭해서 연 경우: 이 브라우저(localStorage)에만 저장
// =====================================================
const STORE_KEY = 'portfolio-guestbook';
const MAX_PER_PERSON = 20;
const $ = id => document.getElementById(id);
const form = $('guestForm'), nickEl = $('nick'), msgEl = $('msg'), countEl = $('msgCount');
const errorEl = $('formError'), listEl = $('entries'), totalEl = $('guestTotal'), noteEl = $('guestNote');
const submitBtn = form.querySelector('button');

let mode = 'local';              // 'local' | 'shared'
let db = null, me = null, amOwner = false;
let sharedDocs = [];             // [{ uid, entries: [...] }]
let loaded = false, loadTimer = 0;

// ---------- 로컬(파일로 열었을 때) ----------
function loadLocal() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; } catch { return []; }
}
function saveLocal(list) { try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch {} }

// ---------- 화면 그리기 ----------
const FACE_COLORS = ['#C9864A', '#7A9E7E', '#6C8EBF', '#B5739D', '#D4A04C', '#8C7AB8', '#5FA8A0'];
function faceColor(name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return FACE_COLORS[h % FACE_COLORS.length];
}
function formatDate(ts) {
  const d = new Date(ts), pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
// 서버에서 온 값은 다른 사람이 쓴 것이므로 모양을 확인하고 문자열로만 다룸
function clean(e, uid) {
  if (!e || typeof e !== 'object') return null;
  const nick = String(e.nick ?? '').slice(0, 20), msg = String(e.msg ?? '').slice(0, 200);
  const at = Number(e.at) || 0;
  if (!nick || !msg) return null;
  return { id: String(e.id ?? at), nick, msg, at, uid };
}
function allEntries() {
  if (mode === 'local') return loadLocal().map(e => clean(e, null)).filter(Boolean);
  const out = [];
  sharedDocs.forEach(d => (Array.isArray(d.entries) ? d.entries : []).forEach(e => { const c = clean(e, d.uid); if (c) out.push(c); }));
  return out.sort((a, b) => b.at - a.at);     // 최신 글이 위로
}
const canDelete = e => mode === 'local' || e.uid === me || amOwner;

function render() {
  const list = allEntries();
  totalEl.textContent = list.length;
  listEl.innerHTML = '';
  if (mode === 'shared' && !loaded) {
    listEl.innerHTML = '<div class="empty">방명록을 불러오는 중이에요…</div>';
    return;
  }
  if (!list.length) {
    listEl.innerHTML = '<div class="empty">아직 남겨진 글이 없어요.<br>첫 번째 방명록을 남겨 주세요! 😊</div>';
    return;
  }
  list.forEach(entry => {
    const item = document.createElement('div');
    item.className = 'entry';
    const face = document.createElement('div');
    face.className = 'face';
    face.style.background = faceColor(entry.nick);
    face.textContent = [...entry.nick][0];
    const body = document.createElement('div');
    const who = document.createElement('div');
    who.className = 'who';
    who.textContent = entry.nick;
    const when = document.createElement('span');
    when.className = 'when';
    when.textContent = formatDate(entry.at) + (mode === 'shared' && entry.uid === me ? ' · 내 글' : '');
    who.appendChild(when);
    const msg = document.createElement('div');
    msg.className = 'msg';
    msg.textContent = entry.msg;
    body.append(who, msg);
    item.append(face, body);
    if (canDelete(entry)) {
      const del = document.createElement('button');
      del.className = 'del';
      del.title = '삭제';
      del.textContent = '×';
      del.addEventListener('click', () => askDelete(entry, item));
      item.appendChild(del);
    } else {
      item.appendChild(document.createElement('span'));
    }
    listEl.appendChild(item);
  });
}

// 삭제 확인 (페이지 안에서 직접: claude.ai에서는 confirm 창이 막혀 있음)
function askDelete(entry, item) {
  if (item.querySelector('.confirm')) return;
  const box = document.createElement('div');
  box.className = 'confirm';
  const yes = document.createElement('button');
  yes.textContent = '삭제';
  yes.className = 'yes';
  const no = document.createElement('button');
  no.textContent = '취소';
  box.append('이 글을 삭제할까요?', yes, no);
  item.children[1].appendChild(box);
  no.addEventListener('click', () => box.remove());
  yes.addEventListener('click', async () => {
    yes.disabled = no.disabled = true;
    try { await removeEntry(entry); } catch (err) { showError(errText(err)); box.remove(); }
  });
}

function showError(text) { errorEl.textContent = text; errorEl.style.display = text ? 'block' : 'none'; }
function errText(err) {
  if (err?.code === 'invalid_argument') { setReadOnly(); return '글을 남길 권한이 없어요. 페이지 주인에게 참여(Contributor) 권한을 요청해 주세요.'; }
  if (err?.code === 'quota_exceeded') return '방명록 저장 공간이 가득 찼어요. 페이지 주인에게 알려 주세요.';
  return '저장하지 못했어요. 잠시 후 다시 시도해 주세요.';
}
function setReadOnly(text = '이 페이지에서는 방명록을 읽기만 할 수 있어요. 글을 남기려면 페이지 주인에게 참여(Contributor) 권한을 요청해 주세요.') {
  [nickEl, msgEl, submitBtn].forEach(el => { el.disabled = true; });
  noteEl.textContent = text;
}

// ---------- 저장 · 삭제 ----------
async function addEntry(nick, msg) {
  const entry = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nick, msg, at: Date.now() };
  if (mode === 'local') { const list = loadLocal(); list.unshift(entry); saveLocal(list); render(); return; }
  const ref = db.doc('guestbook/' + me);
  const snap = await ref.get();
  const entries = snap.exists && Array.isArray(snap.data().entries) ? [...snap.data().entries] : [];
  if (entries.length >= MAX_PER_PERSON) throw { code: 'mine_full' };
  entries.unshift(entry);
  await ref.set({ entries });
}
async function removeEntry(entry) {
  if (mode === 'local') { saveLocal(loadLocal().filter(e => String(e.id) !== entry.id)); render(); return; }
  const ref = db.doc('guestbook/' + entry.uid);
  const snap = await ref.get();
  if (!snap.exists) return;
  const entries = (Array.isArray(snap.data().entries) ? snap.data().entries : []).filter(e => String(e?.id ?? e?.at) !== entry.id);
  if (entries.length) await ref.set({ entries });
  else await ref.delete();
}

msgEl.addEventListener('input', () => { countEl.textContent = msgEl.value.length; });

form.addEventListener('submit', async e => {
  e.preventDefault();
  const nick = nickEl.value.trim(), msg = msgEl.value.trim();
  if (!nick || !msg) {
    showError(!nick ? '닉네임을 적어 주세요.' : '소감을 적어 주세요.');
    (!nick ? nickEl : msgEl).focus();
    return;
  }
  if (mode === 'shared' && !me) { showError('로그인한 사람만 글을 남길 수 있어요.'); return; }
  showError('');
  submitBtn.disabled = true;
  submitBtn.textContent = '저장 중…';
  try {
    await addEntry(nick, msg);
    msgEl.value = '';
    countEl.textContent = '0';
  } catch (err) {
    showError(err?.code === 'mine_full' ? `한 사람당 ${MAX_PER_PERSON}개까지 남길 수 있어요. 예전 글을 지우고 다시 써 주세요.` : errText(err));
  } finally {
    if (!nickEl.disabled) submitBtn.disabled = false;
    submitBtn.textContent = '남기기 ✍️';
  }
});

// ---------- 서버(db) 연결 ----------
async function connectShared() {
  const [d, u] = await Promise.all([claude.use('db'), claude.use('user')]);
  if (!d) {                                   // 로그인하지 않았거나 db를 쓸 수 없는 화면
    mode = 'shared'; loaded = true;
    setReadOnly('claude.ai에 로그인하면 방명록을 보고 남길 수 있어요.');
    render();
    return;
  }
  db = d; mode = 'shared';
  if (u) {
    me = await u.id();
    amOwner = (await u.isOwner()) ?? false;
    const cw = await u.can('data.write');
    if (cw === false || !me) setReadOnly();
  }
  noteEl.textContent = '방명록은 서버에 저장되어 이 페이지를 여는 모든 사람이 함께 봐요.';
  render();
  loadTimer = setTimeout(() => {
    if (!loaded) listEl.innerHTML = '<div class="empty">방명록 서버에 아직 연결하지 못했어요. 잠시 후 다시 확인해 주세요.</div>';
  }, 10000);
  db.collection('guestbook').onSnapshot(snap => {
    sharedDocs = snap.docs.map(s => ({ uid: s.id, entries: s.data()?.entries }));
    if (!snap.metadata.fromCache) { loaded = true; clearTimeout(loadTimer); }
    else if (snap.size) loaded = true;
    render();
  }, err => {
    clearTimeout(loadTimer);
    loaded = true;
    render();
    noteEl.textContent = '방명록 서버 연결이 끊겼어요. 페이지를 다시 열어 주세요.';
  });
}

if (window.claude?.use) {
  // claude.ai 안에서는 작품을 같은 화면에서 열기 (새 창 열기가 막혀 있음)
  document.querySelectorAll('a[target="_blank"]').forEach(a => a.removeAttribute('target'));
  noteEl.textContent = '방명록 서버에 연결하는 중이에요…';
  mode = 'shared';
  render();
  connectShared().catch(() => { mode = 'local'; noteEl.textContent = '서버에 연결하지 못해 이 브라우저에만 저장돼요.'; render(); });
} else {
  noteEl.textContent = '지금은 파일로 열어서 이 브라우저에만 저장돼요. claude.ai에 올린 페이지에서는 모두와 함께 봐요.';
  render();
}

// ---------- 메뉴: 지금 보고 있는 섹션 강조 ----------
const links = [...document.querySelectorAll('.site-nav__menu a[href^="#"]')];
const observer = new IntersectionObserver(entries => {
  entries.forEach(en => {
    if (en.isIntersecting) links.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + en.target.id));
  });
}, { rootMargin: '-45% 0px -50% 0px' });
['about', 'works', 'guestbook'].forEach(id => observer.observe($(id)));
}
