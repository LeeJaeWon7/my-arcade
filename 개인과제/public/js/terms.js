// 어려운 말 옆의 ? 버튼과 쉬운 설명
const Terms = (() => {
  // 용어: [이름, 설명, 예]
  const WORDS = {
    median: ['중위가', '거래를 가격순으로 줄 세웠을 때 한가운데 있는 값이에요. 아주 비싸거나 싼 거래 하나에 크게 흔들리지 않아요.', '5억, 6억, 20억에 팔렸다면 중위가는 6억이에요. 평균은 10억이 넘어요.'],
    ppa: ['평당가', '집값을 1평(약 3.3㎡) 크기로 나눈 값이에요. 크기가 다른 집끼리 비교할 때 좋아요. 여기서는 전용면적으로 계산해서, 공급면적으로 말하는 평당가보다 높게 보여요.', '전용 84㎡(약 25평)가 10억이면 평당 약 3,935만원이에요.'],
    area: ['전용면적', '현관문 안쪽에서 우리 가족만 쓰는 넓이예요. 발코니와 복도·계단은 들어가지 않아요.', '흔히 말하는 "33~34평 아파트"는 전용 84㎡인 경우가 많아요.'],
    ratio: ['전세가율', '전세가가 매매가의 몇 %인지 나타내요. 높으면 전세와 매매의 가격 차이가 작다는 뜻이고, 집값이 내리면 세입자가 보증금을 돌려받기 어려울 수 있어요.', '매매 10억, 전세 6억이면 전세가율은 60%예요.'],
    direct: ['직거래', '공인중개사 없이 사고판 거래예요. 가족끼리 시세보다 싸게 넘긴 거래가 섞일 수 있어서, 여기서는 처음에 빼고 계산해요.'],
    renewal: ['갱신 계약', '살던 세입자가 계약을 이어 간 거예요. 갱신요구권을 쓰면 5%까지만 올릴 수 있어서 새로 맺은 계약보다 싼 경우가 많아요.'],
    ltv: ['LTV (담보인정비율)', '집값의 몇 %까지 대출받을 수 있는지를 뜻해요.', '집값 10억, LTV 40%면 최대 4억까지예요.'],
    dsr: ['DSR (소득 대비 갚는 돈)', '1년 소득 중에서 모든 대출의 원금과 이자를 갚는 데 쓰는 비율이에요. 이 비율을 넘으면 대출이 줄어요. 심사할 때는 실제보다 높은 금리로 계산해요.', '연소득 8,000만원, DSR 40%면 1년에 갚는 돈이 3,200만원을 넘을 수 없어요.'],
    pni: ['원리금', '원금(빌린 돈)과 이자를 합친 금액이에요.', '한 달에 원금 50만원, 이자 30만원을 내면 1년 원리금은 960만원이에요.'],
    seed: ['종자돈', '집을 판 돈 말고 더 보탤 수 있는 현금이에요. 예금이나 부모님께 받는 돈 등이 들어가요.'],
    regulated: ['조정대상지역', '집값이 많이 올라 나라가 세금과 대출을 더 엄격하게 하는 지역이에요. 살 때와 팔 때의 지정 여부에 따라 세금이 달라져요.', '지금은 서울 전역과 경기 15곳이에요. (2026년 12월 확인)'],
    permit: ['토지거래허가구역', '집을 살 때 구청이나 시청의 허가를 먼저 받아야 하는 지역이에요. 허가를 받으면 정해진 기간 동안 직접 살아야 해요.'],
    gains: ['양도소득세', '집을 팔아 남긴 이익에 내는 세금이에요. 판 가격 전체가 아니라, 산 가격과 들어간 비용을 뺀 이익이 기준이에요.', '6억에 사서 10억에 팔면 이익 4억에서 비용을 뺀 금액이 기준이에요.'],
    exempt: ['1주택 비과세', '집이 한 채뿐인 세대가 2년 이상 가지고 있다가 팔면 12억까지는 양도세를 내지 않아요. 살 때 조정대상지역이었다면 2년 이상 직접 살기도 해야 해요.'],
    heavy: ['다주택 중과', '집이 여러 채인 세대가 조정대상지역의 집을 팔 때 세율을 더 높게 매기는 거예요. 오래 가지고 있어도 깎아 주지 않아요.'],
    long: ['장기보유특별공제', '집을 3년 이상 가지고 있으면 세금을 매기는 이익을 깎아 주는 제도예요. 오래 가지고, 오래 살수록 많이 깎아 줘요.'],
    temp: ['일시적 2주택', '이사하려고 새 집을 먼저 사서 잠깐 두 채가 된 경우예요. 정해진 기한 안에 옛집을 팔면 집이 한 채인 것처럼 세금을 계산해요.'],
    official: ['공시가격', '나라가 해마다 정해 발표하는 집값이에요. 세금을 매기는 기준이고, 보통 실제 거래가보다 낮아요. "부동산공시가격 알리미"에서 볼 수 있어요.'],
    grace: ['거치 기간', '원금은 갚지 않고 이자만 내는 기간이에요. 처음에는 부담이 적지만, 전체 이자는 늘어나요.'],
    repay: ['상환 방식', '원리금균등: 매달 같은 금액을 내요.<br>원금균등: 처음에 많이 내고 점점 줄어요. 전체 이자가 더 적어요.<br>만기일시: 이자만 내다가 마지막에 원금을 한꺼번에 갚아요.'],
    buyTax: ['취득세', '집을 살 때 내는 세금이에요. 집값, 집의 수, 지역에 따라 달라져요. 보통 잔금을 낸 날부터 60일 안에 내요.'],
    extraTax: ['함께 내는 세금', '지방교육세와 농어촌특별세는 취득세에 붙어 함께 내는 세금이에요. 농어촌특별세는 전용 85㎡를 넘는 집만 내요.'],
    feeRate: ['상한 요율', '중개보수로 받을 수 있는 가장 높은 비율이에요. 이 안에서 중개사와 상의해 깎을 수 있어요.'],
  };

  const html = (key) => `<button type="button" class="term" data-term="${key}" aria-label="${WORDS[key][0]} 뜻 보기" aria-expanded="false">?</button>`;

  let box = null, opener = null;

  function close() {
    if (!opener) return;
    opener.setAttribute('aria-expanded', 'false');
    opener = null;
    box.classList.add('hidden');
    box.innerHTML = '';
  }

  function open(button) {
    close();
    const [name, text, example] = WORDS[button.dataset.term];
    opener = button;
    button.setAttribute('aria-expanded', 'true');
    box.classList.remove('hidden');
    box.innerHTML = `<b>${name}</b><p>${text}</p>${example ? `<p class="term-ex">예) ${example}</p>` : ''}`;
    // 버튼 아래에 두고, 자리가 없으면 위에 둔다. 화면 밖으로 나가지 않게 한다
    const at = button.getBoundingClientRect(), gap = 8, width = document.documentElement.clientWidth;
    const left = Math.max(gap, Math.min(width - box.offsetWidth - gap, at.left + at.width / 2 - box.offsetWidth / 2));
    const below = at.bottom + gap + box.offsetHeight <= window.innerHeight;
    box.style.left = `${left + window.scrollX}px`;
    box.style.top = `${(below ? at.bottom + gap : Math.max(gap, at.top - gap - box.offsetHeight)) + window.scrollY}px`;
  }

  function init() {
    document.querySelectorAll('[data-term-slot]').forEach((e) => (e.outerHTML = html(e.dataset.termSlot)));
    box = document.createElement('div');
    box.id = 'term-box';
    box.className = 'hidden';
    box.setAttribute('role', 'status'); // 화면을 읽어 주는 프로그램이 설명을 바로 읽게 한다
    document.body.append(box);
    document.addEventListener('click', (e) => {
      const b = e.target.closest('.term');
      if (b) {
        e.preventDefault();
        return b === opener ? close() : open(b);
      }
      if (!e.target.closest('#term-box')) close();
    });
    document.addEventListener('keydown', (e) => e.key === 'Escape' && close());
    window.addEventListener('resize', close);
    window.addEventListener('hashchange', close);
  }

  return { init, html };
})();
