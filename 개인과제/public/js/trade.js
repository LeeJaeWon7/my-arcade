// 첫 화면: 지역 시세 요약 · 1년 추이 · 많이 거래된 단지 · 거래 목록
const Trade = (() => {
  const $ = (id) => document.getElementById(id);
  let data = null;
  let ticket = 0; // 늦게 도착한 이전 조회 결과를 버리기 위한 번호
  let metric = 'price';

  const AREAS = {
    all: () => true,
    small: (r) => r.area <= 60,
    mid: (r) => r.area > 60 && r.area <= 85,
    large: (r) => r.area > 85,
  };

  function showNotice(html) {
    $('trade-notice').innerHTML = html;
    $('trade-notice').classList.toggle('hidden', !html);
  }

  function renderHero(rows, monthRows) {
    const { name, sido } = Data.regionName(data.lawd);
    const series = Data.monthly(rows, data.months, 'price');
    const now = series[series.length - 1], prev = series[series.length - 2];
    $('hero-region').textContent = `${sido} ${name}`;
    $('hero-sample').classList.toggle('hidden', !data.sample);
    $('hero-label').textContent = `${Fmt.ym(data.ymd)} 중위 거래가`;
    $('hero-value').textContent = now.value == null ? '거래 없음' : Fmt.manwon(now.value);
    $('hero-delta').innerHTML = now.value != null && prev.value ? Fmt.delta(now.value, prev.value, '전월보다') : '';

    const box = $('trade-stats');
    box.classList.toggle('hidden', !monthRows.length);
    if (!monthRows.length) return;
    const max = monthRows.reduce((a, b) => (b.price > a.price ? b : a));
    const min = monthRows.reduce((a, b) => (b.price < a.price ? b : a));
    const avg = (k) => monthRows.reduce((a, r) => a + r[k], 0) / monthRows.length;
    const stat = (label, value, sub = '') =>
      `<div class="stat"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
    box.innerHTML =
      stat('거래 건수', `${Fmt.num(monthRows.length)}건`, `전월 ${Fmt.num(prev.count)}건`) +
      stat('평균 거래가', Fmt.manwon(avg('price'))) +
      stat('평균 평당가', Fmt.manwon(avg('ppa')), '전용면적 기준') +
      stat('최고가', Fmt.manwon(max.price), `${Fmt.esc(max.aptNm)} ${max.area}㎡`) +
      stat('최저가', Fmt.manwon(min.price), `${Fmt.esc(min.aptNm)} ${min.area}㎡`);
  }

  function renderTrend(rows) {
    const series = Data.monthly(rows, data.months, metric);
    const name = metric === 'price' ? '중위 거래가' : '중위 평당가';
    $('trend-title').textContent = `최근 1년 ${name}`;
    document.querySelectorAll('[data-metric]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.metric === metric));
    const tip = (p) =>
      `<span class="muted">${Fmt.ym(p.ym)}</span><strong>${p.value == null ? '거래 없음' : Fmt.manwon(p.value)}</strong><span>${Fmt.num(p.count)}건 거래</span>`;
    Chart.draw($('trend-chart'), { kind: 'line', series, height: 260, label: `월별 ${name} 그래프. 좌우 화살표 키로 달을 옮길 수 있습니다.`, axis: Fmt.axis, tip });
    Chart.draw($('volume-chart'), {
      kind: 'bar', height: 130, label: '월별 거래 건수 그래프. 좌우 화살표 키로 달을 옮길 수 있습니다.',
      series: series.map((p) => ({ ...p, value: p.count })),
      axis: (v) => (Number.isInteger(v) ? Fmt.num(v) : ''),
      tip: (p) => `<span class="muted">${Fmt.ym(p.ym)}</span><strong>${Fmt.num(p.count)}건</strong>`,
    });
    $('trend-tbody').innerHTML = series
      .map((p) => `<tr><td>${Fmt.ym(p.ym)}</td><td class="num">${p.value == null ? '-' : Fmt.manwon(p.value)}</td><td class="num">${Fmt.num(p.count)}건</td></tr>`)
      .join('');
  }

  function renderApts(rows, keyword) {
    const groups = [...Data.groupBy(rows, (r) => `${r.umdNm}|${r.aptNm}`).values()].sort((a, b) => b.length - a.length);
    $('apt-title').textContent = keyword ? `'${keyword}' 검색 결과 ${Fmt.num(groups.length)}개 단지` : '1년간 많이 거래된 단지';
    $('apt-list').innerHTML = groups.length
      ? groups
          .slice(0, keyword ? 24 : 6)
          .map((list) => {
            // 평형이 섞이지 않도록 가장 많이 거래된 평형의 최근 가격을 보여준다
            const main = [...Data.groupBy(list, (r) => r.type).values()].sort((a, b) => b.length - a.length)[0];
            const last = main.reduce((a, b) => (b.date > a.date ? b : a));
            return `<a class="apt-card" href="${Data.detailHash(data, last)}">
              <span class="apt-name">${Fmt.esc(last.aptNm)}</span>
              <span class="muted">${Fmt.esc(last.umdNm)} · ${Fmt.esc(last.buildYear)}년 · ${Fmt.num(list.length)}건</span>
              <span class="apt-price">${Fmt.manwon(last.price)}</span>
              <span class="muted">전용 ${last.type}㎡ 최근 거래 (${last.date.slice(2).replace(/-/g, '.')})</span>
            </a>`;
          })
          .join('')
      : '<p class="muted">조건에 맞는 단지가 없습니다.</p>';
  }

  function renderTable(monthRows) {
    const sorters = {
      'date-desc': (a, b) => b.date.localeCompare(a.date),
      'price-desc': (a, b) => b.price - a.price,
      'price-asc': (a, b) => a.price - b.price,
      'ppa-desc': (a, b) => b.ppa - a.ppa,
      'area-desc': (a, b) => b.area - a.area,
    };
    const list = [...monthRows].sort(sorters[$('trade-sort').value]);
    const canceled = data.canceled.filter((r) => r.ym === data.ymd).length;
    $('table-title').textContent = `${Fmt.ym(data.ymd)} 거래 목록`;
    $('trade-count').textContent = `${Fmt.num(list.length)}건` + (canceled ? ` (이 지역 계약 해제 ${canceled}건 제외)` : '');
    $('trade-tbody').innerHTML = list.length
      ? list
          .map(
            (r) => `<tr>
              <td>${r.date}</td>
              <td><a href="${Data.detailHash(data, r)}">${Fmt.esc(r.aptNm)}</a></td>
              <td>${Fmt.esc(r.umdNm)}</td>
              <td class="num">${r.area}㎡ <span class="muted">(${Fmt.num(r.area / Data.PYEONG, 1)}평)</span></td>
              <td class="num">${Fmt.esc(r.floor)}</td>
              <td class="num price">${Fmt.manwon(r.price)}</td>
              <td class="num">${Fmt.manwon(r.ppa)}</td>
              <td>${Fmt.esc(r.buildYear)}</td>
              <td><span class="tag">${Fmt.esc(r.dealingGbn)}</span></td>
            </tr>`
          )
          .join('')
      : '<tr><td colspan="9" class="empty muted">조건에 맞는 거래가 없습니다.</td></tr>';
  }

  // 지역·면적은 화면 전체에, 단지명은 단지 목록과 거래 목록에만 적용
  function render() {
    if (!data) return;
    const keyword = $('apt-filter').value.trim();
    const rows = data.rows.filter(AREAS[$('area-filter').value]);
    const named = keyword ? rows.filter((r) => r.aptNm.includes(keyword)) : rows;
    renderHero(rows, rows.filter((r) => r.ym === data.ymd));
    renderTrend(rows);
    renderApts(named, keyword);
    renderTable(named.filter((r) => r.ym === data.ymd));
  }

  function fillSigungu() {
    $('sigungu').innerHTML = Object.entries(REGIONS[$('sido').value])
      .map(([name, code]) => `<option value="${code}">${name}</option>`)
      .join('');
  }

  async function search() {
    const ymd = $('ymd').value.replace('-', '');
    if (!/^\d{4}(0[1-9]|1[0-2])$/.test(ymd)) return;
    const mine = ++ticket;
    $('trade-body').classList.add('loading');
    $('trade-status').textContent = '최근 1년 거래를 불러오는 중…';
    try {
      const d = await Data.load($('sigungu').value, ymd);
      if (mine !== ticket) return;
      data = d;
      showNotice(Data.noticeHtml(d));
      $('trade-body').classList.remove('hidden');
      render();
    } catch (err) {
      if (mine !== ticket) return;
      data = null;
      $('trade-body').classList.add('hidden');
      showNotice(
        err instanceof TypeError
          ? '<p>서버에 연결할 수 없습니다. <code>node server.js</code>로 서버를 실행한 뒤 <code>http://localhost:3000</code>으로 접속하세요.</p>'
          : `<p>${Fmt.esc(err.message)}</p>`
      );
    }
    $('trade-body').classList.remove('loading');
    $('trade-status').textContent = '';
  }

  function init(start) {
    $('sido').innerHTML = Object.keys(REGIONS).map((s) => `<option>${s}</option>`).join('');
    const lawd = start?.lawd || '11680'; // 기본: 강남구
    $('sido').value = Data.regionName(lawd).sido;
    fillSigungu();
    $('sigungu').value = lawd;

    // 기본 조회월: 지난달 (실거래 신고기한 30일 고려)
    const month = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const now = new Date();
    $('ymd').max = month(now);
    $('ymd').value = start ? `${start.ymd.slice(0, 4)}-${start.ymd.slice(4)}` : month(new Date(now.getFullYear(), now.getMonth() - 1, 1));

    $('trade-form').addEventListener('submit', (e) => {
      e.preventDefault();
      search();
    });
    $('sido').addEventListener('change', () => {
      fillSigungu();
      search();
    });
    $('sigungu').addEventListener('change', search);
    $('ymd').addEventListener('change', search);
    $('area-filter').addEventListener('change', render);
    $('apt-filter').addEventListener('input', render);
    $('trade-sort').addEventListener('change', render);
    document.querySelectorAll('[data-metric]').forEach((b) =>
      b.addEventListener('click', () => {
        metric = b.dataset.metric;
        render();
      })
    );
    search();
  }

  return { init };
})();
