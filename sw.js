// Loads the newest files when online and the saved copy when offline.
const CACHE = 'fuelbook-v2';
const FILES = ['./', 'index.html', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'zxing.js', 'zxing_reader.wasm'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('fuelbook-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const { request: r } = e;
  if (r.method !== 'GET' || !r.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), hit = await cache.match(r, { ignoreSearch: true });
    const net = fetch(r.url, { cache: 'no-cache' }).then(async res => { if (res.ok) await cache.put(r.url.split(/[?#]/)[0], res.clone()); return res; });
    if (!hit) return net;
    net.catch(() => {});
    const slow = new Promise(ok => setTimeout(ok, 3000, hit)); // don't hang on a weak signal
    return Promise.race([net.then(res => res.ok ? res : hit, () => hit), slow]);
  })());
});
