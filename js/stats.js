/* stats.js - PREDICT stage (TO 301 Modules 5 and 6).
   Ordinary least squares multiple regression with dummy (categorical) variables,
   written from scratch so every number in the app can be traced:
     b = (X'X)^-1 X'y,  SE = sqrt(s^2 * diag((X'X)^-1)),  t = b/SE,  p from Student t.
   Works in the browser (window.Proof.stats) and in Node (module.exports) for testing. */
(function (root) {
  const P = (root.Proof = root.Proof || {});

  function invert(A) {                       // Gauss-Jordan with partial pivoting
    const n = A.length, M = A.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-10) return null;   // singular: a dummy never varies
      [M[c], M[p]] = [M[p], M[c]];
      const d = M[c][c];
      for (let j = 0; j < 2 * n; j++) M[c][j] /= d;
      for (let r = 0; r < n; r++) if (r !== c) {
        const f = M[r][c];
        if (f) for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j];
      }
    }
    return M.map(r => r.slice(n));
  }

  // log-gamma and regularized incomplete beta (Numerical Recipes) for t-test p-values
  function lgamma(x) {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t);
    let s = 1.000000000190015; for (const ci of c) s += ci / ++y;
    return -t + Math.log(2.5066282746310005 * s / x);
  }
  function betacf(a, b, x) {
    let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-12) break;
    }
    return h;
  }
  function ibeta(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  const tTwoSidedP = (t, df) => ibeta(df / (df + t * t), df / 2, 0.5);
  function tInv(p, df) {                     // upper-tail critical value by bisection
    let lo = 0, hi = 50;
    for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; (tTwoSidedP(mid, df) / 2 > 1 - p) ? lo = mid : hi = mid; }
    return (lo + hi) / 2;
  }
  // standard normal inverse (Acklam) for turning a forecast into demand scenarios (M3D4)
  function normInv(p) {
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
      b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
      c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
      d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416], pl = 0.02425;
    let q, r;
    if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
    if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
    q = p - 0.5; r = q * q;
    return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q / (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);
  }

  /* ols(X, y, names): X rows already include the leading 1 for the intercept. */
  function ols(X, y, names) {
    const n = X.length, k = X[0].length;
    if (n <= k) return { error: `Need more than ${k} sales rows for this product (have ${n}).` };
    const XtX = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => X.reduce((s, r) => s + r[i] * r[j], 0)));
    const inv = invert(XtX);
    if (!inv) return { error: 'One of the inputs never changes for this product (for example it was never sold at a market), so its effect cannot be estimated.' };
    const Xty = Array.from({ length: k }, (_, i) => X.reduce((s, r, m) => s + r[i] * y[m], 0));
    const b = inv.map(row => row.reduce((s, v, j) => s + v * Xty[j], 0));
    const fitted = X.map(r => r.reduce((s, v, j) => s + v * b[j], 0));
    const ybar = y.reduce((s, v) => s + v, 0) / n;
    const sse = y.reduce((s, v, i) => s + (v - fitted[i]) ** 2, 0);
    const sst = y.reduce((s, v) => s + (v - ybar) ** 2, 0);
    const df = n - k, s2 = sse / df;
    const coefs = b.map((v, j) => {
      const se = Math.sqrt(s2 * inv[j][j]), t = v / se;
      return { name: names[j], b: v, se, t, p: tTwoSidedP(Math.abs(t), df) };
    });
    return { n, k, df, coefs, r2: 1 - sse / sst, adjR2: 1 - (sse / sst) * (n - 1) / df,
             s: Math.sqrt(s2), fitted, y, inv };
  }

  /* Prediction for a new x0 with a (1-alpha) prediction interval:
     yhat +/- t * s * sqrt(1 + x0'(X'X)^-1 x0) */
  function predict(model, x0, conf = 0.8) {
    const yhat = x0.reduce((s, v, j) => s + v * model.coefs[j].b, 0);
    const lev = x0.reduce((s, v, i) => s + v * x0.reduce((t, w, j) => t + model.inv[i][j] * w, 0), 0);
    const sePred = model.s * Math.sqrt(1 + lev);
    const t = tInv(1 - (1 - conf) / 2, model.df);
    return { yhat, sePred, lo: yhat - t * sePred, hi: yhat + t * sePred };
  }

  /* Module 4: confidence interval for a mean, and Welch two-sample t-test. */
  function meanCI(xs, conf = 0.95) {
    const n = xs.length; if (n < 2) return null;
    const m = xs.reduce((a, v) => a + v, 0) / n, sd = Math.sqrt(xs.reduce((a, v) => a + (v - m) ** 2, 0) / (n - 1));
    const t = tInv(1 - (1 - conf) / 2, n - 1), half = t * sd / Math.sqrt(n);
    return { n, mean: m, sd, lo: m - half, hi: m + half, t };
  }
  function welch(a, b) {
    const A = meanCI(a), B = meanCI(b); if (!A || !B) return null;
    const va = A.sd ** 2 / A.n, vb = B.sd ** 2 / B.n, t = (A.mean - B.mean) / Math.sqrt(va + vb);
    const df = (va + vb) ** 2 / (va ** 2 / (A.n - 1) + vb ** 2 / (B.n - 1));
    return { A, B, diff: A.mean - B.mean, t, df, p: tTwoSidedP(Math.abs(t), df) };
  }

  P.stats = { ols, predict, invert, tTwoSidedP, tInv, normInv, meanCI, welch };
  if (typeof module !== 'undefined') module.exports = P.stats;
})(typeof window !== 'undefined' ? window : globalThis);
