// 트리 페이지: /t/:id
const $ = (id) => document.getElementById(id);
const treeId = location.pathname.split('/')[2];
const params = new URLSearchParams(location.search);

// 관리용 링크(#key=...)로 들어오면 키를 이 기기에 저장하고 주소창에서 지움
const hashKey = new URLSearchParams(location.hash.slice(1)).get('key');
if (hashKey) history.replaceState(null, '', location.pathname + location.search);
let ownerKey = hashKey || MyTrees.key(treeId);

let tree = null;
let page = 0;
let highlightIds = [];
let draftDeco = null; // 꾸미기 패널이 열려 있는 동안의 미리보기 값

async function load() {
  const res = await fetch(`/api/trees/${encodeURIComponent(treeId)}?key=${encodeURIComponent(ownerKey)}`);
  if (!res.ok) {
    $('title').textContent = '앗!';
    $('not-found').classList.remove('hidden');
    return;
  }
  tree = await res.json();
  if (tree.isOwner) MyTrees.add({ id: tree.id, name: tree.name, key: ownerKey });
  render();
}

function render() {
  const deco = draftDeco || tree.deco;
  applyDeco(deco);
  document.title = `${tree.name}님의 트리 - 우리들의 트리`;
  $('title').textContent = `${tree.name}님의 트리`;
  const letters = new Set(tree.ornaments.map((o) => o.groupId)).size;
  $('count').textContent = tree.ornaments.length
    ? `오너먼트 ${tree.ornaments.length}개 · 메시지 ${letters}통이 달렸어요`
    : tree.isOwner ? '아직 오너먼트가 없어요. 링크를 공유해 보세요!' : '첫 번째 오너먼트를 달아 주세요!';

  // D-day
  const dday = $('dday');
  dday.classList.remove('hidden');
  if (tree.isOpen) {
    dday.textContent = tree.isOwner ? '🎁 메시지가 열렸어요! 오너먼트를 눌러 보세요' : '🎄 메리 크리스마스!';
  } else {
    const days = Math.ceil((new Date(tree.openAt) - Date.now()) / 86400000);
    dday.textContent = `🎁 메시지 공개까지 D-${Math.max(days, 1)}`;
  }

  // 페이지
  const pages = Math.max(1, Math.ceil(tree.ornaments.length / PER_PAGE));
  page = Math.min(page, pages - 1);
  const slice = tree.ornaments.slice(page * PER_PAGE, (page + 1) * PER_PAGE);
  drawTree($('tree'), slice, { onPick: showOrnament, highlightIds, deco });
  if (draftDeco) drawTree($('deco-preview'), slice, { deco });
  $('pager').classList.toggle('hidden', pages < 2);
  $('page-info').textContent = `${page + 1} / ${pages}`;
  $('prev').disabled = page === 0;
  $('next').disabled = page >= pages - 1;

  $('owner-actions').classList.toggle('hidden', !tree.isOwner);
  $('guest-actions').classList.toggle('hidden', tree.isOwner);
  $('welcome').classList.toggle('hidden', !(tree.isOwner && params.has('new')));
}

$('prev').addEventListener('click', () => { page--; render(); });
$('next').addEventListener('click', () => { page++; render(); });

// ---------- 공유 ----------
const shareUrl = () => `${location.origin}/t/${tree.id}`;
$('share').addEventListener('click', async () => {
  const data = { title: `${tree.name}님의 트리`, text: '내 트리에 오너먼트를 달아 줘! 🎄', url: shareUrl() };
  if (navigator.share) {
    try { await navigator.share(data); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  await copyText(shareUrl());
  toast('링크를 복사했어요! 친구들에게 보내 보세요');
});
$('copy-owner').addEventListener('click', async () => {
  await copyText(`${shareUrl()}#key=${ownerKey}`);
  toast('관리용 링크를 복사했어요. 나만 볼 수 있는 곳에 보관하세요');
});

// ---------- 트리 꾸미기 (주인 전용) ----------
function decoPreviewIcon(kind, id) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'deco-icon');
  if (kind === 'topper') {
    svg.setAttribute('viewBox', '-38 -38 76 76');
    svg.innerHTML = id === 'none' ? '<path d="M-20 -20 L20 20 M20 -20 L-20 20" stroke="currentColor" stroke-width="5" stroke-linecap="round" opacity=".4"/>' : topperMarkup(id);
  } else {
    svg.setAttribute('viewBox', '0 0 34 34');
    const c = { gold: ['#ffd166'], rainbow: RAINBOW, icy: ['#bdf3ff'], none: [] }[id];
    svg.innerHTML = '<path d="M3 12 Q17 26 31 12" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5"/>' +
      [[7, 17], [17, 21], [27, 17]].map(([x, y], i) => c.length ? `<circle cx="${x}" cy="${y}" r="4" fill="${c[(i * 2) % c.length]}"/>` : '').join('');
  }
  return svg;
}

function renderDecoPanel() {
  document.querySelectorAll('[data-deco]').forEach((group) => {
    const kind = group.dataset.deco;
    group.replaceChildren(...DECO_OPTIONS[kind].map((opt) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(draftDeco[kind] === opt.id));
      if (opt.swatch) {
        const dot = document.createElement('span');
        dot.className = 'deco-dot';
        dot.style.background = opt.swatch;
        b.appendChild(dot);
      } else {
        b.appendChild(decoPreviewIcon(kind, opt.id));
      }
      b.append(opt.name);
      b.addEventListener('click', () => {
        draftDeco = { ...draftDeco, [kind]: opt.id };
        render();
        renderDecoPanel();
        group.querySelector('[aria-checked="true"]').focus();
      });
      return b;
    }));
  });
}

function closeDeco() {
  draftDeco = null;
  $('deco-panel').classList.add('hidden');
  $('open-deco').setAttribute('aria-expanded', 'false');
  render();
}

$('open-deco').addEventListener('click', () => {
  if (draftDeco) return closeDeco();
  draftDeco = { ...tree.deco };
  $('deco-error').textContent = '';
  $('deco-panel').classList.remove('hidden');
  $('open-deco').setAttribute('aria-expanded', 'true');
  renderDecoPanel();
  render();
  $('deco-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('deco-cancel').addEventListener('click', closeDeco);
$('deco-save').addEventListener('click', async () => {
  const btn = $('deco-save');
  btn.disabled = true;
  try {
    const res = await fetch(`/api/trees/${encodeURIComponent(tree.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: ownerKey, deco: draftDeco }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message);
    tree.deco = data.deco;
    closeDeco();
    toast('트리를 새로 꾸몄어요! ✨');
  } catch (ex) {
    $('deco-error').textContent = ex.message || '저장하지 못했어요. 다시 시도해 주세요.';
  } finally {
    btn.disabled = false;
  }
});

// ---------- 오너먼트 보기 ----------
function showOrnament(o) {
  // 함께 보낸 오너먼트를 모두 보여 줌
  const group = tree.ornaments.filter((x) => x.groupId === o.groupId);
  const size = group.length > 1 ? 52 : 72;
  $('view-icon').replaceChildren(...group.map((x) => ornamentIcon(x.shape, x.color, size)));
  $('view-title').textContent = group.length > 1
    ? `${o.from}님의 오너먼트 ${group.length}개`
    : `${o.from}님의 ${SHAPE_NAMES[o.shape] || '오너먼트'}`;
  const box = $('view-content');
  box.replaceChildren();
  if (o.message !== undefined) {
    const letter = document.createElement('div');
    letter.className = 'letter';
    letter.textContent = o.message;
    const from = document.createElement('div');
    from.className = 'letter-from';
    from.textContent = `- ${o.from} 드림`;
    box.append(letter, from);
  } else {
    const p = document.createElement('p');
    p.className = 'notice center';
    p.style.margin = '0 0 16px';
    if (!tree.isOwner) p.textContent = '메시지는 트리 주인만 읽을 수 있어요.';
    else {
      const d = new Date(tree.openAt);
      p.textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 크리스마스에 메시지가 열려요. 조금만 기다려 주세요!`;
    }
    box.append(p);
  }
  $('view-dialog').showModal();
}

// ---------- 오너먼트 달기 ----------
const MAX_PER_SEND = 5;
let basket = [{ shape: 'ball', color: COLORS[0] }]; // 한 번에 보낼 오너먼트들
let current = 0; // 바구니에서 지금 고치는 오너먼트
let pick = basket[0];

function selectItem(i) {
  current = i;
  pick = basket[i];
  renderPickers();
}

function renderTray() {
  const tray = $('tray');
  const items = basket.map((it, i) => {
    const wrap = document.createElement('div');
    wrap.className = 'tray-item';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tray-pick';
    b.setAttribute('aria-pressed', String(i === current));
    b.setAttribute('aria-label', `${i + 1}번째 오너먼트 (${SHAPE_NAMES[it.shape]})`);
    b.appendChild(ornamentIcon(it.shape, it.color, 46));
    b.addEventListener('click', () => { selectItem(i); tray.querySelectorAll('.tray-pick')[i].focus(); });
    wrap.appendChild(b);
    if (basket.length > 1) {
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'tray-remove';
      x.textContent = '×';
      x.setAttribute('aria-label', `${i + 1}번째 오너먼트 빼기`);
      x.addEventListener('click', () => {
        basket.splice(i, 1);
        selectItem(Math.min(current >= i && current > 0 ? current - 1 : current, basket.length - 1));
        tray.querySelectorAll('.tray-pick')[current].focus();
      });
      wrap.appendChild(x);
    }
    return wrap;
  });
  if (basket.length < MAX_PER_SEND) {
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'tray-add';
    add.textContent = '+';
    add.setAttribute('aria-label', '오너먼트 하나 더 담기');
    add.addEventListener('click', () => {
      // 아직 안 쓴 모양으로 하나 더
      const used = basket.map((b) => b.shape);
      const shape = SHAPES.find((s) => !used.includes(s)) || pick.shape;
      basket.push({ shape, color: COLORS[(COLORS.indexOf(pick.color) + 2) % COLORS.length] });
      selectItem(basket.length - 1);
      tray.querySelectorAll('.tray-pick')[current].focus();
    });
    items.push(add);
  }
  tray.replaceChildren(...items);
  $('tray-count').textContent = basket.length;
  $('add-submit').textContent = basket.length > 1 ? `트리에 ${basket.length}개 달기` : '트리에 달기';
}

function renderPickers() {
  renderTray();
  $('shapes').replaceChildren(...SHAPES.map((s) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(s === pick.shape));
    b.append(ornamentIcon(s, pick.color, 34), SHAPE_NAMES[s]);
    b.addEventListener('click', () => { pick.shape = s; renderPickers(); $('shapes').querySelector('[aria-checked="true"]').focus(); });
    return b;
  }));
  $('colors').replaceChildren(...COLORS.map((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.style.background = c;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', `색깔 ${i + 1}`);
    b.setAttribute('aria-checked', String(c === pick.color));
    b.addEventListener('click', () => { pick.color = c; renderPickers(); $('colors').querySelector('[aria-checked="true"]').focus(); });
    return b;
  }));
}

$('open-add').addEventListener('click', () => {
  renderPickers();
  $('add-error').textContent = '';
  $('add-dialog').showModal();
});
$('message').addEventListener('input', (e) => { $('msg-count').textContent = e.target.value.length; });

$('add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const from = $('from').value.trim();
  const message = $('message').value.trim();
  const err = $('add-error');
  if (!from) { err.textContent = '보내는 사람 이름을 적어 주세요.'; $('from').focus(); return; }
  if (!message) { err.textContent = '메시지를 적어 주세요.'; $('message').focus(); return; }

  const btn = $('add-submit');
  btn.disabled = true;
  err.textContent = '';
  try {
    const res = await fetch(`/api/trees/${encodeURIComponent(tree.id)}/ornaments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: basket, from, message }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message);
    $('add-dialog').close();
    $('message').value = '';
    $('msg-count').textContent = '0';
    highlightIds = data.ids;
    basket = [{ shape: 'ball', color: COLORS[0] }];
    selectItem(0);
    page = Math.floor(data.index / PER_PAGE);
    await load();
    toast(`${tree.name}님의 트리에 오너먼트 ${data.ids.length}개를 달았어요! 🎄`);
  } catch (ex) {
    err.textContent = ex.message || '오너먼트를 달지 못했어요. 다시 시도해 주세요.';
  } finally {
    btn.disabled = false;
  }
});

// 모달 닫기 버튼 / 바깥 클릭
document.querySelectorAll('dialog').forEach((d) => {
  d.addEventListener('click', (e) => {
    if (e.target === d || e.target.closest('[data-close]')) d.close();
  });
});

startSnow();
load();
