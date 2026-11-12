// Exercise library: bundled data + user's custom exercises, and the muscle-group taxonomy.

import { all } from './store.js';

/** `direct: true` groups skip the muscle sub-menu and open the exercise list straight away. */
export const GROUPS = [
  { id: 'chest', name: 'Chest', kind: 'upper', direct: true, cover: 'Barbell_Bench_Press_-_Medium_Grip',
    subs: [{ id: 'upper', name: 'Upper chest' }, { id: 'mid', name: 'Mid chest' }, { id: 'lower', name: 'Lower chest' }] },
  { id: 'back', name: 'Back', kind: 'upper', cover: 'Wide-Grip_Lat_Pulldown',
    subs: [{ id: 'lats', name: 'Lats', hint: 'Pulldowns & pull-ups — back width' },
      { id: 'midback', name: 'Mid / upper back', hint: 'Rows — back thickness' },
      { id: 'traps', name: 'Traps', hint: 'Shrugs' },
      { id: 'lowerback', name: 'Lower back', hint: 'Deadlifts & extensions' }] },
  { id: 'shoulders', name: 'Shoulders', kind: 'upper', cover: 'Dumbbell_Shoulder_Press',
    subs: [{ id: 'front', name: 'Front delts', hint: 'Overhead presses & front raises' },
      { id: 'side', name: 'Side delts', hint: 'Lateral raises — shoulder width' },
      { id: 'rear', name: 'Rear delts', hint: 'Reverse flyes & face pulls' }] },
  { id: 'arms', name: 'Arms', kind: 'upper', cover: 'Barbell_Curl',
    subs: [{ id: 'biceps', name: 'Biceps', hint: 'Curls' },
      { id: 'triceps', name: 'Triceps', hint: 'Pushdowns, extensions & dips' },
      { id: 'forearms', name: 'Forearms', hint: 'Wrist curls & grip' }] },
  { id: 'legs', name: 'Legs', kind: 'lower', cover: 'Barbell_Squat',
    subs: [{ id: 'quads', name: 'Quads', hint: 'Squats, leg press & extensions' },
      { id: 'hamstrings', name: 'Hamstrings', hint: 'Leg curls & Romanian deadlifts' },
      { id: 'glutes', name: 'Glutes', hint: 'Hip thrusts & kickbacks' },
      { id: 'calves', name: 'Calves', hint: 'Calf raises' },
      { id: 'thighs', name: 'Inner / outer thigh', hint: 'Adductor & abductor machines' }] },
  { id: 'core', name: 'Core', kind: 'both', direct: true, cover: 'Cable_Crunch',
    subs: [{ id: 'abs', name: 'Abs' }, { id: 'obliques', name: 'Obliques' }] },
];
export const groupById = (id) => GROUPS.find((g) => g.id === id);

export const EQUIP = [
  { id: 'machine', name: 'Machine' },
  { id: 'cable', name: 'Cable' },
  { id: 'barbell', name: 'Barbell' },
  { id: 'dumbbell', name: 'Dumbbell' },
  { id: 'bodyweight', name: 'Bodyweight' },
  { id: 'other', name: 'Other' },
];
export const equipName = (id) => EQUIP.find((e) => e.id === id)?.name || 'Other';

export const TYPE_INFO = {
  H: { sets: 3, repMin: 5, repMax: 8, rest: 180, unit: 'reps', label: 'Heavy compound',
    why: 'Big barbell lift: lower reps let you use heavy loads safely. Rest 2–3 min so every set is strong. Stop 1–2 reps before failure.' },
  C: { sets: 3, repMin: 8, repMax: 12, rest: 120, unit: 'reps', label: 'Compound',
    why: 'Multi-joint lift: 8–12 reps is the sweet spot for muscle growth with manageable fatigue. Finish each set with 1–2 reps left in the tank.' },
  I: { sets: 3, repMin: 10, repMax: 15, rest: 75, unit: 'reps', label: 'Isolation',
    why: 'Single-joint move: moderate-to-high reps keep tension on the target muscle and are kind to the joints. Take the last set close to failure.' },
  L: { sets: 3, repMin: 12, repMax: 20, rest: 60, unit: 'reps', label: 'High-rep isolation',
    why: 'Small muscle / light load: higher reps with strict form work best. Control the lowering phase and go close to failure.' },
  B: { sets: 3, repMin: 6, repMax: 12, rest: 120, unit: 'reps', label: 'Bodyweight',
    why: 'Bodyweight strength: work up to 12 clean reps, then add weight (belt, vest or dumbbell) and build back up.' },
  T: { sets: 3, repMin: 30, repMax: 60, rest: 60, unit: 'sec', label: 'Timed hold',
    why: 'Hold with perfect position. When you reach 60 seconds, make it harder (add load or a tougher variation).' },
};

let builtin = [];
let map = new Map();

export async function loadExercises() {
  const res = await fetch('data/exercises.json');
  builtin = await res.json();
  rebuild();
}

export function rebuild() {
  map = new Map();
  for (const ex of builtin) map.set(ex.id, ex);
  for (const c of all('custom')) {
    const t = TYPE_INFO[c.type] || TYPE_INFO.C;
    map.set(c.id, {
      steps: [], primary: [], secondary: [], mechanic: '', level: '', custom: true,
      sets: t.sets, repMin: t.repMin, repMax: t.repMax, rest: t.rest, unit: t.unit,
      ...c,
    });
  }
}

export const exMap = () => map;
export const getEx = (id) => map.get(id);
export const allEx = () => [...map.values()];

/** Exercises in a group (and optional sub-muscle), library order (most popular first). */
export function listEx(groupId, subId) {
  const want = subId && subId !== 'all' ? `${groupId}/${subId}` : null;
  return allEx().filter((ex) => ex.tags.some((t) => (want ? t === want : t.startsWith(groupId + '/'))));
}

export function searchEx(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return allEx().filter((ex) => {
    const hay = (ex.name + ' ' + ex.gear + ' ' + ex.primary.join(' ') + ' ' + ex.tags.join(' ')).toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export const thumb = (ex) => (ex.custom ? null : `img/ex/${ex.id}-t.webp`);
export const photo = (ex, i) => (ex.custom ? null : `img/ex/${ex.id}-${i}.webp`);

export const repText = (ex) =>
  ex.unit === 'sec' ? `${ex.repMin}–${ex.repMax} s` : `${ex.repMin}–${ex.repMax} reps`;
export const targetText = (ex) => `${ex.sets} × ${repText(ex)}`;

/** Human label for the first tag: "Chest · Upper chest". */
export function tagLabel(tag) {
  const [g, s] = tag.split('/');
  const grp = groupById(g);
  if (!grp) return tag;
  const sub = grp.subs.find((x) => x.id === s);
  return sub ? sub.name : grp.name;
}

export function allImagePaths() {
  const out = [];
  for (const ex of builtin) out.push(`img/ex/${ex.id}-t.webp`, `img/ex/${ex.id}-0.webp`, `img/ex/${ex.id}-1.webp`);
  return out;
}
