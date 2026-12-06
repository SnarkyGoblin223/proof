// Runs the website's own JS math in Node and prints the results as JSON,
// so analysis/verify_models.py can compare them with numpy / scipy.
// Usage: node analysis/run_js.js  (called automatically by verify_models.py)
globalThis.window = globalThis;
for (const f of ['sample-data', 'stats', 'optimize', 'decision', 'store']) require(`../js/${f}.js`);
const P = globalThis.Proof, st = P.store.fresh(), uc = P.store.unitCosts(st);
const SCEN = { date: '2026-10-17', venue: 'Market', rain: 0.3 };   // fixed test day
const out = { ols: {}, demand: {}, plan: null, unitCost: uc };
for (const r of st.recipes) {
  const m = P.store.fit(st, r.id);
  out.ols[r.id] = { b: m.coefs.map(c => c.b), se: m.coefs.map(c => c.se), r2: m.r2, adjR2: m.adjR2, s: m.s };
  out.demand[r.id] = P.stats.predict(m, P.store.xRow(r.price, SCEN.venue, SCEN.date, SCEN.rain)).yhat;
}
const items = st.recipes.map(r => ({ id: r.id, yield: r.yield, oven: r.oven, prep: r.prep, price: r.price, unitCost: uc[r.id], demand: out.demand[r.id] }));
out.plan = P.optimize.bakePlan(items, { ovenMin: 900, ovenPerHour: 180, prepMin: 360, budget: 120 });
console.log(JSON.stringify(out));
