// 화면 전환 및 초기화
(() => {
  const tabs = document.querySelectorAll('.tab');
  const panels = document.querySelectorAll('.panel');

  function route() {
    const target = Detail.parse(location.hash);
    let id = target ? 'apt' : location.hash.slice(1);
    if (!target && ![...tabs].some((t) => t.dataset.tab === id)) id = 'trade';
    const tab = target ? 'trade' : id; // 단지 상세는 실거래가 메뉴에 속함
    tabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
    panels.forEach((p) => p.classList.toggle('active', p.id === id));
    if (target) Detail.open(target);
  }

  tabs.forEach((t) =>
    t.addEventListener('click', () => {
      history.replaceState(null, '', `#${t.dataset.tab}`);
      route();
    })
  );
  window.addEventListener('hashchange', route);

  Terms.init();
  bindManwonHints();
  Compare.init();
  Fav.init();
  Ratio.init();
  Trade.init(Detail.parse(location.hash));
  Calculators.init();
  Move.init();
  route();
})();
