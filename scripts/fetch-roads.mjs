// Baja el estado de rutas de Vegagerðin y lo guarda en data/roads.json.
// Vegagerðin no permite pedidos directos desde el navegador, así que esta copia se publica junto a la app.
import { writeFileSync, mkdirSync } from 'node:fs';

const H = { Accept: 'application/json', 'User-Agent': 'islandia-app (GitHub Pages)' };
async function get(u) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(u, { headers: H });
      if (r.ok) return await r.json();
      console.log(u, r.status);
    } catch (e) { console.log(u, e.message, e.cause && (e.cause.code || e.cause.message)); if (u.startsWith('https:')) u = 'http:' + u.slice(6); }
    await new Promise(r => setTimeout(r, 3000));
  }
  return null;
}

const base = 'https://gagnaveita.vegagerdin.is';
const [segs, pts, wfs] = await Promise.all([
  get(base + '/api/faerd2017_1'),
  get(base + '/api/faerdpunktar2017_1'),
  get(base + '/geoserver/gis/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=gis:faerdferlar2017_1&outputFormat=application/json&srsName=EPSG:4326')
]);

const geo = {};
if (wfs && wfs.features) for (const f of wfs.features) {
  const p = f.properties || {};
  const id = p.IdButur ?? p.idbutur ?? p.IDBUTUR ?? p.id_butur;
  if (id == null || !f.geometry) continue;
  const lines = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates];
  geo[id] = (geo[id] || []).concat(lines.map(l => l.filter((_, i) => i % 3 === 0 || i === l.length - 1).map(c => [+c[1].toFixed(4), +c[0].toFixed(4)])));
}

mkdirSync('data', { recursive: true });
writeFileSync('data/roads.json', JSON.stringify({ t: new Date().toISOString(), segs: segs || [], pts: pts || [], geo }));
console.log('tramos', segs?.length, 'avisos', pts?.length, 'trazados', Object.keys(geo).length);
