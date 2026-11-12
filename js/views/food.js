// Food tab: daily diary, food search (offline list + Open Food Facts), barcode scan,
// saved meals, quick add and "fill the gap" suggestions.

import { $, esc, icon, uid, todayStr, addDays, relDate, num, fmt, thousands } from '../util.js';
import { all, get, put, del, day, setDay } from '../store.js';
import { MEALS, portion, foodTotals, mealForHour, fillGap, stepsKcal, calcProfile } from '../logic.js';
import { BUILTIN_FOODS } from '../fooddata.js';
import { on, nav, toast, openSheet, closeSheet, confirmSheet, fields, settings, ring, bar, dateNav, empty } from '../ui.js';

let foodDate = todayStr();
export const setFoodDate = (d) => { foodDate = d; };
const MACRO = { p: 'var(--m-protein)', c: 'var(--m-carbs)', f: 'var(--m-fat)' };
const mealName = (id) => MEALS.find((m) => m.id === id)?.name || 'Snacks';
const entriesFor = (date) => all('food').filter((e) => e.date === date).sort((a, b) => (a.t || 0) - (b.t || 0));

// ---------- diary ----------
export function foodView(dateArg) {
  if (dateArg && /^\d{4}-\d\d-\d\d$/.test(dateArg)) foodDate = dateArg;
  const s = settings(), g = s.goals;
  const entries = entriesFor(foodDate);
  const tot = foodTotals(entries);
  const left = g.kcal - tot.kcal;
  const d = day(foodDate);
  const cardio = all('cardio').filter((c) => c.date === foodDate).reduce((a, c) => a + (c.kcal || 0), 0);
  const burned = Math.round(stepsKcal(d.steps || 0, calcProfile(s)) + cardio);
  const water = d.water || 0;

  const meals = MEALS.map((m) => {
    const list = entries.filter((e) => e.meal === m.id);
    const sub = foodTotals(list);
    return `<section class="card meal">
      <div class="card-head">
        <h3>${esc(m.name)}</h3>
        <span class="muted small">${list.length ? `${Math.round(sub.kcal)} kcal · ${Math.round(sub.p)} g protein` : ''}</span>
        ${list.length > 1 ? `<button class="icon-btn sm" data-act="meal-menu" data-meal="${m.id}" aria-label="${esc(m.name)} options">${icon('more')}</button>` : ''}
      </div>
      ${list.map(entryRow).join('')}
      <a class="btn small ghost add-food" href="#/food-add/${foodDate}/${m.id}">${icon('plus')} Add food</a>
    </section>`;
  }).join('');

  return {
    title: 'Food', tab: 'food',
    html: `${dateNav(foodDate, relDate(foodDate), 'food-day')}
      <section class="card food-sum">
        ${ring(g.kcal ? tot.kcal / g.kcal : 0, {
    size: 132, stroke: 11, overWarn: true,
    inner: `<span class="ring-big">${thousands(Math.abs(left))}</span><span class="muted small">kcal ${left >= 0 ? 'left' : 'over'}</span>`,
  })}
        <div class="food-bars">
          <div class="muted small kcal-line"><b>${thousands(tot.kcal)}</b> eaten · goal ${thousands(g.kcal)}${burned ? ` · ~${thousands(burned)} burned moving` : ''}</div>
          ${bar('Protein', tot.p, g.protein, MACRO.p)}
          ${bar('Carbs', tot.c, g.carbs, MACRO.c)}
          ${bar('Fat', tot.f, g.fat, MACRO.f)}
        </div>
      </section>
      ${gapCard(tot, g)}
      ${meals}
      <section class="card water">
        <div class="card-head"><h3>${icon('drop')} Water</h3><span class="muted small">${water} / ${g.water} glasses</span></div>
        <div class="water-row">
          <button class="icon-btn" data-act="water" data-d="-1" aria-label="Remove a glass">${icon('minus')}</button>
          <div class="glasses">${Array.from({ length: Math.max(g.water, water) }, (_, i) => `<i class="${i < water ? 'full' : ''}"></i>`).join('')}</div>
          <button class="icon-btn" data-act="water" data-d="1" aria-label="Add a glass">${icon('plus')}</button>
        </div>
      </section>
      ${!entries.length && entriesFor(addDays(foodDate, -1)).length ? `<button class="btn block" data-act="food-copy-day">${icon('copy')} Copy everything from the day before</button>` : ''}
      <p class="muted small center">Calorie goal ${thousands(g.kcal)} kcal · <a href="#/settings">change targets</a></p>`,
  };
}

function entryRow(e) {
  const amount = e.grams ? `${fmt(e.grams)} g` : (e.note || 'quick add');
  return `<button class="entry" data-act="entry-edit" data-id="${e.id}">
    <span class="entry-txt"><b>${esc(e.name)}</b><span class="muted small">${esc(e.brand ? e.brand + ' · ' : '')}${esc(amount)}</span></span>
    <span class="entry-num"><b>${Math.round(e.kcal)}</b><span class="muted small">P ${fmt(e.p)} · C ${fmt(e.c)} · F ${fmt(e.f)}</span></span>
  </button>`;
}

function gapCard(tot, g) {
  if (foodDate !== todayStr()) return '';
  const remaining = { kcal: g.kcal - tot.kcal, p: g.protein - tot.p };
  if (tot.kcal === 0 || remaining.kcal < 80) return '';
  const picks = fillGap(remaining, candidateFoods());
  if (!picks.length) return '';
  const needP = remaining.p >= 12;
  return `<section class="card gap">
    <div class="card-head"><h3>${icon('bolt')} Fill the gap</h3></div>
    <p class="small">${needP
    ? `You still need <b>${Math.round(remaining.p)} g protein</b> with <b>${thousands(remaining.kcal)} kcal</b> left. These fit:`
    : `Protein is on target. <b>${thousands(remaining.kcal)} kcal</b> left — easy options:`}</p>
    ${picks.map((p) => `<div class="gap-row">
      <span class="entry-txt"><b>${esc(p.food.name)}</b><span class="muted small">${fmt(p.grams)} g · ${p.kcal} kcal · ${fmt(p.p)} g protein</span></span>
      <button class="btn small" data-act="gap-add" data-id="${esc(p.food.id)}" data-g="${p.grams}">${icon('plus')} Add</button>
    </div>`).join('')}
  </section>`;
}

/** Library foods (things you actually eat) first, then the built-in list. */
function candidateFoods() {
  const lib = all('lib').sort((a, b) => (b.uses || 0) - (a.uses || 0));
  const seen = new Set(lib.map((f) => f.id));
  return [...lib, ...BUILTIN_FOODS.filter((f) => !seen.has(f.id))];
}
const findFood = (id) => get('lib', id) || BUILTIN_FOODS.find((f) => f.id === id) || online.get(id);

on('food-day', (d) => { foodDate = addDays(foodDate, +d.d); nav.refresh(true); });
on('food-day-pick', (d, el) => { if (el.value) { foodDate = el.value; nav.refresh(true); } });
on('water', (d) => {
  const cur = day(foodDate).water || 0;
  setDay(foodDate, { water: Math.max(0, cur + +d.d) });
  nav.refresh();
});

function addEntry(food, grams, meal, date = foodDate) {
  const pt = portion(food.per100, grams);
  put('food', {
    id: uid(), date, meal, foodId: food.id, name: food.name, brand: food.brand || '',
    grams, per100: food.per100, ...pt, t: Date.now(),
  });
  // remember it for "recent" and smarter suggestions
  const prev = get('lib', food.id);
  put('lib', {
    id: food.id, name: food.name, brand: food.brand || '', cat: food.cat, per100: food.per100,
    serving: food.serving || null, src: food.src || 'custom', barcode: food.barcode || null,
    uses: (prev?.uses || 0) + 1, lastUsed: Date.now(), lastGrams: grams,
  });
}

on('gap-add', (d) => {
  const food = findFood(d.id);
  if (!food) return;
  addEntry(food, +d.g, mealForHour(new Date().getHours()), todayStr());
  toast(`${food.name} added`);
  nav.refresh();
});

on('food-copy-day', () => {
  const src = entriesFor(addDays(foodDate, -1));
  src.forEach((e, i) => put('food', { ...e, id: uid(), date: foodDate, t: Date.now() + i }));
  toast(`${src.length} items copied`);
  nav.refresh();
});

on('entry-edit', (d) => {
  const e = get('food', d.id);
  if (!e) return;
  const mealSel = `<label>Meal<select name="meal">${MEALS.map((m) => `<option value="${m.id}" ${m.id === e.meal ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>`;
  const body = e.grams
    ? `<label>Amount (g)<input type="number" inputmode="decimal" step="any" min="0" name="grams" value="${e.grams}" data-autofocus data-input="entry-preview"></label>
       <div class="macro-preview" id="entry-prev">${previewHtml(e)}</div>`
    : `<div class="grid2">
        <label>Calories<input type="number" inputmode="numeric" name="kcal" value="${e.kcal}"></label>
        <label>Protein (g)<input type="number" inputmode="decimal" step="any" name="p" value="${e.p}"></label>
        <label>Carbs (g)<input type="number" inputmode="decimal" step="any" name="c" value="${e.c}"></label>
        <label>Fat (g)<input type="number" inputmode="decimal" step="any" name="f" value="${e.f}"></label>
      </div>`;
  openSheet(`<form class="form" data-submit="entry-save" data-id="${e.id}">
    ${body}${mealSel}
    <div class="btn-row">
      <button type="button" class="btn danger" data-act="entry-del" data-id="${e.id}">${icon('trash')} Delete</button>
      <button class="btn primary">Save</button>
    </div>
  </form>`, { title: e.name });
});
const previewHtml = (x) => `<span><b>${Math.round(x.kcal)}</b> kcal</span><span><i style="background:${MACRO.p}"></i>P <b>${fmt(x.p, 1)}</b></span><span><i style="background:${MACRO.c}"></i>C <b>${fmt(x.c, 1)}</b></span><span><i style="background:${MACRO.f}"></i>F <b>${fmt(x.f, 1)}</b></span>`;
on('entry-preview', (d, el) => {
  const e = get('food', el.closest('form').dataset.id);
  $('#entry-prev').innerHTML = previewHtml(portion(e.per100, num(el.value) || 0));
});
on('entry-save', async (d, form) => {
  const e = get('food', d.id), f = fields(form);
  if (e.grams) {
    const grams = num(f.grams);
    if (!grams || grams <= 0) return toast('Enter an amount');
    Object.assign(e, { grams }, portion(e.per100, grams));
  } else {
    Object.assign(e, { kcal: num(f.kcal) || 0, p: num(f.p) || 0, c: num(f.c) || 0, f: num(f.f) || 0 });
  }
  e.meal = f.meal;
  put('food', e);
  await closeSheet();
  nav.refresh();
});
on('entry-del', async (d) => {
  del('food', d.id);
  await closeSheet();
  nav.refresh();
});

on('meal-menu', (d) => {
  openSheet(`<form class="form" data-submit="meal-save" data-meal="${d.meal}">
    <p class="muted small">Save everything in ${esc(mealName(d.meal))} as a reusable meal you can add with one tap.</p>
    <label>Meal name<input name="name" required maxlength="40" placeholder="e.g. Chicken &amp; rice bowl" data-autofocus></label>
    <button class="btn primary block">${icon('star')} Save meal</button>
  </form>`, { title: `${mealName(d.meal)}` });
});
on('meal-save', async (d, form) => {
  const name = fields(form).name.trim();
  if (!name) return;
  const items = entriesFor(foodDate).filter((e) => e.meal === d.meal).map((e) => ({
    foodId: e.foodId, name: e.name, brand: e.brand, grams: e.grams, per100: e.per100, kcal: e.kcal, p: e.p, c: e.c, f: e.f, note: e.note,
  }));
  put('meals', { id: uid(), name, items });
  await closeSheet();
  toast(`“${name}” saved — find it under Add food`);
});

// ---------- add food ----------
let addCtx = { date: todayStr(), meal: 'snack' };
const online = new Map(); // foods fetched this session, by id
let lastQuery = '';

export function foodAddView(date, meal) {
  addCtx = { date: /^\d{4}-\d\d-\d\d$/.test(date || '') ? date : todayStr(), meal: MEALS.some((m) => m.id === meal) ? meal : 'snack' };
  foodDate = addCtx.date;
  return {
    title: `Add to ${mealName(addCtx.meal)}`, tab: 'food', back: '#/food',
    html: `<div class="btn-grid three">
        <button class="btn" data-act="scan-open">${icon('barcode')} Scan barcode</button>
        <button class="btn" data-act="quick-open">${icon('bolt')} Quick add</button>
        <button class="btn" data-act="newfood-open">${icon('plus')} New food</button>
      </div>
      <form class="search-box" data-submit="food-online">${icon('search')}<input type="search" id="food-q" placeholder="Search food (e.g. chicken, oats, yogurt)" data-input="food-search" autocomplete="off" value="${esc(lastQuery)}" enterkeyhint="search"></form>
      <div id="food-results">${resultsHtml(lastQuery)}</div>`,
  };
}

const foodRow = (f) => {
  const s = f.serving?.g ? `${f.serving.label || 'serving'} (${fmt(f.serving.g)} g): ${Math.round(f.per100.kcal * f.serving.g / 100)} kcal` : `per 100 g: ${Math.round(f.per100.kcal)} kcal`;
  return `<button class="entry" data-act="food-pick" data-id="${esc(f.id)}">
    <span class="entry-txt"><b>${esc(f.name)}</b><span class="muted small">${esc(f.brand ? f.brand + ' · ' : '')}${esc(s)}</span></span>
    <span class="entry-num"><b>${fmt(f.per100.p)} g</b><span class="muted small">protein /100 g</span></span>
  </button>`;
};

function localSearch(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return candidateFoods().filter((f) => {
    const hay = `${f.name} ${f.brand || ''} ${f.cat || ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

function resultsHtml(q) {
  q = q.trim();
  if (!q) {
    const recent = all('lib').sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0)).slice(0, 12);
    const meals = all('meals');
    const recentIds = new Set(recent.map((f) => f.id));
    return `${meals.length ? `<h3 class="section-title">Saved meals</h3><div class="card list-card">${meals.map((m) => {
      const t = foodTotals(m.items);
      return `<div class="entry"><span class="entry-txt"><b>${esc(m.name)}</b><span class="muted small">${m.items.length} items · ${Math.round(t.kcal)} kcal · ${Math.round(t.p)} g protein</span></span>
        <span class="row-btns"><button class="icon-btn sm danger" data-act="meal-del" data-id="${m.id}" aria-label="Delete meal">${icon('trash')}</button><button class="btn small" data-act="meal-add" data-id="${m.id}">${icon('plus')} Add</button></span></div>`;
    }).join('')}</div>` : ''}
      ${recent.length ? `<h3 class="section-title">Recent</h3><div class="card list-card">${recent.map(foodRow).join('')}</div>` : ''}
      <h3 class="section-title">Common foods</h3>
      <div class="card list-card">${BUILTIN_FOODS.filter((f) => !recentIds.has(f.id)).map(foodRow).join('')}</div>`;
  }
  const local = localSearch(q).slice(0, 30);
  return `${local.length ? `<div class="card list-card">${local.map(foodRow).join('')}</div>` : empty('Nothing in your list matches')}
    <button class="btn block" data-act="food-online">${icon('search')} Search “${esc(q)}” in the online database</button>
    <div id="food-online"></div>`;
}

on('food-search', (d, el) => {
  lastQuery = el.value;
  $('#food-results').innerHTML = resultsHtml(lastQuery);
});

// --- Open Food Facts (free, open database). Only the search text / barcode is sent. ---
const OFF = 'https://world.openfoodfacts.org';
const OFF_FIELDS = 'code,product_name,brands,nutriments,serving_quantity,serving_size';

function fromOff(p) {
  const n = p.nutriments || {};
  let kcal = n['energy-kcal_100g'];
  if (kcal == null && n.energy_100g != null) kcal = n.energy_100g / 4.184;
  const name = (p.product_name || '').trim();
  if (!name || kcal == null) return null;
  const sq = Number(p.serving_quantity);
  const brands = Array.isArray(p.brands) ? p.brands.join(', ') : (p.brands || '');
  const food = {
    id: 'off_' + p.code, barcode: p.code, src: 'off', name, brand: brands.split(',')[0].trim(),
    per100: { kcal: Math.round(kcal), p: +(n.proteins_100g || 0), c: +(n.carbohydrates_100g || 0), f: +(n.fat_100g || 0) },
    serving: sq > 0 ? { g: sq, label: p.serving_size || 'serving' } : null,
  };
  online.set(food.id, food);
  return food;
}

async function getJson(url, ms = 12000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally { clearTimeout(timer); }
}

const searchCache = new Map();
async function searchOnline(q) {
  const key = q.toLowerCase();
  if (searchCache.has(key)) return searchCache.get(key);
  const url = `${OFF}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=24&fields=${OFF_FIELDS}`;
  // The public search endpoint sheds load with brief 503s, so retry a couple of times.
  let data = null, lastErr = null;
  for (const pause of [0, 1200, 2500]) {
    if (pause) await new Promise((r) => setTimeout(r, pause));
    try { data = await getJson(url); break; } catch (err) { lastErr = err; }
  }
  if (!data) throw lastErr;
  const found = (data.products || data.hits || []).map(fromOff).filter(Boolean);
  searchCache.set(key, found);
  return found;
}

on('food-online', async () => {
  const q = ($('#food-q')?.value || '').trim();
  const box = $('#food-online');
  if (!q || !box) return;
  if (!navigator.onLine) { box.innerHTML = empty('You are offline', 'Online search needs a connection. Your own list still works.'); return; }
  box.innerHTML = '<p class="muted center loading">Searching Open Food Facts…</p>';
  try {
    const found = await searchOnline(q);
    if (!$('#food-online')) return;
    $('#food-online').innerHTML = found.length
      ? `<h3 class="section-title">Online results</h3><div class="card list-card">${found.map(foodRow).join('')}</div><p class="muted small center">Data: Open Food Facts (community database — double-check odd values)</p>`
      : empty('No products found online', 'Try fewer words, or add it yourself with “New food”.');
  } catch {
    if ($('#food-online')) $('#food-online').innerHTML = empty('Online search is busy right now', 'Try again in a moment, scan the barcode, or add it with “New food”.');
  }
});

// --- portion sheet ---
on('food-pick', (d) => openPortion(d.id));
function openPortion(id) {
  const f = findFood(id);
  if (!f) return;
  const serving = f.serving?.g;
  const start = get('lib', f.id)?.lastGrams || serving || 100;
  const quick = serving
    ? [[serving * 0.5, '½'], [serving, `1 × ${f.serving.label || 'serving'}`], [serving * 2, '2 ×']]
    : [[50, '50 g'], [100, '100 g'], [200, '200 g']];
  openSheet(`<form class="form" data-submit="food-add" data-id="${esc(f.id)}">
    ${f.brand ? `<p class="muted small">${esc(f.brand)}</p>` : ''}
    <label>Amount (g)<input type="number" inputmode="decimal" step="any" min="0" name="grams" value="${fmt(start, 1)}" data-autofocus data-input="portion-preview"></label>
    <div class="chips">${quick.map(([g, label]) => `<button type="button" class="chip" data-act="portion-set" data-g="${fmt(g, 1)}">${esc(label)}${serving ? ` · ${fmt(g)} g` : ''}</button>`).join('')}</div>
    <div class="macro-preview" id="portion-prev">${previewHtml(portion(f.per100, start))}</div>
    <p class="muted small">Per 100 g: ${Math.round(f.per100.kcal)} kcal · P ${fmt(f.per100.p, 1)} · C ${fmt(f.per100.c, 1)} · F ${fmt(f.per100.f, 1)}</p>
    <label>Meal<select name="meal">${MEALS.map((m) => `<option value="${m.id}" ${m.id === addCtx.meal ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
    <button class="btn primary block">${icon('plus')} Add to diary</button>
  </form>`, { title: f.name });
}
on('portion-preview', (d, el) => {
  const f = findFood(el.closest('form').dataset.id);
  $('#portion-prev').innerHTML = previewHtml(portion(f.per100, num(el.value) || 0));
});
on('portion-set', (d, el) => {
  const input = el.closest('form').querySelector('[name=grams]');
  input.value = d.g;
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
on('food-add', async (d, form) => {
  const f = findFood(d.id), v = fields(form);
  const grams = num(v.grams);
  if (!f || !grams || grams <= 0) return toast('Enter an amount');
  addEntry(f, grams, v.meal, addCtx.date);
  await closeSheet();
  toast(`${f.name} added to ${mealName(v.meal)}`);
  nav.backTo('#/food');
});

on('meal-add', (d) => {
  const m = get('meals', d.id);
  if (!m) return;
  m.items.forEach((it, i) => put('food', { ...it, id: uid(), date: addCtx.date, meal: addCtx.meal, t: Date.now() + i }));
  toast(`${m.name} added to ${mealName(addCtx.meal)}`);
  nav.backTo('#/food');
});
on('meal-del', (d) => {
  confirmSheet('Delete this saved meal?', 'Delete', () => { del('meals', d.id); nav.refresh(); });
});

// --- quick add & custom food ---
on('quick-open', () => {
  openSheet(`<form class="form" data-submit="quick-save">
    <label>What was it? (optional)<input name="name" maxlength="50" placeholder="e.g. Lunch at restaurant"></label>
    <div class="grid2">
      <label>Calories<input type="number" inputmode="numeric" name="kcal" min="0" required data-autofocus></label>
      <label>Protein (g)<input type="number" inputmode="decimal" step="any" name="p" min="0"></label>
      <label>Carbs (g)<input type="number" inputmode="decimal" step="any" name="c" min="0"></label>
      <label>Fat (g)<input type="number" inputmode="decimal" step="any" name="f" min="0"></label>
    </div>
    <button class="btn primary block">${icon('plus')} Add to ${esc(mealName(addCtx.meal))}</button>
  </form>`, { title: 'Quick add' });
});
on('quick-save', async (d, form) => {
  const v = fields(form);
  const kcal = num(v.kcal);
  if (kcal == null) return;
  put('food', {
    id: uid(), date: addCtx.date, meal: addCtx.meal, foodId: null, name: v.name.trim() || 'Quick add', brand: '',
    grams: null, note: 'quick add', kcal, p: num(v.p) || 0, c: num(v.c) || 0, f: num(v.f) || 0, t: Date.now(),
  });
  await closeSheet();
  nav.backTo('#/food');
});

function newFoodForm(pre = {}) {
  return `<form class="form" data-submit="newfood-save" data-barcode="${esc(pre.barcode || '')}">
    <label>Name<input name="name" required maxlength="60" value="${esc(pre.name || '')}" placeholder="e.g. Mum's lasagne" data-autofocus></label>
    <label>Brand (optional)<input name="brand" maxlength="40"></label>
    <p class="muted small">Nutrition per 100 g (from the label):</p>
    <div class="grid2">
      <label>Calories<input type="number" inputmode="numeric" name="kcal" min="0" required></label>
      <label>Protein (g)<input type="number" inputmode="decimal" step="any" name="p" min="0"></label>
      <label>Carbs (g)<input type="number" inputmode="decimal" step="any" name="c" min="0"></label>
      <label>Fat (g)<input type="number" inputmode="decimal" step="any" name="f" min="0"></label>
    </div>
    <label>One serving weighs (g, optional)<input type="number" inputmode="decimal" step="any" name="serving" min="0"></label>
    <button class="btn primary block">Save food</button>
  </form>`;
}
on('newfood-open', () => openSheet(newFoodForm(), { title: 'New food' }));
on('newfood-save', async (d, form) => {
  const v = fields(form);
  const kcal = num(v.kcal);
  if (!v.name.trim() || kcal == null) return;
  const sg = num(v.serving);
  const food = {
    id: (d.barcode ? 'bc_' + d.barcode : 'u_' + uid()), name: v.name.trim(), brand: v.brand.trim(), src: 'custom', barcode: d.barcode || null,
    per100: { kcal, p: num(v.p) || 0, c: num(v.c) || 0, f: num(v.f) || 0 },
    serving: sg > 0 ? { g: sg, label: 'serving' } : null, uses: 0, lastUsed: Date.now(),
  };
  put('lib', food);
  openPortion(food.id);
});
// --- barcode scanner ---
let scan = { stream: null, timer: null };
function stopScan() {
  clearInterval(scan.timer);
  scan.timer = null;
  scan.stream?.getTracks().forEach((t) => t.stop());
  scan.stream = null;
}

on('scan-open', async () => {
  const canDetect = 'BarcodeDetector' in window && navigator.mediaDevices?.getUserMedia;
  openSheet(`<div class="scan">
    ${canDetect ? '<div class="scan-video"><video id="scan-v" playsinline muted></video><span class="scan-line"></span></div><p class="muted small center" id="scan-msg">Point the camera at the barcode…</p>'
    : '<p class="muted small">Live scanning isn’t available in this browser — type the number under the barcode instead.</p>'}
    <form class="form" data-submit="scan-manual">
      <label>Barcode number<input name="code" inputmode="numeric" pattern="[0-9]{6,14}" placeholder="e.g. 3017620422003" ${canDetect ? '' : 'data-autofocus'}></label>
      <button class="btn block">Look up</button>
    </form>
  </div>`, { title: 'Scan barcode', onClose: stopScan });
  if (!canDetect) return;
  try {
    scan.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    const v = $('#scan-v');
    if (!v) return stopScan();
    v.srcObject = scan.stream;
    await v.play();
    const detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
    let busy = false;
    scan.timer = setInterval(async () => {
      if (busy || !$('#scan-v')) return;
      busy = true;
      try {
        const codes = await detector.detect(v);
        if (codes.length) {
          stopScan();
          try { navigator.vibrate?.(60); } catch { /* optional */ }
          await lookupBarcode(codes[0].rawValue);
        }
      } catch { /* frame not ready */ }
      busy = false;
    }, 250);
  } catch {
    const msg = $('#scan-msg');
    if (msg) msg.textContent = 'Camera not available (permission denied or no HTTPS). Type the number instead.';
  }
});
on('scan-manual', async (d, form) => {
  const code = fields(form).code.replace(/\D/g, '');
  if (code.length < 6) return toast('Enter the digits under the barcode');
  stopScan();
  await lookupBarcode(code);
});

async function lookupBarcode(code) {
  const known = all('lib').find((f) => f.barcode === code);
  if (known) return openPortion(known.id);
  const msg = $('#scan-msg');
  if (msg) msg.textContent = `Looking up ${code}…`;
  try {
    const data = await getJson(`${OFF}/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`);
    const food = data.status === 1 && data.product ? fromOff({ ...data.product, code }) : null;
    if (food) return openPortion(food.id);
    openSheet(`<p class="muted small">Barcode ${esc(code)} isn’t in the database (or has no nutrition data). Add it once and it will scan instantly next time.</p>${newFoodForm({ barcode: code })}`, { title: 'New product' });
  } catch {
    openSheet(`<p class="muted small">Couldn’t reach the food database${navigator.onLine ? '' : ' — you are offline'}. Add the product by hand and it will scan instantly next time.</p>${newFoodForm({ barcode: code })}`, { title: 'New product' });
  }
}
