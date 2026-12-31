// 관심 단지: 이 브라우저(localStorage)에만 저장하고 첫 화면에 모아 보여준다
const Fav = (() => {
  const KEY = 'jibalji-favorites';
  const $ = (id) => document.getElementById(id);
  const idOf = (f) => `${f.lawd}|${f.umdNm}|${f.aptNm}`;
  const today = () => new Date().toLocaleDateString('sv'); // 2026-12-25
  let list = read();
  const busy = new Set(); // 전월세를 확인하고 있는 지역
  let undo = null; // 방금 해제하기 전의 목록

  // 항목: { lawd, umdNm, aptNm, checked: 가격을 확인한 날, snap: { ymd, last }, known, news(아래 '바뀐 것' 참고), rent: { checked, ymd, type, jeonse, wolse, ratio } }
  // snap은 매매, rent는 매매와 같은 평형의 최근 전세·월세와 전세가율
  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      return Array.isArray(saved) ? saved.filter((f) => f && f.umdNm && f.aptNm && Data.regionName(f.lawd)) : [];
    } catch {
      return [];
    }
  }

  function write(next) {
    list = next;
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
      return true;
    } catch {
      return false; // 저장이 막힌 브라우저: 화면을 닫기 전까지만 유지
    }
  }

  const has = (id) => list.some((f) => idOf(f) === id);

  // ☆ 버튼. withText면 글자도 함께 표시 (상세 화면)
  function button(f, withText = false) {
    return `<button type="button" class="${withText ? 'btn ghost fav-btn' : 'fav-star'}" data-fav="${Fmt.esc(idOf(f))}"
      ${withText ? 'data-text' : ''} aria-label="${Fmt.esc(f.aptNm)} 관심 단지" aria-pressed="${has(idOf(f))}">${face(has(idOf(f)), withText)}</button>`;
  }
  const face = (on, withText) => (on ? '★' : '☆') + (withText ? (on ? ' 관심 단지' : ' 관심 단지에 저장') : '');

  function say(text, canUndo = false) {
    $('fav-status').innerHTML = text ? `${text}${canUndo ? ' <button type="button" id="fav-undo">되돌리기</button>' : ''}` : '';
  }

  function render() {
    document.querySelectorAll('[data-fav]').forEach((b) => {
      const on = has(b.dataset.fav);
      b.setAttribute('aria-pressed', on);
      b.textContent = face(on, 'text' in b.dataset);
    });
    $('fav-count').textContent = `${list.length}곳`;
    $('fav-box').classList.toggle('hidden', !list.length);
    $('fav-news').innerHTML = newsSummary();
    $('fav-list').innerHTML = list
      .map((f) => {
        const { sido, name } = Data.regionName(f.lawd);
        const ymd = Data.thisMonth();
        const last = f.snap?.last;
        return `<div class="apt-item">
          <a class="apt-card" href="${Data.detailHash({ lawd: f.lawd, ymd }, f)}">
            <span class="apt-name">${Fmt.esc(f.aptNm)}</span>
            <span class="muted">${sido} ${name} ${Fmt.esc(f.umdNm)}</span>
            <span class="apt-price">${last ? Fmt.manwon(last.price) : f.snap ? '매매 없음' : '확인 중…'}</span>
            <span class="muted">${last ? Data.lastLabel(last) : f.snap ? '최근 1년' : '&nbsp;'}</span>
            ${newsHtml(f)}${rentHtml(f)}
          </a>${button(f)}</div>`;
      })
      .join('');
    document.dispatchEvent(new Event('jibalji:fav')); // 비교 표에 알린다
  }

  function rentHtml(f) {
    const r = f.rent;
    // 매매 평형이 바뀌었으면 다른 평형끼리 나란히 보이지 않게 숨긴다
    if (!r || (f.snap?.last && r.type && r.type !== f.snap.last.type))
      return `<span class="fav-rent muted">${busy.has(f.lawd) ? '전세가율 확인 중…' : '전세가율은 다음 접속 때 확인해요.'}</span>`;
    const row = (label, value) => `<span><span class="muted">${label}</span> <b>${value}</b></span>`;
    return `<span class="fav-rent">
      ${row('전세가율', r.ratio ? Ratio.pct(r.ratio) : '계산할 수 없음')}
      ${row('전세', r.jeonse ? Data.priceText(r.jeonse) : '거래 없음')}
      ${row('월세', r.wolse ? Data.priceText(r.wolse) : '거래 없음')}</span>`;
  }

  // 한 지역의 관심 단지 전월세와 전세가율을 한꺼번에 확인한다
  async function updateRent(lawd, ymd) {
    if (busy.has(lawd)) return; // 진행 중인 확인이 끝날 때 새로 담은 단지까지 함께 채워진다
    busy.add(lawd);
    render();
    try {
      const [ratios, sale, jeonse, wolse] = await Promise.all([
        Ratio.load(lawd, ymd), Data.load(lawd, ymd), Data.load(lawd, ymd, 'jeonse'), Data.load(lawd, ymd, 'wolse'),
      ]);
      const missing = ratios.failed.length > 0;
      write(
        list.map((f) => {
          if (f.lawd !== lawd || (missing && f.rent)) return f;
          const mine = (r) => r.umdNm === f.umdNm && r.aptNm === f.aptNm;
          const [s, j, w] = [sale, jeonse, wolse].map((d) => d.rows.filter(mine));
          const base = [s, j, w].find((rows) => rows.length); // 매매가 없으면 전세, 월세 순으로 평형을 정한다
          const type = f.snap?.last?.type ?? (base ? Data.mainLast(base).type : null);
          const recent = (rows) => {
            const same = rows.filter((r) => r.type === type);
            if (!same.length) return null;
            const { kind, price, deposit, date } = Data.mainLast(same);
            return { kind, price, deposit, date };
          };
          const ratio = ratios.list.find((r) => mine(r) && r.type === type)?.ratio || null;
          return { ...f, rent: { checked: missing ? '' : today(), ymd, type, jeonse: recent(j), wolse: recent(w), ratio } };
        })
      );
    } catch {
      // 다음에 접속할 때 다시 시도
    }
    busy.delete(lawd);
    render();
  }

  // 불러온 지역 자료로 저장된 가격을 갱신. 더 옛날 기준월이나 빠진 달이 있는 자료로는 덮어쓰지 않는다
  function observe(d) {
    if (d.kind !== 'sale') return; // 관심 단지에는 매매가를 보여준다
    let changed = false;
    const next = list.map((f) => {
      if (f.lawd !== d.lawd || (f.snap && (d.ymd < f.snap.ymd || d.failed.length))) return f;
      const mine = (r) => r.aptNm === f.aptNm && r.umdNm === f.umdNm;
      const rows = d.rows.filter(mine);
      const r = rows.length ? Data.mainLast(rows) : null;
      const last = r && { price: r.price, type: r.type, date: r.date };
      changed = true;
      const saved = { ...f, snap: { ymd: d.ymd, last } };
      // 이번 달까지 빠짐없이 받은 자료로만 새 거래를 가린다
      if (d.ymd !== Data.thisMonth() || d.failed.length || d.sample !== (f.known?.sample ?? d.sample)) return saved;
      return { ...saved, checked: today(), ...compare(f, rows, d.canceled.filter((c) => mine(c) && !c.again), last, d.sample) };
    });
    if (!changed) return;
    write(next);
    render();
  }

  // ── 지난번에 본 뒤 바뀐 것 ──
  // known: { from, keys, last, sample } 지난번까지 본 거래. 신고가 늦게 올라오는 것을 생각해 최근 석 달치를 기억한다
  // news: { since: 지난번 확인한 날, deals: [새 거래], canceled: 취소된 건수, base: 그때의 최근 거래, last: 지금의 최근 거래 }
  const dealKey = (r) => `${r.date}|${r.type}|${r.floor}|${r.price}`;

  function compare(f, rows, canceled, last, sample) {
    const start = Data.monthAgo(3);
    const from = `${start.slice(0, 4)}-${start.slice(4)}-01`;
    const known = { from, keys: rows.filter((r) => r.date >= from).map(dealKey), last, sample };
    if (!f.known) return { known, news: null }; // 처음 저장한 날은 비교할 것이 없다
    const seen = new Set(f.known.keys);
    const fresh = rows.filter((r) => r.date >= f.known.from && !seen.has(dealKey(r))).map(({ date, type, floor, price }) => ({ date, type, floor, price }));
    const gone = canceled.filter((r) => seen.has(dealKey(r))).length;
    // 같은 날 다시 열면 아침에 알려준 새 거래도 계속 보여준다
    const old = f.checked === today() && f.news ? f.news : { since: f.checked, deals: [], canceled: 0, base: f.known.last };
    const deals = [...fresh, ...old.deals].sort((a, b) => b.date.localeCompare(a.date));
    return { known, news: { ...old, deals, canceled: old.canceled + gone, last } };
  }

  const isNew = (lawd, r) =>
    list.some((f) => f.lawd === lawd && f.umdNm === r.umdNm && f.aptNm === r.aptNm && f.news?.deals.some((x) => dealKey(x) === dealKey(r)));

  function newsHtml({ news }) {
    if (!news || (!news.deals.length && !news.canceled)) return '';
    const { deals, canceled, base, last } = news;
    const parts = [deals.length && `새 거래 ${deals.length}건`, canceled && `취소 ${canceled}건`].filter(Boolean).join(' · ');
    const diff = base && last && base.type === last.type && deals.some((r) => r.type === last.type) ? last.price - base.price : 0;
    const top = deals[0];
    return `<span class="fav-news"><b>${parts}</b>
      ${top ? `<span>${top.date.slice(5).replace('-', '.')} · ${top.type}㎡ ${Fmt.esc(top.floor)}층 ${Fmt.manwon(top.price)}</span>` : ''}
      ${diff ? `<span class="${diff > 0 ? 'up' : 'down'}">${last.type}㎡ 최근 거래가 ${diff > 0 ? '▲' : '▼'} ${Fmt.manwon(Math.abs(diff))}</span>` : ''}</span>`;
  }

  function newsSummary() {
    const seen = list.filter((f) => f.news && f.checked === today());
    if (!seen.length || list.some((f) => f.known && f.checked !== today())) return ''; // 확인이 끝난 뒤에 알려준다
    const count = seen.reduce((n, f) => n + f.news.deals.length, 0), canceled = seen.reduce((n, f) => n + f.news.canceled, 0);
    const days = new Set(seen.map((f) => f.news.since));
    const [, m, d] = [...days][0].split('-');
    const when = days.size === 1 ? `지난번에 본 ${Number(m)}월 ${Number(d)}일 뒤로` : '지난번에 본 뒤로';
    if (!count && !canceled) return `${when} 새로 올라온 거래가 없어요.`;
    return `${when} <b>${[count && `새 거래 ${Fmt.num(count)}건`, canceled && `취소 ${Fmt.num(canceled)}건`].filter(Boolean).join(', ')}</b>이 올라왔어요.`;
  }

  // 오늘 아직 확인하지 않은 단지의 가격을 지역별로 차례차례 새로 불러온다
  async function refresh() {
    const old = list.filter((f) => f.checked !== today() || !f.known);
    for (const lawd of new Set(old.map((f) => f.lawd))) {
      try {
        observe(await Data.load(lawd, Data.thisMonth()));
      } catch {
        // 다음에 접속할 때 다시 시도. 그동안은 저장해 둔 가격과 날짜를 보여준다
      }
    }
    const stale = list.filter((f) => f.rent?.checked !== today() || (f.snap?.last && f.rent.type !== f.snap.last.type));
    for (const lawd of new Set(stale.map((f) => f.lawd))) await updateRent(lawd, Data.thisMonth());
  }

  async function toggle(id) {
    const [lawd, umdNm, aptNm] = id.split('|');
    if (has(id)) {
      undo = list;
      write(list.filter((f) => idOf(f) !== id));
      say(`${Fmt.esc(aptNm)}을(를) 관심 단지에서 뺐어요.`, true);
      return render();
    }
    const saved = write([{ lawd, umdNm, aptNm }, ...list]);
    say(saved ? '' : '이 브라우저에서는 저장할 수 없어, 창을 닫으면 목록이 사라져요.');
    render();
    try {
      observe(await Data.load(lawd, Data.thisMonth()));
    } catch {
      // 가격은 다음 접속 때 확인
    }
    updateRent(lawd, Data.thisMonth());
  }

  function init() {
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fav]');
      if (b) toggle(b.dataset.fav);
      else if (e.target.id === 'fav-undo' && undo) {
        write(undo);
        undo = null;
        say('');
        render();
        refresh();
      }
    });
    window.addEventListener('storage', (e) => {
      if (e.key !== KEY && e.key !== null) return;
      list = read();
      render();
    });
    render();
  }

  const items = () => list.map((f) => ({ id: idOf(f), lawd: f.lawd, umdNm: f.umdNm, aptNm: f.aptNm }));

  return { init, items, isNew, button, observe, refresh };
})();
