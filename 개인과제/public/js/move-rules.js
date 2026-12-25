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
  // 집을 처분하고 사는 1주택자(무주택자와 같음) 기준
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

  // 1세대 1주택 장기보유특별공제율. 2026.12.2 국회 통과: 2028년부터 거주기간 중심으로 바뀐다
  function longTermRate(year, held, lived) {
    const h = Math.floor(held / 12), l = Math.floor(lived / 12);
    if (h < 3) return 0;
    if (l < 2) return year <= 2027 ? Math.min(0.3, h * 0.02) : 0; // 2028년 이후 거주 2년 미만은 확인되지 않아 공제 없이 계산
    const cap = (n) => Math.min(10, n);
    if (year <= 2027) return cap(h) * 0.04 + cap(l) * 0.04;
    if (year === 2028) return cap(h) * 0.02 + cap(l) * 0.06;
    return cap(l) * 0.08;
  }
  const deductionCap = (year) => (year <= 2027 ? Infinity : year === 2028 ? 200000 : 100000);

  // 한 채만 가진 세대가 그 집을 팔 때의 양도소득세
  function saleTax({ buy, sell, costs, held, lived, regulatedAtBuy, year, owners }) {
    const exempt = held >= 24 && (!regulatedAtBuy || lived >= 24);
    const gain = sell - buy - costs;
    const taxable = gain <= 0 ? 0 : !exempt ? gain : sell <= EXEMPT_PRICE ? 0 : (gain * (sell - EXEMPT_PRICE)) / sell;
    // 비과세 요건(보유·거주 2년)을 못 채웠으면 거주기간 공제도 받을 수 없다
    const rate = longTermRate(year, held, lived);
    const deduction = Math.min(taxable * rate, deductionCap(year));
    const base = Math.max(0, (taxable - deduction) / owners - 250); // 한 사람마다 기본공제 250만원
    const short = held < 12 ? 0.7 : held < 24 ? 0.6 : 0;
    const [, r, minus] = BRACKETS.find(([limit]) => base <= limit);
    const income = short ? base * short : base * r - minus;
    return { exempt, gain, taxable, rate, deduction, tax: income * 1.1 * owners }; // 지방소득세 10% 포함
  }

  // 원리금균등으로 매년 capacity만큼 갚을 수 있을 때 빌릴 수 있는 돈
  function principalOf(capacity, ratePct, years) {
    const r = ratePct / 100 / 12, n = years * 12;
    return Math.max(0, r ? ((capacity / 12) * (1 - (1 + r) ** -n)) / r : (capacity / 12) * n);
  }

  function loanLimit(price, zoneId, { income, debt, rate, years }) {
    const z = ZONES[zoneId];
    const limits = [
      ['ltv', price * z.ltv],
      ['dsr', principalOf(income * DSR - debt, rate + z.stress, Math.min(years, z.maxYears))],
    ];
    if (z.priceCap) limits.push(['cap', priceCap(price)]);
    const [by, amount] = limits.reduce((a, b) => (b[1] < a[1] ? b : a));
    return { by, amount, limits: Object.fromEntries(limits) };
  }

  // 살 때 드는 돈: 취득세(1주택 세율) + 지방교육세 + 농어촌특별세(85㎡ 초과) + 중개보수
  function buyCosts(price, large) {
    const rate = Calculators.generalRate(price);
    return { tax: (price * (rate * 1.1 + (large ? 0.2 : 0))) / 100, fee: Calculators.saleFee(price) };
  }

  // 가진 돈 + 대출로 살 수 있는 가장 비싼 집. 15억·25억을 넘으면 대출 한도가 줄어 위에서부터 찾아 내려온다
  function maxPrice(cash, zoneId, opt) {
    const step = 100;
    const top = Math.max(0, cash) / (1 - ZONES[zoneId].ltv) + step;
    for (let p = Math.floor(top / step) * step; p > 0; p -= step) {
      const loan = loanLimit(p, zoneId, opt), c = buyCosts(p, opt.large);
      const need = p + c.tax + c.fee + opt.moving - cash;
      if (need <= loan.amount) return { price: p, loan: Math.max(0, need), limit: loan, ...c };
    }
    return null;
  }

  return { CHECKED, ZONES, DSR, zoneOf, monthsBetween, longTermRate, saleTax, loanLimit, buyCosts, maxPrice };
})();
