// Train tab: weekly split overview, workout logging, plans per split day.

import {
  $, esc, icon, uid, todayStr, addDays, weekStart, nowHM, relDate, shortDate, dowLetter, parseDate,
  minutesBetween, fmtDuration, fmtClock, num, thousands, plural,
} from '../util.js';
import { all, get, put, del } from '../store.js';
import {
  sortWorkouts, weekStatus, nextDay, lastPerformance, suggestNext, workoutStats, doneSets, weekStreak,
} from '../logic.js';
import { getEx, targetText, repText } from '../exercises.js';
import {
  on, nav, toast, openSheet, closeSheet, confirmSheet, fields, settings, splitDay, dayName, dayColor,
  dayBadge, KIND_LABEL, startRest, stopRest, empty,
} from '../ui.js';
import { setPickCtx, getPlan, setPlan, blankSets, thumbImg } from './library.js';

const GHOST = { name: 'Deleted exercise', gear: '', sets: 3, repMin: 8, repMax: 12, rest: 90, unit: 'reps', tags: ['other/other'], custom: true, type: 'C' };
const exOf = (it) => getEx(it.exId) || { ...GHOST, id: it.exId };
const fmtSet = (s, ex) => (ex.unit === 'sec' ? `${s.r}s` : s.w ? `${s.w}×${s.r}` : `${s.r}`);

// ---------- Train home ----------
export function trainView() {
  const s = settings();
  const today = todayStr();
  const workouts = all('workouts');
  const sorted = sortWorkouts(workouts);
  const active = sorted.find((w) => !w.finished);
  const status = weekStatus(workouts, s.split, today);
  const next = nextDay(workouts, s.split, today);
  const doneCount = status.filter((x) => x.workout).length;
  const streak = weekStreak(workouts, today, s.split.length);

  const ws = weekStart(today);
  const strip = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(ws, i);
    const dots = workouts.filter((w) => w.date === d).map((w) =>
      `<i style="background:${dayColor(w.dayType)}" class="${w.finished ? '' : 'open'}"></i>`).join('');
    return `<div class="wk-day ${d === today ? 'today' : ''} ${d > today ? 'future' : ''}">
      <span class="wk-l">${dowLetter(d)}</span><span class="wk-n">${parseDate(d).getDate()}</span><span class="wk-dots">${dots}</span></div>`;
  }).join('');

  const rows = status.map(({ day, workout }) => {
    const isNext = !active && !workout && next.id === day.id;
    const planned = getPlan(day.id).length;
    return `<div class="split-row ${workout ? 'done' : ''}" style="--c:${dayColor(day.id)}">
      <span class="split-mark">${workout ? icon('check') : ''}</span>
      <span class="split-txt"><b>${esc(day.name)}</b>
        <span class="muted small">${esc(KIND_LABEL[day.kind] || '')}${workout ? ` · done ${esc(relDate(workout.date))}` : planned ? ` · ${planned} exercises planned` : ' · no plan yet'}</span>
      </span>
      ${workout
    ? `<a class="btn small" href="#/w/${workout.id}">View</a>`
    : `<button class="btn small ${isNext ? 'primary' : ''}" data-act="w-start" data-day="${esc(day.id)}">${icon('play')} Start</button>`}
    </div>`;
  }).join('');

  const hist = sorted.filter((w) => w.finished).slice(0, 30).map(historyCard).join('');

  return {
    title: 'Train', tab: 'train',
    html: `<div class="wk-strip">${strip}</div>
      ${active ? `<a class="card resume" href="#/w/${active.id}" style="--c:${dayColor(active.dayType)}">
        <span class="resume-ic">${icon('play')}</span>
        <span><b>Continue ${esc(dayName(active.dayType))}</b><span class="muted small">${esc(relDate(active.date))}${active.start ? ` · started ${active.start}` : ''} · ${plural(workoutStats(active).sets, 'set')} logged</span></span>
        ${icon('right')}</a>` : ''}
      <section class="card">
        <div class="card-head"><h3>This week</h3><span class="muted small">${doneCount} / ${s.split.length} done${streak > 1 ? ` · ${streak}-week streak` : ''}</span></div>
        ${rows}
        <div class="split-row other" style="--c:#8b93a3">
          <span class="split-mark"></span>
          <span class="split-txt"><b>Other session</b><span class="muted small">Anything outside the split</span></span>
          <button class="btn small" data-act="w-start" data-day="other">${icon('play')} Start</button>
        </div>
      </section>
      <div class="btn-grid">
        <button class="btn" data-act="w-past">${icon('cal')} Log past workout</button>
        <a class="btn" href="#/plan">${icon('edit')} My plans</a>
        <button class="btn" data-act="lib-open">${icon('book')} Exercise library</button>
      </div>
      <h3 class="section-title">History</h3>
      ${hist || empty('No workouts yet', 'Start one above — pick exercises by muscle group and log your sets.')}`,
  };
}

function historyCard(w) {
  const st = workoutStats(w);
  const dur = minutesBetween(w.start, w.end);
  const names = w.items.filter((it) => doneSets(it).length).slice(0, 4).map((it) => exOf(it).name);
  return `<a class="card hist" href="#/w/${w.id}" style="--c:${dayColor(w.dayType)}">
    <div class="hist-top"><span>${dayBadge(w.dayType)} <b>${esc(relDate(w.date))}</b></span>
      <span class="muted small">${w.start ? esc(w.start + (w.end ? '–' + w.end : '')) : ''}${dur ? ` · ${fmtDuration(dur)}` : ''}</span></div>
    <div class="muted small">${plural(st.exercises, 'exercise')} · ${plural(st.sets, 'set')}${st.volume ? ` · ${thousands(st.volume)} ${esc(settings().unit)}` : ''}</div>
    ${names.length ? `<div class="small hist-names">${esc(names.join(', '))}${st.exercises > 4 ? '…' : ''}</div>` : ''}
  </a>`;
}

on('lib-open', () => { setPickCtx(null); nav.go('#/pick'); });

function createWorkout(dayType, date, start = null, end = null) {
  const plan = getPlan(dayType).filter((p) => getEx(p.exId));
  const w = {
    id: uid(), date, dayType, start, end, notes: '', finished: false,
    items: plan.map((p) => ({ exId: p.exId, sets: blankSets(p.sets || getEx(p.exId).sets) })),
  };
  return put('workouts', w);
}

on('w-start', (d) => {
  const open = all('workouts').find((w) => !w.finished);
  const start = () => {
    const w = createWorkout(d.day, todayStr(), nowHM());
    nav.go(`#/w/${w.id}`);
  };
  if (open) {
    confirmSheet(`You still have an unfinished ${dayName(open.dayType)} workout from ${relDate(open.date)}. Start a new one anyway?`, 'Start new', start, { danger: false });
  } else start();
});

const dayOptions = (sel) => [...settings().split, { id: 'other', name: 'Other session' }].map((d) =>
  `<option value="${esc(d.id)}" ${d.id === sel ? 'selected' : ''}>${esc(d.name)}</option>`).join('');

on('w-past', () => {
  openSheet(`<form class="form" data-submit="w-past-save">
    <label>Which day<select name="dayType">${dayOptions()}</select></label>
    <label>Date<input type="date" name="date" value="${addDays(todayStr(), -1)}" max="${todayStr()}" required></label>
    <div class="grid2">
      <label>Start (optional)<input type="time" name="start"></label>
      <label>End (optional)<input type="time" name="end"></label>
    </div>
    <button class="btn primary block">Create &amp; add exercises</button>
  </form>`, { title: 'Log a past workout' });
});
on('w-past-save', async (d, form) => {
  const f = fields(form);
  if (!f.date) return;
  const w = createWorkout(f.dayType, f.date, f.start || null, f.end || null);
  await closeSheet();
  nav.go(`#/w/${w.id}`);
});

// ---------- workout screen ----------
let cur = null;
const save = () => put('workouts', cur);

export function workoutView(id) {
  const w = get('workouts', id);
  if (!w) return { redirect: '#/train' };
  cur = w;
  const s = settings();
  const today = todayStr();
  const live = !w.finished && w.start && !w.end && w.date === today;
  const dur = minutesBetween(w.start, w.end);
  const workouts = all('workouts');

  const cards = w.items.map((it, i) => itemCard(w, it, i, workouts, s)).join('');
  const st = workoutStats(w);

  return {
    title: dayName(w.dayType), tab: 'train', back: '#/train',
    right: `<button class="icon-btn" data-act="w-menu" aria-label="Workout options">${icon('more')}</button>`,
    html: `<div class="w-meta" style="--c:${dayColor(w.dayType)}">
        <button class="chip meta" data-act="w-edit"><i class="dot"></i>${esc(dayName(w.dayType))}</button>
        <button class="chip meta" data-act="w-edit">${icon('cal')} ${esc(relDate(w.date))}</button>
        <button class="chip meta" data-act="w-edit">${icon('clock')} ${w.start ? esc(w.start) + ' – ' + (w.end ? esc(w.end) : '…') : 'Add time (optional)'}</button>
        ${w.finished ? `<span class="chip done-chip">${icon('check')} Completed${dur ? ' · ' + fmtDuration(dur) : ''}</span>` : ''}
        ${live ? `<span class="chip live" id="elapsed" data-start="${esc(w.start)}">${icon('bolt')} <span></span></span>` : ''}
      </div>
      <div class="w-sum" id="w-sum">${sumLine(st, s)}</div>
      ${cards || `<div class="card empty-plan">
          <p><b>No exercises yet.</b></p>
          <p class="muted small">Add what you ${w.finished || w.date < today ? 'did' : 'want to do'} — pick by muscle group. Save it as your ${esc(dayName(w.dayType))} plan and next time it loads automatically.</p>
        </div>`}
      <button class="btn block ${w.items.length ? '' : 'primary'}" data-act="w-add">${icon('plus')} Add exercise</button>
      <label class="notes">Notes<textarea rows="2" placeholder="How did it feel? Injuries, energy, anything…" data-input="w-notes">${esc(w.notes || '')}</textarea></label>
      ${w.finished
    ? '<button class="btn block" data-act="w-reopen">Reopen workout</button>'
    : `<button class="btn primary block big" data-act="w-finish">${icon('check')} Finish workout</button>`}
      <div class="spacer"></div>`,
  };
}

const sumLine = (st, s) => (st.sets
  ? `<b>${st.sets}</b> ${st.sets === 1 ? 'set' : 'sets'} · <b>${st.exercises}</b> ${st.exercises === 1 ? 'exercise' : 'exercises'}${st.volume ? ` · <b>${thousands(st.volume)}</b> ${esc(s.unit)} lifted` : ''}`
  : '<span class="muted">Tick a set when you finish it — the rest timer starts automatically.</span>');

function itemCard(w, it, i, workouts, s) {
  const ex = exOf(it);
  const last = lastPerformance(workouts, it.exId, w);
  const hint = suggestNext(ex, last, s.unit);
  const bw = ex.equip === 'bodyweight';
  const rows = it.sets.map((st, j) => {
    const ref = last ? last.sets[Math.min(j, last.sets.length - 1)] : null;
    const phW = hint && hint.w != null ? hint.w : ref?.w ?? '';
    const phR = hint && hint.w != null && ref && hint.w !== ref.w ? hint.r : ref?.r ?? '';
    return `<div class="set-row ${st.done ? 'done' : ''}">
      <span class="set-n">${j + 1}</span>
      <input class="in" type="number" inputmode="decimal" step="any" min="0" value="${st.w ?? ''}" placeholder="${phW === '' ? (bw ? '+0' : '–') : phW}" data-input="set-w" data-i="${i}" data-j="${j}" aria-label="Weight, set ${j + 1}">
      <input class="in" type="number" inputmode="numeric" step="1" min="0" value="${st.r ?? ''}" placeholder="${phR === '' ? '–' : phR}" data-input="set-r" data-i="${i}" data-j="${j}" aria-label="${ex.unit === 'sec' ? 'Seconds' : 'Reps'}, set ${j + 1}">
      <button class="check" data-act="set-done" data-i="${i}" data-j="${j}" aria-label="Mark set ${j + 1} done">${icon('check')}</button>
      <button class="set-del" data-act="set-del" data-i="${i}" data-j="${j}" aria-label="Delete set ${j + 1}">${icon('x')}</button>
    </div>`;
  }).join('');
  return `<section class="card exc">
    <div class="exc-head">
      <a href="#/ex/${encodeURIComponent(it.exId)}" class="exc-thumb">${thumbImg(ex)}</a>
      <div class="exc-title">
        <a href="#/ex/${encodeURIComponent(it.exId)}"><b>${esc(ex.name)}</b></a>
        <span class="muted small">Target ${esc(targetText(ex))} · rest ${fmtClock(ex.rest)}</span>
        ${ex.gear ? `<span class="muted small">${esc(ex.gear)}</span>` : ''}
      </div>
      <button class="icon-btn" data-act="item-menu" data-i="${i}" aria-label="Exercise options">${icon('more')}</button>
    </div>
    ${last ? `<div class="last"><span class="muted">Last time · ${esc(shortDate(last.date))}:</span> ${last.sets.map((x) => fmtSet(x, ex)).join(' · ')}</div>` : '<div class="last muted">First time logging this — start light and find your working weight.</div>'}
    ${hint ? `<div class="hint">${icon('bolt')} ${esc(hint.text)}</div>` : ''}
    <div class="sets">
      <div class="set-row set-head"><span>Set</span><span>${bw ? '+' : ''}${esc(s.unit)}</span><span>${ex.unit === 'sec' ? 'Sec' : 'Reps'}</span><span></span><span></span></div>
      ${rows}
    </div>
    <button class="btn small ghost" data-act="set-add" data-i="${i}">${icon('plus')} Add set</button>
  </section>`;
}

function touchSummary() {
  const el = $('#w-sum');
  if (el && cur) el.innerHTML = sumLine(workoutStats(cur), settings());
}

on('set-w', (d, el) => { cur.items[+d.i].sets[+d.j].w = num(el.value); save(); touchSummary(); });
on('set-r', (d, el) => { cur.items[+d.i].sets[+d.j].r = num(el.value); save(); touchSummary(); });
on('set-done', (d, el) => {
  const it = cur.items[+d.i], st = it.sets[+d.j];
  const row = el.closest('.set-row');
  if (st.done) {
    st.done = false;
  } else {
    const [wi, ri] = row.querySelectorAll('input');
    if (st.w == null && num(wi.placeholder) != null) { st.w = num(wi.placeholder); wi.value = st.w; }
    if (st.r == null && num(ri.placeholder) != null) { st.r = num(ri.placeholder); ri.value = st.r; }
    if (!st.r) { toast('Enter your reps first'); ri.focus(); return; }
    st.done = true;
    if (settings().restTimer && !cur.finished && cur.date === todayStr()) startRest(exOf(it).rest);
  }
  row.classList.toggle('done', st.done);
  save();
  touchSummary();
});
on('set-add', (d) => {
  const it = cur.items[+d.i];
  const prev = it.sets[it.sets.length - 1];
  it.sets.push({ w: prev ? prev.w : null, r: null, done: false });
  save();
  nav.refresh();
});
on('set-del', (d) => {
  cur.items[+d.i].sets.splice(+d.j, 1);
  save();
  nav.refresh();
});
on('w-notes', (d, el) => { cur.notes = el.value; save(); });
on('w-add', () => { setPickCtx({ kind: 'workout', id: cur.id }); nav.go('#/pick'); });

on('item-menu', (d) => {
  const i = +d.i, it = cur.items[i];
  openSheet(`<div class="menu">
    <button data-act="item-do" data-op="view" data-i="${i}">${icon('book')} How to do it &amp; history</button>
    ${i > 0 ? `<button data-act="item-do" data-op="up" data-i="${i}">${icon('up')} Move up</button>` : ''}
    ${i < cur.items.length - 1 ? `<button data-act="item-do" data-op="down" data-i="${i}">${icon('down')} Move down</button>` : ''}
    <button class="danger" data-act="item-do" data-op="remove" data-i="${i}">${icon('trash')} Remove from workout</button>
  </div>`, { title: exOf(it).name });
});
on('item-do', async (d) => {
  const i = +d.i;
  const items = cur.items;
  await closeSheet();
  if (d.op === 'view') return nav.go(`#/ex/${encodeURIComponent(items[i].exId)}`);
  if (d.op === 'up') [items[i - 1], items[i]] = [items[i], items[i - 1]];
  if (d.op === 'down') [items[i + 1], items[i]] = [items[i], items[i + 1]];
  if (d.op === 'remove') items.splice(i, 1);
  save();
  nav.refresh();
});

on('w-edit', () => {
  const w = cur;
  openSheet(`<form class="form" data-submit="w-edit-save">
    <label>Which day<select name="dayType">${dayOptions(w.dayType)}</select></label>
    <label>Date<input type="date" name="date" value="${w.date}" required></label>
    <div class="grid2">
      <label>Start time<input type="time" name="start" value="${w.start || ''}"></label>
      <label>End time<input type="time" name="end" value="${w.end || ''}"></label>
    </div>
    <p class="muted small">Times are optional — leave them empty if you don't want to track the time period.</p>
    <div class="btn-row">
      <button type="button" class="btn" data-act="w-clear-time">Clear times</button>
      <button class="btn primary">Save</button>
    </div>
  </form>`, { title: 'Workout details' });
});
on('w-clear-time', (d, el) => {
  const form = el.closest('form');
  form.querySelector('[name=start]').value = '';
  form.querySelector('[name=end]').value = '';
});
on('w-edit-save', async (d, form) => {
  const f = fields(form);
  if (!f.date) return;
  Object.assign(cur, { dayType: f.dayType, date: f.date, start: f.start || null, end: f.end || null });
  save();
  await closeSheet();
  nav.refresh();
});

on('w-menu', () => {
  openSheet(`<div class="menu">
    <button data-act="w-edit">${icon('edit')} Edit day, date &amp; time</button>
    ${cur.dayType !== 'other' && cur.items.length ? `<button data-act="w-save-plan">${icon('star')} Save these exercises as my ${esc(dayName(cur.dayType))} plan</button>` : ''}
    <button class="danger" data-act="w-delete">${icon('trash')} Delete workout</button>
  </div>`, { title: 'Workout' });
});
const planFromWorkout = (w) => w.items.filter((it) => getEx(it.exId)).map((it) => ({ exId: it.exId, sets: Math.max(1, it.sets.length) }));
on('w-save-plan', async () => {
  setPlan(cur.dayType, planFromWorkout(cur));
  await closeSheet();
  toast(`Saved as your ${dayName(cur.dayType)} plan`);
});
on('w-delete', () => {
  confirmSheet('Delete this workout and all its sets?', 'Delete', () => {
    del('workouts', cur.id);
    stopRest();
    nav.backTo('#/train');
  });
});
on('w-reopen', () => { cur.finished = false; save(); nav.refresh(); });

on('w-finish', () => {
  const w = cur;
  const st = workoutStats(w);
  const unticked = w.items.reduce((n, it) => n + it.sets.filter((x) => !x.done && x.r > 0).length, 0);
  const hasPlan = getPlan(w.dayType).length > 0;
  const canPlan = w.dayType !== 'other' && w.items.length > 0;
  openSheet(`<div class="finish">
    <div class="stat-row">
      <div><span class="stat">${st.exercises}</span><span class="muted small">exercises</span></div>
      <div><span class="stat">${st.sets}</span><span class="muted small">sets</span></div>
      <div><span class="stat">${thousands(st.volume)}</span><span class="muted small">${esc(settings().unit)} lifted</span></div>
    </div>
    ${unticked ? `<label class="check-line"><input type="checkbox" name="tick" checked> Count ${unticked} filled-in set${unticked > 1 ? 's' : ''} I forgot to tick</label>` : ''}
    ${canPlan ? `<label class="check-line"><input type="checkbox" name="plan" ${hasPlan ? '' : 'checked'}> ${hasPlan ? 'Update' : 'Save as'} my ${esc(dayName(w.dayType))} plan with these exercises</label>` : ''}
    ${st.sets ? '' : '<p class="muted small">No sets ticked yet — you can still save it and fill it in later.</p>'}
    <div class="btn-row">
      <button class="btn" data-act="sheet-close">Keep going</button>
      <button class="btn primary" data-act="w-finish-ok">Finish</button>
    </div>
  </div>`, { title: 'Finish workout?' });
});
on('w-finish-ok', async (d, el) => {
  const f = fields(el.closest('.finish'));
  const w = cur;
  for (const it of w.items) {
    if (f.tick) for (const x of it.sets) if (!x.done && x.r > 0) x.done = true;
    it.sets = it.sets.filter((x) => x.done || x.r != null || x.w != null);
  }
  if (f.plan) setPlan(w.dayType, planFromWorkout(w));
  w.items = w.items.filter((it) => it.sets.length);
  w.finished = true;
  if (w.start && !w.end && w.date === todayStr()) w.end = nowHM();
  save();
  stopRest();
  await closeSheet();
  toast('Workout saved. Nice work!');
  nav.backTo('#/train');
});

// ---------- plans ----------
export function planView(dayId) {
  const s = settings();
  if (!dayId) {
    return {
      title: 'My plans', tab: 'train', back: '#/train',
      html: `<p class="muted small lead">A plan is the list of exercises you want to do on each day of your split. Starting that day loads it automatically, with your previous weights.</p>
        ${s.split.map((d) => {
    const plan = getPlan(d.id).filter((p) => getEx(p.exId));
    return `<a class="card plan-card" href="#/plan/${encodeURIComponent(d.id)}" style="--c:${dayColor(d.id)}">
            <div class="hist-top"><span>${dayBadge(d.id)} <span class="muted small">${esc(KIND_LABEL[d.kind] || '')}</span></span>${icon('right')}</div>
            <div class="small ${plan.length ? '' : 'muted'}">${plan.length ? esc(plan.map((p) => getEx(p.exId).name).join(', ')) : 'No exercises yet — tap to build it'}</div>
          </a>`;
  }).join('')}
        <a class="btn block ghost" href="#/settings">${icon('gear')} Rename or change split days</a>`,
    };
  }
  const day = splitDay(dayId);
  if (!day) return { redirect: '#/plan' };
  const plan = getPlan(dayId);
  const rows = plan.map((p, i) => {
    const ex = getEx(p.exId);
    if (!ex) return '';
    return `<div class="plan-row">
      <a href="#/ex/${encodeURIComponent(ex.id)}">${thumbImg(ex)}</a>
      <span class="ex-txt"><b>${esc(ex.name)}</b><span class="muted small">${esc(repText(ex))} · ${esc(ex.gear)}</span>
        <span class="stepper"><button data-act="plan-sets" data-i="${i}" data-d="-1" aria-label="Fewer sets">${icon('minus')}</button><b>${p.sets} sets</b><button data-act="plan-sets" data-i="${i}" data-d="1" aria-label="More sets">${icon('plus')}</button></span>
      </span>
      <span class="plan-ctl">
        <button class="icon-btn sm" data-act="plan-move" data-i="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move up">${icon('up')}</button>
        <button class="icon-btn sm" data-act="plan-move" data-i="${i}" data-d="1" ${i === plan.length - 1 ? 'disabled' : ''} aria-label="Move down">${icon('down')}</button>
        <button class="icon-btn sm danger" data-act="plan-remove" data-i="${i}" aria-label="Remove">${icon('x')}</button>
      </span>
    </div>`;
  }).join('');
  const totalSets = plan.reduce((a, p) => a + p.sets, 0);
  return {
    title: `${day.name} plan`, tab: 'train', back: '#/plan',
    html: `<p class="muted small lead">${esc(KIND_LABEL[day.kind] || '')} · ${plan.length} exercises · ${totalSets} sets</p>
      <div class="card plan-list" data-day="${esc(dayId)}">${rows || empty('Nothing planned yet', 'Add exercises by muscle group.')}</div>
      <button class="btn primary block" data-act="plan-add" data-day="${esc(dayId)}">${icon('plus')} Add exercise</button>`,
  };
}
const planDay = () => $('.plan-list')?.dataset.day;
on('plan-add', (d) => { setPickCtx({ kind: 'plan', id: d.day }); nav.go('#/pick'); });
on('plan-sets', (d) => {
  const day = planDay(), plan = getPlan(day);
  plan[+d.i].sets = Math.min(10, Math.max(1, plan[+d.i].sets + +d.d));
  setPlan(day, plan);
  nav.refresh();
});
on('plan-move', (d) => {
  const day = planDay(), plan = getPlan(day), i = +d.i, j = i + +d.d;
  if (j < 0 || j >= plan.length) return;
  [plan[i], plan[j]] = [plan[j], plan[i]];
  setPlan(day, plan);
  nav.refresh();
});
on('plan-remove', (d) => {
  const day = planDay(), plan = getPlan(day);
  plan.splice(+d.i, 1);
  setPlan(day, plan);
  nav.refresh();
});
