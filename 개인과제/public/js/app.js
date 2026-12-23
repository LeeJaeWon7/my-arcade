// 탭 전환 및 초기화
(() => {
  const tabs = document.querySelectorAll('.tab');
  const panels = document.querySelectorAll('.panel');

  function show(id) {
    if (!document.getElementById(id)) id = 'trade';
    tabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === id));
    panels.forEach((p) => p.classList.toggle('active', p.id === id));
  }

  tabs.forEach((t) =>
    t.addEventListener('click', () => {
      history.replaceState(null, '', `#${t.dataset.tab}`);
      show(t.dataset.tab);
    })
  );
  window.addEventListener('hashchange', () => show(location.hash.slice(1)));

  bindManwonHints();
  Trade.init();
  Calculators.init();
  show(location.hash.slice(1));
})();
