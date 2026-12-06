/* store.js - the app's data: load/save in this browser (localStorage), recipe costing,
   and the regression design (which inputs go into the demand forecast). */
(function (root) {
  const P = (root.Proof = root.Proof || {});
  const KEY = 'proof-bakery-v2';   // v2: Giovanni's real recipes
  const clone = o => JSON.parse(JSON.stringify(o));

  /* ---------- persistence ---------- */
  function load() {
    try { const s = root.localStorage && root.localStorage.getItem(KEY); if (s) return JSON.parse(s); } catch (e) { /* private mode */ }
    return fresh();
  }
  function fresh() {
    const s = clone(root.PROOF_SAMPLE);
    s.scenario = null;      // filled in by the forecast page
    return s;
  }
  function save(state) { try { root.localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch (e) { return false; } }

  /* ---------- costing (the core pain point) ---------- */
  const ingById = (state, id) => state.ingredients.find(i => i.id === id);
  const perUnit = ing => (ing && ing.size > 0 ? ing.price / ing.size : 0);
  function recipeCost(state, r) {
    const lines = r.items.map(it => { const ing = ingById(state, it.ing); return { ...it, ing: ing, cost: perUnit(ing) * (+it.qty || 0) }; });
    const batch = lines.reduce((s, l) => s + l.cost, 0);
    const unit = r.yield > 0 ? batch / r.yield : 0;
    return { lines, batch, unit, margin: r.price > 0 ? (r.price - unit) / r.price : 0, profitUnit: r.price - unit, profitBatch: r.price * r.yield - batch };
  }
  const unitCosts = state => Object.fromEntries(state.recipes.map(r => [r.id, recipeCost(state, r).unit]));

  /* ---------- regression design (PREDICT) ----------
     units sold = b0 + b1*Price + b2*Market + b3*PreOrder + b4*Weekend + b5*Summer + b6*Fall + b7*Rain
     Baseline: a weekday at the farmstand in spring, no rain. 3 venue types -> 2 dummies,
     3 seasons -> 2 dummies (M - 1 rule from M6D1). */
  const FEATURES = [
    { key: 'const', label: 'Intercept', plain: 'units on a dry spring weekday at the farmstand if the price were $0 (only a starting point, not meaningful by itself)' },
    { key: 'price', label: 'Price ($)', plain: 'change in units for each $1 higher price' },
    { key: 'market', label: 'Market / event', plain: 'extra units at a market or event vs. the farmstand' },
    { key: 'direct', label: 'Pre-orders', plain: 'difference for a pre-order day vs. the farmstand' },
    { key: 'weekend', label: 'Weekend', plain: 'extra units on Saturday or Sunday' },
    { key: 'summer', label: 'Summer (Jun-Aug)', plain: 'difference in summer vs. spring' },
    { key: 'fall', label: 'Fall / holiday (Sep-Dec)', plain: 'difference in fall and the holiday season vs. spring' },
    { key: 'rain', label: 'Rain', plain: 'change in units when it rains' },
  ];
  function seasonOf(month) { return month >= 6 && month <= 8 ? 'summer' : (month >= 9 ? 'fall' : 'spring'); }
  function parseDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  function xRow(price, venue, dateStr, rain) {
    const d = parseDate(dateStr), wd = d.getDay(), seas = seasonOf(d.getMonth() + 1);
    return [1, +price, venue === 'Market' ? 1 : 0, venue === 'Direct' ? 1 : 0, (wd === 0 || wd === 6) ? 1 : 0,
            seas === 'summer' ? 1 : 0, seas === 'fall' ? 1 : 0, +rain];
  }
  function design(state, pid) {
    const sess = Object.fromEntries(state.sessions.map(s => [s.id, s]));
    const X = [], y = [], rows = [];
    state.lines.forEach(l => {
      const s = sess[l.session];
      if (l.product !== pid || !s) return;
      X.push(xRow(l.price, s.venue, s.date, s.rain)); y.push(+l.sold); rows.push({ line: l, session: s });
    });
    return { X, y, rows };
  }
  function fit(state, pid) {
    const { X, y, rows } = design(state, pid);
    if (!X.length) return { error: 'No sales logged for this product yet.' };
    const m = P.stats.ols(X, y, FEATURES.map(f => f.label));
    if (!m.error) { m.rows = rows; m.soldOut = rows.filter(r => r.line.sold >= r.line.baked).length; }
    return m;
  }

  P.store = { KEY, load, fresh, save, clone, ingById, perUnit, recipeCost, unitCosts, FEATURES, seasonOf, parseDate, xRow, design, fit };
  if (typeof module !== 'undefined') module.exports = P.store;
})(typeof window !== 'undefined' ? window : globalThis);
