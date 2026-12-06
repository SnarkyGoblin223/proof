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
# 1. Pantry and recipes.
#    The two recipes are Giovanni's real ones (from his handwritten recipe cards),
#    converted from cups and spoons to grams / ml / each. Package prices are ESTIMATES
#    of Midwest grocery prices (late 2026), entered by hand; edit them in the app.
#    Conversions: 1 cup flour = 125 g, 1 cup sugar = 200 g, 1 cup butter = 227 g,
#    1 cup pumpkin puree = 245 g, 1 cup oil = 237 ml, 1 tbsp = 15 ml, 1 tsp = 5 ml,
#    1 tsp baking soda = 6 g, 1 tsp baking powder = 4 g, 1 tsp salt = 6 g,
#    1 tsp pumpkin pie spice = 2.8 g.
# ---------------------------------------------------------------------------
INGREDIENTS = [
    # id, name, package size, unit, package price (estimate), where bought
    ("flour",    "All-purpose flour (5 lb bag)",      2268, "g",    3.49, "Grocery store"),
    ("sugar",    "Granulated sugar (4 lb bag)",       1814, "g",    3.79, "Grocery store"),
    ("butter",   "Unsalted butter (1 lb)",             454, "g",    4.99, "Grocery store"),
    ("eggs",     "Large eggs (dozen)",                  12, "each", 3.29, "Grocery store"),
    ("bananas",  "Bananas (about 6 per bunch)",          6, "each", 1.79, "Grocery store"),
    ("soda",     "Baking soda (1 lb box)",             454, "g",    1.29, "Grocery store"),
    ("powder",   "Baking powder (8 oz)",               230, "g",    2.49, "Grocery store"),
    ("salt",     "Salt (26 oz)",                       737, "g",    1.49, "Grocery store"),
    ("vanilla",  "Vanilla extract (2 oz)",              59, "ml",   5.99, "Grocery store"),
    ("pumpkin",  "Pumpkin puree (15 oz can)",          425, "g",    2.19, "Grocery store"),
    ("oil",      "Vegetable oil (48 oz)",             1419, "ml",   4.29, "Grocery store"),
    ("spice",    "Pumpkin pie spice (1.12 oz jar)",     32, "g",    5.49, "Grocery store"),
    ("chips",    "Chocolate chips (12 oz bag)",        340, "g",    3.49, "Grocery store"),
    ("loafbags", "Bread bags (50 pack)",                50, "each", 9.99, "Online"),
]

# Amounts per batch (one recipe = one loaf). oven = minutes in the oven, prep = hands-on
# minutes, price = current selling price per loaf (prices are a starting guess).
BANANA = dict(flour=188, butter=76, sugar=150, eggs=2, soda=6, vanilla=15, bananas=3, loafbags=1)
RECIPES = [
    dict(id="banana", name="Banana bread", unit="loaf", yield_=1, oven=55, prep=15, price=9.00, items=BANANA,
         note="3 bananas, 1/3 cup butter, 3/4 cup sugar, 2 eggs, 1 tsp baking soda, 1 tbsp vanilla, "
              "1 1/2 cups flour. Mix, pour into a greased pan, bake at 350\u00b0F for 55 min. "
              "Alternate: 325\u00b0F for 50 min plus a 3 min broil for color."),
    dict(id="chipbanana", name="Chocolate chip banana bread", unit="loaf", yield_=1, oven=55, prep=15, price=11.00,
         items={**BANANA, "chips": 85},
         note="Same as banana bread plus about 1/2 cup chocolate chips (the amount is an estimate). "
              "Reese's chips work too."),
    dict(id="pumpkin", name="Pumpkin bread", unit="loaf", yield_=1, oven=50, prep=20, price=10.00,
         items=dict(flour=188, pumpkin=184, sugar=150, oil=59, butter=57, eggs=2, vanilla=5, spice=5.6,
                    soda=3, powder=4, salt=1.5, loafbags=1),
         note="1 1/2 cups flour, 3/4 cup pumpkin puree, 3/4 cup sugar, 1/4 cup vegetable oil, 1/4 cup melted butter, "
              "2 large eggs, 1 tsp vanilla, 2 tsp pumpkin pie spice, 1/2 tsp baking soda, 1 tsp baking powder, "
              "1/4 tsp salt. Mix wet first, then mix in dry. Bake at 350\u00b0F for 50 min."),
]

# ---------------------------------------------------------------------------
# 2. The "true" demand model (units a session would sell if nothing sold out).
#    units = base + slope*(price - ref_price) + venue + weekend + season + rain + noise
#    Baseline = Farmstand, weekday, Spring, no rain.
# ---------------------------------------------------------------------------
TRUE = {
    #             base ref   slope market direct wkend summer fall  rain   sd    price options
    "banana":     (5,  9.0, -1.2,   7,   -1,   2.0,  0.0,  2.0, -2.0, 1.6, [8.00, 9.00, 10.00]),
    "chipbanana": (3, 11.0, -1.0,   5,    0,   1.5,  0.5,  1.0, -1.5, 1.3, [10.00, 11.00, 12.00]),
    "pumpkin":    (2, 10.0, -1.0,   5,    1,   1.5, -1.0,  6.0, -1.5, 1.5, [9.00, 10.00, 11.00]),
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
            # The baker aims a bit above a typical day (ignoring the weather), whole loaves.
            plan_mu, _ = expected_units(pid, r["price"], venue, int(wd >= 5), season(m), 0)
            baked = max(r["yield_"], math.ceil((plan_mu + 0.5 * sd) / r["yield_"]) * r["yield_"])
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
                    prep=r["prep"], price=r["price"], note=r["note"],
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
              note="Recipes are Giovanni's real ones; ingredient prices are estimates; all sales are SIMULATED (Apr-Nov 2026)."),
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
