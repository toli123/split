// Move tab: steps (typed in by hand), cardio sessions and body weight.

import { $, esc, icon, uid, todayStr, addDays, relDate, shortDate, dowLetter, num, fmt, thousands } from '../util.js';
import { all, get, put, del, day, setDay } from '../store.js';
import { CARDIO, cardioKcal, stepsToKm, stepsKcal, calcProfile } from '../logic.js';
import { on, nav, toast, openSheet, closeSheet, fields, settings, saveSettings, ring, dateNav, empty } from '../ui.js';
import { barChart, SERIES } from '../charts.js';

let moveDate = todayStr();
export const setMoveDate = (d) => { moveDate = d; };
const MI = 0.621371;
const distText = (km, s) => (s.dist === 'mi' ? `${fmt(km * MI, 2)} mi` : `${fmt(km, 2)} km`);

export function moveView() {
  const s = settings(), g = s.goals, prof = calcProfile(s);
  const d = day(moveDate);
  const steps = d.steps || 0;
  const km = stepsToKm(steps, prof.heightCm);
  const cardio = all('cardio').filter((c) => c.date === moveDate).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const cardioMin = cardio.reduce((a, c) => a + (c.minutes || 0), 0);

  const last14 = Array.from({ length: 14 }, (_, i) => addDays(todayStr(), i - 13));
  const stepPts = last14.map((dt) => ({ x: relDate(dt), short: dowLetter(dt), y: day(dt).steps || 0 }));
  const anySteps = stepPts.some((p) => p.y > 0);

  const weights = all('days').filter((x) => x.weight > 0).sort((a, b) => a.date.localeCompare(b.date));
  const prevW = weights.filter((x) => x.date < moveDate).pop();
  const lastW = weights[weights.length - 1];

  return {
    title: 'Move', tab: 'move',
    html: `${dateNav(moveDate, relDate(moveDate), 'move-day')}
      <section class="card steps-card">
        ${ring(g.steps ? steps / g.steps : 0, {
    size: 132, stroke: 11, color: SERIES[0],
    inner: `<span class="ring-big">${thousands(steps)}</span><span class="muted small">of ${thousands(g.steps)} steps</span>`,
  })}
        <div class="steps-side">
          <div class="muted small">≈ <b>${distText(km, s)}</b> · ≈ <b>${Math.round(stepsKcal(steps, prof))}</b> kcal</div>
          <form class="inline-form" data-submit="steps-set">
            <input type="number" inputmode="numeric" min="0" step="1" name="steps" placeholder="Total steps" aria-label="Total steps for the day" value="${steps || ''}">
            <button class="btn primary">Save</button>
          </form>
          <div class="chips">${[1000, 2500, 5000].map((n) => `<button class="chip" data-act="steps-add" data-n="${n}">+${thousands(n)}</button>`).join('')}</div>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h3>${icon('pulse')} Cardio</h3><span class="muted small">${cardioMin ? `${cardioMin} min` : ''}</span></div>
        ${cardio.map((c) => `<button class="entry" data-act="cardio-edit" data-id="${c.id}">
          <span class="entry-txt"><b>${esc((CARDIO[c.type] || CARDIO.other).label)}</b><span class="muted small">${c.time ? esc(c.time) + ' · ' : ''}${c.minutes} min${c.km ? ' · ' + distText(c.km, s) : ''}${c.note ? ' · ' + esc(c.note) : ''}</span></span>
          <span class="entry-num"><b>${Math.round(c.kcal || 0)}</b><span class="muted small">kcal</span></span>
        </button>`).join('') || '<p class="muted small">No cardio logged for this day.</p>'}
        <button class="btn small ghost" data-act="cardio-new">${icon('plus')} Add cardio</button>
      </section>

      <section class="card">
        <div class="card-head"><h3>${icon('scale')} Body weight</h3><span class="muted small">${lastW ? `latest ${fmt(lastW.weight, 1)} ${esc(s.unit)} · ${esc(shortDate(lastW.date))}` : ''}</span></div>
        <form class="inline-form" data-submit="weight-set">
          <input type="number" inputmode="decimal" step="any" min="0" name="weight" placeholder="${prevW ? fmt(prevW.weight, 1) : 'Weight'}" value="${d.weight || ''}" aria-label="Body weight in ${esc(s.unit)}">
          <span class="unit">${esc(s.unit)}</span>
          <button class="btn primary">Save</button>
        </form>
        ${d.weight && prevW ? `<p class="muted small">${d.weight === prevW.weight ? 'Same as' : `${d.weight > prevW.weight ? '+' : '−'}${fmt(Math.abs(d.weight - prevW.weight), 1)} ${esc(s.unit)} vs`} ${esc(shortDate(prevW.date))}. See the trend under Stats.</p>` : ''}
      </section>

      <section class="card">
        <h3>Steps · last 14 days</h3>
        ${anySteps ? barChart(stepPts, { unit: 'steps', goal: g.steps, label: '' }) : empty('No steps logged yet', 'Type today’s total above — from your phone or watch.')}
      </section>`,
  };
}

on('move-day', (d) => { moveDate = addDays(moveDate, +d.d); nav.refresh(true); });
on('move-day-pick', (d, el) => { if (el.value) { moveDate = el.value; nav.refresh(true); } });

on('steps-set', (d, form) => {
  const n = num(fields(form).steps);
  setDay(moveDate, { steps: Math.max(0, Math.round(n || 0)) });
  toast('Steps saved');
  nav.refresh();
});
on('steps-add', (d) => {
  setDay(moveDate, { steps: (day(moveDate).steps || 0) + +d.n });
  nav.refresh();
});

on('weight-set', (d, form) => {
  const w = num(fields(form).weight);
  if (!w || w <= 0) { setDay(moveDate, { weight: null }); nav.refresh(); return; }
  setDay(moveDate, { weight: w });
  // keep the profile current so calorie estimates follow your latest weigh-in
  const latest = all('days').filter((x) => x.weight > 0).sort((a, b) => a.date.localeCompare(b.date)).pop();
  if (latest && latest.date === moveDate) {
    const s = settings();
    saveSettings({ profile: { ...s.profile, weight: w } });
  }
  toast('Weight saved');
  nav.refresh();
});

function cardioForm(c) {
  const s = settings();
  const mi = s.dist === 'mi';
  return `<form class="form" data-submit="cardio-save" data-id="${c.id || ''}" data-input="cardio-est">
    <label>Activity<select name="type">${Object.entries(CARDIO).map(([k, v]) => `<option value="${k}" ${k === c.type ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select></label>
    <div class="grid2">
      <label>Minutes<input type="number" inputmode="numeric" min="1" name="minutes" value="${c.minutes || ''}" required data-autofocus></label>
      <label>Distance (${mi ? 'mi' : 'km'}, optional)<input type="number" inputmode="decimal" step="any" min="0" name="dist" value="${c.km ? fmt(mi ? c.km * MI : c.km, 2) : ''}"></label>
      <label>Calories (optional)<input type="number" inputmode="numeric" min="0" name="kcal" value="${c.kcalManual ? c.kcal : ''}" placeholder="auto"></label>
      <label>Time (optional)<input type="time" name="time" value="${c.time || ''}"></label>
    </div>
    <label>Note (optional)<input name="note" maxlength="60" value="${esc(c.note || '')}" placeholder="e.g. treadmill 8% incline"></label>
    <p class="muted small" id="cardio-hint">Leave calories empty and they are estimated from the activity, duration and your body weight.</p>
    <div class="btn-row">
      ${c.id ? `<button type="button" class="btn danger" data-act="cardio-del" data-id="${c.id}">${icon('trash')} Delete</button>` : ''}
      <button class="btn primary">Save</button>
    </div>
  </form>`;
}
on('cardio-new', () => openSheet(cardioForm({ type: 'walk' }), { title: 'Add cardio' }));
on('cardio-edit', (d) => {
  const c = get('cardio', d.id);
  if (c) openSheet(cardioForm(c), { title: 'Edit cardio' });
});
on('cardio-est', (d, form) => {
  const f = fields(form);
  const min = num(f.minutes);
  const input = form.querySelector('[name=kcal]');
  input.placeholder = min ? `≈ ${cardioKcal(f.type, min, calcProfile(settings()).weightKg)}` : 'auto';
});
on('cardio-save', async (d, form) => {
  const f = fields(form), s = settings();
  const minutes = num(f.minutes);
  if (!minutes || minutes <= 0) return toast('Enter the minutes');
  const dist = num(f.dist);
  const manual = num(f.kcal);
  const c = {
    id: d.id || uid(), date: d.id ? get('cardio', d.id).date : moveDate, type: f.type, minutes,
    km: dist > 0 ? (s.dist === 'mi' ? dist / MI : dist) : null,
    kcal: manual != null ? manual : cardioKcal(f.type, minutes, calcProfile(s).weightKg),
    kcalManual: manual != null, time: f.time || null, note: f.note.trim(),
  };
  put('cardio', c);
  await closeSheet();
  nav.refresh();
});
on('cardio-del', async (d) => {
  del('cardio', d.id);
  await closeSheet();
  nav.refresh();
});
