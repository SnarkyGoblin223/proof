/* app.js - pages and interaction. Data: store.js. Math: stats.js, optimize.js, decision.js. */
{
const P = window.Proof, S = P.store;
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v, dec) => { const d = dec ?? (Math.abs(v) < 100 ? 2 : 0); return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };
const plural = u => { u = String(u); return /f$/.test(u) ? u.slice(0, -1) + 'ves' : /(s|sh|ch)$/.test(u) ? u + 'es' : u + 's'; };
const pct = v => (v * 100).toFixed(0) + '%';
const n1 = v => (Math.round(v * 10) / 10).toLocaleString('en-US');
const VENUES = { Farmstand: 'Farmstand', Market: 'Market or event', Direct: 'Pre-orders' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = n => String(n).padStart(2, '0');
const isoLocal = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const niceDate = s => S.parseDate(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

let state = S.load();
const ui = { recipeId: null, salesShown: 50, filt: { venue: '', product: '', month: '' }, modelPid: null, emvPid: null, emvEdit: null, delArm: null };
const persist = () => { if (!S.save(state)) toast('Could not save in this browser; changes last until you reload.'); };
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
const recipe = id => state.recipes.find(r => r.id === id);

/* ---------------- shared: scenario and forecast ---------------- */
function nextSaturday() { const d = new Date(); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)); return isoLocal(d); }
function scenario() {
  if (!state.scenario) state.scenario = { date: nextSaturday(), venue: 'Market', rainPct: 30, fees: { Farmstand: 0, Market: 30, Direct: 0 }, prices: {} };
  const sc = state.scenario;
  state.recipes.forEach(r => { if (sc.prices[r.id] == null) sc.prices[r.id] = r.price; });
  return sc;
}
function limits() { if (!state.limits) state.limits = { oven: 5, pans: 3, prep: 6, budget: 120, off: {} }; if (state.limits.pans == null) state.limits.pans = 3; return state.limits; }
const ovenCap = L => L.oven * 60 * Math.max(1, +L.pans || 1);
const unitsTxt = (n, u) => `${n} ${n === 1 ? u : plural(u)}`;

function forecast(venue, rain, scOverride) {
  const sc = scOverride || scenario(), uc = S.unitCosts(state);
  return state.recipes.map(r => {
    const model = S.fit(state, r.id), price = +sc.prices[r.id] || r.price;
    if (model.error) return { r, model, price, unitCost: uc[r.id], ok: false };
    const pr = P.stats.predict(model, S.xRow(price, venue ?? sc.venue, sc.date, rain ?? sc.rainPct / 100), 0.8);
    return { r, model, price, unitCost: uc[r.id], ok: true, yhat: Math.max(0, pr.yhat), lo: Math.max(0, pr.lo), hi: Math.max(0, pr.hi), sd: pr.sePred };
  });
}
function historyMonths() { return new Set(state.sessions.map(s => +s.date.slice(5, 7))); }
function extrapolationNote(sc) {
  const m = S.parseDate(sc.date).getMonth() + 1;
  return historyMonths().has(m) ? '' : `<p class="warn">Heads up: there are no ${MONTHS[m - 1]} sales in the history, so this forecast leans on the ${S.seasonOf(m) === 'fall' ? 'fall / holiday' : S.seasonOf(m)} coefficient. Treat it as a rough guide.</p>`;
}
function feedBanner() {
  const sc = scenario();
  return `<div class="feed"><div><b>From your forecast:</b> ${esc(niceDate(sc.date))}, ${esc(VENUES[sc.venue])}, ${esc(sc.rainPct)}% chance of rain. <a href="#forecast">Change the forecast</a></div></div>`;
}

/* ---------------- HOME ---------------- */
function renderHome() {
  const first = state.recipes[0], c = first ? S.recipeCost(state, first) : null;
  const rev = state.lines.reduce((s, l) => s + l.price * l.sold, 0);
  const sc = scenario(), fc = forecast(), top = fc.filter(f => f.ok).sort((a, b) => b.yhat * b.price - a.yhat * a.price)[0];
  const plan = runPlan();
  const planTxt = plan ? plan.items.map((it, i) => plan.res.ip.batches[i] ? `${plan.res.ip.batches[i]} × ${it.name.toLowerCase()}` : '').filter(Boolean).join(', ') : '';
  $('#v-home').innerHTML = `
  <div class="band hero"><div>
    <h1>Know what every treat costs, what you'll sell, and what to bake.</h1>
    <p class="lede">Proof is a back-office for small home and farmstand bakers. It costs out your recipes, keeps your sales log, forecasts the next selling day with regression, and turns that forecast into a bake plan.</p>
    <div class="tickets">
      <a class="ticket" href="#recipes"><small>1 · What it costs</small><b>${c ? money(c.unit) : 'n/a'}</b><span>${first ? `per ${esc(first.unit)} to make (${esc(first.name.toLowerCase())}), a ${pct(c.margin)} margin at ${money(first.price)}` : 'add a recipe to start'}</span></a>
      <a class="ticket" href="#dashboard"><small>2 · What I sold</small><b>${money(rev, 0)}</b><span>in sales across ${state.sessions.length} selling days (simulated)</span></a>
      <a class="ticket" href="#forecast"><small>3 · Predict</small><b>${top ? Math.round(top.yhat) + ' ' + esc(plural(top.r.unit)) : 'n/a'}</b><span>${top ? esc(top.r.name.toLowerCase()) : ''} expected at the ${esc(VENUES[sc.venue].toLowerCase())} on ${esc(niceDate(sc.date))}</span></a>
      <a class="ticket" href="#plan"><small>4 · Decide</small><b>${plan ? money(plan.res.ip.profit - plan.fee, 0) : 'n/a'}</b><span>expected profit from the best bake plan: ${esc(planTxt || 'log sales to plan')}</span></a>
    </div>
    <p class="arrowed">Each step feeds the next: costs set the margins, sales train the forecast, and the forecast caps the bake plan.</p>
  </div></div>
  <div class="band"><div class="grid">
    <div class="card"><h3>Why this exists</h3><p>Starting out, I couldn't answer a basic question: what does one loaf of banana bread actually cost me? Ingredient prices change, every recipe is different, and sales are spread across farmstands, events and customers. Spreadsheets got messy fast. Proof keeps all of it in one place and then answers the next questions: how am I doing, what will sell Saturday, and how much should I bake?</p></div>
    <div class="card"><h3>Try it in two minutes</h3><ol><li>Open <a href="#recipes">Recipe costs</a> and change the butter price. Every recipe's cost updates.</li><li>Open <a href="#forecast">Forecast</a> and pick a date, venue and chance of rain.</li><li>Open <a href="#plan">Bake plan</a> to see how many batches to bake with your oven time and budget, and the payoff tables for risky days.</li></ol></div>
  </div>
  <h2>Where TO 301 shows up</h2>
  <div class="scroll"><table class="stack"><thead><tr><th>Stage</th><th>Course concept</th><th>Where in the app</th></tr></thead><tbody>
    <tr><td>Predict</td><td>Multiple regression with dummy variables (M5D3, M6D1)</td><td><a href="#forecast">Forecast</a>: units sold from price, venue, weekend, season and rain</td></tr>
    <tr><td>Predict</td><td>Prediction intervals, R², t-tests on coefficients (M5)</td><td><a href="#forecast">Forecast</a>: 80% range and the coefficient table</td></tr>
    <tr><td>Decide</td><td>Linear and integer programming, shadow prices (M1)</td><td><a href="#plan">Bake plan</a>: batches under oven, prep and budget limits</td></tr>
    <tr><td>Decide</td><td>EMV, maximax, maximin, minimax regret, EVPI (decision analysis)</td><td><a href="#plan">Bake plan</a>: how many to bake and which venue</td></tr>
    <tr><td>Decide</td><td>Normal distribution (M3D4)</td><td>Turning the forecast into slow, typical and busy demand scenarios</td></tr>
    <tr><td>Check</td><td>Confidence intervals and two-sample t-test (M4)</td><td><a href="#dashboard">Dashboard</a>: does a market really beat the farmstand?</td></tr>
  </tbody></table></div></div>`;
}

/* ---------------- RECIPES ---------------- */
function renderRecipes() {
  if (!recipe(ui.recipeId)) ui.recipeId = state.recipes[0]?.id || null;
  const r = recipe(ui.recipeId);
  $('#v-recipes').innerHTML = `
  <div class="band head"><h1>Recipe costs</h1><p class="lede">Enter each ingredient's package size and price once in the pantry. Each recipe lists what one batch uses, and Proof works out the cost of every unit you sell.</p></div>
  <div class="band"><div class="rgrid">
    <div><div class="rlist" id="rlist"></div><p><button class="quiet" id="newRecipe" type="button">+ New recipe</button></p></div>
    <div class="card" id="reditor">${r ? recipeEditor(r) : '<p>No recipes yet. Add one to start.</p>'}</div>
  </div>
  <h2>Pantry</h2><p class="small">Units are grams (g), milliliters (ml) or each. Handy: 1 lb = 454 g, 1 oz = 28.35 g, 1 cup of flour ≈ 125 g, 1 fl oz = 29.6 ml.</p>
  <div class="scroll"><table id="pantry"><thead><tr><th>Ingredient</th><th>Package size</th><th>Unit</th><th>Package price</th><th>Where</th><th class="num">Cost per unit</th><th>Used in</th><th></th></tr></thead><tbody>${pantryRows()}</tbody></table></div>
  <p><button class="quiet" id="addIng" type="button">+ Add ingredient</button></p></div>`;
  renderRecipeList(); if (r) renderRecipeSummary();
}
function renderRecipeList() {
  $('#rlist').innerHTML = state.recipes.map(r => { const c = S.recipeCost(state, r);
    return `<button type="button" data-rid="${esc(r.id)}" class="${r.id === ui.recipeId ? 'on' : ''}">${esc(r.name)}<small>${money(c.unit)} per ${esc(r.unit)} · ${pct(c.margin)} margin</small></button>`; }).join('');
}
function recipeEditor(r) {
  const opts = sel => state.ingredients.map(i => `<option value="${esc(i.id)}" ${i.id === sel ? 'selected' : ''}>${esc(i.name)}</option>`).join('');
  return `<h2 style="margin-top:0">${esc(r.name)}</h2>
  <div class="fields">
    <label>Recipe name<input data-rf="name" value="${esc(r.name)}"></label>
    <label>Sold by the<input data-rf="unit" value="${esc(r.unit)}"></label>
    <label>Units per batch<input data-rf="yield" type="number" min="1" step="1" value="${esc(r.yield)}"></label>
    <label>Price per unit ($)<input data-rf="price" type="number" min="0" step="0.25" value="${esc(r.price)}"></label>
    <label>Oven minutes per batch<input data-rf="oven" type="number" min="0" step="5" value="${esc(r.oven)}"></label>
    <label>Hands-on prep minutes<input data-rf="prep" type="number" min="0" step="5" value="${esc(r.prep)}"></label>
  </div>
  ${r.note ? `<p class="callout small"><b>Recipe card:</b> ${esc(r.note)}</p>` : ''}
  <div class="big" id="rsum"></div>
  <h3>Ingredients in one batch</h3>
  <div class="scroll"><table><thead><tr><th>Ingredient</th><th>Amount</th><th>Unit</th><th class="num">Cost</th><th></th></tr></thead><tbody>
  ${r.items.map((it, k) => { const ing = S.ingById(state, it.ing);
    return `<tr><td><select data-line="${k}" data-lf="ing" aria-label="Ingredient">${opts(it.ing)}</select></td><td><input data-line="${k}" data-lf="qty" type="number" min="0" step="any" value="${esc(it.qty)}" aria-label="Amount" style="max-width:110px"></td><td>${esc(ing ? ing.unit : '')}</td><td class="num" id="lc${k}"></td><td><button class="x" data-delline="${k}" type="button" aria-label="Remove ingredient">✕</button></td></tr>`; }).join('')}
  </tbody></table></div>
  <div class="row" style="margin-top:10px"><button class="quiet" id="addLine" type="button">+ Add ingredient to recipe</button>
  <label style="display:flex;gap:8px;align-items:center">Target margin <input id="tm" type="number" min="1" max="99" value="70" style="width:80px">%</label><span id="tmout"></span>
  <span style="flex:1"></span><button class="x" id="delRecipe" type="button">${ui.delArm === r.id ? 'Click again to delete' : 'Delete recipe'}</button></div>`;
}
function renderRecipeSummary() {
  const r = recipe(ui.recipeId); if (!r) return; const c = S.recipeCost(state, r);
  $('#rsum').innerHTML = `<div><span>Cost per ${esc(r.unit)}</span><b>${money(c.unit)}</b></div><div><span>Cost per batch</span><b>${money(c.batch)}</b></div><div><span>Profit per ${esc(r.unit)}</span><b>${money(c.profitUnit)}</b></div><div><span>Margin at ${money(+r.price)}</span><b>${pct(c.margin)}</b></div>`;
  c.lines.forEach((l, k) => { const td = $('#lc' + k); if (td) td.textContent = money(l.cost); });
  const tm = Math.min(99, Math.max(1, +($('#tm')?.value || 70)));
  $('#tmout').innerHTML = `charge at least <b>${money(c.unit / (1 - tm / 100))}</b>`;
}
function pantryRows() {
  return state.ingredients.map((i, k) => { const used = state.recipes.filter(r => r.items.some(it => it.ing === i.id)).length;
    return `<tr><td><input data-ing="${k}" data-if="name" value="${esc(i.name)}" aria-label="Ingredient name" style="min-width:190px"></td>
    <td><input data-ing="${k}" data-if="size" type="number" min="0" step="any" value="${esc(i.size)}" aria-label="Package size" style="max-width:100px"></td>
    <td><select data-ing="${k}" data-if="unit" aria-label="Unit">${['g', 'ml', 'each'].map(u => `<option ${u === i.unit ? 'selected' : ''}>${u}</option>`).join('')}</select></td>
    <td><input data-ing="${k}" data-if="price" type="number" min="0" step="0.01" value="${esc(i.price)}" aria-label="Package price" style="max-width:100px"></td>
    <td><input data-ing="${k}" data-if="store" value="${esc(i.store)}" aria-label="Where bought" style="min-width:120px"></td>
    <td class="num" id="pu${k}">${money(S.perUnit(i), 4)} / ${esc(i.unit)}</td><td>${used} recipe${used === 1 ? '' : 's'}</td>
    <td>${used ? '' : `<button class="x" data-delingr="${k}" type="button" aria-label="Delete ingredient">✕</button>`}</td></tr>`; }).join('');
}

/* ---------------- SALES ---------------- */
function lineRows() {
  const sess = Object.fromEntries(state.sessions.map(s => [s.id, s]));
  return state.lines.map(l => ({ l, s: sess[l.session], r: recipe(l.product) })).filter(x => x.s)
    .sort((a, b) => b.s.date.localeCompare(a.s.date) || a.l.id.localeCompare(b.l.id));
}
function renderSales() {
  const months = [...new Set(state.sessions.map(s => s.date.slice(0, 7)))].sort().reverse();
  const f = ui.filt;
  $('#v-sales').innerHTML = `
  <div class="band head"><h1>Sales log</h1><p class="lede">Log each selling day once: where you were, the booth fee, the weather, and for each product what you charged, baked and sold. Leftovers and inventory fall out of that.</p></div>
  <div class="band">
  <details class="card" ${state.sessions.length ? '' : 'open'}><summary>+ Log a selling day</summary>
    <div class="fields">
      <label>Date<input id="nsDate" type="date" value="${isoLocal(new Date())}"></label>
      <label>Venue type<select id="nsVenue">${Object.entries(VENUES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>Venue name<input id="nsName" placeholder="e.g. Saturday farmers market"></label>
      <label>Booth fee ($)<input id="nsFee" type="number" min="0" step="1" value="0"></label>
      <label style="display:flex;gap:8px;align-items:center;margin-top:24px"><input id="nsRain" type="checkbox"> It rained</label>
    </div>
    <div class="scroll"><table><thead><tr><th>Product</th><th>Price ($)</th><th>Baked</th><th>Sold</th></tr></thead><tbody>
    ${state.recipes.map(r => `<tr><td>${esc(r.name)}</td><td><input data-ns="${esc(r.id)}" data-k="price" type="number" step="0.25" min="0" value="${esc(r.price)}" style="max-width:100px" aria-label="Price"></td><td><input data-ns="${esc(r.id)}" data-k="baked" type="number" min="0" step="1" placeholder="0" style="max-width:90px" aria-label="Baked"></td><td><input data-ns="${esc(r.id)}" data-k="sold" type="number" min="0" step="1" placeholder="0" style="max-width:90px" aria-label="Sold"></td></tr>`).join('')}
    </tbody></table></div><p class="small">Leave a product blank if you didn't bring it.</p><button id="saveSession" type="button">Save selling day</button>
  </details>
  <div class="row" style="margin:18px 0 8px">
    <label>Venue<select id="fVenue"><option value="">All</option>${Object.entries(VENUES).map(([k, v]) => `<option value="${k}" ${f.venue === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label>Product<select id="fProduct"><option value="">All</option>${state.recipes.map(r => `<option value="${esc(r.id)}" ${f.product === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>
    <label>Month<select id="fMonth"><option value="">All</option>${months.map(m => `<option ${f.month === m ? 'selected' : ''} value="${m}">${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}</option>`).join('')}</select></label>
    <span style="flex:1"></span><button class="quiet" id="dlCsv" type="button">Download CSV</button><button class="quiet" id="cpCsv" type="button">Copy CSV</button>
  </div>
  <div id="salesTable"></div></div>`;
  renderSalesTable();
}
function renderSalesTable() {
  const f = ui.filt;
  const rows = lineRows().filter(x => (!f.venue || x.s.venue === f.venue) && (!f.product || x.l.product === f.product) && (!f.month || x.s.date.startsWith(f.month)));
  const tot = rows.reduce((a, x) => ({ sold: a.sold + x.l.sold, baked: a.baked + x.l.baked, rev: a.rev + x.l.sold * x.l.price }), { sold: 0, baked: 0, rev: 0 });
  $('#salesTable').innerHTML = `<p class="small">${rows.length} rows · ${tot.sold.toLocaleString()} sold of ${tot.baked.toLocaleString()} baked · ${money(tot.rev, 0)} revenue</p>
  <div class="scroll"><table class="stack"><thead><tr><th>Date</th><th>Venue</th><th>Product</th><th class="num">Price</th><th class="num">Baked</th><th class="num">Sold</th><th class="num">Left</th><th class="num">Revenue</th><th></th></tr></thead><tbody>
  ${rows.slice(0, ui.salesShown).map(x => `<tr><td>${esc(niceDate(x.s.date))}${x.s.rain ? ' <span class="tag sim">rain</span>' : ''}</td><td>${esc(x.s.name || VENUES[x.s.venue])}</td><td>${esc(x.r ? x.r.name : x.l.product)}</td><td class="num">${money(+x.l.price)}</td><td class="num">${x.l.baked}</td><td class="num">${x.l.sold}${x.l.sold >= x.l.baked ? ' <span class="tag sim">sold out</span>' : ''}</td><td class="num">${x.l.baked - x.l.sold}</td><td class="num">${money(x.l.sold * x.l.price)}</td><td><button class="x" data-delsale="${esc(x.l.id)}" type="button" aria-label="Delete row">✕</button></td></tr>`).join('')}
  </tbody></table></div>${rows.length > ui.salesShown ? '<p><button class="quiet" id="moreSales" type="button">Show 50 more</button></p>' : ''}`;
}
function csv() {
  const head = 'date,venue_type,venue_name,booth_fee,rain,product,price,baked,sold';
  return [head, ...lineRows().map(x => [x.s.date, x.s.venue, `"${String(x.s.name).replace(/"/g, '""')}"`, x.s.fee, x.s.rain, x.l.product, x.l.price, x.l.baked, x.l.sold].join(','))].join('\n');
}

/* ---------------- DASHBOARD ---------------- */
function aggregates() {
  const uc = S.unitCosts(state), sessions = {};
  state.sessions.forEach(s => (sessions[s.id] = { ...s, rev: 0, cost: 0 }));
  const prod = {}, month = {};
  state.lines.forEach(l => { const s = sessions[l.session]; if (!s) return;
    const rev = l.price * l.sold, cost = (uc[l.product] || 0) * l.baked;
    s.rev += rev; s.cost += cost;
    const p = (prod[l.product] ||= { sold: 0, baked: 0, rev: 0, cost: 0 }); p.sold += l.sold; p.baked += l.baked; p.rev += rev; p.cost += cost; });
  Object.values(sessions).forEach(s => { const k = s.date.slice(0, 7), m = (month[k] ||= { rev: 0, cost: 0, fee: 0 }); m.rev += s.rev; m.cost += s.cost; m.fee += +s.fee || 0; s.profit = s.rev - s.cost - (+s.fee || 0); });
  return { sessions: Object.values(sessions), prod, month };
}
function renderDashboard() {
  const A = aggregates(), ss = A.sessions;
  if (!ss.length) { $('#v-dashboard').innerHTML = '<div class="band head"><h1>Dashboard</h1></div><div class="band"><p>Log a selling day to see your numbers.</p></div>'; return; }
  const rev = ss.reduce((a, s) => a + s.rev, 0), cost = ss.reduce((a, s) => a + s.cost, 0), fees = ss.reduce((a, s) => a + (+s.fee || 0), 0), profit = rev - cost - fees;
  const baked = state.lines.reduce((a, l) => a + l.baked, 0), sold = state.lines.reduce((a, l) => a + l.sold, 0);
  const byV = v => ss.filter(s => s.venue === v);
  const ci = Object.fromEntries(Object.keys(VENUES).map(v => [v, P.stats.meanCI(byV(v).map(s => s.profit))]));
  const test = P.stats.welch(byV('Market').map(s => s.profit), byV('Farmstand').map(s => s.profit));
  const ratio = ci.Market && ci.Farmstand && ci.Farmstand.mean > 0 ? ci.Market.mean / ci.Farmstand.mean : null;
  const months = Object.keys(A.month).sort();
  const mlab = months.map(m => MONTHS[+m.slice(5) - 1]);
  const prodRows = state.recipes.filter(r => A.prod[r.id]).map(r => ({ r, ...A.prod[r.id] })).sort((a, b) => (b.rev - b.cost) - (a.rev - a.cost));
  const worstLeft = prodRows.slice().sort((a, b) => (b.baked - b.sold) / b.baked - (a.baked - a.sold) / a.baked)[0];
  const half = (m) => { const ks = months.filter(k => k.slice(5) <= m); return ks; };
  $('#v-dashboard').innerHTML = `
  <div class="band head"><h1>${money(profit, 0)} profit on ${money(rev, 0)} in sales${ratio ? `, and a market day earns ${ratio.toFixed(1)}× a farmstand day` : ''}</h1>
    <p class="lede">Profit here is sales minus ingredient cost of everything baked (sold or not) minus booth fees. Labor is not counted. Sample season: simulated.</p></div>
  <div class="band">
    <div class="kpis">
      <div class="kpi"><span>Sales</span><b>${money(rev, 0)}</b><span>${ss.length} selling days</span></div>
      <div class="kpi"><span>Profit after ingredients and fees</span><b>${money(profit, 0)}</b><span>${pct(profit / rev)} of sales</span></div>
      <div class="kpi"><span>Ingredients and fees</span><b>${money(cost + fees, 0)}</b><span>${money(fees, 0)} of it booth fees</span></div>
      <div class="kpi"><span>Leftovers</span><b>${pct((baked - sold) / baked)}</b><span>${(baked - sold).toLocaleString()} of ${baked.toLocaleString()} baked went unsold</span></div>
    </div>
    <div class="card"><h3>Sales and profit by month</h3><div class="legend"><span><i style="background:var(--bar)"></i>Sales</span><span><i style="background:var(--bar2)"></i>Profit</span></div><div class="fig" id="monthFig"></div></div>
    <div class="grid" style="margin-top:18px">
      <div class="card"><h3>By product</h3><div class="scroll"><table class="stack"><thead><tr><th>Product</th><th class="num">Sold</th><th class="num">Sales</th><th class="num">Profit</th><th class="num">Leftover</th></tr></thead><tbody>
      ${prodRows.map(p => `<tr><td>${esc(p.r.name)}</td><td class="num">${p.sold.toLocaleString()}</td><td class="num">${money(p.rev, 0)}</td><td class="num">${money(p.rev - p.cost, 0)}</td><td class="num">${pct((p.baked - p.sold) / p.baked)}</td></tr>`).join('')}</tbody></table></div>
      ${worstLeft ? `<p class="small">${esc(worstLeft.r.name)} has the most waste. The bake plan and payoff tables help size those batches.</p>` : ''}</div>
      <div class="card"><h3>By venue: profit per selling day</h3><div class="scroll"><table class="stack"><thead><tr><th>Venue</th><th class="num">Days</th><th class="num">Average</th><th class="num">95% confidence interval</th></tr></thead><tbody>
      ${Object.entries(VENUES).map(([k, v]) => ci[k] ? `<tr><td>${v}</td><td class="num">${ci[k].n}</td><td class="num">${money(ci[k].mean, 0)}</td><td class="num">${money(ci[k].lo, 0)} to ${money(ci[k].hi, 0)}</td></tr>` : '').join('')}</tbody></table></div>
      <p class="small">Interval: mean ± t × s / √n (Module 4). It is the range of plausible values for the <i>average</i> day at that venue, not for any single day.</p></div>
    </div>
    ${test ? `<div class="card" style="margin-top:18px"><h3>Does a market really beat the farmstand?</h3>
      <p>Two-sample t-test (unequal variances) on profit per selling day. H₀: the average profit is the same at markets and the farmstand. H₁: they differ.</p>
      <p class="callout">Market average ${money(test.A.mean, 0)} (n = ${test.A.n}) vs. farmstand ${money(test.B.mean, 0)} (n = ${test.B.n}). Difference ${money(test.diff, 0)}, t = ${test.t.toFixed(2)}, df ≈ ${test.df.toFixed(0)}, p ${test.p < 0.0001 ? '< 0.0001' : '= ' + test.p.toFixed(4)}.</p>
      <p><b>${test.p < 0.05 ? 'Reject H₀ at α = 0.05.' : 'Fail to reject H₀ at α = 0.05.'}</b> ${test.p < 0.05 ? `The gap is too large to be luck. Even after the booth fee, a market day is worth about ${money(test.diff, 0)} more on average. The <a href="#plan">venue payoff table</a> checks whether that still holds on a rainy day.` : 'The data cannot tell the two venues apart yet.'}</p></div>` : ''}
  </div>`;
  P.charts.bars($('#monthFig'), mlab, [
    { name: 'Sales', values: months.map(m => A.month[m].rev), color: 'var(--bar)' },
    { name: 'Profit', values: months.map(m => A.month[m].rev - A.month[m].cost - A.month[m].fee), color: 'var(--bar2)' }], (v, tick) => money(v, 0));
}

/* ---------------- FORECAST ---------------- */
function renderForecast() {
  const sc = scenario();
  if (!recipe(ui.modelPid)) ui.modelPid = state.recipes[0]?.id;
  $('#v-forecast').innerHTML = `
  <div class="band head"><h1>Step 1 · Forecast a selling day</h1><p class="lede">Pick the day, the venue and the chance of rain. A regression trained on your sales log predicts how many of each item you'll sell. Those numbers flow straight into the <a href="#plan">bake plan</a>.</p></div>
  <div class="band">
    <div class="card"><div class="fields">
      <label>Date<input id="scDate" type="date" value="${esc(sc.date)}"></label>
      <label>Venue type<select id="scVenue">${Object.entries(VENUES).map(([k, v]) => `<option value="${k}" ${sc.venue === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>Chance of rain (%)<input id="scRain" type="number" min="0" max="100" step="5" value="${esc(sc.rainPct)}"></label>
      <label>Booth fee if market ($)<input id="scFee" type="number" min="0" step="1" value="${esc(sc.fees.Market)}"></label>
    </div>
    <details><summary>Prices for this day</summary><div class="fields">${state.recipes.map(r => `<label>${esc(r.name)} ($)<input data-scprice="${esc(r.id)}" type="number" step="0.25" min="0" value="${esc(sc.prices[r.id])}"></label>`).join('')}</div></details>
    <div id="fcOut"></div></div>
    <h2>Inside the model</h2>
    <p>One regression per product. Each sales row is one product on one selling day. <label style="display:inline-block;margin-left:8px">Product <select id="modelPid" style="width:auto">${state.recipes.map(r => `<option value="${esc(r.id)}" ${r.id === ui.modelPid ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label></p>
    <div id="modelOut"></div>
  </div>`;
  renderForecastOut(); renderModel();
}
function renderForecastOut() {
  const sc = scenario(), fc = forecast(), fee = sc.fees[sc.venue] || 0;
  const ok = fc.filter(f => f.ok);
  const tRev = ok.reduce((a, f) => a + f.yhat * f.price, 0), tProf = ok.reduce((a, f) => a + f.yhat * (f.price - f.unitCost), 0);
  $('#fcOut').innerHTML = `${extrapolationNote(sc)}
  <div class="scroll"><table class="stack"><thead><tr><th>Product</th><th class="num">Price</th><th class="num">Expected sales</th><th class="num">80% range</th><th class="num">Expected revenue</th><th class="num">Profit if you bake exactly that</th></tr></thead><tbody>
  ${fc.map(f => f.ok ? `<tr><td>${esc(f.r.name)}</td><td class="num">${money(f.price)}</td><td class="num"><b>${n1(f.yhat)}</b> ${esc(plural(f.r.unit))}</td><td class="num">${Math.round(f.lo)} to ${Math.round(f.hi)}</td><td class="num">${money(f.yhat * f.price, 0)}</td><td class="num">${money(f.yhat * (f.price - f.unitCost), 0)}</td></tr>`
    : `<tr><td>${esc(f.r.name)}</td><td colspan="5" class="small">${esc(f.model.error)}</td></tr>`).join('')}
  <tr><td><b>Total</b></td><td></td><td></td><td></td><td class="num"><b>${money(tRev, 0)}</b></td><td class="num"><b>${money(tProf - fee, 0)}</b>${fee ? ` <span class="small">after ${money(fee, 0)} fee</span>` : ''}</td></tr></tbody></table></div>
  <p class="small">The 80% range is a prediction interval: ŷ ± t × s × √(1 + x₀′(X′X)⁻¹x₀). Rain enters as its probability (a ${sc.rainPct}% chance moves the forecast ${sc.rainPct}% of the way to a rainy day), which is the expected value because the model is linear.</p>
  <p><a class="btn" href="#plan" style="display:inline-flex;align-items:center;text-decoration:none">Step 2: turn this into a bake plan →</a></p>`;
}
function renderModel() {
  const r = recipe(ui.modelPid); if (!r) { $('#modelOut').innerHTML = ''; return; }
  const m = S.fit(state, r.id);
  if (m.error) { $('#modelOut').innerHTML = `<p class="card">${esc(m.error)}</p>`; return; }
  const sc = scenario(), c = m.coefs, uc = S.unitCosts(state)[r.id];
  const eq = c.map((k, j) => j === 0 ? n1(k.b) : `${k.b < 0 ? '−' : '+'} ${Math.abs(k.b).toFixed(2)}·${S.FEATURES[j].key}`).join(' ');
  // best price for this selling day: maximize (p - cost)(a + b p) where a = everything except price
  const x0 = S.xRow(0, sc.venue, sc.date, sc.rainPct / 100), a = x0.reduce((s, v, j) => s + v * c[j].b, 0), b = c[1].b;
  const prices = m.rows.map(x => +x.line.price), pmin = Math.min(...prices), pmax = Math.max(...prices);
  const pStar = b < 0 ? (b * uc - a) / (2 * b) : null;
  $('#modelOut').innerHTML = `<div class="grid">
    <div class="card"><h3>${esc(r.name)}: units sold per selling day</h3>
    <p class="formula">units = ${esc(eq)}</p>
    <div class="scroll"><table class="stack"><thead><tr><th>Input</th><th class="num">Coefficient</th><th class="num">Std. error</th><th class="num">t</th><th class="num">p-value</th><th>What it means</th></tr></thead><tbody>
    ${c.map((k, j) => `<tr><td>${esc(k.name)}</td><td class="num">${k.b.toFixed(2)}</td><td class="num">${k.se.toFixed(2)}</td><td class="num">${k.t.toFixed(1)}</td><td class="num">${k.p < 0.001 ? '< 0.001' : k.p.toFixed(3)}${k.p >= 0.05 ? ' <span class="tag sim">not significant</span>' : ''}</td><td class="small">${j === 0 ? esc(S.FEATURES[0].plain) : `${k.b >= 0 ? '+' : '−'}${Math.abs(k.b).toFixed(1)}: ${esc(S.FEATURES[j].plain)}`}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="small">n = ${m.n} rows · R² = ${m.r2.toFixed(3)} · adjusted R² = ${m.adjR2.toFixed(3)} · standard error s = ${m.s.toFixed(2)} units · baseline: a dry spring weekday at the farmstand.</p></div>
    <div class="card"><h3>How well does it fit?</h3><div class="fig" id="scatFig" style="min-height:280px"></div>
    <p class="small">Each dot is one past selling day. Dots near the dashed line were predicted well.</p>
    ${m.soldOut ? `<p class="small"><b>${m.soldOut} of ${m.n} days sold out.</b> On those days true demand may have been higher than sales, so these forecasts lean a little low.</p>` : ''}
    <h3>Pricing hint</h3>
    <p>${b < 0 ? `Each $1 increase costs about ${Math.abs(b).toFixed(1)} ${esc(plural(r.unit))} a day. For the day on the forecast, expected profit (price − ${money(uc)} cost) × units peaks at about <b>${money(pStar)}</b>. ${pStar < pmin || pStar > pmax ? `Your history only covers ${money(pmin)} to ${money(pmax)}, so that is outside what the data has seen. Test it a little at a time.` : `That is inside the ${money(pmin)} to ${money(pmax)} range you've tried.`}` : 'Higher prices did not lower sales in this data, so the model cannot suggest a price yet.'}</p></div></div>`;
  P.charts.scatter($('#scatFig'), m.fitted, m.y);
}

/* ---------------- PLAN ---------------- */
function runPlan() {
  const L = limits(), sc = scenario();
  const items = forecast().filter(f => f.ok && !L.off[f.r.id]).map(f => ({ id: f.r.id, name: f.r.name, unit: f.r.unit, yield: +f.r.yield, oven: +f.r.oven, prep: +f.r.prep, price: f.price, unitCost: f.unitCost, demand: f.yhat, sd: f.sd }));
  if (!items.length) return null;
  return { items, res: P.optimize.bakePlan(items, { ovenMin: ovenCap(L), ovenPerHour: 60 * Math.max(1, +L.pans || 1), prepMin: L.prep * 60, budget: +L.budget }), fee: sc.fees[sc.venue] || 0 };
}
function renderPlan() {
  const L = limits(), fc = forecast();
  if (!recipe(ui.emvPid)) ui.emvPid = fc.find(f => f.ok)?.r.id;
  $('#v-plan').innerHTML = `
  <div class="band head"><h1>Step 2 · Decide what to bake</h1><p class="lede">The forecast sets how many of each item you can expect to sell. Proof then picks whole batches that make the most profit within your oven time, hands-on time and ingredient budget.</p></div>
  <div class="band">${feedBanner()}
    <div class="card"><h3>Your limits for this day</h3><div class="fields">
      <label>Oven hours<input data-lim="oven" type="number" min="0" step="0.5" value="${esc(L.oven)}"></label>
      <label>Loaf pans in the oven at once<input data-lim="pans" type="number" min="1" step="1" value="${esc(L.pans)}"></label>
      <label>Hands-on prep hours<input data-lim="prep" type="number" min="0" step="0.5" value="${esc(L.prep)}"></label>
      <label>Ingredient budget ($)<input data-lim="budget" type="number" min="0" step="5" value="${esc(L.budget)}"></label></div>
      <div class="scroll"><table class="stack"><thead><tr><th>Include</th><th>Product</th><th class="num">Forecast demand</th><th class="num">Per batch</th><th class="num">Oven / prep</th><th class="num">Batch cost</th></tr></thead><tbody>
      ${fc.filter(f => f.ok).map(f => `<tr><td><input type="checkbox" data-off="${esc(f.r.id)}" ${L.off[f.r.id] ? '' : 'checked'} aria-label="Include ${esc(f.r.name)}"></td><td>${esc(f.r.name)}</td><td class="num">${n1(f.yhat)}</td><td class="num">${esc(unitsTxt(+f.r.yield, f.r.unit))}</td><td class="num">${esc(f.r.oven)} / ${esc(f.r.prep)} min</td><td class="num">${money(f.unitCost * f.r.yield)}</td></tr>`).join('')}
      </tbody></table></div></div>
    <div id="planOut"></div>
    <h2>Risky day? How many batches of one item</h2>
    <p>The forecast is a guess with a spread. Split the forecast's normal curve into three equally likely slices (slow, typical, busy day) and compare batch counts the way we did in decision analysis.</p>
    <div class="card" id="emvCard"></div>
    <h2>Which venue, when rain is uncertain</h2>
    <div class="card" id="venueCard"></div>
  </div>`;
  renderPlanOut(); renderEmv(); renderVenue();
}
function renderPlanOut() {
  const pl = runPlan(), L = limits();
  if (!pl) { $('#planOut').innerHTML = '<p class="card">Include at least one product with sales history.</p>'; return; }
  const { items, res, fee } = pl, ip = res.ip, lp = res.lp;
  const meter = (used, cap, label, fmt) => `<div><div class="row" style="justify-content:space-between"><span>${label}</span><span class="num">${fmt(used)} of ${fmt(cap)}</span></div><div class="meter ${used >= cap - 1e-6 ? 'hot' : ''}"><i style="width:${cap ? Math.min(100, used / cap * 100) : 0}%"></i></div></div>`;
  const hrs = m => (m / 60).toFixed(1) + ' h';
  const binding = [ip.use.ovenMin >= ovenCap(L) - 50 && 'oven time', ip.use.prepMin >= L.prep * 60 - 20 && 'prep time', ip.use.spend >= L.budget - 5 && 'budget'].filter(Boolean);
  const notBaked = items.filter((_, i) => !ip.batches[i]).map(i => i.name.toLowerCase());
  const rows = items.map((it, i) => ({ it, b: ip.batches[i], baked: ip.baked[i], sold: ip.sold[i], profit: it.price * ip.sold[i] - it.unitCost * ip.baked[i] }));
  const sh = lp.shadow || {};
  const v = (k, i) => `${k}${i + 1}`;
  const formula = `Decision variables: b = batches (whole numbers), s = units sold\n` +
    `Max z = ${items.map((it, i) => `${it.price.toFixed(2)}·${v('s', i)} − ${(it.unitCost * it.yield).toFixed(2)}·${v('b', i)}`).join(' + ').replace(/\+ −/g, '−')}\n` +
    `s.t.\n` + items.map((it, i) => `  ${v('s', i)} ≤ ${it.yield}·${v('b', i)}        (${it.name}: can't sell more than you bake)\n  ${v('s', i)} ≤ ${it.demand.toFixed(1)}        (forecast demand)`).join('\n') +
    `\n  ${items.map((it, i) => `${it.oven}·${v('b', i)}`).join(' + ')} ≤ ${ovenCap(L)}   (pan-minutes: ${L.oven} oven hours × 60 × ${L.pans} pans)` +
    `\n  ${items.map((it, i) => `${it.prep}·${v('b', i)}`).join(' + ')} ≤ ${L.prep * 60}   (prep minutes)` +
    `\n  ${items.map((it, i) => `${(it.unitCost * it.yield).toFixed(2)}·${v('b', i)}`).join(' + ')} ≤ ${L.budget}   (ingredient $)` +
    `\n  b ≥ 0 and integer, s ≥ 0\n\n` + items.map((it, i) => `${v('b', i)}, ${v('s', i)} = ${it.name}`).join('\n');
  $('#planOut').innerHTML = `
  <div class="kpis" style="margin-top:18px">
    <div class="kpi"><span>Expected profit${fee ? ' after ' + money(fee, 0) + ' fee' : ''}</span><b>${money(ip.profit - fee)}</b></div>
    <div class="kpi"><span>Batches to bake</span><b>${ip.batches.reduce((a, v) => a + v, 0)}</b><span>${rows.filter(r => r.b).map(r => `${r.b} ${esc(r.it.name.toLowerCase())}`).join(', ')}</span></div>
    <div class="kpi"><span>Ingredient spend</span><b>${money(ip.use.spend, 0)}</b><span>of ${money(+L.budget, 0)} budget</span></div>
  </div>
  <div class="grid">
    <div class="card"><h3>The plan</h3><div class="scroll"><table class="stack"><thead><tr><th>Product</th><th class="num">Batches</th><th class="num">Bake</th><th class="num">Expect to sell</th><th class="num">Leftover</th><th class="num">Profit</th></tr></thead><tbody>
    ${rows.map(r => `<tr class="${r.b ? 'pick' : ''}"><td>${esc(r.it.name)}</td><td class="num"><b>${r.b}</b></td><td class="num">${r.baked}</td><td class="num">${n1(r.sold)}</td><td class="num">${n1(r.baked - r.sold)}</td><td class="num">${money(r.profit, 0)}</td></tr>`).join('')}</tbody></table></div>
    <p class="small">Checked ${ip.checked.toLocaleString()} whole-batch plans that fit the limits; this one makes the most.</p>
    ${notBaked.length ? `<p class="small">Not baking ${esc(notBaked.join(', '))}: the same oven and prep time earns more elsewhere.</p>` : ''}</div>
    <div class="card"><h3>What's holding you back</h3>
      ${meter(ip.use.ovenMin / Math.max(1, +L.pans || 1), L.oven * 60, 'Oven time', hrs)}${meter(ip.use.prepMin, L.prep * 60, 'Prep time', hrs)}${meter(ip.use.spend, +L.budget, 'Ingredient budget', v => money(v, 0))}
      <p style="margin-top:12px">${binding.length ? `<b>${esc(binding.join(' and '))}</b> ${binding.length > 1 ? 'are' : 'is'} the tight limit${binding.length > 1 ? 's' : ''}.` : 'No limit is tight: demand is what stops you, so baking more would just add leftovers.'}</p>
      <table><thead><tr><th>One more…</th><th class="num">Shadow price (LP)</th><th class="num">Whole batches</th></tr></thead><tbody>
      <tr><td>hour of oven</td><td class="num">${money(sh.ovenHour || 0)}</td><td class="num">${money(res.bump.oven)}</td></tr>
      <tr><td>hour of prep</td><td class="num">${money(sh.prepHour || 0)}</td><td class="num">${money(res.bump.prep)}</td></tr>
      <tr><td>$10 of budget</td><td class="num">${money((sh.budgetDollar || 0) * 10)}</td><td class="num">${money(res.bump.budget)}</td></tr></tbody></table>
      <p class="small">The shadow price comes from the LP relaxation (fractional batches allowed), like Solver's sensitivity report. "Whole batches" re-solves the integer plan with the extra hour or dollars, which is what you'd really gain. Batches come in chunks, so the two can differ.</p></div>
  </div>
  <details class="card"><summary>See the model (integer program) and the LP relaxation</summary>
    <div class="formula">${esc(formula)}</div>
    <p>LP relaxation (fractional batches allowed): profit ${money(lp.profit - fee)} with batches ${lp.batches.map((b, i) => `${esc(items[i].name.toLowerCase())} ${b.toFixed(2)}`).join(', ')}. The integer plan gives up ${money(lp.profit - ip.profit)} because you can't bake 0.4 of a batch. That is the same LP-versus-integer gap as in the Eastborne Realty example.</p>
  </details>`;
}
function emvStates(f) {
  if (ui.emvEdit && ui.emvEdit.pid === f.r.id) return ui.emvEdit.states;
  return P.decision.demandScenarios(f.yhat, f.sd);
}
function renderEmv() {
  const fc = forecast().filter(f => f.ok), f = fc.find(x => x.r.id === ui.emvPid) || fc[0];
  if (!f) { $('#emvCard').innerHTML = '<p>Log some sales first.</p>'; return; }
  const states = emvStates(f), salv = +(ui.salvage ?? 0) / 100, Y = +f.r.yield;
  const dmin = Math.min(...states.map(s => s.demand)), dmax = Math.max(...states.map(s => s.demand));
  const loB = Math.max(0, Math.floor(dmin / Y) - 1), hiB = Math.ceil(dmax / Y) + 1, step = Math.max(1, Math.ceil((hiB - loB) / 9));
  const alts = []; for (let b = loB; b <= hiB; b += step) alts.push(b);
  const pay = (b, s) => { const baked = b * Y, sold = Math.min(baked, s.demand); return f.price * sold + salv * f.price * (baked - sold) - f.unitCost * baked; };
  const A = P.decision.analyze(alts, states, pay), pk = A.pick;
  const tag = i => [pk.emv === i && 'EMV', pk.maximax === i && 'maximax', pk.maximin === i && 'maximin', pk.minimaxRegret === i && 'minimax regret'].filter(Boolean).map(t => `<span class="tag ok">${t}</span>`).join(' ');
  const bl = b => Y === 1 ? unitsTxt(b, f.r.unit) : `${b} batch${b === 1 ? '' : 'es'} (${b * Y})`;
  $('#emvCard').innerHTML = `<div class="fields">
    <label>Product<select id="emvPid">${fc.map(x => `<option value="${esc(x.r.id)}" ${x.r.id === f.r.id ? 'selected' : ''}>${esc(x.r.name)}</option>`).join('')}</select></label>
    <label>Leftovers resell at (% of price)<input id="salv" type="number" min="0" max="100" step="5" value="${esc(ui.salvage ?? 0)}"></label></div>
    <p class="small">Forecast ${n1(f.yhat)} ± ${n1(f.sd)} ${esc(plural(f.r.unit))} (mean ± prediction std. error). The demand and probabilities below are filled in from it. You can type over them.</p>
    <div class="scroll"><table><thead><tr><th>Bake</th>${states.map((s, j) => `<th class="num">${esc(s.name)}<br><input data-st="${j}" data-sk="demand" type="number" min="0" value="${s.demand}" aria-label="${esc(s.name)} demand" style="max-width:80px"> sold<br>p <input data-st="${j}" data-sk="p" type="number" min="0" max="1" step="0.05" value="${(+s.p).toFixed(2)}" aria-label="${esc(s.name)} probability" style="max-width:80px"></th>`).join('')}<th class="num">EMV</th><th class="num">Worst</th><th class="num">Best</th><th class="num">Max regret</th><th></th></tr></thead><tbody>
    ${A.rows.map((r, i) => `<tr class="${pk.emv === i ? 'pick' : ''}"><td>${bl(r.alt)}</td>${r.payoffs.map(v => `<td class="num">${money(v, 0)}</td>`).join('')}<td class="num"><b>${money(r.emv, 0)}</b></td><td class="num">${money(r.worst, 0)}</td><td class="num">${money(r.best, 0)}</td><td class="num">${money(r.maxRegret, 0)}</td><td>${tag(i)}</td></tr>`).join('')}</tbody></table></div>
    ${Math.abs(states.reduce((a, s) => a + +s.p, 0) - 1) > 0.01 ? '<p class="warn">The probabilities should add up to 1.</p>' : ''}
    <p class="callout"><b>EMV says bake ${bl(alts[pk.emv])}</b> for an expected ${money(A.rows[pk.emv].emv, 0)}. A cautious baker (maximin) bakes ${bl(alts[pk.maximin])}; an optimist (maximax) bakes ${bl(alts[pk.maximax])}; minimax regret says ${bl(alts[pk.minimaxRegret])}. EVPI = ${money(A.evpi, 2)}: even a perfect demand forecast for this item on this day is worth at most that much.</p>
    <p class="small">Payoff = price × units sold + resale value of leftovers − ingredient cost of everything baked. ${ui.emvEdit ? '<button class="x" id="emvReset" type="button">Reset to forecast</button>' : ''}</p>`;
}
function renderVenue() {
  const sc = scenario(), p = sc.rainPct / 100, alts = Object.keys(VENUES);
  const states = [{ name: 'Rain', p, rain: 1 }, { name: 'No rain', p: 1 - p, rain: 0 }];
  const cache = {};
  const pay = (v, s) => { const k = v + s.rain; if (cache[k] == null) cache[k] = forecast(v, s.rain).filter(f => f.ok).reduce((a, f) => a + f.yhat * (f.price - f.unitCost), 0) - (sc.fees[v] || 0); return cache[k]; };
  const A = P.decision.analyze(alts, states, pay), pk = A.pick;
  const tag = i => [pk.emv === i && 'EMV', pk.maximax === i && 'maximax', pk.maximin === i && 'maximin', pk.minimaxRegret === i && 'minimax regret'].filter(Boolean).map(t => `<span class="tag ok">${t}</span>`).join(' ');
  $('#venueCard').innerHTML = `<p>For ${esc(niceDate(sc.date))} with a ${sc.rainPct}% chance of rain. Each payoff is the forecast profit across all items at that venue, in that weather, minus the booth fee (market ${money(sc.fees.Market, 0)}). It assumes you bake about what you expect to sell.</p>
  <div class="scroll"><table class="stack"><thead><tr><th>Venue</th>${states.map(s => `<th class="num">${s.name} (p = ${s.p.toFixed(2)})</th>`).join('')}<th class="num">EMV</th><th class="num">Max regret</th><th></th></tr></thead><tbody>
  ${A.rows.map((r, i) => `<tr class="${pk.emv === i ? 'pick' : ''}"><td>${VENUES[r.alt]}</td>${r.payoffs.map(v => `<td class="num">${money(v, 0)}</td>`).join('')}<td class="num"><b>${money(r.emv, 0)}</b></td><td class="num">${money(r.maxRegret, 0)}</td><td>${tag(i)}</td></tr>`).join('')}</tbody></table></div>
  <p class="callout"><b>Go with ${VENUES[alts[pk.emv]].toLowerCase()}</b> (EMV ${money(A.rows[pk.emv].emv, 0)}). ${pk.emv === pk.maximin ? 'It is also the safest choice if it rains.' : `If you want to be safe in bad weather, maximin picks ${VENUES[alts[pk.maximin]].toLowerCase()}.`} The rain effect comes straight from the regression's rain coefficients, so this is the forecast feeding the decision.</p>`;
}

/* ---------------- router and events ---------------- */
const VIEWS = { home: renderHome, recipes: renderRecipes, sales: renderSales, dashboard: renderDashboard, forecast: renderForecast, plan: renderPlan, about: () => {} };
function route() {
  const v = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'home';
  document.querySelectorAll('.view').forEach(el => el.classList.toggle('on', el.id === 'v-' + v));
  document.querySelectorAll('.top nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + v));
  VIEWS[v](); window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (d.rf) { const r = recipe(ui.recipeId); r[d.rf] = ['yield', 'price', 'oven', 'prep'].includes(d.rf) ? +t.value : t.value; persist(); renderRecipeSummary(); renderRecipeList(); }
  else if (d.lf === 'qty') { recipe(ui.recipeId).items[+d.line].qty = +t.value; persist(); renderRecipeSummary(); renderRecipeList(); }
  else if (t.id === 'tm') renderRecipeSummary();
  else if (d.if && d.if !== 'unit') { const i = state.ingredients[+d.ing]; i[d.if] = ['size', 'price'].includes(d.if) ? +t.value : t.value; persist();
    $('#pu' + d.ing).textContent = `${money(S.perUnit(i), 4)} / ${i.unit}`; renderRecipeList(); renderRecipeSummary(); }
  else if (['scRain', 'scFee'].includes(t.id) || d.scprice) { const sc = scenario();
    if (t.id === 'scRain') sc.rainPct = Math.min(100, Math.max(0, +t.value)); else if (t.id === 'scFee') sc.fees.Market = +t.value; else sc.prices[d.scprice] = +t.value;
    persist(); renderForecastOut(); renderModel(); }
  else if (d.lim) { limits()[d.lim] = Math.max(0, +t.value); persist(); renderPlanOut(); }
  else if (t.id === 'salv') { ui.salvage = Math.min(100, Math.max(0, +t.value)); renderEmv(); }
  else if (d.st) { const f = forecast().find(x => x.r.id === ui.emvPid);
    if (!ui.emvEdit || ui.emvEdit.pid !== ui.emvPid) ui.emvEdit = { pid: ui.emvPid, states: emvStates(f).map(s => ({ ...s })) };
    ui.emvEdit.states[+d.st][d.sk] = +t.value; const el = t; renderEmvKeepFocus(el); }
});
function renderEmvKeepFocus(el) { const sel = `[data-st="${el.dataset.st}"][data-sk="${el.dataset.sk}"]`, pos = el.value.length; renderEmv(); const n = $(sel); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* number inputs */ } } }
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.lf === 'ing') { recipe(ui.recipeId).items[+d.line].ing = t.value; persist(); renderRecipes(); }
  else if (d.if === 'unit') { state.ingredients[+d.ing].unit = t.value; persist(); renderRecipes(); }
  else if (['fVenue', 'fProduct', 'fMonth'].includes(t.id)) { ui.filt = { venue: $('#fVenue').value, product: $('#fProduct').value, month: $('#fMonth').value }; ui.salesShown = 50; renderSalesTable(); }
  else if (t.id === 'scDate' && t.value) { scenario().date = t.value; persist(); renderForecastOut(); renderModel(); }
  else if (t.id === 'scVenue') { scenario().venue = t.value; persist(); renderForecastOut(); renderModel(); }
  else if (t.id === 'modelPid') { ui.modelPid = t.value; renderModel(); }
  else if (d.off) { limits().off[d.off] = !t.checked; persist(); renderPlanOut(); }
  else if (t.id === 'emvPid') { ui.emvPid = t.value; ui.emvEdit = null; renderEmv(); }
});
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
  if (d.rid) { ui.recipeId = d.rid; ui.delArm = null; renderRecipes(); }
  else if (t.id === 'newRecipe') { const id = 'r' + Date.now().toString(36); state.recipes.push({ id, name: 'New recipe', unit: 'item', yield: 12, oven: 20, prep: 20, price: 3, items: [] }); ui.recipeId = id; persist(); renderRecipes(); }
  else if (t.id === 'addLine') { recipe(ui.recipeId).items.push({ ing: state.ingredients[0].id, qty: 0 }); persist(); renderRecipes(); }
  else if (d.delline) { recipe(ui.recipeId).items.splice(+d.delline, 1); persist(); renderRecipes(); }
  else if (t.id === 'delRecipe') {
    if (ui.delArm !== ui.recipeId) { ui.delArm = ui.recipeId; t.textContent = 'Click again to delete'; return; }
    const id = ui.recipeId; state.recipes = state.recipes.filter(r => r.id !== id); state.lines = state.lines.filter(l => l.product !== id); ui.delArm = null; persist(); renderRecipes(); toast('Recipe and its sales rows deleted.'); }
  else if (t.id === 'addIng') { state.ingredients.push({ id: 'i' + Date.now().toString(36), name: 'New ingredient', size: 1000, unit: 'g', price: 0, store: '' }); persist(); renderRecipes(); }
  else if (d.delingr) { state.ingredients.splice(+d.delingr, 1); persist(); renderRecipes(); }
  else if (t.id === 'saveSession') {
    const date = $('#nsDate').value; if (!date) { toast('Pick a date first.'); return; }
    const venue = $('#nsVenue').value, id = 'S' + Date.now().toString(36);
    const lines = state.recipes.map(r => { const g = k => $(`[data-ns="${r.id}"][data-k="${k}"]`).value;
      const baked = Math.max(0, Math.round(+g('baked') || 0)), sold = Math.max(0, Math.round(+g('sold') || 0));
      return (baked || sold) ? { id: 'L' + Date.now().toString(36) + r.id, session: id, product: r.id, price: +g('price') || r.price, baked: Math.max(baked, sold), sold } : null; }).filter(Boolean);
    if (!lines.length) { toast('Enter what you baked or sold for at least one product.'); return; }
    state.sessions.push({ id, date, venue, name: $('#nsName').value.trim() || VENUES[venue], fee: +$('#nsFee').value || 0, rain: $('#nsRain').checked ? 1 : 0 });
    state.lines.push(...lines); persist(); toast('Selling day saved. The forecast now includes it.'); renderSales(); }
  else if (d.delsale) { const l = state.lines.find(x => x.id === d.delsale); state.lines = state.lines.filter(x => x.id !== d.delsale);
    if (l && !state.lines.some(x => x.session === l.session)) state.sessions = state.sessions.filter(s => s.id !== l.session); persist(); renderSalesTable(); }
  else if (t.id === 'moreSales') { ui.salesShown += 50; renderSalesTable(); }
  else if (t.id === 'dlCsv') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv()], { type: 'text/csv' })); a.download = 'proof-sales.csv'; document.body.appendChild(a); a.click(); a.remove(); }
  else if (t.id === 'cpCsv') { navigator.clipboard.writeText(csv()).then(() => toast('Sales copied as CSV.'), () => toast('Copy was blocked by the browser.')); }
  else if (t.id === 'emvReset') { ui.emvEdit = null; renderEmv(); }
  else if (t.id === 'resetBtn') {
    if (!t.dataset.armed) { t.dataset.armed = '1'; t.textContent = 'Click again to erase your edits'; setTimeout(() => { delete t.dataset.armed; t.textContent = 'Reset sample data'; }, 4000); return; }
    delete t.dataset.armed; t.textContent = 'Reset sample data'; state = S.fresh(); persist(); Object.assign(ui, { recipeId: null, emvEdit: null }); route(); toast('Sample data restored.'); }
});
route();
}
