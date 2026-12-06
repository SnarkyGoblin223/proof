/* optimize.js - DECIDE stage, part 1 (TO 301 Module 1: LP, sensitivity, integer programming).
   The bake plan model:
     decision variables  b_i = batches of product i to bake (integer >= 0)
                         s_i = units of product i we expect to sell (>= 0)
     maximize   sum_i ( price_i * s_i  -  unitCost_i * yield_i * b_i )
     subject to s_i <= yield_i * b_i          (can't sell what you didn't bake)
                s_i <= forecastDemand_i       (the PREDICT stage feeds in here)
                sum_i ovenMin_i * b_i <= oven hours * 60 * pans that fit at once (pan-minutes)
                sum_i prepMin_i * b_i <= prep minutes available
                sum_i unitCost_i * yield_i * b_i <= ingredient budget
   The LP relaxation is solved with the simplex method (gives shadow prices, like Solver's
   sensitivity report). The integer answer is found by checking every whole-batch plan
   (depth-first, skipping plans that break a limit), which is exact for a bakery-sized problem. */
(function (root) {
  const P = (root.Proof = root.Proof || {});

  /* max c.x  s.t.  A x <= b, x >= 0, with b >= 0 (so the all-slack basis is feasible). */
  function simplex(c, A, b) {
    const m = A.length, n = c.length, W = n + m + 1;
    const T = A.map((row, i) => { const r = new Array(W).fill(0); row.forEach((v, j) => (r[j] = v)); r[n + i] = 1; r[W - 1] = b[i]; return r; });
    const z = new Array(W).fill(0); c.forEach((v, j) => (z[j] = -v));
    const basis = A.map((_, i) => n + i);
    for (let iter = 0; iter < 500; iter++) {
      let e = -1; for (let j = 0; j < W - 1; j++) if (z[j] < -1e-9) { e = j; break; }   // Bland's rule
      if (e < 0) break;
      let l = -1, best = Infinity;
      for (let i = 0; i < m; i++) if (T[i][e] > 1e-9) { const r = T[i][W - 1] / T[i][e]; if (r < best - 1e-12) { best = r; l = i; } }
      if (l < 0) return { status: 'unbounded' };
      const pv = T[l][e]; for (let j = 0; j < W; j++) T[l][j] /= pv;
      for (let i = 0; i < m; i++) if (i !== l && T[i][e]) { const f = T[i][e]; for (let j = 0; j < W; j++) T[i][j] -= f * T[l][j]; }
      const f = z[e]; for (let j = 0; j < W; j++) z[j] -= f * T[l][j];
      basis[l] = e;
    }
    const x = new Array(n).fill(0); basis.forEach((v, i) => { if (v < n) x[v] = T[i][W - 1]; });
    return { status: 'optimal', x, z: z[W - 1], duals: Array.from({ length: m }, (_, i) => z[n + i]) };
  }

  function lpRelaxation(items, lim) {
    const n = items.length, c = [], A = [], b = [];
    items.forEach(it => c.push(-it.unitCost * it.yield)); items.forEach(it => c.push(it.price));  // [b..., s...]
    const row = () => new Array(2 * n).fill(0);
    items.forEach((it, i) => { const r = row(); r[n + i] = 1; r[i] = -it.yield; A.push(r); b.push(0); });
    items.forEach((it, i) => { const r = row(); r[n + i] = 1; A.push(r); b.push(Math.max(0, it.demand)); });
    const add = (key, cap) => { const r = row(); items.forEach((it, i) => (r[i] = key(it))); A.push(r); b.push(cap); };
    add(it => it.oven, lim.ovenMin); add(it => it.prep, lim.prepMin); add(it => it.unitCost * it.yield, lim.budget);
    const res = simplex(c, A, b);
    if (res.status !== 'optimal') return res;
    const d = res.duals.slice(2 * n);
    return { batches: res.x.slice(0, n), sold: res.x.slice(n), profit: res.z,
             shadow: { ovenHour: d[0] * (lim.ovenPerHour || 60), prepHour: d[1] * 60, budgetDollar: d[2] } };
  }

  function integerPlan(items, lim) {
    const n = items.length, maxB = items.map(it => Math.max(0, Math.ceil(it.demand / it.yield)));
    let best = { profit: 0, batches: new Array(n).fill(0) }, checked = 0;
    const cur = new Array(n).fill(0);
    (function dfs(i, oven, prep, spend, profit) {
      if (i === n) {
        checked++;
        const total = cur.reduce((a, v) => a + v, 0), bt = best.batches.reduce((a, v) => a + v, 0);
        if (profit > best.profit + 1e-9 || (Math.abs(profit - best.profit) < 1e-9 && total < bt)) best = { profit, batches: cur.slice() };
        return;
      }
      const it = items[i];
      for (let k = 0; k <= maxB[i]; k++) {
        const o = oven + k * it.oven, p = prep + k * it.prep, s = spend + k * it.unitCost * it.yield;
        if (o > lim.ovenMin + 1e-9 || p > lim.prepMin + 1e-9 || s > lim.budget + 1e-9) break;
        cur[i] = k;
        const sold = Math.min(k * it.yield, Math.max(0, it.demand));
        dfs(i + 1, o, p, s, profit + it.price * sold - it.unitCost * it.yield * k);
      }
      cur[i] = 0;
    })(0, 0, 0, 0, 0);
    const b = best.batches;
    const use = {
      ovenMin: b.reduce((a, v, i) => a + v * items[i].oven, 0),
      prepMin: b.reduce((a, v, i) => a + v * items[i].prep, 0),
      spend: b.reduce((a, v, i) => a + v * items[i].unitCost * items[i].yield, 0),
    };
    return { batches: b, baked: b.map((v, i) => v * items[i].yield),
             sold: b.map((v, i) => Math.min(v * items[i].yield, Math.max(0, items[i].demand))),
             profit: best.profit, use, checked };
  }

  function bakePlan(items, lim) {
    const ip = integerPlan(items, lim), lp = lpRelaxation(items, lim);
    // "What is one more hour worth?" for the integer plan: re-solve with the limit raised.
    const bump = {
      oven: integerPlan(items, { ...lim, ovenMin: lim.ovenMin + (lim.ovenPerHour || 60) }).profit - ip.profit,
      prep: integerPlan(items, { ...lim, prepMin: lim.prepMin + 60 }).profit - ip.profit,
      budget: integerPlan(items, { ...lim, budget: lim.budget + 10 }).profit - ip.profit,
    };
    return { ip, lp, bump };
  }

  P.optimize = { simplex, lpRelaxation, integerPlan, bakePlan };
  if (typeof module !== 'undefined') module.exports = P.optimize;
})(typeof window !== 'undefined' ? window : globalThis);
