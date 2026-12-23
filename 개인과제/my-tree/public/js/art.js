// 트리와 오너먼트를 SVG로 그리는 공용 코드 (index.html, tree.html 에서 사용)
const SVG_NS = 'http://www.w3.org/2000/svg';

const SHAPES = ['ball', 'star', 'heart', 'bell', 'candy', 'gift', 'snow', 'sock'];
const SHAPE_NAMES = { ball: '방울', star: '별', heart: '하트', bell: '종', candy: '사탕', gift: '선물', snow: '눈송이', sock: '양말' };
const COLORS = ['#e63946', '#f4a261', '#ffd166', '#06d6a0', '#4cc9f0', '#4361ee', '#b5179e', '#ffffff'];
const PER_PAGE = 25;

// ---------- 트리 꾸미기 옵션 (server.js 의 DECO 와 같아야 함) ----------
const DECO_OPTIONS = {
  tree: [
    { id: 'green', name: '초록', swatch: '#3aa35f' },
    { id: 'mint', name: '민트', swatch: '#a9d3c3' },
    { id: 'pink', name: '분홍', swatch: '#f49cbb' },
    { id: 'teal', name: '청록', swatch: '#2b8a8a' },
    { id: 'snow', name: '눈 덮인', swatch: '#eef4f8' },
    { id: 'purple', name: '보라', swatch: '#8f6fd0' },
  ],
  bg: [
    { id: 'night', name: '겨울밤', swatch: 'linear-gradient(#0d2236, #1c4a5a)' },
    { id: 'sky', name: '눈 오는 날', swatch: 'linear-gradient(#bcd9ee, #eef6fd)' },
    { id: 'berry', name: '와인', swatch: 'linear-gradient(#2e0b22, #6e1d45)' },
    { id: 'space', name: '별밤', swatch: 'linear-gradient(#04061a, #18204d)' },
    { id: 'sunset', name: '노을', swatch: 'linear-gradient(#ff9e8f, #ffd8a8)' },
  ],
  topper: [
    { id: 'star', name: '별' }, { id: 'heart', name: '하트' }, { id: 'ribbon', name: '리본' },
    { id: 'moon', name: '달' }, { id: 'flake', name: '눈꽃' }, { id: 'none', name: '없음' },
  ],
  lights: [
    { id: 'gold', name: '금빛 줄' }, { id: 'rainbow', name: '무지개 전구' },
    { id: 'icy', name: '얼음 전구' }, { id: 'none', name: '없음' },
  ],
};
const DEFAULT_DECO = { tree: 'green', bg: 'night', topper: 'star', lights: 'gold' };

// 배경·트리 색은 body 클래스로, 장식은 drawTree 에서 그림
function applyDeco(deco) {
  document.body.className = `bg-${deco.bg} tree-${deco.tree}`;
}

function topperMarkup(topper) {
  switch (topper) {
    case 'none': return '';
    case 'heart':
      return `<path class="glow" d="M0 26 C-36 4 -28 -26 -11 -26 C-4 -26 0 -21 0 -15 C0 -21 4 -26 11 -26 C28 -26 36 4 0 26Z" fill="#ff5d8f" stroke="#fff" stroke-width="2"/>`;
    case 'ribbon':
      return `<path d="M-4 4 L-18 30 L-10 28 L-6 36 L2 8 Z M4 4 L18 30 L10 28 L6 36 L-2 8 Z" fill="#c1121f"/>
        <path d="M-2 0 C-20 -22 -36 -8 -30 4 C-26 12 -12 8 -2 2 Z M2 0 C20 -22 36 -8 30 4 C26 12 12 8 2 2 Z" fill="#e63946" stroke="#9d0208" stroke-width="1.5"/>
        <circle r="7" fill="#e63946" stroke="#9d0208" stroke-width="1.5"/>`;
    case 'moon':
      return `<path class="glow" d="M10 -26 A27 27 0 1 0 22 16 A21 21 0 1 1 10 -26 Z" fill="#fff3b0"/>`;
    case 'flake': {
      let arms = '';
      for (let i = 0; i < 3; i++) arms += `<g transform="rotate(${i * 60})"><path d="M0 -28 V28 M-8 -20 L0 -13 L8 -20 M-8 20 L0 13 L8 20"/></g>`;
      return `<g class="glow" stroke="#e6f9ff" stroke-width="4.5" stroke-linecap="round" fill="none">${arms}</g>`;
    }
    case 'star':
    default:
      return `<polygon class="glow" points="${starPoints(30, 13)}" fill="var(--star)"/>`;
  }
}

// 가랜드 곡선 (시작, 조절점, 끝)과 그 위에 놓을 전구 수
const GARLANDS = [
  [[140, 184], [200, 214], [262, 182], 7],
  [[98, 290], [200, 330], [304, 288], 9],
  [[60, 404], [200, 446], [344, 402], 11],
];
const RAINBOW = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#c77dff'];

function lightsMarkup(lights) {
  if (lights === 'none') return '';
  const paths = GARLANDS.map(([a, c, b]) => `M${a} Q${c} ${b}`).join(' ');
  if (lights === 'gold') return `<path class="garland" d="${paths}"/>`;
  let bulbs = '';
  let n = 0;
  for (const [a, c, b, count] of GARLANDS) {
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count, u = 1 - t;
      const x = u * u * a[0] + 2 * u * t * c[0] + t * t * b[0];
      const y = u * u * a[1] + 2 * u * t * c[1] + t * t * b[1];
      const color = lights === 'icy' ? '#bdf3ff' : RAINBOW[n % RAINBOW.length];
      bulbs += `<circle class="bulb" cx="${x.toFixed(1)}" cy="${(y + 3).toFixed(1)}" r="4.2" fill="${color}" style="--c:${color};animation-delay:${(n % 4) * 0.4}s"/>`;
      n++;
    }
  }
  return `<path class="wire" d="${paths}"/>${bulbs}`;
}

// 트리 위 오너먼트 자리 (viewBox 0 0 400 520 기준)
const SLOTS = [
  [200, 112],
  [172, 160], [228, 160],
  [148, 212], [200, 218], [252, 212],
  [124, 264], [175, 270], [225, 270], [276, 264],
  [134, 316], [178, 322], [222, 322], [266, 316],
  [98, 366], [149, 372], [200, 368], [251, 372], [302, 366],
  [74, 414], [124, 420], [174, 416], [226, 416], [276, 420], [326, 414],
];

function starPoints(R, r, n = 5) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 ? r : R;
    const a = (Math.PI / n) * i - Math.PI / 2;
    pts.push(`${(Math.cos(a) * rad).toFixed(1)},${(Math.sin(a) * rad).toFixed(1)}`);
  }
  return pts.join(' ');
}

// 각 모양의 SVG 조각. 좌표는 (0,0) 중심, 반지름 약 18
function shapeMarkup(shape, color) {
  if (!COLORS.includes(color)) color = COLORS[0];
  const line = 'stroke="rgba(0,0,0,.28)" stroke-width="1.2"';
  const shine = '<ellipse cx="-5" cy="-6" rx="4" ry="2.6" fill="#fff" opacity=".55" transform="rotate(-35 -5 -6)"/>';
  switch (shape) {
    case 'star':
      return `<polygon points="${starPoints(19, 8.5)}" fill="${color}" ${line} stroke-linejoin="round"/>`;
    case 'heart':
      return `<path d="M0 15 C-21 1 -16 -15 -6 -15 C-2 -15 0 -12 0 -9 C0 -12 2 -15 6 -15 C16 -15 21 1 0 15Z" fill="${color}" ${line}/>${shine}`;
    case 'bell':
      return `<circle cx="0" cy="12" r="3.6" fill="#d4a017"/>
        <path d="M-15 10 C-12 6 -11 2 -11 -4 C-11 -11 -6 -15 0 -15 C6 -15 11 -11 11 -4 C11 2 12 6 15 10Z" fill="${color}" ${line}/>
        <rect x="-2" y="-19" width="4" height="5" rx="1.5" fill="#d4a017"/>${shine}`;
    case 'candy':
      return `<path d="M-9 0 L-19 -8 L-17 0 L-19 8Z M9 0 L19 -8 L17 0 L19 8Z" fill="${color}" ${line}/>
        <circle r="10.5" fill="${color}" ${line}/>
        <path d="M-6 -7 Q1 0 -6 7 M1 -9.5 Q8 0 1 9.5" stroke="#fff" stroke-width="2.4" fill="none" opacity=".8" stroke-linecap="round"/>`;
    case 'gift':
      return `<rect x="-13" y="-8" width="26" height="22" rx="2" fill="${color}" ${line}/>
        <rect x="-2.5" y="-8" width="5" height="22" fill="#ffd166"/>
        <rect x="-13" y="-1" width="26" height="4.5" fill="#ffd166"/>
        <ellipse cx="-5" cy="-12" rx="5.5" ry="3.5" fill="none" stroke="#ffd166" stroke-width="2.6"/>
        <ellipse cx="5" cy="-12" rx="5.5" ry="3.5" fill="none" stroke="#ffd166" stroke-width="2.6"/>`;
    case 'snow': {
      let arms = '';
      for (let i = 0; i < 3; i++) {
        arms += `<g transform="rotate(${i * 60})"><path d="M0 -17 V17 M-5 -13 L0 -9 L5 -13 M-5 13 L0 9 L5 13"/></g>`;
      }
      return `<circle r="17" fill="rgba(255,255,255,.18)"/>
        <g stroke="rgba(0,0,0,.3)" stroke-width="5.5" stroke-linecap="round" fill="none">${arms}</g>
        <g stroke="${color}" stroke-width="3.2" stroke-linecap="round" fill="none">${arms}</g>`;
    }
    case 'sock':
      return `<path d="M-6 -11 H8 V4 C8 11 4 16 -3 16 H-11 C-17 16 -17 8 -12 6 L-6 3Z" fill="${color}" ${line}/>
        <rect x="-8" y="-17" width="18" height="7" rx="3" fill="#fff" ${line}/>`;
    case 'ball':
    default:
      return `<rect x="-3.5" y="-20" width="7" height="5" rx="1.5" fill="#d4a017"/>
        <circle r="15.5" fill="${color}" ${line}/>
        <path d="M-15 2 Q0 8 15 2" stroke="#fff" stroke-width="2" fill="none" opacity=".45"/>${shine}`;
  }
}

// 오너먼트 하나를 <svg> 아이콘으로 (선택 버튼, 미리보기용)
function ornamentIcon(shape, color, size = 44) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '-22 -22 44 44');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.innerHTML = shapeMarkup(shape, color);
  return svg;
}

// 트리 본체 SVG. ornaments 배열을 받아 자리에 배치하고 onPick(ornament) 호출
function drawTree(container, ornaments = [], { onPick, highlightIds = [], deco = DEFAULT_DECO } = {}) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 400 520');
  svg.setAttribute('class', 'tree-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `오너먼트 ${ornaments.length}개가 달린 트리`);
  svg.innerHTML = `
    <ellipse cx="200" cy="478" rx="180" ry="26" class="ground"/>
    <rect x="178" y="410" width="44" height="62" rx="6" class="trunk"/>
    <path class="tier tier3" d="M200 215 L372 418 Q200 446 28 418 Z"/>
    <path class="tier tier2" d="M200 125 L330 300 Q200 324 70 300 Z"/>
    <path class="tier tier1" d="M200 58 L288 190 Q200 210 112 190 Z"/>
    <g class="lights">${lightsMarkup(deco.lights)}</g>
    <g class="top-star" transform="translate(200 52)">${topperMarkup(deco.topper)}</g>
    <g class="ornaments"></g>`;

  const layer = svg.querySelector('.ornaments');
  ornaments.forEach((o, i) => {
    const [x, y] = SLOTS[i % SLOTS.length];
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', 'ornament' + (highlightIds.includes(o.id) ? ' is-new' : ''));
    g.setAttribute('transform', `translate(${x} ${y})`);
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'button');
    g.setAttribute('aria-label', `${o.from}님의 ${SHAPE_NAMES[o.shape] || '오너먼트'}`);
    g.style.setProperty('--delay', `${(i % SLOTS.length) * 40}ms`);

    const inner = document.createElementNS(SVG_NS, 'g');
    inner.setAttribute('class', 'ornament-body');
    inner.innerHTML = shapeMarkup(o.shape, o.color);
    g.appendChild(inner);

    const label = document.createElementNS(SVG_NS, 'text');
    label.setAttribute('y', '31');
    label.setAttribute('class', 'ornament-label');
    label.textContent = o.from;
    g.appendChild(label);

    if (onPick) {
      g.addEventListener('click', () => onPick(o));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(o); }
      });
    }
    layer.appendChild(g);
  });

  container.replaceChildren(svg);
  return svg;
}

// 배경 눈 내리기
function startSnow() {
  const canvas = document.createElement('canvas');
  canvas.className = 'snow-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = canvas.getContext('2d');
  let w, h, flakes;
  const resize = () => {
    w = canvas.width = innerWidth;
    h = canvas.height = innerHeight;
    flakes = Array.from({ length: Math.min(90, Math.floor(w / 12)) }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: 1 + Math.random() * 2.6,
      s: 0.3 + Math.random() * 0.9, d: Math.random() * Math.PI * 2,
    }));
  };
  resize();
  addEventListener('resize', resize);
  (function tick() {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--flake') || '#fff';
    for (const f of flakes) {
      f.y += f.s; f.d += 0.01; f.x += Math.sin(f.d) * 0.4;
      if (f.y > h + 5) { f.y = -5; f.x = Math.random() * w; }
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
    }
    requestAnimationFrame(tick);
  })();
}

// 내가 만든 트리 목록 (localStorage)
const MyTrees = {
  list() { try { return JSON.parse(localStorage.getItem('myTrees') || '[]'); } catch { return []; } },
  add(t) { const all = this.list().filter((x) => x.id !== t.id); all.unshift(t); localStorage.setItem('myTrees', JSON.stringify(all)); },
  key(id) { return this.list().find((x) => x.id === id)?.key || ''; },
};

function toast(msg) {
  let el = document.querySelector('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2200);
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
}
