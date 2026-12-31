// 외부 라이브러리 없이 SVG로 그리는 월별 그래프 (선 · 막대 · 점)
const Chart = (() => {
  const observers = new WeakMap();
  const f = (n) => n.toFixed(1);

  function niceTicks(min, max, count = 4) {
    const raw = (max - min || Math.abs(max) || 1) / count;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((n) => n * pow).find((n) => n >= raw);
    const lo = Math.floor(min / step) * step;
    const ticks = [];
    for (let v = lo; ; v += step) {
      ticks.push(v);
      if (v >= max - step * 1e-6) break;
    }
    if (ticks.length === 1) ticks.push(lo + step);
    return ticks;
  }

  /* opts: { kind: 'line' | 'bar', series: [{ym, value, count}], dots: [row], height, label,
             axis(v) 축 글자, tip(point) 월 말풍선, dotTip(row) 거래 말풍선 } */
  function draw(el, opts) {
    observers.get(el)?.disconnect();
    let width = 0;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth && el.clientWidth !== width) {
        width = el.clientWidth;
        paint(el, opts, width);
      }
    });
    observers.set(el, ro);
    ro.observe(el);
  }

  function paint(el, { kind, series, dots = [], height, label, axis, tip, dotTip }, W) {
    const values = [...series.map((p) => p.value).filter((v) => v != null), ...dots.map((r) => r.price)];
    if (!values.length) {
      el.innerHTML = '<p class="chart-empty muted">이 조건의 거래가 없습니다.</p>';
      return;
    }
    const pad = { l: 56, r: 14, t: 14, b: 26 };
    const iw = W - pad.l - pad.r, ih = height - pad.t - pad.b;
    const ticks = niceTicks(kind === 'bar' ? 0 : Math.min(...values), Math.max(...values), height < 160 ? 2 : 4);
    const lo = ticks[0], hi = ticks[ticks.length - 1];
    const band = iw / series.length;
    const x = (i) => pad.l + band * (i + 0.5);
    const y = (v) => pad.t + ih - ((v - lo) / (hi - lo)) * ih;

    let svg = ticks
      .map((t) => `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${f(y(t))}" y2="${f(y(t))}"/>
        <text class="axis" x="${pad.l - 8}" y="${f(y(t) + 4)}" text-anchor="end">${axis(t)}</text>`)
      .join('');

    const every = band < 38 ? 2 : 1; // 좁은 화면에서는 한 달 걸러 표시
    series.forEach((p, i) => {
      if ((series.length - 1 - i) % every) return;
      const m = Number(p.ym.slice(4));
      const text = m === 1 ? `${p.ym.slice(2, 4)}년 1월` : `${m}월`;
      svg += `<text class="axis" x="${f(x(i))}" y="${height - 7}" text-anchor="middle">${text}</text>`;
    });

    const dotPos = dots.map((r) => {
      const i = series.findIndex((p) => p.ym === r.ym);
      return { r, i, cx: pad.l + band * (i + Number(r.date.slice(8)) / 32), cy: y(r.price) };
    });
    svg += dotPos.map((d) => `<circle class="dot${d.r.out ? ' out' : ''}" cx="${f(d.cx)}" cy="${f(d.cy)}" r="4"/>`).join('');

    if (kind === 'bar') {
      const bw = Math.min(28, band * 0.6);
      series.forEach((p, i) => {
        if (!p.value) return;
        const top = y(p.value), h = y(0) - top, r = Math.min(4, h, bw / 2), x0 = x(i) - bw / 2;
        svg += `<path class="bar" data-i="${i}" d="M${f(x0)} ${f(top + h)}v${f(-(h - r))}q0 ${-r} ${r} ${-r}h${f(bw - 2 * r)}q${r} 0 ${r} ${r}v${f(h - r)}z"/>`;
      });
    } else {
      // 거래가 없는 달에서는 선을 끊는다
      let path = '', pen = false;
      series.forEach((p, i) => {
        if (p.value == null) return void (pen = false);
        path += `${pen ? 'L' : 'M'}${f(x(i))} ${f(y(p.value))}`;
        pen = true;
      });
      svg += `<path class="line" d="${path}"/>`;
      series.forEach((p, i) => {
        if (p.value != null) svg += `<circle class="point" cx="${f(x(i))}" cy="${f(y(p.value))}" r="4"/>`;
      });
    }
    svg += `<line class="cross" y1="${pad.t}" y2="${pad.t + ih}" visibility="hidden"/><circle class="focus" r="6" visibility="hidden"/>`;

    el.innerHTML = `<svg width="${W}" height="${height}" role="img" tabindex="0" aria-label="${label}">${svg}</svg><div class="tip hidden" role="status"></div>`;
    const node = el.firstChild, tipEl = el.lastChild;
    const cross = node.querySelector('.cross'), focus = node.querySelector('.focus');
    let current = series.length;

    function place(html, px, py) {
      tipEl.innerHTML = html;
      tipEl.classList.remove('hidden');
      const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
      tipEl.style.left = `${Math.max(0, px + 14 + w > W ? px - w - 14 : px + 14)}px`;
      tipEl.style.top = `${Math.max(0, Math.min(height - h, py - h / 2))}px`;
    }
    function mark(cx, cy) {
      cross.setAttribute('x1', cx);
      cross.setAttribute('x2', cx);
      cross.setAttribute('visibility', 'visible');
      focus.setAttribute('visibility', cy == null || kind === 'bar' ? 'hidden' : 'visible');
      if (cy != null) focus.setAttribute('cx', cx), focus.setAttribute('cy', cy);
    }
    function showMonth(i) {
      current = i;
      const p = series[i], cy = p.value == null ? null : y(p.value);
      mark(x(i), cy);
      place(tip(p), x(i), cy ?? pad.t + ih / 2);
    }
    function hide() {
      tipEl.classList.add('hidden');
      cross.setAttribute('visibility', 'hidden');
      focus.setAttribute('visibility', 'hidden');
    }
    function onPointer(e) {
      const box = node.getBoundingClientRect();
      const px = e.clientX - box.left, py = e.clientY - box.top;
      let near = null, best = 14;
      for (const d of dotPos) {
        const dist = Math.hypot(d.cx - px, d.cy - py);
        if (dist < best) best = dist, near = d;
      }
      if (near) {
        mark(near.cx, near.cy);
        return place(dotTip(near.r), near.cx, near.cy);
      }
      showMonth(Math.max(0, Math.min(series.length - 1, Math.floor((px - pad.l) / band))));
    }
    node.addEventListener('pointermove', onPointer);
    node.addEventListener('pointerdown', onPointer);
    node.addEventListener('pointerleave', hide);
    node.addEventListener('blur', hide);
    node.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!step) return;
      e.preventDefault();
      showMonth(Math.max(0, Math.min(series.length - 1, current + step)));
    });
  }

  return { draw };
})();
