// 전세가율: 같은 단지·같은 평형의 1년 전세 중위가 ÷ 1년 매매 중위가
const Ratio = (() => {
  const $ = (id) => document.getElementById(id);
  const MIN = 3; // 첫 화면 목록은 매매와 전세가 각각 3건 이상인 평형만 (한두 건이면 값이 크게 흔들림)
  const pct = (v) => `${Fmt.num(v * 100, 1)}%`;

  // 갱신 계약은 새 계약보다 싼 경우가 많아 지금 시세와 어긋나므로 뺀다
  async function load(lawd, ymd) {
    const [sale, jeonse] = await Promise.all([Data.load(lawd, ymd), Data.load(lawd, ymd, 'jeonse')]);
    const keyOf = (r) => `${r.umdNm}|${r.aptNm}|${r.type}`;
    const rents = Data.groupBy(jeonse.rows.filter((r) => r.dealingGbn !== '갱신'), keyOf);
    const list = [];
    for (const [key, sales] of Data.groupBy(sale.rows, keyOf)) {
      const rent = rents.get(key);
      if (!rent) continue;
      const s = Data.median(sales.map((r) => r.price)), j = Data.median(rent.map((r) => r.price));
      const { umdNm, aptNm, type } = sales[0];
      list.push({ umdNm, aptNm, type, sale: s, saleN: sales.length, jeonse: j, jeonseN: rent.length, ratio: j / s });
    }
    return { lawd, ymd, list, failed: [...new Set([...sale.failed, ...jeonse.failed])].sort() };
  }

  const failedText = (d) => (d.failed.length ? ` ${d.failed.map(Fmt.ym).join(', ')} 자료는 불러오지 못해 빠졌습니다.` : '');
  const priceCells = (r) =>
    `<td class="num price">${pct(r.ratio)}</td>
     <td class="num">${Fmt.manwon(r.sale)} <span class="muted">${r.saleN}건</span></td>
     <td class="num">${Fmt.manwon(r.jeonse)} <span class="muted">${r.jeonseN}건</span></td>`;
  const HEAD = '<th class="num">전세가율</th><th class="num">매매 중위가</th><th class="num">전세 중위가</th>';

  // ── 단지 상세 ──
  async function detail(box, { lawd, ymd, umdNm, aptNm }) {
    box.innerHTML = '<h2>전세가율</h2><p class="muted">매매와 전세 거래를 비교하는 중…</p>';
    try {
      const d = await load(lawd, ymd);
      const rows = d.list.filter((r) => r.umdNm === umdNm && r.aptNm === aptNm).sort((a, b) => a.type - b.type);
      box.innerHTML = `<h2>전세가율 ${Terms.html('ratio')}</h2>
        <p class="muted">매매가에 비해 전세가가 몇 %인지 보여줍니다. 거래가 적은 평형은 참고만 해 주세요.</p>
        ${rows.length
          ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>전용면적</th>${HEAD}</tr></thead>
             <tbody>${rows.map((r) => `<tr><td>${r.type}㎡</td>${priceCells(r)}</tr>`).join('')}</tbody></table></div>`
          : '<p>최근 1년 안에 매매와 새 전세 계약이 모두 있는 평형이 없어 계산할 수 없습니다.</p>'}
        <p class="disclaimer">최근 1년 중위가 기준이며 직거래와 갱신 계약은 뺐습니다. 비율이 높을수록 집값이 내렸을 때 보증금을 돌려받기 어려울 수 있어요.${failedText(d)}</p>`;
    } catch {
      box.innerHTML = '<h2>전세가율</h2><p class="muted">자료를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</p>';
    }
  }

  // ── 첫 화면 ──
  // 매매·전월세를 모두 받아야 해서, 버튼을 누른 뒤부터 계산한다
  let on = false;
  let view = null; // { lawd, ymd, area, keyword }
  let result = null;
  let loading = '';
  const keyOf = (v) => `${v.lawd}-${v.ymd}`;

  function home(next) {
    view = next;
    if (on) update();
  }

  async function update() {
    const key = keyOf(view);
    if (result && keyOf(result) === key) return draw();
    $('ratio-body').classList.add('hidden');
    $('ratio-status').textContent = '매매와 전세 거래를 비교하는 중… 처음에는 20초쯤 걸릴 수 있어요.';
    if (loading === key) return;
    loading = key;
    let d = null;
    try {
      d = await load(view.lawd, view.ymd);
    } catch {
      // 아래에서 안내
    }
    if (loading !== key) return; // 그사이 다른 지역을 골랐음
    loading = '';
    if (keyOf(view) !== key) return;
    if (d) {
      result = d.failed.length ? null : d; // 빠진 달이 있으면 다음에 다시 불러온다
      return draw(d);
    }
    on = false;
    $('ratio-start').classList.remove('hidden');
    $('ratio-status').textContent = '자료를 불러오지 못했습니다. 버튼을 다시 눌러 주세요.';
  }

  const SORTS = {
    high: (a, b) => b.ratio - a.ratio,
    low: (a, b) => a.ratio - b.ratio,
    many: (a, b) => b.saleN + b.jeonseN - a.saleN - a.jeonseN,
  };

  let shown = null;
  function draw(d = result) {
    shown = d;
    const list = d.list
      .filter((r) => r.saleN >= MIN && r.jeonseN >= MIN && view.area({ area: r.type + 0.5 }) && r.aptNm.includes(view.keyword))
      .sort(SORTS[$('ratio-sort').value]);
    $('ratio-status').textContent = '';
    $('ratio-body').classList.remove('hidden');
    $('ratio-summary').innerHTML = list.length
      ? `가운데 값 <strong>${pct(Data.median(list.map((r) => r.ratio)))}</strong> <span class="muted">(평형 ${Fmt.num(list.length)}개 기준)</span>`
      : '';
    $('ratio-tbody').innerHTML = list.length
      ? list
          .map((r) => `<tr><td><a href="${Data.detailHash(d, r)}">${Fmt.esc(r.aptNm)}</a> <span class="muted">${r.type}㎡</span></td>${priceCells(r)}<td>${Fmt.esc(r.umdNm)}</td></tr>`)
          .join('')
      : '<tr><td colspan="5" class="empty muted">조건에 맞는 단지가 없습니다.</td></tr>';
    $('ratio-note').textContent = `최근 1년 동안 매매와 새 전세 계약이 각각 ${MIN}건 이상인 평형만 보여줍니다. 직거래와 갱신 계약은 뺐습니다. 비율이 높을수록 집값이 내렸을 때 보증금을 돌려받기 어려울 수 있어요. 재건축을 앞둔 단지는 매매가가 높아 비율이 낮게 나오기도 합니다.${failedText(d)}`;
  }

  function init() {
    $('ratio-head').innerHTML = `<th>단지 · 전용면적</th>${HEAD}<th>법정동</th>`;
    $('ratio-start').addEventListener('click', () => {
      on = true;
      $('ratio-start').classList.add('hidden');
      update();
    });
    $('ratio-sort').addEventListener('change', () => draw(shown));
  }

  return { init, home, detail, load, pct };
})();
