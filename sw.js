// Service worker: la app abre al instante desde el teléfono, con o sin señal.
const V = 'isl-dev'; // al publicar, pages.yml pone acá la versión
const T = 'isl-tiles-v3', D = 'isl-data-v1', G = 'isl-grid-v1';
const SHELL = ['./', 'index.html', 'style.css', 'data.js', 'manifest.webmanifest', 'icon-192.png', 'icon.svg',
  'js/app.js', 'js/aurora.js', 'js/core.js', 'js/feeds.js', 'js/flow.js', 'js/forec.js', 'js/grid.js', 'js/map.js', 'js/osm.js', 'js/route.js', 'js/tools.js', 'js/trip.js', 'js/ui.js', 'js/wx.js',
  'vendor/maplibre-gl.mjs', 'vendor/maplibre-gl-worker.mjs', 'vendor/maplibre-gl.css', 'assets/iceland.json', 'vendor/om/file-reader.mjs', 'vendor/om/om_file_format.web.mjs', 'vendor/om/om_file_format.web.wasm',
  'assets/overpass-latin-wght-normal.woff2', 'assets/overpass-latin-ext-wght-normal.woff2', 'assets/overpass-latin-600-normal.woff2', 'assets/overpass-latin-800-normal.woff2'];
const DATA = ['roads.json', 'roads-geo.json', 'roads-svc.json', 'forecast.json', 'campings.json', 'services.json'].map(f => 'data/' + f);
const tileKey = u => u.replace(/(\/planet\/)[^/]+(\/\d+\/\d+\/\d+)/, '$1v$2'); // igual que en js/map.js
self.addEventListener('install', e => e.waitUntil(Promise.all([
  caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))),
  caches.open(D).then(c => Promise.all(DATA.map(async f => { if (!await c.match(f)) await c.add(f).catch(() => {}); })))
]).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('isl-') && ![V, T, D, G].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.host === 'tiles.openfreemap.org') {
    const tile = /\/planet\/[^/]+\/\d+\//.test(u.pathname);
    e.respondWith(caches.open(T).then(async c => {
      const k = tileKey(e.request.url), hit = await c.match(k);
      if (hit && tile) return hit;
      const net = fetch(e.request).then(r => { if (r.ok) c.put(k, r.clone()); return r; });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; } // índice del mapa: el guardado ya, el nuevo para la próxima
      return net;
    }));
    return;
  }
  if (u.host === 'elevation-tiles-prod.s3.amazonaws.com') { // relieve del mapa del clima: no cambia nunca
    e.respondWith(caches.open(T).then(async c => await c.match(e.request.url) || fetch(e.request).then(r => { if (r.ok) c.put(e.request.url, r.clone()); return r; })));
    return;
  }
  if (u.origin !== location.origin) return;
  const key = u.origin + u.pathname;
  // datos: red primero, con límite de espera; la app ya muestra la copia guardada mientras tanto
  if (u.pathname.includes('/data/')) {
    e.respondWith(caches.open(D).then(async c => {
      const net = fetch(e.request).then(r => { if (r.ok) c.put(key, r.clone()); return r; }), saved = await c.match(key);
      if (!saved) return net;
      return Promise.race([net.then(r => r.ok ? r : saved, () => saved), new Promise(ok => setTimeout(() => ok(saved), 12000))]);
    }));
    return;
  }
  // la app: siempre la versión guardada completa. Una versión nueva se instala entera y recién ahí reemplaza a la anterior
  e.respondWith(caches.open(V).then(async c => await c.match(key) || fetch(e.request)));
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow('./#parking'))); });
