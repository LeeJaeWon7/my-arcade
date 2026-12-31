// 단지 상세 화면: 주소 #apt/지역코드/기준월/법정동/단지명(/jeonse 또는 /wolse)
const Detail = (() => {
  const $ = (id) => document.getElementById(id);
  let ticket = 0;

  function parse(hash) {
    const m = hash.match(/^#apt\/(\d{5})\/(\d{4}(?:0[1-9]|1[0-2]))\/([^/]+)\/([^/]+)(?:\/(jeonse|wolse))?$/);
    if (!m || !Data.regionName(m[1])) return null;
    try {
      return { lawd: m[1], ymd: m[2], umdNm: decodeURIComponent(m[3]), aptNm: decodeURIComponent(m[4]), kind: m[5] || 'sale' };
    } catch {
      return null;
    }
  }

  async function open(target) {
    const mine = ++ticket;
    const box = $('detail-body');
    box.innerHTML = '<p class="muted">단지 정보를 불러오는 중…</p>';
    window.scrollTo(0, 0);
    try {
      const d = await Data.load(target.lawd, target.ymd, target.kind);
      if (mine !== ticket) return;
      render(box, d, target);
      Fav.observe(d);
    } catch (err) {
      if (mine === ticket) box.innerHTML = `<div class="notice"><p>${Fmt.esc(err.message)}</p></div>`;
    }
  }

  // 거래 이력에서 무엇을 뺐는지 알려준다
  function leftNote(shown, canceled, list) {
    const direct = shown.filter((r) => !r.canceled).length - list.length;
    const real = canceled.filter((r) => !r.again), again = canceled.length - real.length;
    const top = Math.max(0, ...list.map((r) => r.price));
    const parts = [];
    if (direct || real.length) parts.push(`${[direct && `직거래 ${direct}건`, real.length && `취소된 거래 ${real.length}건`].filter(Boolean).join('과 ')}은 시세 계산에서 뺐어요.`);
    if (top && real.some((r) => r.price > top)) parts.push('취소된 거래 중에 실제 최고가보다 비싸게 신고된 것이 있어요.');
    if (shown.some((r) => r.gap)) parts.push('노란 표시는 앞뒤 3개월 중개 거래보다 20% 넘게 다른 거래예요. 층이나 집 상태 때문일 수도 있으니 이유를 확인해 보세요.');
    if (again) parts.push(`취소 후 같은 층·같은 가격으로 다시 신고된 ${again}건은 한 번만 보여줘요.`);
    return parts.join(' ');
  }

  function render(box, d, { umdNm, aptNm }, picked) {
    const mine = (list) => list.filter((r) => r.aptNm === aptNm && r.umdNm === umdNm).sort((a, b) => b.date.localeCompare(a.date));
    const sale = d.kind === 'sale';
    const rows = mine(Data.counted(d));
    const inPrice = new Set(rows);
    const canceled = sale ? mine(d.canceled) : [];
    // 거래 이력에는 시세 계산에서 뺀 거래도 표시한다
    const history = sale ? mine([...d.rows, ...d.direct, ...canceled.filter((r) => !r.again)]) : rows;
    const K = Data.KINDS[d.kind];
    const wolse = d.kind === 'wolse';
    const region = Data.regionName(d.lawd);
    const notice = Data.noticeHtml(d);
    const period = `${Fmt.ym(d.months[0])} ~ ${Fmt.ym(d.ymd)}`;
    const types = [...Data.groupBy(history, (r) => r.type)].map(([type, list]) => [type, list.filter((r) => inPrice.has(r))]).sort((a, b) => a[0] - b[0]);

    box.innerHTML = `
      ${notice ? `<div class="notice">${notice}</div>` : ''}
      <div class="panel-head">
        <h1>${Fmt.esc(aptNm)}</h1>
        <p class="muted">${region.sido} ${region.name} ${Fmt.esc(umdNm)}${history.length ? ` · ${Fmt.esc(history[0].buildYear)}년 준공 · 1년간 ${Fmt.num(rows.length)}건 ${K.label} 거래` : ''}</p>
        ${Fav.button({ lawd: d.lawd, umdNm, aptNm }, true)}
      </div>
      <div class="toggle kinds" role="group" aria-label="거래 종류">${Object.entries(Data.KINDS)
        .map(([k, v]) => `<button type="button" data-kind="${k}" aria-pressed="${k === d.kind}">${v.label}</button>`)
        .join('')}</div>
      ${history.length ? `
      <div class="card">
        <h2>평형별 가격</h2>
        <p class="muted">${period} · 평형을 누르면 아래 그래프와 거래 이력이 바뀝니다.${wolse ? ' 월세는 보증금이 클수록 낮아집니다.' : ''}</p>
        ${sale ? `<label class="checkbox"><input type="checkbox" id="detail-direct" ${Data.withDirect() ? 'checked' : ''} /> 직거래도 시세 계산에 넣기 ${Terms.html('direct')}</label>` : ''}
        <div class="table-wrap"><table class="data-table">
          <thead><tr><th>전용면적 ${Terms.html('area')}</th><th class="num">거래</th>${wolse ? '<th class="num">중위 보증금</th>' : ''}<th class="num">중위 ${K.price} ${Terms.html('median')}</th><th class="num">최저</th><th class="num">최고</th><th class="num">최근 거래</th></tr></thead>
          <tbody>${types
            .map(([type, list]) => {
              if (!list.length) return `<tr data-row="${type}"><td><button type="button" class="chip" data-type="${type}">${type}㎡ <span>(${Fmt.num(type / Data.PYEONG)}평)</span></button></td><td class="num">0건</td><td colspan="4" class="muted">직거래나 취소된 거래만 있어요</td></tr>`;
              const p = list.map((r) => r.price);
              return `<tr data-row="${type}">
                <td><button type="button" class="chip" data-type="${type}">${type}㎡ <span>(${Fmt.num(type / Data.PYEONG)}평)</span></button></td>
                <td class="num">${list.length}건</td>
                ${wolse ? `<td class="num">${Fmt.manwon(Data.median(list.map((r) => r.deposit)))}</td>` : ''}
                <td class="num price">${Fmt.manwon(Data.median(p))}</td>
                <td class="num">${Fmt.manwon(Math.min(...p))}</td>
                <td class="num">${Fmt.manwon(Math.max(...p))}</td>
                <td class="num">${Data.priceText(list[0])} <span class="muted">${list[0].date}</span></td></tr>`;
            })
            .join('')}</tbody>
        </table></div>
      </div>
      <div class="card">
        <h2 id="detail-chart-title"></h2>
        <p class="legend muted"><span class="key-dot"></span>개별 거래 <span class="key-line"></span>월 중위 ${K.price}${sale && !Data.withDirect() ? ' <span class="key-dot out"></span>직거래' : ''}</p>
        <div id="detail-chart" class="chart"></div>
      </div>
      <div class="card" id="detail-ratio"></div>
      <div class="card">
        <h2 id="detail-history-title"></h2>
        ${sale ? '<p id="detail-left" class="apt-tip muted"></p>' : ''}
        <div class="table-wrap"><table class="data-table">
          <thead><tr><th>계약일</th><th class="num">전용면적</th><th class="num">층</th><th class="num">${d.kind === 'sale' ? '거래금액' : K.price}</th><th class="num">${K.alt}</th><th>${K.type}</th></tr></thead>
          <tbody id="detail-tbody"></tbody>
        </table></div>
      </div>` : `<div class="card muted">이 기간에는 ${K.label} 거래가 없습니다.</div>`}`;
    box.querySelectorAll('[data-kind]').forEach((b) =>
      b.addEventListener('click', () => location.replace(Data.detailHash({ ...d, kind: b.dataset.kind }, { umdNm, aptNm })))
    );
    $('detail-direct')?.addEventListener('change', (e) => {
      const y = window.scrollY;
      Data.setDirect(e.target.checked);
      render(box, d, { umdNm, aptNm }, picked);
      window.scrollTo(0, y);
      $('detail-direct').focus({ preventScroll: true });
    });
    if (!history.length) return;
    Ratio.detail($('detail-ratio'), { lawd: d.lawd, ymd: d.ymd, umdNm, aptNm });

    function select(type) {
      picked = type;
      const list = rows.filter((r) => r.type === type);
      const shown = history.filter((r) => r.type === type);
      box.querySelectorAll('[data-type]').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.type) === type));
      $('detail-chart-title').textContent = `전용 ${type}㎡ 1년 ${K.price} 추이`;
      $('detail-history-title').textContent = `전용 ${type}㎡ 거래 이력 ${shown.length}건`;
      if (sale) $('detail-left').textContent = leftNote(shown, canceled.filter((r) => r.type === type), list);
      Chart.draw($('detail-chart'), {
        kind: 'line', height: 280, dots: shown.filter((r) => !r.canceled).map((r) => (inPrice.has(r) ? r : { ...r, out: true })), series: Data.monthly(list, d.months, 'price'), axis: Fmt.axis,
        label: `전용 ${type}㎡ 월별 가격 그래프. 좌우 화살표 키로 달을 옮길 수 있습니다.`,
        tip: (p) => `<span class="muted">${Fmt.ym(p.ym)}</span><strong>${p.value == null ? '거래 없음' : `중위 ${Fmt.manwon(p.value)}`}</strong><span>${p.count}건 거래</span>`,
        dotTip: (r) => `<span class="muted">${r.date}</span><strong>${Data.priceText(r)}</strong><span>${Fmt.esc(r.floor)}층 · ${r.area}㎡${r.out ? ' · 직거래' : ''}</span>`,
      });
      $('detail-tbody').innerHTML = shown
        .map((r) => `<tr class="${r.canceled ? 'canceled' : inPrice.has(r) ? '' : 'left-out'}"><td>${r.date}${sale && Fav.isNew(d.lawd, r) ? '<br><span class="tag">새 거래</span>' : ''}${Data.flagsHtml(r)}</td><td class="num">${r.area}㎡</td><td class="num">${Fmt.esc(r.floor)}</td>
          <td class="num price">${Fmt.manwon(r.price)}</td><td class="num">${Fmt.manwon(r[K.altKey])}</td><td><span class="tag">${Fmt.esc(r.dealingGbn)}</span></td></tr>`)
        .join('');
    }
    box.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => select(Number(b.dataset.type))));
    select(types.some(([t]) => t === picked) ? picked : [...types].sort((a, b) => b[1].length - a[1].length)[0][0]); // 가장 많이 거래된 평형부터
  }

  return { parse, open };
})();
