// 공통 포맷 함수
const Fmt = {
  num(n, digits = 0) {
    return Number(n).toLocaleString('ko-KR', { maximumFractionDigits: digits, minimumFractionDigits: digits });
  },

  // 만원 단위 금액 → "8억 2,000만원"
  manwon(v) {
    v = Math.round(v);
    if (!isFinite(v)) return '-';
    const sign = v < 0 ? '-' : '';
    v = Math.abs(v);
    const eok = Math.floor(v / 10000);
    const man = v % 10000;
    if (eok && man) return `${sign}${Fmt.num(eok)}억 ${Fmt.num(man)}만원`;
    if (eok) return `${sign}${Fmt.num(eok)}억원`;
    return `${sign}${Fmt.num(man)}만원`;
  },

  // 원 단위 금액 → "1,234,567원"
  won(v) {
    return `${Fmt.num(Math.round(v))}원`;
  },

  // 원 단위 → 만원 단위 한글 표기 (1억 이상이면 억 포함)
  wonKorean(v) {
    return Fmt.manwon(v / 10000);
  },
};

// 만원 입력칸 아래에 한글 금액 힌트 표시
function bindManwonHints() {
  document.querySelectorAll('[data-hint-for]').forEach((hint) => {
    const input = document.getElementById(hint.dataset.hintFor);
    const update = () => {
      const v = Number(input.value);
      hint.textContent = v > 0 ? `= ${Fmt.manwon(v)}` : '';
    };
    input.addEventListener('input', update);
    update();
  });
}
