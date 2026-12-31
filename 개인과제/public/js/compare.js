// 관심 단지 나란히 비교: 저장한 단지 2~3곳을 같은 기준으로 한 표에 놓는다
const Compare = (() => {
  const KEY = 'jibalji-compare'; // { open, picks: [단지], home: 내 집, types: { 단지: 고른 평형 } }
  const MAX = 3;
  const MIN = 2; // 1년 변화는 앞뒤 3개월에 거래가 각각 2건 이상일 때만
  const $ = (id) => document.getElementById(id);
  const loaded = new Map(); // 지역 → { sale, jeonse } (불러오는 중이면 없고, 실패하면 null)
  const loading = new Set();
  const RETRY = ' <button type="button" id="compare-retry">다시 불러오기</button>';
  let state = read();

  function read() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && Array.isArray(s.picks)) return { open: !!s.open, picks: s.picks, home: s.home || '', types: s.types || {} };
    } catch {
      // 저장된 것이 없거나 읽을 수 없으면 처음 상태로
    }
    return { open: false, picks: [], home: '', types: {} };
  }

  function save(next) {
    state = { ...state, ...next };
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // 저장이 막힌 브라우저에서는 화면을 닫기 전까지만 유지
    }
    render();
  }

  // 관심 단지에서 빠진 곳은 비교에서도 뺀다. 고른 곳이 모자라면 앞에서부터 채운다
  function chosen() {
    const all = Fav.items();
    const picks = state.picks.map((id) => all.find((f) => f.id === id)).filter(Boolean);
    if (!state.picks.length || picks.length < 2)
      for (const f of all) if (picks.length < 2 && !picks.includes(f)) picks.push(f);
    return picks.slice(0, MAX);
  }

  async function load(lawd) {
    if (loaded.get(lawd) || loading.has(lawd)) return;
    loading.add(lawd);
    loaded.delete(lawd);
    const ymd = Data.thisMonth();
    try {
      const sale = await Data.load(lawd, ymd);
      loaded.set(lawd, { sale }); // 매매를 먼저 보여주고 전세는 오는 대로 채운다
      render();
      const jeonse = await Data.load(lawd, ymd, 'jeonse').catch(() => null);
      loaded.set(lawd, { sale, jeonse });
    } catch {
      loaded.set(lawd, null);
    }
    loading.delete(lawd);
    render();
  }

  const mine = (f, d) => (d ? d.rows.filter((r) => r.umdNm === f.umdNm && r.aptNm === f.aptNm) : []);

  // 첫 단지(내 집을 정했으면 내 집)에서 가장 많이 거래된 평형과 가장 비슷한 평형을 고른다
  function pickTypes(cols) {
    const count = (c) => [...Data.groupBy(c.rows, (r) => r.type)].map(([type, list]) => ({ type, n: list.length }));
    const base = cols.find((c) => c.f.id === state.home && c.rows.length) || cols.find((c) => c.rows.length);
    if (!base) return;
    const target = state.types[base.f.id] || count(base).sort((a, b) => b.n - a.n)[0].type;
    for (const c of cols) {
      const types = count(c);
      c.types = types.map((t) => t.type).sort((a, b) => a - b);
      const saved = state.types[c.f.id];
      c.type = c.types.includes(saved)
        ? saved
        : types.sort((a, b) => Math.abs(a.type - target) - Math.abs(b.type - target) || b.n - a.n)[0]?.type;
    }
  }

  function measure(c) {
    const list = c.rows.filter((r) => r.type === c.type);
    const { sale, jeonse } = c.data;
    c.total = c.rows.length;
    c.count = list.length;
    if (list.length) {
      c.last = list.reduce((a, b) => (b.date > a.date ? b : a));
      c.price = Data.median(list.map((r) => r.price));
      c.ppa = Data.median(list.map((r) => r.ppa));
      const part = (months) => list.filter((r) => months.includes(r.ym)).map((r) => r.price);
      const before = part(sale.months.slice(0, 3)), after = part(sale.months.slice(-3));
      if (before.length >= MIN && after.length >= MIN) c.change = Data.median(after) / Data.median(before) - 1;
    }
    c.waiting = jeonse === undefined;
    const rents = mine(c.f, jeonse).filter((r) => r.type === c.type && r.dealingGbn !== '갱신');
    if (rents.length) c.jeonse = Data.median(rents.map((r) => r.price));
  }

  // 좁은 화면에서도 세 곳이 들어가도록 "12.85억"처럼 짧게 쓴다
  const short = (v) => Fmt.axis(Math.round(v / 100) * 100);
  const sub = (text) => `<span class="muted">${text}</span>`;
  const signed = (v, text) => `<span class="${v > 0 ? 'up' : 'down'}">${v > 0 ? '+' : '-'}${text}</span>`;

  function rowsOf(cols) {
    const home = cols.find((c) => c.f.id === state.home);
    const thisYear = new Date().getFullYear();
    const rent = (c, show) => (c.waiting ? sub('확인 중…') : show ? show() : sub('거래 없음'));
    const diff = (c) => {
      if (c === home) return sub('내 집');
      if (!home.price || !c.price) return sub('-');
      const d = Math.round((c.price - home.price) / 100) * 100;
      return d ? signed(d, short(Math.abs(d))) : '같음';
    };
    return [
      [`1년 중위가 ${Terms.html('median')}`, (c) => (c.price ? `<b>${short(c.price)}</b>` : sub('거래 없음'))],
      home && ['내 집과 차이', diff],
      ['최근 거래', (c) => (c.last ? `${short(c.last.price)}<br>${sub(c.last.date.slice(2).replace(/-/g, '.'))}` : sub('-'))],
      [`평당가 ${Terms.html('ppa')}`, (c) => (c.ppa ? `${Fmt.num(c.ppa)}만` : sub('-'))],
      ['1년 변화', (c) => (c.change == null ? sub('거래 적음') : Math.abs(c.change) < 0.0005 ? '0%' : signed(c.change, `${Fmt.num(Math.abs(c.change) * 100, 1)}%`))],
      ['전세 중위가', (c) => rent(c, c.jeonse && (() => short(c.jeonse)))],
      [`전세가율 ${Terms.html('ratio')}`, (c) => (c.waiting ? sub('확인 중…') : c.jeonse && c.price ? Ratio.pct(c.jeonse / c.price) : sub('-'))],
      ['1년 거래', (c) => `${Fmt.num(c.count)}건<br>${sub(`단지 전체 ${Fmt.num(c.total)}건`)}`],
      ['준공', (c) => (c.rows.length ? `${Fmt.esc(c.rows[0].buildYear)}년<br>${sub(`${thisYear - c.rows[0].buildYear + 1}년 차`)}` : sub('-'))],
    ].filter(Boolean);
  }

  function table(cols) {
    const ready = cols.filter((c) => c.data);
    pickTypes(ready);
    ready.forEach(measure);
    const cell = (c, show) => (c.data ? show(c) : sub(loaded.get(c.f.lawd) === null ? '-' : '…'));
    const typeCell = (c) =>
      c.types?.length
        ? `<select data-type-of="${Fmt.esc(c.f.id)}" aria-label="${Fmt.esc(c.f.aptNm)} 전용면적">${c.types.map((t) => `<option value="${t}" ${t === c.type ? 'selected' : ''}>${t}㎡</option>`).join('')}</select>`
        : sub('-');
    return `<div class="table-wrap"><table class="data-table compare">
      <thead><tr><th><span class="sr-only">항목</span></th>${cols
        .map(({ f }) => `<th scope="col"><a href="${Data.detailHash({ lawd: f.lawd, ymd: Data.thisMonth() }, f)}">${Fmt.esc(f.aptNm)}</a>${sub(`${Data.regionName(f.lawd).name} ${Fmt.esc(f.umdNm)}`)}</th>`)
        .join('')}</tr></thead>
      <tbody><tr><th scope="row">전용면적</th>${cols.map((c) => `<td>${cell(c, typeCell)}</td>`).join('')}</tr>
      ${rowsOf(cols).map(([label, show]) => `<tr><th scope="row">${label}</th>${cols.map((c) => `<td>${cell(c, show)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  function notes(cols) {
    const list = [];
    const bad = cols.filter((c) => loaded.get(c.f.lawd) === null || c.data?.jeonse === null).map((c) => c.f.aptNm);
    if (bad.length) list.push(`${bad.map(Fmt.esc).join(', ')} 자료를 모두 불러오지 못했습니다.${RETRY}`);
    const failed = new Set(cols.flatMap((c) => [...(c.data?.sale.failed || []), ...(c.data?.jeonse?.failed || [])]));
    if (failed.size) list.push(`${[...failed].sort().map(Fmt.ym).join(', ')} 자료 일부가 빠졌습니다.${bad.length ? '' : RETRY}`);
    const types = cols.map((c) => c.type).filter(Boolean);
    if (types.length > 1 && Math.max(...types) - Math.min(...types) > 10) list.push('평형 차이가 커서 가격보다 <b>평당가</b>로 비교하는 게 좋아요.');
    if (cols.some((c) => c.data && c.count && c.count < 3)) list.push('거래가 3건보다 적은 평형은 가격이 크게 흔들릴 수 있어요.');
    return list.map((x) => `<p class="apt-tip">${x}</p>`).join('');
  }

  function render() {
    const all = Fav.items();
    $('compare-start').classList.toggle('hidden', all.length < 2);
    $('compare-hint').classList.toggle('hidden', all.length !== 1);
    const open = state.open && all.length > 1;
    $('compare-start').setAttribute('aria-expanded', open);
    $('compare-start').textContent = open ? '비교 닫기' : '나란히 비교하기';
    $('compare-body').classList.toggle('hidden', !open);
    if (!open) return;

    const picks = chosen();
    const cols = picks.map((f) => {
      const data = loaded.get(f.lawd);
      return { f, data, rows: mine(f, data?.sale) };
    });
    for (const f of picks) if (!loaded.has(f.lawd)) load(f.lawd);

    // 다시 그려도 누르던 버튼에 머물게 한다
    const at = document.activeElement;
    const back = at?.dataset.pick ? ['pick', at.dataset.pick] : at?.dataset.typeOf ? ['typeOf', at.dataset.typeOf] : null;
    $('compare-picks').innerHTML = all
      .map((f) => {
        const on = picks.some((x) => x.id === f.id);
        return `<button type="button" class="chip" data-pick="${Fmt.esc(f.id)}" aria-pressed="${on}">${Fmt.esc(f.aptNm)}</button>`;
      })
      .join('');
    $('compare-home').innerHTML = `<option value="">정하지 않음</option>${picks.map((f) => `<option value="${Fmt.esc(f.id)}">${Fmt.esc(f.aptNm)}</option>`).join('')}`;
    $('compare-home').value = picks.some((f) => f.id === state.home) ? state.home : '';
    $('compare-table').innerHTML = table(cols) + notes(cols);
    if (back) [...$('compare-body').querySelectorAll('[data-pick], [data-type-of]')].find((e) => e.dataset[back[0]] === back[1])?.focus({ preventScroll: true });
  }

  function togglePick(id) {
    const picks = chosen().map((f) => f.id);
    const on = picks.includes(id);
    if (on && picks.length <= 2) return ($('compare-note').textContent = '두 곳은 남아 있어야 해요. 다른 단지를 먼저 골라 주세요.');
    if (!on && picks.length >= MAX) return ($('compare-note').textContent = `한 번에 ${MAX}곳까지 비교할 수 있어요. 하나를 먼저 빼 주세요.`);
    $('compare-note').textContent = '';
    save({ picks: on ? picks.filter((x) => x !== id) : [...picks, id] });
  }

  function init() {
    $('compare-start').addEventListener('click', () => save({ open: !state.open }));
    $('compare-picks').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick]');
      if (b) togglePick(b.dataset.pick);
    });
    $('compare-home').addEventListener('change', (e) => save({ home: e.target.value }));
    $('compare-table').addEventListener('change', (e) => {
      const id = e.target.dataset.typeOf;
      if (id) save({ types: { ...state.types, [id]: Number(e.target.value) } });
    });
    $('compare-table').addEventListener('click', (e) => {
      if (e.target.id !== 'compare-retry') return;
      for (const [lawd, d] of loaded) if (!d || !d.jeonse || d.sale.failed.length || d.jeonse.failed.length) loaded.delete(lawd);
      render();
    });
    document.addEventListener('jibalji:fav', render);
  }

  return { init };
})();
