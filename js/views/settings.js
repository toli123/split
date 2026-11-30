// Settings: profile & targets, units, split days, backup.

import { $, esc, icon, uid, num, todayStr, thousands } from '../util.js';
import { exportAll, importAll, wipeAll, persistent } from '../store.js';
import { ACTIVITY, GOAL_TYPES, macroTargets, tdee, bmr, profileComplete, calcProfile } from '../logic.js';
import { rebuild } from '../exercises.js';
import { on, nav, toast, confirmSheet, fields, settings, saveSettings, dropSettingsCache, dayColor, KIND_LABEL,
  notifyState, askNotify, scheduleAlert } from '../ui.js';
import { cacheImages, imageCacheStatus } from '../offline.js';

export function settingsView() {
  const s = settings(), p = s.profile, g = s.goals;
  const cp = calcProfile(s);
  const ready = profileComplete(cp);
  const opt = (v, label, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;

  return {
    title: 'Settings', tab: 'today', back: '#/today',
    html: `<section class="card">
        <h3>About you</h3>
        <form class="form" data-submit="profile-save">
          <div class="grid2">
            <label>Sex<select name="sex">${opt('m', 'Male', p.sex)}${opt('f', 'Female', p.sex)}</select></label>
            <label>Age<input type="number" inputmode="numeric" name="age" min="12" max="99" value="${p.age ?? ''}"></label>
            <label>Height (cm)<input type="number" inputmode="decimal" name="heightCm" min="100" max="230" value="${p.heightCm ?? ''}"></label>
            <label>Weight (${esc(s.unit)})<input type="number" inputmode="decimal" step="any" name="weight" min="30" value="${p.weight ?? ''}"></label>
          </div>
          <label>Activity outside the gym<select name="activity">${Object.entries(ACTIVITY).map(([k, v]) => opt(k, v.label, p.activity)).join('')}</select></label>
          <label>Goal<select name="goalType">${Object.entries(GOAL_TYPES).map(([k, v]) => opt(k, v.label, s.goalType)).join('')}</select></label>
          ${ready ? `<p class="muted small">Estimated: resting ${thousands(bmr(cp))} kcal · daily burn ≈ ${thousands(tdee(cp))} kcal.</p>` : ''}
          <button class="btn primary block">${icon('bolt')} Save &amp; calculate my targets</button>
        </form>
      </section>

      <section class="card">
        <h3>Daily targets</h3>
        <p class="muted small">Calculated from your profile — or type your own numbers.</p>
        <div class="grid2 form">
          ${[['kcal', 'Calories (kcal)'], ['protein', 'Protein (g)'], ['carbs', 'Carbs (g)'], ['fat', 'Fat (g)'], ['steps', 'Steps'], ['water', 'Water (glasses)']].map(([k, label]) =>
    `<label>${label}<input type="number" inputmode="numeric" min="0" value="${g[k]}" data-change="goal-set" data-k="${k}"></label>`).join('')}
        </div>
      </section>

      <section class="card">
        <h3>Your split</h3>
        <p class="muted small">The days you rotate through each week. Rename them, change the order by re-typing, or add a day.</p>
        ${s.split.map((d, i) => `<div class="split-edit" style="--c:${dayColor(d.id)}">
          <i class="dot"></i>
          <input value="${esc(d.name)}" maxlength="20" aria-label="Day name" data-change="split-name" data-i="${i}">
          <select aria-label="Focus" data-change="split-kind" data-i="${i}">${['upper', 'lower', 'full'].map((k) => opt(k, KIND_LABEL[k], d.kind)).join('')}</select>
          <button class="icon-btn sm danger" data-act="split-del" data-i="${i}" aria-label="Remove ${esc(d.name)}" ${s.split.length <= 1 ? 'disabled' : ''}>${icon('x')}</button>
        </div>`).join('')}
        <button class="btn small ghost" data-act="split-add" ${s.split.length >= 6 ? 'disabled' : ''}>${icon('plus')} Add a day</button>
      </section>

      <section class="card">
        <h3>Preferences</h3>
        <div class="grid2 form">
          <label>Weights in<select data-change="pref-set" data-k="unit">${opt('kg', 'Kilograms (kg)', s.unit)}${opt('lb', 'Pounds (lb)', s.unit)}</select></label>
          <label>Distance in<select data-change="pref-set" data-k="dist">${opt('km', 'Kilometres', s.dist)}${opt('mi', 'Miles', s.dist)}</select></label>
        </div>
        <label class="check-line"><input type="checkbox" ${s.restTimer ? 'checked' : ''} data-change="pref-toggle" data-k="restTimer"> Start the rest timer when I tick a set</label>
        <label class="check-line"><input type="checkbox" ${s.restAlert ? 'checked' : ''} data-change="rest-alert"> Notify and vibrate when rest is over, even with the screen off</label>
        ${s.restAlert ? alertNote() : ''}
        <p class="muted small">Changing the unit only changes the label — numbers you already logged are not converted.</p>
      </section>

      <section class="card">
        <h3>Your data</h3>
        <p class="muted small">Everything is stored only on this phone${persistent ? '' : ' — <b>warning: storage is unavailable in this browser mode, nothing will be kept</b>'}. Export a backup now and then; you can import it on a new phone.</p>
        <div class="btn-grid">
          <button class="btn" data-act="data-export">${icon('copy')} Export backup</button>
          <label class="btn">${icon('up')} Import backup<input type="file" accept="application/json,.json" hidden data-change="data-import"></label>
        </div>
        <div class="offline-row"><span class="small" id="img-status">Exercise photos: checking…</span><button class="btn small" data-act="img-cache">Download for offline</button></div>
        <button class="btn small ghost danger" data-act="data-wipe">${icon('trash')} Erase all data</button>
      </section>

      <section class="card">
        <h3>About</h3>
        <p class="muted small">Split — a private training, steps and food log. No account, no tracking; nothing leaves your phone except food searches and barcode lookups.</p>
        <p class="muted small">Exercise photos and instructions: free-exercise-db (public domain). Food database: Open Food Facts (ODbL). Built-in food values are typical averages. Calorie and rep guidance is general information, not medical advice.</p>
      </section>`,
    onMount: showImgStatus,
  };
}

async function showImgStatus() {
  const el = $('#img-status');
  if (!el) return;
  const st = await imageCacheStatus();
  if (!$('#img-status')) return;
  $('#img-status').textContent = st.total == null ? 'Exercise photos: offline storage not available here'
    : `Exercise photos saved for offline: ${st.have} / ${st.total}`;
}

on('profile-save', (d, form) => {
  const f = fields(form), s = settings();
  const profile = { sex: f.sex, age: num(f.age), heightCm: num(f.heightCm), weight: num(f.weight), activity: f.activity };
  saveSettings({ profile, goalType: f.goalType, onboarded: true });
  const cp = calcProfile(settings());
  if (profileComplete(cp)) {
    const t = macroTargets(cp, f.goalType);
    saveSettings({ goals: { ...s.goals, ...t } });
    toast(`Targets set: ${thousands(t.kcal)} kcal · ${t.protein} g protein`);
  } else {
    toast('Saved — add age, height and weight to calculate targets');
  }
  nav.refresh();
});
on('goal-set', (d, el) => {
  const v = num(el.value);
  if (v == null || v < 0) return;
  saveSettings({ goals: { ...settings().goals, [d.k]: Math.round(v) } });
  toast('Target updated');
});
on('pref-set', (d, el) => { saveSettings({ [d.k]: el.value }); nav.refresh(); });
on('pref-toggle', (d, el) => saveSettings({ [d.k]: el.checked }));

function alertNote() {
  const st = notifyState();
  if (st === 'granted') {
    return `<div class="offline-row"><span class="small muted">Notifications are on. Tap Test, then lock your screen — it alerts after 5 seconds.</span><button class="btn small" data-act="rest-alert-test">Test</button></div>`;
  }
  if (st === 'denied') return '<p class="muted small">Notifications are blocked for this app. Allow them in the browser\'s site settings for this page (or Android Settings → Apps), then reopen the app.</p>';
  if (st === 'unsupported') return '<p class="muted small">This browser can\'t show notifications — the timer will only beep and vibrate while the app is on screen.</p>';
  return `<div class="offline-row"><span class="small muted">Needs permission to show notifications.</span><button class="btn small" data-act="rest-alert-allow">Allow</button></div>`;
}

on('rest-alert-allow', async () => {
  if (await askNotify() === 'denied') toast('Notifications are blocked — see the note below');
  nav.refresh();
});

on('rest-alert', async (d, el) => {
  saveSettings({ restAlert: el.checked });
  if (el.checked && notifyState() === 'default') {
    const st = await askNotify();
    if (st === 'denied') toast('Notifications are blocked — see the note below');
  }
  nav.refresh();
});

on('rest-alert-test', () => {
  scheduleAlert(Date.now() + 5000);
  toast('Lock your screen now — the alert comes in 5 seconds', 4000);
});

on('split-name', (d, el) => {
  const split = settings().split;
  const name = el.value.trim();
  if (!name) { el.value = split[+d.i].name; return; }
  split[+d.i].name = name;
  saveSettings({ split });
});
on('split-kind', (d, el) => {
  const split = settings().split;
  split[+d.i].kind = el.value;
  saveSettings({ split });
});
on('split-add', () => {
  const split = settings().split;
  split.push({ id: 'd_' + uid(), name: `Day ${split.length + 1}`, kind: 'full' });
  saveSettings({ split });
  nav.refresh();
});
on('split-del', (d) => {
  const split = settings().split;
  const day = split[+d.i];
  confirmSheet(`Remove “${day.name}” from your split? Workouts you already logged stay in your history.`, 'Remove', () => {
    split.splice(+d.i, 1);
    saveSettings({ split });
    nav.refresh();
  });
});

on('data-export', () => {
  const blob = new Blob([JSON.stringify(exportAll())], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `split-backup-${todayStr()}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Backup file downloaded');
});
on('data-import', (d, el) => {
  const file = el.files?.[0];
  if (!file) return;
  confirmSheet('Importing replaces everything currently in the app with the backup. Continue?', 'Import', async () => {
    try {
      await importAll(JSON.parse(await file.text()));
      dropSettingsCache();
      rebuild();
      toast('Backup imported');
      nav.refresh();
    } catch (err) {
      toast(err.message || 'Could not read that file');
    }
  });
  el.value = '';
});
on('data-wipe', () => {
  confirmSheet('Erase ALL workouts, food, steps and settings from this phone? This cannot be undone.', 'Erase everything', async () => {
    await wipeAll();
    dropSettingsCache();
    rebuild();
    toast('All data erased');
    nav.go('#/today');
  });
});
on('img-cache', async (d, el) => {
  el.disabled = true;
  const ok = await cacheImages((have, total) => {
    const s = $('#img-status');
    if (s) s.textContent = `Exercise photos saved for offline: ${have} / ${total}`;
  });
  el.disabled = false;
  toast(ok ? 'All exercise photos are available offline' : 'Could not save photos (offline storage unavailable)');
});
