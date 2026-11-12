// Today tab: one-glance summary of training, food, steps and weight.

import { esc, icon, todayStr, fmtDate, relDate, fmt, thousands, shortDate } from '../util.js';
import { all, day, setDay } from '../store.js';
import { sortWorkouts, weekStatus, nextDay, workoutStats, foodTotals, mealForHour, profileComplete, calcProfile } from '../logic.js';
import { on, settings, saveSettings, nav, dayName, dayColor, KIND_LABEL, ring, bar } from '../ui.js';
import { getPlan } from './library.js';
import { SERIES } from '../charts.js';

let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvt = e;
  if (location.hash.replace(/^#\/?/, '') === '' || location.hash === '#/today') nav.refresh();
});
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;

export function todayView() {
  const s = settings(), g = s.goals, today = todayStr();
  const workouts = all('workouts');
  const active = sortWorkouts(workouts).find((w) => !w.finished);
  const status = weekStatus(workouts, s.split, today);
  const next = nextDay(workouts, s.split, today);
  const trainedToday = workouts.find((w) => w.date === today && w.finished);
  const weekDone = status.every((x) => x.workout);
  const tot = foodTotals(all('food').filter((e) => e.date === today));
  const d = day(today);
  const steps = d.steps || 0;
  const lastW = all('days').filter((x) => x.weight > 0).sort((a, b) => a.date.localeCompare(b.date)).pop();
  const hour = new Date().getHours();
  const hello = hour < 5 ? 'Still up?' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  let train;
  if (active) {
    train = `<a class="today-main" href="#/w/${active.id}" style="--c:${dayColor(active.dayType)}">
      <span class="resume-ic">${icon('play')}</span>
      <span><b>Continue ${esc(dayName(active.dayType))}</b><span class="muted small">${workoutStats(active).sets} sets logged · ${esc(relDate(active.date))}</span></span>${icon('right')}</a>`;
  } else if (trainedToday) {
    const st = workoutStats(trainedToday);
    train = `<a class="today-main" href="#/w/${trainedToday.id}" style="--c:${dayColor(trainedToday.dayType)}">
      <span class="resume-ic done">${icon('check')}</span>
      <span><b>${esc(dayName(trainedToday.dayType))} done</b><span class="muted small">${st.exercises} exercises · ${st.sets} sets today</span></span>${icon('right')}</a>`;
  } else {
    const planned = getPlan(next.id).length;
    train = `<button class="today-main" data-act="w-start" data-day="${esc(next.id)}" style="--c:${dayColor(next.id)}">
      <span class="resume-ic">${icon('play')}</span>
      <span><b>${weekDone ? 'Week complete — extra' : 'Next up:'} ${esc(next.name)}</b><span class="muted small">${esc(KIND_LABEL[next.kind] || '')}${planned ? ` · ${planned} exercises planned` : ' · tap to start'}</span></span>${icon('right')}</button>`;
  }

  return {
    title: 'Split', tab: 'today',
    right: `<a class="icon-btn" href="#/settings" aria-label="Settings">${icon('gear')}</a>`,
    html: `<div class="hello"><h2>${hello}</h2><span class="muted">${esc(fmtDate(today))}</span></div>
      ${!profileComplete(calcProfile(s)) && !s.onboarded ? `<section class="card setup">
        <p><b>Set your targets</b></p>
        <p class="muted small">Add your height, weight and goal and the app works out calories, protein and step targets for you.</p>
        <div class="btn-row"><button class="btn" data-act="setup-skip">Later</button><a class="btn primary" href="#/settings">Set up (1 min)</a></div>
      </section>` : ''}
      ${installEvt && !standalone() ? `<section class="card setup"><p><b>Install the app</b></p><p class="muted small">Add Split to your home screen — it opens full screen and works offline.</p><button class="btn primary block" data-act="install">Install</button></section>` : ''}

      <section class="card">
        <div class="card-head"><h3>${icon('dumbbell')} Training</h3><a class="muted small" href="#/train">${status.filter((x) => x.workout).length} / ${s.split.length} this week</a></div>
        ${train}
        <div class="split-dots">${status.map(({ day: sd, workout }) => `<span class="${workout ? 'on' : ''}" style="--c:${dayColor(sd.id)}">${workout ? icon('check') : ''}${esc(sd.name)}</span>`).join('')}</div>
      </section>

      <section class="card">
        <div class="card-head"><h3>${icon('food')} Food</h3><a class="muted small" href="#/food/${today}">Open diary</a></div>
        <div class="today-food">
          ${ring(g.kcal ? tot.kcal / g.kcal : 0, { size: 104, stroke: 9, overWarn: true, inner: `<span class="ring-mid">${thousands(Math.abs(g.kcal - tot.kcal))}</span><span class="muted small">kcal ${g.kcal - tot.kcal >= 0 ? 'left' : 'over'}</span>` })}
          <div class="food-bars">
            ${bar('Protein', tot.p, g.protein, 'var(--m-protein)')}
            ${bar('Carbs', tot.c, g.carbs, 'var(--m-carbs)')}
            ${bar('Fat', tot.f, g.fat, 'var(--m-fat)')}
          </div>
        </div>
        <a class="btn small block" href="#/food-add/${today}/${mealForHour(hour)}">${icon('plus')} Add food</a>
      </section>

      <section class="card">
        <div class="card-head"><h3>${icon('pulse')} Steps</h3><a class="muted small" href="#/move">Steps &amp; cardio</a></div>
        <div class="today-food">
          ${ring(g.steps ? steps / g.steps : 0, { size: 104, stroke: 9, color: SERIES[0], inner: `<span class="ring-mid">${thousands(steps)}</span><span class="muted small">/ ${thousands(g.steps)}</span>` })}
          <div class="food-bars">
            <p class="muted small">Type in what your phone or watch shows.</p>
            <div class="chips">${[1000, 2500, 5000].map((n) => `<button class="chip" data-act="today-steps" data-n="${n}">+${thousands(n)}</button>`).join('')}</div>
            <a class="btn small" href="#/move">${icon('edit')} Enter total</a>
          </div>
        </div>
      </section>

      <a class="card weight-link" href="#/move">
        <span>${icon('scale')} <b>Body weight</b></span>
        <span class="muted small">${lastW ? `${fmt(lastW.weight, 1)} ${esc(s.unit)} · ${esc(shortDate(lastW.date))}` : 'Log your first weigh-in'}</span>
        ${icon('right')}
      </a>`,
  };
}

on('setup-skip', () => { saveSettings({ onboarded: true }); nav.refresh(); });
on('install', async () => {
  if (!installEvt) return;
  installEvt.prompt();
  try { await installEvt.userChoice; } catch { /* dismissed */ }
  installEvt = null;
  nav.refresh();
});
on('today-steps', (d) => {
  setDay(todayStr(), { steps: (day(todayStr()).steps || 0) + +d.n });
  nav.refresh();
});
