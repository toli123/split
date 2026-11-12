// Persistence: everything lives in IndexedDB on the device, mirrored in memory.

const DB_NAME = 'split-db';
const DB_VERSION = 1;
// workouts, food (diary entries), lib (food library / recents), meals (saved meals),
// cardio, days (steps / body weight / water, keyed by date), custom (exercises), kv
export const STORES = ['workouts', 'food', 'lib', 'meals', 'cardio', 'days', 'custom', 'kv'];
const keyOf = (store) => (store === 'days' ? 'date' : 'id');

const mem = {};
for (const s of STORES) mem[s] = new Map();
let db = null;
export let persistent = true;

function openDb() {
  return new Promise((resolve, reject) => {
    const rq = indexedDB.open(DB_NAME, DB_VERSION);
    rq.onupgradeneeded = () => {
      for (const s of STORES) {
        if (!rq.result.objectStoreNames.contains(s)) rq.result.createObjectStore(s, { keyPath: keyOf(s) });
      }
    };
    rq.onsuccess = () => resolve(rq.result);
    rq.onerror = () => reject(rq.error);
    rq.onblocked = () => reject(new Error('database blocked'));
  });
}

function readAll(store) {
  return new Promise((resolve, reject) => {
    const rq = db.transaction(store).objectStore(store).getAll();
    rq.onsuccess = () => resolve(rq.result);
    rq.onerror = () => reject(rq.error);
  });
}

export async function load() {
  try {
    db = await openDb();
    const lists = await Promise.all(STORES.map(readAll));
    STORES.forEach((s, i) => {
      mem[s].clear();
      for (const o of lists[i]) mem[s].set(o[keyOf(s)], o);
    });
  } catch (err) {
    console.warn('IndexedDB unavailable, data will not be saved', err);
    db = null;
    persistent = false;
  }
  // Ask the browser not to evict our data under storage pressure.
  try { navigator.storage?.persist?.(); } catch { /* optional */ }
}

export const all = (store) => [...mem[store].values()];
export const get = (store, id) => mem[store].get(id);

export function put(store, obj) {
  mem[store].set(obj[keyOf(store)], obj);
  if (db) {
    try {
      db.transaction(store, 'readwrite').objectStore(store).put(obj);
    } catch (err) { console.warn('save failed', err); }
  }
  return obj;
}

export function del(store, id) {
  mem[store].delete(id);
  if (db) {
    try {
      db.transaction(store, 'readwrite').objectStore(store).delete(id);
    } catch (err) { console.warn('delete failed', err); }
  }
}

export const kv = (id, fallback) => {
  const row = mem.kv.get(id);
  return row ? row.value : fallback;
};
export const setKv = (id, value) => put('kv', { id, value });

/** Day record (steps, weight, water) — created lazily. */
export const day = (date) => mem.days.get(date) || { date };
export const setDay = (date, patch) => put('days', { ...day(date), ...patch });

export function exportAll() {
  const data = {};
  for (const s of STORES) data[s] = all(s);
  return { app: 'split', version: 1, exported: new Date().toISOString(), data };
}

export async function importAll(json) {
  if (!json || json.app !== 'split' || !json.data) throw new Error('Not a Split backup file');
  for (const s of STORES) {
    const rows = Array.isArray(json.data[s]) ? json.data[s] : [];
    mem[s].clear();
    for (const o of rows) if (o && o[keyOf(s)] != null) mem[s].set(o[keyOf(s)], o);
  }
  if (!db) return;
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORES, 'readwrite');
    for (const s of STORES) {
      const os = tx.objectStore(s);
      os.clear();
      for (const o of mem[s].values()) os.put(o);
    }
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

export async function wipeAll() {
  await importAll({ app: 'split', data: {} });
}
