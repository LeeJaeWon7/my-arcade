// 부동산 정보 사이트 - 정적 파일 서버 + 공공데이터 API 프록시
// 외부 패키지 없이 Node.js만으로 동작합니다.  실행: node server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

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

// 매매: 국토교통부 아파트 매매 실거래가 상세 자료 (이름이 비슷한 '아파트 매매 실거래가 자료'와는 활용신청이 따로다)
// 전월세: 국토교통부 아파트 전월세 실거래가 자료 (이것도 활용신청이 따로다)
const API_URLS = {
  '/api/apt-trade': 'https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev',
  '/api/apt-rent': 'https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent',
};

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

// 화면에서 쓰지 않는 항목은 버린다 (전월세는 한 달에 천 건이 넘는 지역이 많다)
const KEEP = new Set([
  'aptNm', 'dealAmount', 'deposit', 'monthlyRent', 'excluUseAr', 'floor', 'dealYear', 'dealMonth', 'dealDay',
  'umdNm', 'buildYear', 'dealingGbn', 'contractType', 'cdealType', 'cdealDay',
]);
const slim = (text) =>
  text.replace(/<item>[\s\S]*?<\/item>/g, (item) => item.replace(/<(\w+)>[^<]*<\/\1>|<\w+\/>/g, (tag, name) => (KEEP.has(name) ? tag : '')));

// 정상 응답은 압축한 채로 저장하고 보낸다 (무료 서버의 메모리와 휴대폰 데이터 절약)
function sendCached(req, res, zipped) {
  const gzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=600',
    Vary: 'Accept-Encoding',
    ...(gzip && { 'Content-Encoding': 'gzip' }),
  });
  res.end(gzip ? zipped : zlib.gunzipSync(zipped));
}

// 공공 API는 보통 2초 안에 답하지만 가끔 연결이 안 잡힌다.
// 2초 동안 답이 없거나 실패하면 앞의 요청을 둔 채 하나 더 보내고(최대 5번), 먼저 온 답을 쓴다
function fetchText(target) {
  const stop = new AbortController();
  return new Promise((resolve, reject) => {
    let sent = 0, failed = 0, timer;
    const send = () => {
      clearTimeout(timer);
      if (sent === 5) return;
      sent++;
      timer = setTimeout(send, 2000);
      fetch(target, { signal: AbortSignal.any([stop.signal, AbortSignal.timeout(8000)]) })
        .then(async (res) => resolve({ ok: res.ok, text: await res.text() }))
        .catch((err) => {
          failed++;
          if (failed === 5) reject(err);
          else if (failed === sent) send();
        });
    };
    send();
    stop.signal.addEventListener('abort', () => clearTimeout(timer));
  }).finally(() => stop.abort());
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

async function handleDeals(req, res, url) {
  const lawd = url.searchParams.get('lawd') || '';
  const ymd = url.searchParams.get('ymd') || '';
  if (!LAWD_CODES.has(lawd) || !isValidMonth(ymd)) {
    return sendJson(res, 400, { error: 'BAD_PARAMS', message: '조회할 수 없는 지역이거나 기간입니다. (2006년 1월부터 이번 달까지)' });
  }
  if (!SERVICE_KEY) {
    return sendJson(res, 503, { error: 'NO_KEY', message: '서버에 공공데이터포털 서비스 키가 설정되지 않았습니다. .env 파일을 확인하세요.' });
  }
  const cacheKey = `${url.pathname}-${lawd}-${ymd}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_MS) return sendCached(req, res, hit.zipped);

  // 포털의 "Encoding" 키(이미 % 인코딩됨)와 "Decoding" 키 모두 허용
  const key = /%[0-9A-Fa-f]{2}/.test(SERVICE_KEY) ? SERVICE_KEY : encodeURIComponent(SERVICE_KEY);
  const target = `${API_URLS[url.pathname]}?serviceKey=${key}&LAWD_CD=${lawd}&DEAL_YMD=${ymd}`;

  try {
    if (!pending.has(cacheKey)) {
      pending.set(cacheKey, fetchAllPages(target).finally(() => pending.delete(cacheKey)));
    }
    const upstream = await pending.get(cacheKey);
    if (!isOk(upstream)) {
      // 키 오류 같은 실패 응답은 저장하지 않는다
      res.writeHead(upstream.ok ? 200 : 502, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(upstream.text);
    }
    const zipped = zlib.gzipSync(slim(upstream.text));
    cache.delete(cacheKey);
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(cacheKey, { at: Date.now(), zipped });
    sendCached(req, res, zipped);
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
  if (Object.hasOwn(API_URLS, url.pathname)) return handleDeals(req, res, url);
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
