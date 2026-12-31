// 갈아타기 계산기: 가진 집(최대 4채)을 판 돈 + 종자돈 + 대출로 살 수 있는 집
const Move = (() => {
  const $ = (id) => document.getElementById(id);
  const val = (id) => Math.max(0, Number($(id).value) || 0);
  const won = (v) => Fmt.manwon(v);
  const row = (label, value, cls = '') => `<div class="row ${cls}"><span>${label}</span><span>${value}</span></div>`;
  const big = (label, value, sub) => `<div class="big"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
  const MAX_HOMES = 4;
  const MAX_TARGETS = 5;
  const PAGE = 10; // 살 수 있는 아파트를 한 번에 보여주는 수
  const targets = ['11680']; // 사고 싶은 지역 코드
  const limits = new Map(); // 지역별로 살 수 있는 최대 금액 (만원)
  let listTicket = 0;
  let today = '';

  /* ── 가진 집 입력 ── */
  const moneyField = (k, label, value, note = '') =>
    `<label>${label} (만원)<input type="number" data-k="${k}" value="${value}" min="0" step="any" inputmode="numeric" /><span class="hint" data-won="${k}"></span>${note && `<span class="note">${note}</span>`}</label>`;

  let uid = 0;
  function addHome(v) {
    const box = document.createElement('fieldset');
    box.className = 'home';
    const listId = `mv-apts-${++uid}`;
    box.innerHTML = `
      <div class="home-title"><b></b><button type="button" class="home-del">이 집 빼기</button></div>
      <label class="plan">이 집을 어떻게 할까요?
        <select data-k="plan"><option value="sell">팔기</option><option value="keep">계속 가지고 있기</option></select></label>
      <div class="pair"><label>시·도 <select data-k="sido"></select></label><label>시·군·구 <select data-k="lawd"></select></label></div>
      <div class="selling">
        <details data-finder>
          <summary>내 아파트 최근 거래가 불러오기</summary>
          <label>단지명 <input type="text" data-k="apt" list="${listId}" autocomplete="off" placeholder="예: 래미안" /></label>
          <datalist id="${listId}"></datalist>
          <label>전용면적 <select data-k="type"></select></label>
          <p class="hint" data-k="status" role="status">단지명 칸을 누르면 위에서 고른 지역의 목록을 불러와요.</p>
        </details>
        ${moneyField('sell', '팔 가격', v.sell)}
        ${moneyField('buy', '산 가격', v.buy)}
      </div>
      <div class="pair"><label>산 날 (잔금일) <input type="date" data-k="buyDate" value="${v.buyDate}" /></label>
        <label class="selling">팔 날 (잔금일) <input type="date" data-k="sellDate" value="${today}" /></label></div>
      <div class="selling">
        <div class="pair"><label>직접 산 기간 (년) <input type="number" data-k="liveY" value="${v.liveY}" min="0" step="1" inputmode="numeric" /></label>
          <label>(개월) <input type="number" data-k="liveM" value="0" min="0" max="11" step="1" inputmode="numeric" /></label></div>
        <label>살 때 조정대상지역이었나요?
          <select data-k="reg"><option value="unknown">잘 모르겠어요</option><option value="yes">네</option><option value="no">아니요</option></select>
          <span class="note">서울은 2017년 8월 3일 ~ 2023년 1월 4일, 2025년 10월 16일 이후에 샀다면 "네"예요. 강남·서초·송파·용산구는 2017년 8월 3일 이후 계속 해당해요. ${Terms.html('regulated')}</span></label>
        ${moneyField('loan', '남은 주택담보대출', v.loan)}
        ${moneyField('deposit', '세입자에게 돌려줄 보증금', 0)}
        ${moneyField('costs', '살 때 낸 취득세·중개보수·수리비', v.costs, '새시 교체나 확장처럼 집값을 올린 공사만 넣어요. 도배·장판은 빠집니다.')}
        <label>누구 이름으로 되어 있나요?
          <select data-k="owner"><option value="me">본인</option><option value="spouse">배우자·가족</option><option value="joint">부부 공동명의 (절반씩)</option></select></label>
      </div>
      <label class="checkbox small-home"><input type="checkbox" data-k="small" /> 공시가격 3억 이하인 지방 집 (수도권·광역시·세종 제외) ${Terms.html('official')}</label>`;
    $('mv-homes').append(box);
    const f = (k) => box.querySelector(`[data-k="${k}"]`);
    linkRegions(f('sido'), f('lawd'), v.lawd);
    finder(box, f);
    box.querySelector('.home-del').addEventListener('click', () => {
      box.remove();
      calc();
    });
  }

  const boxes = () => [...$('mv-homes').children];

  function readHome(box, i) {
    const f = (k) => box.querySelector(`[data-k="${k}"]`);
    const num = (k) => Math.max(0, Number(f(k).value) || 0);
    const selling = f('plan').value === 'sell';
    const lawd = f('lawd').value, sell = num('sell'), fee = Calculators.saleFee(sell);
    const zone = MoveRules.zoneOf(lawd);
    f('small').closest('label').classList.toggle('hidden', zone !== 'local' || boxes().length < 2);
    box.querySelectorAll('.selling').forEach((x) => x.classList.toggle('hidden', !selling));
    box.querySelectorAll('[data-won]').forEach((h) => (h.textContent = num(h.dataset.won) ? `= ${won(num(h.dataset.won))}` : ''));
    return {
      name: `집 ${i + 1}`, place: Data.regionName(lawd).name, lawd, small: zone === 'local' && f('small').checked,
      buyDate: f('buyDate').value, sellDate: selling ? f('sellDate').value : '', selling,
      sell, buy: num('buy'), fee, costs: num('costs') + fee, lived: Math.floor(num('liveY')) * 12 + Math.floor(num('liveM')),
      reg: f('reg').value, regulatedAtBuy: f('reg').value !== 'no', owner: f('owner').value, owed: num('loan') + num('deposit'),
    };
  }

  function problemOf(homes) {
    for (const h of homes) {
      const at = homes.length > 1 ? `${h.name}: ` : '';
      if (!h.buyDate) return `${at}산 날을 입력하세요`;
      if (!h.selling) continue;
      if (!h.buy || !h.sell) return `${at}산 가격과 팔 가격을 입력하세요`;
      if (!h.sellDate || h.sellDate < h.buyDate) return `${at}산 날과 팔 날을 확인하세요`;
      if (h.lived > MoveRules.monthsBetween(h.buyDate, h.sellDate)) return `${at}실제로 산 기간이 가지고 있던 기간보다 길어요`;
    }
    return '';
  }

  /* ── 계산 ── */
  const LIMITED_BY = {
    ltv: (zoneId, kept) => {
      const ltv = MoveRules.ltvOf(zoneId, kept);
      return ltv ? `집값의 ${Math.round(ltv * 100)}%까지만 빌릴 수 있음 (LTV) ${Terms.html('ltv')}` : '집을 계속 가지고 있으면 수도권·규제지역에서는 집 살 때 대출을 받을 수 없음';
    },
    dsr: () => `소득에 비해 갚을 돈이 많아 줄어듦 (DSR 40%) ${Terms.html('dsr')}`,
    cap: () => '집값에 따른 대출 상한에 걸림 (15억 이하 6억, 25억 이하 4억, 초과 2억)',
  };

  function calc() {
    limits.clear();
    resetList();
    renderTargets();
    const n = boxes().length;
    $('mv-add').classList.toggle('hidden', n >= MAX_HOMES);
    boxes().forEach((box, i) => {
      box.querySelector('.home-title b').textContent = `집 ${i + 1}`;
      box.querySelector('.home-del').classList.toggle('hidden', n < 2);
    });
    const homes = boxes().map(readHome);
    const sold = homes.filter((h) => h.selling), kept = homes.length - sold.length;
    const opt = {
      income: val('mv-income'), debt: val('mv-debt'), rate: val('mv-rate'), years: Math.max(1, val('mv-years')),
      large: $('mv-large').value === 'large', moving: val('mv-moving'), kept,
    };
    const problem = problemOf(homes);
    if (problem) {
      $('mv-summary').innerHTML = big('살 수 있는 집', '-', problem);
      $('mv-detail').innerHTML = '';
      return;
    }

    const t = sold.length ? MoveRules.taxOf(homes) : { sales: [], tax: 0 };
    const sum = (k) => sold.reduce((a, h) => a + h[k], 0);
    const seed = val('mv-seed');
    const cash = sum('sell') - sum('owed') - sum('fee') - t.tax + seed;
    // 대출과 취득세 조건이 같은 지역끼리 묶어서 계산한다
    const groups = [...Data.groupBy(targets, MoveRules.zoneOf)].map(([zoneId, codes]) => ({ zoneId, codes, r: MoveRules.maxPrice(cash, zoneId, opt) }));
    $('mv-summary').innerHTML = groups.some((g) => g.r)
      ? groups.map((g) => zoneSummary(g, opt)).join('')
      : big('살 수 있는 집', '없음', cash <= 0 ? '대출·보증금·세금을 정리하면 남는 돈이 없어요' : '남는 돈으로 부대비용을 내기 어려워요');
    for (const g of groups) if (g.r) for (const c of g.codes) limits.set(c, g.r.price);

    const many = sold.length > 1;
    $('mv-detail').innerHTML = `
      <h3>1. ${homes.length > 1 ? '집을 정리하면' : '내 집을 팔면'}</h3>
      ${homes.length > 1 ? t.sales.map((s, i) => saleCard(s, i, many)).join('') : ''}
      ${sold.length ? `${row(many ? '팔 가격 합계' : '팔 가격', won(sum('sell')))}
      ${row('갚을 대출·보증금', sum('owed') ? `- ${won(sum('owed'))}` : '0원')}
      ${row(`양도소득세 ${Terms.html('gains')}${homes.length > 1 ? '' : ` (${saleNote(t.sales[0])})`}`, t.tax ? `- ${won(t.tax)}` : '0원')}
      ${row('중개보수 (상한)', `- ${won(sum('fee'))}`)}` : ''}
      ${row('추가 종자돈', `+ ${won(seed)}`)}
      ${row('쓸 수 있는 내 돈', won(cash), 'total')}
      ${groups.filter((g) => g.r).map((g, i, all) => buyDetail(g, cash, opt, all.length > 1, i)).join('')}
      ${orderTip(homes, t)}
      ${checks(homes, t, groups.map((g) => g.zoneId), opt)}
      ${zoneTable(cash, opt, groups.map((g) => g.zoneId))}
      ${yearTable(homes, t)}`;
    $('mv-find').disabled = !limits.size;
  }

  const placeNames = (codes) => {
    const bySido = Data.groupBy(codes.map((c) => Data.regionName(c)), (r) => r.sido);
    return [...bySido].map(([sido, list]) => `${sido} ${list.map((r) => r.name).join('·')}`).join(', ');
  };

  function zoneSummary({ zoneId, codes, r }, opt) {
    const zone = MoveRules.ZONES[zoneId];
    const s = r?.loan ? Calculators.loanSchedule(r.loan * 10000, opt.rate, Math.min(opt.years, zone.maxYears) * 12, 0, 'equal-payment') : [];
    return big(`${placeNames(codes)}에서 살 수 있는 집`, r ? `최대 ${won(r.price)}` : '없음',
      `${zone.name}${r ? ` · ${s.length ? `대출 ${won(r.loan)} · 매달 ${Fmt.manwon(s[0].payment / 10000)} 상환` : '대출 없이'}` : ''}`);
  }

  function buyDetail({ zoneId, r }, cash, opt, many, i) {
    const { kept } = opt;
    const title = `2. 새 집을 사면${many ? ` · ${MoveRules.ZONES[zoneId].name}` : ''}${kept ? ` (${kept + 1}주택이 됨)` : ''}`;
    const rows = `${row('쓸 수 있는 내 돈', won(cash))}
      ${row('대출', r.loan ? `+ ${won(r.loan)}` : '0원')}
      ${row(`취득세 등 ${Terms.html('buyTax')} (${Fmt.num(MoveRules.buyTaxRate(r.price, zoneId, opt.large, kept), 2)}%)`, `- ${won(r.tax)}`)}
      ${row('중개보수 (상한)', `- ${won(r.fee)}`)}
      ${row('이사·등기 비용', `- ${won(opt.moving)}`)}
      ${row('살 수 있는 최대 가격', won(r.price), 'total')}
      <p class="disclaimer">대출 한도: ${LIMITED_BY[r.limit.by](zoneId, kept)}</p>`;
    return i ? `<details><summary>${title}</summary>${rows}</details>` : `<h3>${title}</h3>${rows}`;
  }

  // 이 집에 세금이 어떻게 매겨지는지 한 줄로
  function saleNote(s) {
    if (s.exempt) return `${s.temporary ? '일시적 2주택 비과세' : '1주택 비과세'} ${Terms.html(s.temporary ? 'temp' : 'exempt')}${s.taxable ? ', 12억 초과분만 과세' : ''}`;
    if (s.gain <= 0) return '이익 없음';
    if (s.cls.flat) return `2년 안에 팔아 세율 ${s.cls.flat * 100}%`;
    if (s.heavy) return `${s.owned}주택 중과 +${Math.round(s.heavy * 100)}%p ${Terms.html('heavy')}, 오래 가진 공제 없음`;
    return `비과세 안 됨, 기본세율${s.rate ? ` · 공제 ${Fmt.num(s.rate * 100)}% ${Terms.html('long')}` : ''}`;
  }

  const saleCard = (s, i, many) => `<div class="sale">
    <div class="pay"><b>${many ? `${i + 1}번째로 ` : ''}${s.home.name} 팔기 (${Fmt.esc(s.home.place)})</b><span>${won(s.home.sell)}</span></div>
    <p>이익 ${won(Math.max(0, s.gain))} · ${saleNote(s)}</p></div>`;

  // 같은 날짜에 파는 순서만 바꿔 세금이 줄면 알려준다
  function orderTip(homes, t) {
    if (t.sales.length < 2) return '';
    const b = MoveRules.bestOrder(homes);
    if (t.tax - b.tax < 100) return '<p class="tip">👍 지금 순서가 세금이 가장 적은 순서예요.</p>';
    return `<p class="tip">💡 <b>${b.sales.map((s) => s.home.name).join(' → ')}</b> 순서로 팔면 양도세가 ${won(b.tax)}으로, <b>${won(t.tax - b.tax)} 줄어요.</b> 팔 날짜를 서로 바꿔서 비교한 결과입니다.</p>`;
  }

  // 놓치기 쉬운 점
  function checks(homes, t, zoneIds, opt) {
    const list = [];
    const many = homes.length > 1;
    for (const { home: h, one, exempt, held, temporary } of t.sales) {
      const at = many ? `${h.name}: ` : '';
      if (one && !exempt) {
        const wait = [];
        if (held < 24) wait.push(`보유 2년까지 ${24 - held}개월`);
        if (h.regulatedAtBuy && h.lived < 24) wait.push(`거주 2년까지 ${24 - h.lived}개월`);
        list.push(`${at}<b>아직 양도세 비과세가 아니에요.</b> ${wait.join(', ')}이 남았습니다. 기간을 채운 뒤 팔면 세금이 크게 줄 수 있어요.`);
      }
      if (one && h.reg === 'unknown') list.push(`${at}살 때 조정대상지역이었는지 몰라서 <b>거주 2년이 필요한 것으로</b> 계산했어요.`);
      if (temporary) list.push(`${at}새 집을 산 뒤 기한 안에 옛집을 파는 <b>일시적 2주택</b>으로 보고 계산했어요. 새 집 계약일에 따라 기한이 달라질 수 있으니 세무사에게 꼭 확인하세요.`);
    }
    if (t.sales.some((s) => s.heavy && s.home.sellDate < '2027'))
      list.push('2026년에 판 집의 중과세율은 <b>2027년 1월 1일 이후에 신고</b>할 때의 완화된 세율로 계산했어요. 2026년 안에 신고했다면 세금이 더 많을 수 있습니다.');
    if (many && t.sales.length) list.push('같은 해에 여러 채를 팔면 이익을 합쳐 세율이 높아질 수 있어요. 해를 나눠 파는 경우도 비교해 보세요.');
    if (opt.kept) {
      list.push(`집을 계속 가지고 있으면 새 집은 <b>${opt.kept + 1}주택</b>이라 취득세와 대출 조건이 불리해져요. "팔기"로 바꿔서 비교해 보세요.`);
      if (zoneIds.includes('local')) list.push('집이 있는 상태에서 지방 집을 살 때의 대출은 집값의 60%까지로 계산했어요. 은행마다 다를 수 있습니다.');
    }
    if (!opt.income) list.push('연소득이 0원이면 대출을 받을 수 없는 것으로 계산해요.');
    if (zoneIds.includes('regulated'))
      list.push(`${zoneIds.length > 1 ? '고른 지역 중 규제지역은' : '사려는 곳은'} <b>토지거래허가구역</b> ${Terms.html('permit')}이에요. 허가를 받아야 살 수 있고, 허가 후 4개월 안에 들어가 2년 동안 직접 살아야 합니다.${opt.kept ? ' 집을 계속 가지고 있으면 허가받기 어려울 수 있으니 구청에 먼저 물어보세요.' : ''}`);
    if (!opt.kept) list.push('새 집을 <b>먼저 사는 경우</b>에는 보통 6개월 안에 기존 집을 판다는 조건으로 대출을 받습니다. 한 채만 있다가 갈아탄다면 기존 집을 2~3년 안에(두 집이 모두 조정대상지역이면 2년) 팔아야 양도세 비과세를 받을 수 있어요.');
    return `<h3>확인하세요</h3><ul class="checks">${list.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  }

  function zoneTable(cash, opt, current) {
    const rows = Object.entries(MoveRules.ZONES).map(([id, z]) => {
      const r = MoveRules.maxPrice(cash, id, opt);
      return `<tr class="${current.includes(id) ? 'on' : ''}"><td>${z.name}</td><td class="num price">${r ? won(r.price) : '-'}</td><td class="num">${r ? (r.loan ? won(r.loan) : '없음') : '-'}</td></tr>`;
    });
    return `<h3>어디서 사느냐에 따라</h3><div class="table-wrap"><table class="data-table">
      <thead><tr><th>지역</th><th class="num">최대 가격</th><th class="num">대출</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }

  // 2028·2029년에 공제와 중과세율이 바뀌는 영향을 보여준다
  function yearTable(homes, t) {
    if (!t.sales.length || t.sales.some((s) => s.held < 24)) return '';
    const taxes = [2027, 2028, 2029].map((y) => MoveRules.taxOf(homes, y).tax);
    if (!taxes.some((x) => x > 0)) return '';
    const years = new Set(t.sales.map((s) => Math.min(2029, Math.max(2027, Number(s.home.sellDate.slice(0, 4))))));
    const now = years.size === 1 ? [...years][0] : 0;
    const rows = ['2027년까지', '2028년', '2029년부터'].map((label, i) => `<tr class="${now === 2027 + i ? 'on' : ''}"><td>${label}</td><td class="num price">${won(taxes[i])}</td></tr>`);
    return `<h3>언제 파느냐에 따라</h3><div class="table-wrap"><table class="data-table">
      <thead><tr><th>파는 해</th><th class="num">양도소득세</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>
      <p class="disclaimer">가격과 보유·거주 기간이 입력한 값과 같다고 보고, 그 해의 세율과 공제만 바꿔 비교했어요. 2028년부터 보유기간 공제가 줄고, 다주택 중과세율은 2028년과 2029년에 차례로 올라갑니다.</p>`;
  }

  /* ── 지역 고르기 ── */
  function linkRegions(sido, sigungu, lawd) {
    const fill = () => (sigungu.innerHTML = Object.entries(REGIONS[sido.value]).map(([n, c]) => `<option value="${c}">${n}</option>`).join(''));
    sido.innerHTML = Object.keys(REGIONS).map((s) => `<option>${s}</option>`).join('');
    sido.value = Data.regionName(lawd).sido;
    fill();
    sigungu.value = lawd;
    sido.addEventListener('input', () => {
      fill();
      sigungu.dispatchEvent(new Event('change'));
    }); // 이어서 폼의 input 처리에서 다시 계산한다
  }

  function renderTargets() {
    $('mv-targets').innerHTML = targets
      .map((c) => {
        const { sido, name } = Data.regionName(c);
        return `<button type="button" class="chip" data-remove="${c}" aria-label="${sido} ${name} 빼기">${sido.slice(0, 2)} ${name} <span aria-hidden="true">✕</span></button>`;
      })
      .join('');
  }

  function addTarget() {
    const code = $('mv-to-sigungu').value;
    const { name } = Data.regionName(code);
    if (targets.includes(code)) return ($('mv-target-note').textContent = `${name}는 이미 골랐어요.`);
    if (targets.length >= MAX_TARGETS) return ($('mv-target-note').textContent = `최대 ${MAX_TARGETS}곳까지 고를 수 있어요. 다른 지역을 빼고 추가해 주세요.`);
    targets.push(code);
    $('mv-target-note').textContent = '';
    calc();
  }

  function removeTarget(code) {
    if (targets.length === 1) return ($('mv-target-note').textContent = '한 곳은 남아 있어야 해요. 다른 지역을 먼저 추가해 주세요.');
    targets.splice(targets.indexOf(code), 1);
    $('mv-target-note').textContent = '';
    calc();
  }

  /* ── 내 아파트 시세 찾기 ── */
  function finder(box, f) {
    let mine = null, loaded = '', ticket = 0;
    const list = box.querySelector('datalist');
    async function load() {
      const lawd = f('lawd').value;
      if (loaded === lawd) return;
      const my = ++ticket;
      loaded = lawd;
      f('status').textContent = '단지 목록을 불러오는 중…';
      try {
        const d = await Data.load(lawd, Data.lastMonth());
        if (my !== ticket) return;
        mine = Data.groupBy(d.rows, (r) => `${r.aptNm} (${r.umdNm})`);
        list.innerHTML = [...mine.keys()].sort().map((n) => `<option value="${Fmt.esc(n)}"></option>`).join('');
        f('status').textContent = `${d.sample ? '가상 데이터 · ' : ''}단지 이름을 입력하고 목록에서 고르세요.`;
        pick();
      } catch {
        if (my !== ticket) return;
        loaded = '';
        f('status').textContent = '불러오지 못했습니다. 팔 가격을 직접 입력해 주세요.';
      }
    }
    function pick() {
      const rows = mine?.get(f('apt').value);
      if (!rows) return (f('type').innerHTML = '');
      const types = [...Data.groupBy(rows, (r) => r.type)].sort((a, b) => a[0] - b[0]);
      f('type').innerHTML = types.map(([t, l]) => `<option value="${t}">${t}㎡ (${l.length}건)</option>`).join('');
      f('type').value = [...types].sort((a, b) => b[1].length - a[1].length)[0][0];
      fillPrice();
    }
    function fillPrice() {
      const rows = mine?.get(f('apt').value)?.filter((r) => r.type === Number(f('type').value));
      if (!rows?.length) return;
      const last = Data.mainLast(rows);
      f('sell').value = last.price;
      f('sell').dispatchEvent(new Event('input', { bubbles: true }));
      f('status').textContent = `최근 거래 ${won(last.price)} (${last.date})을 팔 가격에 넣었어요. 직접 고쳐도 됩니다.`;
    }
    f('lawd').addEventListener('change', () => {
      ticket++; // 지역이 바뀌면 이전 목록은 버린다
      mine = null;
      loaded = '';
      f('apt').value = '';
      list.innerHTML = f('type').innerHTML = '';
      f('status').textContent = '단지명 칸을 누르면 위에서 고른 지역의 목록을 불러와요.';
    });
    f('apt').addEventListener('focus', load); // 필요할 때만 불러온다
    f('apt').addEventListener('input', pick);
    f('type').addEventListener('change', fillPrice);
  }

  /* ── 살 수 있는 아파트 ── */
  function resetList() {
    listTicket++;
    $('mv-list').innerHTML = '';
    $('mv-list-status').textContent = '';
    $('mv-find').disabled = true;
  }

  // 10개씩 보여주고, 남은 것이 있으면 더 보기 버튼을 둔다
  function showMore(section, cards) {
    const list = section.querySelector('.apt-list');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn ghost more';
    const next = () => {
      const from = list.children.length;
      list.insertAdjacentHTML('beforeend', cards.slice(from, from + PAGE).join(''));
      const left = cards.length - list.children.length;
      button.textContent = `다음 ${Math.min(PAGE, left)}개 더 보기 (${Fmt.num(list.children.length)} / ${Fmt.num(cards.length)})`;
      if (!left) button.remove();
      return list.children[from];
    };
    section.append(button);
    next();
    button.addEventListener('click', () => next()?.focus({ preventScroll: true })); // 키보드로도 이어서 볼 수 있게
  }

  // 지역을 하나씩 불러오는 대로 이어서 보여준다
  async function findApts() {
    const my = ++listTicket;
    const large = $('mv-large').value === 'large';
    const codes = targets.filter((c) => limits.has(c));
    let total = 0, sample = false;
    $('mv-list').innerHTML = '';
    for (const [i, lawd] of codes.entries()) {
      const { sido, name } = Data.regionName(lawd), limit = limits.get(lawd);
      $('mv-list-status').textContent = `${name}의 최근 1년 거래에서 찾는 중…${codes.length > 1 ? ` (${i + 1}/${codes.length})` : ''}`;
      let note, cards = [];
      try {
        const d = await Data.load(lawd, Data.lastMonth());
        if (my !== listTicket) return;
        sample = sample || d.sample;
        const found = [...Data.groupBy(d.rows.filter((r) => r.area > 85 === large), (r) => `${r.umdNm}|${r.aptNm}|${r.type}`).values()]
          .map((rows) => ({ last: Data.mainLast(rows), n: rows.length }))
          .filter((x) => x.last.price <= limit)
          .sort((a, b) => b.last.price - a.last.price);
        total += found.length;
        note = found.length ? `${won(limit)} 이하 평형 ${Fmt.num(found.length)}개${found.length > 1 ? ' · 비싼 순' : ''}` : '이 금액으로 거래된 아파트가 최근 1년 동안 없어요.';
        cards = found.map(({ last, n }) => `<a class="apt-card" href="${Data.detailHash(d, last)}">
          <span class="apt-name">${Fmt.esc(last.aptNm)}</span>
          <span class="muted">${Fmt.esc(last.umdNm)} · ${Fmt.esc(last.buildYear)}년 · 1년간 ${n}건</span>
          <span class="apt-price">${won(last.price)}</span>
          <span class="muted">${Data.lastLabel(last)}</span></a>`);
      } catch {
        if (my !== listTicket) return;
        note = '불러오지 못했습니다. 잠시 후 다시 눌러 주세요.';
      }
      const section = document.createElement('section');
      section.innerHTML = `<h3>${sido} ${name} <span class="muted">${note}</span></h3><div class="apt-list"></div>`;
      $('mv-list').append(section);
      showMore(section, cards);
    }
    $('mv-list-status').textContent = `${sample ? '가상 데이터 · ' : ''}${codes.length}개 지역에서 살 수 있는 평형을 모두 ${Fmt.num(total)}개 찾았어요.`;
  }

  function init() {
    const d = new Date();
    today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    $('mv-checked').textContent = MoveRules.CHECKED;
    linkRegions($('mv-to-sido'), $('mv-to-sigungu'), '11680');
    $('mv-target-add').addEventListener('click', addTarget);
    // 고르기만 하고 추가를 잊지 않도록 버튼에 지역 이름을 보여준다
    const label = () => ($('mv-target-add').textContent = `+ ${Data.regionName($('mv-to-sigungu').value).name} 추가하기`);
    document.querySelector('[data-picker]').addEventListener('input', label);
    label();
    $('mv-targets').addEventListener('click', (e) => {
      const b = e.target.closest('[data-remove]');
      if (b) removeTarget(b.dataset.remove);
    });
    addHome({ lawd: '11680', sell: 110000, buy: 60000, buyDate: '2019-06-01', liveY: 5, loan: 20000, costs: 1000 });
    $('mv-add').addEventListener('click', () => {
      addHome({ lawd: '11680', sell: '', buy: '', buyDate: '', liveY: 0, loan: 0, costs: 0 });
      calc();
    });
    // 시세 찾기와 지역 고르기 칸은 계산에 직접 쓰지 않으므로 뺀다
    $('mv-form').addEventListener('input', (e) => !e.target.closest('[data-finder], [data-picker]') && calc());
    $('mv-form').addEventListener('submit', (e) => e.preventDefault());
    $('mv-find').addEventListener('click', findApts);
    calc();
  }

  return { init };
})();
