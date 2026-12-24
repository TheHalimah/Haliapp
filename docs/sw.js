// Keeps a copy of the app on the phone so it opens without internet.
const CACHE = 'hali-437673e9cb';
const FILES = ["./","app.css","app.js","bagel-fat-one-latin-400-normal.woff2","icon-192.png","icon-512.png","index.html","manifest.webmanifest","poppins-latin-400-normal.woff2","poppins-latin-500-normal.woff2","poppins-latin-600-normal.woff2","poppins-latin-ext-400-normal.woff2","poppins-latin-ext-500-normal.woff2","poppins-latin-ext-600-normal.woff2"];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Newest version when online, saved copy when not.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || caches.match('./')));
});
