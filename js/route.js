// "¿Cómo está el camino?": cruza el recorrido con estado de rutas, viento a la hora de paso, cámaras y luz.
import { getData, store, km, sunTimes, isoDay, windLvl, meanLvl, spd, U } from './core.js';
import { live, fcAt, gustsAt, gustFloor, hourIdx, roadsStale, pointsStale, openOn, inPoly, alertsOld, ALERT } from './feeds.js';

const routeKey = pts => pts.map(p => p.lat.toFixed(4) + ',' + p.lon.toFixed(4)).join(';');
const read = x => ({ km: x.distance / 1000, h: x.duration / 3600, line: x.geometry.coordinates.map(c => [+c[0].toFixed(4), +c[1].toFixed(4)]) });
const ask = (pts, more = '') => getData('Recorridos (OSRM)', `https://router.project-osrm.org/route/v1/driving/${pts.map(p => p.lon + ',' + p.lat).join(';')}?overview=full&geometries=geojson&continue_straight=false${more}`, { timeout: 20000, valid: d => d.routes && d.routes[0] });
export const savedLine = pts => store.get('routes2', []).find(r => r.k === routeKey(pts))?.r.line;
// `mine`: es del viaje. Se guardan 20 recorridos y, al llenarse, salen primero los otros: los del viaje tienen que estar aunque no haya señal
export async function route(pts, mine) {
  const k = routeKey(pts), saved = store.get('routes2', []), hit = saved.find(r => r.k === k);
  if (hit) { if (mine && !hit.mine) { hit.mine = 1; store.set('routes2', saved); } return hit.r; }
  const r = await ask(pts); if (!r) return null; const out = read(r.d.routes[0]);
  const all = [{ k, r: out, ...(mine && { mine: 1 }) }, ...saved]; while (all.length > 20) { const i = all.findLastIndex(x => !x.mine); all.splice(i > 0 ? i : -1, 1); }
  store.set('routes2', all);
  return out;
}

// OSRM no sabe de cierres y en invierno elige pasos de montaña. Si el recorrido entre dos puntos toca un tramo cerrado, busca otro sin cierres:
// las alternativas de OSRM y, en los fiordos del este, la Ring Road por la costa en vez de Öxi o Breiðdalsheiði
const COAST = [{ lat: 64.7925, lon: -14.0103 }, { lat: 64.9332, lon: -14.0292 }];
const shutOn = line => [...follow(line, live.roads || []).values()].filter(h => h.km >= .2 && h.s.sev >= 8);
export async function openRoute(pts, rt) {
  const shut = shutOn(rt.line); if (!shut.length || pts.length !== 2) return null;
  const east = rt.line.some(([lon, lat]) => lat > 64.65 && lat < 65.2 && lon > -14.95 && lon < -14.35), north = pts[0].lat > pts[1].lat;
  const list = east ? [() => route([pts[0], ...(north ? COAST.slice().reverse() : COAST), pts[1]]).then(r => r ? [r] : [])] : [];
  list.push(() => ask(pts, '&alternatives=3').then(r => r ? r.d.routes.slice(1).map(read) : []));
  for (const f of list) for (const r of await f()) if (r.km < rt.km * 2.5 && !shutOn(r.line).length) return { ...r, avoids: shut.map(h => h.s.name), more: r.km - rt.km };
  return null;
}

// índice de los trazados por celdas de 1 km; se arma una vez por cada copia del estado
let grid = null;
function roadGrid(roads) {
  if (grid?.of === roads) return grid.ix; const ix = new Map();
  for (const s of roads) for (const l of s.geo || []) for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i], e = { a, b, s }, n = Math.max(1, Math.ceil(km({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] }) / .4)); let last = '';
    for (let k = 0; k <= n; k++) { const c = cell(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); if (c !== last) { last = c; ix.has(c) ? ix.get(c).push(e) : ix.set(c, [e]); } }
  }
  grid = { of: roads, ix }; return ix;
}
function follow(line, roads, max = .08) {
  const ix = roadGrid(roads), KX = Math.cos(65 * Math.PI / 180) * 111.19, KY = 111.19, out = new Map(); let cum = 0;
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1], [x1, y1] = line[i], dx = (x1 - x0) * KX, dy = (y1 - y0) * KY, L = Math.hypot(dx, dy); if (!L) continue;
    const n = Math.ceil(L / .2), dir = Math.atan2(dy, dx);
    for (let k = 0; k < n; k++, cum += L / n) {
      const lon = x0 + (x1 - x0) * (k + .5) / n, lat = y0 + (y1 - y0) * (k + .5) / n, A = Math.floor(lat * 100), B = Math.floor(lon * 50); let best = null, bd = max;
      for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const e of ix.get((A + u) + ':' + (B + v)) || []) {
        const ax = (e.a[1] - lon) * KX, ay = (e.a[0] - lat) * KY, ux = (e.b[1] - e.a[1]) * KX, uy = (e.b[0] - e.a[0]) * KY, q = ux * ux + uy * uy; if (!q) continue;
        const t = Math.max(0, Math.min(1, -(ax * ux + ay * uy) / q)), d = Math.hypot(ax + t * ux, ay + t * uy); if (d >= bd) continue;
        let z = Math.abs(Math.atan2(uy, ux) - dir) % Math.PI; if (Math.min(z, Math.PI - z) < .7) { bd = d; best = e.s; }
      }
      if (best) { const h = out.get(best.id) || { s: best, km: 0, from: cum, runs: [] }, r = h.runs.at(-1); h.km += L / n; h.to = cum + L / n; if (r && cum - r[1] < .5) r[1] = h.to; else h.runs.push([cum, h.to]); out.set(best.id, h); }
    }
  }
  return out;
}

const cell = (lat, lon) => Math.floor(lat * 100) + ':' + Math.floor(lon * 50);
// recorrido en pasos de 200 m, indexado por celdas para comparar rápido
function steps(line) {
  const pts = []; let cum = 0;
  line.forEach(([lon, lat], i) => {
    const p = { lat, lon };
    if (i) {
      const q = pts[pts.length - 1], d = km(q, p), n = Math.ceil(d / .2);
      for (let s = 1; s <= n; s++) pts.push({ lat: q.lat + (lat - q.lat) * s / n, lon: q.lon + (lon - q.lon) * s / n, cum: cum + d * s / n });
      cum += d;
    } else pts.push({ ...p, cum: 0 });
  });
  const total = cum || 1, idx = new Map();
  for (const p of pts) { const c = cell(p.lat, p.lon); idx.has(c) ? idx.get(c).push(p) : idx.set(c, [p]); }
  const near = (q, max) => {
    const r = Math.ceil(max), a = Math.floor(q.lat * 100), b = Math.floor(q.lon * 50); let best = null, bd = max;
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (const p of idx.get((a + i) + ':' + (b + j)) || []) { const d = km(p, q); if (d < bd) { bd = d; best = p; } }
    return best && { p: best, d: bd };
  };
  return { pts, total, near };
}

// Lo que no depende de la hora de salida: tramos, avisos, cámaras, nafta y qué falta saber. Queda guardado en el recorrido hasta que lleguen datos nuevos
function match(rt) {
  const of = [live.roads, live.points, live.cams, live.services, live.stations]; if (rt.m?.of.every((x, i) => x === of[i])) return rt.m;
  const { pts, total, near } = rt.g ||= steps(rt.line);
  // tramos de Vegagerðin que de verdad se recorren: cada 200 m, el más cercano a menos de 80 m y con el mismo rumbo. Así un cruce o una ruta paralela no cuentan
  const hits = follow(rt.line, live.roads || []), segs = [...hits.values()].filter(h => h.km >= .2).map(h => ({ ...h.s, km: h.km, from: h.from, to: h.to, runs: h.runs.filter(([a, b]) => b - a >= .2) })).sort((a, b) => a.from - b.from);
  const blind = Math.max(0, total - segs.reduce((a, s) => a + (s.known ? s.km : 0), 0)), coverage = 1 - blind / total, grey = segs.filter(s => !s.known).sort((a, b) => b.km - a.km);
  // partes seguidas sin estado, para decir en qué kilómetros
  const cov = new Uint8Array(Math.max(1, Math.round(total))), gaps = [];
  for (const s of segs) if (s.known) for (const [a, b] of s.runs) for (let k = Math.floor(a); k < b && k < cov.length; k++) cov[k] = 1; // por pasadas: una ruta de ida y vuelta no tapa lo que hay en el medio
  cov.forEach((v, k) => { if (v) return; const g = gaps.at(-1); if (g?.to === k) g.to++; else gaps.push({ from: k, to: k + 1 }); });

  const along = (list, max) => (list || []).map(x => { const m = near(x, max); return m && { ...x, at: m.p.cum }; }).filter(Boolean).sort((a, b) => a.at - b.at);
  // lo peor del camino: la mayor gravedad; a igualdad, el asfalto más frío medido a menos de 15 km, y después el tramo más largo
  const top = Math.max(0, ...segs.map(s => s.risk)), cold = live.stations.filter(s => s.road != null);
  const worst = top < 2 ? null : segs.filter(s => s.risk === top).map(s => { let c = null; for (let i = 0; i < pts.length; i += 5) { const p = pts[i]; if (s.runs.some(([a, b]) => p.cum >= a && p.cum <= b)) for (const x of cold) if ((!c || x.road < c.road) && km(p, x) < 15) c = x; } const [from, to] = [...s.runs].sort((a, b) => b[1] - b[0] - a[1] + a[0])[0] || [s.from, s.to]; return { s, from, to, road: c && c.road }; })
    .sort((a, b) => (a.road ?? 99) - (b.road ?? 99) || b.s.km - a.s.km)[0];
  return rt.m = { of, pts, total, segs, blind, coverage, grey, gaps, worst, points: along(live.points, .5), cams: along(live.cams, .8), fuel: along((live.services || []).filter(s => s.k === 'fuel' && !s.dud), 1.5), tolls: along(ISL.tolls, .8), met: along(live.stations, 3) };
}

// Lo que cambia con la hora de salida: viento, ráfagas, luz y alertas. Es liviano: se pide una vez por cada hora del día
export function at(rt, depart) {
  const { pts, total, met } = match(rt), when = p => depart + rt.h * 3600e3 * p.cum / total;
  // viento medio previsto por Veður en la estación más cercana; ráfagas previstas por Open-Meteo y medidas en estaciones
  let gust = null, om = null, missGust = !rt.gusts, wind = null, missWind = !live.grid;
  for (let i = 0; i < pts.length; i += 40) {
    const p = pts[i], t = when(p), w = fcAt(p, 'f', hourIdx(t), 700); // sin las estaciones de cumbre, que no representan una ruta
    if (rt.gusts) { const g = gustFloor((p.g ||= rt.gusts.reduce((a, b) => km(p, b) < km(p, a) ? b : a)).by.get(Math.ceil(t / 3600e3) * 3600e3), w && w.v); // cada valor es la máxima de la hora que termina ahí
      if (g == null) missGust = true; else if (!om || g > om.g) om = { g, t, at: p.cum }; }
    if (!w) { missWind = true; continue; }
    if (!wind || w.v > wind.f) wind = { f: w.v, t, at: p.cum, n: w.n };
  }
  if (depart - Date.now() < 3600e3) for (const s of met) if (s.fg != null && Date.now() - s.time < 40 * 6e4 && (!gust || s.fg > gust.g)) gust = { g: s.fg, t: s.time, at: s.at, n: s.n };

  const arrive = depart + rt.h * 3600e3, end = pts[pts.length - 1], sun = sunTimes(isoDay(arrive), end.lat, end.lon);
  const ah = (arrive - new Date(isoDay(arrive) + 'T00:00:00Z')) / 3600e3, dark = sun ? ah > sun.set || ah < sun.rise : false;
  // alertas de Veður vigentes a la hora de pasar por cada zona
  const alerts = (live.warnings || []).filter(a => a.poly.length > 2 && pts.some((p, i) => { if (i % 20 && i < pts.length - 1) return false; const t = when(p); return t >= a.from - 1800e3 && (!a.to || t <= a.to) && inPoly(p, a.poly); }));
  const al = Math.max(0, ...alerts.map(a => a.color)), gl = Math.max(meanLvl(wind && wind.f), windLvl(gust && gust.g), windLvl(om && om.g));
  return { depart, gust, om, missGust, wind, missWind, arrive, sun, dark, alerts, al, gl, risk: Math.max(al, gl) };
}

const cap = t => t[0].toUpperCase() + t.slice(1), list = l => l.join(', ').replace(/, ([^,]+)$/, ' y $1');
// en qué kilómetros falta el estado y por qué
function missing({ gaps, grey, blind, total }, day) {
  if (!grey.length && blind < 1) return '';
  const l = gaps.filter(g => g.to - g.from > 1 || total < 5).sort((a, b) => b.to - b.from - a.to + a.from), big = l.slice(0, 2).sort((a, b) => a.from - b.from);
  const where = blind > total * .97 ? 'No hay datos en todo el recorrido' : big.length ? `${cap(list(big.map(g => `del km ${g.from} al ${g.to}`)))} no hay datos ahora${l.length > 2 ? `, y en ${l.length - 2} ${l.length === 3 ? 'parte' : 'partes'} más tampoco` : ''}` : `Faltan datos en ${Math.round(blind)} km`;
  const g = grey[0], h = g && openOn(g, day), what = new Set(grey.map(x => openOn(x, day))).size < 2 ? '' : ' el tramo más largo';
  return where + (!g ? ': es un camino que Vegagerðin no informa' : g.code === 'EKKI_I_THJONUSTU' ? '; en invierno no tiene servicio' : h ? `; ${day === isoDay() ? 'hoy' : 'ese día'}${what} ${h === 'no' ? 'no se atiende' : 'se atiende ' + h}` : g.hours === 0 ? '; no tiene horario fijo de servicio en invierno' : '');
}

export function analyze(rt, depart) {
  const m = match(rt), a = at(rt, depart), { segs, points, blind, total, grey } = m, { gust, om, wind, alerts, al, gl, dark, missGust, missWind } = a;
  const closed = segs.filter(s => s.sev >= 8), ban = points.filter(p => p.ban), bad = segs.filter(s => s.risk >= 2 && s.sev < 8), heed = points.filter(p => p.heavy && !p.ban); // heed: avisos que pesan (mar, avalancha, cortes)
  const oldWind = live.grid && Date.now() - live.grid.run > 24 * 3600e3, noAlerts = live.warnings === null || alertsOld() || live.warnings.some(x => x.unread), worst = Math.max(0, ...segs.map(s => s.risk));
  // `holes`: falta algo, aunque sea poco: alcanza para no decir nunca que está despejado. Hasta 2 km sin tramo oficial son las calles de un pueblo o el acceso
  const noRoads = !live.roads || roadsStale() || blind > 5 && blind > total * .1, holes = noRoads || grey.some(s => s.km >= .5) || blind > 2 && blind > total * .03, noState = !live.roads || roadsStale();
  const level = closed.length || ban.length || gl === 3 || al === 3 ? 'stop' : worst >= 4 || gl === 2 || al === 2 ? 'hard' : noRoads || missWind || missGust || oldWind || noAlerts || pointsStale() ? 'unknown' : holes || bad.length || heed.length || gl === 1 || al === 1 || dark ? 'care' : 'ok';
  // el título dice qué se sabe y qué falta; el fondo, lo peor que se sabe
  const unknown = !live.roads ? 'No hay estado de rutas' : roadsStale() ? 'El estado de rutas está viejo' : noRoads ? blind > total * .97 ? a.risk || missWind || missGust ? 'Ruta sin datos' : 'Viento bien, ruta sin datos' : `Falta el estado de ${Math.round(blind)} de los ${Math.round(total)} km`
    : missWind ? wind ? 'Falta el viento de una parte' : 'Falta el viento' : missGust ? 'Faltan las ráfagas' : oldWind ? 'El pronóstico está viejo' : noAlerts ? 'Faltan las alertas de Veður' : 'Faltan los avisos de ruta';
  const TITLE = { stop: closed.length || ban.length ? 'No se puede pasar' : gl === 3 ? 'No salgas: viento peligroso' : 'No salgas: alerta roja', hard: 'Mejor esperar', care: 'Se puede, con cuidado', ok: depart - Date.now() > 12 * 3600e3 ? 'Por ahora, despejado' : 'Camino despejado', unknown };
  const tone = level === 'unknown' ? bad.length || heed.length || a.risk ? 'care' : 'unknown' : level;

  // primero lo que impide pasar; si falta algo, qué falta y por qué; después lo peor que se sabe, y al final la noche
  const stop = [], road = [], data = [], wx = [];
  if (closed.length) stop.push(closed.length === 1 ? `${closed[0].name}: ${closed[0].label.toLowerCase()}` : `${closed.length} tramos cerrados o intransitables`);
  if (ban.length) stop.push('Prohibido circular en un punto del camino');
  if (!live.roads) data.push('No se pudo bajar el estado de Vegagerðin'); else if (roadsStale()) data.push('La copia guardada tiene más de 3 horas'); else { if (holes) road.push(missing(m, isoDay(depart))); if (pointsStale()) data.push('No se pudieron bajar los avisos de cierres y obras'); }
  if (missWind) data.push(wind ? 'Falta el viento de una parte del viaje' : 'Falta el viento previsto'); if (missGust) data.push('Faltan las ráfagas previstas'); if (oldWind) data.push('El pronóstico guardado tiene más de un día');
  if (live.warnings === null || alertsOld()) data.push('No se pudieron ver las alertas de Veður'); else if (noAlerts) data.push('Hay una alerta de Veður que no se pudo leer');
  const ice = [...new Set(bad.flatMap(s => [s.sev >= 2 && s.label.toLowerCase(), s.extra]).filter(Boolean))].slice(0, 3);
  if (bad.length) noRoads && !noState ? road.push(`En el resto hay ${list(ice)}`) : road.unshift(`${bad.length === 1 ? 'Un tramo' : bad.length + ' tramos'} con ${list(ice)}`);
  for (const p of heed.slice(0, 2)) road.push(`Aviso en el km ${Math.round(p.at)}: ${p.heavy[0].toLowerCase() + p.heavy.slice(1)}`);
  for (const x of alerts.slice(0, 2)) wx.push(`Alerta ${ALERT[x.color]} en ${x.area || 'el camino'}: ${x.title.toLowerCase()}`);
  if (om && windLvl(om.g)) wx.push(`Ráfagas de ${spd(om.g)} ${U()} previstas por Open-Meteo`);
  if (gust && windLvl(gust.g)) wx.push(`Ráfagas de ${spd(gust.g)} ${U()} medidas`);
  if (wind && meanLvl(wind.f)) wx.push(`Viento medio de ${spd(wind.f)} ${U()} previsto`);
  const why = [...stop, ...(level === 'unknown' ? [...road, ...data, ...wx] : a.risk > 1 ? [...wx, ...road, ...data] : [...road, ...wx, ...data]), ...(dark ? ['Llegás de noche'] : [])].filter(Boolean);
  if (!why.length) why.push('Sin hielo, cierres ni viento fuerte informados');
  // con viento naranja o rojo, dónde y a qué hora pega más
  const peak = gl < 2 ? null : [om && { l: windLvl(om.g), v: om.g, t: om.t, at: om.at }, gust && { l: windLvl(gust.g), v: gust.g, t: gust.t, at: gust.at, now: true }, wind && { l: meanLvl(wind.f), v: wind.f, t: wind.t, at: wind.at, mean: true }].filter(Boolean).sort((x, y) => y.l - x.l || y.v - x.v)[0];
  return { ...m, ...a, level, tone, title: TITLE[level], why, closed, ban, bad, peak };
}

// ráfagas previstas en hasta 25 puntos del recorrido
export async function routeGusts(rt) {
  const n = Math.min(25, Math.max(2, Math.ceil(rt.km / 8) + 1)), L = rt.line, at = [0];
  for (let i = 1; i < L.length; i++) at.push(at[i - 1] + km({ lat: L[i - 1][1], lon: L[i - 1][0] }, { lat: L[i][1], lon: L[i][0] }));
  const pts = Array.from({ length: n }, (_, k) => { const c = L[Math.max(0, at.findIndex(x => x >= at[at.length - 1] * k / (n - 1) - 1e-6))]; return { lat: c[1], lon: c[0] }; });
  const r = await gustsAt(pts); rt.gusts = r && r.length === n ? pts.map((p, i) => ({ ...p, by: r[i] })) : null; for (const p of rt.g?.pts || []) p.g = null;
}
