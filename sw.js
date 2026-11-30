// Service worker: makes the app installable and fully usable offline.
// App files refresh themselves in the background; bump VERSION only to force a clean re-download.
const VERSION = 'v1';
const SHELL = `split-shell-${VERSION}`;
const IMG = 'split-img-v1';

const SHELL_FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/util.js', 'js/store.js', 'js/logic.js', 'js/ui.js', 'js/charts.js',
  'js/exercises.js', 'js/fooddata.js', 'js/offline.js',
  'js/views/today.js', 'js/views/train.js', 'js/views/library.js', 'js/views/food.js',
  'js/views/move.js', 'js/views/stats.js', 'js/views/settings.js',
  'data/exercises.json', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('split-shell-') && key !== SHELL) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// ---- rest timer alert ----
// Shown from here so it still arrives when the screen is off or the app is in the
// background. waitUntil keeps the worker alive until it fires (browsers allow a few minutes).
let restJob = null;

self.addEventListener('message', (e) => {
  const m = e.data || {};
  if (m.type !== 'rest' && m.type !== 'rest-cancel') return;
  if (restJob) { clearTimeout(restJob.timer); restJob.done(); restJob = null; }
  const closing = self.registration.getNotifications({ tag: 'rest' })
    .then((ns) => ns.forEach((n) => n.close())).catch(() => {});
  if (m.type === 'rest-cancel') { e.waitUntil(closing); return; }
  const job = {};
  const fired = new Promise((done) => {
    job.done = done;
    job.timer = setTimeout(() => {
      if (restJob === job) restJob = null;
      done(showRestAlert());
    }, Math.max(0, m.at - Date.now()));
  });
  restJob = job;
  e.waitUntil(Promise.all([closing, fired]));
});

async function showRestAlert() {
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (wins.some((c) => c.visibilityState === 'visible')) return; // the open app alerts itself
  try {
    await self.registration.showNotification('Rest over', {
      body: 'Time for your next set',
      tag: 'rest',
      renotify: true,
      vibrate: [400, 150, 400, 150, 400],
      icon: 'icons/icon-192.png',
    });
  } catch { /* notifications not allowed */ }
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.length) return wins[0].focus();
    return self.clients.openWindow('./');
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // food database etc. go straight to the network

  if (url.pathname.includes('/img/')) {
    // photos: cache first, fill the cache as they are viewed
    e.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) (await caches.open(IMG)).put(req, res.clone());
      return res;
    })());
    return;
  }

  // app shell: answer from the cache at once (instant + offline) and refresh the cached
  // copy in the background, so a new deploy is picked up the next time the app opens.
  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const hit = await cache.match(req, { ignoreSearch: true });
    const fresh = fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    e.waitUntil(fresh);
    if (hit) return hit;
    const res = await fresh;
    if (res) return res;
    if (req.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
    return Response.error();
  })());
});
