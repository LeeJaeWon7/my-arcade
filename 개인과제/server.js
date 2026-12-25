// 부동산 정보 사이트 - 정적 파일 서버 + 공공데이터 API 프록시
// 외부 패키지 없이 Node.js만으로 동작합니다.  실행: node server.js
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, 'public');

// .env 파일에서 서비스 키 읽기 (DATA_GO_KR_KEY=...)
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
loadEnv();

const SERVICE_KEY = (process.env.DATA_GO_KR_KEY || '').trim();

// 국토교통부 아파트 매매 실거래가 상세 자료 (이름이 비슷한 '아파트 매매 실거래가 자료'와는 활용신청이 따로다)
const API_URL = 'https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev';

// 화면에서 고를 수 있는 지역만 조회를 허용한다 (모르는 사람이 인증키 호출 한도를 써버리지 않도록)
const REGIONS = new Function(`${fs.readFileSync(path.join(ROOT, 'js/regions.js'), 'utf8')}; return REGIONS;`)();
const LAWD_CODES = new Set(Object.values(REGIONS).flatMap((map) => Object.values(map)));

// 실거래가 공개가 시작된 2006년 1월부터 이번 달(한국 시간)까지만 조회 가능
function isValidMonth(ymd) {
  if (!/^\d{4}(0[1-9]|1[0-2])$/.test(ymd)) return false;
  const thisMonth = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 7).replace('-', '');
  return ymd >= '200601' && ymd <= thisMonth;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

// 같은 지역·월을 다시 물어보면 1시간 동안은 저장해 둔 응답을 사용 (공공 API 하루 호출 한도 절약)
const CACHE_MS = 60 * 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map();
const pending = new Map(); // 여러 명이 동시에 같은 자료를 요청하면 한 번만 불러온다

function sendXml(res, status, text, cacheable) {
  res.writeHead(status, {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': cacheable ? 'public, max-age=600' : 'no-store',
  });
  res.end(text);
}

// 공공 API는 보통 2초 안에 답하지만 가끔 아예 응답이 없어서, 짧게 기다리고 최대 4번 시도한다
async function fetchText(target) {
  for (let attempt = 1; ; attempt++) {
    try {
      const upstream = await fetch(target, { signal: AbortSignal.timeout(4000) });
      return { ok: upstream.ok, text: await upstream.text() };
    } catch (err) {
      if (attempt === 4) throw err;
    }
  }
}

// 정상 응답의 resultCode는 000
const isOk = (page) => page.ok && /<resultCode>\s*0+\s*<\/resultCode>/.test(page.text);

// 한 번에 1000건까지만 받을 수 있어서, 거래가 더 많은 달은 다음 쪽도 받아 하나로 합친다
const PAGE_SIZE = 1000;
async function fetchAllPages(target) {
  const first = await fetchText(`${target}&pageNo=1&numOfRows=${PAGE_SIZE}`);
  if (!isOk(first)) return first;
  const total = Number(first.text.match(/<totalCount>\s*(\d+)/)?.[1] || 0);
  let more = '';
  for (let page = 2; page <= Math.ceil(total / PAGE_SIZE); page++) {
    const next = await fetchText(`${target}&pageNo=${page}&numOfRows=${PAGE_SIZE}`);
    if (!isOk(next)) return next; // 일부만 받은 자료를 전체인 것처럼 보여주지 않는다
    more += (next.text.match(/<item>[\s\S]*?<\/item>/g) || []).join('');
  }
  return { ok: true, text: first.text.replace('</items>', () => `${more}</items>`) };
}

async function handleAptTrade(req, res, url) {
  const lawd = url.searchParams.get('lawd') || '';
  const ymd = url.searchParams.get('ymd') || '';
  if (!LAWD_CODES.has(lawd) || !isValidMonth(ymd)) {
    return sendJson(res, 400, { error: 'BAD_PARAMS', message: '조회할 수 없는 지역이거나 기간입니다. (2006년 1월부터 이번 달까지)' });
  }
  if (!SERVICE_KEY) {
    return sendJson(res, 503, { error: 'NO_KEY', message: '서버에 공공데이터포털 서비스 키가 설정되지 않았습니다. .env 파일을 확인하세요.' });
  }
  const cacheKey = `${lawd}-${ymd}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_MS) return sendXml(res, 200, hit.text, true);

  // 포털의 "Encoding" 키(이미 % 인코딩됨)와 "Decoding" 키 모두 허용
  const key = /%[0-9A-Fa-f]{2}/.test(SERVICE_KEY) ? SERVICE_KEY : encodeURIComponent(SERVICE_KEY);
  const target = `${API_URL}?serviceKey=${key}&LAWD_CD=${lawd}&DEAL_YMD=${ymd}`;

  try {
    if (!pending.has(cacheKey)) {
      pending.set(cacheKey, fetchAllPages(target).finally(() => pending.delete(cacheKey)));
    }
    const upstream = await pending.get(cacheKey);
    const { text } = upstream;
    const ok = isOk(upstream); // 키 오류 같은 실패 응답은 저장하지 않는다
    if (ok) {
      cache.delete(cacheKey);
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
      cache.set(cacheKey, { at: Date.now(), text });
    }
    sendXml(res, upstream.ok ? 200 : 502, text, ok);
  } catch (err) {
    sendJson(res, 502, { error: 'UPSTREAM', message: `공공데이터 API 호출 실패: ${err.message}` });
  }
}

function serveStatic(req, res, url) {
  let filePath = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404 Not Found');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/status') return sendJson(res, 200, { hasKey: Boolean(SERVICE_KEY) });
  if (url.pathname === '/api/apt-trade') return handleAptTrade(req, res, url);
  serveStatic(req, res, url);
}

http
  .createServer((req, res) => {
    // 잘못된 주소 하나 때문에 서버 전체가 꺼지지 않도록, 요청 처리 중 오류는 여기서 끝낸다
    handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('400 Bad Request');
    });
  })
  .listen(PORT, () => {
    console.log(`부동산 정보 사이트: http://localhost:${PORT}`);
    console.log(SERVICE_KEY ? '공공데이터 서비스 키: 설정됨' : '공공데이터 서비스 키: 없음 (샘플 데이터 모드만 사용 가능)');
  });
