// 대출 · 취득세 · 중개보수 계산기
const Calculators = (() => {
  const $ = (id) => document.getElementById(id);
  const val = (id) => Math.max(0, Number($(id).value) || 0);
  const radio = (name) => document.querySelector(`input[name="${name}"]:checked`).value;

  const big = (label, value, sub = '') =>
    `<div class="big"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
  const row = (label, value) => `<div class="row"><span>${label}</span><span>${value}</span></div>`;

  /* ─────────── 대출 상환 ─────────── */
  function loanSchedule(principal, annualRate, months, graceMonths, type) {
    const r = annualRate / 100 / 12;
    const schedule = [];
    let balance = principal;
    const repayMonths = Math.max(1, months - graceMonths);

    for (let i = 1; i <= months; i++) {
      const interest = balance * r;
      let principalPaid = 0;
      if (i > graceMonths) {
        const k = i - graceMonths; // 상환 회차
        if (type === 'equal-payment') {
          const pmt = r === 0 ? principal / repayMonths : (principal * r) / (1 - Math.pow(1 + r, -repayMonths));
          principalPaid = pmt - interest;
        } else if (type === 'equal-principal') {
          principalPaid = principal / repayMonths;
        } else if (type === 'bullet') {
          principalPaid = i === months ? balance : 0;
        }
        if (k === repayMonths) principalPaid = balance; // 마지막 회차 오차 보정
      }
      balance -= principalPaid;
      schedule.push({ i, payment: principalPaid + interest, principal: principalPaid, interest, balance: Math.max(0, balance) });
    }
    return schedule;
  }

  function calcLoan() {
    const principal = val('loan-amount') * 10000;
    const rate = val('loan-rate');
    const months = Math.round(val('loan-years') * 12);
    const grace = Math.min(Math.round(val('loan-grace') * 12), Math.max(0, months - 1));
    const type = radio('loan-type');

    if (!principal || !months) {
      $('loan-summary').innerHTML = big('월 납입금', '-', '대출 금액과 기간을 입력하세요');
      $('loan-tbody').innerHTML = '';
      return;
    }

    const s = loanSchedule(principal, rate, months, type === 'bullet' ? 0 : grace, type);
    const totalInterest = s.reduce((a, b) => a + b.interest, 0);
    const first = s.find((x) => x.principal > 0) || s[0];
    const typeName = { 'equal-payment': '원리금균등', 'equal-principal': '원금균등', bullet: '만기일시' }[type];

    let headline, sub;
    if (type === 'equal-payment') {
      headline = Fmt.won(first.payment);
      sub = grace ? `거치기간 ${grace}개월 동안은 이자만 월 ${Fmt.won(s[0].interest)}` : '매월 같은 금액을 납입';
    } else if (type === 'equal-principal') {
      headline = Fmt.won(first.payment);
      sub = `첫 상환 회차 기준 · 마지막 회차 ${Fmt.won(s[s.length - 1].payment)}`;
    } else {
      headline = Fmt.won(s[0].interest);
      sub = `매월 이자만 납입 · 만기에 원금 ${Fmt.wonKorean(principal)} 일시 상환`;
    }

    $('loan-summary').innerHTML =
      big(`월 납입금 (${typeName})`, headline, sub) +
      row('대출 원금', Fmt.wonKorean(principal)) +
      row('총 이자', `${Fmt.won(totalInterest)} (${Fmt.wonKorean(totalInterest)})`) +
      row('총 상환액', Fmt.wonKorean(principal + totalInterest)) +
      row('원금 대비 이자 비율', `${Fmt.num((totalInterest / principal) * 100, 1)}%`);

    $('loan-tbody').innerHTML = s
      .map(
        (x) => `<tr><td class="num">${x.i}</td><td class="num">${Fmt.num(Math.round(x.payment))}</td>
          <td class="num">${Fmt.num(Math.round(x.principal))}</td><td class="num">${Fmt.num(Math.round(x.interest))}</td>
          <td class="num">${Fmt.num(Math.round(x.balance))}</td></tr>`
      )
      .join('');
  }

  /* ─────────── 주택 취득세 ─────────── */
  // 1주택(일반) 세율: 6억 이하 1%, 6~9억 구간 (가액×2/3억 - 3)%, 9억 초과 3%
  function generalRate(priceManwon) {
    if (priceManwon <= 60000) return 1;
    if (priceManwon <= 90000) return Math.round(((priceManwon / 10000) * (2 / 3) - 3) * 10000) / 10000;
    return 3;
  }

  function calcTax() {
    const price = val('tax-price'); // 만원
    const largeArea = $('tax-area').value === 'large';
    let houses = Number($('tax-houses').value);
    const regulated = $('tax-regulated').checked;
    const temp = $('tax-temp').checked;
    $('tax-temp').disabled = houses !== 2;
    if (houses === 2 && temp) houses = 1; // 일시적 2주택은 1주택 세율

    let rate, heavy = false, reason;
    if (houses === 1) {
      rate = generalRate(price);
      reason = temp ? '일시적 2주택 → 1주택 세율 적용' : '1주택 표준세율';
    } else if (houses === 2) {
      if (regulated) { rate = 8; heavy = true; reason = '조정대상지역 2주택 중과'; }
      else { rate = generalRate(price); reason = '비조정지역 2주택 → 표준세율'; }
    } else if (houses === 3) {
      rate = regulated ? 12 : 8; heavy = true;
      reason = regulated ? '조정대상지역 3주택 중과' : '비조정지역 3주택 중과';
    } else {
      rate = 12; heavy = true; reason = '4주택 이상 중과';
    }

    // 지방교육세: 표준세율 구간은 취득세율의 10%, 중과세율은 0.4%
    const eduRate = heavy ? 0.4 : rate * 0.1;
    // 농어촌특별세: 전용 85㎡ 이하 비과세 / 초과 시 0.2% (8% 중과 0.6%, 12% 중과 1.0%)
    const ruralRate = !largeArea ? 0 : rate === 12 ? 1.0 : rate === 8 ? 0.6 : 0.2;

    const base = price * 10000; // 원
    const acq = Math.floor((base * rate) / 100);
    const edu = Math.floor((base * eduRate) / 100);
    const rural = Math.floor((base * ruralRate) / 100);
    const total = acq + edu + rural;
    const totalRate = rate + eduRate + ruralRate;

    $('tax-summary').innerHTML =
      big('총 납부세액', Fmt.won(total), `${Fmt.wonKorean(total)} · 합계 세율 ${Fmt.num(totalRate, 2)}% (${reason})`) +
      row(`취득세 ${Terms.html('buyTax')} (${Fmt.num(rate, 2)}%)`, Fmt.won(acq)) +
      row(`지방교육세 ${Terms.html('extraTax')} (${Fmt.num(eduRate, 2)}%)`, Fmt.won(edu)) +
      row(`농어촌특별세 (${Fmt.num(ruralRate, 1)}%)`, ruralRate ? Fmt.won(rural) : '비과세 (85㎡ 이하)');
  }

  /* ─────────── 중개보수 ─────────── */
  // [상한 기준금액(만원 미만), 요율(%), 한도액(만원)]
  const SALE_TABLE = [[5000, 0.6, 25], [20000, 0.5, 80], [90000, 0.4], [120000, 0.5], [150000, 0.6], [Infinity, 0.7]];
  const LEASE_TABLE = [[5000, 0.5, 20], [10000, 0.4, 30], [60000, 0.3], [120000, 0.4], [150000, 0.5], [Infinity, 0.6]];

  // 매매 중개보수 상한 (만원, 부가세 별도)
  function saleFee(price) {
    const [, rate, cap = Infinity] = SALE_TABLE.find(([limit]) => price < limit);
    return Math.min((price * rate) / 100, cap);
  }

  function calcFee() {
    const type = radio('fee-type');
    const deposit = val('fee-price');
    const rent = val('fee-rent');
    $('fee-rent-label').classList.toggle('hidden', type !== 'monthly');
    $('fee-price-label').firstChild.textContent = type === 'sale' ? '거래금액 (만원)' : '보증금 (만원)';

    let amount = deposit;
    let note = '';
    if (type === 'monthly') {
      amount = deposit + rent * 100;
      note = `환산 거래금액 = 보증금 + 월세×100`;
      if (amount < 5000) {
        amount = deposit + rent * 70;
        note = `환산 거래금액 = 보증금 + 월세×70 (5천만원 미만)`;
      }
    }

    const table = type === 'sale' ? SALE_TABLE : LEASE_TABLE;
    const [, rate, cap] = table.find(([limit]) => amount < limit);
    let fee = (amount * 10000 * rate) / 100;
    const capped = cap !== undefined && fee > cap * 10000;
    if (capped) fee = cap * 10000;
    fee = Math.floor(fee);
    const vat = $('fee-vat').checked ? Math.floor(fee * 0.1) : 0;

    $('fee-summary').innerHTML =
      big('중개보수 상한액', Fmt.won(fee + vat), vat ? '부가세 포함' : '부가세 별도') +
      row('거래금액' + (type === 'monthly' ? ' (환산)' : ''), Fmt.manwon(amount)) +
      (note ? row('계산 방식', note) : '') +
      row(`상한 요율 ${Terms.html('feeRate')}`, `${rate}%` + (cap ? ` (한도 ${Fmt.num(cap)}만원)` : '')) +
      row('중개보수', Fmt.won(fee) + (capped ? ' · 한도 적용' : '')) +
      (vat ? row('부가가치세 (10%)', Fmt.won(vat)) : '') +
      row('※ 매수·매도인(임대·임차인) 각각 부담', '');
  }

  function bind(formId, fn) {
    $(formId).addEventListener('input', fn);
    $(formId).addEventListener('change', fn);
    $(formId).addEventListener('submit', (e) => e.preventDefault());
    fn();
  }

  function init() {
    bind('loan-form', calcLoan);
    bind('tax-form', calcTax);
    bind('fee-form', calcFee);
  }

  return { init, loanSchedule, generalRate, saleFee };
})();
