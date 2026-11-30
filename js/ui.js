// UI plumbing shared by every screen: action registry, sheets, toasts, rest timer, small widgets.

import { $, esc, icon, fmtClock, clamp } from './util.js';
import { kv, setKv } from './store.js';
import { mergeSettings, SPLIT_COLORS } from './logic.js';

// ---------- settings ----------
let cache = null;
export function settings() {
  if (!cache) cache = mergeSettings(kv('settings'));
  return cache;
}
export function saveSettings(patch = {}) {
  Object.assign(settings(), patch);
  setKv('settings', cache);
}
export const dropSettingsCache = () => { cache = null; };

export const splitDay = (id) => settings().split.find((d) => d.id === id);
export const dayName = (id) => splitDay(id)?.name || 'Other';
export function dayColor(id) {
  const i = settings().split.findIndex((d) => d.id === id);
  return i < 0 ? '#8b93a3' : SPLIT_COLORS[i % SPLIT_COLORS.length];
}
export const KIND_LABEL = { upper: 'Upper body', lower: 'Lower body', full: 'Full body', other: 'Anything' };
export const dayBadge = (id) =>
  `<span class="badge" style="--c:${dayColor(id)}">${esc(dayName(id))}</span>`;

// ---------- actions (event delegation) ----------
const actions = {};
/** Register a handler: on('name', (dataset, element, event) => ...) */
export const on = (name, fn) => { actions[name] = fn; };

function run(name, el, e) {
  const fn = actions[name];
  if (!fn) return console.warn('no handler for', name);
  try {
    const r = fn(el.dataset, el, e);
    if (r && r.catch) r.catch((err) => { console.error(err); toast('Something went wrong'); });
  } catch (err) {
    console.error(err);
    toast('Something went wrong');
  }
}

export function initEvents() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    e.preventDefault();
    run(el.dataset.act, el, e);
  });
  for (const type of ['input', 'change']) {
    document.addEventListener(type, (e) => {
      const el = e.target.closest(`[data-${type}]`);
      if (el) run(el.dataset[type], el, e);
    });
  }
  document.addEventListener('submit', (e) => {
    const el = e.target.closest('[data-submit]');
    if (!el) return;
    e.preventDefault();
    run(el.dataset.submit, el, e);
  });
  window.addEventListener('popstate', () => {
    if (sheetOpen) hideSheet();
  });
}

/** Values of all named fields inside an element. */
export function fields(el) {
  const out = {};
  for (const f of el.querySelectorAll('[name]')) {
    if (f.type === 'checkbox') out[f.name] = f.checked;
    else if (f.type === 'radio') { if (f.checked) out[f.name] = f.value; }
    else out[f.name] = f.value;
  }
  return out;
}

// ---------- navigation hooks (wired by app.js) ----------
export const nav = { refresh: () => {}, go: (h) => { location.hash = h; }, backTo: (h) => { location.hash = h; } };

// ---------- sheets ----------
let sheetOpen = false;
let afterClose = null;
let sheetCleanup = null;

export function openSheet(html, { title = '', onClose = null } = {}) {
  const root = $('#sheet-root');
  if (sheetCleanup) { try { sheetCleanup(); } catch { /* ignore */ } }
  sheetCleanup = onClose;
  root.innerHTML = `<div class="sheet-backdrop" data-act="sheet-close"></div>
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="sheet-grip"></div>
      ${title ? `<h2 class="sheet-title">${esc(title)}</h2>` : ''}
      <div class="sheet-body">${html}</div>
    </div>`;
  root.classList.add('open');
  if (!sheetOpen) history.pushState({ sheet: true }, '');
  sheetOpen = true;
  const af = root.querySelector('[data-autofocus]');
  if (af) setTimeout(() => { af.focus(); af.select?.(); }, 60);
}

function hideSheet() {
  const root = $('#sheet-root');
  root.classList.remove('open');
  root.innerHTML = '';
  sheetOpen = false;
  if (sheetCleanup) { try { sheetCleanup(); } catch { /* ignore */ } }
  sheetCleanup = null;
  const fn = afterClose;
  afterClose = null;
  if (fn) fn();
}

/** Close the sheet; resolves once browser history has settled, so it is safe to navigate after. */
export function closeSheet() {
  if (!sheetOpen) return Promise.resolve();
  return new Promise((resolve) => {
    afterClose = resolve;
    history.back();
  });
}
export const isSheetOpen = () => sheetOpen;
/** Drop the sheet without touching history (used when the route changes underneath it). */
export function forceHideSheet() { if (sheetOpen) hideSheet(); }

export function confirmSheet(message, okLabel, fn, { danger = true } = {}) {
  pendingConfirm = fn;
  openSheet(`<p class="confirm-msg">${esc(message)}</p>
    <div class="btn-row">
      <button class="btn" data-act="sheet-close">Cancel</button>
      <button class="btn ${danger ? 'danger' : 'primary'}" data-act="confirm-ok">${esc(okLabel)}</button>
    </div>`);
}
let pendingConfirm = null;
on('sheet-close', () => closeSheet());
on('confirm-ok', async () => {
  const fn = pendingConfirm;
  pendingConfirm = null;
  await closeSheet();
  if (fn) await fn();
});

// ---------- toast ----------
let toastTimer = null;
export function toast(msg, ms = 2600) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------- rest timer ----------
const rest = { end: 0, total: 0, tick: null };

function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    [0, 0.22].forEach((t) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880;
      o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.18);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.2);
    });
    setTimeout(() => ctx.close(), 800);
  } catch { /* sound is optional */ }
}

function drawRest() {
  const el = $('#rest');
  if (!el) return;
  const left = (rest.end - Date.now()) / 1000;
  if (!rest.end || left <= -4) {
    el.classList.remove('show');
    el.innerHTML = '';
    clearInterval(rest.tick);
    rest.tick = null;
    rest.end = 0;
    return;
  }
  const done = left <= 0;
  const pct = done ? 100 : clamp(100 - (left / rest.total) * 100, 0, 100);
  el.classList.add('show');
  el.classList.toggle('done', done);
  el.innerHTML = `<div class="rest-bar" style="width:${pct}%"></div>
    <div class="rest-row">
      <span class="rest-label">${icon('clock')} ${done ? 'Rest over — next set!' : 'Rest'}</span>
      <span class="rest-time">${done ? '' : fmtClock(Math.ceil(left))}</span>
      ${done ? '' : '<button class="btn small" data-act="rest-add">+30s</button>'}
      <button class="btn small" data-act="rest-skip">${done ? 'OK' : 'Skip'}</button>
    </div>`;
}

// A page can't run, beep or vibrate while the screen is off, so the service worker
// raises the end-of-rest notification (with vibration). It skips it when the app is
// on screen, because then the page beeps and vibrates itself.
const VIBE = [400, 150, 400, 150, 400];

function swPost(msg) {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.ready.then((r) => r.active?.postMessage(msg)).catch(() => {});
}
/** 'granted' | 'denied' | 'default' | 'unsupported' */
export const notifyState = () =>
  ('Notification' in window && 'serviceWorker' in navigator ? Notification.permission : 'unsupported');
/** Ask for notification permission (must be called from a tap). */
export async function askNotify() {
  saveSettings({ notifyAsked: true });
  if (notifyState() !== 'default') return notifyState();
  try { return await Notification.requestPermission(); } catch { return notifyState(); }
}
/** Have the service worker alert at `at` (ms timestamp) if notifications are allowed. */
export function scheduleAlert(at) {
  if (notifyState() === 'granted') swPost({ type: 'rest', at });
}
const cancelAlert = () => swPost({ type: 'rest-cancel' });

export function startRest(seconds) {
  rest.total = seconds;
  rest.end = Date.now() + seconds * 1000;
  rest.fired = false;
  clearInterval(rest.tick);
  rest.tick = setInterval(() => {
    if (!rest.fired && Date.now() >= rest.end) {
      rest.fired = true;
      // only alert here when on screen and on time; otherwise the notification did it
      if (!document.hidden && Date.now() - rest.end < 3000) {
        try { navigator.vibrate?.(VIBE); } catch { /* optional */ }
        beep();
      }
    }
    drawRest();
  }, 250);
  drawRest();
  if (!settings().restAlert) return;
  if (notifyState() === 'default' && !settings().notifyAsked) {
    toast('Allow notifications so the rest timer can alert you with the screen off', 4000);
    askNotify().then(() => scheduleAlert(rest.end));
  } else {
    scheduleAlert(rest.end);
  }
}
export function stopRest() { rest.end = 0; cancelAlert(); drawRest(); }
on('rest-skip', stopRest);
on('rest-add', () => {
  rest.end += 30000; rest.total += 30;
  if (settings().restAlert) scheduleAlert(rest.end);
  drawRest();
});

// ---------- widgets ----------

/** Circular progress ring with centred content. */
export function ring(pct, { size = 120, stroke = 10, color = 'var(--accent)', inner = '', overWarn = false } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const p = clamp(pct || 0, 0, 1);
  const over = overWarn && pct > 1.05; // only budgets (calories) warn when exceeded
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${Math.round((pct || 0) * 100)}%">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${stroke}"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${over ? 'var(--warn)' : color}" stroke-width="${stroke}"
        stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>
    <div class="ring-in">${inner}</div>
  </div>`;
}

/** Labelled progress bar: "Protein 92 / 140 g". */
export function bar(label, value, goal, color, unit = 'g') {
  const pct = goal ? clamp(value / goal, 0, 1) * 100 : 0;
  return `<div class="pbar">
    <div class="pbar-top"><span>${esc(label)}</span><span><b>${Math.round(value)}</b> / ${Math.round(goal)} ${unit}</span></div>
    <div class="pbar-track"><div class="pbar-fill" style="width:${pct}%;background:${color}"></div></div>
  </div>`;
}

export const empty = (text, sub = '') =>
  `<div class="empty"><p>${esc(text)}</p>${sub ? `<p class="muted small">${esc(sub)}</p>` : ''}</div>`;

/** Date switcher used by Food and Move: ‹ Today › */
export function dateNav(date, label, act) {
  return `<div class="date-nav">
    <button class="icon-btn" data-act="${act}" data-d="-1" aria-label="Previous day">${icon('back')}</button>
    <label class="date-label">${esc(label)}
      <input type="date" value="${date}" data-change="${act}-pick" aria-label="Pick a date">
    </label>
    <button class="icon-btn" data-act="${act}" data-d="1" aria-label="Next day">${icon('right')}</button>
  </div>`;
}
