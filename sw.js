// Service worker: la app abre al instante desde el teléfono, con o sin señal.
const V = 'isl-dev', HASH = {}; // al publicar, pages.yml pone acá la versión y la huella de cada archivo: solo cambian si cambió la app
const T = 'isl-tiles-v3', D = 'isl-data-v1', G = 'isl-grid-v1';
const SHELL = ['./', 'index.html', 'style.css', 'data.js', 'manifest.webmanifest', 'icon-192.png', 'icon.svg',
  'js/alerts.js', 'js/app.js', 'js/aurora.js', 'js/core.js', 'js/feeds.js', 'js/flow.js', 'js/forec.js', 'js/grid.js', 'js/hours.js', 'js/map.js', 'js/osm.js', 'js/places.js', 'js/route.js', 'js/tools.js', 'js/trip.js', 'js/ui.js', 'js/wx.js',
  'vendor/maplibre-gl.mjs', 'vendor/maplibre-gl-worker.mjs', 'vendor/maplibre-gl.css', 'assets/iceland.json', 'vendor/om/file-reader.mjs', 'vendor/om/om_file_format.web.mjs', 'vendor/om/om_file_format.web.wasm',
  'assets/overpass-latin-wght-normal.woff2', 'assets/overpass-latin-ext-wght-normal.woff2', 'assets/overpass-latin-600-normal.woff2', 'assets/overpass-latin-800-normal.woff2',
  'assets/places.txt']; // el más pesado va último
const DATA = ['roads.json', 'roads-geo.json', 'roads-svc.json', 'forecast.json', 'campings.json', 'services.json'].map(f => 'data/' + f);
const tileKey = u => u.replace(/(\/planet\/)[^/]+(\/\d+\/\d+\/\d+)/, '$1v$2'); // igual que en js/map.js
const KEEP = [T, D, G], sha = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b), 0, 8)].map(x => x.toString(16).padStart(2, '0')).join('');
// los scripts y el estilo se piden con la huella en la dirección, como los escribe scripts/stamp.mjs en index.html
const tag = u => HASH[u] && /^(js\/|data\.js$|style\.css$)/.test(u) ? '?' + HASH[u] : '';
// Una versión nueva copia de la anterior (o de una instalación que quedó a medias) todo lo que no cambió y baja solo el resto.
// La huella asegura que cada archivo sea el de esta versión: si no coincide o falta uno, no se instala y sigue andando la anterior.
async function shell() {
  const c = await caches.open(V), q = SHELL.slice();
  if (!HASH['index.html']) return c.addAll(q.map(u => new Request(u, { cache: 'no-cache' }))); // en desarrollo no hay huellas
  const old = await Promise.all((await past()).map(k => caches.open(k)));
  const bring = async u => {
    const h = HASH[u === './' ? 'index.html' : u], good = async r => r?.ok && (!h || await sha(await r.clone().arrayBuffer()) === h);
    if (h) for (const o of [c, ...old]) { const r = await o.match(u); if (await good(r)) return o === c || c.put(u, r); }
    for (const cache of h ? ['force-cache', 'reload'] : ['no-cache']) { const r = await fetch(u + tag(u), { cache, priority: 'low' }); if (await good(r)) return c.put(u, r); } // primero lo que el navegador acaba de bajar
    throw new Error('no llegó bien ' + u);
  };
  await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) await bring(q.shift()); }));
}
self.addEventListener('install', e => e.waitUntil(Promise.all([
  shell(),
  caches.open(D).then(c => Promise.all(DATA.map(async f => { if (!await c.match(f)) await c.add(f).catch(() => {}); })))
]).then(() => self.skipWaiting())));
// la versión anterior queda guardada una vuelta más, para la página que se estaba abriendo con ella
const past = async () => (await caches.keys()).filter(k => k.startsWith('isl-') && k !== V && !KEEP.includes(k));
self.addEventListener('activate', e => e.waitUntil(past().then(ks => Promise.all(ks.slice(0, -1).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// cada página recibe los archivos de su propia versión: la huella que pide dice cuál es
async function file(req, key, want) {
  const mine = HASH[key.slice(self.registration.scope.length)];
  if (want && mine && want !== mine) for (const k of await past()) { const r = await (await caches.open(k)).match(key); if (r && await sha(await r.clone().arrayBuffer()) === want) return r; }
  return await (await caches.open(V)).match(key) || fetch(req);
}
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
  e.respondWith(file(e.request, key, u.search.slice(1)));
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow('./#parking'))); });
