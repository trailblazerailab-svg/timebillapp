/* TimeBill service worker: caches the app shell only. /api is never handled here (always the network),
   so API responses are never cached and the backup download is untouched. */
const CACHE = 'timebill-shell-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];

const OFFLINE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>TimeBill is offline</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#eaf3f8;color:#1b2d3a;font:16px/1.4 system-ui,sans-serif;text-align:center;padding:24px}
@media (prefers-color-scheme:dark){body{background:#0e1a23;color:#e4f0f7}}
h1{font-size:20px;margin:0 0 8px}p{margin:0 0 16px}button{min-height:44px;padding:0 20px;font:inherit;border-radius:12px;border:0;background:#1f5f82;color:#fff}</style></head>
<body><main><h1>TimeBill is offline</h1><p>Cannot reach the server. Check that TimeBill is running and your connection is up, then try again.</p>
<button onclick="location.reload()">Try again</button></main></body></html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/api' || url.pathname.startsWith('/__e2e')) return; // network only, never cached

  if (req.mode === 'navigate') {
    // Network first so a new build is picked up; fall back to the cached shell, then the offline page.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('/', copy)); }
          return res;
        })
        .catch(() => caches.match('/').then((r) => r || new Response(OFFLINE_HTML, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }))),
    );
    return;
  }

  // Built assets (hashed file names) and icons: cache first, fill the cache from the network.
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});
