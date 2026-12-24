// "¿Cómo está el camino?": cruza el recorrido con estado de rutas, viento a la hora de paso, cámaras y luz.
import { getData, store, km, sunTimes, isoDay, windLvl, meanLvl, spd, U } from './core.js';
import { live, fcAt, gustsAt, hourIdx, roadsStale, inPoly, ALERT } from './feeds.js';

const routeKey = pts => pts.map(p => p.lat.toFixed(4) + ',' + p.lon.toFixed(4)).join(';');
export const savedLine = pts => store.get('routes2', []).find(r => r.k === routeKey(pts))?.r.line;
export async function route(pts) {
  const k = routeKey(pts), saved = store.get('routes2', []), hit = saved.find(r => r.k === k);
  if (hit) return hit.r;
  const r = await getData('Recorridos (OSRM)', `https://router.project-osrm.org/route/v1/driving/${pts.map(p => p.lon + ',' + p.lat).join(';')}?overview=full&geometries=geojson&continue_straight=false`, { timeout: 20000, valid: d => d.routes && d.routes[0] });
  if (!r) return null;
  const x = r.d.routes[0], out = { km: x.distance / 1000, h: x.duration / 3600, line: x.geometry.coordinates.map(c => [+c[0].toFixed(4), +c[1].toFixed(4)]) };
  store.set('routes2', [{ k, r: out }, ...saved].slice(0, 20));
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

  const segs = []; const covered = new Uint8Array(Math.ceil(total) + 1);
  for (const s of live.roads || []) {
    if (!s.geo) continue;
    let from = 1e9, to = -1, hit = 0, n = 0, len = 0;
    for (const l of s.geo) for (let i = 0; i < l.length; i++) {
      // puntos intermedios: el trazado viene simplificado
      const a = l[i], b = l[i + 1], long = b ? km({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] }) : 0, steps = Math.max(1, Math.ceil(long / .5));
      for (let k = 0; k < steps; k++) {
        n++;
        const m = near({ lat: b ? a[0] + (b[0] - a[0]) * k / steps : a[0], lon: b ? a[1] + (b[1] - a[1]) * k / steps : a[1] }, .5);
        if (m) { hit++; if (m.d < .1) len += long / steps; from = Math.min(from, m.p.cum); to = Math.max(to, m.p.cum); }
      }
    }
    // un cruce toca la ruta en un punto, aunque se pase dos veces por ahí; un tramo recorrido la acompaña (len: km casi encima de la ruta)
    if (hit >= 3 && (to - from > 1.5 && (hit / n > .15 || len > 1.5) || hit / n > .6)) {
      segs.push({ ...s, from, to });
      if (s.code !== 'OTHEKKT') for (let k = Math.floor(from); k <= Math.min(covered.length - 1, Math.ceil(to)); k++) covered[k] = 1;
    }
  }
  segs.sort((a, b) => a.from - b.from);
  const coverage = covered.reduce((a, b) => a + b, 0) / covered.length;

  const along = (list, max) => (list || []).map(x => { const m = near(x, max); return m && { ...x, at: m.p.cum }; }).filter(Boolean).sort((a, b) => a.at - b.at);
  const points = along(live.points, .5), cams = along(live.cams, .8), fuel = along((live.services || []).filter(s => s.k === 'fuel'), 1.5);

  // viento medio previsto por Veður en la estación más cercana; ráfagas previstas por Open-Meteo y medidas en estaciones
  let gust = null, om = null, missGust = !rt.gusts, wind = null, missWind = !live.grid, oldWind = live.grid && Date.now() - live.grid.run > 24 * 3600e3;
  for (let i = 0; i < pts.length; i += 40) {
    const t = depart + rt.h * 3600e3 * pts[i].cum / total, w = fcAt(pts[i], 'f', hourIdx(t));
    if (rt.gusts) { const g = rt.gusts.reduce((a, b) => km(pts[i], b) < km(pts[i], a) ? b : a).by.get(Math.floor(t / 3600e3) * 3600e3); if (g == null) missGust = true; else if (!om || g > om.g) om = { g, t, at: pts[i].cum }; }
    if (!w) { missWind = true; continue; }
    if (!wind || w.v > wind.f) wind = { f: w.v, t, at: pts[i].cum, n: w.n };
  }
  if (depart - Date.now() < 3600e3) for (const s of along(live.stations, 3)) if (s.fg != null && (!gust || s.fg > gust.g)) gust = { g: s.fg, t: s.time, at: s.at, n: s.n };

  const arrive = depart + rt.h * 3600e3, end = pts[pts.length - 1], sun = sunTimes(isoDay(arrive), end.lat, end.lon);
  const ah = (arrive - new Date(isoDay(arrive) + 'T00:00:00Z')) / 3600e3, dark = sun ? ah > sun.set || ah < sun.rise : false;

  // alertas de Veður vigentes a la hora de pasar por cada zona
  const alerts = (live.warnings || []).filter(a => a.poly.length > 2 && pts.some((p, i) => { if (i % 20 && i < pts.length - 1) return false; const t = depart + rt.h * 3600e3 * p.cum / total; return t >= a.from - 1800e3 && (!a.to || t <= a.to) && inPoly(p, a.poly); }));
  const al = Math.max(0, ...alerts.map(a => a.color));

  const closed = segs.filter(s => s.sev >= 8), ban = points.filter(p => p.ban), bad = segs.filter(s => s.sev >= 2 && s.sev < 8);
  const noRoads = !live.roads || roadsStale() || coverage < .5, wl = meanLvl(wind && wind.f), gl = Math.max(wl, windLvl(gust && gust.g), windLvl(om && om.g));
  const worst = Math.max(0, ...segs.map(s => s.sev));
  const level = closed.length || ban.length || gl === 3 || al === 3 ? 'stop' : worst >= 4 || gl === 2 || al === 2 ? 'hard' : noRoads || missWind || missGust || oldWind || live.warnings === null ? 'unknown' : bad.length || gl === 1 || al === 1 || dark ? 'care' : 'ok';
  const TITLE = { stop: closed.length || ban.length ? 'No se puede pasar' : gl === 3 ? 'No salgas: viento peligroso' : 'No salgas: alerta roja', hard: 'Mejor esperar', care: 'Se puede, con cuidado', ok: 'Camino despejado', unknown: 'Faltan datos para decirte' };
  const why = [];
  if (closed.length) why.push(closed.length === 1 ? `${closed[0].name}: ${closed[0].label.toLowerCase()}` : `${closed.length} tramos cerrados o intransitables`);
  if (ban.length) why.push('Prohibido circular en un punto del camino');
  if (wl) why.push(`Viento medio de ${spd(wind.f)} ${U()} previsto`);
  if (om && windLvl(om.g)) why.push(`Ráfagas de ${spd(om.g)} ${U()} previstas por Open-Meteo`);
  if (gust && windLvl(gust.g)) why.push(`Ráfagas de ${spd(gust.g)} ${U()} medidas`);
  for (const a of alerts.slice(0, 2)) why.push(`Alerta ${ALERT[a.color]} en ${a.area || 'el camino'}: ${a.title.toLowerCase()}`);
  if (live.warnings === null) why.push('No se pudieron ver las alertas de Veður');
  if (bad.length) why.push(`${bad.length === 1 ? 'Un tramo' : bad.length + ' tramos'} con ${[...new Set(bad.map(s => s.label.toLowerCase()))].slice(0, 3).join(', ')}`);
  if (dark) why.push('Llegás de noche');
  if (!live.roads) why.push('No hay estado de rutas'); else if (roadsStale()) why.push('El estado de rutas está viejo');
  else if (coverage < .5) why.push('Vegagerðin no informa buena parte del recorrido');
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
