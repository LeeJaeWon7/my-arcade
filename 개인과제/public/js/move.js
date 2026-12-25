// 갈아타기 계산기: 내 집을 판 돈 + 종자돈 + 대출로 살 수 있는 집
const Move = (() => {
  const $ = (id) => document.getElementById(id);
  const val = (id) => Math.max(0, Number($(id).value) || 0);
  const won = (v) => Fmt.manwon(v);
  const row = (label, value, cls = '') => `<div class="row ${cls}"><span>${label}</span><span>${value}</span></div>`;
  const big = (label, value, sub) => `<div class="big"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
  const years = (m) => `${Math.floor(m / 12)}년${m % 12 ? ` ${m % 12}개월` : ''}`;
  let best = null; // 고른 지역에서 살 수 있는 최대 금액 (만원)
  let listTicket = 0;

  function read() {
    const buyDate = $('mv-buy-date').value, sellDate = $('mv-sell-date').value;
    const held = buyDate && sellDate ? MoveRules.monthsBetween(buyDate, sellDate) : -1;
    const lived = Math.floor(val('mv-live-y')) * 12 + Math.floor(val('mv-live-m'));
    return {
      buy: val('mv-buy'), sell: val('mv-sell'), extra: val('mv-costs'), held, lived,
      year: Number(sellDate.slice(0, 4)), regulatedAtBuy: $('mv-reg').value !== 'no', owners: $('mv-joint').checked ? 2 : 1,
      debtHome: val('mv-loan') + val('mv-deposit'), seed: val('mv-seed'), lawd: $('mv-to-sigungu').value,
      opt: {
        income: val('mv-income'), debt: val('mv-debt'), rate: val('mv-rate'), years: Math.max(1, val('mv-years')),
        large: $('mv-large').value === 'large', moving: val('mv-moving'),
      },
    };
  }

  const LIMITED_BY = {
    ltv: (z) => `집값의 ${z.ltv * 100}%까지만 빌릴 수 있음 (LTV)`,
    dsr: () => '소득에 비해 갚을 돈이 많아 줄어듦 (DSR 40%)',
    cap: () => '집값에 따른 대출 상한에 걸림 (15억 이하 6억, 25억 이하 4억, 초과 2억)',
  };

  function calc() {
    best = null;
    resetList();
    const v = read();
    const stop = (msg) => {
      $('mv-summary').innerHTML = big('살 수 있는 집', '-', msg);
      $('mv-detail').innerHTML = '';
    };
    if (!v.buy || !v.sell) return stop('산 가격과 팔 가격을 입력하세요');
    if (v.held < 0) return stop('산 날과 팔 날을 확인하세요');
    if (v.lived > v.held) return stop('실제로 산 기간이 가지고 있던 기간보다 길어요');

    const zoneId = MoveRules.zoneOf(v.lawd), zone = MoveRules.ZONES[zoneId];
    const sellFee = Calculators.saleFee(v.sell);
    const input = { ...v, costs: v.extra + sellFee };
    const t = MoveRules.saleTax(input);
    const net = v.sell - v.debtHome - t.tax - sellFee;
    const cash = net + v.seed;
    const r = MoveRules.maxPrice(cash, zoneId, v.opt);
    const { sido, name } = Data.regionName(v.lawd);

    if (r) {
      best = r.price;
      const s = r.loan ? Calculators.loanSchedule(r.loan * 10000, v.opt.rate, Math.min(v.opt.years, zone.maxYears) * 12, 0, 'equal-payment') : [];
      $('mv-summary').innerHTML =
        big(`${sido} ${name}에서 살 수 있는 집`, `최대 ${won(r.price)}`, `${zone.name} · 대출 ${won(r.loan)}${s.length ? ` · 매달 ${Fmt.manwon(s[0].payment / 10000)} 상환` : ''}`);
    } else {
      $('mv-summary').innerHTML = big('살 수 있는 집', '없음', cash <= 0 ? '집을 판 돈으로 대출·보증금·세금을 갚으면 남는 돈이 없어요' : '남는 돈으로 부대비용을 내기 어려워요');
    }

    const taxNote = !t.exempt ? '비과세 안 됨' : t.gain <= 0 ? '이익 없음' : t.taxable ? '12억 초과분만 과세' : '1주택 비과세';
    $('mv-detail').innerHTML = `
      <h3>1. 내 집을 팔면</h3>
      ${row('팔 가격', won(v.sell))}
      ${row('갚을 대출·보증금', `- ${won(v.debtHome)}`)}
      ${row(`양도소득세 (${taxNote})`, t.tax ? `- ${won(t.tax)}` : '0원')}
      ${row('중개보수 (상한)', `- ${won(sellFee)}`)}
      ${row('추가 종자돈', `+ ${won(v.seed)}`)}
      ${row('쓸 수 있는 내 돈', won(cash), 'total')}
      ${r ? `<h3>2. 새 집을 사면</h3>
      ${row('쓸 수 있는 내 돈', won(cash))}
      ${row('대출', `+ ${won(r.loan)}`)}
      ${row('취득세 등', `- ${won(r.tax)}`)}
      ${row('중개보수 (상한)', `- ${won(r.fee)}`)}
      ${row('이사·등기 비용', `- ${won(v.opt.moving)}`)}
      ${row('살 수 있는 최대 가격', won(r.price), 'total')}
      <p class="disclaimer">대출 한도: ${LIMITED_BY[r.limit.by](zone)}</p>` : ''}
      ${checks(v, t, zoneId)}
      ${zoneTable(cash, v.opt, zoneId)}
      ${yearTable(input, t)}`;
    $('mv-find').disabled = !best;
  }

  // 놓치기 쉬운 점
  function checks(v, t, zoneId) {
    const list = [];
    if (!t.exempt) {
      const wait = [];
      if (v.held < 24) wait.push(`보유 2년까지 ${24 - v.held}개월`);
      if (v.regulatedAtBuy && v.lived < 24) wait.push(`거주 2년까지 ${24 - v.lived}개월`);
      list.push(`<b>아직 양도세 비과세가 아니에요.</b> ${wait.join(', ')}이 남았습니다. 기간을 채운 뒤 팔면 세금이 크게 줄 수 있어요.`);
    }
    if ($('mv-reg').value === 'unknown') list.push('살 때 조정대상지역이었는지 몰라서 <b>거주 2년이 필요한 것으로</b> 계산했어요.');
    if (v.year >= 2028 && t.taxable && v.lived < 24) list.push('2028년 이후 거주 2년 미만인 집의 공제는 확인되지 않아 <b>공제 없이</b> 계산했어요. 실제 세금은 더 적을 수 있습니다.');
    if (!v.opt.income) list.push('연소득이 0원이면 대출을 받을 수 없는 것으로 계산해요.');
    if (zoneId === 'regulated')
      list.push('사려는 곳은 <b>토지거래허가구역</b>이에요. 허가를 받아야 살 수 있고, 허가 후 4개월 안에 들어가 2년 동안 직접 살아야 합니다.');
    list.push('새 집을 <b>먼저 사는 경우</b>에는 보통 6개월 안에 기존 집을 판다는 조건으로 대출을 받습니다. 양도세 비과세를 받으려면 기존 집을 2~3년 안에 팔아야 하고, 두 집이 모두 조정대상지역이면 2년이에요.');
    return `<h3>확인하세요</h3><ul class="checks">${list.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  }

  function zoneTable(cash, opt, current) {
    const rows = Object.entries(MoveRules.ZONES).map(([id, z]) => {
      const r = MoveRules.maxPrice(cash, id, opt);
      return `<tr class="${id === current ? 'on' : ''}"><td>${z.name}</td><td class="num price">${r ? won(r.price) : '-'}</td><td class="num">${r ? won(r.loan) : '-'}</td></tr>`;
    });
    return `<h3>어디서 사느냐에 따라</h3><div class="table-wrap"><table class="data-table">
      <thead><tr><th>지역</th><th class="num">최대 가격</th><th class="num">대출</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }

  // 12억 초과분에 세금을 내는 집은 2028·2029년에 공제가 바뀌는 영향을 보여준다
  function yearTable(input, t) {
    if (!t.exempt || !t.taxable || input.lived < 24 || input.held < 36) return '';
    const rows = [[2027, '2027년까지'], [2028, '2028년'], [2029, '2029년부터']].map(([year, label]) => {
      const x = MoveRules.saleTax({ ...input, year });
      return `<tr class="${Math.min(2029, Math.max(2027, input.year)) === year ? 'on' : ''}"><td>${label}</td><td class="num">${Fmt.num(x.rate * 100)}%</td><td class="num price">${won(x.tax)}</td></tr>`;
    });
    return `<h3>언제 파느냐에 따라</h3><div class="table-wrap"><table class="data-table">
      <thead><tr><th>파는 해</th><th class="num">공제율</th><th class="num">양도소득세</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>
      <p class="disclaimer">가격과 보유·거주 기간이 지금 입력한 값과 같다고 보고 비교했어요. 2028년부터 오래 가진 집보다 오래 산 집의 공제가 커집니다.</p>`;
  }

  /* ── 지역 고르기 ── */
  function fillRegions(prefix, lawd, onChange) {
    const sido = $(`${prefix}-sido`), sigungu = $(`${prefix}-sigungu`);
    const fill = () => (sigungu.innerHTML = Object.entries(REGIONS[sido.value]).map(([n, c]) => `<option value="${c}">${n}</option>`).join(''));
    sido.innerHTML = Object.keys(REGIONS).map((s) => `<option>${s}</option>`).join('');
    sido.value = Data.regionName(lawd).sido;
    fill();
    sigungu.value = lawd;
    sido.addEventListener('change', () => { fill(); onChange(); });
    sigungu.addEventListener('change', onChange);
  }

  /* ── 내 아파트 시세 찾기 ── */
  let mine = null; // 단지별 거래 [이름표, 거래들]
  let mineTicket = 0;
  async function loadMine() {
    const my = ++mineTicket;
    mine = null;
    $('mv-apt').value = '';
    $('mv-apts').innerHTML = '';
    $('mv-type').innerHTML = '';
    $('mv-apt-status').textContent = '단지 목록을 불러오는 중…';
    try {
      const d = await Data.load($('mv-from-sigungu').value, Data.lastMonth());
      if (my !== mineTicket) return;
      mine = Data.groupBy(d.rows, (r) => `${r.aptNm} (${r.umdNm})`);
      $('mv-apts').innerHTML = [...mine.keys()].sort().map((n) => `<option value="${Fmt.esc(n)}"></option>`).join('');
      $('mv-apt-status').textContent = `${d.sample ? '가상 데이터 · ' : ''}단지 이름을 입력하고 목록에서 고르세요.`;
    } catch {
      if (my === mineTicket) $('mv-apt-status').textContent = '불러오지 못했습니다. 팔 가격을 직접 입력해 주세요.';
    }
  }

  function pickMine() {
    const rows = mine?.get($('mv-apt').value);
    if (!rows) return ($('mv-type').innerHTML = '');
    const types = [...Data.groupBy(rows, (r) => r.type)].sort((a, b) => a[0] - b[0]);
    $('mv-type').innerHTML = types.map(([t, l]) => `<option value="${t}">${t}㎡ (${l.length}건)</option>`).join('');
    $('mv-type').value = [...types].sort((a, b) => b[1].length - a[1].length)[0][0];
    fillPrice();
  }

  function fillPrice() {
    const rows = mine?.get($('mv-apt').value)?.filter((r) => r.type === Number($('mv-type').value));
    if (!rows?.length) return;
    const last = Data.mainLast(rows);
    $('mv-sell').value = last.price;
    $('mv-sell').dispatchEvent(new Event('input', { bubbles: true }));
    $('mv-apt-status').textContent = `최근 거래 ${won(last.price)} (${last.date})을 팔 가격에 넣었어요. 직접 고쳐도 됩니다.`;
  }

  /* ── 살 수 있는 아파트 ── */
  function resetList() {
    listTicket++;
    $('mv-list').innerHTML = '';
    $('mv-list-status').textContent = '';
    $('mv-find').disabled = true;
  }

  async function findApts() {
    const my = ++listTicket;
    const lawd = $('mv-to-sigungu').value, limit = best, large = $('mv-large').value === 'large';
    $('mv-list').innerHTML = '';
    $('mv-list-status').textContent = '최근 1년 거래에서 찾는 중…';
    try {
      const d = await Data.load(lawd, Data.lastMonth());
      if (my !== listTicket) return;
      const all = [...Data.groupBy(d.rows.filter((r) => r.area > 85 === large), (r) => `${r.umdNm}|${r.aptNm}|${r.type}`).values()].map((rows) => ({ last: Data.mainLast(rows), n: rows.length }));
      const found = all.filter((x) => x.last.price <= limit).sort((a, b) => b.last.price - a.last.price);
      $('mv-list-status').textContent = found.length
        ? `${d.sample ? '가상 데이터 · ' : ''}최근 거래가가 ${won(limit)} 이하인 평형 ${Fmt.num(found.length)}개${found.length > 30 ? ' 중 비싼 순 30개' : ''}`
        : '이 금액으로 거래된 아파트가 최근 1년 동안 없어요. 다른 지역을 골라 보세요.';
      $('mv-list').innerHTML = found.slice(0, 30).map(({ last, n }) => `<a class="apt-card" href="${Data.detailHash(d, last)}">
          <span class="apt-name">${Fmt.esc(last.aptNm)}</span>
          <span class="muted">${Fmt.esc(last.umdNm)} · ${Fmt.esc(last.buildYear)}년 · 1년간 ${n}건</span>
          <span class="apt-price">${won(last.price)}</span>
          <span class="muted">${Data.lastLabel(last)}</span></a>`).join('');
    } catch {
      if (my === listTicket) $('mv-list-status').textContent = '불러오지 못했습니다. 잠시 후 다시 눌러 주세요.';
    }
  }

  function init() {
    const d = new Date();
    $('mv-sell-date').value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    $('mv-checked').textContent = MoveRules.CHECKED;
    fillRegions('mv-from', '11680', loadMine);
    fillRegions('mv-to', '11680', calc);
    $('mv-apt').addEventListener('focus', () => { if (!mine && !mineTicket) loadMine(); }); // 필요할 때만 불러온다
    $('mv-apt').addEventListener('input', pickMine);
    $('mv-type').addEventListener('change', fillPrice);
    // 시세 찾기 칸은 계산에 직접 쓰지 않으므로 뺀다
    const own = (e) => !e.target.closest('[data-finder]') && calc();
    $('mv-form').addEventListener('input', own);
    $('mv-form').addEventListener('submit', (e) => e.preventDefault());
    $('mv-find').addEventListener('click', findApts);
    calc();
  }

  return { init };
})();
