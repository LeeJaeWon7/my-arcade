// 우리들의 트리 - 정적 파일 서버 + 트리/오너먼트 API
// 외부 패키지 없이 Node.js만으로 동작합니다.  실행: node server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3001;
const ROOT = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'trees.json');

// 메시지 공개 시각: OPEN_AT 환경변수(ISO 형식)가 없으면 올해 12월 25일 0시(한국시간)
// 1월에는 지난 크리스마스를 기준으로 해서 계속 열람 가능하게 둡니다.
function defaultOpenAt() {
  const now = new Date();
  const year = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  return `${year}-12-25T00:00:00+09:00`;
}
const OPEN_AT = new Date(process.env.OPEN_AT || defaultOpenAt());

const SHAPES = ['ball', 'star', 'heart', 'bell', 'candy', 'gift', 'snow', 'sock'];
const COLORS = ['#e63946', '#f4a261', '#ffd166', '#06d6a0', '#4cc9f0', '#4361ee', '#b5179e', '#ffffff'];
// 트리 꾸미기 옵션 (public/js/art.js 의 DECO_OPTIONS 와 같아야 함)
const DECO = {
  tree: ['green', 'mint', 'pink', 'teal', 'snow', 'purple'],
  bg: ['night', 'sky', 'berry', 'space', 'sunset'],
  topper: ['star', 'heart', 'ribbon', 'moon', 'flake', 'none'],
  lights: ['gold', 'rainbow', 'icy', 'none'],
};
// 예전 테마 이름 → 꾸미기 값 (이전에 만든 트리 호환)
const THEME_DECO = {
  forest: { tree: 'green', bg: 'night', topper: 'star', lights: 'gold' },
  snow: { tree: 'mint', bg: 'sky', topper: 'star', lights: 'rainbow' },
  berry: { tree: 'pink', bg: 'berry', topper: 'heart', lights: 'gold' },
  night: { tree: 'teal', bg: 'space', topper: 'moon', lights: 'icy' },
};
// 허용된 값만 골라 base 위에 덮어씀
function cleanDeco(input, base = THEME_DECO.forest) {
  const out = { ...base };
  if (input && typeof input === 'object') {
    for (const k of Object.keys(DECO)) if (DECO[k].includes(input[k])) out[k] = input[k];
  }
  return out;
}
const decoOf = (tree) => tree.deco || THEME_DECO[tree.theme] || THEME_DECO.forest;
const MAX_ORNAMENTS = 500;
const MAX_PER_SEND = 5; // 한 번에 함께 달 수 있는 오너먼트 수

// ---------- 저장소 ----------
let db = { trees: {} };
if (fs.existsSync(DATA_FILE)) {
  try { db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { console.warn('trees.json을 읽지 못해 새로 시작합니다.'); }
}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, DATA_FILE);
  }, 100);
}

const newId = (bytes) => crypto.randomBytes(bytes).toString('base64url');
const isOpen = () => Date.now() >= OPEN_AT.getTime();
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const cleanText = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, max);

// ---------- HTTP 유틸 ----------
function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req, limit = 8 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('TOO_LARGE')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { reject(new Error('BAD_JSON')); }
    });
    req.on('error', reject);
  });
}

// ---------- API ----------
async function createTree(req, res) {
  const body = await readBody(req);
  const name = cleanText(body.name, 12);
  const deco = cleanDeco(body.deco, THEME_DECO[body.theme]);
  if (!name) return sendJson(res, 400, { message: '이름을 입력해 주세요.' });

  let id;
  do { id = newId(6); } while (db.trees[id]);
  const ownerKey = newId(18);
  db.trees[id] = { id, name, deco, ownerKey, createdAt: new Date().toISOString(), ornaments: [] };
  save();
  sendJson(res, 201, { id, ownerKey });
}

function getTree(req, res, id, url) {
  const tree = db.trees[id];
  if (!tree) return sendJson(res, 404, { message: '트리를 찾을 수 없어요.' });
  const isOwner = safeEqual(url.searchParams.get('key') || '', tree.ownerKey);
  const canRead = isOwner && isOpen();
  sendJson(res, 200, {
    id: tree.id,
    name: tree.name,
    deco: decoOf(tree),
    isOwner,
    isOpen: isOpen(),
    openAt: OPEN_AT.toISOString(),
    ornaments: tree.ornaments.map((o) => ({
      id: o.id,
      groupId: o.groupId || o.id,
      shape: o.shape,
      color: o.color,
      from: o.from,
      createdAt: o.createdAt,
      ...(canRead ? { message: o.message } : {}),
    })),
  });
}

async function updateDeco(req, res, id) {
  const tree = db.trees[id];
  if (!tree) return sendJson(res, 404, { message: '트리를 찾을 수 없어요.' });
  const body = await readBody(req);
  if (!safeEqual(body.key || '', tree.ownerKey)) return sendJson(res, 403, { message: '트리 주인만 꾸밀 수 있어요.' });
  tree.deco = cleanDeco(body.deco, decoOf(tree));
  delete tree.theme;
  save();
  sendJson(res, 200, { deco: tree.deco });
}

async function addOrnament(req, res, id) {
  const tree = db.trees[id];
  if (!tree) return sendJson(res, 404, { message: '트리를 찾을 수 없어요.' });
  const body = await readBody(req);
  // items: [{shape, color}, ...] 로 여러 개, 또는 예전 방식 {shape, color} 하나
  const items = Array.isArray(body.items) ? body.items : [{ shape: body.shape, color: body.color }];
  if (items.length < 1 || items.length > MAX_PER_SEND) return sendJson(res, 400, { message: `오너먼트는 한 번에 1~${MAX_PER_SEND}개까지 달 수 있어요.` });
  if (tree.ornaments.length + items.length > MAX_ORNAMENTS) return sendJson(res, 409, { message: '트리가 가득 찼어요!' });
  const from = cleanText(body.from, 10);
  const message = cleanText(body.message, 300);
  if (!items.every((it) => it && SHAPES.includes(it.shape) && COLORS.includes(it.color))) return sendJson(res, 400, { message: '오너먼트를 골라 주세요.' });
  if (!from) return sendJson(res, 400, { message: '보내는 사람 이름을 적어 주세요.' });
  if (!message) return sendJson(res, 400, { message: '메시지를 적어 주세요.' });

  // 함께 보낸 오너먼트는 같은 groupId 와 메시지를 가짐
  const groupId = newId(6);
  const createdAt = new Date().toISOString();
  const index = tree.ornaments.length;
  const ids = items.map(({ shape, color }) => {
    const ornament = { id: newId(6), groupId, shape, color, from, message, createdAt };
    tree.ornaments.push(ornament);
    return ornament.id;
  });
  save();
  sendJson(res, 201, { ids, index });
}

// ---------- 정적 파일 ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};
function serveFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404 Not Found');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
}
function serveStatic(res, url) {
  let filePath;
  try { filePath = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname))); }
  catch { res.writeHead(400); return res.end('Bad Request'); }
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); return res.end('Forbidden'); }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) filePath = path.join(filePath, 'index.html');
  serveFile(res, filePath);
}

// ---------- 라우팅 ----------
http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const p = url.pathname;
    let m;
    try {
      if (p === '/api/trees' && req.method === 'POST') return await createTree(req, res);
      if ((m = p.match(/^\/api\/trees\/([\w-]+)$/)) && req.method === 'GET') return getTree(req, res, m[1], url);
      if ((m = p.match(/^\/api\/trees\/([\w-]+)$/)) && req.method === 'PATCH') return await updateDeco(req, res, m[1]);
      if ((m = p.match(/^\/api\/trees\/([\w-]+)\/ornaments$/)) && req.method === 'POST') return await addOrnament(req, res, m[1]);
      if (p.startsWith('/api/')) return sendJson(res, 404, { message: 'Not Found' });
      if (/^\/t\/[\w-]+\/?$/.test(p)) return serveFile(res, path.join(ROOT, 'tree.html'));
      serveStatic(res, url);
    } catch (err) {
      const status = err.message === 'TOO_LARGE' ? 413 : err.message === 'BAD_JSON' ? 400 : 500;
      if (status === 500) console.error(err);
      sendJson(res, status, { message: status === 500 ? '서버 오류가 발생했어요.' : '잘못된 요청이에요.' });
    }
  })
  .listen(PORT, () => {
    console.log(`우리들의 트리: http://localhost:${PORT}`);
    console.log(`메시지 공개 시각: ${OPEN_AT.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} ${isOpen() ? '(공개됨)' : '(대기 중)'}`);
  });
