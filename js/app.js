// App entry: boot, hash router, header + tab bar.

import { $, esc, icon, fmtClock } from './util.js';
import { load } from './store.js';
import { loadExercises } from './exercises.js';
import { initEvents, nav, on, forceHideSheet, isSheetOpen } from './ui.js';
import { initCharts } from './charts.js';
import { registerSW, cacheImages } from './offline.js';
import { todayView } from './views/today.js';
import { trainView, workoutView, planView } from './views/train.js';
import { pickView, exView } from './views/library.js';
import { foodView, foodAddView } from './views/food.js';
import { moveView } from './views/move.js';
import { statsView } from './views/stats.js';
import { settingsView } from './views/settings.js';

const VIEWS = {
  '': todayView, today: todayView,
  train: trainView, w: workoutView, plan: planView, pick: pickView, ex: exView,
  food: foodView, 'food-add': foodAddView,
  move: moveView, stats: statsView, settings: settingsView,
};
const TABS = [
  ['today', 'Today', 'home'], ['train', 'Train', 'dumbbell'], ['food', 'Food', 'food'],
  ['move', 'Move', 'pulse'], ['stats', 'Stats', 'chart'],
];

// Our own record of the in-app history, so "back" and "back to the workout" behave
// like a native app instead of piling up browser history entries.
const stack = [];
const scrollMem = new Map();
let currentHash = null;
let fallbackBack = null;

const norm = (h) => '#/' + String(h || '').replace(/^#\/?/, '');

function render(keepScroll = false) {
  const view = $('#view');
  const hash = norm(location.hash);
  const [name, ...args] = hash.slice(2).split('/').map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  const fn = VIEWS[name] || todayView;
  let out;
  try {
    out = fn(...args);
  } catch (err) {
    console.error(err);
    out = { title: 'Split', tab: 'today', html: `<div class="empty"><p>Something went wrong on this screen.</p><p class="muted small">${esc(err.message)}</p><a class="btn" href="#/today">Back to Today</a></div>` };
  }
  if (out.redirect) { location.replace(out.redirect); return; }

  const prevScroll = view.scrollTop;
  fallbackBack = out.back || null;
  $('#top').innerHTML = `${out.back ? `<button class="icon-btn" data-act="nav-back" aria-label="Back">${icon('back')}</button>` : '<span class="top-pad"></span>'}
    <h1>${esc(out.title)}</h1>
    <span class="top-right">${out.right || ''}</span>`;
  view.innerHTML = out.html;
  $('#tabs').innerHTML = TABS.map(([id, label, ic]) =>
    `<a href="#/${id}" class="${out.tab === id ? 'on' : ''}" ${out.tab === id ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a>`).join('');
  document.title = out.title === 'Split' ? 'Split' : `${out.title} · Split`;
  view.scrollTop = keepScroll ? prevScroll : (scrollMem.get(hash) || 0);
  out.onMount?.();
  tickElapsed();
}

function onHashChange() {
  const hash = norm(location.hash);
  if (isSheetOpen()) forceHideSheet();
  if (currentHash) scrollMem.set(currentHash, $('#view').scrollTop);
  const at = stack.lastIndexOf(hash);
  if (at >= 0 && at === stack.length - 2) {
    stack.pop(); // went back one step: keep remembered scroll
  } else if (at >= 0 && at < stack.length - 1) {
    stack.length = at + 1; // jumped back several steps
  } else if (stack[stack.length - 1] !== hash) {
    stack.push(hash);
    scrollMem.delete(hash); // fresh visit starts at the top
  }
  currentHash = hash;
  render();
}

nav.refresh = (resetScroll = false) => render(!resetScroll);
nav.go = (hash) => { location.hash = hash; };
/** Return to a screen that is (probably) below us in history, without stacking a new entry. */
nav.backTo = (hash) => {
  const target = norm(hash);
  const at = stack.lastIndexOf(target);
  if (at >= 0 && at < stack.length - 1) history.go(at - (stack.length - 1));
  else if (stack.length > 1) location.replace(target);
  else location.hash = target;
};

on('nav-back', () => {
  if (stack.length > 1) history.back();
  else if (fallbackBack) location.replace(fallbackBack);
});

// live "time in the gym" chip on the workout screen
function tickElapsed() {
  const el = $('#elapsed');
  if (!el) return;
  const [h, m] = el.dataset.start.split(':').map(Number);
  const start = new Date();
  start.setHours(h, m, 0, 0);
  let sec = (Date.now() - start.getTime()) / 1000;
  if (sec < 0) sec += 86400;
  el.querySelector('span').textContent = fmtClock(sec);
}

async function boot() {
  initEvents();
  initCharts();
  await load();
  try {
    await loadExercises();
  } catch (err) {
    console.error(err);
    $('#view').innerHTML = '<div class="empty"><p>Could not load the exercise library.</p><p class="muted small">Check your connection and reload.</p></div>';
    return;
  }
  window.addEventListener('hashchange', onHashChange);
  onHashChange();
  setInterval(tickElapsed, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tickElapsed(); });

  registerSW();
  // Quietly save exercise photos for offline use once the app is installed/controlled.
  if (navigator.serviceWorker?.controller || window.matchMedia?.('(display-mode: standalone)').matches) {
    setTimeout(() => cacheImages().catch(() => {}), 4000);
  }
}

boot();
