// Fuentes de datos: rutas, cámaras, estaciones, viento, alertas, auroras y servicios.
import { DATA, RELAY, store, get, getData, sources, emit, km, isoDay, soon } from './core.js';
import { parse, pack } from './forec.js';
import { readOsm, OSMQ } from './osm.js';

export const live = { roads: null, roadsT: 0, points: [], cams: [], stations: [], stationsT: 0, warnings: null, kp: null, grid: null, services: null, osm: null, gas: null, gasT: 0, camps: null };
const pick = (o, k) => o[k] ?? o[k.toLowerCase()] ?? o[k[0].toLowerCase() + k.slice(1)];

/* ---------- estado de rutas (copia de Vegagerðin que publica GitHub Actions) ---------- */
// código: [texto, color, gravedad]. 8 o más = no se puede pasar.
export const COND = {
  GREIDFAERT: ['Transitable', '#2f9e6e', 0], HALKUBLETTIR: ['Placas de hielo', '#4fa8dc', 2], HALKA: ['Hielo', '#2368c9', 3],
  FLUGHALT: ['Muy resbaladiza', '#b0109e', 5], KRAP: ['Nieve aguada en la calzada', '#6f93ab', 2], SNJOTHEKJA: ['Nieve en la calzada', '#8d84f0', 3],
  THAEFINGUR: ['Nieve pesada', '#6d43c4', 4], THUNGFAERT: ['Difícil de transitar', '#e0671c', 5], FAERT_FJALLABILUM: ['Solo 4x4 de montaña', '#96562f', 6],
  OFAERT_VEDUR: ['Intransitable por clima', '#d3172f', 8], OFAERT_ANNAD: ['Intransitable', '#d3172f', 8], LOKAD: ['Cerrada', '#d3172f', 9],
  EKKI_I_THJONUSTU: ['Sin servicio invernal', '#7f8c94', 1], OTHEKKT: ['Sin datos', '#a9b4ba', 1]
};
// en el mapa, cinco grupos fáciles de distinguir; el detalle de Vegagerðin se lee al tocar el tramo
export const CLS = {
  ok: { color: '#2f9e6e', short: 'libre', long: 'Sin nieve ni hielo informados.' },
  ice: { color: '#2368c9', short: 'hielo o nieve', long: 'Placas de hielo, hielo, aguanieve o nieve. Se pasa despacio y con clavos.' },
  hard: { color: '#f08a24', short: 'difícil', long: 'Muy resbaladiza, nieve pesada o solo para 4x4 de montaña.' },
  shut: { color: '#d3172f', short: 'cerrada', long: 'Cerrada, prohibida o intransitable por el clima.' },
  mont: { color: '#a5686f', short: 'sin servicio', long: 'Caminos sin mantenimiento en invierno, intransitables. Casi todos son de montaña.' },
  nd: { color: '#8a979d', short: 'sin datos', long: 'Vegagerðin no informa el estado o no la mantiene en invierno.' }
};
// OFAERT_ANNAD junta dos cosas: caminos que en invierno no se mantienen ("ekki í þjón.") y rutas con servicio que hoy no se pueden pasar
const unserved = s => { const t = pick(s, 'AstandLysing'); return pick(s, 'AstandYfirbord') === 'OFAERT_ANNAD' && (t == null || /þjón/i.test(t)); };
const clsOf = (sev, mont) => mont ? 'mont' : sev >= 8 ? 'shut' : sev >= 4 ? 'hard' : sev >= 2 ? 'ice' : sev ? 'nd' : 'ok';
// códigos que no dicen cómo está el camino, aunque el tramo figure en la lista
const BLIND = ['OTHEKKT', 'EKKI_I_THJONUSTU'];
// gravedad de lo que se suma al estado del piso: una ruta sin hielo con temporal no es una ruta despejada
const EXTRA_SEV = { STORHRID: 5, OVEDUR: 5, SANDBYLUR: 5, FAERT_FJALLABILUM: 6, SKAFRENNINGUR: 3, SNJOKOMA: 3, THOKA: 2, ELJAGANGUR: 2, STEINKAST: 2, OSLETTUR_VEGUR: 2, MOKSTUR: 2 };
export const EXTRA = { ALLUR_AKSTUR_BANN: 'prohibido circular', ELJAGANGUR: 'chaparrones de nieve', FAERT_FJALLABILUM: 'solo 4x4 de montaña', MOKSTUR: 'limpiando nieve', OSLETTUR_VEGUR: 'calzada irregular', OVEDUR: 'viento muy fuerte', SANDBYLUR: 'tormenta de arena', SKAFRENNINGUR: 'nieve volada', SNJOKOMA: 'nevando', STEINKAST: 'piedras sueltas', STORHRID: 'tormenta de nieve', THOKA: 'niebla' };
const POINTS = { VEGAVINNA: 'Obras', ALLUR_AKSTUR_BANN: 'Prohibido circular', VATNASKEMMDIR: 'Daños por agua', STEINKAST: 'Piedras sueltas', OSLETTUR_VEGUR: 'Calzada irregular', HOLUR_I_VEGI: 'Pozos', TONN_ALLS: 'Límite de peso', ANNAD: 'Aviso de Vegagerðin' }, MINOR = ['VEGAVINNA', 'HOLUR_I_VEGI', 'TONN_ALLS'];
// Casi la mitad de los avisos viene solo en islandés. Con estas palabras se arma un resumen, siempre rotulado como automático: [palabra, resumen, si pesa en el veredicto]
const HINTS = [[/sjó(?!n)|ölduhæð/i, 'Puede entrar el mar a la ruta', 1], [/snjóflóð/i, 'Riesgo de avalancha', 1], [/lokað|lokast/i, 'Puede haber cortes', 1], [/spreng/i, 'Voladuras, cortes breves'], [/þrenging/i, 'Calzada angosta'], [/hámarkshraði/i, 'Velocidad reducida']];
export const ROADS_OLD = 3 * 3600e3;
export const roadsStale = () => !live.roadsT || Date.now() - live.roadsT > ROADS_OLD;
export const pointsStale = () => !live.pointsT || Date.now() - live.pointsT > ROADS_OLD;

const https = u => String(u || '').replace(/^http:/, 'https:');
const isUrl = u => /^https:\/\/[^\s"'<>]+$/.test(u);

// última copia guardada en el teléfono: se muestra al instante mientras se pide la nueva
async function saved(url) { try { const r = await caches.match(new URL(url, location.href).href); return r ? await r.json() : null; } catch { return null; } }
let geo = null;
// Con el relevo (relay/worker.js) el estado llega directo de Vegagerðin y sale primero. La copia de GitHub, que atrasa horas, queda de respaldo, y siempre gana lo más nuevo.
const LIVE = 'data/roads-live.json';
let roadsRaw = null, shown = null;
export async function loadRoads() { const relay = relayRoads().catch(() => {}); await Promise.all([relay, copyRoads(relay)]); loadSvc(); }
// lo guardado se muestra una sola vez y completo: la copia más nueva, con su trazado y sus cámaras
const showSaved = () => shown ||= Promise.all([LIVE, DATA + 'roads.json', DATA + 'roads-geo.json'].map(saved)).then(([l, c, g]) => {
  geo ||= g; const m = [l, c].filter(m => m?.segs?.length).sort((a, b) => Date.parse(b.t) - Date.parse(a.t))[0];
  if (m && !live.roads) useRoads({ ...m, cams: c?.cams || m.cams }, geo || m.geo || {});
}).catch(() => {});
async function relayRoads() {
  if (!RELAY) return;
  const ask = (n, part) => getData(n, RELAY + part, { timeout: 20000, init: { cache: 'no-cache', priority: 'high' }, valid: d => Array.isArray(d) && (part !== '/segs' || d.length > 50) }).then(r => r?.d);
  const [segs, pts, stations] = await Promise.all([ask('Estado de rutas en vivo (Vegagerðin)', '/segs'), ask('Avisos de ruta en vivo (Vegagerðin)', '/pts').then(d => d || ask('Avisos de ruta en vivo (Vegagerðin)', '/pts')), ask('Estaciones de ruta en vivo (Vegagerðin)', '/stations'), showSaved()]);
  if (!segs) return;
  const t = Math.max(...segs.map(s => Date.parse(s.DagsKeyrtUt) || 0)); if (!t) return; // la hora es la que declara Vegagerðin, no la del pedido
  const old = roadsRaw || {}, m = { t: new Date(t).toISOString(), segs, pts: pts || old.pts, pt: pts ? 0 : old.pt || Date.parse(old.t) || 0, stations: stations || old.stations, cams: old.cams };
  useRoads(m, geo || {});
  try { await (await caches.open('isl-data-v1')).put(new URL(LIVE, location.href).href, new Response(JSON.stringify(m))); } catch {}
}
let lines = null;
async function copyRoads(relay) {
  await showSaved(); const had = geo;
  if (had && roadsRaw?.cams) await soon(relay, 3000); // con algo completo a la vista, la copia deja pasar al estado en vivo; si el relevo tarda, sale igual
  // el trazado se pide una vez por visita; casi siempre es igual al guardado, así que el estado no lo espera
  lines ||= getData('Trazado de rutas (Vegagerðin)', DATA + 'roads-geo.json', { timeout: 40000, valid: d => d && Object.keys(d).length > 50 }).then(r => { if (!r) lines = null; else if (!geo || JSON.stringify(r.d) !== JSON.stringify(geo)) geo = r.d; });
  const r = await getData('Rutas, cámaras y estaciones (Vegagerðin)', DATA + 'roads.json', { timeout: 25000, init: { cache: 'no-cache' }, valid: d => d && d.segs && d.segs.length });
  if (r && had) useRoads(r.d, geo);
  await lines; const m = r?.d || roadsRaw;
  if (m && (geo !== had || r && !had)) useRoads(m, geo || m.geo || {}); else if (!r) emit('roads');
}
// número de ruta y horario de servicio de cada tramo (lo arma scripts/fetch-roads.mjs). Si el archivo falta, la app no dice nada de eso
let svc = null;
const meta = id => { const s = svc?.[id]; return s ? { nr: s[0], hours: s[1] } : {}; };
async function loadSvc() {
  if (svc) return; const u = DATA + 'roads-svc.json';
  try { const r = await fetch(u); if (r.ok) svc = await r.json(); } catch {}
  if (svc ||= await saved(u)) { for (const r of live.roads || []) Object.assign(r, meta(r.id)); emit('svc'); }
}
const clock = t => t === '00:00' ? '24' : t.replace(/^0/, '').replace(':00', ''), DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'], span = (x, y) => x === y ? 'las 24 horas' : `de ${clock(x)} a ${clock(y)}`;
// "todos los días, de 7:30 a 21:30 (fin de semana, de 8 a 21)"; '' si no se sabe
export function openHours(r) {
  if (!Array.isArray(r.hours)) return ''; const [a, b, c, d, days] = r.hours, names = l => l.map(x => x === 'sábado' || x === 'domingo' ? x + 's' : x).join(', ').replace(/, ([^,]+)$/, ' y $1'), l = DAYS.filter((_, i) => days[i] === '1'), off = DAYS.filter(x => !l.includes(x)), end = l.filter(x => DAYS.indexOf(x) > 4);
  return `${l.length === 7 ? 'todos los días' : l.length === 5 && !end.length ? 'de lunes a viernes' : off.length < 3 ? `todos los días menos los ${names(off)}` : `los ${names(l)}`}, ${span(a, b)}${c && d && end.length && (c !== a || d !== b) ? ` (${end.length > 1 ? 'fin de semana' : end[0] + 's'}, ${span(c, d)})` : ''}`;
}
// lo mismo para un día puntual (AAAA-MM-DD): "de 11 a 19", "no" si ese día no se atiende
export function openOn(r, day) { if (!Array.isArray(r.hours)) return ''; const w = (new Date(day).getUTCDay() + 6) % 7, [a, b, c, d, days] = r.hours; return days[w] !== '1' ? 'no' : w > 4 && c && d ? span(c, d) : span(a, b);
}
function useRoads(m, geo) {
  // si llega algo más viejo que lo que ya se ve, solo completa lo que faltaba (trazado, cámaras)
  if (roadsRaw && Date.parse(m.t) < Date.parse(roadsRaw.t)) m = { ...roadsRaw, cams: m.cams || roadsRaw.cams, pts: roadsRaw.pts || m.pts, pt: roadsRaw.pts ? roadsRaw.pt : Date.parse(m.t), stations: roadsRaw.stations || m.stations };
  else if (roadsRaw && !m.cams) m.cams = roadsRaw.cams;
  roadsRaw = m;
  live.roadsT = +new Date(m.t);
  live.pointsT = m.pts ? m.pt || live.roadsT : 0; // pt: hora de los avisos, solo si son más viejos que el estado
  live.roads = m.segs.map(s => {
    const code = pick(s, 'AstandYfirbord') || 'OTHEKKT', extra = pick(s, 'AstandVidbotaruppl');
    const c = COND[code] || [pick(s, 'AstandLysingEn') || code, '#7f8c94', 1];
    const ban = extra === 'ALLUR_AKSTUR_BANN', sev = ban ? 9 : c[2], cls = clsOf(sev, !ban && unserved(s));
    return { id: pick(s, 'IdButur'), name: pick(s, 'FulltNafnButs') || pick(s, 'StuttNafnButs') || 'Tramo sin nombre', code,
      label: ban ? 'Prohibido circular' : cls === 'mont' ? 'Intransitable, sin servicio invernal' : c[0], cls, color: CLS[cls].color, sev,
      known: !!COND[code] && !BLIND.includes(code), risk: Math.max(sev, EXTRA_SEV[extra] || 0), reg: Date.parse(pick(s, 'DagsSkrad')) || 0, // reg: cuándo registró Vegagerðin este estado
      extra: !ban && EXTRA[extra] || '', geo: geo[pick(s, 'IdButur')] || null, ...meta(pick(s, 'IdButur')) };
  }).sort((a, b) => b.sev - a.sev);
  live.points = (m.pts || []).map(p => { const code = pick(p, 'Astand'), raw = String(pick(p, 'Aths') || '').trim(), en = String(pick(p, 'AthsEn') || '').trim(), hit = HINTS.filter(h => h[0].test(raw));
    return { lat: +pick(p, 'Breidd'), lon: +pick(p, 'Lengd'), ban: code === 'ALLUR_AKSTUR_BANN', label: POINTS[code] || POINTS.ANNAD, txt: en || raw, is: !en && !!raw, // is: el texto está solo en islandés
      sum: hit.map(h => h[1]).join('. '), minor: MINOR.includes(code), heavy: hit.find(h => h[2])?.[1] || (code === 'ANNAD' ? 'leelo antes de salir' : ''), since: Date.parse(pick(p, 'DagsSkrad')) || 0, until: Date.parse(pick(p, 'GildirTil')) || 0 };
  }).filter(p => p.lat && p.lon && !(p.until && p.until < Date.now())).map((p, i) => ({ ...p, i }));
  // varias cámaras por poste: se agrupan por lugar
  const sites = new Map();
  for (const c of m.cams || []) {
    const lat = +pick(c, 'Breidd'), lon = +pick(c, 'Lengd'), url = https(pick(c, 'Slod'));
    if (!lat || !lon || !isUrl(url)) continue;
    const k = pick(c, 'Maelist_nr') || lat.toFixed(3) + ',' + lon.toFixed(3);
    if (!sites.has(k)) sites.set(k, { id: String(k), n: String(pick(c, 'Myndavel') || 'Cámara'), lat, lon, shots: [] });
    sites.get(k).shots.push({ url, txt: pick(c, 'Skyring') || '' });
  }
  live.cams = [...sites.values()];
  live.roadStations = (m.stations || []).map(s => ({ id: pick(s, 'Nr_Vedurstofa'), n: pick(s, 'Nafn'), lat: +pick(s, 'Breidd'), lon: +pick(s, 'Lengd'), f: num(pick(s, 'Vindhradi')), fg: num(pick(s, 'Vindhvida')),
    d: num(pick(s, 'Vindatt')), t: num(pick(s, 'Hiti')), road: num(pick(s, 'Veghiti')), time: isDate(pick(s, 'Dags')) })).filter(s => s.lat && s.lon && s.f != null);
  mergeStations(); emit('roads');
}
const num = v => v == null || v === '' || isNaN(+v) ? null : +v;
function isDate(s) { // "12.12.2026 11:50:00" u hora ISO
  const m = /^(\d+)\.(\d+)\.(\d{4}) (\d+):(\d+)/.exec(s || '');
  if (m) return Date.UTC(+m[3], m[2] - 1, +m[1], +m[4], +m[5]);
  if (!s) return 0; const x = String(s).replace(' ', 'T'); return +new Date(/Z$|[+-]\d\d:?\d\d$/.test(x) ? x : x + 'Z') || 0;
}

/* ---------- Veðurstofa: estaciones y alertas ---------- */
// cada 10 minutos. No se usa el resumen por hora como respaldo: viene sellado con el fin de la hora, o sea con una hora futura
const getObs = () => getData('Mediciones (Veður)', 'https://api.vedur.is/weather/observations/aws/10min/latest?parameters=basic', { cacheKey: 'c.vobs', valid: Array.isArray });
export async function loadVedur() {
  // las alertas van por su lado: sus reintentos no frenan las mediciones
  loadAlerts().then(useAlerts);
  const [st, ob] = await Promise.all([
    getData('Estaciones (Veður)', 'https://api.vedur.is/weather/stations?active=true', { cacheKey: 'c.vstations', maxAge: 7 * 864e5, valid: Array.isArray }),
    getObs()
  ]);
  if (st && ob) {
    const by = new Map(st.d.map(s => [s.station, s]));
    live.vedur = ob.d.map(o => { const s = by.get(o.station); return s && { id: o.station, n: o.name || s.name, lat: +s.lat, lon: +s.lon, f: num(o.f), fg: num(o.fg), d: num(o.d), t: num(o.t), time: isDate(o.time) }; }).filter(o => o && o.lat && o.f != null);
  }
  live.wxTried = true; mergeStations(); emit('wx');
}
function useAlerts(wr) {
  // una falla no borra las alertas ya conocidas: siguen hasta que vencen. Pero sin respuesta en 2 horas ya no se da por bueno que no haya otras
  if (wr) { live.warnings = wr; live.alertsT = Date.now(); live.alertsBad = false; store.set('c.alerts', { t: live.alertsT, d: wr }); }
  else {
    const old = live.warnings ? null : store.get('c.alerts', null); if (old) { live.warnings = old.d; live.alertsT = old.t; }
    live.alertsBad = true; live.warnings = (live.warnings || []).filter(a => !a.to || a.to > Date.now()); if (alertsOld() && !live.warnings.length) live.warnings = null;
  }
  live.alertsTried = true; emit('wx');
}
export const alertsOld = () => !live.alertsT || Date.now() - live.alertsT > 2 * 3600e3;
// vigente en algún momento de la hora que empieza en t
export const alertAt = (a, t) => a.from < t + HOUR && (!a.to || a.to > t);
// medición usable: de hace menos de 3 horas y no del futuro (Veður tiene una estación rota con fecha del año 6998)
const usable = s => { const a = Date.now() - s.time; return a > -5 * 6e4 && a < 3 * HOUR; };
function mergeStations() {
  // la misma estación llega por los dos lados: se reconoce por su número de Veður o, si no lo trae, por estar a menos de 300 m.
  // gana la medición más nueva y la temperatura del asfalto queda siempre
  const V = (live.vedur || []).filter(usable), R = (live.roadStations || []).filter(usable), ids = new Set(V.map(s => s.id)), used = new Set();
  const both = V.map(s => {
    const r = R.find(r => r.id === s.id) || R.find(r => !ids.has(r.id) && !used.has(r) && Math.abs(r.lat - s.lat) < .003 && Math.abs(r.lon - s.lon) < .006);
    if (!r) return s; used.add(r); return r.time >= s.time ? { ...r, t: r.t ?? s.t } : { ...s, road: r.road };
  });
  live.stations = both.concat(R.filter(r => !used.has(r)));
}
// La lista trae solo identificadores: el detalle de cada alerta se pide aparte.
const CAP = 'https://api.vedur.is/cap/v1/capbroker/', capSeen = store.get('c.caps', {});
// si Veður no contesta se prueba otras dos veces; `alertsT` dice de cuándo es la última respuesta buena
async function loadAlerts() {
  let l = null; for (const wait of [0, 1500, 5000]) { if (wait) await new Promise(ok => setTimeout(ok, wait)); if ((l = await getData('Alertas (Veður)', CAP + 'active/category/all', { valid: Array.isArray, timeout: 12000 }))) break; }
  if (!l) return null;
  const all = await Promise.all(l.d.slice(0, 120).map(async m => {
    if (!capSeen[m.identifier]) try { const r = await get(`${CAP}sender/${encodeURIComponent(m.sender)}/identifier/${encodeURIComponent(m.identifier)}/sent/${encodeURIComponent(m.sent)}/json`); if (r.ok) capSeen[m.identifier] = (await r.json()).alert; } catch {}
    return capSeen[m.identifier] ? readCap(capSeen[m.identifier]) : { title: 'Alerta sin detalle', txt: '', area: '', color: 1, from: 0, to: 0, poly: [], unread: true };
  }));
  // una alerta actualizada nombra a la que reemplaza: si las dos vinieran en la lista, vale la nueva
  const gone = new Set(Object.values(capSeen).flatMap(a => String(a.references || '').split(/\s+/).map(r => r.split(',')[1])));
  const ids = new Set(l.d.map(m => m.identifier)); for (const k in capSeen) if (!ids.has(k)) delete capSeen[k];
  store.set('c.caps', capSeen);
  return all.filter((a, i) => a && !gone.has(l.d[i].identifier) && (!a.to || a.to > Date.now())).sort((a, b) => b.color - a.color || a.from - b.from);
}
const EVENT = { 'Snow storm': 'Tormenta de nieve', Precipitation: 'Lluvia intensa', 'Extreme thawing': 'Deshielo', Landslide: 'Deslizamientos', 'Air Quality Alert': 'Gases o mala calidad del aire', Wind: 'Viento', Snow: 'Nieve', Rain: 'Lluvia', SnowIce: 'Nieve y hielo', 'Snow-ice': 'Nieve y hielo', Thunderstorm: 'Tormenta eléctrica', Fog: 'Niebla', Coastalevent: 'Oleaje', 'Extreme low temperature': 'Frío extremo' };
export const ALERT = ['', 'amarilla', 'naranja', 'roja'];
function readCap(a) {
  if (a.msgType === 'Cancel') return null;
  const all = [].concat(a.info || []), i = all.find(x => /^en/i.test(x.language || '')) || all[0]; if (!i) return null;
  const one = x => [].concat(x || [])[0] || {}, area = one(i.area), code = one(i.eventCode).value, col = String([].concat(i.parameter || []).find(x => x.valueName === 'Color')?.value || i.severity); // el color que publica Veður; la gravedad CAP solo si falta
  const time = t => +new Date(String(t || '').replace(/[+-]00:00$/, 'Z')) || 0;
  return { title: EVENT[code] || String(i.event || 'Mal tiempo').replace(/^Weather Warning: /, ''), txt: i.description || i.headline || '', area: area.areaDesc || '',
    color: /red|extreme/i.test(col) ? 3 : /orange|severe/i.test(col) ? 2 : 1, from: time(i.onset), to: time(i.expires),
    poly: String([].concat(area.polygon || [])[0] || '').trim().split(/\s+/).map(p => p.split(',').map(Number)).filter(p => p.length === 2 && !p.some(isNaN)) };
}
export function inPoly(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [d, e] = poly[j]; if ((a > p.lat) !== (d > p.lat) && p.lon < (e - b) * (p.lat - a) / (d - a) + b) c = !c; } return c; }
export const nearest = (list, p, ok = () => true) => { let b = null, bd = 1e9; for (const x of list || []) if (ok(x)) { const d = km(p, x); if (d < bd) { bd = d; b = x; } } return b && { x: b, d: bd }; };

/* ---------- pronóstico de Veður por estación (copia que publica GitHub Actions) ---------- */
// Veður no publica ráfagas previstas en este servicio: f es viento medio en m/s.
const WX = { 'Clear sky': 'Despejado', 'Partly cloudy': 'Algo nublado', Cloudy: 'Nublado', Overcast: 'Cubierto', 'Light rain': 'Lluvia débil', Rain: 'Lluvia', 'Light sleet': 'Aguanieve débil', Sleet: 'Aguanieve', 'Light snow': 'Nieve débil', Snow: 'Nieve', 'Rain showers': 'Chaparrones', 'Sleet showers': 'Chaparrones de aguanieve', 'Snow showers': 'Chaparrones de nieve', 'Light drizzle': 'Llovizna débil', Drizzle: 'Llovizna', 'Freezing rain': 'Lluvia helada', Hail: 'Granizo', Fog: 'Niebla', 'Blowing snow': 'Ventisca', 'Dust storm': 'Tormenta de polvo', 'Dust devil': 'Remolinos de polvo', 'Light thunder': 'Tormenta eléctrica débil', Thunder: 'Tormenta eléctrica' };
// dibujo que corresponde a cada texto de Veður
const kindOf = w => /thunder/i.test(w) ? 'storm' : /snow/i.test(w) ? 'snow' : /sleet|freezing/i.test(w) ? 'sleet' : /rain|drizzle|hail/i.test(w) ? 'rain' : /fog|dust/i.test(w) ? 'fog' : /clear/i.test(w) ? 'clear' : /partly/i.test(w) ? 'partly' : 'cloud';
const HOUR = 3600e3, FAR = 40; // distancia máxima a una estación, en km
export async function loadForecast() {
  if (!live.grid) (await Promise.all([saved(FC_LIVE), saved(DATA + 'forecast.json')])).filter(m => m?.st?.length).sort((a, b) => runOf(b) - runOf(a) || Date.parse(b.t) - Date.parse(a.t)).slice(0, 1).forEach(useForecast);
  // si Veður sigue en la misma corrida que ya se ve entera, la copia (100 KB) no trae nada; si no contesta enseguida, se pide igual
  const asked = fcRaw && askRun(), run = await soon(asked, 2500), full = fcRaw && fcRaw.st.length >= store.get('c.fcn', 1e4) && fcRaw.st.every(s => s.a === fcRaw.st[0].a);
  if (!(full && run && run <= runOf(fcRaw))) {
    const r = await getData('Pronóstico (Veður)', DATA + 'forecast.json', { timeout: 25000, init: { cache: 'no-cache' }, valid: d => d && d.st && d.st.length });
    live.gridTried = true; if (r) { useForecast(r.d); store.set('c.fcn', r.d.st.length); } else emit('wx');
  } else sources['Pronóstico (Veður)'] = { ok: true, t: Date.now() };
  live.gridTried = true; await newerForecast(asked).catch(() => {});
}
// Veður calcula el pronóstico unas pocas veces por día. Se le pregunta por una estación y solo si hay uno más nuevo que la copia se baja entero.
const FC_LIVE = 'data/forecast-live.json', runOf = m => Date.parse(m.st[0].a.replace(' ', 'T') + 'Z'), NOW = 'Pronóstico al momento (Veður)';
let fcRaw = null;
const ask = async ids => { const r = await fetch(`${RELAY}/forec?ids=${ids.join(';')}`, { signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error('error ' + r.status); return parse(await r.text()); };
const failed = e => { sources[NOW] = { ok: false, t: Date.now(), msg: e instanceof TypeError ? 'no respondió' : e.name === 'TimeoutError' ? 'tardó demasiado' : e.message, last: live.gridChecked || null }; return null; };
// hora de la corrida que tiene Veður en este momento, o null si no contesta
const askRun = async () => { if (RELAY) try { const [one] = await ask([fcRaw.st[0].i]); if (!one) throw new Error('respuesta vacía'); return runOf({ st: [one] }); } catch (e) { return failed(e); } return null; };
async function newerForecast(asked) {
  if (!RELAY || !fcRaw) return;
  const run = await (asked || askRun()), base = fcRaw.st;
  if (run) try {
    if (run > runOf(fcRaw)) {
      const parts = []; for (let i = 0; i < base.length; i += 50) parts.push(base.slice(i, i + 50).map(s => s.i));
      const all = (await Promise.all(parts.map(ask))).flat();
      if (all.length < base.length * .9) throw new Error('respuesta incompleta');
      const m = pack(all, base); useForecast(m);
      try { await (await caches.open('isl-data-v1')).put(new URL(FC_LIVE, location.href).href, new Response(JSON.stringify(m))); } catch {}
    }
    live.gridChecked = Date.now(); sources[NOW] = { ok: true, t: Date.now() };
  } catch (e) { failed(e); }
  emit('sources'); emit('wx');
}
let gridT = '';
function useForecast(m) {
  if (m.t === gridT || fcRaw && runOf(m) < runOf(fcRaw)) return emit('wx'); gridT = m.t; fcRaw = m; // la misma copia: no hay nada que recalcular
  const h0 = Math.min(...m.hours.map(h => h[0])), SPAN = Math.max(...m.hours.map(h => h.at(-1))) - h0 + 1, kinds = m.words.map(kindOf), words = m.words.map(w => WX[w] || w), snow = m.words.map(w => /snow/i.test(w)), sleet = m.words.map(w => /sleet/i.test(w));
  // para cada hora del mapa, el paso del pronóstico más cercano (a lo sumo 3 h: después del tercer día viene cada 3 o 6 h)
  const slots = m.hours.map(h => Array.from({ length: SPAN }, (_, i) => { let b = -1, bd = 3.01; h.forEach((x, k) => { const d = Math.abs(x - h0 - i); if (d < bd) { bd = d; b = k; } }); return b; }));
  const gaps = m.hours.map(h => h.map((x, k) => k ? x - h[k - 1] : 1)); // la lluvia viene acumulada desde el paso anterior: el mapa la muestra por hora
  live.grid = { t: Date.parse(m.t), run: Date.parse(m.st[0].a.replace(' ', 'T') + 'Z'), times: Array.from({ length: SPAN }, (_, i) => (h0 + i) * HOUR),
    pts: m.st.map(s => {
      const at = a => slots[s.h].map(k => k < 0 ? null : a[k]), share = k => snow[s.w[k]] ? 1 : sleet[s.w[k]] ? .5 : 0;
      return { n: s.n, e: s.e, lat: s.y, lon: s.x, f: at(s.f), d: at(s.d), t: at(s.t), c: at(s.c), p: at(s.r.map((v, k) => v == null ? null : v * (1 - share(k)) / gaps[s.h][k])), s: at(s.r.map((v, k) => v == null ? null : v * share(k) / gaps[s.h][k])),
        steps: m.hours[s.h].map((h, k) => ({ t: h * HOUR, f: s.f[k], d: s.d[k], c: s.t[k], w: words[s.w[k]], k: kinds[s.w[k]], r: s.r[k] })) };
    }) };
  emit('wx');
}
export const hourIdx = t => { const g = live.grid; if (!g) return -1; const i = Math.floor((t - g.times[0]) / HOUR); return i >= 0 && i < g.times.length ? i : -1; };
// altura de un lugar: de la lista fija o de la respuesta de las ráfagas. null si todavía no se sabe
const ele = store.get('c.ele', {}), eleKey = p => p.lat.toFixed(2) + ',' + p.lon.toFixed(2);
export const heightOf = p => ISL.elev[eleKey(p)] ?? ele[eleKey(p)] ?? null;
// estación que representa a un lugar: la más cercana, pero cada 5 m de desnivel (después de los primeros 100) pesan como 1 km más.
// Medido en 227 estaciones, 25 y 26/12/2026: donde la más cercana está a otra altura, el error de temperatura baja de 2,5 a 1,2 grados
export function stationFor(p, ok = () => true) {
  const h = heightOf(p); let b = null, bs = 1e9;
  for (const x of live.grid?.pts || []) if (ok(x)) { const d = km(p, x); if (d > FAR) continue; const s = d + (h == null ? 0 : Math.max(0, Math.abs(x.e - h) - 100) / 5); if (s < bs) { bs = s; b = { x, d }; } }
  return b;
}
// dato previsto en la estación que representa al lugar: no se promedia ni se inventa entre estaciones
export function fcAt(p, key, i, top = 9999) { // top: altura máxima de la estación
  if (!live.grid || i < 0) return null;
  const s = stationFor(p, x => x[key][i] != null && x.e < top);
  return s && { v: s.x[key][i], n: s.x.n, d: s.d };
}
export const gridAt = (p, key, i) => fcAt(p, key, i)?.v ?? null;

/* ---------- pronóstico de un lugar: el de la estación que mejor lo representa ---------- */
const WET = ['rain', 'sleet', 'snow', 'storm'];
export function pointForecast(p) {
  const s = stationFor(p), h = heightOf(p); if (!s) return null;
  const hour = Math.floor(Date.now() / HOUR) * HOUR, steps = s.x.steps.filter(x => x.t >= hour), by = new Map();
  if (!steps.length) return null;
  for (const x of steps) { const k = isoDay(x.t); by.set(k, [...(by.get(k) || []), x]); }
  const days = [...by].map(([day, l]) => { const c = l.map(x => x.c).filter(x => x != null), noon = Date.parse(day + 'T12:00:00Z'); 
    // de 6 a 18: si llueve o nieva en un tercio del día, eso representa al día; si no, el mediodía
    const lit = l.filter(x => Math.abs(x.t - noon) <= 6 * HOUR), pool = lit.length ? lit : l, wet = pool.filter(x => WET.includes(x.k)), few = wet.length < pool.length / 3;
    const top = few ? pool.reduce((a, b) => Math.abs(b.t - noon) < Math.abs(a.t - noon) ? b : a) : wet.reduce((a, b) => wet.filter(y => y.w === b.w).length > wet.filter(y => y.w === a.w).length ? b : a);
    const fall = steps.filter(x => x.r && isoDay(x.t - 1) === day);
    return { day, steps: l, min: Math.min(...c), max: Math.max(...c), f: Math.max(...l.map(x => x.f)), w: top.w, k: top.k, mm: fall.reduce((a, x) => a + x.r, 0), snow: fall.some(x => x.k === 'snow' || x.k === 'sleet') }; }).filter((d, i) => !i || d.steps.length > 1);
  return { n: s.x.n, e: s.x.e, km: s.d, up: h == null ? null : s.x.e - h, now: steps[0], steps, days }; // up: metros que la estación está por encima del lugar
}

// una noche en un lugar, de 18 a 9: la que viene, la que está corriendo, o la que empieza el día `day` (AAAA-MM-DD). null si no hay pronóstico
// `gusts` en false para una lista: las ráfagas son un pedido por lugar
export function tonight(p, day, gusts = true) {
  const f = pointForecast(p); if (!f) return null;
  const now = Date.now(), d0 = Date.parse(isoDay(now) + 'T00:00:00Z'), a = day ? Date.parse(day + 'T18:00:00Z') : d0 + (now - d0 < 9 * HOUR ? -6 : 18) * HOUR, z = a + 15 * HOUR, from = Math.max(a, Math.floor(now / HOUR) * HOUR);
  const l = f.steps.filter(x => x.t >= from && x.t <= z), c = l.map(x => x.c).filter(x => x != null); if (l.length < 2 || !c.length || f.steps.at(-1).t < z - 3 * HOUR) return null;
  // la lluvia de cada paso es la caída desde el anterior; el aguanieve cuenta mitad y mitad
  const wet = l.filter(x => x.t > from && x.r), part = x => x.k === 'snow' ? 1 : x.k === 'sleet' ? .5 : 0, snowy = wet.filter(part), G = gusts ? placeGusts(p) : null, g = G ? [...G].filter(([t, v]) => v != null && t >= from && t <= z) : [];
  const top = l.reduce((x, y) => y.f > x.f ? y : x), gt = g.length ? g.reduce((x, y) => y[1] > x[1] ? y : x) : null, before = x => f.steps[f.steps.indexOf(x) - 1]?.t ?? x.t;
  return { from, to: z, on: now >= a, min: Math.min(...c), wind: { v: top.f, t: top.t }, gust: gt && { v: gt[1], t: gt[0] }, wait: G === undefined, snow: wet.reduce((s, x) => s + x.r * part(x), 0), rain: wet.reduce((s, x) => s + x.r * (1 - part(x)), 0),
    snows: snowy.length ? [before(snowy[0]), snowy.at(-1).t] : null, wets: wet.length ? [before(wet[0]), wet.at(-1).t] : null, n: f.n, km: f.km, e: f.e };
}

/* ---------- ráfagas previstas (Open-Meteo): Veður no las publica, así que se muestran siempre aparte y con su fuente ---------- */
// las primeras 60 h, del modelo de 2 km (el mismo del mapa); después, de ECMWF
const OM = 'https://api.open-meteo.com/v1/forecast?wind_speed_unit=ms&timezone=GMT&hourly=wind_gusts_10m&models=dmi_harmonie_arome_europe,ecmwf_ifs';
const omTime = t => +new Date(t + 'Z');
// ráfagas por hora en puntos exactos: Map de hora a m/s para cada uno, o null si no se pudo
export async function gustsAt(pts, opt) {
  const r = await getData('Ráfagas del lugar (Open-Meteo)', `${OM}&latitude=${pts.map(p => p.lat.toFixed(3))}&longitude=${pts.map(p => p.lon.toFixed(3))}&forecast_days=10`, { valid: d => !![].concat(d)[0]?.hourly, ...opt });
  if (r) { [].concat(r.d).forEach((x, i) => { if (x.elevation != null) ele[eleKey(pts[i])] = Math.round(x.elevation); }); const k = Object.keys(ele); k.slice(0, Math.max(0, k.length - 300)).forEach(x => delete ele[x]); store.set('c.ele', ele); }
  return r && [].concat(r.d).map(x => new Map(x.hourly.time.map((t, i) => [omTime(t), x.hourly.wind_gusts_10m_dmi_harmonie_arome_europe?.[i] ?? x.hourly.wind_gusts_10m_ecmwf_ifs?.[i] ?? null])));
}
// ráfaga y viento medio salen de dos modelos distintos y a veces se contradicen. Una ráfaga real es casi siempre 1,3 veces el viento medio o más
// (medido: en 9 de cada 10 horas), así que ese es el piso. Donde se contradecían, el error bajó de 2,9 a 2,1 m/s (189 horas, 26/12/2026)
export const gustFloor = (g, mean) => g == null || mean == null ? g : Math.max(g, 1.3 * mean);
// para dibujar un lugar sin esperar: undefined mientras baja, null si falló (se vuelve a intentar a los 10 minutos)
const gustMemo = new Map();
export function placeGusts(p) {
  const v = rawGusts(p), s = v && stationFor(p); if (!s) return v;
  if (v.of !== s.x) { v.of = s.x; v.out = new Map([...v].map(([t, g]) => { const i = hourIdx(t); return [t, gustFloor(g, i < 0 ? null : s.x.f[i])]; })); }
  return v.out;
}
function rawGusts(p) {
  const k = eleKey(p), m = gustMemo.get(k);
  if (!m || Date.now() - m.t > (m.v ? HOUR : HOUR / 6)) {
    const e = { t: Date.now(), v: m?.v || undefined }; gustMemo.set(k, e);
    gustsAt([p]).then(r => { e.v = r ? r[0] : m?.v || null; emit('wx'); });
    return e.v;
  }
  return m.v;
}

/* ---------- auroras ---------- */
export async function loadKp() {
  const r = await getData('Actividad solar (NOAA)', 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json', { cacheKey: 'c.kp', maxAge: 10 * 6e4, valid: Array.isArray });
  if (!r) return;
  const rows = Array.isArray(r.d[0]) ? r.d.slice(1).map(x => ({ t: x[0], kp: +x[1] })) : r.d.map(x => ({ t: x.time_tag, kp: +x.kp }));
  live.kp = rows.filter(x => x.t && !isNaN(x.kp)).map(x => ({ t: isDate(x.t), kp: x.kp })); emit('wx');
}

/* ---------- servicios (OpenStreetMap) ---------- */
export const SERV = { fuel: 'Nafta', toilets: 'Baños', supermarket: 'Súper', pool: 'Piletas', camp: 'Campings', health: 'Salud' };
export async function loadServices(force) {
  const old = store.get('c.osm', null);
  if (old && !live.osm) { live.osm = old.d; mergeServices(); }
  if (old && !force && Date.now() - old.t < 3 * 864e5) return;
  // primero la copia ya preparada que publica la app; si falta, directo a los servidores de OpenStreetMap
  const N = 'Baños, súper y salud (OpenStreetMap)', c = await getData(N, DATA + 'services.json', { valid: d => d && d.s && d.s.length > 100 });
  let l = c && c.d.s;
  for (const h of ['overpass-api.de', 'overpass.private.coffee']) if (!l) { const r = await getData(N, `https://${h}/api/interpreter?data=${encodeURIComponent(OSMQ)}`, { timeout: 70000, valid: d => d.elements && d.elements.length }); l = r && readOsm(r.d.elements); }
  if (l) { live.osm = l; store.set('c.osm', { t: Date.now(), d: l }); }
  mergeServices();
}
/* precios de nafta: Gasvaktin revisa las petroleras cada 15 minutos y acepta pedidos directos */
export async function loadGas() {
  const r = await getData('Precios de nafta (Gasvaktin)', 'https://raw.githubusercontent.com/gasvaktin/gasvaktin/master/vaktin/gas.min.json', { cacheKey: 'c.gas', maxAge: 10 * 6e4, valid: d => d && d.stations && d.stations.length });
  live.gasTried = true;
  if (r && (live.gasT !== r.t || !live.gas)) {
    live.gasT = r.t;
    live.gas = r.d.stations.map(s => { const co = String(s.company || '').replace(' Iceland', ''); return { k: 'fuel', n: `${co} ${s.name || ''}`.trim(), lat: +s.geo?.lat, lon: +s.geo?.lon, h: '', ph: '', w: '', x: co === 'Costco' ? 'Solo socios' : '', fee: '', gas: { co, b: num(s.bensin95), d: num(s.diesel), bd: num(s.bensin95_discount), dd: num(s.diesel_discount) } }; }).filter(s => s.lat && s.lon);
  }
  mergeServices();
}
// estaciones con precio, más las de OpenStreetMap que Gasvaktin no tiene (a más de 400 m de una con precio). Esas van con aviso: algunas ya no venden,
// como la de Reykjahlíð, que se quedó sin nafta en noviembre de 2026 (mbl.is) y por eso está en ISL.noFuel
function mergeServices() {
  const gone = s => ISL.noFuel.some(x => km(x, s) < .4), priced = s => live.gas.some(g => Math.abs(g.lat - s.lat) < .01 && km(g, s) < .4);
  if (live.osm || live.gas) live.services = [...(live.gas || []), ...(live.osm || []).filter(s => s.k !== 'fuel' || !gone(s) && !(live.gas && priced(s))).map(s => s.k === 'fuel' && live.gas ? { ...s, x: 'Sin precio: puede estar cerrada', dud: true } : s)];
  emit('services');
}

/* ---------- campings de invierno: lista revisada a mano + estado del día en Parka ---------- */
export async function loadCamps() {
  const r = await getData('Campings (Parka)', DATA + 'campings.json', { cacheKey: 'c.camps', init: { cache: 'no-cache' }, valid: d => d && d.s && Object.keys(d.s).length });
  if (r) { live.camps = { t: Date.parse(r.d.t), s: r.d.s }; emit('camps'); }
}
const md = t => new Date(t).toISOString().slice(5, 10);
// por qué está cerrado hoy, o null si se puede ir
export function campShut(c, t = Date.now()) {
  if (c.shut) { const d = md(t), [a, b] = c.shut; if (a <= b ? d >= a && d <= b : d >= a || d <= b) { const x = new Date(Date.UTC(2027, +b.slice(0, 2) - 1, +b.slice(3) + 1)); return `Cerrado hasta el ${x.getUTCDate()}/${x.getUTCMonth() + 1}`; } }
  return live.camps && c.p && live.camps.s[c.p] === 'closed' ? 'Hoy figura cerrado en Parka' : null;
}

/* ---------- buscador ---------- */
export async function searchPlaces(q) {
  const r = await getData('Buscador (OpenStreetMap)', `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=is&limit=8&accept-language=es&q=${encodeURIComponent(q)}`, { valid: Array.isArray });
  return r && r.d.map(x => ({ n: x.name || x.display_name.split(',')[0], type: x.type, kind: x.addresstype, lat: +(+x.lat).toFixed(5), lon: +(+x.lon).toFixed(5) }));
}
