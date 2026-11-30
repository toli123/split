// Run with: deno test tests/
import { assert, assertEquals } from 'jsr:@std/assert@1';
import * as L from '../js/logic.js';
import { BUILTIN_FOODS } from '../js/fooddata.js';
import { weekStart, addDays, minutesBetween } from '../js/util.js';

const split = L.DEFAULT_SETTINGS.split;
const set = (w, r, done = true) => ({ w, r, done });
const wk = (id, date, dayType, items, finished = true) => ({ id, date, dayType, items, finished });
const bench = { id: 'bench', type: 'H', repMin: 5, repMax: 8, unit: 'reps', tags: ['chest/mid'] };
const curl = { id: 'curl', type: 'I', repMin: 10, repMax: 15, unit: 'reps', tags: ['arms/biceps'] };
const plank = { id: 'plank', type: 'T', repMin: 30, repMax: 60, unit: 'sec', tags: ['core/abs'] };

Deno.test('dates: week starts on Monday', () => {
  assertEquals(weekStart('2026-11-12'), '2026-11-09'); // Thursday
  assertEquals(weekStart('2026-11-15'), '2026-11-09'); // Sunday
  assertEquals(weekStart('2026-11-09'), '2026-11-09');
  assertEquals(addDays('2026-12-31', 1), '2027-01-01');
  assertEquals(minutesBetween('18:05', '19:10'), 65);
  assertEquals(minutesBetween('23:30', '00:15'), 45);
});

Deno.test('est1RM', () => {
  assertEquals(L.est1RM(100, 1), 100);
  assertEquals(Math.round(L.est1RM(100, 10)), 133);
  assertEquals(L.est1RM(0, 10), 0);
});

Deno.test('lastPerformance ignores the current workout, later dates and unticked sets', () => {
  const ws = [
    wk('a', '2026-11-02', 'upperA', [{ exId: 'bench', sets: [set(60, 8), set(60, 7), set(60, 6, false)] }]),
    wk('b', '2026-11-09', 'upperA', [{ exId: 'bench', sets: [set(62.5, 5)] }]),
    wk('c', '2026-11-11', 'upperB', [{ exId: 'bench', sets: [set(70, 3)] }]),
  ];
  const last = L.lastPerformance(ws, 'bench', ws[1]);
  assertEquals(last.date, '2026-11-02');
  assertEquals(last.sets.length, 2);
  assertEquals(L.lastPerformance(ws, 'squat', ws[1]), null);
  assertEquals(L.lastPerformance(ws, 'bench', null).date, '2026-11-11');
});

Deno.test('suggestNext: double progression on the average of all sets', () => {
  const stay = L.suggestNext(bench, { sets: [set(60, 8), set(60, 7), set(60, 6)] }, 'kg');
  assertEquals(stay.w, 60); assertEquals(stay.r, 8);
  const up = L.suggestNext(bench, { sets: [set(60, 8), set(60, 8), set(60, 9)] }, 'kg');
  assertEquals(up.w, 65); assertEquals(up.r, 5);
  // heavy first set then a drop: avg 56.7 kg × 11.3 → closest weight used is 55
  const pulldown = { ...bench, type: 'C', repMin: 8, repMax: 12, tags: ['back/lats'] };
  const drop = L.suggestNext(pulldown, { sets: [set(60, 10), set(55, 12), set(55, 12)] }, 'kg');
  assertEquals(drop.w, 55); assertEquals(drop.r, 12);
  assert(drop.text.includes('56.7'));
  // average reps at the top of the range → go up from the averaged weight
  const dropUp = L.suggestNext(pulldown, { sets: [set(60, 12), set(55, 13), set(55, 12)] }, 'kg');
  assertEquals(dropUp.w, 57.5); assertEquals(dropUp.r, 8);
  // an off day still averages: 60×12, 60×9, 60×8 → 9.7 avg → aim for 10
  assertEquals(L.suggestNext(pulldown, { sets: [set(60, 12), set(60, 9), set(60, 8)] }, 'kg').r, 10);
  // a set logged without weight doesn't drag the average down
  assertEquals(L.suggestNext(pulldown, { sets: [set(60, 10), set(null, 10)] }, 'kg').w, 60);
  const upCurl = L.suggestNext(curl, { sets: [set(12, 15), set(12, 15)] }, 'kg');
  assertEquals(upCurl.w, 14.5);
  const hold = L.suggestNext(plank, { sets: [set(null, 40), set(null, 45)] }, 'kg');
  assert(hold.text.includes('45'));
  assertEquals(L.suggestNext(bench, null), null);
  const bw = L.suggestNext({ ...bench, type: 'B', repMin: 6, repMax: 12 }, { sets: [set(null, 8), set(null, 6)] }, 'kg');
  assertEquals(bw.r, 8); // avg 7 → beat it
});

Deno.test('weekStatus / nextDay follow the split through the week', () => {
  const today = '2026-11-12';
  assertEquals(L.nextDay([], split, today).id, 'upperA');
  const ws = [wk('a', '2026-11-09', 'upperA', [])];
  assertEquals(L.nextDay(ws, split, today).id, 'lower');
  ws.push(wk('b', '2026-11-10', 'lower', []), wk('c', '2026-11-11', 'upperB', [], false));
  const st = L.weekStatus(ws, split, today);
  assertEquals(st.map((s) => !!s.workout), [true, true, false]); // unfinished doesn't count
  assertEquals(L.nextDay(ws, split, today).id, 'upperB');
  ws[2].finished = true;
  assertEquals(L.nextDay(ws, split, today).id, 'upperA'); // week complete -> rotation restarts
  // last week's sessions don't count for this week
  assertEquals(L.nextDay([wk('z', '2026-11-05', 'upperA', [])], split, today).id, 'upperA');
});

Deno.test('workoutStats, groupVolume, weekStreak', () => {
  const w = wk('a', '2026-11-10', 'upperA', [
    { exId: 'bench', sets: [set(60, 8), set(60, 8), set(60, null, false)] },
    { exId: 'curl', sets: [set(12, 12)] },
    { exId: 'gone', sets: [set(10, 10)] },
  ]);
  assertEquals(L.workoutStats(w), { sets: 4, volume: 60 * 16 + 144 + 100, exercises: 3 });
  const map = new Map([['bench', bench], ['curl', curl]]);
  assertEquals(L.groupVolume([w], map, '2026-11-09', '2026-11-15'), { chest: 2, arms: 1 });
  assertEquals(L.groupVolume([w], map, '2026-11-11', '2026-11-15'), {});
  const three = (mon) => [0, 2, 4].map((d, i) => wk(mon + i, addDays(mon, d), 'upperA', []));
  assertEquals(L.weekStreak([...three('2026-10-26'), ...three('2026-11-02')], '2026-11-12', 3), 2);
  assertEquals(L.weekStreak([...three('2026-10-19')], '2026-11-12', 3), 0);
});

Deno.test('energy maths', () => {
  const p = { sex: 'm', age: 21, heightCm: 180, weightKg: 80, activity: 'moderate' };
  assertEquals(Math.round(L.bmr(p)), 1825);
  assertEquals(Math.round(L.bmr({ ...p, sex: 'f' })), 1659);
  const t = L.macroTargets(p, 'bulk');
  assertEquals(t.kcal % 10, 0);
  assert(t.kcal > L.tdee(p));
  assertEquals(t.protein, 144);
  assert(Math.abs(t.protein * 4 + t.carbs * 4 + t.fat * 9 - t.kcal) < 12);
  assert(L.macroTargets(p, 'cut').kcal < L.tdee(p));
  assertEquals(L.profileComplete(p), true);
  assertEquals(L.profileComplete({ ...p, age: null }), false);
  assertEquals(Math.round(L.calcProfile({ unit: 'lb', profile: { weight: 176.37 } }).weightKg), 80);
  const km = L.stepsToKm(10000, 180);
  assert(km > 7 && km < 8);
  assert(L.stepsKcal(10000, p) > 250 && L.stepsKcal(10000, p) < 420);
  assertEquals(L.cardioKcal('run', 30, 80), 392);
});

Deno.test('food maths', () => {
  assertEquals(L.portion({ kcal: 165, p: 31, c: 0, f: 3.6 }, 150), { kcal: 248, p: 46.5, c: 0, f: 5.4 });
  assertEquals(L.foodTotals([{ kcal: 100, p: 10, c: 5, f: 2 }, { kcal: 50, p: 1, c: 0, f: 0 }]), { kcal: 150, p: 11, c: 5, f: 2 });
  assertEquals(L.mealForHour(8), 'breakfast');
  assertEquals(L.mealForHour(13), 'lunch');
  assertEquals(L.mealForHour(20), 'dinner');
});

Deno.test('built-in foods are sane', () => {
  assert(BUILTIN_FOODS.length > 100);
  const ids = new Set();
  for (const f of BUILTIN_FOODS) {
    assert(!ids.has(f.id), 'duplicate ' + f.id); ids.add(f.id);
    const { kcal, p, c, f: fat } = f.per100;
    assert([kcal, p, c, fat].every(Number.isFinite), f.name);
    assert(f.serving.g > 0 && f.serving.label, f.name);
    if (!/beer|wine/i.test(f.name)) { // alcohol calories aren't in the macros
      const est = p * 4 + c * 4 + fat * 9;
      assert(Math.abs(est - kcal) <= Math.max(30, kcal * 0.2), `${f.name}: macros give ${est} vs ${kcal} kcal`);
    }
  }
});

Deno.test('fillGap prefers protein-dense foods and respects the calorie budget', () => {
  const picks = L.fillGap({ kcal: 600, p: 50 }, BUILTIN_FOODS);
  assertEquals(picks.length, 3);
  for (const p of picks) {
    assert(p.kcal <= 640, `${p.food.name} ${p.kcal}`);
    assert(p.p / p.kcal * 100 >= 7, p.food.name);
    assert(p.grams > 0);
  }
  assertEquals(new Set(picks.map((p) => p.food.cat)).size, 3);
  assertEquals(L.fillGap({ kcal: 40, p: 50 }, BUILTIN_FOODS), []);
  assert(L.fillGap({ kcal: 300, p: 0 }, BUILTIN_FOODS).every((p) => p.kcal <= 340));
});

Deno.test('mergeSettings keeps defaults for missing keys', () => {
  const s = L.mergeSettings({ unit: 'lb', goals: { kcal: 3000 }, split: [] });
  assertEquals(s.unit, 'lb');
  assertEquals(s.goals.kcal, 3000);
  assertEquals(s.goals.steps, 8000);
  assertEquals(s.split.length, 3);
});
