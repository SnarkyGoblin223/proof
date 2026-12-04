/* charts.js - small hand-drawn SVG charts sized to their box (no chart library needed). */
(function (root) {
  const P = (root.Proof = root.Proof || {});
  const draws = new WeakMap();
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(es => es.forEach(e => { const f = draws.get(e.target); if (f) f(); })) : null;
  function mount(fig, draw) {
    let svg = fig.querySelector('svg');
    if (!svg) { svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); fig.appendChild(svg); }
    const run = () => { if (fig.clientWidth > 60) draw(svg, fig.clientWidth, fig.clientHeight); };
    draws.set(fig, run); if (ro) ro.observe(fig); run();
  }
  const niceMax = v => { if (v <= 0) return 1; const e = 10 ** Math.floor(Math.log10(v)), f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; };

  /* grouped bars: labels[], series [{name, values[], color}], fmt(value) */
  function bars(fig, labels, series, fmt) {
    mount(fig, (svg, W, H) => {
      const narrow = W < 520, L = narrow ? 44 : 64, R = 10, T = 14, B = 30;
      const all = series.flatMap(s => s.values), max = niceMax(Math.max(...all, 0)), min = Math.min(0, ...all);
      const lo = min < 0 ? -niceMax(-min) : 0;
      const y = v => T + (H - T - B) * (1 - (v - lo) / (max - lo));
      const gw = (W - L - R) / labels.length, bw = Math.min(28, (gw * 0.7) / series.length);
      let s = '';
      const ticks = 4;
      for (let i = 0; i <= ticks; i++) {
        const v = lo + (max - lo) * i / ticks, yy = y(v);
        s += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="currentColor" stroke-opacity=".12"/>`;
        s += `<text x="${L - 6}" y="${yy + 4}" text-anchor="end">${fmt(v, true)}</text>`;
      }
      labels.forEach((lab, i) => {
        const x0 = L + gw * i + (gw - bw * series.length) / 2;
        series.forEach((se, k) => {
          const v = se.values[i], top = y(Math.max(v, 0)), h = Math.abs(y(v) - y(0));
          s += `<rect x="${x0 + k * bw}" y="${top}" width="${bw - 3}" height="${Math.max(h, 1)}" rx="3" fill="${se.color}"><title>${lab} ${se.name}: ${fmt(v)}</title></rect>`;
        });
        s += `<text x="${L + gw * i + gw / 2}" y="${H - 8}" text-anchor="middle">${narrow ? lab.slice(0, 1) : lab}</text>`;
      });
      svg.innerHTML = s;
    });
  }

  /* scatter of actual (y) vs predicted (x) with the 45-degree line */
  function scatter(fig, xs, ys) {
    mount(fig, (svg, W, H) => {
      const L = 44, R = 12, T = 12, B = 36, max = niceMax(Math.max(...xs, ...ys, 1)), min = Math.min(0, ...xs);
      const sx = v => L + (W - L - R) * (v - min) / (max - min), sy = v => T + (H - T - B) * (1 - (v - min) / (max - min));
      let s = `<line x1="${sx(min)}" y1="${sy(min)}" x2="${sx(max)}" y2="${sy(max)}" stroke="var(--berry)" stroke-width="2" stroke-dasharray="6 5"/>`;
      for (let i = 0; i <= 4; i++) { const v = min + (max - min) * i / 4;
        s += `<text x="${L - 6}" y="${sy(v) + 4}" text-anchor="end">${Math.round(v)}</text><text x="${sx(v)}" y="${H - 18}" text-anchor="middle">${Math.round(v)}</text>`; }
      xs.forEach((x, i) => { s += `<circle cx="${sx(x)}" cy="${sy(ys[i])}" r="4" fill="var(--bar)" fill-opacity=".55"/>`; });
      s += `<text x="${(W + L) / 2}" y="${H - 2}" text-anchor="middle">Predicted units</text>`;
      s += `<text x="12" y="${T + (H - T - B) / 2}" transform="rotate(-90 12 ${T + (H - T - B) / 2})" text-anchor="middle">Actual units sold</text>`;
      svg.innerHTML = s;
    });
  }
  P.charts = { bars, scatter };
})(window);
