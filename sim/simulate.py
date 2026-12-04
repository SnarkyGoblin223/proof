"""
simulate.py - builds the SIMULATED sample data that ships with the Proof prototype.

Nothing in here is real sales data. It is a made-up season (Apr - Nov 2026) for one
small home bakery, generated from a demand model whose "true" coefficients are set
below. The app then tries to recover those coefficients with regression, which is a
nice check that the forecasting step works.

Run:   python3 sim/simulate.py          (needs only numpy)
Writes:
  data/ingredients.csv     pantry: package size and price per ingredient
  data/recipes.json        recipes: ingredient amounts, yield, oven and prep time, price
  data/sessions.csv        selling days: date, venue type, name, booth fee, rain
  data/sales_lines.csv     one row per product per selling day: price, baked, sold
  data/true_demand_params.csv   the coefficients the simulation used (answer key)
  js/sample-data.js        the same data as a JS file the website loads
"""
import csv, json, math, datetime as dt
from pathlib import Path
import numpy as np

SEED = 301                      # TO 301 :)
rng = np.random.default_rng(SEED)
ROOT = Path(__file__).resolve().parents[1]
DATA, JS = ROOT / "data", ROOT / "js"

# ---------------------------------------------------------------------------
# 1. Pantry. Prices are rough Midwest grocery-store prices (late 2026 guess),
#    entered by hand. Units are always g, ml or each so recipes stay simple.
# ---------------------------------------------------------------------------
INGREDIENTS = [
    # id, name, package size, unit, package price, where bought
    ("flour",      "All-purpose flour (5 lb bag)", 2268, "g",    3.49, "Grocery store"),
    ("breadflour", "Bread flour (5 lb bag)",       2268, "g",    4.99, "Grocery store"),
    ("sugar",      "Granulated sugar (4 lb)",      1814, "g",    3.79, "Grocery store"),
    ("brownsugar", "Brown sugar (2 lb)",            907, "g",    2.99, "Grocery store"),
    ("butter",     "Unsalted butter (1 lb)",        454, "g",    4.99, "Grocery store"),
    ("eggs",       "Large eggs (dozen)",             12, "each", 3.29, "Grocery store"),
    ("chips",      "Chocolate chips (12 oz)",       340, "g",    3.49, "Grocery store"),
    ("yeast",      "Active dry yeast (4 oz jar)",   113, "g",    6.49, "Grocery store"),
    ("milk",       "Whole milk (1 gal)",           3785, "ml",   3.69, "Grocery store"),
    ("cinnamon",   "Ground cinnamon (2.4 oz)",       67, "g",    2.99, "Grocery store"),
    ("bananas",    "Bananas (bunch of 6)",            6, "each", 1.79, "Grocery store"),
    ("blueberries","Blueberries (1 pint)",          340, "g",    3.99, "Grocery store"),
    ("soda",       "Baking soda (1 lb)",            454, "g",    1.29, "Grocery store"),
    ("powder",     "Baking powder (8 oz)",          230, "g",    2.49, "Grocery store"),
    ("salt",       "Salt (26 oz)",                  737, "g",    1.49, "Grocery store"),
    ("vanilla",    "Vanilla extract (2 oz)",         59, "ml",   5.99, "Grocery store"),
    ("creamcheese","Cream cheese (8 oz)",           227, "g",    2.49, "Grocery store"),
    ("powdered",   "Powdered sugar (2 lb)",         907, "g",    2.79, "Grocery store"),
    ("oil",        "Vegetable oil (48 oz)",        1419, "ml",   4.29, "Grocery store"),
    ("bags",       "Treat bags (100 pack)",         100, "each", 8.99, "Online"),
    ("loafbags",   "Bread bags (50 pack)",           50, "each", 9.99, "Online"),
]

# Recipes: amounts per batch. oven = minutes the oven is busy per batch,
# prep = hands-on minutes per batch. price = current selling price per unit.
RECIPES = [
    dict(id="cookie", name="Chocolate chip cookies", unit="cookie", yield_=24, oven=36, prep=25, price=2.50,
         items=dict(flour=280, butter=227, brownsugar=200, sugar=100, eggs=2, vanilla=10, soda=5, salt=6, chips=340, bags=24)),
    dict(id="sourdough", name="Sourdough loaf", unit="loaf", yield_=2, oven=45, prep=40, price=9.00,
         items=dict(breadflour=1000, salt=20, loafbags=2)),
    dict(id="roll", name="Cinnamon rolls", unit="roll", yield_=12, oven=30, prep=60, price=4.00,
         items=dict(flour=600, milk=240, butter=170, sugar=100, brownsugar=200, eggs=2, yeast=7, cinnamon=15,
                    salt=6, creamcheese=113, powdered=120, vanilla=5, bags=12)),
    dict(id="banana", name="Banana bread", unit="loaf", yield_=2, oven=60, prep=20, price=10.00,
         items=dict(flour=500, bananas=6, sugar=200, butter=115, eggs=4, soda=10, salt=4, vanilla=10, loafbags=2)),
    dict(id="muffin", name="Blueberry muffins", unit="muffin", yield_=12, oven=25, prep=20, price=3.50,
         items=dict(flour=375, sugar=200, oil=120, eggs=2, milk=240, powder=12, salt=4, blueberries=340,
                    vanilla=5, bags=12)),
]

# ---------------------------------------------------------------------------
# 2. The "true" demand model (units a session would sell if nothing sold out).
#    units = base + slope*(price - ref_price) + venue + weekend + season + rain + noise
#    Baseline = Farmstand, weekday, Spring, no rain.
# ---------------------------------------------------------------------------
TRUE = {
    #            base  ref   slope market direct wkend summer fall  rain   sd    price options
    "cookie":    (22, 2.50, -8.0,  18,  -10,    6,    3,    5,   -6,  4.0, [2.25, 2.50, 2.75, 3.00]),
    "sourdough": ( 6, 9.00, -1.5,   6,   -2,    2,   -1,    2,   -2,  1.5, [8.00, 9.00, 10.00]),
    "roll":      ( 9, 4.00, -4.0,  10,   -3,    5,   -1,    4,   -3,  2.5, [3.50, 4.00, 4.50]),
    "banana":    ( 3, 10.0, -0.8,   3,    0,    1,    0,    1,   -1,  1.0, [9.00, 10.00, 11.00]),
    "muffin":    (10, 3.50, -5.0,   9,   -4,    3,    4,    0,   -3,  2.5, [3.00, 3.50, 4.00]),
}
RAIN_P = {4: .38, 5: .35, 6: .30, 7: .27, 8: .27, 9: .28, 10: .32, 11: .36}

def season(month):
    if month in (6, 7, 8): return "summer"
    if month in (9, 10, 11, 12): return "fall"
    return "spring"

def expected_units(pid, price, venue, weekend, seas, rain):
    base, ref, slope, mkt, direct, wk, summ, fall, rn, sd, _ = TRUE[pid]
    u = base + slope * (price - ref)
    u += mkt if venue == "Market" else 0
    u += direct if venue == "Direct" else 0
    u += wk * weekend + summ * (seas == "summer") + fall * (seas == "fall") + rn * rain
    return u, sd

# ---------------------------------------------------------------------------
# 3. Calendar of selling days, Apr 1 - Nov 30 2026
#    Farmstand: Fridays and Sundays.  Farmers market: Saturdays May-Oct ($30 booth).
#    Night market: Thursdays in Jul-Aug ($20).  Pre-orders: Wednesdays, plus Saturdays
#    in Apr and Nov when there is no market.
# ---------------------------------------------------------------------------
sessions, lines = [], []
day = dt.date(2026, 4, 1)
while day <= dt.date(2026, 11, 30):
    wd, m = day.weekday(), day.month      # Mon=0 ... Sun=6
    todays = []
    if wd in (4, 6): todays.append(("Farmstand", "Roadside farmstand", 0))
    if wd == 5 and 5 <= m <= 10: todays.append(("Market", "Saturday farmers market", 30))
    if wd == 3 and m in (7, 8): todays.append(("Market", "Thursday night market", 20))
    if wd == 2 or (wd == 5 and m in (4, 11)): todays.append(("Direct", "Pre-orders", 0))
    rain = int(rng.random() < RAIN_P[m])
    for venue, name, fee in todays:
        sid = f"S{len(sessions)+1:03d}"
        sessions.append(dict(id=sid, date=day.isoformat(), venue=venue, name=name, fee=fee, rain=rain))
        for r in RECIPES:
            pid = r["id"]
            if rng.random() > 0.9: continue          # not every product every day
            price = float(rng.choice(TRUE[pid][10]))
            mu, sd = expected_units(pid, price, venue, int(wd >= 5), season(m), rain)
            demand = max(0, int(round(mu + rng.normal(0, sd))))
            # The baker aims a bit above a typical day (ignoring the weather), baking in
            # half batches (one tray) for big-yield recipes and whole batches for loaves.
            plan_mu, _ = expected_units(pid, r["price"], venue, int(wd >= 5), season(m), 0)
            tray = r["yield_"] // 2 if r["yield_"] >= 12 else r["yield_"]
            baked = max(tray, math.ceil((plan_mu + 0.5 * sd) / tray) * tray)
            sold = min(demand, baked)
            lines.append(dict(id=f"L{len(lines)+1:04d}", session=sid, product=pid, price=price,
                              baked=baked, sold=sold))
    day += dt.timedelta(days=1)

# ---------------------------------------------------------------------------
# 4. Write everything out
# ---------------------------------------------------------------------------
DATA.mkdir(exist_ok=True)
with open(DATA / "ingredients.csv", "w", newline="") as f:
    w = csv.writer(f); w.writerow(["id", "name", "pkg_size", "unit", "pkg_price", "store"])
    w.writerows(INGREDIENTS)
recipes_out = [dict(id=r["id"], name=r["name"], unit=r["unit"], yield_=r["yield_"], oven=r["oven"],
                    prep=r["prep"], price=r["price"],
                    items=[dict(ing=k, qty=v) for k, v in r["items"].items()]) for r in RECIPES]
(DATA / "recipes.json").write_text(json.dumps(recipes_out, indent=1))
for fname, rows in (("sessions.csv", sessions), ("sales_lines.csv", lines)):
    with open(DATA / fname, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
with open(DATA / "true_demand_params.csv", "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["product", "base_units_at_ref_price", "ref_price", "price_slope", "market", "direct",
                "weekend", "summer", "fall", "rain", "noise_sd"])
    for pid, t in TRUE.items(): w.writerow([pid, *t[:10]])

payload = dict(
    meta=dict(simulated=True, seed=SEED, generated_by="sim/simulate.py",
              note="SIMULATED sample data for a made-up home bakery, Apr-Nov 2026. Not real sales."),
    ingredients=[dict(id=i, name=n, size=s, unit=u, price=p, store=st) for i, n, s, u, p, st in INGREDIENTS],
    recipes=[{**{k: v for k, v in r.items() if k != "yield_"}, "yield": r["yield_"]} for r in recipes_out],
    sessions=sessions, lines=lines)
JS.mkdir(exist_ok=True)
(JS / "sample-data.js").write_text(
    "// GENERATED by sim/simulate.py - SIMULATED sample data, not real sales. Do not edit by hand.\n"
    "window.PROOF_SAMPLE = " + json.dumps(payload, separators=(",", ":")) + ";\n")

sold_out = sum(l["sold"] == l["baked"] for l in lines)
print(f"{len(sessions)} selling days, {len(lines)} sales lines, {sold_out} sold out "
      f"({sold_out/len(lines):.0%}), {sum(s['rain'] for s in sessions)} rainy days")
