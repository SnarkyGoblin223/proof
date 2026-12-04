/* decision.js - DECIDE stage, part 2 (TO 301 decision analysis: EMV, maximax, maximin,
   minimax regret, EVPI). Given alternatives, states of nature with probabilities and a
   payoff for each pair, it fills in the payoff table and names the pick under each rule. */
(function (root) {
  const P = (root.Proof = root.Proof || {});

  function analyze(alts, states, payoff) {
    const pay = alts.map(a => states.map(s => payoff(a, s)));
    const bestInState = states.map((_, j) => Math.max(...pay.map(r => r[j])));
    const rows = alts.map((a, i) => {
      const r = pay[i];
      const regret = r.map((v, j) => bestInState[j] - v);
      return { alt: a, payoffs: r, regret,
               emv: r.reduce((s, v, j) => s + v * states[j].p, 0),
               best: Math.max(...r), worst: Math.min(...r), maxRegret: Math.max(...regret) };
    });
    const argBy = (f, dir) => rows.reduce((bi, r, i) => (dir * f(r) > dir * f(rows[bi]) + 1e-9 ? i : bi), 0);
    const pick = { emv: argBy(r => r.emv, 1), maximax: argBy(r => r.best, 1),
                   maximin: argBy(r => r.worst, 1), minimaxRegret: argBy(r => r.maxRegret, -1) };
    const emvPI = states.reduce((s, st, j) => s + st.p * bestInState[j], 0);
    return { rows, pick, bestInState, evpi: emvPI - rows[pick.emv].emv, emvPI };
  }

  /* Turn a forecast (mean, sd) into three demand scenarios: split the normal curve into
     three equally likely slices and use each slice's median (z = -0.967, 0, +0.967). */
  function demandScenarios(mean, sd) {
    const z = P.stats ? P.stats.normInv(5 / 6) : 0.9674;
    return [
      { name: 'Slow day', demand: Math.max(0, Math.round(mean - z * sd)), p: 1 / 3 },
      { name: 'Typical day', demand: Math.max(0, Math.round(mean)), p: 1 / 3 },
      { name: 'Busy day', demand: Math.max(0, Math.round(mean + z * sd)), p: 1 / 3 },
    ];
  }

  P.decision = { analyze, demandScenarios };
  if (typeof module !== 'undefined') module.exports = P.decision;
})(typeof window !== 'undefined' ? window : globalThis);
