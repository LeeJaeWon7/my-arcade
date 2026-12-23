// 아파트 매매 실거래가 조회
const Trade = (() => {
  const $ = (id) => document.getElementById(id);
  let rows = [];
  const PYEONG = 3.305785; // 1평 = 3.3058㎡

  // 신규(영문) / 구버전(한글) 응답 태그 모두 지원
  const FIELDS = {
    aptNm: ['aptNm', '아파트'],
    dealAmount: ['dealAmount', '거래금액'],
    excluUseAr: ['excluUseAr', '전용면적'],
    floor: ['floor', '층'],
    dealYear: ['dealYear', '년'],
    dealMonth: ['dealMonth', '월'],
    dealDay: ['dealDay', '일'],
    umdNm: ['umdNm', '법정동'],
    buildYear: ['buildYear', '건축년도'],
    dealingGbn: ['dealingGbn', '거래유형'],
    cdealType: ['cdealType', '해제여부'],
  };

  function pick(item, key) {
    for (const tag of FIELDS[key]) {
      const el = item.getElementsByTagName(tag)[0];
      if (el) return el.textContent.trim();
    }
    return '';
  }

  function toRow(get) {
    const price = Number(String(get('dealAmount')).replace(/[^\d]/g, ''));
    const area = Number(get('excluUseAr'));
    const y = get('dealYear'), m = String(get('dealMonth')).padStart(2, '0'), d = String(get('dealDay')).padStart(2, '0');
    return {
      aptNm: get('aptNm'),
      price, // 만원
      area,
      floor: get('floor'),
      date: `${y}-${m}-${d}`,
      umdNm: get('umdNm'),
      buildYear: get('buildYear'),
      dealingGbn: get('dealingGbn') || '-',
      canceled: String(get('cdealType')).trim() === 'O',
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

  // 키가 없을 때 화면 구성을 확인하기 위한 가상 데이터
  function sampleRows(ymd) {
    const names = ['한빛마을', '푸른숲아파트', '센트럴파크', '리버뷰자이', '해오름타운', '스카이캐슬', '은하수빌', '그린힐스'];
    const dongs = ['중앙동', '신록동', '하늘동', '푸른동'];
    let seed = Number(ymd) % 9973;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const y = ymd.slice(0, 4), m = ymd.slice(4, 6);
    return Array.from({ length: 40 }, (_, i) => {
      const area = [59.9, 84.97, 101.2, 114.5, 134.8][Math.floor(rand() * 5)];
      const ppa = 3000 + Math.floor(rand() * 5000);
      const get = (k) => ({
        aptNm: names[i % names.length],
        dealAmount: String(Math.round((ppa * area) / PYEONG / 100) * 100),
        excluUseAr: area,
        floor: 1 + Math.floor(rand() * 25),
        dealYear: y, dealMonth: m, dealDay: 1 + Math.floor(rand() * 28),
        umdNm: dongs[i % dongs.length],
        buildYear: 1995 + Math.floor(rand() * 28),
        dealingGbn: rand() > 0.15 ? '중개거래' : '직거래',
        cdealType: '',
      })[k];
      return toRow(get);
    });
  }

  async function fetchRows(lawd, ymd) {
    const res = await fetch(`/api/apt-trade?lawd=${lawd}&ymd=${ymd}`);
    const type = res.headers.get('content-type') || '';
    if (type.includes('json')) {
      const err = await res.json();
      const e = new Error(err.message);
      e.code = err.error;
      throw e;
    }
    return parseXml(await res.text());
  }

  function showNotice(html) {
    const n = $('trade-notice');
    n.innerHTML = html;
    n.classList.toggle('hidden', !html);
  }

  function renderStats(list) {
    const box = $('trade-stats');
    if (!list.length) return box.classList.add('hidden');
    const prices = list.map((r) => r.price);
    const avg = prices.reduce((a, b) => a + b, 0) / prices.length;
    const sorted = [...prices].sort((a, b) => a - b);
    const mid = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
    const max = list.reduce((a, b) => (b.price > a.price ? b : a));
    const min = list.reduce((a, b) => (b.price < a.price ? b : a));
    const avgPpa = list.reduce((a, b) => a + b.ppa, 0) / list.length;

    const stat = (label, value, sub = '') =>
      `<div class="stat"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
    box.innerHTML =
      stat('거래 건수', `${Fmt.num(list.length)}건`) +
      stat('평균 거래가', Fmt.manwon(avg), `중위 ${Fmt.manwon(mid)}`) +
      stat('평균 평당가', Fmt.manwon(avgPpa), '전용면적 기준') +
      stat('최고가', Fmt.manwon(max.price), `${escapeHtml(max.aptNm)} ${max.area}㎡`) +
      stat('최저가', Fmt.manwon(min.price), `${escapeHtml(min.aptNm)} ${min.area}㎡`);
    box.classList.remove('hidden');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  function render() {
    const keyword = $('apt-filter').value.trim();
    const sort = $('trade-sort').value;
    let list = rows.filter((r) => !r.canceled && (!keyword || r.aptNm.includes(keyword)));
    const canceledCount = rows.filter((r) => r.canceled).length;

    const sorters = {
      'date-desc': (a, b) => b.date.localeCompare(a.date),
      'price-desc': (a, b) => b.price - a.price,
      'price-asc': (a, b) => a.price - b.price,
      'ppa-desc': (a, b) => b.ppa - a.ppa,
      'area-desc': (a, b) => b.area - a.area,
    };
    list = [...list].sort(sorters[sort]);

    renderStats(list);
    $('trade-count').textContent =
      `총 ${Fmt.num(list.length)}건` + (canceledCount ? ` (계약 해제 ${canceledCount}건 제외)` : '');
    $('trade-tbody').innerHTML = list.length
      ? list
          .map(
            (r) => `<tr>
              <td>${r.date}</td>
              <td>${escapeHtml(r.aptNm)}</td>
              <td>${escapeHtml(r.umdNm)}</td>
              <td class="num">${r.area}㎡ <span class="muted">(${Fmt.num(r.area / PYEONG, 1)}평)</span></td>
              <td class="num">${escapeHtml(r.floor)}</td>
              <td class="num price">${Fmt.manwon(r.price)}</td>
              <td class="num">${Fmt.manwon(r.ppa)}</td>
              <td>${escapeHtml(r.buildYear)}</td>
              <td><span class="tag">${escapeHtml(r.dealingGbn)}</span></td>
            </tr>`
          )
          .join('')
      : `<tr><td colspan="9" class="muted" style="text-align:center;padding:30px">조건에 맞는 거래가 없습니다.</td></tr>`;
    $('trade-result').classList.remove('hidden');
  }

  function fillSigungu() {
    const map = REGIONS[$('sido').value];
    $('sigungu').innerHTML = Object.entries(map)
      .map(([name, code]) => `<option value="${code}">${name}</option>`)
      .join('');
  }

  async function search(e) {
    e?.preventDefault();
    const lawd = $('sigungu').value;
    const ymd = $('ymd').value.replace('-', '');
    const btn = e?.submitter || document.querySelector('#trade-form button');
    btn.disabled = true;
    btn.textContent = '조회 중…';
    showNotice('');
    try {
      rows = await fetchRows(lawd, ymd);
      render();
    } catch (err) {
      rows = [];
      $('trade-result').classList.add('hidden');
      $('trade-stats').classList.add('hidden');
      if (err.code === 'NO_KEY') {
        showNotice(`
          <p><strong>공공데이터포털 서비스 키가 아직 설정되지 않았습니다.</strong></p>
          <p>1) <a href="https://www.data.go.kr" target="_blank" rel="noopener">data.go.kr</a>에서 "국토교통부_아파트 매매 실거래가 자료" 활용신청 →
             2) 프로젝트 폴더의 <code>.env</code> 파일에 <code>DATA_GO_KR_KEY=발급받은키</code> 입력 → 3) 서버 재시작</p>
          <p><button type="button" class="btn ghost" id="sample-btn">샘플(가상) 데이터로 화면 미리보기</button></p>`);
        $('sample-btn').onclick = () => {
          rows = sampleRows(ymd);
          showNotice('<p>⚠️ 지금 보이는 데이터는 화면 확인용 <strong>가상 데이터</strong>이며 실제 거래가 아닙니다.</p>');
          render();
        };
      } else if (err instanceof TypeError) {
        showNotice('<p>서버에 연결할 수 없습니다. <code>node server.js</code>로 서버를 실행한 뒤 <code>http://localhost:3000</code>으로 접속하세요.</p>');
      } else {
        showNotice(`<p>${escapeHtml(err.message)}</p>`);
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '조회';
    }
  }

  function init() {
    $('sido').innerHTML = Object.keys(REGIONS).map((s) => `<option>${s}</option>`).join('');
    fillSigungu();
    $('sigungu').value = '11680'; // 기본: 강남구

    // 기본 조회월: 지난달 (실거래 신고기한 30일 고려)
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);
    $('ymd').value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    $('ymd').max = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

    $('sido').addEventListener('change', fillSigungu);
    $('trade-form').addEventListener('submit', search);
    $('apt-filter').addEventListener('input', () => rows.length && render());
    $('trade-sort').addEventListener('change', () => rows.length && render());
  }

  return { init };
})();
