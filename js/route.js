// "¿Cómo está el camino?": cruza el recorrido con estado de rutas, viento a la hora de paso, cámaras y luz.
import { getData, store, km, sunTimes, isoDay, windLvl, meanLvl, spd, U } from './core.js';
import * as F from './feeds.js';
import { live, fcAt, gustsAt, hourIdx, roadsStale, inPoly, ALERT } from './feeds.js';
// las dos llegan con el cambio de alertas y ráfagas del otro hilo; hasta entonces, como si no estuvieran
const gustFloor = F.gustFloor || (g => g), alertsOld = F.alertsOld || (() => false);

const routeKey = pts => pts.map(p => p.lat.toFixed(4) + ',' + p.lon.toFixed(4)).join(';');
const read = x => ({ km: x.distance / 1000, h: x.duration / 3600, line: x.geometry.coordinates.map(c => [+c[0].toFixed(4), +c[1].toFixed(4)]) });
const ask = (pts, more = '') => getData('Recorridos (OSRM)', `https://router.project-osrm.org/route/v1/driving/${pts.map(p => p.lon + ',' + p.lat).join(';')}?overview=full&geometries=geojson&continue_straight=false${more}`, { timeout: 20000, valid: d => d.routes && d.routes[0] });
export const savedLine = pts => store.get('routes2', []).find(r => r.k === routeKey(pts))?.r.line;
export async function route(pts) {
  const k = routeKey(pts), saved = store.get('routes2', []), hit = saved.find(r => r.k === k);
  if (hit) return hit.r;
  const r = await ask(pts); if (!r) return null; const out = read(r.d.routes[0]);
  store.set('routes2', [{ k, r: out }, ...saved].slice(0, 20));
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
      if (best) { const h = out.get(best.id) || { s: best, km: 0, from: cum }; h.km += L / n; h.to = cum + L / n; out.set(best.id, h); }
    }
  }
  return out;
}

const cell = (lat, lon) => Math.floor(lat * 100) + ':' + Math.floor(lon * 50);
export function analyze(rt, depart) {
  // recorrido en pasos de 200 m, indexado por celdas para comparar rápido
  const pts = []; let cum = 0;
  rt.line.forEach(([lon, lat], i) => {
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

  // tramos de Vegagerðin que de verdad se recorren: cada 200 m, el más cercano a menos de 80 m y con el mismo rumbo. Así un cruce o una ruta paralela no cuentan
  const hits = follow(rt.line, live.roads || []), segs = [...hits.values()].filter(h => h.km >= .2).map(h => ({ ...h.s, km: h.km, from: h.from, to: h.to })).sort((a, b) => a.from - b.from);
  const blind = Math.max(0, total - segs.reduce((a, s) => a + (s.known ? s.km : 0), 0)), coverage = 1 - blind / total;

  const along = (list, max) => (list || []).map(x => { const m = near(x, max); return m && { ...x, at: m.p.cum }; }).filter(Boolean).sort((a, b) => a.at - b.at);
  const points = along(live.points, .5), cams = along(live.cams, .8), fuel = along((live.services || []).filter(s => s.k === 'fuel'), 1.5);

  // viento medio previsto por Veður en la estación más cercana; ráfagas previstas por Open-Meteo y medidas en estaciones
  let gust = null, om = null, missGust = !rt.gusts, wind = null, missWind = !live.grid, oldWind = live.grid && Date.now() - live.grid.run > 24 * 3600e3;
  for (let i = 0; i < pts.length; i += 40) {
    const t = depart + rt.h * 3600e3 * pts[i].cum / total, w = fcAt(pts[i], 'f', hourIdx(t), 700); // sin las estaciones de cumbre, que no representan una ruta
    if (rt.gusts) { const g = gustFloor(rt.gusts.reduce((a, b) => km(pts[i], b) < km(pts[i], a) ? b : a).by.get(Math.ceil(t / 3600e3) * 3600e3), w && w.v); // cada valor es la máxima de la hora que termina ahí
      if (g == null) missGust = true; else if (!om || g > om.g) om = { g, t, at: pts[i].cum }; }
    if (!w) { missWind = true; continue; }
    if (!wind || w.v > wind.f) wind = { f: w.v, t, at: pts[i].cum, n: w.n };
  }
  if (depart - Date.now() < 3600e3) for (const s of along(live.stations, 3)) if (s.fg != null && Date.now() - s.time < 40 * 6e4 && (!gust || s.fg > gust.g)) gust = { g: s.fg, t: s.time, at: s.at, n: s.n };

  const arrive = depart + rt.h * 3600e3, end = pts[pts.length - 1], sun = sunTimes(isoDay(arrive), end.lat, end.lon);
  const ah = (arrive - new Date(isoDay(arrive) + 'T00:00:00Z')) / 3600e3, dark = sun ? ah > sun.set || ah < sun.rise : false;

  // alertas de Veður vigentes a la hora de pasar por cada zona
  const alerts = (live.warnings || []).filter(a => a.poly.length > 2 && pts.some((p, i) => { if (i % 20 && i < pts.length - 1) return false; const t = depart + rt.h * 3600e3 * p.cum / total; return t >= a.from - 1800e3 && (!a.to || t <= a.to) && inPoly(p, a.poly); }));
  const al = Math.max(0, ...alerts.map(a => a.color));

  const closed = segs.filter(s => s.sev >= 8), ban = points.filter(p => p.ban), bad = segs.filter(s => s.risk >= 2 && s.sev < 8);
  const noRoads = !live.roads || roadsStale() || blind > 5 && blind > total * .1, wl = meanLvl(wind && wind.f), gl = Math.max(wl, windLvl(gust && gust.g), windLvl(om && om.g));
  const worst = Math.max(0, ...segs.map(s => s.risk)), noAlerts = live.warnings === null || alertsOld() || live.warnings.some(a => a.unread);
  const level = closed.length || ban.length || gl === 3 || al === 3 ? 'stop' : worst >= 4 || gl === 2 || al === 2 ? 'hard' : noRoads || missWind || missGust || oldWind || noAlerts ? 'unknown' : bad.length || gl === 1 || al === 1 || dark ? 'care' : 'ok';
  const TITLE = { stop: closed.length || ban.length ? 'No se puede pasar' : gl === 3 ? 'No salgas: viento peligroso' : 'No salgas: alerta roja', hard: 'Mejor esperar', care: 'Se puede, con cuidado', ok: 'Camino despejado', unknown: 'Faltan datos para decirte' };
  const why = [];
  if (closed.length) why.push(closed.length === 1 ? `${closed[0].name}: ${closed[0].label.toLowerCase()}` : `${closed.length} tramos cerrados o intransitables`);
  if (ban.length) why.push('Prohibido circular en un punto del camino');
  if (wl) why.push(`Viento medio de ${spd(wind.f)} ${U()} previsto`);
  if (om && windLvl(om.g)) why.push(`Ráfagas de ${spd(om.g)} ${U()} previstas por Open-Meteo`);
  if (gust && windLvl(gust.g)) why.push(`Ráfagas de ${spd(gust.g)} ${U()} medidas`);
  for (const a of alerts.slice(0, 2)) why.push(`Alerta ${ALERT[a.color]} en ${a.area || 'el camino'}: ${a.title.toLowerCase()}`);
  if (live.warnings === null || alertsOld()) why.push('No se pudieron ver las alertas de Veður'); else if (noAlerts) why.push('Hay una alerta de Veður que no se pudo leer');
  if (bad.length) why.push(`${bad.length === 1 ? 'Un tramo' : bad.length + ' tramos'} con ${[...new Set(bad.flatMap(s => [s.sev >= 2 && s.label.toLowerCase(), s.extra]).filter(Boolean))].slice(0, 3).join(', ')}`);
  if (dark) why.push('Llegás de noche');
  if (!live.roads) why.push('No hay estado de rutas'); else if (roadsStale()) why.push('El estado de rutas está viejo');
  else if (blind > 5 && blind > total * .03) { const l = segs.filter(s => !s.known).sort((a, b) => b.km - a.km), n = l.slice(0, 2).map(s => s.name.replace(/^Hringvegur: /, '')); why.push(`Sin estado de rutas en ${Math.round(blind)} de ${Math.round(total)} km${n.length ? `: ${n.join('; ')}${l.length > 2 ? ` y ${l.length - 2} más` : ''}` : ''}`); }
  if (oldWind) why.push('El pronóstico guardado tiene más de un día');
  if (missGust) why.push('Faltan las ráfagas previstas');
  if (missWind) why.push('Falta el viento de una parte del viaje');
  if (!why.length) why.push('Sin hielo, cierres ni viento fuerte informados');
  return { level, title: TITLE[level], why, segs, points, cams, fuel, gust, om, wind, arrive, dark, sun, coverage, total };
}

// ráfagas previstas en hasta 25 puntos del recorrido
export async function routeGusts(rt) {
  const n = Math.min(25, Math.max(2, Math.ceil(rt.km / 8) + 1)), L = rt.line, at = [0];
  for (let i = 1; i < L.length; i++) at.push(at[i - 1] + km({ lat: L[i - 1][1], lon: L[i - 1][0] }, { lat: L[i][1], lon: L[i][0] }));
  const pts = Array.from({ length: n }, (_, k) => { const c = L[Math.max(0, at.findIndex(x => x >= at[at.length - 1] * k / (n - 1) - 1e-6))]; return { lat: c[1], lon: c[0] }; });
  const r = await gustsAt(pts); rt.gusts = r && r.length === n ? pts.map((p, i) => ({ ...p, by: r[i] })) : null;
}
