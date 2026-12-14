# Proof: recipe costs, sales and bake plans for small bakers

Proof is a TO 301 (University of Michigan, Fall 2026) prototype. It is a static website,
with no server and no API keys, for home and farmstand bakers. It does four things:

1. **Cost.** It works out the cost per batch, cost per unit and margin for each recipe, from ingredient package prices.
2. **Sell.** It keeps a sales log by selling day (farmstand, market or event, pre-orders), plus a dashboard with monthly sales and profit, a 95% CI and a two-sample t-test.
3. **Predict.** A per-product multiple regression with dummy variables forecasts units sold from price, venue, weekend, season and rain (Modules 5 and 6).
4. **Decide.** An integer program picks how many batches to bake under oven, prep and budget limits, with the forecast as the demand cap (Module 1). Payoff tables (EMV, maximax, maximin, minimax regret, EVPI) choose how many batches to bake and which venue to sell at when demand and weather are uncertain.

The recipes (banana bread, chocolate chip banana bread, pumpkin bread) are Giovanni's real recipes, converted from cups and spoons to grams in `sim/simulate.py`. **Ingredient prices are estimates** entered by hand, and **all sales data is simulated** by `sim/simulate.py` (seed 301).

## Run it

The site is plain HTML, CSS and JavaScript, so no build step is needed.

- Quickest: open `index.html` in a browser.
- Or serve the folder: `python3 -m http.server 8000`, then go to http://localhost:8000.
- Hosting: any static host works (GitHub Pages, Netlify). Upload the folder as it is.

Edits are saved in the browser's localStorage. The "Reset sample data" button restores the shipped data.

## Rebuild the data and check the math

```bash
pip install numpy scipy          # Python 3.10+
python3 sim/simulate.py          # regenerates data/*.csv, data/recipes.json and js/sample-data.js
python3 analysis/verify_models.py   # needs Node.js; compares the site's math with numpy/scipy
```

`verify_models.py` re-fits every regression with numpy and re-solves the bake plan with
`scipy.optimize.milp`. Both match the website to within rounding error. It also prints the
estimated coefficients next to the true values the simulation used.

## Files

| Path | What it is |
|---|---|
| `index.html`, `css/styles.css` | Page layout and style |
| `js/app.js` | Pages and interaction |
| `js/store.js` | Data, saving, recipe costing, regression design (dummy variables) |
| `js/stats.js` | OLS regression, t-tests, prediction intervals, confidence intervals, inverse normal |
| `js/optimize.js` | Simplex for the LP relaxation (shadow prices) and the exact integer bake plan |
| `js/decision.js` | Payoff tables: EMV, maximax, maximin, minimax regret, EVPI |
| `js/charts.js` | Small SVG charts |
| `js/sample-data.js` | Generated sample data (do not edit by hand) |
| `sim/simulate.py` | Simulation script for the sample season |
| `data/` | The same sample data as CSV and JSON, plus the true demand parameters |
| `analysis/` | Verification scripts |
| `docs/chat-logs/` | AI chat logs from building the project (see below) |

## AI chat logs

The whole project was built with Claude (claude.ai Projects). The logs are in `docs/chat-logs/`:

| File | What it covers |
|---|---|
| `00-my-initial-idea-and-pain-points.pdf` | My first prompt: the pain points I had as a baker and app ideas for each |
| `01-project-chat.md` | Picking the scope, adding the "decide" half, hosting, sending my real recipes |
| `02-build-thread.md` | Building the site, the simulation and the checks, going live on GitHub Pages, fixing the cached-recipe bug |
| `03-write-up-thread.md` | Writing the pitch and technical explanation and putting the submission together |

## Reproduce the numbers in the write-up

On **1 · Forecast**, set the date to **2026-10-17**, the venue to **Market or event** and the chance of rain to **30%**.
**2 · Bake plan** keeps its default limits (5 oven hours, 3 loaf pans, 6 prep hours, $120). The plan should be
0 banana, 10 chocolate chip banana and 7 pumpkin loaves, $92.67 before the $30 booth fee.
`analysis/verify_models.py` checks the same day.

## Limits

- Sold-out days hide true demand, so the forecasts lean slightly low.
- The model's effects are linear, and a December forecast extrapolates from fall data.
- Leftovers are valued at $0 in the bake plan. The payoff table lets you set a resale value.
- Data lives in one browser. There are no accounts and no sync.
- Not built yet: barcode entry, a cheaper-ingredient finder, an event finder.
