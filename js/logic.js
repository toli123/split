// Pure calculations — no DOM, no storage. Unit-tested with Deno (tests/logic_test.js).

import { addDays, weekStart } from './util.js';

export const KG_PER_LB = 0.45359237;

export const DEFAULT_SETTINGS = {
  unit: 'kg',          // weight unit label for lifting + body weight
  dist: 'km',
  profile: { sex: 'm', age: null, heightCm: null, weight: null, activity: 'light' }, // weight in `unit`
  goalType: 'maintain',
  goals: { kcal: 2400, protein: 140, carbs: 280, fat: 75, steps: 8000, water: 8 },
  split: [
    { id: 'upperA', name: 'Upper A', kind: 'upper' },
    { id: 'lower', name: 'Lower', kind: 'lower' },
    { id: 'upperB', name: 'Upper B', kind: 'upper' },
  ],
  restTimer: true,
  restAlert: true, // notification + vibration when rest ends, also with the screen off
  notifyAsked: false,
  onboarded: false,
};

// Validated categorical order (colour-blind safe on the dark surface) — see js/charts.js
export const SPLIT_COLORS = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#9085e9'];

export function mergeSettings(saved) {
  const s = structuredClone(DEFAULT_SETTINGS);
  if (!saved) return s;
  Object.assign(s, saved);
  s.profile = { ...DEFAULT_SETTINGS.profile, ...(saved.profile || {}) };
  s.goals = { ...DEFAULT_SETTINGS.goals, ...(saved.goals || {}) };
  if (!Array.isArray(s.split) || !s.split.length) s.split = structuredClone(DEFAULT_SETTINGS.split);
  return s;
}

// ---------- strength ----------

/** Epley estimated one-rep max. */
export function est1RM(w, r) {
  if (!w || !r) return 0;
  if (r === 1) return w;
  return w * (1 + r / 30);
}

/** Sets that actually count as performed: ticked and with reps (or seconds) logged. */
export const doneSets = (item) => (item.sets || []).filter((s) => s.done && s.r > 0);

/** Workouts sorted newest first (date, then start time, then id). */
export function sortWorkouts(workouts) {
  return [...workouts].sort((a, b) =>
    b.date.localeCompare(a.date) || (b.start || '').localeCompare(a.start || '') || b.id.localeCompare(a.id));
}

/** Most recent earlier performance of an exercise, excluding one workout. */
export function lastPerformance(workouts, exId, exclude) {
  for (const w of sortWorkouts(workouts)) {
    if (exclude && (w.id === exclude.id || w.date > exclude.date)) continue;
    for (const it of w.items || []) {
      if (it.exId !== exId) continue;
      const sets = doneSets(it);
      if (sets.length) return { date: w.date, sets };
    }
  }
  return null;
}

/** Every session of an exercise, oldest first, with best set + estimated 1RM. */
export function exerciseHistory(workouts, exId) {
  const out = [];
  for (const w of sortWorkouts(workouts).reverse()) {
    for (const it of w.items || []) {
      if (it.exId !== exId) continue;
      const sets = doneSets(it);
      if (!sets.length) continue;
      let best = sets[0];
      for (const s of sets) if (est1RM(s.w || 0, s.r) > est1RM(best.w || 0, best.r) || (!s.w && !best.w && s.r > best.r)) best = s;
      out.push({
        date: w.date, sets, best,
        e1rm: est1RM(best.w || 0, best.r),
        volume: sets.reduce((a, s) => a + (s.w || 0) * s.r, 0),
        topReps: Math.max(...sets.map((s) => s.r)),
      });
    }
  }
  return out;
}

/**
 * Double progression: stay at a weight until every set reaches the top of the
 * rep range, then add the smallest plate jump and start again from the bottom.
 */
export function suggestNext(ex, last, unit = 'kg') {
  if (!last || !last.sets.length) return null;
  const sets = last.sets;
  if (ex.unit === 'sec') {
    const best = Math.max(...sets.map((s) => s.r));
    return { w: null, r: best, text: `Beat ${best}s` };
  }
  // Average every working set, so a heavy first set, a drop or an off day all count.
  // Sets logged without a weight are left out when the others have one.
  const weighted = sets.filter((s) => s.w > 0);
  const use = weighted.length ? weighted : sets;
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const avgR = avg(use.map((s) => s.r));
  const r1 = (n) => Math.round(n * 10) / 10;
  const target = Math.min(ex.repMax, Math.max(Math.floor(avgR) + 1, ex.repMin));
  if (!weighted.length) {
    if (avgR >= ex.repMax) return { w: null, r: ex.repMax, text: `Averaged ${r1(avgR)} reps — add weight or slow the tempo` };
    return { w: null, r: target, text: `Averaged ${r1(avgR)} reps — aim for ${target}+ every set` };
  }
  const avgW = avg(weighted.map((s) => s.w));
  // The average weight is rarely loadable (56.7 kg), so use the weight you actually
  // lifted that is closest to it (the lighter one on a tie).
  const base = [...new Set(weighted.map((s) => s.w))].sort((a, b) => a - b)
    .reduce((best, w) => (Math.abs(w - avgW) < Math.abs(best - avgW) ? w : best));
  const was = `last avg ${r1(avgW)} ${unit} × ${r1(avgR)}`;
  if (avgR >= ex.repMax) {
    const lower = ex.tags?.[0]?.startsWith('legs') || ex.type === 'H';
    const step = unit === 'lb' ? (lower ? 10 : 5) : (lower ? 5 : 2.5);
    const small = ex.type === 'L' || ex.type === 'I';
    const inc = small ? (unit === 'lb' ? 2.5 : 1.25) * 2 : step;
    const w = Math.round((base + inc) * 100) / 100;
    return { w, r: ex.repMin, text: `Go up: ${w} ${unit} × ${ex.repMin}–${ex.repMax} (${was})` };
  }
  return { w: base, r: target, text: `Stay at ${base} ${unit}, aim for ${target}+ reps (${was})` };
}

/** For each split day: the workout logged this week (if any). */
export function weekStatus(workouts, split, today) {
  const from = weekStart(today), to = addDays(from, 6);
  const inWeek = sortWorkouts(workouts).filter((w) => w.date >= from && w.date <= to).reverse();
  return split.map((d) => ({ day: d, workout: inWeek.find((w) => w.dayType === d.id && w.finished) || null }));
}

/** Next split day to train: first one not done this week, else continue the rotation. */
export function nextDay(workouts, split, today) {
  const st = weekStatus(workouts, split, today);
  const undone = st.find((s) => !s.workout);
  if (undone) return undone.day;
  const last = sortWorkouts(workouts).find((w) => w.finished && split.some((d) => d.id === w.dayType));
  if (!last) return split[0];
  const i = split.findIndex((d) => d.id === last.dayType);
  return split[(i + 1) % split.length];
}

export function workoutStats(w) {
  let sets = 0, volume = 0, exercises = 0;
  for (const it of w.items || []) {
    const ds = doneSets(it);
    if (ds.length) exercises++;
    sets += ds.length;
    for (const s of ds) volume += (s.w || 0) * s.r;
  }
  return { sets, volume, exercises };
}

/** Completed sets per muscle group ("chest", "legs", ...) between two dates inclusive. */
export function groupVolume(workouts, exMap, from, to) {
  const out = {};
  for (const w of workouts) {
    if (w.date < from || w.date > to) continue;
    for (const it of w.items || []) {
      const ex = exMap.get(it.exId);
      if (!ex) continue;
      const g = ex.tags[0].split('/')[0];
      out[g] = (out[g] || 0) + doneSets(it).length;
    }
  }
  return out;
}

/** Consecutive weeks (ending this or last week) with at least `target` finished workouts. */
export function weekStreak(workouts, today, target) {
  const counts = {};
  for (const w of workouts) if (w.finished) counts[weekStart(w.date)] = (counts[weekStart(w.date)] || 0) + 1;
  let wk = weekStart(today), streak = 0;
  if ((counts[wk] || 0) < target) wk = addDays(wk, -7); // current week still in progress
  while ((counts[wk] || 0) >= target) { streak++; wk = addDays(wk, -7); }
  return streak;
}

// ---------- energy ----------

export const ACTIVITY = {
  sedentary: { f: 1.2, label: 'Mostly sitting' },
  light: { f: 1.375, label: 'Lightly active (training 1–3×/week)' },
  moderate: { f: 1.55, label: 'Active (training 3–5×/week)' },
  active: { f: 1.725, label: 'Very active (hard training or physical job)' },
};
export const GOAL_TYPES = {
  cut: { adj: -0.2, label: 'Lose fat (−20%)', protein: 2.2 },
  slowcut: { adj: -0.1, label: 'Lean out slowly (−10%)', protein: 2.0 },
  maintain: { adj: 0, label: 'Maintain / recomp', protein: 1.8 },
  bulk: { adj: 0.1, label: 'Build muscle (+10%)', protein: 1.8 },
};

/** Mifflin–St Jeor resting energy. */
export function bmr(p) {
  const b = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age;
  return p.sex === 'f' ? b - 161 : b + 5;
}
export const tdee = (p) => bmr(p) * (ACTIVITY[p.activity] || ACTIVITY.light).f;

export function macroTargets(p, goalType) {
  const g = GOAL_TYPES[goalType] || GOAL_TYPES.maintain;
  const kcal = Math.round((tdee(p) * (1 + g.adj)) / 10) * 10;
  const protein = Math.round(p.weightKg * g.protein);
  const fat = Math.round(Math.max(p.weightKg * 0.8, (kcal * 0.25) / 9));
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { kcal, protein, carbs, fat };
}

export const profileComplete = (p) => !!(p && p.age > 0 && p.heightCm > 0 && p.weightKg > 0);

/** Profile as the formulas want it (always kg), from settings where weight is in the user's unit. */
export function calcProfile(settings) {
  const p = settings.profile || {};
  const weightKg = p.weight ? (settings.unit === 'lb' ? p.weight * KG_PER_LB : p.weight) : null;
  return { sex: p.sex, age: p.age, heightCm: p.heightCm, activity: p.activity, weightKg };
}

export function stepsToKm(steps, heightCm) {
  const stride = (heightCm || 172) * 0.414; // cm
  return (steps * stride) / 100000;
}
/** Net walking energy ≈ 0.55 kcal per kg per km. */
export function stepsKcal(steps, p) {
  return 0.55 * (p?.weightKg || 75) * stepsToKm(steps, p?.heightCm);
}

export const CARDIO = {
  walk: { label: 'Walk', met: 3.5, dist: true },
  brisk: { label: 'Brisk / incline walk', met: 5, dist: true },
  run: { label: 'Run', met: 9.8, dist: true },
  cycle: { label: 'Cycling', met: 7.5, dist: true },
  swim: { label: 'Swimming', met: 7, dist: true },
  elliptical: { label: 'Elliptical', met: 5, dist: false },
  stairs: { label: 'Stair climber', met: 8.8, dist: false },
  row: { label: 'Rowing machine', met: 7, dist: true },
  hiit: { label: 'HIIT / circuits', met: 8, dist: false },
  rope: { label: 'Jump rope', met: 11, dist: false },
  hike: { label: 'Hike', met: 6, dist: true },
  sport: { label: 'Sport (football, basketball…)', met: 7, dist: false },
  other: { label: 'Other', met: 5, dist: false },
};
export function cardioKcal(type, minutes, weightKg) {
  const met = (CARDIO[type] || CARDIO.other).met;
  return Math.round(met * (weightKg || 75) * (minutes / 60));
}

// ---------- food ----------

export const MEALS = [
  { id: 'breakfast', name: 'Breakfast' },
  { id: 'lunch', name: 'Lunch' },
  { id: 'dinner', name: 'Dinner' },
  { id: 'snack', name: 'Snacks' },
];

/** Nutrition for `grams` of a food defined per 100 g. */
export function portion(per100, grams) {
  const f = (grams || 0) / 100;
  const r = (v) => Math.round((v || 0) * f * 10) / 10;
  return { kcal: Math.round((per100.kcal || 0) * f), p: r(per100.p), c: r(per100.c), f: r(per100.f) };
}

export function foodTotals(entries) {
  const t = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const e of entries) {
    t.kcal += e.kcal || 0; t.p += e.p || 0; t.c += e.c || 0; t.f += e.f || 0;
  }
  return t;
}

/** Guess which meal a new entry belongs to from the time of day. */
export function mealForHour(h) {
  if (h < 11) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h < 17) return 'snack';
  if (h < 22) return 'dinner';
  return 'snack';
}

/**
 * "Fill the gap": pick foods that close the remaining protein gap without
 * blowing the remaining calories. Returns up to `n` {food, grams, kcal, p}.
 */
export function fillGap(remaining, foods, n = 3) {
  const kcalLeft = remaining.kcal, pLeft = remaining.p;
  if (kcalLeft < 80) return [];
  const needProtein = pLeft >= 12;
  const picks = [];
  const scored = foods
    .filter((f) => f.per100 && f.per100.kcal > 0)
    .map((f) => {
      const density = (f.per100.p || 0) / f.per100.kcal * 100; // g protein per 100 kcal
      return { f, density };
    })
    .filter((x) => (needProtein ? x.density >= 7 : true))
    .sort((a, b) => (needProtein ? b.density - a.density : 0) || (b.f.uses || 0) - (a.f.uses || 0));
  const seenCat = new Set();
  for (const { f } of scored) {
    const cat = f.cat || f.name.split(/[ ,(]/)[0].toLowerCase();
    if (seenCat.has(cat)) continue;
    const serving = f.serving?.g || 100;
    let grams;
    if (needProtein && f.per100.p > 0) {
      const want = Math.min(pLeft, 40);
      grams = (want / f.per100.p) * 100;
    } else {
      grams = serving;
    }
    grams = Math.min(grams, (kcalLeft / f.per100.kcal) * 100, serving * 3);
    // round to something you can actually measure
    grams = serving <= 60 ? Math.max(serving, Math.round(grams / serving) * serving) : Math.max(25, Math.round(grams / 25) * 25);
    const pt = portion(f.per100, grams);
    if (pt.kcal > kcalLeft + 40 || pt.kcal < 30) continue;
    seenCat.add(cat);
    picks.push({ food: f, grams, ...pt });
    if (picks.length >= n) break;
  }
  return picks;
}
