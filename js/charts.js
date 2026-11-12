// Tiny SVG charts (no library). One series per chart, one axis, thin marks,
// endpoint/extreme labels only, and a tap/hover readout for every point.

import { esc, clamp } from './util.js';

export const SERIES = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#9085e9'];

function niceStep(raw) {
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
}
function ticks(min, max, count = 3) {
  if (max === min) { max += 1; min = Math.max(0, min - 1); }
  const step = niceStep((max - min) / count);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 1000; v += step) out.push(Math.round(v * 1000) / 1000);
  return { lo, hi, values: out };
}
const tickLabel = (v, hi) => (hi >= 10000 ? `${Math.round(v / 100) / 10}K` : String(v));
const val = (v) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : String(Math.round(v * 10) / 10));

function frame(inner, pts, { W, H, label, unit, kind, key = '' }) {
  const rows = pts.map((p) => `<tr><td>${esc(p.x)}</td><td>${esc(val(p.y))} ${esc(unit)}</td></tr>`).join('');
  return `<figure class="chart" data-kind="${kind}" data-unit="${esc(unit)}" data-w="${W}" data-pts='${esc(JSON.stringify(pts))}'>
    ${label ? `<figcaption>${esc(label)}</figcaption>` : ''}
    <div class="chart-plot">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label || 'Chart')}">${inner}</svg>
      <div class="chart-tip" hidden></div>
    </div>
    ${key}
    <table class="sr-only"><caption>${esc(label || 'Chart data')}</caption><tbody>${rows}</tbody></table>
  </figure>`;
}

function grid(t, x0, x1, y) {
  return t.values.map((v) => `<line class="grid" x1="${x0}" x2="${x1}" y1="${y(v)}" y2="${y(v)}"/>
    <text class="tick" x="${x0 - 6}" y="${y(v) + 3.5}" text-anchor="end">${tickLabel(v, t.hi)}</text>`).join('');
}

/** points: [{x: label, y: number}] in time order. */
export function lineChart(points, { unit = '', label = '', color = SERIES[0] } = {}) {
  const W = 340, H = 150, L = 38, R = 16, T = 20, B = 24;
  const ys = points.map((p) => p.y);
  const t = ticks(Math.min(...ys), Math.max(...ys));
  const x = (i) => (points.length === 1 ? (L + W - R) / 2 : L + (i / (points.length - 1)) * (W - L - R));
  const y = (v) => T + (1 - (v - t.lo) / (t.hi - t.lo)) * (H - T - B);
  const pts = points.map((p, i) => ({ x: p.x, y: p.y, px: Math.round(x(i) * 10) / 10, py: Math.round(y(p.y) * 10) / 10 }));
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p.px} ${p.py}`).join(' ');
  const last = pts[pts.length - 1];
  const xl = [0, pts.length - 1];
  if (pts.length >= 5) xl.splice(1, 0, Math.floor((pts.length - 1) / 2));
  const xlabels = [...new Set(xl)].map((i) =>
    `<text class="tick" x="${pts[i].px}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}">${esc(pts[i].x)}</text>`).join('');
  const inner = `${grid(t, L, W - R, y)}
    <path d="${path} L${last.px} ${H - B} L${pts[0].px} ${H - B} Z" fill="${color}" opacity=".1"/>
    <path d="${path}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <line class="xhair" y1="${T - 6}" y2="${H - B}" x1="0" x2="0" visibility="hidden"/>
    <circle class="mark" cx="${last.px}" cy="${last.py}" r="4.500" fill="${color}"/>
    <circle class="mark hover-dot" r="4.500" fill="${color}" visibility="hidden"/>
    <text class="vlabel" x="${Math.min(last.px, W - 4)}" y="${Math.max(11, last.py - 9)}" text-anchor="end">${esc(val(last.y))} ${esc(unit)}</text>
    ${xlabels}`;
  return frame(inner, pts, { W, H, label, unit, kind: 'line' });
}

/** items: [{x: label, y: number, short?: axis label}] ; optional goal line. */
export function barChart(items, { unit = '', label = '', color = SERIES[0], goal = null } = {}) {
  const W = 340, H = 150, L = 38, R = 8, T = 20, B = 24;
  const max = Math.max(...items.map((p) => p.y), goal || 0, 1);
  const t = ticks(0, max);
  const band = (W - L - R) / items.length;
  const bw = Math.min(24, Math.max(3, band - 2));
  const y = (v) => T + (1 - v / t.hi) * (H - T - B);
  const base = H - B;
  const pts = items.map((p, i) => ({ x: p.x, y: p.y, px: Math.round((L + band * i + band / 2) * 10) / 10, py: Math.round(y(p.y) * 10) / 10 }));
  const iMax = pts.reduce((a, p, i) => (p.y > pts[a].y ? i : a), 0);
  const bars = pts.map((p, i) => {
    if (!(p.y > 0)) return '';
    const h = base - p.py, r = Math.min(4, bw / 2, h);
    const x0 = p.px - bw / 2;
    return `<path class="bar" data-i="${i}" fill="${color}" d="M${x0} ${base} V${p.py + r} Q${x0} ${p.py} ${x0 + r} ${p.py} H${x0 + bw - r} Q${x0 + bw} ${p.py} ${x0 + bw} ${p.py + r} V${base} Z"/>`;
  }).join('');
  const every = items.length > 16 ? Math.ceil(items.length / 8) : 1;
  const xlabels = pts.map((p, i) => (i % every === 0 || i === pts.length - 1
    ? `<text class="tick" x="${p.px}" y="${H - 6}" text-anchor="middle">${esc(items[i].short ?? p.x)}</text>` : '')).join('');
  const top = pts[iMax];
  const inner = `${grid(t, L, W - R, y)}
    ${goal ? `<line class="goal" x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}"/>` : ''}
    ${bars}
    ${top.y > 0 ? `<text class="vlabel" x="${clamp(top.px, L + 14, W - R - 14)}" y="${Math.max(11, top.py - 5)}" text-anchor="middle">${esc(val(top.y))}</text>` : ''}
    ${xlabels}`;
  const key = goal ? `<div class="chart-key"><i></i>Goal: ${esc(val(goal))} ${esc(unit)}</div>` : '';
  return frame(inner, pts, { W, H, label, unit, kind: 'bar', key });
}

/** Horizontal bars as plain HTML: [{label, value, note?}] against a shared max. */
export function hbars(items, { unit = '', color = SERIES[0], max = null } = {}) {
  const top = max || Math.max(...items.map((i) => i.value), 1);
  return `<div class="hbars">${items.map((it) => `<div class="hbar">
      <span class="hbar-l">${esc(it.label)}</span>
      <span class="hbar-track"><span class="hbar-fill" style="width:${clamp((it.value / top) * 100, 0, 100)}%;background:${color}"></span></span>
      <span class="hbar-v"><b>${esc(val(it.value))}</b> ${esc(unit)}${it.note ? ` <span class="muted">${esc(it.note)}</span>` : ''}</span>
    </div>`).join('')}</div>`;
}

// ---- readout: tap or hover anywhere on a plot to read the nearest point ----
function hideTips(except) {
  for (const fig of document.querySelectorAll('.chart.active')) {
    if (fig === except) continue;
    fig.classList.remove('active');
    fig.querySelector('.chart-tip').hidden = true;
    fig.querySelector('.xhair')?.setAttribute('visibility', 'hidden');
    fig.querySelector('.hover-dot')?.setAttribute('visibility', 'hidden');
    fig.querySelector('.bar.on')?.classList.remove('on');
  }
}

function readout(e) {
  const plot = e.target.closest?.('.chart-plot');
  if (!plot) return hideTips();
  const fig = plot.parentElement;
  hideTips(fig);
  const pts = fig._pts || (fig._pts = JSON.parse(fig.dataset.pts));
  if (!pts.length) return;
  const rect = plot.getBoundingClientRect();
  const W = +fig.dataset.w;
  const x = ((e.clientX - rect.left) / rect.width) * W;
  let best = 0;
  pts.forEach((p, i) => { if (Math.abs(p.px - x) < Math.abs(pts[best].px - x)) best = i; });
  const p = pts[best];
  fig.classList.add('active');
  const tip = fig.querySelector('.chart-tip');
  const strong = document.createElement('b');
  strong.textContent = `${val(p.y)} ${fig.dataset.unit}`.trim();
  const sub = document.createElement('span');
  sub.textContent = p.x;
  tip.replaceChildren(strong, sub);
  tip.hidden = false;
  tip.style.left = `${clamp((p.px / W) * rect.width, 44, rect.width - 44)}px`;
  if (fig.dataset.kind === 'line') {
    const xh = fig.querySelector('.xhair');
    xh.setAttribute('x1', p.px); xh.setAttribute('x2', p.px); xh.setAttribute('visibility', 'visible');
    const dot = fig.querySelector('.hover-dot');
    dot.setAttribute('cx', p.px); dot.setAttribute('cy', p.py); dot.setAttribute('visibility', 'visible');
  } else {
    fig.querySelector('.bar.on')?.classList.remove('on');
    fig.querySelector(`.bar[data-i="${best}"]`)?.classList.add('on');
  }
}

export function initCharts() {
  document.addEventListener('pointermove', readout);
  document.addEventListener('pointerdown', readout);
}
