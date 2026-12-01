// PromptLive service worker: makes the site installable and keeps the app shell available offline.
// AI calls (/api/*) and camera/media always go to the network.
const CACHE = 'promptlive-v18';
const SHELL = ['/', '/index.html', '/styles.css', '/app.js', '/data.js', '/catalog.js', '/catalog-more.js', '/game.js', '/protips.js', '/chatfiles.js', '/manifest.webmanifest', '/icons/icon-192.png', '/brand/logo.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Network first, so every deploy shows up immediately; fall back to the cache when offline.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request).then((hit) => hit || caches.match('/index.html'))),
  );
});
