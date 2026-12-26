// Baja de Vegagerðin el estado de rutas, las cámaras y las estaciones, y lo guarda en data/roads.json.
// Vegagerðin no permite pedidos directos desde el navegador, así que esta copia se publica junto a la app.
import { writeFileSync, mkdirSync } from 'node:fs';

const H = { Accept: 'application/json', 'User-Agent': 'islandia-app (GitHub Pages)' };
async function get(u) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(40000) });
      if (r.ok) return await r.json();
      console.log(u, r.status);
    } catch (e) { console.log(u, e.message, e.cause && (e.cause.code || e.cause.message)); if (u.startsWith('https:')) u = 'http:' + u.slice(6); }
    await new Promise(r => setTimeout(r, 3000));
  }
  return null;
}

const base = 'https://gagnaveita.vegagerdin.is';
const [segs, pts, wfs, cams, stations] = await Promise.all([
  get(base + '/api/faerd2017_1'),
  get(base + '/api/faerdpunktar2017_1'),
  get(base + '/geoserver/gis/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=gis:faerdferlar2017_1&outputFormat=application/json&srsName=EPSG:4326'),
  get(base + '/api/vefmyndavelar2014_1'),
  get(base + '/api/vedur2014_1')
]);

// quita puntos que se apartan menos de ~40 m de la línea: conserva las curvas y pesa menos
function simplify(p, tol = 0.0004) {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p[p.length - 1]], k = Math.cos(65 * Math.PI / 180);
  const dx = (b[1] - a[1]) * k, dy = b[0] - a[0], L = Math.hypot(dx, dy);
  let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const x = (p[i][1] - a[1]) * k, y = p[i][0] - a[0], d = L ? Math.abs(x * dy - y * dx) / L : Math.hypot(x, y);
    if (d > far) { far = d; at = i; }
  }
  return far < tol ? [a, b] : [...simplify(p.slice(0, at + 1), tol).slice(0, -1), ...simplify(p.slice(at), tol)];
}
const geo = {};
if (wfs && wfs.features) for (const f of wfs.features) {
  const p = f.properties || {};
  const id = p.IdButur ?? p.idbutur ?? p.IDBUTUR ?? p.id_butur;
  if (id == null || !f.geometry) continue;
  if ((p.NAKVAEMNIFERLIS ?? -1) !== -1) continue; // Vegagerðin manda cada tramo cuatro veces, de más a menos detalle: alcanza con la más fina
  const lines = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates];
  geo[id] = (geo[id] || []).concat(lines.map(l => simplify(l.map(c => [+c[1].toFixed(4), +c[0].toFixed(4)]))));
}

// solo los campos que usa la app, para que pese poco en el teléfono
const only = (list, keys) => (list || []).map(o => Object.fromEntries(keys.map(k => [k, o[k]]).filter(([, v]) => v != null)));
const out = {
  t: new Date().toISOString(),
  segs: only(segs, ['IdButur', 'FulltNafnButs', 'StuttNafnButs', 'AstandYfirbord', 'AstandVidbotaruppl', 'AstandLysingEn']),
  pts: only(pts, ['Breidd', 'Lengd', 'Astand', 'LysingEn', 'AthsEn', 'Aths']),
  cams: only(cams, ['Maelist_nr', 'Myndavel', 'Skyring', 'Slod', 'Breidd', 'Lengd']),
  stations: only(stations, ['Nafn', 'Breidd', 'Lengd', 'Vindhradi', 'Vindhvida', 'Vindatt', 'Hiti', 'Veghiti', 'Dags'])
};
mkdirSync('data', { recursive: true });
// el trazado casi no cambia: va en un archivo aparte para que actualizar el estado pese poco
// si Vegagerðin no responde se publica de nuevo la última copia, con su hora original
const LAST = 'https://bynicoheuser.github.io/islandia-app/data/';
async function keep(name) { const old = await get(LAST + name); if (old) writeFileSync('data/' + name, JSON.stringify(old)); process.exitCode = 1; }
if (out.segs.length) writeFileSync('data/roads.json', JSON.stringify(out)); else await keep('roads.json');
if (Object.keys(geo).length > 50) writeFileSync('data/roads-geo.json', JSON.stringify(geo)); else await keep('roads-geo.json');
console.log('tramos', segs?.length, 'avisos', pts?.length, 'trazados', Object.keys(geo).length, 'cámaras', cams?.length, 'estaciones', stations?.length);
