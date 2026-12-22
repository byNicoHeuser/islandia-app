// Service worker: la app abre sin señal, con el mapa y los últimos datos guardados.
const V = 'isl-v7';
const T = 'isl-tiles-v3';
const SHELL = ['./', 'index.html', 'style.css', 'data.js', 'manifest.webmanifest', 'icon-192.png',
  'js/app.js', 'js/core.js', 'js/feeds.js', 'js/map.js', 'js/route.js', 'js/tools.js', 'js/trip.js', 'js/ui.js',
  'vendor/maplibre-gl.mjs', 'vendor/maplibre-gl-worker.mjs', 'vendor/maplibre-gl.css', 'assets/iceland.json',
  'assets/overpass-latin-wght-normal.woff2', 'assets/overpass-latin-ext-wght-normal.woff2', 'assets/overpass-latin-600-normal.woff2', 'assets/overpass-latin-800-normal.woff2'];
const tileKey = u => u.replace(/(\/planet\/)[^/]+(\/\d+\/\d+\/\d+)/, '$1v$2'); // igual que en js/map.js
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL).then(() => Promise.all(['data/roads.json', 'data/forecast.json', 'data/campings.json'].map(f => c.add(f).catch(() => {}))))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== T).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.host === 'tiles.openfreemap.org') {
    const tile = /\/planet\/[^/]+\/\d+\//.test(u.pathname);
    e.respondWith(caches.open(T).then(async c => {
      const k = tileKey(e.request.url), hit = await c.match(k);
      if (hit && tile) return hit;
      try { const r = await fetch(e.request); if (r.ok) c.put(k, r.clone()); return r; } catch (err) { if (hit) return hit; throw err; }
    }));
    return;
  }
  // app y estado de rutas: red primero (con límite de espera), copia guardada si no hay señal
  if (u.origin === location.origin) {
    e.respondWith(caches.open(V).then(async c => {
      const net = fetch(e.request).then(r => { if (r.ok) c.put(u.origin + u.pathname, r.clone()); return r; });
      const saved = await c.match(u.origin + u.pathname);
      if (!saved) return net;
      return Promise.race([net.catch(() => saved), new Promise(ok => setTimeout(() => ok(saved), 6000))]);
    }));
  }
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow('./#parking'))); });
