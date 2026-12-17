// Offline app shell. Network first for our own files (a reload always gets the newest version); the cache is the offline fallback.
// Firestore data is not cached here; the Firebase SDK keeps its own offline copy.
const CACHE = 'rt-v7';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'core.js', 'firebase-config.js', 'firebase-store.js', 'manifest.webmanifest', 'icons/icon-192.png'];
const CACHED_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'www.gstatic.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin !== location.origin && !CACHED_HOSTS.includes(url.hostname)) return;
  if (url.hostname === 'www.gstatic.com' && !url.pathname.startsWith('/firebasejs/')) return;
  const ours = url.origin === location.origin;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(e.request, { ignoreSearch: ours });
    // no-cache: revalidate with the server, because GitHub Pages lets browsers reuse files for 10 minutes.
    const fresh = fetch(e.request, ours ? { cache: 'no-cache' } : undefined).then((res) => {
      if (res.ok || res.type === 'opaque') cache.put(e.request, res.clone());
      return res;
    });
    if (!ours) return hit || fresh; // versioned Firebase and font files never change
    return fresh.catch(() => hit);
  }));
});
