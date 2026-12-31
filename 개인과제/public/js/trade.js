// 첫 화면: 지역 시세 요약 · 1년 추이 · 많이 거래된 단지 · 거래 목록
const Trade = (() => {
  const $ = (id) => document.getElementById(id);
  let data = null;
  let ticket = 0; // 늦게 도착한 이전 조회 결과를 버리기 위한 번호
  let metric = 'price'; // 'price' 또는 'alt' (평당가 · 월세는 보증금)
  let kind = 'sale';
  const K = () => Data.KINDS[data.kind];

  const AREAS = {
    all: () => true,
    small: (r) => r.area <= 60,
    mid: (r) => r.area > 60 && r.area <= 85,
    large: (r) => r.area > 85,
  };

  const RENT_NOTES = {
    jeonse: '갱신 계약은 새 계약보다 전세가가 낮은 경우가 많습니다. 신규와 갱신은 거래 목록에서 확인할 수 있어요.',
    wolse: '월세는 보증금이 클수록 낮아지므로 보증금과 함께 비교해 주세요. 갱신 계약도 포함되어 있습니다.',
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
    $('hero-label').innerHTML = `${Fmt.ym(data.ymd)} 중위 ${K().price} ${Terms.html('median')}`;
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
      stat(`평균 ${K().price}`, Fmt.manwon(avg('price'))) +
      (data.kind === 'wolse'
        ? stat('중위 보증금', Fmt.manwon(Data.median(monthRows.map((r) => r.deposit))))
        : stat(`평균 평당가 ${Terms.html('ppa')}`, Fmt.manwon(avg('ppa')), '전용면적 기준')) +
      stat(`최고 ${K().price}`, Fmt.manwon(max.price), `${Fmt.esc(max.aptNm)} ${max.area}㎡`) +
      stat(`최저 ${K().price}`, Fmt.manwon(min.price), `${Fmt.esc(min.aptNm)} ${min.area}㎡`);
  }

  function renderTrend(rows) {
    const series = Data.monthly(rows, data.months, metric === 'price' ? 'price' : K().altKey);
    const name = `중위 ${K()[metric]}`;
    $('trend-title').textContent = `최근 1년 ${name}`;
    document.querySelectorAll('[data-metric]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.metric === metric);
      b.textContent = K()[b.dataset.metric];
    });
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
    $('apt-title').textContent = keyword ? `'${keyword}' 검색 결과 ${Fmt.num(groups.length)}개 단지` : `1년간 ${K().label} 거래가 많은 단지`;
    $('apt-list').innerHTML = groups.length
      ? groups
          .slice(0, keyword ? 24 : 6)
          .map((list) => {
            const last = Data.mainLast(list);
            return `<div class="apt-item"><a class="apt-card" href="${Data.detailHash(data, last)}">
              <span class="apt-name">${Fmt.esc(last.aptNm)}</span>
              <span class="muted">${Fmt.esc(last.umdNm)} · ${Fmt.esc(last.buildYear)}년 · ${Fmt.num(list.length)}건</span>
              <span class="apt-price">${Data.priceText(last)}</span>
              <span class="muted">${data.kind === 'wolse' ? '보증금 / 월세 · ' : ''}${Data.lastLabel(last)}</span>
            </a>${Fav.button({ lawd: data.lawd, umdNm: last.umdNm, aptNm: last.aptNm })}</div>`;
          })
          .join('')
      : '<p class="muted">조건에 맞는 단지가 없습니다.</p>';
  }

  function renderTable(monthRows, left) {
    const sorters = {
      'date-desc': (a, b) => b.date.localeCompare(a.date),
      'price-desc': (a, b) => b.price - a.price,
      'price-asc': (a, b) => a.price - b.price,
      'alt-desc': (a, b) => b[K().altKey] - a[K().altKey],
      'area-desc': (a, b) => b.area - a.area,
    };
    const list = [...monthRows].sort(sorters[$('trade-sort').value]);
    $('table-title').textContent = `${Fmt.ym(data.ymd)} ${K().label} 목록`;
    $('th-price').textContent = data.kind === 'sale' ? '거래금액' : K().price;
    $('th-alt').textContent = K().alt;
    $('th-type').textContent = K().type;
    $('sort-alt').textContent = `${K().alt} 높은순`;
    $('trade-count').textContent = `${Fmt.num(list.length)}건` + (left.length ? ` (${left.join(' · ')} 제외)` : '');
    $('odd-note').classList.toggle('hidden', !list.some((r) => r.gap));
    $('trade-tbody').innerHTML = list.length
      ? list
          .map(
            (r) => `<tr>
              <td>${r.date}${Data.flagsHtml(r)}</td>
              <td><a href="${Data.detailHash(data, r)}">${Fmt.esc(r.aptNm)}</a></td>
              <td>${Fmt.esc(r.umdNm)}</td>
              <td class="num">${r.area}㎡ <span class="muted">(${Fmt.num(r.area / Data.PYEONG, 1)}평)</span></td>
              <td class="num">${Fmt.esc(r.floor)}</td>
              <td class="num price">${Fmt.manwon(r.price)}</td>
              <td class="num">${Fmt.manwon(r[K().altKey])}</td>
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
    const area = AREAS[$('area-filter').value];
    const byName = (list) => (keyword ? list.filter((r) => r.aptNm.includes(keyword)) : list);
    const rows = Data.counted(data).filter(area);
    const named = byName(rows);
    const sale = data.kind === 'sale';
    $('rent-note').innerHTML = sale ? '' : `${RENT_NOTES[data.kind]} ${Terms.html('renewal')}`;
    $('direct-label').classList.toggle('hidden', !sale);
    $('direct-in').checked = Data.withDirect();
    const inMonth = (list) => byName(list.filter((r) => area(r) && r.ym === data.ymd)).length;
    const direct = sale && !Data.withDirect() ? inMonth(data.direct) : 0;
    const canceled = sale ? inMonth(data.canceled.filter((r) => !r.again)) : 0;
    $('rent-note').classList.toggle('hidden', data.kind === 'sale');
    renderHero(rows, rows.filter((r) => r.ym === data.ymd));
    renderTrend(rows);
    renderApts(named, keyword);
    Ratio.home({ lawd: data.lawd, ymd: data.ymd, area: AREAS[$('area-filter').value], keyword });
    renderTable(named.filter((r) => r.ym === data.ymd), [direct && `직거래 ${direct}건`, canceled && `취소 ${canceled}건`].filter(Boolean));
  }

  function fillSigungu() {
    $('sigungu').innerHTML = Object.entries(REGIONS[$('sido').value])
      .map(([name, code]) => `<option value="${code}">${name}</option>`)
      .join('');
  }

  function pickKind(next) {
    kind = next;
    document.querySelectorAll('#trade-kind [data-kind]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.kind === kind));
  }

  async function search() {
    const ymd = $('ymd').value.replace('-', '');
    if (!/^\d{4}(0[1-9]|1[0-2])$/.test(ymd)) return;
    const mine = ++ticket;
    $('trade-body').classList.add('loading');
    $('trade-status').textContent = '최근 1년 거래를 불러오는 중…' + (kind === 'sale' ? '' : ' 전월세는 건수가 많아 처음에는 10초쯤 걸릴 수 있어요.');
    try {
      const d = await Data.load($('sigungu').value, ymd, kind);
      if (mine !== ticket) return;
      data = d;
      showNotice(Data.noticeHtml(d));
      $('trade-body').classList.remove('hidden');
      render();
      Fav.observe(d);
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
    pickKind(start?.kind || 'sale');

    const month = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    $('ymd').max = month(new Date());
    const ymd = start?.ymd || Data.lastMonth();
    $('ymd').value = `${ymd.slice(0, 4)}-${ymd.slice(4)}`;

    $('trade-form').addEventListener('submit', (e) => {
      e.preventDefault();
      search();
    });
    document.querySelectorAll('#trade-kind [data-kind]').forEach((b) =>
      b.addEventListener('click', () => {
        pickKind(b.dataset.kind);
        search();
      })
    );
    $('sido').addEventListener('change', () => {
      fillSigungu();
      search();
    });
    $('sigungu').addEventListener('change', search);
    $('ymd').addEventListener('change', search);
    $('area-filter').addEventListener('change', render);
    $('apt-filter').addEventListener('input', render);
    $('trade-sort').addEventListener('change', render);
    $('direct-in').addEventListener('change', (e) => Data.setDirect(e.target.checked));
    document.addEventListener('jibalji:direct', render); // 단지 상세에서 바꿔도 첫 화면에 반영
    document.querySelectorAll('[data-metric]').forEach((b) =>
      b.addEventListener('click', () => {
        metric = b.dataset.metric;
        render();
      })
    );
    search().then(Fav.refresh); // 첫 화면을 먼저 보여준 뒤 관심 단지 가격 확인
  }

  return { init };
})();
