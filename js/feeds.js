// Fuentes de datos: rutas, cámaras, estaciones, viento, alertas, auroras y servicios.
import { store, getData, emit, km, windLvl, isoDay } from './core.js';

export const live = { roads: null, roadsT: 0, points: [], cams: [], stations: [], stationsT: 0, warnings: null, kp: null, grid: null, services: null, camps: null };
const pick = (o, k) => o[k] ?? o[k.toLowerCase()] ?? o[k[0].toLowerCase() + k.slice(1)];

/* ---------- estado de rutas (copia de Vegagerðin que publica GitHub Actions) ---------- */
// código: [texto, color, gravedad]. 8 o más = no se puede pasar.
export const COND = {
  GREIDFAERT: ['Transitable', '#2f9e6e', 0], HALKUBLETTIR: ['Placas de hielo', '#4fa8dc', 2], HALKA: ['Hielo', '#2368c9', 3],
  FLUGHALT: ['Muy resbaladiza', '#b0109e', 5], KRAP: ['Aguanieve', '#6f93ab', 2], SNJOTHEKJA: ['Nieve en la calzada', '#8d84f0', 3],
  THAEFINGUR: ['Nieve pesada', '#6d43c4', 4], THUNGFAERT: ['Difícil de transitar', '#e0671c', 5], FAERT_FJALLABILUM: ['Solo 4x4 de montaña', '#96562f', 6],
  OFAERT_VEDUR: ['Intransitable por clima', '#d3172f', 8], OFAERT_ANNAD: ['Intransitable', '#d3172f', 8], LOKAD: ['Cerrada', '#d3172f', 9],
  EKKI_I_THJONUSTU: ['Sin servicio invernal', '#7f8c94', 1], OTHEKKT: ['Sin datos', '#a9b4ba', 1]
};
export const EXTRA = { ALLUR_AKSTUR_BANN: 'prohibido circular', ELJAGANGUR: 'chaparrones de nieve', FAERT_FJALLABILUM: 'solo 4x4 de montaña', MOKSTUR: 'limpiando nieve', OSLETTUR_VEGUR: 'calzada irregular', OVEDUR: 'mal tiempo', SANDBYLUR: 'tormenta de arena', SKAFRENNINGUR: 'nieve volada', SNJOKOMA: 'nevando', STEINKAST: 'piedras sueltas', STORHRID: 'temporal', THOKA: 'niebla' };
const POINTS = { VEGAVINNA: 'Obras', ALLUR_AKSTUR_BANN: 'Prohibido circular', VATNASKEMMDIR: 'Daños por agua', STEINKAST: 'Piedras sueltas', OSLETTUR_VEGUR: 'Calzada irregular', ANNAD: 'Aviso' };
export const ROADS_OLD = 3 * 3600e3;
export const roadsStale = () => !live.roadsT || Date.now() - live.roadsT > ROADS_OLD;

const https = u => String(u || '').replace(/^http:/, 'https:');
const isUrl = u => /^https:\/\/[^\s"'<>]+$/.test(u);

export async function loadRoads() {
  const r = await getData('Rutas, cámaras y estaciones (Vegagerðin)', 'data/roads.json', { timeout: 25000, init: { cache: 'no-cache' }, valid: d => d && d.segs && d.segs.length });
  if (!r) return emit('roads');
  const m = r.d;
  live.roadsT = +new Date(m.t);
  live.roads = m.segs.map(s => {
    const code = pick(s, 'AstandYfirbord') || 'OTHEKKT', extra = pick(s, 'AstandVidbotaruppl');
    const c = COND[code] || [pick(s, 'AstandLysingEn') || code, '#7f8c94', 1];
    const ban = extra === 'ALLUR_AKSTUR_BANN';
    return { id: pick(s, 'IdButur'), name: pick(s, 'FulltNafnButs') || pick(s, 'StuttNafnButs') || 'Tramo sin nombre', code,
      label: ban ? 'Prohibido circular' : c[0], color: ban ? '#d3172f' : c[1], sev: ban ? 9 : c[2],
      extra: !ban && EXTRA[extra] || '', geo: (m.geo || {})[pick(s, 'IdButur')] || null };
  }).sort((a, b) => b.sev - a.sev);
  live.points = (m.pts || []).map(p => ({ lat: +pick(p, 'Breidd'), lon: +pick(p, 'Lengd'), ban: pick(p, 'Astand') === 'ALLUR_AKSTUR_BANN',
    label: POINTS[pick(p, 'Astand')] || pick(p, 'LysingEn') || 'Aviso', txt: pick(p, 'AthsEn') || pick(p, 'Aths') || '' })).filter(p => p.lat && p.lon);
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
  live.roadStations = (m.stations || []).map(s => ({ n: pick(s, 'Nafn'), lat: +pick(s, 'Breidd'), lon: +pick(s, 'Lengd'), f: num(pick(s, 'Vindhradi')), fg: num(pick(s, 'Vindhvida')),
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
export async function loadVedur() {
  const [st, ob, wr] = await Promise.all([
    getData('Estaciones (Veður)', 'https://api.vedur.is/weather/stations?active=true', { cacheKey: 'c.vstations', maxAge: 7 * 864e5, valid: Array.isArray }),
    getData('Mediciones (Veður)', 'https://api.vedur.is/weather/observations/aws/hour/latest?parameters=basic', { cacheKey: 'c.vobs', valid: Array.isArray }),
    loadAlerts()
  ]);
  if (st && ob) {
    const by = new Map(st.d.map(s => [s.station, s]));
    live.vedur = ob.d.map(o => { const s = by.get(o.station); return s && { n: o.name || s.name, lat: +s.lat, lon: +s.lon, f: num(o.f), fg: num(o.fg), d: num(o.d), t: num(o.t), time: isDate(o.time) }; }).filter(o => o && o.lat && o.f != null);
  }
  live.warnings = wr;
  live.wxTried = true; mergeStations(); emit('wx');
}
function mergeStations() {
  // solo mediciones de las últimas 3 horas; si dos estaciones coinciden gana la de ruta (trae temperatura del asfalto)
  const fresh = s => Date.now() - s.time < 3 * 3600e3;
  const road = (live.roadStations || []).filter(fresh);
  live.stations = road.concat((live.vedur || []).filter(s => fresh(s) && !road.some(r => Math.abs(r.lat - s.lat) < .01 && Math.abs(r.lon - s.lon) < .02)));
}
// La lista trae solo identificadores: el detalle de cada alerta se pide aparte.
const CAP = 'https://api.vedur.is/cap/v1/capbroker/', capSeen = store.get('c.caps', {});
async function loadAlerts() {
  const l = await getData('Alertas (Veður)', CAP + 'active/category/Met', { valid: Array.isArray });
  if (!l) return null;
  const all = await Promise.all(l.d.slice(0, 30).map(async m => {
    if (!capSeen[m.identifier]) try { const r = await fetch(`${CAP}sender/${encodeURIComponent(m.sender)}/identifier/${encodeURIComponent(m.identifier)}/sent/${encodeURIComponent(m.sent)}/json`); if (r.ok) capSeen[m.identifier] = (await r.json()).alert; } catch {}
    return capSeen[m.identifier] ? readCap(capSeen[m.identifier]) : { title: 'Alerta sin detalle', txt: '', area: '', color: 1, from: 0, to: 0, poly: [] };
  }));
  const ids = new Set(l.d.map(m => m.identifier)); for (const k in capSeen) if (!ids.has(k)) delete capSeen[k];
  store.set('c.caps', capSeen);
  return all.filter(a => a && (!a.to || a.to > Date.now())).sort((a, b) => b.color - a.color || a.from - b.from);
}
const EVENT = { Wind: 'Viento', Snow: 'Nieve', Rain: 'Lluvia', SnowIce: 'Nieve y hielo', 'Snow-ice': 'Nieve y hielo', Thunderstorm: 'Tormenta eléctrica', Fog: 'Niebla', Coastalevent: 'Oleaje', 'Extreme low temperature': 'Frío extremo' };
export const ALERT = ['', 'amarilla', 'naranja', 'roja'];
function readCap(a) {
  if (a.msgType === 'Cancel') return null;
  const all = [].concat(a.info || []), i = all.find(x => /^en/i.test(x.language || '')) || all[0]; if (!i) return null;
  const one = x => [].concat(x || [])[0] || {}, area = one(i.area), code = one(i.eventCode).value, col = String(one(i.parameter).value || '') + i.severity;
  const time = t => +new Date(String(t || '').replace(/[+-]00:00$/, 'Z')) || 0;
  return { title: EVENT[code] || String(i.event || 'Mal tiempo').replace(/^Weather Warning: /, ''), txt: i.description || i.headline || '', area: area.areaDesc || '',
    color: /red|extreme/i.test(col) ? 3 : /orange|severe/i.test(col) ? 2 : 1, from: time(i.onset), to: time(i.expires),
    poly: String([].concat(area.polygon || [])[0] || '').trim().split(/\s+/).map(p => p.split(',').map(Number)).filter(p => p.length === 2 && !p.some(isNaN)) };
}
export function inPoly(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [d, e] = poly[j]; if ((a > p.lat) !== (d > p.lat) && p.lon < (e - b) * (p.lat - a) / (d - a) + b) c = !c; } return c; }
export const nearest = (list, p, ok = () => true) => { let b = null, bd = 1e9; for (const x of list || []) if (ok(x)) { const d = km(p, x); if (d < bd) { bd = d; b = x; } } return b && { x: b, d: bd }; };

/* ---------- pronóstico en grilla para todo el mapa ---------- */
const GRID = [[63.4,-20.6],[63.4,-19.65],[63.4,-18.7],[63.4,-17.75],[63.82,-22.5],[63.82,-21.55],[63.82,-20.6],[63.82,-19.65],[63.82,-18.7],[63.82,-17.75],[63.82,-16.8],[64.24,-22.5],[64.24,-21.55],[64.24,-20.6],[64.24,-19.65],[64.24,-18.7],[64.24,-17.75],[64.24,-16.8],[64.24,-15.85],[64.24,-14.9],[64.66,-23.45],[64.66,-22.5],[64.66,-21.55],[64.66,-20.6],[64.66,-19.65],[64.66,-18.7],[64.66,-17.75],[64.66,-16.8],[64.66,-15.85],[64.66,-14.9],[64.66,-13.95],[65.08,-23.45],[65.08,-22.5],[65.08,-21.55],[65.08,-20.6],[65.08,-19.65],[65.08,-18.7],[65.08,-17.75],[65.08,-16.8],[65.08,-15.85],[65.08,-14.9],[65.08,-13.95],[65.5,-24.4],[65.5,-23.45],[65.5,-22.5],[65.5,-21.55],[65.5,-20.6],[65.5,-19.65],[65.5,-18.7],[65.5,-17.75],[65.5,-16.8],[65.5,-15.85],[65.5,-14.9],[65.5,-13.95],[65.92,-24.4],[65.92,-23.45],[65.92,-22.5],[65.92,-21.55],[65.92,-20.6],[65.92,-19.65],[65.92,-18.7],[65.92,-17.75],[65.92,-16.8],[65.92,-15.85],[65.92,-14.9],[66.34,-23.45],[66.34,-22.5],[66.34,-21.55],[66.34,-18.7],[66.34,-17.75],[66.34,-16.8],[66.34,-15.85],[66.34,-14.9]];
export const OM = 'https://api.open-meteo.com/v1/forecast?wind_speed_unit=ms&timezone=GMT';
const HOURS = 'wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,snowfall,cloud_cover,temperature_2m';
export async function loadGrid() {
  const r = await getData('Pronóstico del mapa (Open-Meteo)', `${OM}&latitude=${GRID.map(g => g[0])}&longitude=${GRID.map(g => g[1])}&hourly=${HOURS}&forecast_days=3`,
    { cacheKey: 'c.grid2', maxAge: 3600e3, timeout: 25000, valid: d => Array.isArray(d) && d.length === GRID.length });
  live.gridTried = true; if (!r) return emit('wx');
  const h0 = r.d[0].hourly;
  live.grid = { t: r.t, stale: r.stale, times: h0.time.map(t => +new Date(t + 'Z')),
    pts: r.d.map((x, i) => ({ lat: GRID[i][0], lon: GRID[i][1], f: x.hourly.wind_speed_10m, g: x.hourly.wind_gusts_10m, d: x.hourly.wind_direction_10m, p: x.hourly.precipitation, s: x.hourly.snowfall, c: x.hourly.cloud_cover, t: x.hourly.temperature_2m })) };
  emit('wx');
}
export const hourIdx = t => { const g = live.grid; if (!g) return -1; const i = Math.floor((t - g.times[0]) / 3600e3); return i >= 0 && i < g.times.length ? i : -1; };
export function gridAt(p, key, i) { // promedio ponderado por distancia de los puntos cercanos
  if (!live.grid || i < 0) return null;
  let s = 0, w = 0;
  for (const q of live.grid.pts) {
    const v = q[key][i]; if (v == null) continue;
    const dx = (q.lon - p.lon) * .43, dy = q.lat - p.lat, d2 = dx * dx + dy * dy;
    if (d2 > .8) continue;
    const k = 1 / (d2 * d2 + 1e-4); s += v * k; w += k;
  }
  return w ? s / w : null;
}

/* ---------- pronóstico de un punto ---------- */
export async function pointForecast(p) {
  const r = await getData('Pronóstico del lugar (Open-Meteo)', `${OM}&latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m` +
    '&hourly=temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m,precipitation,cloud_cover&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_gusts_10m_max,precipitation_sum&forecast_days=7',
    { cacheKey: p.key || null, valid: d => d && d.hourly });
  return r && { ...r.d, __t: r.t, __stale: r.stale };
}
export const WMO = { 0: 'Despejado', 1: 'Casi despejado', 2: 'Algo nublado', 3: 'Nublado', 45: 'Niebla', 48: 'Niebla con escarcha', 51: 'Llovizna débil', 53: 'Llovizna', 55: 'Llovizna fuerte', 56: 'Llovizna helada', 57: 'Llovizna helada fuerte', 61: 'Lluvia débil', 63: 'Lluvia', 65: 'Lluvia fuerte', 66: 'Lluvia helada', 67: 'Lluvia helada fuerte', 71: 'Nieve débil', 73: 'Nieve', 75: 'Nieve fuerte', 77: 'Granizo fino', 80: 'Chaparrones', 81: 'Chaparrones fuertes', 82: 'Chaparrones violentos', 85: 'Chaparrones de nieve', 86: 'Nevadas fuertes', 95: 'Tormenta eléctrica', 96: 'Tormenta con granizo', 99: 'Tormenta con granizo' };

/* ---------- auroras ---------- */
export async function loadKp() {
  const r = await getData('Actividad solar (NOAA)', 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json', { cacheKey: 'c.kp', maxAge: 3 * 3600e3, valid: Array.isArray });
  if (!r) return;
  const rows = Array.isArray(r.d[0]) ? r.d.slice(1).map(x => ({ t: x[0], kp: +x[1] })) : r.d.map(x => ({ t: x.time_tag, kp: +x.kp }));
  live.kp = rows.filter(x => x.t && !isNaN(x.kp)).map(x => ({ t: isDate(x.t), kp: x.kp })); emit('wx');
}
// Esta noche = de 21 a 02 h. Devuelve Kp máximo y nubosidad media en el punto.
export function aurora(p) {
  const day = +new Date(isoDay() + 'T00:00:00Z'), from = Date.now() - day < 3 * 3600e3 ? day - 3 * 3600e3 : day + 21 * 3600e3, to = from + 5 * 3600e3;
  const cl = []; for (let t = from; t <= to; t += 3600e3) { const c = gridAt(p, 'c', hourIdx(t)); if (c != null) cl.push(c); }
  if (!cl.length) return null;
  const k = (live.kp || []).filter(x => x.t > from - 3 * 3600e3 && x.t <= to).map(x => x.kp);
  const cloud = cl.reduce((a, b) => a + b, 0) / cl.length, kp = k.length ? Math.max(...k) : null;
  const act = kp == null ? .5 : kp < 2 ? .3 : kp < 3 ? .55 : kp < 4 ? .8 : 1, s = act * (1 - cloud / 100);
  return { from, cloud: Math.round(cloud), kp, s, label: s < .15 ? 'Muy difícil' : s < .35 ? 'Poco probable' : s < .6 ? 'Puede ser' : 'Buena noche para salir' };
}

/* ---------- servicios (OpenStreetMap) ---------- */
export const SERV = { fuel: 'Nafta', toilets: 'Baños', supermarket: 'Súper', pool: 'Piletas', camp: 'Campings', health: 'Salud' };
export async function loadServices(force) {
  const q = `[out:json][timeout:60];area["ISO3166-1"="IS"][admin_level=2]->.a;(nwr[amenity~"^(fuel|toilets|hospital|clinic|pharmacy)$"](area.a);nwr[shop~"^(supermarket|convenience)$"](area.a);nwr[tourism=camp_site](area.a);nwr[leisure=sports_centre][sport=swimming](area.a);nwr[amenity=public_bath](area.a););out tags center qt;`;
  const old = store.get('c.osm', null);
  if (old && !force && Date.now() - old.t < 30 * 864e5) { live.services = old.d; return emit('services'); }
  let r = null; // dos servidores públicos: el principal a veces rechaza pedidos
  for (const h of ['overpass-api.de', 'overpass.private.coffee']) if (!r) r = await getData('Nafta, baños y súper (OpenStreetMap)', `https://${h}/api/interpreter?data=${encodeURIComponent(q)}`, { timeout: 70000, valid: d => d.elements && d.elements.length });
  if (r) {
    live.services = r.d.elements.map(e => {
      const t = e.tags || {}, c = e.center || e; if (t.access === 'private') return null;
      const k = t.amenity === 'fuel' ? 'fuel' : t.amenity === 'toilets' ? 'toilets' : t.shop ? 'supermarket' : t.tourism === 'camp_site' ? 'camp' : /hospital|clinic|pharmacy/.test(t.amenity || '') ? 'health' : 'pool';
      return { k, n: t.name || t.brand || t.operator || '', lat: +(+c.lat).toFixed(5), lon: +(+c.lon).toFixed(5), h: t.opening_hours || '', ph: t.phone || t['contact:phone'] || '', w: t.website || '', x: t.shop === 'convenience' ? 'Almacén' : t.amenity === 'pharmacy' ? 'Farmacia' : t.amenity === 'hospital' ? 'Hospital' : t.amenity === 'clinic' ? 'Centro de salud' : '', fee: t.fee || '' };
    }).filter(x => x && x.lat && x.lon);
    store.set('c.osm', { t: Date.now(), d: live.services });
  } else if (old) live.services = old.d;
  emit('services');
}

/* ---------- campings de invierno: lista revisada a mano + estado del día en Parka ---------- */
export async function loadCamps() {
  const r = await getData('Campings (Parka)', 'data/campings.json', { cacheKey: 'c.camps', init: { cache: 'no-cache' }, valid: d => d && d.s && Object.keys(d.s).length });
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
  return r && r.d.map(x => ({ n: x.name || x.display_name.split(',')[0], sub: x.display_name.split(',').slice(1, 3).join(',').trim(), lat: +(+x.lat).toFixed(5), lon: +(+x.lon).toFixed(5) }));
}
export { windLvl };
