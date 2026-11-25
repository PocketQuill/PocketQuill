const VERSION = 'f1facfed4f34151b60f4';
const scope = new URL(self.registration.scope);
const prefix = 'ledger-local-static:' + scope.pathname + ':';
const cacheName = prefix + VERSION;
const assets = ["index.html","styles.css","app.js","model.js","vault.js","csv.js","bank.js","views.js","forms.js","manifest.webmanifest","assets/icon-192.png","assets/icon-512.png","assets/icon-maskable-512.png","assets/apple-touch-180.png","assets/favicon-32.png","assets/PocketQuill-03-wallet.svg","assets/ledger-template.csv","assets/ledger-sample.csv","assets/CSV-FIELD-GUIDE.md"];
const urls = new Set(assets.map(path => new URL(path, scope).href));
const index = new URL('index.html', scope).href;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
    [...urls].map(url => new Request(url, { cache: 'reload', credentials: 'same-origin' }))
  )));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName && !name.slice(prefix.length).includes('/')) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== scope.origin) return;
  const root = url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html';
  const target = event.request.mode === 'navigate' && root ? index : url.href;
  if (!urls.has(target)) return;
  event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(target)) ?? fetch(event.request)));
});
self.addEventListener('message', event => {
  if (event.data === 'ACTIVATE_UPDATE') self.skipWaiting();
});
