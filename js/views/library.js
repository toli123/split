// Exercise library: muscle groups -> sub-muscles -> exercises -> exercise detail.
// Also used as the picker when adding exercises to a workout or a plan.

import { $, esc, icon, uid, shortDate, fmt, fmtClock } from '../util.js';
import { all, get, put, del, kv, setKv } from '../store.js';
import { exerciseHistory } from '../logic.js';
import {
  GROUPS, groupById, EQUIP, equipName, TYPE_INFO, getEx, listEx, searchEx, thumb, photo,
  repText, targetText, tagLabel, rebuild, allEx,
} from '../exercises.js';
import { on, nav, toast, openSheet, closeSheet, confirmSheet, fields, settings, splitDay, dayName, KIND_LABEL, empty } from '../ui.js';
import { lineChart } from '../charts.js';

// ---------- picking context ----------
// { kind: 'workout', id } | { kind: 'plan', id: splitDayId } | null (just browsing)
let ctx = null;
try { ctx = JSON.parse(sessionStorage.getItem('pickCtx') || 'null'); } catch { ctx = null; }
let added = 0;
let equipFilter = 'all';
let filterKey = ''; // which list the equipment filter belongs to

export function setPickCtx(c) {
  ctx = c;
  added = 0;
  equipFilter = 'all';
  try { sessionStorage.setItem('pickCtx', JSON.stringify(c)); } catch { /* optional */ }
}
const ctxValid = () => {
  if (!ctx) return false;
  if (ctx.kind === 'workout') return !!get('workouts', ctx.id);
  return !!splitDay(ctx.id);
};
const ctxHash = () => (ctx.kind === 'workout' ? `#/w/${ctx.id}` : `#/plan/${ctx.id}`);
const ctxKind = () => {
  if (!ctxValid()) return null;
  const dayId = ctx.kind === 'workout' ? get('workouts', ctx.id).dayType : ctx.id;
  return splitDay(dayId)?.kind || null;
};
const ctxLabel = () => (ctx.kind === 'workout' ? 'workout' : `${dayName(ctx.id)} plan`);

export const getPlan = (dayId) => kv('plan:' + dayId, []);
export const setPlan = (dayId, items) => setKv('plan:' + dayId, items);

function inCtx(exId) {
  if (!ctxValid()) return false;
  if (ctx.kind === 'workout') return get('workouts', ctx.id).items.some((it) => it.exId === exId);
  return getPlan(ctx.id).some((it) => it.exId === exId);
}

export const blankSets = (n) => Array.from({ length: n }, () => ({ w: null, r: null, done: false }));

/** Add or remove an exercise from the current context. Returns the new membership state. */
function toggleInCtx(exId) {
  const ex = getEx(exId);
  if (!ex || !ctxValid()) return false;
  if (ctx.kind === 'workout') {
    const w = get('workouts', ctx.id);
    const i = w.items.findIndex((it) => it.exId === exId);
    if (i >= 0) {
      if (w.items[i].sets.some((s) => s.done || s.r != null || s.w != null)) {
        toast('Already in this workout with logged sets');
        return true;
      }
      w.items.splice(i, 1);
      put('workouts', w);
      added = Math.max(0, added - 1);
      return false;
    }
    w.items.push({ exId, sets: blankSets(ex.sets) });
    put('workouts', w);
  } else {
    const plan = getPlan(ctx.id);
    const i = plan.findIndex((it) => it.exId === exId);
    if (i >= 0) {
      plan.splice(i, 1);
      setPlan(ctx.id, plan);
      added = Math.max(0, added - 1);
      return false;
    }
    plan.push({ exId, sets: ex.sets });
    setPlan(ctx.id, plan);
  }
  added++;
  return true;
}

// ---------- shared row ----------
const thumbImg = (ex, cls = 'thumb') => {
  const t = thumb(ex);
  return t
    ? `<img class="${cls}" src="${esc(t)}" alt="" loading="lazy" width="56" height="56">`
    : `<span class="${cls} thumb-ph">${icon('dumbbell')}</span>`;
};
export { thumbImg };

function exRow(ex) {
  const picking = ctxValid();
  const isIn = picking && inCtx(ex.id);
  return `<div class="ex-row">
    <a class="ex-main" href="#/ex/${encodeURIComponent(ex.id)}">
      ${thumbImg(ex)}
      <span class="ex-txt">
        <b>${esc(ex.name)}</b>
        <span class="muted small">${esc(ex.gear)}</span>
        <span class="pills"><span class="pill accent">${esc(targetText(ex))}</span><span class="pill">${esc(equipName(ex.equip))}</span></span>
      </span>
    </a>
    ${picking
    ? `<button class="add-btn ${isIn ? 'in' : ''}" data-act="pick-add" data-id="${esc(ex.id)}" aria-label="${isIn ? 'Remove' : 'Add'} ${esc(ex.name)}">${icon(isIn ? 'check' : 'plus')}</button>`
    : `<a class="chev" href="#/ex/${encodeURIComponent(ex.id)}" aria-hidden="true" tabindex="-1">${icon('right')}</a>`}
  </div>`;
}

const doneBar = () => (ctxValid()
  ? `<div class="sticky-bar"><button class="btn primary block" data-act="pick-done">${icon('check')} Done${added ? ` · ${added} added` : ''} — back to ${esc(ctxLabel())}</button></div>`
  : '');

on('pick-add', (d, el) => {
  const isIn = toggleInCtx(d.id);
  el.classList.toggle('in', isIn);
  el.innerHTML = icon(isIn ? 'check' : 'plus');
  const b = $('.sticky-bar .btn');
  if (b) b.innerHTML = `${icon('check')} Done${added ? ` · ${added} added` : ''} — back to ${esc(ctxLabel())}`;
  if (isIn && navigator.vibrate) { try { navigator.vibrate(15); } catch { /* optional */ } }
});
on('pick-done', () => nav.backTo(ctxHash()));

// ---------- views ----------

export function pickView(groupId, subId) {
  const picking = ctxValid();
  const title = picking ? 'Add exercise' : 'Exercise library';
  if (!groupId) return rootView(title, picking);
  const group = groupById(groupId);
  if (!group) return { redirect: '#/pick' };
  if (!subId && !group.direct) return subsView(group, picking);
  return listView(group, subId || 'all', picking);
}

function rootView(title, picking) {
  const kind = ctxKind();
  const match = (g) => !kind || kind === 'full' || kind === 'other' || g.kind === 'both' || g.kind === kind;
  const ordered = [...GROUPS].sort((a, b) => Number(match(b)) - Number(match(a)));
  const cards = ordered.map((g) => {
    const n = listEx(g.id).length;
    const off = !match(g);
    return `<a class="group-card ${off ? 'off' : ''}" href="#/pick/${g.id}">
      <img src="img/ex/${esc(g.cover)}-0.webp" alt="" loading="lazy">
      <span class="group-card-txt"><b>${esc(g.name)}</b>
        <span class="small">${g.subs.map((s) => s.name).join(' · ')}</span>
        <span class="small muted">${n} exercises${off ? ` · ${esc((KIND_LABEL[g.kind] || '').toLowerCase())}` : ''}</span>
      </span>
    </a>`;
  }).join('');
  return {
    title, tab: 'train', back: picking ? ctxHash() : '#/train',
    html: `<div class="search-box">${icon('search')}<input type="search" placeholder="Search exercises, muscles or machines" data-input="pick-search" autocomplete="off"></div>
      <div id="pick-results"></div>
      <div id="pick-groups">
        ${picking && kind && KIND_LABEL[kind] && kind !== 'other' ? `<p class="muted small lead">${esc(KIND_LABEL[kind])} day — matching muscle groups are listed first.</p>` : ''}
        <div class="group-grid">${cards}</div>
        <button class="btn block ghost" data-act="custom-new">${icon('plus')} Create custom exercise</button>
      </div>
      ${doneBar()}`,
  };
}

on('pick-search', (d, el) => {
  const q = el.value.trim();
  const res = $('#pick-results'), groups = $('#pick-groups');
  if (!res) return;
  groups.hidden = !!q;
  if (!q) { res.innerHTML = ''; return; }
  const found = searchEx(q).slice(0, 40);
  res.innerHTML = found.length ? `<div class="list">${found.map(exRow).join('')}</div>` : empty('No exercises match', 'Try a muscle (“biceps”) or a machine (“cable”).');
});

function subsView(group, picking) {
  const cards = group.subs.map((s) => {
    const list = listEx(group.id, s.id);
    const cover = list.find((e) => !e.custom);
    return `<a class="sub-card" href="#/pick/${group.id}/${s.id}">
      ${cover ? `<img src="${esc(photo(cover, 0))}" alt="" loading="lazy">` : '<span class="thumb-ph"></span>'}
      <span class="sub-card-txt"><b>${esc(s.name)}</b><span class="small muted">${esc(s.hint || '')}</span><span class="small muted">${list.length} exercises</span></span>
      ${icon('right')}
    </a>`;
  }).join('');
  return {
    title: group.name, tab: 'train', back: '#/pick',
    html: `<p class="muted small lead">Pick the muscle you want to train.</p>
      <div class="sub-list">${cards}
        <a class="sub-card all" href="#/pick/${group.id}/all"><span class="sub-card-txt"><b>All ${esc(group.name.toLowerCase())} exercises</b><span class="small muted">${listEx(group.id).length} exercises</span></span>${icon('right')}</a>
      </div>${doneBar()}`,
  };
}

function listView(group, subId, picking) {
  const key = `${group.id}/${subId}`;
  if (key !== filterKey) { filterKey = key; equipFilter = 'all'; }
  let list = listEx(group.id, subId);
  const equipsHere = EQUIP.filter((e) => list.some((x) => x.equip === e.id));
  if (equipFilter !== 'all' && !equipsHere.some((e) => e.id === equipFilter)) equipFilter = 'all';
  if (equipFilter !== 'all') list = list.filter((x) => x.equip === equipFilter);
  const subChips = [{ id: 'all', name: 'All' }, ...group.subs].map((s) =>
    `<button class="chip ${s.id === subId ? 'on' : ''}" data-act="pick-sub" data-g="${group.id}" data-s="${s.id}">${esc(s.name)}</button>`).join('');
  const eqChips = [{ id: 'all', name: 'Any equipment' }, ...equipsHere].map((e) =>
    `<button class="chip sm ${e.id === equipFilter ? 'on' : ''}" data-act="pick-equip" data-e="${e.id}">${esc(e.name)}</button>`).join('');
  const sub = group.subs.find((s) => s.id === subId);
  return {
    title: sub ? sub.name : group.name, tab: 'train', back: group.direct ? '#/pick' : `#/pick/${group.id}`,
    html: `<div class="chips scroll">${subChips}</div>
      <div class="chips scroll">${eqChips}</div>
      <div class="list">${list.map(exRow).join('') || empty('Nothing with that equipment here')}</div>
      <button class="btn block ghost" data-act="custom-new" data-tag="${group.id}/${sub ? sub.id : group.subs[0].id}">${icon('plus')} Create custom exercise</button>
      ${doneBar()}`,
  };
}
on('pick-sub', (d) => { history.replaceState(null, '', `#/pick/${d.g}/${d.s}`); nav.refresh(true); });
on('pick-equip', (d) => { equipFilter = d.e; nav.refresh(); });

// ---------- exercise detail ----------
export function exView(id) {
  const ex = getEx(id);
  if (!ex) return { redirect: '#/pick' };
  const s = settings();
  const info = TYPE_INFO[ex.type] || TYPE_INFO.C;
  const hist = exerciseHistory(all('workouts'), ex.id);
  const picking = ctxValid();
  const isIn = picking && inCtx(ex.id);
  const p0 = photo(ex, 0), p1 = photo(ex, 1);

  let histHtml = '';
  if (hist.length) {
    const weighted = hist.some((h) => h.e1rm > 0);
    const best = hist.reduce((a, b) => ((weighted ? b.e1rm > a.e1rm : b.topReps > a.topReps) ? b : a));
    const pts = hist.map((h) => ({ x: shortDate(h.date), y: weighted ? Math.round(h.e1rm * 10) / 10 : h.topReps }));
    const fmtSet = (st) => (ex.unit === 'sec' ? `${st.r}s` : st.w ? `${st.w}×${st.r}` : `${st.r}`);
    histHtml = `<section class="card">
      <h3>Your progress</h3>
      <div class="stat-row">
        <div><span class="stat">${hist.length}</span><span class="muted small">sessions</span></div>
        <div><span class="stat">${fmtSet(best.best)}</span><span class="muted small">best set</span></div>
        ${weighted ? `<div><span class="stat">${fmt(best.e1rm, 1)}</span><span class="muted small">est. 1RM (${esc(s.unit)})</span></div>` : ''}
      </div>
      ${pts.length > 1 ? lineChart(pts, { unit: weighted ? s.unit : (ex.unit === 'sec' ? 's' : 'reps'), label: weighted ? 'Estimated 1-rep max' : 'Best set' }) : '<p class="muted small">Log this exercise again to see a trend line.</p>'}
      <div class="hist-list">${hist.slice(-6).reverse().map((h) => `<div class="hist-row"><span class="muted">${esc(shortDate(h.date))}</span><span>${h.sets.map(fmtSet).join(' · ')}</span></div>`).join('')}</div>
    </section>`;
  }

  return {
    title: ex.name, tab: 'train', back: '#/pick',
    right: ex.custom ? `<button class="icon-btn" data-act="custom-del" data-id="${esc(ex.id)}" aria-label="Delete custom exercise">${icon('trash')}</button>` : '',
    html: `${p0 ? `<div class="flip" data-act="flip-toggle"><img src="${esc(p0)}" alt="${esc(ex.name)} start position"><img src="${esc(p1)}" alt="${esc(ex.name)} end position"><span class="flip-tag">start ⇄ finish</span></div>` : ''}
      <h2 class="ex-name">${esc(ex.name)}</h2>
      <div class="pills">${ex.tags.map((t) => `<span class="pill">${esc(tagLabel(t))}</span>`).join('')}${ex.level ? `<span class="pill">${esc(ex.level)}</span>` : ''}</div>

      <section class="card target">
        <div class="target-grid">
          <div><span class="stat">${ex.sets}</span><span class="muted small">sets</span></div>
          <div><span class="stat">${ex.repMin}–${ex.repMax}</span><span class="muted small">${ex.unit === 'sec' ? 'seconds' : 'reps'}</span></div>
          <div><span class="stat">${fmtClock(ex.rest)}</span><span class="muted small">rest</span></div>
        </div>
        <p class="small"><b>${esc(info.label)}.</b> ${esc(info.why)}</p>
      </section>

      <section class="card">
        <h3>Equipment</h3>
        <p><span class="pill accent">${esc(equipName(ex.equip))}</span> ${esc(ex.gear)}</p>
        ${ex.primary.length ? `<h3>Muscles</h3>
        <p><b>Main:</b> ${esc(ex.primary.join(', '))}${ex.secondary.length ? `<br><span class="muted"><b>Also works:</b> ${esc(ex.secondary.join(', '))}</span>` : ''}</p>` : ''}
      </section>

      ${ex.steps.length ? `<section class="card"><h3>How to do it</h3><ol class="steps">${ex.steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol></section>` : ''}
      ${ex.note ? `<section class="card"><h3>Notes</h3><p>${esc(ex.note)}</p></section>` : ''}
      ${histHtml}
      ${picking ? `<div class="sticky-bar"><button class="btn primary block ${isIn ? 'in' : ''}" data-act="ex-add" data-id="${esc(ex.id)}">${isIn ? `${icon('check')} Added — back to ${esc(ctxLabel())}` : `${icon('plus')} Add to ${esc(ctxLabel())}`}</button></div>` : ''}`,
  };
}
on('flip-toggle', (d, el) => el.classList.toggle('paused'));
on('ex-add', (d) => {
  if (!inCtx(d.id)) toggleInCtx(d.id);
  nav.backTo(ctxHash());
});

// ---------- custom exercises ----------
on('custom-new', (d) => {
  const tagOpts = GROUPS.map((g) => `<optgroup label="${esc(g.name)}">${g.subs.map((s) =>
    `<option value="${g.id}/${s.id}" ${d.tag === `${g.id}/${s.id}` ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</optgroup>`).join('');
  openSheet(`<form data-submit="custom-save" class="form">
    <label>Name<input name="name" required maxlength="60" placeholder="e.g. Lateral raise machine" data-autofocus></label>
    <label>Muscle<select name="tag">${tagOpts}</select></label>
    <label>Equipment<select name="equip">${EQUIP.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select></label>
    <label>Machine / gear (optional)<input name="gear" maxlength="60" placeholder="e.g. Lateral raise machine"></label>
    <label>Rep range<select name="type">${Object.entries(TYPE_INFO).map(([k, t]) =>
    `<option value="${k}" ${k === 'C' ? 'selected' : ''}>${esc(t.label)} — ${t.repMin}–${t.repMax} ${t.unit === 'sec' ? 's' : 'reps'}</option>`).join('')}</select></label>
    <button class="btn primary block">Save exercise</button>
  </form>`, { title: 'Custom exercise' });
});
on('custom-save', async (d, form) => {
  const f = fields(form);
  const name = f.name.trim();
  if (!name) return;
  const c = { id: 'c_' + uid(), name, tags: [f.tag], equip: f.equip, gear: f.gear.trim() || equipName(f.equip), type: f.type };
  put('custom', c);
  rebuild();
  if (ctxValid()) toggleInCtx(c.id);
  await closeSheet();
  toast(ctxValid() ? `${name} created and added` : `${name} created`);
  nav.refresh();
});
on('custom-del', (d) => {
  confirmSheet('Delete this custom exercise? Logged sets stay in your history.', 'Delete', () => {
    del('custom', d.id);
    rebuild();
    history.back();
  });
});

export const exerciseCount = () => allEx().length;
