// 갈아타기 계산에 쓰는 규정과 계산식 (금액 단위: 만원). 규정이 바뀌면 이 파일만 고치면 된다.
// 2026-12-25에 언론·세무 자료로 확인. 바뀌기 쉬운 것: 규제지역, 대출 한도, 스트레스 금리(반기마다 발표)
const MoveRules = (() => {
  const CHECKED = '2026년 12월 25일';

  // 조정대상지역·투기과열지구: 서울 전역(2025.10.16~) + 경기 15곳(동탄·기흥·구리는 2026.7.1~). 토지거래허가구역도 같은 곳
  const REGULATED_GYEONGGI = new Set([
    '41290', '41210', '41131', '41133', '41135', '41111', '41115', '41117', '41173', '41465', '41430', '41450', // 과천 광명 성남3 수원3 안양동안 용인수지 의왕 하남
    '41597', '41463', '41310', // 화성 동탄, 용인 기흥, 구리
  ]);
  function zoneOf(lawd) {
    if (lawd.startsWith('11') || REGULATED_GYEONGGI.has(lawd)) return 'regulated';
    return lawd.startsWith('41') || lawd.startsWith('28') ? 'capital' : 'local';
  }
  // ltv는 가진 집을 모두 팔고 사는 경우(무주택자와 같음)
  const ZONES = {
    regulated: { name: '규제지역 (서울 전역·경기 15곳)', ltv: 0.4, priceCap: true, stress: 3.0, maxYears: 30 },
    capital: { name: '수도권 비규제지역', ltv: 0.7, priceCap: true, stress: 3.0, maxYears: 30 },
    local: { name: '지방', ltv: 0.7, priceCap: false, stress: 0.75, maxYears: 40 },
  };
  const DSR = 0.4; // 은행권
  const priceCap = (price) => (price <= 150000 ? 60000 : price <= 250000 ? 40000 : 20000);

  // 소득세 기본세율: [과세표준 이하, 세율, 누진공제]
  const BRACKETS = [
    [1400, 0.06, 0], [5000, 0.15, 126], [8800, 0.24, 576], [15000, 0.35, 1544],
    [30000, 0.38, 1994], [50000, 0.4, 2594], [100000, 0.42, 3594], [Infinity, 0.45, 6594],
  ];
  const EXEMPT_PRICE = 120000; // 1세대 1주택 비과세 기준 12억

  function monthsBetween(from, to) {
    const [y1, m1, d1] = from.split('-').map(Number), [y2, m2, d2] = to.split('-').map(Number);
    return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  }

  // 장기보유특별공제율. 2026.12.2 국회 통과: 2028년부터 보유기간 공제가 줄고 2029년에 없어진다
  // one: 1세대 1주택(일시적 2주택 포함)인지. 거주 2년이 안 되면 1주택도 일반 공제율을 쓴다
  function longTermRate(year, held, lived, one = true) {
    const h = Math.floor(held / 12), l = Math.floor(lived / 12);
    if (h < 3) return 0;
    if (!one || l < 2) return year <= 2027 ? Math.min(0.3, h * 0.02) : year === 2028 ? Math.min(0.15, h * 0.01) : 0;
    const cap = (n) => Math.min(10, n);
    if (year <= 2027) return cap(h) * 0.04 + cap(l) * 0.04;
    if (year === 2028) return cap(h) * 0.02 + cap(l) * 0.06;
    return cap(l) * 0.08;
  }
  const deductionCap = (year) => (year <= 2027 ? Infinity : year === 2028 ? 200000 : 100000);

  // 조정대상지역 다주택 중과(%p). 2026.5.10 이후 판 집도 2027년에 신고하면 2027년의 완화된 세율을 쓴다
  // 완화는 2년 이상 보유한 집만
  function surchargeOf(count, year, held) {
    if (count < 2) return 0;
    const [two, three] = held < 24 || year >= 2029 ? [0.2, 0.3] : year === 2028 ? [0.1, 0.15] : [0.05, 0.1];
    return count === 2 ? two : three;
  }

  // 새 집을 산 뒤 정해진 기한 안에 옛집을 팔면 1주택으로 본다 (새 집은 옛집을 사고 1년이 지난 뒤에 산 것)
  function isTemporaryTwo(home, others) {
    if (others.length !== 1) return false;
    const next = others[0];
    if (monthsBetween(home.buyDate, next.buyDate) < 12) return false;
    const both = zoneOf(home.lawd) === 'regulated' && zoneOf(next.lawd) === 'regulated';
    const limit = both && next.buyDate > '2026-08-03' ? 24 : 36;
    return monthsBetween(next.buyDate, home.sellDate) < limit;
  }

  function classTax(base, cls) {
    if (base <= 0) return 0;
    if (cls.flat) return base * cls.flat;
    const [, r, minus] = BRACKETS.find(([limit]) => base <= limit);
    return base * (r + cls.add) - minus;
  }

  // 한 집을 팔 때의 과세 방식. owned: 그날 가지고 있던 집 전부 (팔 집 포함)
  function saleOf(home, owned, year) {
    const others = owned.filter((h) => h !== home);
    const temporary = isTemporaryTwo(home, others);
    const one = !others.length || temporary;
    const held = monthsBetween(home.buyDate, home.sellDate);
    const { sell, lived } = home;
    const exempt = one && held >= 24 && (!home.regulatedAtBuy || lived >= 24);
    const gain = sell - home.buy - home.costs;
    const taxable = !exempt ? gain : gain <= 0 || sell <= EXEMPT_PRICE ? 0 : (gain * (sell - EXEMPT_PRICE)) / sell;
    // 지방의 싼 집은 중과되지 않고, 중과를 따질 때 주택 수에서도 빠진다
    const heavy = !one && !home.small && zoneOf(home.lawd) === 'regulated' ? surchargeOf(owned.filter((h) => !h.small).length, year, held) : 0;
    const rate = heavy ? 0 : longTermRate(year, held, lived, one);
    const income = taxable - Math.min(Math.max(0, taxable) * rate, deductionCap(year));
    const flat = held < 12 ? 0.7 : held < 24 ? 0.6 : 0;
    const basic = { id: `b${heavy}`, add: heavy }, short = { id: `f${flat}`, flat };
    const cls = flat && classTax(income, short) >= classTax(income, basic) ? short : basic;
    return { home, owned: owned.length, temporary, one, held, exempt, gain, taxable, heavy, rate, income, cls };
  }

  // 정해진 순서대로 팔았을 때의 세금. 같은 해에 판 집은 사람별로 합쳐서 계산한다
  function taxInOrder(homes, order, asYear) {
    let owned = homes;
    const sales = order.map((home) => {
      const s = saleOf(home, owned.filter((h) => h === home || h.buyDate <= home.sellDate), asYear || Number(home.sellDate.slice(0, 4)));
      owned = owned.filter((h) => h !== home);
      return s;
    });
    const bills = new Map(); // 사람·연도별
    for (const s of sales)
      for (const [who, share] of Object.entries(s.home.owner === 'joint' ? { me: 0.5, spouse: 0.5 } : { [s.home.owner]: 1 })) {
        const key = `${who}-${s.home.sellDate.slice(0, 4)}`;
        if (!bills.has(key)) bills.set(key, []);
        bills.get(key).push({ cls: s.cls, income: s.income * share });
      }
    let tax = 0;
    for (const items of bills.values()) {
      const plus = items.filter((x) => x.income > 0), sum = plus.reduce((a, x) => a + x.income, 0);
      if (!sum) continue;
      const loss = items.reduce((a, x) => a + Math.min(0, x.income), 0);
      const total = Math.max(0, sum + loss); // 손해 본 집이 있으면 이익에서 뺀다
      const groups = new Map();
      for (const x of plus) {
        const g = groups.get(x.cls.id) || { cls: x.cls, base: 0 };
        g.base += (x.income * total) / sum;
        groups.set(x.cls.id, g);
      }
      // 1년에 한 번 기본공제 250만원. 먼저 판 집부터 뺀다
      let left = 250;
      for (const g of groups.values()) {
        const use = Math.min(left, g.base);
        g.base -= use;
        left -= use;
      }
      const own = [...groups.values()].reduce((a, g) => a + classTax(g.base, g.cls), 0);
      tax += Math.max(own, classTax(Math.max(0, total - 250), { add: 0 })); // 비교과세: 둘 중 큰 세금
    }
    return { sales, tax: tax * 1.1 }; // 지방소득세 10% 포함
  }

  const permute = (list) => (list.length < 2 ? [list] : list.flatMap((x, i) => permute([...list.slice(0, i), ...list.slice(i + 1)]).map((r) => [x, ...r])));
  const lightest = (results) => results.reduce((a, b) => (b.tax < a.tax - 0.5 ? b : a));

  // homes: 가진 집 전부. sellDate가 있는 집만 판다. 같은 날 판 집은 세금이 가장 적은 순서로 본다
  function taxOf(homes, asYear) {
    const sold = homes.filter((h) => h.sellDate);
    const inOrder = permute(sold).filter((o) => o.every((h, i) => !i || o[i - 1].sellDate <= h.sellDate));
    return lightest(inOrder.map((o) => taxInOrder(homes, o, asYear)));
  }

  // 같은 날짜들을 두고 파는 순서만 바꿨을 때 세금이 가장 적은 경우
  function bestOrder(homes) {
    const sold = homes.filter((h) => h.sellDate);
    const dates = sold.map((h) => h.sellDate).sort();
    const tries = permute(sold).map((o) => {
      const moved = new Map(o.map((h, i) => [h, { ...h, sellDate: dates[i] }]));
      return [...moved.values()].every((h) => h.buyDate <= h.sellDate) ? taxOf(homes.map((h) => moved.get(h) || h)) : null;
    });
    return lightest(tries.filter(Boolean));
  }

  // 원리금균등으로 매년 capacity만큼 갚을 수 있을 때 빌릴 수 있는 돈
  function principalOf(capacity, ratePct, years) {
    const r = ratePct / 100 / 12, n = years * 12;
    return Math.max(0, r ? ((capacity / 12) * (1 - (1 + r) ** -n)) / r : (capacity / 12) * n);
  }

  // kept: 새 집을 산 뒤에도 계속 가지고 있을 집의 수. 집이 남으면 수도권·규제지역은 대출이 안 되고, 지방은 60%까지
  const ltvOf = (zoneId, kept) => (!kept ? ZONES[zoneId].ltv : zoneId === 'local' ? 0.6 : 0);

  function loanLimit(price, zoneId, { income, debt, rate, years, kept = 0 }) {
    const z = ZONES[zoneId];
    const limits = [
      ['ltv', price * ltvOf(zoneId, kept)],
      ['dsr', principalOf(income * DSR - debt, rate + z.stress, Math.min(years, z.maxYears))],
    ];
    if (z.priceCap) limits.push(['cap', priceCap(price)]);
    const [by, amount] = limits.reduce((a, b) => (b[1] < a[1] ? b : a));
    return { by, amount, limits: Object.fromEntries(limits) };
  }

  // 살 때 드는 돈: 취득세 + 지방교육세 + 농어촌특별세(85㎡ 초과) + 중개보수
  function buyTaxRate(price, zoneId, large, kept) {
    const n = kept + 1;
    const heavy = zoneId === 'regulated' ? (n === 1 ? 0 : n === 2 ? 8 : 12) : n <= 2 ? 0 : n === 3 ? 8 : 12;
    if (heavy) return heavy + 0.4 + (large ? (heavy === 8 ? 0.6 : 1) : 0);
    return Calculators.generalRate(price) * 1.1 + (large ? 0.2 : 0);
  }
  function buyCosts(price, zoneId, { large, kept = 0 }) {
    return { tax: (price * buyTaxRate(price, zoneId, large, kept)) / 100, fee: Calculators.saleFee(price) };
  }

  // 가진 돈 + 대출로 살 수 있는 가장 비싼 집. 15억·25억을 넘으면 대출 한도가 줄어 위에서부터 찾아 내려온다
  function maxPrice(cash, zoneId, opt) {
    const step = 100;
    const top = Math.max(0, cash) / (1 - ltvOf(zoneId, opt.kept || 0)) + step;
    for (let p = Math.floor(top / step) * step; p > 0; p -= step) {
      const loan = loanLimit(p, zoneId, opt), c = buyCosts(p, zoneId, opt);
      const need = p + c.tax + c.fee + opt.moving - cash;
      if (need <= loan.amount) return { price: p, loan: Math.max(0, need), limit: loan, ...c };
    }
    return null;
  }

  return { CHECKED, ZONES, zoneOf, monthsBetween, ltvOf, taxOf, bestOrder, loanLimit, buyTaxRate, maxPrice };
})();
