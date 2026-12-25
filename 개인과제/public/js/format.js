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

  // "202611" → "2026년 11월"
  ym(v) {
    return `${v.slice(0, 4)}년 ${Number(v.slice(4))}월`;
  },

  // 그래프 축: 만원 단위 → "12.5억" / "8,000만"
  axis(v) {
    if (Math.abs(v) >= 10000) return `${Number(v / 10000).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}억`;
    return v ? `${Fmt.num(v)}만` : '0';
  },

  // 변동률: 오르면 빨강 ▲, 내리면 파랑 ▼
  delta(now, before, label) {
    const pct = ((now - before) / before) * 100;
    if (Math.abs(pct) < 0.05) return `<span>${label} 변동 없음</span>`;
    const up = pct > 0;
    return `<span class="${up ? 'up' : 'down'}">${label} ${up ? '▲' : '▼'} ${Fmt.num(Math.abs(pct), 1)}% ${up ? '상승' : '하락'}</span>`;
  },

  esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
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
