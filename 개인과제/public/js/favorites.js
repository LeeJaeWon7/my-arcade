// 관심 단지: 이 브라우저(localStorage)에만 저장하고 첫 화면에 모아 보여준다
const Fav = (() => {
  const KEY = 'jibalji-favorites';
  const $ = (id) => document.getElementById(id);
  const idOf = (f) => `${f.lawd}|${f.umdNm}|${f.aptNm}`;
  const today = () => new Date().toLocaleDateString('sv'); // 2026-12-25
  let list = read();
  let undo = null; // 방금 해제하기 전의 목록

  // 항목: { lawd, umdNm, aptNm, checked: 가격을 확인한 날, snap: { ymd, last } }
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
  function button(f, ymd, withText = false) {
    return `<button type="button" class="${withText ? 'btn ghost fav-btn' : 'fav-star'}" data-fav="${Fmt.esc(idOf(f))}" data-ymd="${ymd}"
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
    $('fav-list').innerHTML = list
      .map((f) => {
        const { sido, name } = Data.regionName(f.lawd);
        const ymd = latestYmd(f);
        const last = f.snap?.last;
        return `<div class="apt-item">
          <a class="apt-card" href="${Data.detailHash({ lawd: f.lawd, ymd }, f)}">
            <span class="apt-name">${Fmt.esc(f.aptNm)}</span>
            <span class="muted">${sido} ${name} ${Fmt.esc(f.umdNm)}</span>
            <span class="apt-price">${last ? Fmt.manwon(last.price) : f.snap ? '매매 없음' : '확인 중…'}</span>
            <span class="muted">${last ? Data.lastLabel(last) : f.snap ? '최근 1년' : '&nbsp;'}</span>
          </a>${button(f, ymd)}</div>`;
      })
      .join('');
  }

  const latestYmd = (f) => {
    const base = Data.lastMonth();
    return f.snap && f.snap.ymd > base ? f.snap.ymd : base;
  };

  // 불러온 지역 자료로 저장된 가격을 갱신. 더 옛날 기준월이나 빠진 달이 있는 자료로는 덮어쓰지 않는다
  function observe(d) {
    if (d.kind !== 'sale') return; // 관심 단지에는 매매가를 보여준다
    let changed = false;
    const next = list.map((f) => {
      if (f.lawd !== d.lawd || (f.snap && (d.ymd < f.snap.ymd || d.failed.length))) return f;
      const rows = d.rows.filter((r) => r.aptNm === f.aptNm && r.umdNm === f.umdNm);
      const last = rows.length ? Data.mainLast(rows) : null;
      changed = true;
      return { ...f, checked: today(), snap: { ymd: d.ymd, last: last && { price: last.price, type: last.type, date: last.date } } };
    });
    if (!changed) return;
    write(next);
    render();
  }

  // 오늘 아직 확인하지 않은 단지의 가격을 지역별로 차례차례 새로 불러온다
  async function refresh() {
    const old = list.filter((f) => f.checked !== today());
    const jobs = new Map(old.map((f) => [`${f.lawd}-${latestYmd(f)}`, [f.lawd, latestYmd(f)]]));
    for (const [lawd, ymd] of jobs.values()) {
      try {
        observe(await Data.load(lawd, ymd));
      } catch {
        // 다음에 접속할 때 다시 시도. 그동안은 저장해 둔 가격과 날짜를 보여준다
      }
    }
  }

  async function toggle(id, ymd) {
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
      observe(await Data.load(lawd, ymd));
    } catch {
      // 가격은 다음 접속 때 확인
    }
  }

  function init() {
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fav]');
      if (b) toggle(b.dataset.fav, b.dataset.ymd);
      else if (e.target.id === 'fav-undo' && undo) {
        write(undo);
        undo = null;
        say('');
        render();
      }
    });
    window.addEventListener('storage', (e) => {
      if (e.key !== KEY && e.key !== null) return;
      list = read();
      render();
    });
    render();
  }

  return { init, button, observe, refresh };
})();
