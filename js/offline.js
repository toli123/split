// Offline support: service worker registration + background caching of exercise photos.

import { allImagePaths } from './exercises.js';

const IMG_CACHE = 'split-img-v1';

export function registerSW(onUpdate) {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const sw = reg.installing;
      sw?.addEventListener('statechange', () => {
        if (sw.state === 'activated' && navigator.serviceWorker.controller) onUpdate?.();
      });
    });
  }).catch((err) => console.warn('service worker not registered', err));
}

async function missing() {
  const cache = await caches.open(IMG_CACHE);
  const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
  const paths = allImagePaths();
  return { cache, paths, todo: paths.filter((p) => !have.has(new URL(p, location.href).pathname)) };
}

export async function imageCacheStatus() {
  if (!('caches' in window)) return { have: null, total: null };
  try {
    const { paths, todo } = await missing();
    return { have: paths.length - todo.length, total: paths.length };
  } catch { return { have: null, total: null }; }
}

/** Save every exercise photo so the library works with no signal in the gym. */
export async function cacheImages(onProgress) {
  if (!('caches' in window)) return false;
  try {
    const { cache, paths, todo } = await missing();
    let have = paths.length - todo.length;
    for (let i = 0; i < todo.length; i += 6) {
      await Promise.all(todo.slice(i, i + 6).map((p) => cache.add(p).then(() => { have++; }).catch(() => {})));
      onProgress?.(have, paths.length);
    }
    onProgress?.(have, paths.length);
    return have === paths.length;
  } catch { return false; }
}
