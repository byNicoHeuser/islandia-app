// Viaje: día a día, gastos, pendientes y ajustes. Usa las mismas claves guardadas que la versión anterior.
import { $, $$, esc, store, on, emit, km, fmtKm, fmtDur, hm, DIAS, sunTimes, toast, copy, navUrl, sources, ago, plural, inIceland, unit } from './core.js';
import { live, loadServices, pointForecast, nearest } from './feeds.js';
import * as M from './map.js';
import { here, view, act, onInput, open, render, current, seg, lvm, setSnap } from './ui.js';
import { route, savedLine } from './route.js';
import { setDay } from './wx.js';
import { openCheck, nightWarn } from './tools.js';
import { warnHtml } from './wx.js';
import { campCard, smsWarn, openCamp, askPos } from './tools.js';

let T = store.get('trip', null);
if (!T || !T.days || (T.v || 0) < ISL.TRIP_VERSION) { T = structuredClone(ISL.sampleTrip); store.set('trip', T);
  // los pendientes ya guardados en el teléfono suman la reserva nueva
  const td = store.get('todo', null), add = ISL.checklist.find(x => x.includes('Skeið')); if (td && !td.some(x => x.t === add)) store.set('todo', [...td, { t: add, ok: false }]); }
{ // hasta la versión 2 los campings confirmados se guardaban por posición en la lista
  const o = store.get('campOk', {}), OLD = ['hveragerdi', 'hamragardar', 'skogar', 'skaftafell', 'viking', 'egilsstadir', 'vogar', 'blonduos', 'grundarfjordur', 'reykjavik'];
  if (Object.keys(o).some(k => OLD[k])) store.set('campOk', Object.fromEntries(Object.entries(o).map(([k, v]) => [OLD[k] || k, v])));
}
export const trip = () => T;
let tab = 'dia', seen = null, lines = {};

const midnight = i => T.start ? Date.parse(T.start + 'T00:00:00Z') + i * 864e5 : null;
const realDay = () => T.start ? Math.floor((Date.now() - Date.parse(T.start + 'T00:00:00Z')) / 864e5) : null;
const clamp = i => Math.min(Math.max(0, i), T.days.length - 1);
export const dayIndex = () => clamp(seen ?? realDay() ?? store.get('dayManual', 0));
const dateOf = i => { const t = midnight(i); if (t == null) return ''; const d = new Date(t); return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
export const dayStops = (i = dayIndex()) => T.days[i].stops.map((s, raw) => ({ ...s, raw })).filter(s => !s.via).map((s, k) => ({ ...s, num: k + 1, id: k })); // raw: posición contando los puntos de paso
const isoOf = i => { const t = midnight(i); return t == null ? null : new Date(t).toISOString().slice(0, 10); };
// camping donde termina un día: el de la lista de invierno a menos de 1 km de la última parada
export const campOf = i => { const s = T.days[i]?.stops.at(-1), n = s && nearest(ISL.winterCamps, s); return n && n.d < 1 ? n.x : null; };
export const campOn = iso => campOf(T.days.findIndex((d, k) => isoOf(k) === iso)); // el de la noche que empieza ese día
// la próxima noche del viaje en ese camping, como fecha
export const campNight = id => { const now = new Date().toISOString().slice(0, 10), i = T.days.findIndex((d, k) => campOf(k)?.id === id && isoOf(k) >= now); return i < 0 ? null : isoOf(i); };
// una parada del día abre la ficha del camping si es donde duermen, o donde durmieron la noche anterior
const stopCamp = (i, k) => { const s = dayStops(i), c = k === s.length - 1 ? campOf(i) : k === 0 && i ? campOf(i - 1) : null; return c && km(c, s[k]) < 1 ? c : null; };
// por dónde pasa el auto: algunas paradas quedan lejos de donde se estaciona
const way = stops => stops.map(s => s.p ? { n: s.n, lat: s.p[0], lon: s.p[1] } : { n: s.n, lat: s.lat, lon: s.lon });
const save = () => { store.set('trip', T); };

/* ---------- el recorrido del día, medido ---------- */
const flat = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * .43) * 111.2; // km en línea recta, aproximado y rápido: .43 es el coseno de la latitud de Islandia
const tracks = new WeakMap();
// línea del día en pasos de hasta 200 m con sus km acumulados, y en qué km cae cada parada. null si nunca se bajó el recorrido
function track(i) {
  const stops = T.days[i].stops, l = lines[i] ||= savedLine(way(stops)); if (!l || stops.length < 2) return null;
  if (tracks.has(l)) return tracks.get(l);
  const pts = [{ lat: l[0][1], lon: l[0][0], cum: 0 }];
  for (const [lon, lat] of l.slice(1)) { const a = pts.at(-1), d = km(a, { lat, lon }), n = Math.max(1, Math.ceil(d / .2)); for (let k = 1; k <= n; k++) pts.push({ lat: a.lat + (lat - a.lat) * k / n, lon: a.lon + (lon - a.lon) * k / n, cum: a.cum + d * k / n }); }
  const at = [], idx = []; let from = 0;
  for (const p of way(stops)) { from = at.length ? at.length === stops.length - 1 ? pts.length - 1 : pass(pts, p, from).i : 0; at.push(pts[from].cum); idx.push(from); }
  const t = { pts, total: pts.at(-1).cum, at: at.filter((_, k) => !stops[k].via), idx: idx.filter((_, k) => !stops[k].via) }; tracks.set(l, t); return t;
}
// punto de la línea más cercano a un lugar desde el índice `from`. Si la ruta va y vuelve por el mismo camino, vale la primera pasada
function pass(pts, p, from = 0) {
  let m = 1e9; for (let k = from; k < pts.length; k++) { const d = flat(pts[k], p); if (d < m) m = d; }
  let k = from; while (flat(pts[k], p) > m + .15) k++;
  while (k + 1 < pts.length && flat(pts[k + 1], p) <= flat(pts[k], p)) k++;
  return { i: k, off: flat(pts[k], p) };
}
const tripDay = () => { const i = realDay(); return i != null && i >= 0 && i < T.days.length ? i : null; };
// una parada queda hecha cuando el teléfono estuvo a menos de 700 m; si hay varias juntas, la más cercana
const dayKey = i => isoOf(i) || 'dia' + (i + 1);
const byStop = (s, p) => Math.min(km(s, p), s.p ? km({ lat: s.p[0], lon: s.p[1] }, p) : 1e9);
function lastDone(i) { const l = store.get('done', {})[dayKey(i)] || [], s = dayStops(i); let k = -1; s.forEach((x, j) => { if (l.includes(x.n) && s.findIndex(y => y.n === x.n) === j) k = j; }); return k; }
function markDone() {
  const i = tripDay(), h = here(); if (i == null || !h) return false;
  const near = dayStops(i).map(s => ({ s, d: byStop(s, h) })).filter(x => x.d < .7); if (!near.length) return false;
  const { n } = near.reduce((a, b) => b.d < a.d ? b : a).s, all = store.get('done', {}), k = dayKey(i); if (all[k]?.includes(n)) return false;
  store.set('done', { ...all, [k]: [...(all[k] || []), n] }); return true;
}
// en qué km del recorrido de hoy estoy, y a cuánto de la ruta: desde la última parada hecha en adelante
function where(i) {
  const t = track(i), h = here(); if (!t || !h) return null;
  const k = lastDone(i), from = k < 0 ? 0 : t.pts.findIndex(p => p.cum >= t.at[k]), w = pass(t.pts, h, from); return { at: t.pts[w.i].cum, off: w.off, k: w.i };
}
// la parada que sigue: la de después de la última hecha, salvo que ya la hayan pasado de largo. La primera del día es el punto de partida. null si no se puede saber
function nextStop(i) {
  const s = dayStops(i), t = track(i), w = where(i), was = lastDone(i); let k = Math.max(1, was + 1); if (was < 0 && !w) return null;
  if (w && w.off < (was < 0 ? 5 : 1)) while (k < s.length - 1 && t.at[k] < w.at - (was < 0 ? 0 : 2)) k++;
  return k;
}
// lo que falta del recorrido de hoy: `to` da los km por ruta hasta un lugar que queda de paso, a menos de 1,5 km, o null
export function ahead() {
  const i = tripDay(), w = i != null && where(i); if (!w || w.off > 5) return null;
  const t = track(i), rest = t.pts.slice(w.k), hit = p => rest.findIndex(q => Math.abs(q.lat - p.lat) < .014 && flat(q, p) < 1.5);
  return { left: t.total - w.at, to: p => { let k = hit(p); if (k < 0) return null; while (rest[k + 1] && flat(rest[k + 1], p) < flat(rest[k], p)) k++; return rest[k].cum - w.at + w.off; } };
}

/* ---------- mapa del viaje ---------- */
// la línea lleva también las horas de manejo; `noWay`, los días en que no se pudo bajar
const noWay = new Set(), keep = (i, r) => { if (!r) return noWay.add(i); noWay.delete(i); (lines[i] ||= r.line).h = r.h; };
async function drawTrip(fit) {
  const i = dayIndex(), mine = d => d.stops.map(s => [s.lon, s.lat]);
  // los otros días se dibujan solo con su recorrido real: una recta cruzando el mar confunde
  const paint = () => M.drawTrip(T.days.map((d, k) => ({ c: (lines[k] ||= savedLine(way(d.stops))) || (k === i ? mine(d) : []), on: k === i })).filter(l => l.c.length > 1).sort((a, b) => a.on - b.on), dayStops(i));
  paint(); if (fit) M.fit(mine(T.days[i]));
  if (T.days[i].stops.length > 1) { const r = await route(way(T.days[i].stops), true); keep(i, r); if (i === dayIndex()) { if (r) paint(); if (current().name === 'viaje' && tab === 'dia') render(); } }
  for (let k = 0; k < T.days.length && navigator.onLine !== false; k++) { if (current().name !== 'viaje' || i !== dayIndex()) return; if (!lines[k] && T.days[k].stops.length > 1) { const r = await route(way(T.days[k].stops), true); if (!r) return; keep(k, r); paint(); } }
}
const wxAt = (x, t) => { const f = pointForecast(x), n = f && f.steps.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a); return n && Math.abs(n.t - t) < 3 * 36e5 ? `${Math.round(n.c)}° ${lvm(n.f)}` : ''; };
const stopWx = x => { const f = midnight(dayIndex()) != null && pointForecast(x), d = f && f.days.find(y => y.day === isoOf(dayIndex())); return d ? `${Math.round(d.max)}° ${lvm(d.f)}` : ''; };
// volante más visitas contra las horas de luz: el itinerario es una lista de deseos, no entra todo
const effort = (d, s, sun) => { const v = s.reduce((a, x) => a + (x.min || 0), 0) / 60; if (!v || !d.h) return ''; const all = v + d.h, day = sun && sun.set - sun.rise;
  return `<p class="note">Son lugares que les gustaría ver, no hace falta ir a todos. Con todos serían unas ${Math.round(all)} h entre volante y visitas${day ? `, y hay ${fmtDur(day)} de luz` : ''}.</p>`; };
const short = n => n.replace(/ \([^)]*\)$/, '');
const listY = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + (/^(i|í|hi)/i.test(l.at(-1)) ? ' e ' : ' y ') + l.at(-1);
// qué sigue, cuánta luz queda y si entra todo
function nextCard(i, P) {
  const s = dayStops(i), h = here(), last = s.at(-1), sun = sunTimes(isoOf(i), last.lat, last.lon), c = clock(), k = P ? P.k : h ? nextStop(i) : null;
  const light = !sun ? '' : c < sun.rise ? `Amanece ${hm(sun.rise)} y hay luz hasta las ${hm(sun.set)}.` : c < sun.set ? `Luz hasta las ${hm(sun.set)}, quedan ${fmtDur(sun.set - c)}.` : `Es de noche desde las ${hm(sun.set)}.`;
  if (k >= s.length) return `<div class="next"><b>Ya llegaron a ${esc(short(last.n))}</b><p>${light}</p></div>`;
  if (k == null) return `<div class="next"><p>${light}</p>${h ? `<p>${noWay.has(i) ? 'Hace falta señal una vez para calcular qué sigue y a qué hora.' : 'Calculando el recorrido…'}</p>` : askPos('no sé por qué parada van')}</div>`;
  const n = P ? P.next : s.slice(k).find(x => !skips(i).includes(x.n) || x === last), d = P?.d ?? (h ? km(h, n) : null), dark = P && sun && P.arrive > sun.set, end = esc(short(last.n));
  const fit = !P || !sun ? '' : !dark ? n === P.last || n.id === last.id ? '' : `Entra todo: llegan a ${end} a las ${hm(P.arrive)}.` : P.drop?.length ? `Con todo lo que falta llegan a ${end} a las ${hm(P.arrive)}, de noche. Para llegar con luz, salteen: ${esc(listY(P.drop.map(x => short(x.n))))} (${fmtDur(P.drop.reduce((a, x) => a + (x.min || 0), 0) / 60)}). Así llegan a las ${hm(P.then)}.` : c > sun.set ? `Llegan a ${end} a las ${hm(P.arrive)}.` : `Aun sin parar llegan de noche, a las ${hm(P.late ?? P.arrive)}.`;
  return `<div class="next ${dark ? 's1' : ''}"><div class="row"><div><small>Sigue</small><b>${esc(short(n.n))}</b><p>${[d == null ? '' : `A ${fmtKm(d)}${P && !P.lost ? '' : ' en línea recta'}`, P ? `cerca de las ${hm(P.at[n.id])}${P.idle ? ` si salen a las ${hm(P.begin)}` : ''}` : ''].filter(Boolean).join(', ')}</p></div><a class="btn" href="${navUrl(n)}" target="_blank" rel="noopener">Navegar</a></div>
    <p>${light} ${fit}</p>${!P && noWay.has(i) ? '<p class="note">Hace falta señal una vez para calcular las horas.</p>' : ''}</div>`;
}
// lo que se cobra al llegar, si hay un estacionamiento pago a menos de 1 km
function fare(x) {
  const p = nearest(ISL.parkings, x), m = p && p.d < 1 && !(x.id === 0 && dayIndex()) && !(campOf(dayIndex()) && x.id === dayStops().length - 1) && /([\d.]+) kr/.exec(p.x.price); if (!m) return '';
  return `<small class="fare">${/gratis/i.test(p.x.price) ? 'Entrada' : 'P'} ${/desde|·/.test(p.x.price.replace(/.*gratis · /, '')) ? 'desde ' : ''}${m[1]} kr</small>`;
}
const about = x => [x.min ? fmtDur(x.min / 60) : '', x.w || (x.opt ? 'Opcional, se recorta primero' : '')].filter(Boolean).join('. ');

/* ---------- vista ---------- */
// con el panel en lo más bajo, el título dice qué sigue
const low = () => document.documentElement.dataset.snap === 'peek';
const nextLine = () => { const P = plan(tripDay()); return P?.next && P.d ? `Sigue ${short(P.next.n)}, ${fmtKm(P.d)}` : ''; };
new MutationObserver(() => { const c = current(); if (c.name === 'viaje') $('#title').textContent = viaje.title(); }).observe(document.documentElement, { attributeFilter: ['data-snap'] });
const viaje = {
  title: () => { const s = low() && tab === 'dia' && dayIndex() === tripDay() && nextLine(); return s || 'Viaje'; }, snap: 'mid', layers: () => ['trip', 'stops'],
  enter() { form = null; drawTrip(true); },
  html: () => seg('vtab', [['dia', 'Día'], ['gastos', 'Gastos'], ['listas', 'Listas'], ['ajustes', 'Ajustes']], tab) + { dia, gastos, listas, ajustes }[tab]()
};
view('viaje', viaje);
act('vtab', t => { tab = t; form = null; render(true); });

function dia() {
  const i = dayIndex(), d = T.days[i], r = realDay(), today = r === i, s = dayStops(i), last = s[s.length - 1], iso = isoOf(i), bed = campOf(i);
  const sun = iso && last && sunTimes(iso, last.lat, last.lon), P = !(r > i) && plan(i), sk = skips(i), k = today ? P ? P.k : nextStop(i) : null;
  const row = x => {
    const t = P && P.at?.[x.id], cut = sk.includes(x.n) && x.id && x.id < s.length - 1, dark = t && sun && (t > sun.set || t < sun.rise);
    const side = t ? `<b class="price ${dark ? 'ko' : ''}">${hm(t)}</b>${dark ? '<small class="ko">de noche</small>' : ''}<small>${wxAt(x, midnight(i) + t * 36e5)}</small>` : cut || k > x.id || P ? '' : stopWx(x) || (here() ? fmtKm(km(here(), x)) : '');
    return `<li class="two ${cut ? 'cut' : ''}"><button data-act="stop:${x.id}"><span class="pp n ${x.opt ? 'o' : ''}">${x.num}</span><span><b>${esc(x.n)}</b>${about(x) ? `<small>${esc(about(x))}</small>` : ''}${fare(x)}</span><em>${side}</em></button>${!x.id || x.id === s.length - 1 || k > x.id || r > i ? '' : `<button class="skip" data-act="skip:${x.id}" aria-label="${cut ? 'Volver a sumar' : 'Saltear'} ${esc(x.n)}">${cut ? 'Volver a sumar' : 'Saltear'}</button>`}</li>`;
  };
  // mientras faltan lugares, primero las paradas; camino al camping, o planeando otro día, primero dónde duermen
  const going = today && k != null && k < s.length - 1, sleep = (bed ? campCard(bed, today ? 'Esta noche' : 'Dónde duermen', iso) : '') + nightWarn(i);
  const gone = k == null ? [] : s.filter(x => x.id < k), was = gone.filter(x => !sk.includes(x.n)).length;
  const ms = ISL.milestones.map(m => ({ ...m, ms: new Date(m.t) - Date.now() })).filter(m => m.ms > -18e5 && m.ms < 36 * 36e5);
  return `<div class="daynav"><button class="ic" data-act="day:-1" aria-label="Día anterior" ${i ? '' : 'disabled'}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
      <div><h2>${esc(d.title || 'Día ' + (i + 1))}</h2><small>Día ${i + 1} de ${T.days.length}${dateOf(i) ? ', ' + dateOf(i) : ''}${today ? ', hoy' : ''}</small>${d.risk === 'ALTO' ? '<span class="risk">Riesgo alto</span>' : ''}</div>
      <button class="ic" data-act="day:1" aria-label="Día siguiente" ${i < T.days.length - 1 ? '' : 'disabled'}><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div>
    ${r != null && r < 0 && i === 0 ? `<div id="offl">${mapCard()}</div>` : ''}
    ${r != null && r < 0 && i === 0 ? `<p class="lead">${r === -1 ? 'Falta 1 día' : `Faltan ${-r} días`} para salir.</p>` : ''}${r != null && seen != null && r >= 0 && r < T.days.length && !today ? '<button class="btn alt" data-act="today">Volver a hoy</button>' : ''}
    ${today && s.length > 1 ? nextCard(i, P) : ''}${today ? `<div id="offl">${mapCard()}</div>` : ''}
    ${s.length > 1 && !(k >= s.length) ? `<button class="btn main" data-act="checkday">${today ? '¿Cómo está el camino hoy?' : '¿Cómo está este camino?'}</button>` : ''}
    ${ms.map(m => `<p class="lead">${esc(m.n)}: ${m.ms > 0 ? 'en ' + fmtDur(m.ms / 36e5) : 'ahora'}</p>`).join('')}
    ${r != null && i === clamp(r) ? smsWarn(r + 1) : ''}${today ? warnHtml() : ''}
    ${d.planB ? `<details ${d.risk === 'ALTO' ? 'open' : ''}><summary>Plan B</summary><p>${esc(d.planB)}</p></details>` : ''}
    ${today && P?.at ? '' : `<p>${d.km ? `${esc(d.km)} km${d.h ? `, unas ${String(d.h).replace('.', ',')} h al volante` : ''}. ` : ''}${today || !sun ? '' : `Amanece ${hm(sun.rise)} y anochece ${hm(sun.set)}.`}${!bed && d.sleep && d.sleep !== '—' ? ` Duermen en ${esc(d.sleep)}.` : ''}</p>`}
    ${going ? '' : sleep}
    ${(d.events || []).map(e => `<p class="ev"><b>${esc(e.t)}</b> ${esc(e.n)}</p>`).join('')}
    ${today ? '' : effort(d, s, sun)}${gone.length ? `<details><summary>${was ? plural(was, 'hecha', 'hechas') : 'Salteadas'}</summary><ul class="list">${gone.map(row).join('')}</ul></details>` : ''}<ul class="list">${s.filter(x => !gone.includes(x)).map(row).join('')}</ul>
    ${P?.at ? `<p class="note">Horas aproximadas${k != null && !P.idle ? '' : `, saliendo a las ${hm(P.begin)}`}, sin contar nieve ni comidas.</p>` : noWay.has(i) && !today ? '<p class="note">Hace falta señal una vez para calcular las horas.</p>' : ''}
    ${going ? sleep : ''}
    <button class="btn alt" data-act="edit">Editar este día</button>`;
}
act('skip', id => { const i = dayIndex(), { n } = dayStops(i)[id], all = store.get('skip', {}), l = all[dayKey(i)] || []; store.set('skip', { ...all, [dayKey(i)]: l.includes(n) ? l.filter(x => x !== n) : [...l, n] }); render(); });
act('day', n => { seen = clamp(dayIndex() + +n); if (!T.start) store.set('dayManual', seen); drawTrip(true); render(true); });
act('today', () => { seen = null; drawTrip(true); render(true); });
act('stop', i => { const s = dayStops()[i], c = s && stopCamp(dayIndex(), +i); if (c) return openCamp(c, +i ? isoOf(dayIndex()) : undefined); if (s) { const m = midnight(dayIndex()); if (m != null) setDay(new Date(m).toISOString().slice(0, 10)); M.flyTo(s, 11); open('lugar', { lat: s.lat, lon: s.lon, n: s.n }); } });
const skips = i => store.get('skip', {})[dayKey(i)] || [];
// km entre dos puntos de la línea. Con `cut`, sin los desvíos que vuelven por el mismo camino: son los de las paradas salteadas
function leg(pts, a, b, cut) {
  if (!cut) return pts[b].cum - pts[a].cum;
  const cell = p => p.lat.toFixed(3) + p.lon.toFixed(3), lastAt = new Map(); for (let k = a; k <= b; k++) lastAt.set(cell(pts[k]), k);
  let d = 0; for (let k = a; k < b;) { const j = lastAt.get(cell(pts[k])); d += j > k ? flat(pts[k], pts[j]) : pts[k + 1].cum - pts[k].cum; k = j > k ? j : k + 1; }
  return d;
}
// hora de salida de un día que todavía no arrancó: las 9, o el último horario del día de llegada
const leave = i => { const m = !i && /^(\d+):(\d+)/.exec(T.days[0].events?.at(-1)?.t || ''); return m ? +m[1] + m[2] / 60 : 9; };
const clock = () => (Date.now() % 864e5) / 36e5;
// horas estimadas del día sobre el recorrido guardado: hoy, desde donde estás y con lo que falta; otro día, desde la salida. null sin recorrido
function plan(i) {
  const t = track(i), h = lines[i]?.h, s = dayStops(i), last = s.length - 1; if (!t || !h || last < 1) return null;
  const k = tripDay() === i ? nextStop(i) : null, me = k != null && where(i), sk = skips(i), out0 = new Set(s.filter(x => sk.includes(x.n) && x.id && x.id < last).map(x => x.id));
  if (k > last) return { k, over: true };
  const from = k ?? 1, idle = k == null || k === 1 && clock() < leave(i), begin = idle ? leave(i) : clock(), lost = me && me.off > 5;
  const run = out => {
    const at = {}; let c = begin, p = me ? me.k : t.idx[from - 1], prev = from - 1;
    for (let j = from; j <= last; j++) if (!out.has(j)) { const first = prev < from; c += (first && lost ? km(here(), s[j]) * 1.3 : leg(t.pts, Math.min(p, t.idx[j]), t.idx[j], j - prev > 1) + (first && me ? me.off : 0)) * h / t.total; at[j] = c; c += (s[j].min || 0) / 60; p = t.idx[j]; prev = j; }
    return at;
  };
  const at = run(out0), sun = isoOf(i) && sunTimes(isoOf(i), s[last].lat, s[last].lon), next = s.find(x => x.id >= from && !out0.has(x.id)), P = { k, at, sun, idle, begin, last: s[last], next, arrive: at[last] };
  P.d = me && (lost ? km(here(), next) : leg(t.pts, Math.min(me.k, t.idx[next.id]), t.idx[next.id], next.id > from) + me.off); P.lost = lost;
  // para llegar con luz: primero se sacan las opcionales, después las visitas más largas, y vuelve lo que no hacía falta sacar
  if (k != null && sun && P.arrive > sun.set) {
    const arr = l => run(new Set([...out0, ...l.map(x => x.id)]))[last]; let l = [];
    for (const x of s.filter(x => x.id >= from && x.id < last && !out0.has(x.id)).sort((a, b) => !!b.opt - !!a.opt || (b.min || 0) - (a.min || 0))) { if (arr(l) <= sun.set) break; l.push(x); }
    if (arr(l) <= sun.set) { for (const x of l.slice().reverse()) { const r = l.filter(y => y !== x); if (arr(r) <= sun.set) l = r; } P.drop = l.sort((a, b) => a.id - b.id); P.then = arr(l); } else P.late = arr(l);
  }
  return P;
}
// el camino del día: si es hoy y ya arrancaron, desde donde estás y solo con lo que falta
function dayRoad(i, whole) {
  const s = dayStops(i), k = tripDay() === i && !whole ? nextStop(i) : null, h = k != null && here(), last = s.at(-1);
  let rest = s.slice(k ?? 0); if (h && rest.length > 1 && byStop(rest[0], h) < .7) rest = rest.slice(1);
  const from = k == null ? [] : h ? [{ n: 'Donde estás', lat: h.lat, lon: h.lon }] : way([s[k - 1]]);
  const sk = skips(i), go = rest.filter(x => !x.opt && !sk.includes(x.n) || x === last), use = go.length + from.length > 1 ? go : rest, all = T.days[i].stops.slice(rest[0]?.raw ?? 1e9).filter((x, j) => x.via || use.some(y => y.raw === j + rest[0].raw));
  return { pts: [...from, ...way(all)], title: k > 1 ? `Lo que queda del día ${i + 1}` : `Camino del día ${i + 1}`, skip: rest.filter(x => !use.includes(x)).map(x => x.n), stay: use.slice(0, -1).reduce((a, x) => a + (x.min || 0), 0) / 60, part: k > 1 ? 'rest' : whole ? 'all' : null };
}
const checkDay = whole => { const i = dayIndex(), r = dayRoad(i, whole); openCheck(r.pts, r.title, { day: i, skip: r.skip, date: isoOf(i), stay: r.stay, part: r.part }); };
act('checkday', () => checkDay()); onInput('daypart', el => { el.blur(); checkDay(el.value === 'all'); });
let drawn = 0; // la posición llega a cada rato: la pantalla se rehace al llegar a una parada, o cada medio minuto
on('geo', () => { if ((markDone() || Date.now() - drawn > 3e4) && current().name === 'viaje' && tab === 'dia') { drawn = Date.now(); render(); } });

/* ---------- editar ---------- */
act('edit', () => open('editar', { i: dayIndex() }));
view('editar', {
  title: a => `Editar día ${a.i + 1}`, snap: 'full',
  html({ i }) {
    const d = T.days[i];
    return `<label class="fld">Nombre del día<input value="${esc(d.title || '')}" data-change="dname:${i}"></label>
      <ul class="list edit">${d.stops.map((s, k) => `<li><div><span><b>${esc(s.n)}</b>${s.via ? '<small>Punto de paso</small>' : ''}</span><button class="ic" data-act="mv:${i}:${k}:-1" aria-label="Subir ${esc(s.n)}" ${k ? '' : 'disabled'}><svg viewBox="0 0 24 24"><path d="M5 15l7-7 7 7"/></svg></button><button class="ic" data-act="mv:${i}:${k}:1" aria-label="Bajar ${esc(s.n)}" ${k < d.stops.length - 1 ? '' : 'disabled'}><svg viewBox="0 0 24 24"><path d="M5 9l7 7 7-7"/></svg></button><button class="ic" data-act="rm:${i}:${k}" aria-label="Quitar ${esc(s.n)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></li>`).join('')}</ul>
      <p class="note">Para sumar una parada, buscala o tocala en el mapa y elegí "Sumar al viaje".</p>
      <div class="row wrap"><button class="btn alt" data-act="newday">Agregar un día al final</button>${T.days.length > 1 ? `<button class="btn alt danger" data-act="delday:${i}">Borrar este día</button>` : ''}</div>`;
  }
});
// rehace la pantalla sin moverla, aunque haya un campo con el foco. Un gasto a medio cargar queda como estaba
const redo = () => { const f = document.activeElement, x = $('.xf'); if (/INPUT|TEXTAREA|SELECT/.test(f?.tagName)) f.blur(); render(); if (x) $('.xf')?.replaceWith(x); };
const changed = () => { save(); lines = {}; drawTrip(false); if (['viaje', 'editar'].includes(current().name)) redo(); };
// Una sola regla para borrar: al primer toque, y el aviso ofrece deshacerlo en su mismo lugar. `list` y `put` leen y guardan la lista
let cutAt = 0; // un toque doble no borra también el que quedó en su lugar
function remove(list, k, put, msg) {
  const l = list(), x = l[k]; if (!x || Date.now() - cutAt < 400) return; cutAt = Date.now(); l.splice(k, 1); put(l); toast(msg, () => { const l = list(); l.splice(Math.min(k, l.length), 0, x); put(l); });
}
// lo que no se puede deshacer pide un segundo toque
function twice(b, txt) { if (b.dataset.sure) return true; b.dataset.sure = 1; const old = b.textContent; b.textContent = txt; setTimeout(() => { if (b.isConnected) { b.textContent = old; delete b.dataset.sure; } }, 3500); return false; }
onInput('dname', (el, i) => { T.days[i].title = el.value.trim(); save(); });
act('mv', (i, k, n) => { const s = T.days[i].stops, j = +k + +n; if (s[j]) { [s[k], s[j]] = [s[j], s[k]]; changed(); } });
act('rm', (i, k) => { const d = T.days[i]; remove(() => d.stops, +k, () => changed(), 'Parada quitada'); });
act('newday', () => { const l = T.days[T.days.length - 1].stops.at(-1); T.days.push({ title: 'Día ' + (T.days.length + 1), stops: l ? [{ n: l.n, lat: l.lat, lon: l.lon }] : [] }); seen = T.days.length - 1; save(); lines = {}; open('viaje'); });
act('delday', (i, b) => { if (!twice(b, 'Tocá de nuevo para borrarlo')) return; T.days.splice(+i, 1); seen = null; save(); lines = {}; open('viaje'); });
on('addstop', ({ day, stop }) => { T.days[day].stops.push(stop); save(); delete lines[day]; toast(`Sumado al día ${day + 1}`); });

/* ---------- gastos ---------- */
const CUR = ['ISK', 'EUR', 'USD', 'ARS'];
// Nico va primero porque los gastos guardan la posición de quien pagó
const GROUP = ['Nico', 'Salva', 'Fredo', 'Padilla', 'Cilley'];
{ // solo se completan los "Persona N" que no figuran en ningún gasto: los nombres puestos a mano y los dueños no cambian
  const p = store.get('people', null), ex = store.get('expenses', []);
  if (p && p.some(n => /^Persona \d$/.test(n))) {
    const paid = i => ex.some(e => e.payer === i || (e.split && e.split.length < p.length && e.split.includes(i))), left = GROUP.filter(n => !p.includes(n));
    store.set('people', p.map((n, i) => /^Persona \d$/.test(n) && !paid(i) && left.length ? left.splice(left.includes(GROUP[i]) ? left.indexOf(GROUP[i]) : 0, 1)[0] : n));
  }
}
export const people = () => store.get('people', GROUP);
const rates = () => store.get('rates', { ISK: 1, EUR: 145, USD: 125, ARS: 0.1 });
const nf = v => Math.round(v).toLocaleString('es');
// los pagos entre ustedes (`pay`) saldan deudas pero no son un gasto: no suman al total
function balance() {
  const P = people(), R = rates(), ex = store.get('expenses', []), bal = P.map(() => 0); let total = 0;
  for (const e of ex) { const v = e.amt * (R[e.cur] || 1), sp = e.split && e.split.length ? e.split : P.map((_, i) => i); if (!e.pay) total += v; bal[e.payer] = (bal[e.payer] || 0) + v; for (const i of sp) bal[i] = (bal[i] || 0) - v / sp.length; }
  const deb = bal.map((v, i) => ({ i, v })).filter(x => x.v < -1).sort((a, b) => a.v - b.v), cre = bal.map((v, i) => ({ i, v })).filter(x => x.v > 1).sort((a, b) => b.v - a.v), pay = [];
  for (let a = 0, b = 0; a < deb.length && b < cre.length;) { const m = Math.min(-deb[a].v, cre[b].v); pay.push({ from: deb[a].i, to: cre[b].i, v: m }); deb[a].v += m; cre[b].v -= m; if (deb[a].v > -1) a++; if (cre[b].v < 1) b++; }
  return { ex, total, pay, P, R };
}
// el formulario: null si está cerrado, 'new' para uno nuevo o el id del gasto que se corrige. Se abre con el panel a lo alto y al cerrarlo todo vuelve a donde estaba
let form = null, was = { top: 0, snap: 'mid' };
function openForm(f) {
  if (!form) was = { top: $('#body').scrollTop, snap: document.documentElement.dataset.snap };
  form = f; setSnap(f ? 'full' : was.snap); render(true); if (!f) $('#body').scrollTop = was.top;
}
const tick = (type, name, i, n, on) => `<label class="tick"><input type="${type}" name="${name}" value="${i}" ${on ? 'checked' : ''}><span>${esc(n)}</span></label>`;
function xform(P, e) {
  const cur = e?.cur || store.get('lastcur', 'ISK'), payer = e?.payer ?? store.get('lastpayer', 0), all = !e?.split?.length;
  return `<form class="xf" data-submit="expense"><div class="amt"><input name="amt" inputmode="decimal" placeholder="Monto" aria-label="Monto" autocomplete="off" value="${e ? String(e.amt).replace('.', ',') : ''}"><select name="cur" aria-label="Moneda">${CUR.map(c => `<option ${c === cur ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
      <input name="desc" placeholder="Qué fue" aria-label="Qué fue" autocomplete="off" value="${esc(e?.desc || '')}">
      <fieldset class="who"><legend>Pagó</legend>${P.map((n, i) => tick('radio', 'payer', i, n, i === payer)).join('')}</fieldset>
      <fieldset aria-label="Se divide entre"><legend class="pick">Se divide entre<span class="all"><button type="button" data-act="xall:1">Todos</button><button type="button" data-act="xall:">Ninguno</button></span></legend>${P.map((n, i) => tick('checkbox', 'split', i, n, all || e.split.includes(i))).join('')}</fieldset>
      <button class="btn main">${e ? 'Guardar cambios' : 'Guardar gasto'}</button>${form ? '<button type="button" class="btn alt main" data-act="xclose">Cancelar</button>' : ''}</form>`;
}
function gastos() {
  const { ex, total, pay, P, R } = balance(), eur = v => nf(v / (R.EUR || 145)), on = ex.find(x => String(x.id) === form);
  const row = e => `<li class="two"><button data-act="xedit:${e.id}"><span><b>${esc(e.desc || 'Gasto')}</b><small>${e.pay ? '' : `Pagó ${esc(P[e.payer] || '?')}, ${e.split && e.split.length < P.length ? 'entre ' + e.split.map(i => esc(P[i])).join(', ') : 'entre todos'}${e.date ? ', ' : ''}`}${esc(e.date || '')}</small></span><em>${esc(e.amt.toLocaleString('es'))} ${esc(e.cur)}</em></button><button class="ic" data-act="xdel:${e.id}" aria-label="Borrar ${esc(e.desc || 'gasto')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>`;
  return `${form || !ex.length ? xform(P, on) : '<button class="btn main" data-act="xnew">Agregar gasto</button>'}<p class="note">Se guardan solo en este teléfono: que los cargue una sola persona.</p>
    ${ex.length ? `<h3>Total: ${nf(total)} ISK, unos ${eur(total)} €</h3>${pay.length ? `<ul class="plain debts">${pay.map(t => `<li><span>${esc(P[t.from])} le debe a ${esc(P[t.to])}<b>${nf(t.v)} ISK</b></span><button class="btn alt" data-act="xpaid:${t.from}:${t.to}" aria-label="Ya pagó: ${esc(P[t.from])} a ${esc(P[t.to])}">Ya pagó</button></li>`).join('')}</ul>` : '<p>Están todos a mano.</p>'}<button class="btn alt" data-act="xcopy">Copiar resumen</button>
    <h3>Gastos cargados</h3><p class="note">Tocá uno para corregirlo.</p><ul class="list">${ex.slice().reverse().map(row).join('')}</ul>` : '<p class="note">Cargá el primero y la app calcula quién le debe a quién.</p>'}
    <details><summary>Nombres y tipo de cambio</summary>${P.map((n, i) => `<label class="fld side">Persona ${i + 1}<input value="${esc(n)}" data-change="person:${i}"></label>`).join('')}${CUR.slice(1).map(c => `<label class="fld side">1 ${c} en ISK<input type="number" step="any" inputmode="decimal" value="${R[c]}" data-change="rate:${c}"></label>`).join('')}</details>`;
}
act('xnew', () => { openForm('new'); $('.xf').elements.amt.focus({ preventScroll: true }); });
act('xedit', id => openForm(id));
act('xclose', () => openForm(null));
act('xall', on => $$('.xf input[name=split]').forEach(x => x.checked = !!on));
const stamp = () => new Date().toLocaleDateString('es', { day: 'numeric', month: 'numeric' });
onInput('expense', f => {
  const amt = parseFloat(f.elements.amt.value.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')), split = $$('input[name=split]:checked', f).map(x => +x.value);
  if (!(amt > 0)) return toast('Poné un monto'); if (!split.length) return toast('Elegí entre quiénes se divide');
  const ex = expenses(), k = ex.findIndex(x => String(x.id) === form), v = { desc: f.elements.desc.value.trim(), amt, cur: f.elements.cur.value, payer: +f.elements.payer.value, split };
  if (k < 0) ex.push({ id: Date.now(), ...v, date: stamp() }); else ex[k] = { ...ex[k], ...v };
  if (!store.set('expenses', ex)) return toast('No se pudo guardar: el teléfono no tiene espacio');
  if (k < 0) { store.set('lastcur', v.cur); store.set('lastpayer', v.payer); }
  if (form) openForm(null); else render(true); toast(k < 0 ? 'Gasto guardado' : 'Cambios guardados');
});
act('xpaid', (a, b) => {
  const { pay, P, ex } = balance(), t = pay.find(x => x.from === +a && x.to === +b); if (!t) return;
  putExp([...ex, { id: Date.now(), desc: `Pago de ${P[a]} a ${P[b]}`, amt: Math.round(t.v), cur: 'ISK', payer: +a, split: [+b], pay: 1, date: stamp() }]); toast('Pago anotado en los gastos cargados');
});
const expenses = () => store.get('expenses', []), putExp = l => { store.set('expenses', l); if (current().name === 'viaje') redo(); };
act('xdel', id => { if (id === form) openForm(null); remove(expenses, expenses().findIndex(x => String(x.id) === id), putExp, 'Gasto borrado'); });
act('xcopy', () => { const { ex, pay, P, R } = balance(); copy(['Gastos Islandia', ...ex.map(e => `${e.date || ''} ${e.desc || 'Gasto'}: ${e.amt} ${e.cur} (pagó ${P[e.payer]})`), '', ...pay.map(t => `${P[t.from]} le debe a ${P[t.to]}: ${Math.round(t.v)} ISK (${Math.round(t.v / (R.EUR || 145))} EUR)`)].join('\n'), 'Resumen copiado'); });
onInput('person', (el, i) => { const p = people(); p[i] = el.value.trim() || 'Persona ' + (+i + 1); store.set('people', p); });
onInput('rate', (el, c) => { const r = rates(); if (+el.value > 0) { r[c] = +el.value; store.set('rates', r); } });

/* ---------- listas ---------- */
const todos = () => store.get('todo', ISL.checklist.map(t => ({ t, ok: false })));
function listas() {
  const ok = store.get('campOk', {}), td = todos();
  return `<h3>Pendientes</h3><ul class="checks">${td.map((x, i) => `<li><label><input type="checkbox" data-change="todo:${i}" ${x.ok ? 'checked' : ''}><span>${esc(x.t)}</span></label><button class="ic" data-act="tdel:${i}" aria-label="Quitar ${esc(x.t)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>`).join('')}</ul>
    <form class="inline" data-submit="tnew"><input name="t" placeholder="Agregar pendiente" aria-label="Agregar pendiente" autocomplete="off"><button class="btn">Agregar</button></form>
    <h3>Campings confirmados: ${ISL.campings.filter(c => ok[c.id]).length} de ${ISL.campings.length}</h3><p class="note">Muchos cierran en invierno. Marcá cada uno cuando sepas que abre.</p><button class="btn alt" data-act="campings">Ver los que abren en invierno</button>
    <ul class="checks">${ISL.campings.map(c => `<li><label><input type="checkbox" data-change="camp:${c.id}" ${ok[c.id] ? 'checked' : ''}><span>${esc(c.n)}<small>Noche ${c.d + 1}, ${esc(c.where)}${c.note ? '. ' + esc(c.note) : ''}${c.bad ? '. ' + esc(c.bad) : ''}</small></span></label></li>`).join('')}</ul>
    <h3>Vuelos</h3><ul class="plain">${ISL.flights.map(f => `<li><span>${esc(f.d)}, ${esc(f.f)}<small>${esc(f.r)}</small></span></li>`).join('')}</ul>`;
}
onInput('todo', (el, i) => { const t = todos(); t[i].ok = el.checked; store.set('todo', t); });
onInput('camp', (el, id) => { const o = store.get('campOk', {}); o[id] = el.checked; store.set('campOk', o); el.blur(); render(); });
act('tdel', i => remove(todos, +i, t => { store.set('todo', t); if (current().name === 'viaje') redo(); }, 'Pendiente borrado'));
onInput('tnew', f => { const v = f.elements.t.value.trim(); if (!v) return; const t = todos(); t.push({ t: v, ok: false }); store.set('todo', t); redo();
  // lo agregado queda a la vista y el campo, listo para cargar otro
  const n = $('[data-submit=tnew]'), b = $('#body'); n.elements.t.focus({ preventScroll: true }); b.scrollTop += Math.max(0, n.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom + 16);
});

/* ---------- mapa sin señal ---------- */
// avance de la descarga en %, y null si no se está guardando
let dl = null;
export const mapPart = () => dl;
const mapBox = first => {
  const part = store.get('offpart', 0), saved = store.get('offline', 0);
  if (dl != null) return `<b>Guardando ${dl}%, podés seguir usando la app</b><progress max="100" value="${dl}" aria-label="Mapa guardado"></progress>`;
  if (part) return `<p><b>Quedó en ${part}%.</b> Lo que ya bajó no se vuelve a bajar.</p><button class="btn" data-act="offline">Seguir</button>`;
  return first ? '<b>Guardá el mapa antes de salir: en la ruta vas a quedarte sin señal</b><button class="btn" data-act="offline">Guardar ahora</button>'
    : `<p>${saved ? `Mapa de Islandia guardado ${ago(saved)}.` : 'Guardá el mapa de toda Islandia y los servicios en el teléfono. Hacelo con wifi antes de salir.'}</p><button class="btn ${saved ? 'alt' : ''}" data-act="offline">${saved ? 'Actualizar' : 'Guardar mapa (unos 35 MB)'}</button>`;
};
// arriba en Día, desde una semana antes y hasta que esté guardado. Sin señal no se puede hacer nada, así que no aparece
const mapCard = () => { const r = realDay(); return r == null || r < -7 || r >= T.days.length || dl == null && (store.get('offline', 0) && !store.get('offpart', 0) || navigator.onLine === false) ? '' : `<div class="say s1 keep">${mapBox(true)}</div>`; };
const drawMap = () => { const e = $('#offl'); if (e) e.innerHTML = tab === 'dia' ? mapCard() : mapBox(); emit('chips'); };
act('mapa', () => { tab = 'ajustes'; open('viaje', {}, { to: 'mid' }); });
act('offline', async () => {
  if (dl != null) return; const had = store.get('offpart', 0), saved = store.get('offline', 0); dl = had; drawMap();
  try {
    loadServices(!live.services);
    // el avance se anota mientras baja, por si se cierra la app. Al seguir, lo ya guardado se repasa rápido y no cuenta como retroceso
    await M.downloadOffline((_, good) => { const n = Math.floor(good * 100); if (n <= dl) return; dl = n; if (!saved) store.set('offpart', n); drawMap(); });
    store.set('offline', Date.now()); store.del('offpart'); toast('Mapa guardado en el teléfono');
  } catch (e) {
    const n = e.part == null ? had : Math.floor(e.part * 100); if (n) store.set('offpart', n); else store.del('offpart');
    toast(n ? `El mapa quedó en ${n}%. Con wifi, seguí desde ahí` : 'No se pudo guardar el mapa. Probá de nuevo con wifi');
  }
  dl = null; drawMap();
});

/* ---------- ajustes ---------- */
const IS = 1; // fuente oficial islandesa
const SRC = [
  ['Estado de rutas y avisos', 'Vegagerðin', 'https://umferdin.is/en', IS, 'En vivo; si falla, una copia que puede atrasar horas', () => live.roadsT],
  ['Cámaras de ruta', 'Vegagerðin', 'https://umferdin.is/en', IS, 'La foto llega directo; la lista, en la copia'],
  ['Pronóstico de cada lugar, por hora y por día', 'Veðurstofa Íslands (Veður)', 'https://en.vedur.is/', IS, 'Pregunta a Veður cada vez; si falla, una copia que puede atrasar horas', () => live.gridChecked || live.grid?.t],
  ['Mapa del clima, primeros dos días y medio', 'HARMONIE de 2 km, del servicio danés DMI, por Open-Meteo', 'https://open-meteo.com/en/docs/dmi-api', 0, 'Directo, corrida nueva cada 3 horas'],
  ['Mapa del clima, días siguientes', 'ECMWF de 9 km, por Open-Meteo', 'https://open-meteo.com/en/docs/ecmwf-api', 0, 'Directo, corrida nueva cada 6 horas'],
  ['Viento y temperatura medidos', 'Veður, cada 10 minutos', 'https://en.vedur.is/', IS, 'Directo'],
  ['Temperatura del asfalto', 'Vegagerðin', 'https://umferdin.is/en', IS, 'En vivo; si falla, copia', () => live.roadsT],
  ['Alertas de clima', 'Veður', 'https://en.vedur.is/alerts', IS, 'Directo'],
  ['Ráfagas previstas', 'DMI y ECMWF, por Open-Meteo (Veður no las publica)', 'https://open-meteo.com/', 0, 'Directo'],
  ['Auroras: Kp, óvalo y viento solar', 'NOAA, Estados Unidos. Las nubes, del mapa del clima', 'https://www.swpc.noaa.gov/products/aurora-30-minute-forecast', 0, 'Directo'],
  ['Precios de nafta y diésel', 'Gasvaktin, desde las petroleras islandesas', 'https://gasvaktin.is/', 0, 'Directo', () => live.gasT],
  ['Campings de invierno', 'Revisados a mano, con link en cada uno', '', 0, `Revisión del ${ISL.CAMPS_CHECKED.split('-').reverse().join('/')}`],
  ['Camping abierto o cerrado hoy', 'Parka', 'https://parka.is/camping/', 0, 'Copia automática', () => live.camps?.t],
  ['Precios de parking', 'icelandtours.is y reykjavik.is', '', 0, 'A mano, fines de 2026'],
  ['Baños, súper, piletas y salud', 'OpenStreetMap', 'https://www.openstreetmap.org/', 0, 'Guardado en el teléfono'],
  ['Buscador: nombres de lugares', 'Landmælingar Íslands (IS 50V, CC BY 4.0)', 'https://www.natt.is/is/midlun/opin-gogn', IS, 'Guardado en el teléfono'],
  ['Buscador: calles y granjas', 'Staðfangaskrá, el registro de direcciones', 'https://opingogn.is/dataset/stadfangaskra', IS, 'Guardado en el teléfono'],
  ['Buscador: atracciones y comercios', 'OpenStreetMap y Overture Maps', 'https://overturemaps.org/', 0, 'Guardado en el teléfono'],
  ['Mapa y recorridos', 'OpenFreeMap y OSRM, con datos de OpenStreetMap', 'https://openfreemap.org/', 0, 'Directo'],
  ['Relieve del mapa', 'Terrain Tiles, en AWS', 'https://registry.opendata.aws/terrain-tiles/', 0, 'Guardado en el teléfono'],
  ['Amanecer y atardecer', 'Cálculo de la app', '', 0, 'Fórmula de NOAA']
];
const fuentes = () => `<ul class="plain src">${SRC.map(([w, who, url, is, how, t]) => `<li><span><b>${w}</b><small>${url ? `<a href="${url}" target="_blank" rel="noopener">${who}</a>` : who}${is ? ' <i>Oficial</i>' : ''}</small></span><small>${how}${t?.() ? `<br>${ago(t())}` : ''}</small></li>`).join('')}</ul>`;
view('fuentes', { title: 'De dónde sale cada dato', snap: 'full', html: () => fuentes() + '<button class="btn alt" data-act="reload">Actualizar todo</button>' });
act('fuentes', () => open('fuentes'));
function ajustes() {
  const S = Object.entries(sources).sort();
  return `<h3>Usar sin señal</h3><div id="offl">${mapBox()}</div>
    <h3>Itinerario</h3><label class="fld side">Primer día<input type="date" value="${esc(T.start || '')}" data-change="start"></label>
    <details><summary>Copiar o pegar el itinerario</summary><textarea id="json" rows="6" aria-label="Itinerario en texto">${esc(JSON.stringify(T))}</textarea><div class="row wrap"><button class="btn alt" data-act="jcopy">Copiar</button><button class="btn alt" data-act="jload">Cargar este texto</button><button class="btn alt danger" data-act="jreset">Volver al original</button></div></details>
    <h3>Unidad del viento</h3>${seg('unit', [['kmh', 'km/h'], ['ms', 'm/s, como los carteles']], unit())}
    <h3>De dónde sale cada dato</h3>${fuentes()}<details><summary>Estado de cada conexión</summary><ul class="plain">${S.map(([n, s]) => `<li><span>${esc(n)}</span><b class="${s.ok ? '' : 'ko'}">${s.ok ? ago(s.t) : esc(s.msg)}</b></li>`).join('') || '<li>Todavía no se pidió nada.</li>'}</ul></details><button class="btn alt" data-act="reload">Actualizar todo</button>`;
}
onInput('start', el => { T.start = el.value; seen = null; save(); drawTrip(false); });
act('jcopy', () => copy($('#json').value, 'Itinerario copiado'));
act('jload', () => { try { const t = JSON.parse($('#json').value); if (!t.days.length || !t.days.every(d => Array.isArray(d.stops) && d.stops.every(s => inIceland(s)))) throw 0; T = { v: ISL.TRIP_VERSION, ...t }; seen = null; lines = {}; save(); toast('Itinerario cargado'); drawTrip(true); } catch { toast('Ese texto no es un itinerario válido'); } });
act('jreset', b => { if (!twice(b, 'Tocá de nuevo: se pierden tus cambios')) return; T = structuredClone(ISL.sampleTrip); seen = null; lines = {}; save(); drawTrip(true); render(true); toast('Itinerario original cargado'); });
on('sources', () => { if (current().name === 'viaje' && tab === 'ajustes' && dl == null && !$('details[open]', $('#body'))) render(); });
