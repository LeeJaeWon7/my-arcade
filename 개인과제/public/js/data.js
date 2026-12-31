// 실거래 데이터: 불러오기 · 해석 · 가상 데이터 · 통계
const Data = (() => {
  const PYEONG = 3.305785; // 1평 = 3.3058㎡
  const MONTHS = 12;

  // 거래 종류별로 화면에 쓰는 이름. 월세는 price가 다달이 내는 돈이고, 보증금은 deposit에 따로 있다
  const KINDS = {
    sale: { label: '매매', price: '거래가', alt: '평당가', altKey: 'ppa', type: '거래유형' },
    jeonse: { label: '전세', price: '전세가', alt: '평당가', altKey: 'ppa', type: '계약구분' },
    wolse: { label: '월세', price: '월세', alt: '보증금', altKey: 'deposit', type: '계약구분' },
  };

  // 신규(영문) / 구버전(한글) 응답 태그 모두 지원
  const FIELDS = {
    aptNm: ['aptNm', '아파트'],
    dealAmount: ['dealAmount', '거래금액'],
    deposit: ['deposit', '보증금액'],
    monthlyRent: ['monthlyRent', '월세금액'],
    contractType: ['contractType'],
    excluUseAr: ['excluUseAr', '전용면적'],
    floor: ['floor', '층'],
    dealYear: ['dealYear', '년'],
    dealMonth: ['dealMonth', '월'],
    dealDay: ['dealDay', '일'],
    umdNm: ['umdNm', '법정동'],
    buildYear: ['buildYear', '건축년도'],
    dealingGbn: ['dealingGbn', '거래유형'],
    cdealType: ['cdealType', '해제여부'],
    cdealDay: ['cdealDay', '해제사유발생일'],
  };

  function pick(item, key) {
    for (const tag of FIELDS[key]) {
      const el = item.getElementsByTagName(tag)[0];
      if (el) return el.textContent.trim();
    }
    return '';
  }

  function toRow(get) {
    const money = (k) => Number(String(get(k)).replace(/[^\d]/g, ''));
    const deposit = money('deposit'), rent = money('monthlyRent');
    const kind = rent ? 'wolse' : deposit ? 'jeonse' : 'sale';
    const price = rent || deposit || money('dealAmount');
    const area = Number(get('excluUseAr'));
    const y = String(get('dealYear')), m = String(get('dealMonth')).padStart(2, '0'), d = String(get('dealDay')).padStart(2, '0');
    return {
      aptNm: get('aptNm'),
      kind,
      price, // 만원
      deposit,
      area,
      type: Math.floor(area), // 84.97㎡ → "84㎡" 평형으로 묶기
      floor: get('floor'),
      date: `${y}-${m}-${d}`,
      ym: y + m,
      umdNm: get('umdNm'),
      buildYear: get('buildYear'),
      dealingGbn: get('dealingGbn') || get('contractType') || '-',
      canceled: String(get('cdealType')).trim() === 'O',
      cancelDate: String(get('cdealDay')).trim(), // 26.11.20
      ppa: area ? price / (area / PYEONG) : 0, // 평당가(만원)
    };
  }

  function parseXml(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('API 응답을 해석할 수 없습니다.');

    // 인증키 오류 등 (OpenAPI_ServiceResponse 형식)
    const authMsg = doc.getElementsByTagName('returnAuthMsg')[0];
    if (authMsg) throw new Error(`API 오류: ${authMsg.textContent} (서비스 키 또는 활용신청 상태를 확인하세요)`);

    const code = doc.getElementsByTagName('resultCode')[0]?.textContent.trim();
    const msg = doc.getElementsByTagName('resultMsg')[0]?.textContent.trim();
    if (code && !/^0+$/.test(code)) throw new Error(`API 오류 [${code}] ${msg || ''}`);

    return [...doc.getElementsByTagName('item')].map((item) => toRow((k) => pick(item, k)));
  }

  // ymd(YYYYMM)를 마지막 달로 하는 12개월 목록 (오래된 달부터)
  function monthsUntil(ymd) {
    const y = Number(ymd.slice(0, 4)), m = Number(ymd.slice(4, 6));
    return Array.from({ length: MONTHS }, (_, i) => {
      const d = new Date(y, m - MONTHS + i, 1);
      return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
    });
  }

  // ── 인증키가 없을 때 쓰는 가상 데이터 (실제 단지·가격이 아님) ──
  const SAMPLE_APTS = [
    ['가상 한빛마을', '중앙동', 1998, 5200, [59.9, 84.97]],
    ['가상 푸른숲', '신록동', 2004, 4600, [59.9, 84.97, 114.5]],
    ['가상 센트럴', '하늘동', 2019, 7800, [59.9, 84.97, 134.8]],
    ['가상 리버뷰', '푸른동', 2015, 7100, [84.97, 114.5]],
    ['가상 해오름', '중앙동', 2008, 5000, [59.9, 84.97]],
    ['가상 스카이', '하늘동', 2021, 8400, [84.97, 101.2]],
    ['가상 은하수', '신록동', 1995, 4100, [49.8, 59.9]],
    ['가상 그린힐', '푸른동', 2011, 5600, [84.97, 101.2]],
  ];

  function sampleMonth(api, lawd, ym) {
    let seed = (Number(lawd) * 31 + Number(ym) * 17) % 2147483646 + 1;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    rand();
    const t = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(4, 6));
    const market = 1 + 0.05 * Math.sin(t / 2.7) + 0.004 * (t % 24);
    return Array.from({ length: 28 + Math.floor(rand() * 26) }, (_, i) => {
      const [aptNm, umdNm, buildYear, base, areas] = SAMPLE_APTS[Math.floor(rand() * SAMPLE_APTS.length)];
      const area = areas[Math.floor(rand() * areas.length)];
      const floor = 1 + Math.floor(rand() * 25);
      const ppa = base * market * (0.95 + floor * 0.003 + rand() * 0.05);
      const row = {
        aptNm, umdNm, buildYear, floor,
        dealAmount: Math.round((ppa * area) / PYEONG / 100) * 100,
        excluUseAr: area,
        dealYear: ym.slice(0, 4), dealMonth: ym.slice(4, 6), dealDay: 1 + Math.floor(rand() * 28),
        dealingGbn: rand() > 0.15 ? '중개거래' : '직거래',
        cdealType: '',
      };
      if (api === 'rent') {
        const jeonse = row.dealAmount * 0.55;
        const share = rand() < 0.45 ? 0.1 + rand() * 0.4 : 1; // 보증금 비율. 1이면 전세
        row.deposit = Math.round((jeonse * share) / 500) * 500;
        row.monthlyRent = share < 1 ? Math.round((jeonse * (1 - share) * 0.045) / 12 / 5) * 5 : 0;
        row.dealingGbn = '';
        row.contractType = rand() > 0.35 ? '신규' : '갱신';
      } else if (i % 13 === 5) {
        row.cdealType = 'O';
        row.cdealDay = `${ym.slice(2, 4)}.${ym.slice(4)}.28`;
        row.dealAmount = Math.round(row.dealAmount * 0.0125) * 100; // 비싸게 신고했다가 취소한 거래
      } else if (row.dealingGbn === '직거래') row.dealAmount = Math.round(row.dealAmount * 0.0075) * 100;
      return toRow((k) => row[k] ?? '');
    });
  }

  async function fetchMonth(api, lawd, ym) {
    const res = await fetch(`/api/apt-${api}?lawd=${lawd}&ymd=${ym}`);
    const type = res.headers.get('content-type') || '';
    if (type.includes('json')) {
      const err = await res.json();
      const e = new Error(err.message);
      e.code = err.error;
      throw e;
    }
    return parseXml(await res.text());
  }

  // ── 믿을 수 있는 거래 고르기 (매매) ──
  // 직거래는 가족끼리 싸게 넘긴 거래가 섞여 있어 시세 계산에서 뺀다. 취소된 거래는 언제나 뺀다
  const ODD = 0.2; // 평소보다 20% 넘게 다르면 확인이 필요한 거래로 표시
  const NEAR = 92 * 86400000; // 비교할 거래: 앞뒤 3개월
  const MIN_PEERS = 4; // 비교할 거래가 이보다 적으면 판단하지 않는다

  function sortOut(all) {
    const live = all.filter((r) => !r.canceled && r.price > 0);
    const canceled = all.filter((r) => r.canceled && r.price > 0);
    const unit = (r) => `${r.umdNm}|${r.aptNm}|${r.area}|${r.floor}|${r.price}`;
    const liveUnits = new Set(live.map(unit));
    // 신고 내용을 고치려고 취소한 뒤 그대로 다시 신고한 경우가 많다
    for (const r of canceled) r.again = liveUnits.has(unit(r));

    const isDirect = (r) => r.dealingGbn === '직거래';
    const keyOf = (r) => `${r.umdNm}|${r.aptNm}|${r.type}`;
    const time = new Map(all.map((r) => [r, Date.parse(r.date)]));
    const peers = groupBy(live.filter((r) => r.kind === 'sale' && !isDirect(r)), keyOf);
    for (const r of [...live, ...canceled]) {
      if (r.kind !== 'sale') continue;
      const near = (peers.get(keyOf(r)) || []).filter((p) => p !== r && Math.abs(time.get(p) - time.get(r)) <= NEAR);
      const gap = near.length >= MIN_PEERS ? r.price / median(near.map((p) => p.price)) - 1 : 0;
      r.gap = Math.abs(gap) > ODD ? gap : 0;
    }
    return { rows: live.filter((r) => !isDirect(r)), direct: live.filter(isDirect), canceled };
  }

  let withDirect = false; // 직거래도 시세 계산에 넣을지 (첫 화면과 단지 상세가 함께 쓴다)
  const counted = (d) => (withDirect ? [...d.rows, ...d.direct] : d.rows);
  function setDirect(on) {
    withDirect = on;
    document.dispatchEvent(new Event('jibalji:direct'));
  }

  // 날짜 아래에 붙는 표시 (휴대폰에서도 바로 보이게 첫 칸에 둔다)
  function flagsHtml(r) {
    const flags = [];
    if (r.canceled) flags.push(['off', `취소${/^[\d.]+$/.test(r.cancelDate) ? ` ${r.cancelDate}` : ''}`]);
    if (r.dealingGbn === '직거래') flags.push(['off', '직거래']);
    if (r.gap) flags.push(['warn', `평소보다 ${Math.round(Math.abs(r.gap) * 100)}% ${r.gap > 0 ? '비쌈' : '쌈'}`]);
    return flags.map(([cls, text]) => `<br><span class="tag ${cls}">${text}</span>`).join('');
  }

  // 기준월이 달라도 겹치는 달은 한 번만 받는다. 표시를 붙이는 sortOut이 서로 섞이지 않게 복사해서 준다
  const monthCache = new Map();
  async function getMonth(api, lawd, ym) {
    const key = `${api}-${lawd}-${ym}`;
    if (!monthCache.has(key)) {
      const p = fetchMonth(api, lawd, ym);
      monthCache.set(key, p);
      p.catch(() => monthCache.delete(key));
    }
    return (await monthCache.get(key)).map((r) => ({ ...r }));
  }

  async function fetchYear(api, lawd, ymd) {
    const months = monthsUntil(ymd);
    let first;
    try {
      first = await getMonth(api, lawd, ymd); // 키·연결 문제는 첫 요청 한 번으로 확인
    } catch (err) {
      if (err.code !== 'NO_KEY') throw err;
      return { lawd, ymd, months, sample: true, failed: [], ...sortOut(months.flatMap((m) => sampleMonth(api, lawd, m))) };
    }
    const all = [...first];
    const failed = [];
    const queue = months.slice(0, -1).reverse();
    // 공공 API에 부담을 주지 않도록 동시에 4개씩만 요청
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (queue.length) {
          const m = queue.shift();
          try {
            all.push(...(await getMonth(api, lawd, m)));
          } catch {
            failed.push(m);
          }
        }
      })
    );
    return { lawd, ymd, months, sample: false, failed: failed.sort(), ...sortOut(all) };
  }

  // 같은 지역·월은 한 번만 불러오기 (첫 화면과 상세 화면이 함께 사용)
  const cache = new Map();
  async function load(lawd, ymd, kind = 'sale') {
    const d = await loadAll(kind === 'sale' ? 'trade' : 'rent', lawd, ymd); // 전세와 월세는 한 자료에 섞여 있다
    return { ...d, kind, rows: d.rows.filter((r) => r.kind === kind) }; // rows에는 직거래와 취소된 거래가 없다
  }
  function loadAll(api, lawd, ymd) {
    const key = `${api}-${lawd}-${ymd}`;
    if (!cache.has(key)) {
      const p = fetchYear(api, lawd, ymd);
      cache.set(key, p);
      p.then((d) => d.failed.length && cache.delete(key), () => cache.delete(key));
    }
    return cache.get(key);
  }

  function median(nums) {
    if (!nums.length) return null;
    const s = [...nums].sort((a, b) => a - b);
    const h = s.length >> 1;
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  }

  function groupBy(rows, keyFn) {
    const map = new Map();
    for (const r of rows) {
      const k = keyFn(r);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(r);
    }
    return map;
  }

  // 월별 중위값과 거래 건수. 거래가 없는 달은 value가 null
  function monthly(rows, months, field) {
    const by = groupBy(rows, (r) => r.ym);
    return months.map((ym) => {
      const list = by.get(ym) || [];
      return { ym, value: median(list.map((r) => r[field])), count: list.length };
    });
  }

  // 평형이 섞이지 않도록 가장 많이 거래된 평형의 최근 거래를 고른다
  function mainLast(rows) {
    const main = [...groupBy(rows, (r) => r.type).values()].sort((a, b) => b.length - a.length)[0];
    return main.reduce((a, b) => (b.date > a.date ? b : a));
  }
  // 월세는 "보증금 / 월세"로 함께 보여준다
  const priceText = (r) => (r.kind === 'wolse' ? `${Fmt.manwon(r.deposit)} / ${Fmt.manwon(r.price)}` : Fmt.manwon(r.price));
  const lastLabel = (r) => `전용 ${r.type}㎡ 최근 ${KINDS[r.kind || 'sale'].label} (${r.date.slice(2).replace(/-/g, '.')})`;

  // 기본 조회월: 지난달 (실거래 신고기한 30일 고려)
  const lastMonth = () => monthAgo(1);
  const thisMonth = () => monthAgo(0); // 관심 단지는 새 거래를 빨리 보여주려고 이번 달까지 본다
  function monthAgo(n) {
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth() - n, 1);
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function regionName(lawd) {
    for (const [sido, map] of Object.entries(REGIONS))
      for (const [name, code] of Object.entries(map)) if (code === lawd) return { sido, name };
    return null;
  }

  const detailHash = (d, r) => `#apt/${d.lawd}/${d.ymd}/${encodeURIComponent(r.umdNm)}/${encodeURIComponent(r.aptNm)}${d.kind && d.kind !== 'sale' ? `/${d.kind}` : ''}`;

  // 화면 위쪽 안내문 (가상 데이터 / 일부 달 누락)
  function noticeHtml(d) {
    if (d.sample)
      return `<p>⚠️ <strong>지금 보이는 단지와 가격은 모두 가상 데이터입니다.</strong> 실제 거래가 아니에요.</p>
        <details><summary>실제 데이터 연결 방법</summary>
        <p><a href="https://www.data.go.kr" target="_blank" rel="noopener">data.go.kr</a>에서 "국토교통부_아파트 매매 실거래가 상세 자료"와 "국토교통부_아파트 전월세 실거래가 자료" 활용신청 →
        <code>.env</code> 파일에 <code>DATA_GO_KR_KEY=발급받은키</code> 입력 → 서버 재시작</p></details>`;
    if (d.failed.length)
      return `<p>${d.failed.map(Fmt.ym).join(', ')} 자료를 불러오지 못해 그래프와 집계에서 빠졌습니다. 잠시 후 다시 조회해 주세요.</p>`;
    return '';
  }

  return { KINDS, PYEONG, load, counted, setDirect, withDirect: () => withDirect, flagsHtml, median, groupBy, monthly, mainLast, priceText, lastLabel, lastMonth, thisMonth, monthAgo, regionName, detailHash, noticeHtml };
})();
