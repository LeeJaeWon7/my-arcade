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

  function render(box, d, { umdNm, aptNm }) {
    const rows = d.rows.filter((r) => r.aptNm === aptNm && r.umdNm === umdNm).sort((a, b) => b.date.localeCompare(a.date));
    const K = Data.KINDS[d.kind];
    const wolse = d.kind === 'wolse';
    const region = Data.regionName(d.lawd);
    const notice = Data.noticeHtml(d);
    const period = `${Fmt.ym(d.months[0])} ~ ${Fmt.ym(d.ymd)}`;
    const types = [...Data.groupBy(rows, (r) => r.type)].sort((a, b) => a[0] - b[0]);

    box.innerHTML = `
      ${notice ? `<div class="notice">${notice}</div>` : ''}
      <div class="panel-head">
        <h1>${Fmt.esc(aptNm)}</h1>
        <p class="muted">${region.sido} ${region.name} ${Fmt.esc(umdNm)}${rows.length ? ` · ${Fmt.esc(rows[0].buildYear)}년 준공 · 1년간 ${Fmt.num(rows.length)}건 ${K.label} 거래` : ''}</p>
        ${Fav.button({ lawd: d.lawd, umdNm, aptNm }, d.ymd, true)}
      </div>
      <div class="toggle kinds" role="group" aria-label="거래 종류">${Object.entries(Data.KINDS)
        .map(([k, v]) => `<button type="button" data-kind="${k}" aria-pressed="${k === d.kind}">${v.label}</button>`)
        .join('')}</div>
      ${rows.length ? `
      <div class="card">
        <h2>평형별 가격</h2>
        <p class="muted">${period} · 평형을 누르면 아래 그래프와 거래 이력이 바뀝니다.${wolse ? ' 월세는 보증금이 클수록 낮아집니다.' : ''}</p>
        <div class="table-wrap"><table class="data-table">
          <thead><tr><th>전용면적</th><th class="num">거래</th>${wolse ? '<th class="num">중위 보증금</th>' : ''}<th class="num">중위 ${K.price}</th><th class="num">최저</th><th class="num">최고</th><th class="num">최근 거래</th></tr></thead>
          <tbody>${types
            .map(([type, list]) => {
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
        <p class="legend muted"><span class="key-dot"></span>개별 거래 <span class="key-line"></span>월 중위 ${K.price}</p>
        <div id="detail-chart" class="chart"></div>
      </div>
      <div class="card" id="detail-ratio"></div>
      <div class="card">
        <h2 id="detail-history-title"></h2>
        <div class="table-wrap"><table class="data-table">
          <thead><tr><th>계약일</th><th class="num">전용면적</th><th class="num">층</th><th class="num">${d.kind === 'sale' ? '거래금액' : K.price}</th><th class="num">${K.alt}</th><th>${K.type}</th></tr></thead>
          <tbody id="detail-tbody"></tbody>
        </table></div>
      </div>` : `<div class="card muted">이 기간에는 ${K.label} 거래가 없습니다.</div>`}`;
    box.querySelectorAll('[data-kind]').forEach((b) =>
      b.addEventListener('click', () => location.replace(Data.detailHash({ ...d, kind: b.dataset.kind }, { umdNm, aptNm })))
    );
    if (!rows.length) return;
    Ratio.detail($('detail-ratio'), { lawd: d.lawd, ymd: d.ymd, umdNm, aptNm });

    function select(type) {
      const list = rows.filter((r) => r.type === type);
      box.querySelectorAll('[data-type]').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.type) === type));
      $('detail-chart-title').textContent = `전용 ${type}㎡ 1년 ${K.price} 추이`;
      $('detail-history-title').textContent = `전용 ${type}㎡ 거래 이력 ${list.length}건`;
      Chart.draw($('detail-chart'), {
        kind: 'line', height: 280, dots: list, series: Data.monthly(list, d.months, 'price'), axis: Fmt.axis,
        label: `전용 ${type}㎡ 월별 가격 그래프. 좌우 화살표 키로 달을 옮길 수 있습니다.`,
        tip: (p) => `<span class="muted">${Fmt.ym(p.ym)}</span><strong>${p.value == null ? '거래 없음' : `중위 ${Fmt.manwon(p.value)}`}</strong><span>${p.count}건 거래</span>`,
        dotTip: (r) => `<span class="muted">${r.date}</span><strong>${Data.priceText(r)}</strong><span>${Fmt.esc(r.floor)}층 · ${r.area}㎡</span>`,
      });
      $('detail-tbody').innerHTML = list
        .map((r) => `<tr><td>${r.date}</td><td class="num">${r.area}㎡</td><td class="num">${Fmt.esc(r.floor)}</td>
          <td class="num price">${Fmt.manwon(r.price)}</td><td class="num">${Fmt.manwon(r[K.altKey])}</td><td><span class="tag">${Fmt.esc(r.dealingGbn)}</span></td></tr>`)
        .join('');
    }
    box.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => select(Number(b.dataset.type))));
    select([...types].sort((a, b) => b[1].length - a[1].length)[0][0]); // 가장 많이 거래된 평형부터
  }

  return { parse, open };
})();
