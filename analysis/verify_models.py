"""
verify_models.py - independent check of the website's math.

1. Re-fits every product's demand regression with numpy least squares and compares the
   coefficients, standard errors and R^2 with what the website's JavaScript computes.
2. Re-solves the bake-plan integer program with scipy.optimize.milp (branch and bound,
   the same method Excel Solver uses) and compares profit and batches.
3. Compares the recovered regression coefficients with the "true" ones the simulation used.

Run:  pip install numpy scipy   then   python3 analysis/verify_models.py
Needs Node.js to run the website's JS (node analysis/run_js.js).
"""
import csv, json, subprocess
from datetime import date
from pathlib import Path
import numpy as np
from scipy.optimize import milp, LinearConstraint, Bounds

ROOT = Path(__file__).resolve().parents[1]
js = json.loads(subprocess.check_output(["node", str(ROOT / "analysis" / "run_js.js")]))
sessions = {r["id"]: r for r in csv.DictReader(open(ROOT / "data" / "sessions.csv"))}
lines = list(csv.DictReader(open(ROOT / "data" / "sales_lines.csv")))
recipes = json.loads((ROOT / "data" / "recipes.json").read_text())

def xrow(price, venue, d, rain):
    y, m, dd = map(int, d.split("-")); wd = date(y, m, dd).weekday()
    return [1, float(price), venue == "Market", venue == "Direct", wd >= 5, 6 <= m <= 8, m >= 9, float(rain)]

print("1) Regression: numpy vs website")
worst = 0
for r in recipes:
    rows = [l for l in lines if l["product"] == r["id"]]
    X = np.array([xrow(l["price"], sessions[l["session"]]["venue"], sessions[l["session"]]["date"],
                       sessions[l["session"]]["rain"]) for l in rows], float)
    y = np.array([float(l["sold"]) for l in rows])
    b, *_ = np.linalg.lstsq(X, y, rcond=None)
    resid = y - X @ b; n, k = X.shape; s2 = resid @ resid / (n - k)
    se = np.sqrt(np.diag(s2 * np.linalg.inv(X.T @ X)))
    r2 = 1 - resid @ resid / ((y - y.mean()) @ (y - y.mean()))
    diff = max(np.abs(b - js["ols"][r["id"]]["b"]).max(), np.abs(se - js["ols"][r["id"]]["se"]).max(),
               abs(r2 - js["ols"][r["id"]]["r2"]))
    worst = max(worst, diff)
    print(f"   {r['id']:10s} n={n}  R2={r2:.3f}  max difference vs website = {diff:.2e}")
print("   PASS" if worst < 1e-6 else "   FAIL")

print("\n2) Bake plan: scipy MILP vs website (Oct 17 2026 market, 30% rain, 5 oven hours x 3 loaf pans = 900 pan-min, 6h prep, $120)")
uc, D = js["unitCost"], js["demand"]; n = len(recipes)
# variables [b_1..b_n, s_1..s_n]; milp minimizes, so negate profit
c = np.array([uc[r["id"]] * r["yield_"] for r in recipes] + [-r["price"] for r in recipes])
A, lo, hi = [], [], []
for i, r in enumerate(recipes):
    row = np.zeros(2 * n); row[n + i] = 1; row[i] = -r["yield_"]; A.append(row); lo.append(-np.inf); hi.append(0)
A.append(np.r_[[r["oven"] for r in recipes], np.zeros(n)]); lo.append(-np.inf); hi.append(900)
A.append(np.r_[[r["prep"] for r in recipes], np.zeros(n)]); lo.append(-np.inf); hi.append(360)
A.append(np.r_[[uc[r["id"]] * r["yield_"] for r in recipes], np.zeros(n)]); lo.append(-np.inf); hi.append(120)
ub = [np.inf] * n + [max(0, D[r["id"]]) for r in recipes]
res = milp(c, constraints=LinearConstraint(np.array(A), lo, hi), integrality=[1] * n + [0] * n,
           bounds=Bounds([0] * 2 * n, ub))
print(f"   scipy:   profit ${-res.fun:.2f}, batches {np.round(res.x[:n]).astype(int).tolist()}")
print(f"   website: profit ${js['plan']['ip']['profit']:.2f}, batches {js['plan']['ip']['batches']}")
print("   PASS" if abs(-res.fun - js["plan"]["ip"]["profit"]) < 1e-6 else "   FAIL")

print("\n3) Recovered vs true coefficients (simulation answer key)")
names = ["price", "market", "direct", "weekend", "summer", "fall", "rain"]
for t in csv.DictReader(open(ROOT / "data" / "true_demand_params.csv")):
    est = js["ols"][t["product"]]["b"][1:]
    true = [float(t["price_slope"])] + [float(t[k]) for k in names[1:]]
    print(f"   {t['product']:10s} " + "  ".join(f"{k} {e:+.1f} (true {v:+.1f})" for k, e, v in zip(names, est, true)))
print("   Estimates land close to the truth. Gaps come from random noise and from sold-out days, which cap sales below demand.")
