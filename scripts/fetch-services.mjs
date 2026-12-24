// Copia de OpenStreetMap los servicios de toda Islandia a data/services.json, para que "Cerca" abra al instante.
// Cambian poco: si la copia publicada tiene menos de 3 días se reutiliza y no se molesta a Overpass.
import { mkdirSync, writeFileSync } from 'node:fs';
import { readOsm, OSMQ } from '../js/osm.js';

async function get(u, ms) { try { const r = await fetch(u, { headers: { 'user-agent': 'islandia-app (GitHub Pages)' }, signal: AbortSignal.timeout(ms) }); if (r.ok) return await r.json(); console.log(u.slice(0, 60), r.status); } catch (e) { console.log(u.slice(0, 60), e.message); } return null; }
const old = await get('https://bynicoheuser.github.io/islandia-app/data/services.json', 20000), age = old ? Date.now() - Date.parse(old.t) : Infinity;
let out = age < 3 * 864e5 ? old : null;
for (const h of ['overpass-api.de', 'overpass.private.coffee']) if (!out) {
  const r = await get(`https://${h}/api/interpreter?data=${encodeURIComponent(OSMQ)}`, 90000), s = r && r.elements ? readOsm(r.elements) : [];
  if (s.length > 100) out = { t: new Date().toISOString(), s };
}
out ||= old; if (!out) throw new Error('OpenStreetMap no respondió');
mkdirSync('data', { recursive: true }); writeFileSync('data/services.json', JSON.stringify(out));
console.log('servicios', out.s.length, 'de', out.t);
