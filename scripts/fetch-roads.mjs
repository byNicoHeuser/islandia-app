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
// número de ruta y horario en que Vegagerðin atiende cada tramo en invierno: [número, horario]. El horario es [desde, hasta, desde y hasta del fin de semana, días de lunes a domingo],
// 0 si no tiene uno fijo, o falta si no se sabe. Revisado el 26/12/2026 a las 6:53: de los 270 tramos sin estado, ninguno estaba dentro de su horario, y los 44 de 24 horas tenían estado
const DAYS = ['MANUDAGUR', 'THRIDJUDAGUR', 'MIDVIKUDAGUR', 'FIMMTUDAGUR', 'FOSTUDAGUR', 'LAUGARDAGUR', 'SUNNUDAGUR'], NONE = ['EKKI_MOKAD', 'TILFALLANDI', 'VOR_HAUST'];
const svc = {}, most = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0];
function service(list) { // un tramo puede juntar pedazos de varias rutas u horarios: gana lo que ocupa más largo
  const len = f => [].concat(f.geometry?.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry?.coordinates || []]).reduce((s, l) => s + l.reduce((a, c, i) => i ? a + Math.hypot((c[0] - l[i - 1][0]) * .43, c[1] - l[i - 1][1]) : 0, 0), 0);
  const sum = (l, k) => { const o = {}; for (const f of l) { const v = k(f.properties); o[v] = (o[v] || 0) + len(f); } return most(o); };
  const nr = sum(list, p => p.VEGNR ?? ''), hours = JSON.parse(sum(list.filter(f => (f.properties.VEGNR ?? '') === nr), p => { const d = DAYS.map(k => p[k] === 1 ? 1 : 0).join('');
    return JSON.stringify(p.VIRKURDAGUROPIDFRA && p.VIRKURDAGUROPIDTIL && d.includes('1') ? [p.VIRKURDAGUROPIDFRA, p.VIRKURDAGUROPIDTIL, p.HELGIOPIDFRA, p.HELGIOPIDTIL, d] : NONE.includes(p.SNJOMOKSTURSREGLA) ? 0 : null); }));
  return hours == null ? [nr] : [nr, hours];
}
const geo = {};
if (wfs && wfs.features) for (const f of wfs.features) {
  const p = f.properties || {};
  const id = p.IdButur ?? p.idbutur ?? p.IDBUTUR ?? p.id_butur;
  if (id == null || !f.geometry) continue;
  if ((p.NAKVAEMNIFERLIS ?? -1) !== -1) continue; // Vegagerðin manda cada tramo cuatro veces, de más a menos detalle: alcanza con la más fina
  const lines = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates];
  geo[id] = (geo[id] || []).concat(lines.map(l => simplify(l.map(c => [+c[1].toFixed(4), +c[0].toFixed(4)]))));
  (svc[id] ||= []).push(f);
}
for (const id in svc) svc[id] = service(svc[id]);

// solo los campos que usa la app, para que pese poco en el teléfono
const only = (list, keys) => (list || []).map(o => Object.fromEntries(keys.map(k => [k, o[k]]).filter(([, v]) => v != null)));
// la hora es la que declara Vegagerðin, igual que en la app: si su servicio se congela, no parece recién bajado
const stated = Math.max(0, ...(segs || []).map(s => Date.parse(s.DagsKeyrtUt) || 0));
const out = {
  t: new Date(stated || Date.now()).toISOString(),
  // AstandLysing dice si un tramo intransitable tiene servicio en invierno: solo hace falta en esos
  segs: only((segs || []).map(s => s.AstandYfirbord === 'OFAERT_ANNAD' ? s : { ...s, AstandLysing: null }), ['IdButur', 'FulltNafnButs', 'StuttNafnButs', 'AstandYfirbord', 'AstandVidbotaruppl', 'AstandLysingEn', 'AstandLysing', 'DagsSkrad']),
  pts: only(pts, ['Breidd', 'Lengd', 'Astand', 'LysingEn', 'AthsEn', 'Aths', 'DagsSkrad', 'GildirTil']),
  cams: only(cams, ['Maelist_nr', 'Myndavel', 'Skyring', 'Slod', 'Breidd', 'Lengd']),
  stations: only(stations, ['Nafn', 'Breidd', 'Lengd', 'Vindhradi', 'Vindhvida', 'Vindatt', 'Hiti', 'Veghiti', 'Dags', 'Nr_Vedurstofa'])
};
mkdirSync('data', { recursive: true });
// el trazado casi no cambia: va en un archivo aparte para que actualizar el estado pese poco
// si Vegagerðin no responde se publica de nuevo la última copia, con su hora original
const LAST = 'https://bynicoheuser.github.io/islandia-app/data/';
async function keep(name) { const old = await get(LAST + name); if (old) writeFileSync('data/' + name, JSON.stringify(old)); process.exitCode = 1; }
if (out.segs.length) writeFileSync('data/roads.json', JSON.stringify(out)); else await keep('roads.json');
if (Object.keys(geo).length > 50) writeFileSync('data/roads-geo.json', JSON.stringify(geo)); else await keep('roads-geo.json');
if (Object.keys(svc).length > 50) writeFileSync('data/roads-svc.json', JSON.stringify(svc)); else await keep('roads-svc.json');
console.log('tramos', segs?.length, 'avisos', pts?.length, 'trazados', Object.keys(geo).length, 'cámaras', cams?.length, 'estaciones', stations?.length);
