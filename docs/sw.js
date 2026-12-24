// Keeps a copy of the app on the phone so it opens without internet.
const CACHE = 'hali-3f081caa4f';
const FILES = ["./","app.css","app.js","badge.png","figtree-latin-400-normal.woff2","figtree-latin-500-normal.woff2","figtree-latin-600-normal.woff2","figtree-latin-ext-400-normal.woff2","figtree-latin-ext-500-normal.woff2","figtree-latin-ext-600-normal.woff2","icon-192.png","icon-512.png","index.html","manifest.webmanifest","young-serif-latin-400-normal.woff2","young-serif-latin-ext-400-normal.woff2"];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Newest version when online, saved copy when not.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || caches.match('./')));
});

// Reminders. The helper sends { title, body, go, habit, day, tag }.
self.addEventListener('push', (e) => {
  const m = e.data ? e.data.json() : { title: 'Hali', body: 'Something is waiting for you.', go: 'today' };
  e.waitUntil(self.registration.showNotification(m.title, {
    body: m.body, tag: m.tag || 'hali', renotify: true, icon: 'icon-192.png', badge: 'badge.png', data: m,
    actions: m.habit ? [{ action: 'done', title: 'Done' }, { action: 'skip', title: 'Not today' }] : [],
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const m = e.notification.data || {};
  const link = e.action && m.habit ? `#${e.action}=${m.habit}=${m.day}` : `#${m.go || 'today'}`;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async (open) => {
    if (!open.length) return self.clients.openWindow(`./${link}`);
    await open[0].focus();
    return open[0].postMessage({ link });
  }));
});
