// Stats tab: training calendar, day details and trends.

import { esc, icon, todayStr, addDays, weekStart, relDate, shortDate, dowLetter, dateStr, MONTHS, fmt, thousands, minutesBetween, fmtDuration } from '../util.js';
import { all, day } from '../store.js';
import { foodTotals, groupVolume, workoutStats, weekStreak } from '../logic.js';
import { exMap, GROUPS } from '../exercises.js';
import { on, nav, settings, dayColor, dayBadge, empty } from '../ui.js';
import { lineChart, barChart, hbars, SERIES } from '../charts.js';
import { setFoodDate } from './food.js';
import { setMoveDate } from './move.js';

let month = todayStr().slice(0, 7); // YYYY-MM
let sel = todayStr();

export function statsView() {
  const s = settings(), today = todayStr();
  const workouts = all('workouts');
  const cardio = all('cardio');
  const food = all('food');

  // ---- calendar ----
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  const daysIn = new Date(y, m, 0).getDate();
  const byDate = {};
  for (const w of workouts) (byDate[w.date] ||= []).push(w);
  const cardioDates = new Set(cardio.map((c) => c.date));
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<span class="cal-cell blank"></span>';
  for (let dn = 1; dn <= daysIn; dn++) {
    const ds = dateStr(new Date(y, m - 1, dn));
    const dots = (byDate[ds] || []).map((w) => `<i style="background:${dayColor(w.dayType)}"></i>`).join('')
      + (cardioDates.has(ds) ? '<i class="cardio"></i>' : '');
    cells += `<button class="cal-cell ${ds === today ? 'today' : ''} ${ds === sel ? 'sel' : ''}" data-act="cal-pick" data-d="${ds}" aria-label="${esc(relDate(ds))}"><span>${dn}</span><span class="cal-dots">${dots}</span></button>`;
  }
  const monthCount = workouts.filter((w) => w.date.startsWith(month) && w.finished).length;
  const legend = [...s.split.map((d) => `<span><i style="background:${dayColor(d.id)}"></i>${esc(d.name)}</span>`),
    '<span><i class="cardio"></i>Cardio</span>'].join('');

  // ---- selected day ----
  const dWorkouts = byDate[sel] || [];
  const dDay = day(sel);
  const dFood = foodTotals(food.filter((e) => e.date === sel));
  const dCardio = cardio.filter((c) => c.date === sel);
  const dayHtml = `<section class="card">
      <div class="card-head"><h3>${esc(relDate(sel))}</h3></div>
      ${dWorkouts.map((w) => {
    const st = workoutStats(w), dur = minutesBetween(w.start, w.end);
    return `<a class="entry" href="#/w/${w.id}"><span class="entry-txt"><span>${dayBadge(w.dayType)}</span><span class="muted small">${w.start ? esc(w.start + (w.end ? '–' + w.end : '')) + ' · ' : ''}${dur ? fmtDuration(dur) + ' · ' : ''}${st.exercises} exercises · ${st.sets} sets</span></span>${icon('right')}</a>`;
  }).join('') || '<p class="muted small">No workout on this day.</p>'}
      <div class="day-grid">
        <button data-act="stats-go" data-to="move"><span class="stat">${dDay.steps ? thousands(dDay.steps) : '–'}</span><span class="muted small">steps</span></button>
        <button data-act="stats-go" data-to="food"><span class="stat">${dFood.kcal ? thousands(dFood.kcal) : '–'}</span><span class="muted small">kcal eaten</span></button>
        <button data-act="stats-go" data-to="food"><span class="stat">${dFood.p ? Math.round(dFood.p) : '–'}</span><span class="muted small">g protein</span></button>
        <button data-act="stats-go" data-to="move"><span class="stat">${dDay.weight ? fmt(dDay.weight, 1) : '–'}</span><span class="muted small">${esc(s.unit)} body weight</span></button>
      </div>
      ${dCardio.length ? `<p class="muted small">Cardio: ${dCardio.reduce((a, c) => a + c.minutes, 0)} min</p>` : ''}
    </section>`;

  // ---- trends ----
  const ws = weekStart(today);
  const vol = groupVolume(workouts, exMap(), ws, addDays(ws, 6));
  const volItems = GROUPS.map((g) => ({ label: g.name, value: vol[g.id] || 0 }));
  const anyVol = volItems.some((v) => v.value > 0);

  const weeks = Array.from({ length: 8 }, (_, i) => addDays(ws, (i - 7) * 7));
  const perWeek = weeks.map((w) => ({
    x: `Week of ${shortDate(w)}`, short: shortDate(w).split(' ')[0],
    y: workouts.filter((x) => x.finished && x.date >= w && x.date <= addDays(w, 6)).length,
  }));

  const weights = all('days').filter((x) => x.weight > 0).sort((a, b) => a.date.localeCompare(b.date)).slice(-60);
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const kcalPts = last14.map((dt) => ({ x: relDate(dt), short: dowLetter(dt), y: Math.round(foodTotals(food.filter((e) => e.date === dt)).kcal) }));
  const protPts = last14.map((dt) => ({ x: relDate(dt), short: dowLetter(dt), y: Math.round(foodTotals(food.filter((e) => e.date === dt)).p) }));

  const done = workouts.filter((w) => w.finished);
  const streak = weekStreak(workouts, today, s.split.length);

  return {
    title: 'Stats', tab: 'stats',
    html: `<div class="tiles">
        <div class="tile"><span class="stat">${done.length}</span><span class="muted small">workouts logged</span></div>
        <div class="tile"><span class="stat">${monthCount}</span><span class="muted small">this month</span></div>
        <div class="tile"><span class="stat">${streak}</span><span class="muted small">full weeks in a row</span></div>
      </div>
      <section class="card cal">
        <div class="cal-head">
          <button class="icon-btn" data-act="cal-month" data-d="-1" aria-label="Previous month">${icon('back')}</button>
          <b>${MONTHS[m - 1]} ${y}</b>
          <button class="icon-btn" data-act="cal-month" data-d="1" aria-label="Next month">${icon('right')}</button>
        </div>
        <div class="cal-grid cal-dow">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l) => `<span>${l}</span>`).join('')}</div>
        <div class="cal-grid">${cells}</div>
        <div class="legend">${legend}</div>
      </section>
      ${dayHtml}
      <section class="card">
        <h3>Sets per muscle group · this week</h3>
        ${anyVol ? hbars(volItems, { unit: 'sets', max: Math.max(12, ...volItems.map((v) => v.value)) }) + '<p class="muted small">A good target for growth is roughly 10–20 hard sets per muscle group per week.</p>'
    : empty('No sets logged this week yet')}
      </section>
      <section class="card">
        <h3>Workouts per week</h3>
        ${done.length ? barChart(perWeek, { unit: 'workouts', goal: s.split.length, color: SERIES[0] }) : empty('Finish a workout to start the chart')}
      </section>
      <section class="card">
        <h3>Body weight</h3>
        ${weights.length > 1 ? lineChart(weights.map((w) => ({ x: shortDate(w.date), y: w.weight })), { unit: s.unit })
    : empty(weights.length ? 'One weigh-in so far' : 'No weigh-ins yet', 'Log your weight under Move a few times a week to see the trend.')}
      </section>
      <section class="card">
        <h3>Calories · last 14 days</h3>
        ${kcalPts.some((p) => p.y) ? barChart(kcalPts, { unit: 'kcal', goal: s.goals.kcal, color: SERIES[1] }) : empty('No food logged yet')}
      </section>
      <section class="card">
        <h3>Protein · last 14 days</h3>
        ${protPts.some((p) => p.y) ? barChart(protPts, { unit: 'g', goal: s.goals.protein, color: SERIES[0] }) : empty('No food logged yet')}
      </section>`,
  };
}

on('cal-pick', (d) => { sel = d.d; nav.refresh(); });
on('cal-month', (d) => {
  const [y, m] = month.split('-').map(Number);
  const nd = new Date(y, m - 1 + +d.d, 1);
  month = dateStr(nd).slice(0, 7);
  nav.refresh();
});
on('stats-go', (d) => {
  if (d.to === 'food') { setFoodDate(sel); nav.go('#/food'); } else { setMoveDate(sel); nav.go('#/move'); }
});
