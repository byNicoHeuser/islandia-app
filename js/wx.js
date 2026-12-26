// Clima: elegir lugar, día y hora una sola vez, y verlo igual en el mapa y en el panel.
import { $, $$, esc, on, emit, km, fmtKm, hUTC, hm, isoDay, dayLabel, ago, setUnit, unit, U, spd, windLvl, meanLvl, WIND_TXT, dirTxt, sunTimes, DIAS, pad2, sources } from './core.js';
import { live, nearest, stationFor, pointForecast, placeGusts, tonight, hourIdx, ALERT } from './feeds.js';
import { frame, forget, fresh, asked, valueAt, runs, MODEL } from './grid.js';
import { flow, still } from './flow.js';
import * as M from './map.js';
import { here, view, act, onInput, open, render, pauseRender, aim, markAt, current, relayer, seg, lv, lvm, wxIcon, arrow } from './ui.js';
import { trip, dayStops } from './trip.js';
import { warnHtml, alertColor, dayMark, drawAreas, spotLine, AREAS } from './alerts.js';
export { warnHtml };

const body = $('#body'), HOUR = 3600e3, DAY = 864e5, nowHour = () => Math.floor(Date.now() / HOUR) * HOUR;
// una sola marca de tiempo para todo: la tabla, los días, el encabezado y el mapa
let mode = 'wind', at = nowHour(), playing = null, spot = null, picked = null;
const settle = () => { if (at < nowHour()) at = nowHour(); }; // si la hora elegida ya pasó, se corre a ahora
const today = t => isoDay(t) === isoDay();
export const timeNow = () => { settle(); return at; }, setTime = t => { at = Math.max(Math.floor(t / HOUR) * HOUR, nowHour()); };
export function setDay(d) { if (!live.grid || d < isoDay() || Date.parse(d + 'T12:00:00Z') > live.grid.times.at(-1)) return false; at = d === isoDay() ? nowHour() : Date.parse(d + 'T12:00:00Z'); return true; }
const dayName = d => d === isoDay() ? 'Hoy' : d === isoDay(Date.now() + DAY) ? 'Mañana' : DIAS[new Date(d).getUTCDay()] + ' ' + new Date(d).getUTCDate();
const dayLong = d => { const s = new Date(d).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }); return s[0].toUpperCase() + s.slice(1); };
const deg = v => v == null || !isFinite(v) ? '' : Math.round(v) + '°';
const mm = v => v < 10 ? v.toFixed(1).replace('.', ',') : Math.round(v);

/* ---------- piezas del pronóstico, compartidas por Clima, un lugar y los campings ---------- */
export const stationLine = ({ x, d }) => `<div class="meas"><span>Medido en <b>${esc(x.n)}</b>, a ${fmtKm(d)}<small>${ago(x.time)}</small></span><span>${x.t == null ? '' : `<b>${Math.round(x.t)}°</b>`} ráfagas ${lv(x.fg ?? x.f)} ${U()}${x.road == null ? '' : `<small>Asfalto ${Math.round(x.road)}°${x.road <= 0 ? ', puede haber hielo' : ''}</small>`}</span></div>`;
const gustsOf = (G, day) => G ? [...G].filter(([t, v]) => v != null && t >= nowHour() && isoDay(t) === day) : [], top = l => l.length ? l.reduce((a, b) => b[1] > a[1] ? b : a) : null;
const gustTag = (G, g, lvl = windLvl(g?.[1])) => g ? `<b class="g g${lvl}">ráf ${spd(g[1])}</b>` : G === undefined ? '<b class="g gx">ráf …</b>' : '';
// días compactos de Clima: la peor ráfaga, con el color del peor de los dos niveles, el de la ráfaga o el del viento medio
const tri = (p, k) => { const a = dayMark(p, k); return a ? [`<i class="tri al${a.color}"></i>`, `, alerta ${ALERT[a.color]}`] : ['', '']; };
const dayChips = (l, f, G, p) => `<div class="strip dstrip dchips" role="group" aria-label="Día" data-aim>${[...new Set(l.map(x => isoDay(x.t)))].map(k => {
  const d = f?.days.find(x => x.day === k), g = top(gustsOf(G, k)), lvl = Math.max(windLvl(g?.[1]), meanLvl(d?.f)), [mark, says] = tri(p, k);
  return `<button data-act="wxday:${k}" aria-pressed="${k === isoDay(at)}" aria-label="${esc(dayLong(k))}${d ? `: ${esc(d.w)}, viento hasta ${spd(d.f)}` : ''}${g ? `, ráfagas de ${spd(g[1])}` : ''} ${U()}${says}"><b>${dayName(k)}</b><span>${mark}${gustTag(G, g, lvl) || (d ? `<b class="g g${meanLvl(d.f)}">medio ${spd(d.f)}</b>` : '')}</span></button>`;
}).join('')}</div>`;
const strip = (f, G, p) => `<div class="strip dstrip" role="group" aria-label="Día del pronóstico" data-aim>${f.days.map(d => { const g = top(gustsOf(G, d.day)), [mark, says] = tri(p, d.day); return `<button class="dcard w${Math.max(windLvl(g?.[1]), meanLvl(d.f))}" data-act="wxday:${d.day}" aria-pressed="${d.day === isoDay(at)}" aria-label="${esc(dayLong(d.day))}: ${esc(d.w)}, de ${deg(d.min)} a ${deg(d.max)}, viento hasta ${spd(d.f)}${g ? `, ráfagas de ${spd(g[1])}` : ''} ${U()}${says}"><b>${dayName(d.day)}${mark}</b><span>${wxIcon(d.k)}<i>${deg(d.max)}<small>${deg(d.min)}</small></i></span><span>${lvm(d.f)}${gustTag(G, g)}</span></button>`; }).join('')}</div>`;
// La tabla por hora es la línea de tiempo: todos los días seguidos, una columna por dato. Sin pronóstico de Veður quedan las horas del modelo
const axis = f => f ? f.days.flatMap(d => d.steps) : modelHours().map(t => ({ t }));
function modelHours() { const l = []; for (const r of runs) for (const t of r.times) if (t >= nowHour() && t > (l.at(-1) || 0)) l.push(t); return l.length ? l : Array.from({ length: 48 }, (_, i) => nowHour() + i * HOUR); }
const closest = (l, t, of = x => x.t) => l.reduce((a, b) => Math.abs(of(b) - t) < Math.abs(of(a) - t) ? b : a);
function table(l, G, p) {
  const sel = closest(l, at), days = new Map(); for (const x of l) { const k = isoDay(x.t); days.set(k, [...days.get(k) || [], x]); }
  const cell = (x, dark) => { const g = G?.get(x.t), al = alertColor(p, x.t); return `<button class="${dark ? 'n' : ''}"${al ? ` style="--al:${al}"` : ''} data-act="wxhour:${x.t}" data-t="${x.t}" aria-pressed="${x === sel}" aria-label="${hUTC(x.t)}${x.w ? `, ${esc(x.w)}, ${deg(x.c)}, viento ${spd(x.f)} ${U()}${dirTxt(x.d) ? ' del ' + dirTxt(x.d) : ''}` : ''}${g != null ? `, ráfagas ${spd(g)}` : ''}${x.r ? `, ${mm(x.r)} milímetros` : ''}"><small>${pad2(new Date(x.t).getUTCHours())}</small>${x.k ? wxIcon(x.k, dark) : '<i></i>'}<b>${deg(x.c)}</b>${x.f == null ? '<i></i>' : `<b class="g g${meanLvl(x.f)}">${spd(x.f)}${x.d == null ? '' : arrow(x.d)}</b>`}${g != null ? lv(g) : `<i>${G === undefined ? '…' : ''}</i>`}<small class="mm">${x.r ? mm(x.r) : ''}</small></button>`; };
  return `<div class="strip hours" role="group" aria-label="Hora del pronóstico${current().name === 'clima' ? ' y del mapa' : ''}" data-aim><div class="lab" aria-hidden="true"><i></i><i></i><span>Hora</span><i></i><span>°C</span><span>Viento</span><span>Ráfaga</span><span>mm</span></div>${[...days].map(([k, h]) => {
    const s = sunTimes(k, p.lat, p.lon), t0 = Date.parse(k + 'T00:00:00Z'), gap = h.length > 1 ? (h[1].t - h[0].t) / HOUR : 1, n = dayName(k), d = new Date(k);
    return `<div class="dg" role="group" aria-label="${esc(dayLong(k))}"><b class="dn" aria-hidden="true">${n}${/ /.test(n) ? '' : `, ${DIAS[d.getUTCDay()]} ${d.getUTCDate()}`}${gap > 1 ? `<small>, cada ${gap} h</small>` : ''}</b><div>${h.map(x => cell(x, !!s && ((x.t - t0) / HOUR < s.rise || (x.t - t0) / HOUR > s.set))).join('')}</div></div>`; }).join('')}</div>`;
}
const noFc = () => live.grid ? '<p class="note">Veður no tiene una estación con pronóstico a menos de 40 km, o la copia guardada ya venció.</p>' : live.gridTried ? '<p class="note old">No se pudo bajar el pronóstico de Veður.</p><button class="btn alt" data-act="fcretry">Probar de nuevo</button>' : '<p class="note">Bajando pronóstico…</p>';
act('fcretry', () => { live.gridTried = false; render(); emit('refresh'); });
let seen = null; // el pronóstico que está en el panel, para cambiar de hora o de día sin rehacerlo todo
// días, tabla y resumen de un lugar. `night: false`, para la pantalla que ya muestra la noche en otro lado
export function forecast(p, { night = true } = {}) {
  settle(); const f = pointForecast(p); seen = null; if (!f) return noFc();
  const G = placeGusts(p), l = axis(f); if (at > l.at(-1).t + 6 * HOUR) at = nowHour(); // esa hora no está en este pronóstico
  seen = { p, f, G, night }; return `${strip(f, G, p)}${table(l, G, p)}<div id="wxday">${daySum(seen)}</div>`;
}
// lo que cayó en el día, separado: el aguanieve cuenta mitad y mitad
function fallTxt(f, d) {
  const l = f.steps.filter(x => x.r && isoDay(x.t - 1) === d.day), all = l.reduce((s, x) => s + x.r, 0), snow = all ? l.reduce((s, x) => s + x.r * (x.k === 'snow' ? 1 : x.k === 'sleet' ? .5 : 0), 0) / all * d.mm : 0;
  const a = [['nieve', snow], ['lluvia', d.mm - snow]].filter(x => x[1] >= .1).map(([n, v]) => `${n} ${mm(v)} mm`).join(', '); return a && a[0].toUpperCase() + a.slice(1);
}
// horas seguidas en el nivel más alto del día, hasta dos tramos: para saber cuándo conviene moverse
function spans(steps, G, lvl) {
  const L = steps.map(x => Math.max(meanLvl(x.f), windLvl(G?.get(x.t)))), out = []; if (!lvl || L.length < 3 || L.every(x => x === lvl)) return '';
  L.forEach((x, i) => { if (x === lvl) if (i && L[i - 1] === lvl) out.at(-1)[1] = i; else out.push([i, i]); });
  const two = out.length > 2 ? out.slice().sort((a, b) => b[1] - b[0] - a[1] + a[0]).slice(0, 2).sort((a, b) => a[0] - b[0]) : out, h = i => new Date(steps[i].t).getUTCHours();
  const t = two.map(([a, z]) => a === z ? `a las ${h(a)}` : `de ${h(a)} a ${h(z)}`).join(' y '); return t && ` ${out.length > 2 ? 'Sobre todo ' + t : t[0].toUpperCase() + t.slice(1)}.`;
}
function daySum({ p, f, G, night }) {
  const day = isoDay(closest(axis(f), at).t), d = f.days.find(x => x.day === day), now = today(at), sun = sunTimes(day, p.lat, p.lon), peak = d.steps.reduce((a, b) => b.f > a.f ? b : a), g = top(gustsOf(G, day)), lvl = Math.max(meanLvl(d.f), windLvl(g?.[1])), s = now && nearest(live.stations, p, M.isNow), fall = fallTxt(f, d);
  return `<h3>${now ? 'Hoy' : dayLong(day)}</h3>
    <div class="now">${wxIcon(now ? f.now.k : d.k)}<b class="big">${deg(now ? f.now.c : d.max)}</b><span><b>${esc(now ? f.now.w : d.w)}</b><small>${now ? 'Previsto para ahora' : `Mínima ${deg(d.min)}`}${fall ? `. ${fall}${now ? ' de acá a la medianoche' : ''}` : ''}</small></span></div>
    <p class="say s${lvl}"><b>${WIND_TXT[lvl]}.</b>${spans(d.steps, G, lvl)} Hasta ${spd(d.f)} ${U()} a las ${hUTC(peak.t)}${g ? `, con ráfagas de ${spd(g[1])} a las ${hUTC(g[0])}` : ''}.${sun ? ` Luz de ${hm(sun.rise)} a ${hm(sun.set)}.` : ''}</p>
    ${s && s.d < 40 ? stationLine(s) : ''}${night ? nightHtml(p, now ? undefined : day) : ''}
    <p class="note">Viento en ${U()}. Pronóstico de Veður para ${esc(f.n)}, a ${fmtKm(f.km)}${Math.abs(f.up ?? 0) > 150 ? `, ${Math.round(Math.abs(f.up) / 10) * 10} m más ${f.up > 0 ? 'arriba' : 'abajo'} que este lugar` : f.up == null && f.e > 300 ? ` y a ${f.e} m de altura` : ''}, calculado ${ago(live.grid.run)}.${Date.parse(day) - Date.now() > 2 * DAY ? ' Tan lejos da un dato cada 3 o 6 horas y puede cambiar bastante.' : ''} ${G === undefined ? 'Bajando las ráfagas de Open-Meteo…' : G ? `Ráfagas de Open-Meteo${Date.parse(day) - Date.now() > 1.5 * DAY ? ', del modelo europeo, el mismo que muestra Windy. Tan lejos suele quedarse corto con el viento más fuerte.' : ', modelo de 2 km. Nunca menos de 1,3 veces el viento medio de Veður.'}` : 'No se pudieron bajar las ráfagas de Open-Meteo.'}</p>`;
}
// "Esta noche": lo que hace falta saber para dormir en la van y salir a la mañana. `day`, para la noche de otro día
export function nightHtml(p, day) {
  const n = tonight(p, day); if (!n) return '';
  const lvl = Math.max(meanLvl(n.wind.v), windLvl(n.gust?.v)), span = r => `de ${new Date(r[0]).getUTCHours()} a ${new Date(r[1]).getUTCHours()}`, cm = Math.round(n.snow);
  const fall = [n.snow >= .1 ? n.snow < 1 ? 'Algo de nieve, menos de 1 cm' : `Nieve: unos ${cm} cm, ${span(n.snows)}` : '', n.rain >= .1 ? `Lluvia: ${mm(n.rain)} mm${n.snow >= .1 ? '' : ', ' + span(n.wets)}` : ''].filter(Boolean).join('. ') || 'Sin nieve ni lluvia';
  return `<div class="say s${Math.max(lvl, n.snow >= 10 ? 1 : 0)} night"><small>${n.on ? 'Lo que queda de la noche, hasta las 9' : `${day && day !== isoDay() ? 'Esa noche' : 'Esta noche'}, de 18 a 9`}</small><b>${fall}.</b> Mínima ${deg(n.min)}. Viento hasta ${spd(n.wind.v)} ${U()}${n.gust ? `, ráfagas de ${spd(n.gust.v)} a las ${new Date(n.gust.t).getUTCHours()}` : ''}.${n.snow >= 10 ? ' Puede tapar la salida: dejá la pala a mano.' : ''}${n.snow >= 1 ? '<small>1 mm de agua es cerca de 1 cm de nieve.</small>' : ''}</div>`;
}

/* ---------- la hora: tocar una columna, deslizar la tabla o tocar un día ---------- */
const label = t => `${dayLabel(t)} ${hUTC(t)}`, hours = () => $('.hours', body), cols = x => $$('[data-t]', x);
function light(t) { // marca la hora en el encabezado, los días y la tabla
  const w = $('#when'), x = hours(); if (w && mode !== 'obs') w.textContent = label(t);
  if (x) { const c = closest(cols(x), t, e => e.dataset.t); for (const e of $$('[data-t][aria-pressed=true]', x)) if (e !== c) e.setAttribute('aria-pressed', false); c.setAttribute('aria-pressed', true); }
  for (const e of $$('.dstrip [data-act]', body)) e.setAttribute('aria-pressed', e.dataset.act === 'wxday:' + isoDay(t));
}
function choose(t) {
  const d = isoDay(at); at = Math.max(+t, nowHour()); light(at); aim('.hours', true); endSlide();
  if (isoDay(at) !== d) { aim('.dstrip', true); const e = $('#wxday'); if (e && seen) e.innerHTML = daySum(seen); }
  return current().name === 'clima' ? drawField() : null;
}
act('wxhour', t => { stop(); choose(t); });
act('wxday', d => { stop(); const l = cols(hours() || body).map(e => +e.dataset.t).filter(t => isoDay(t) === d); if (l.length) choose(d === isoDay() ? l[0] : closest(l, Date.parse(d + 'T12:00:00Z'), t => t)); });
// Deslizar la tabla elige la hora que queda en la marca. Solo vale lo que mueve la persona: lo que corre la app no es una elección.
// Mientras tanto el panel no se rehace (cortaría el movimiento); lo que haya llegado se dibuja al frenar
let slide = null, rest = 0;
const inHours = e => e.target.closest?.('.hours'), colAt = x => { const m = markAt(x); return closest(cols(x), m, e => e.offsetLeft); };
function endSlide() { slide = null; clearTimeout(rest); pauseRender(false); }
function land() { clearTimeout(rest); rest = setTimeout(() => { const s = slide; if (s?.moved && s.x.isConnected) choose(colAt(s.x).dataset.t); else endSlide(); }, 120); }
function grab(x, down) { stop(); clearTimeout(rest); slide = { x, down, moved: !!slide?.moved }; pauseRender(true); }
body.addEventListener('touchstart', e => { const x = inHours(e); if (x) grab(x, true); }, { passive: true });
for (const n of ['touchend', 'touchcancel']) body.addEventListener(n, e => { if (slide && !e.touches.length) { slide.down = false; land(); } }, { passive: true });
body.addEventListener('wheel', e => { const x = inHours(e); if (x && (e.deltaX || e.shiftKey)) { grab(x, false); land(); } }, { passive: true });
body.addEventListener('scroll', e => { if (!slide || e.target !== slide.x) return; slide.moved = true; const t = +colAt(slide.x).dataset.t; if (t !== slide.t) light(slide.t = t); if (!slide.down) land(); }, { capture: true, passive: true });

/* ---------- mapa del clima ---------- */
// cada mapa es una hora de un modelo; `shown` es el que se ve y `state`, si el pedido está bajando o falló
let obsTemp = false, painted = 0; // de qué copia de Veður son los números dibujados
let shown = null, shownAt = 0, state = 'load', want = 0, soon = 0, late = false; // late: se ve uno guardado y todavía no se sabe si hay otro más nuevo
const val = (f, v) => f.mode === 'wind' ? Math.hypot(v[0], v[1]) : v[0];
const write = { wind: v => `${spd(v)}`, gust: v => `${spd(v)}`, temp: v => `${Math.round(v)}°`, rain: v => v < .05 ? '' : mm(v), sky: v => v < .5 ? 'despejado' : `${Math.round(v)}%` };
const from = v => (Math.atan2(-v[0], -v[1]) * 180 / Math.PI + 360) % 360; // de dónde viene
const uv = f => f.mode === 'wind' ? f.a : f.mode === 'gust' ? f.a.slice(1) : null;
// lo que prevé Veður en sus estaciones para esa hora: donde existe, manda sobre el modelo. No publica ráfagas
const VK = { wind: 'f', temp: 't', sky: 'c' };
const vAt = (p, i) => i < 0 ? null : mode === 'rain' ? p.p[i] == null ? null : p.p[i] + (p.s[i] || 0) : VK[mode] ? p[VK[mode]][i] : null;
const vedurNums = () => { const i = hourIdx(at); return (live.grid?.pts || []).map(p => ({ p, v: vAt(p, i) })).filter(x => x.v != null); };
const vedurHere = p => { const i = hourIdx(at), n = stationFor(p, x => vAt(x, i) != null); return n && n.d < 10 ? vAt(n.x, i) : null; };
// ¿el color que se ve es de esta capa y esta hora? Mientras baja el que corresponde, el anterior queda apagado
const matches = () => !!shown && shown.mode === mode && shownAt === at;
function drawPin() {
  if (!spot) return; if (mode === 'obs') return M.drawPin(null); // ahí se marca la estación, que el pin taparía
  const of = vedurHere(spot), v = of == null && matches() && valueAt(shown, spot), t = of != null ? write[mode](of) || '0' : v ? write[mode](val(shown, v)) || '0' : '';
  M.drawPin(spot.me && !t ? null : { ...spot, l: t && t + (mode === 'wind' || mode === 'gust' ? ' ' + U() : mode === 'rain' ? ' mm' : '') });
}
// De quién es cada número: la estación lleva el nombre del pueblo o de la parada del viaje que tiene al lado (6 km). `r`: desde qué zoom se lee el nombre.
// `o`: quién gana si no entran todos: los ocho lugares de referencia, las paradas de hoy, los pueblos, las otras paradas, las estaciones bajas y las de montaña
const MAIN = ['Reykjavík', 'Vík', 'Höfn', 'Egilsstaðir', 'Mývatn', 'Akureyri', 'Ísafjörður', 'Borgarnes'], short = n => n.split(' (')[0]; let tags = null;
function named() {
  const day = dayStops(), key = live.grid?.run + day.map(s => s.n).join(); if (tags?.key === key) return tags.l;
  const towns = M.TOWNS.map(p => { const n = short(p.n), top = MAIN.includes(n); return { p, n, r: top ? 0 : 1, o: top ? 0 : 2 }; }); if (!live.grid) return towns;
  const alone = []; // sin estación al lado va el nombre solo, para ubicarse
  const by = new Map(), near = (p, free) => { const x = nearest(live.grid.pts, p, x => !free || !by.has(x)); return x && x.d < 6 ? x.x : null; };
  for (const t of towns) { const x = near(t.p, true); if (x) by.set(x, { ...t, p: x }); else if (!t.r) alone.push({ ...t, only: 1 }); }
  for (const s of day) { const x = near(s); if (x) by.set(x, { n: s.n, r: 1, ...by.get(x), p: x, o: by.get(x)?.r === 0 ? 0 : 1 }); }
  for (const s of trip().days.flatMap(d => d.stops)) { const x = !s.via && near(s); if (x && !by.has(x)) by.set(x, { p: x, n: s.n, r: 1, o: 3 }); }
  tags = { key, l: [...live.grid.pts.map(p => by.get(p) || { p, n: p.n, r: 2, o: p.e > 400 ? 5 : 4 }), ...alone] }; return tags.l;
}
// Los números no esperan al color: los de Veður ya están en el teléfono. Del modelo salen solo donde Veður no publica (ráfagas) o si falta su pronóstico
function paintNums() {
  painted = live.grid?.t || 0; if (mode === 'obs') return M.drawNums([]);
  const arrows = still() && (mode === 'wind' || mode === 'gust'), i = hourIdx(at), own = vedurNums().length > 0;
  M.drawNums(!own && !matches() ? [] : named().flatMap(({ p, n, r, o, only }) => {
    const w = own || only ? null : valueAt(shown, p), v = only ? null : own ? vAt(p, i) : w && val(shown, w), l = v == null || mode === 'sky' && r > 1 ? '' : write[mode](v);
    return l || !r ? [{ lat: p.lat, lon: p.lon, l, n, r, o: o * 100 - (mode === 'rain' ? v : 0), f: v ?? 0, d: !arrows || !l ? null : own ? p.d[i] : from(mode === 'gust' ? w.slice(1) : w) }] : [];
  }));
}
function paint(f, t = shownAt) { shown = f; shownAt = t; state = 'ok'; M.paintField(f); M.dim(!matches()); flow(matches() ? uv(f) : null); paintNums(); drawPin(); }
function wipe() { shown = null; M.clearField(); flow(null); paintNums(); drawPin(); }
const status = () => {
  const own = vedurNums().length, off = navigator.onLine === false;
  if (state === 'fail') return mode === 'gust' ? off ? 'Sin señal: no hay ráfagas guardadas para esta hora' : 'No se pudieron bajar las ráfagas' : off ? own ? 'Sin señal: números de Veður guardados, sin color' : 'Sin señal: esta hora no quedó guardada' : own ? 'No se pudo bajar el color. Los números son de Veður' : 'No se pudo bajar este mapa';
  return state === 'load' ? own ? 'Bajando el color…' : mode === 'gust' ? 'Bajando las ráfagas…' : 'Bajando el mapa…' : shown && late ? 'Buscando un cálculo más nuevo…' : '';
};
function showStatus() { const e = $('#wxst'); if (e) e.textContent = status(); }
export async function drawField() {
  settle(); const k = ++want, m = mode, t = at; clearTimeout(soon); forget(); drawAreas(mode === 'obs' ? nowHour() : at); // lo que se bajaba para otra hora u otra capa ya no hace falta
  if (m === 'obs') { state = 'ok'; wipe(); return; }
  if (vedurNums().length) { paintNums(); if (spot && vedurHere(spot) != null) drawPin(); } // al instante; el resto espera un momento, por si el mapa ya está listo
  // otra capa no puede quedar pintada con la escala nueva; el color de otra hora sí queda, apagado, hasta que llegue el suyo
  const slow = setTimeout(() => { if (k !== want) return; state = 'load'; if (shown && shown.mode !== m) wipe(); else if (shown && !matches()) { M.dim(true); flow(null); } paintNums(); drawPin(); showStatus(); }, playing ? 700 : 120); // al reproducir se espera más: si no, el color parpadea en cada hora
  try {
    const f = await frame(m, t); if (k !== want || current().name !== 'clima') return;
    late = !asked && !fresh(f); paint(f, t); foot();
    // las horas que siguen, para que deslizar la tabla sea inmediato; recién después, el relieve
    if (!playing) soon = setTimeout(() => { if (k === want) next(m, t).then(M.relief); }, 300);
  } catch { if (k === want) { state = 'fail'; wipe(); foot(); } }
  finally { clearTimeout(slow); if (k === want) showStatus(); }
}
// la hora siguiente sale primero. Se piden de nuevo en cada cambio: `frame` no baja dos veces lo mismo
const ahead = t => { const x = hours(), l = x ? cols(x).map(e => +e.dataset.t).filter(y => y > t).slice(0, 2) : []; return l.length ? l : [t + HOUR, t + 2 * HOUR]; };
const next = (m, t) => Promise.allSettled(navigator.connection?.saveData ? [] : ahead(t).map((x, n) => frame(m, x, n + 1)));
// de dónde sale lo que se ve: una línea, y el resto al tocarla
const credit = () => {
  const own = vedurNums().length, c = matches(), old = c && Math.abs(shown.t - at) >= HOUR ? `, dato de las ${hUTC(shown.t)}` : ''; if (!own && !c) return '<summary>Sin mapa para esta hora</summary>';
  return `<summary><span>${own ? `Números: Veður, ${ago(live.grid.run)}. ` : ''}${c ? `${own ? 'Color' : 'Números y color'}: modelo de ${shown.m === 'dmi' ? 2 : 9} km, ${ago(shown.ref)}.` : ''} <u>Más</u></span></summary>
    <p class="note">${own ? `Los números son el pronóstico de Veður en sus estaciones, calculado ${ago(live.grid.run)}. ` : mode === 'gust' ? 'Veður no publica ráfagas previstas: los números y el color son del modelo. ' : ''}${c ? `Modelo ${MODEL[shown.m]}, calculado ${ago(shown.ref)}${old}. ` : ''}${own ? 'Al tocar un punto ves el valor de Veður si hay una estación a menos de 10 km; si no, el del modelo.' : ''}</p>`;
};
function foot() { const e = $('#wxcr'); if (e) e.innerHTML = credit(); }
// las fichas que se abren desde Clima usan el mapa de siempre: el del clima quedaría en otra hora que la ficha
const layers = () => current().name !== 'clima' ? ['roads', 'roads-case', 'roads-closed', 'points', 'cams'] : [...AREAS, ...(mode === 'obs' ? ['stations'] : ['field', 'hill', 'coast', 'glacier', ...still() && (mode === 'wind' || mode === 'gust') ? ['wind'] : ['nums', 'nums-top']])];
// referencia: la misma escala de colores del mapa, con los valores que importan
const LEG = { wind: ['Viento', [0, 5, 10, 15, 20, 28]], gust: ['Ráfagas', [0, 5, 13, 20, 25, 35]], temp: ['°C', [-20, -10, -5, 0, 5, 10, 20]], sky: ['Nubes, %', [0, 25, 50, 75, 100]], rain: ['Lluvia', [.1, .5, 2, 5, 12]] };
function scale() {
  if (mode === 'obs') return obsTemp ? legend(['Medido ahora', ['#2368c9', 'cero o menos'], ['#8a5a2b', 'sobre cero']]) : legend([`Ráfaga medida, ${U()}`, ['#2f9e6e', '0'], ['#ffcf1f', spd(13)], ['#e0671c', spd(20)], ['#d3172f', spd(25)]]);
  const [n, t] = LEG[mode], w = mode === 'wind' || mode === 'gust';
  if (mode === 'rain') return ['rain', 'snow'].map(m => `<b>${m === 'rain' ? 'Lluvia, mm/h' : 'Nieve'}</b>${M.ramp(m, t, v => String(v).replace('.', ','))}`).join('');
  return `<b>${n}${w ? ' ' + U() : ''}</b>${M.ramp(mode, t, w ? spd : v => v)}`;
}
export const legend = ([t, ...l]) => `<b>${t}</b>${l.map(([c, x]) => `<span><i style="--c:${c}"></i>${x}</span>`).join('')}`;

// lo que miden las estaciones en este momento: aparte del pronóstico, para no confundirlos
const obsNear = () => spot && nearest(live.stations, spot, s => M.isNow(s) && (!obsTemp || s.t != null)), drawObs = () => { const n = mode === 'obs' && obsNear(); M.drawStations(mode === 'obs' && obsTemp, n ? { lat: n.x.lat, lon: n.x.lon, up: spot.me && n.d < 20 } : null); };
function obsHtml() {
  const l = live.stations.filter(M.isNow), n = obsNear(), x = n?.x, W = l.filter(s => (s.fg ?? s.f) != null).sort((a, b) => (b.fg ?? b.f) - (a.fg ?? a.f)).slice(0, 5);
  if (!l.length) return `<p class="note old">${live.wxTried ? 'No llegaron las mediciones.' : 'Bajando las mediciones…'}</p><button class="btn alt" data-act="alerts">Probar de nuevo</button>`;
  return `${x ? `<div><h3>${esc(x.n)}</h3><p class="note">${n.d < .05 ? 'Midió' : `A ${fmtKm(n.d)} de ${spot.me ? 'donde estás' : esc(spot.n)}, midió`} ${ago(x.time)}.</p></div>
    <div class="facts obsf"><div><b>${x.t == null ? '-' : Math.round(x.t) + '°'}</b><small>aire</small></div><div><b>${spd(x.f)}</b><small>viento${x.f < .3 ? ', calma' : dirTxt(x.d) ? ' del ' + dirTxt(x.d) : ''}</small></div><div>${lv(x.fg ?? x.f)}<small>ráfaga, ${U()}</small></div>${x.road == null ? '' : `<div><b>${Math.round(x.road)}°</b><small>asfalto${x.road <= 0 ? ', ojo hielo' : ''}</small></div>`}</div>` : ''}
    ${seg('obskind', [['wind', 'Viento'], ['temp', 'Temperatura']], obsTemp ? 'temp' : 'wind')}
    <h3>Donde más sopla ahora</h3><ul class="list">${W.map(s => `<li><button data-act="obsgo:${s.lat}:${s.lon}:${encodeURIComponent(s.n)}"><span><b>${esc(s.n)}</b><small>${ago(s.time)}</small></span><em>${lv(s.fg ?? s.f)}</em></button></li>`).join('')}</ul>
    ${warnHtml()}<p class="note">Medido ahora por las estaciones de Veður, cada 10 minutos, y de Vegagerðin. No es pronóstico. El color va por la ráfaga más fuerte. Tocá otra en el mapa para ver su detalle.</p>`;
}
act('obskind', k => { obsTemp = k === 'temp'; drawObs(); render(); });
act('obsgo', (la, lo, n) => { const p = { lat: +la, lon: +lo, n: decodeURIComponent(n) }; pickSpot(p); M.flyTo(p, 7.5); });
// la medición más cercana a donde estás, desde la chapa de arriba
act('measured', () => { mode = 'obs'; obsTemp = false; spot = home(); open('clima', {}, { to: 'mid' }); });
const places = () => { const h = here(), a = []; if (picked) a.push(picked); if (h) a.push({ n: 'Donde estás', lat: h.lat, lon: h.lon, me: 1 }); return [...a, ...dayStops().map(s => ({ n: s.n, lat: s.lat, lon: s.lon })), ...M.TOWNS].filter((x, i, l) => l.findIndex(y => y.n === x.n) === i); };
// donde estás; o, si todavía no llegó la ubicación, la primera parada. `auto`: no lo eligió la persona
const home = () => { const h = here(); return h ? { n: 'Donde estás', lat: h.lat, lon: h.lon, me: 1, auto: 1 } : { ...places()[0], auto: 1 }; };
export function pickSpot(p) { // tocar el mapa en Clima cambia el lugar sin salir de la pantalla
  const t = nearest(M.TOWNS, p), s = live.grid && nearest(live.grid.pts, p);
  picked = spot = { lat: p.lat, lon: p.lon, n: p.n || (t && t.d < 5 ? t.x.n : s ? 'Cerca de ' + s.x.n : 'Este punto') }; drawPin(); drawObs(); spotLine(spot); render();
}
// un lugar buscado estando en Clima: se queda en Clima
export function goSpot(p) { picked = spot = { n: p.n, lat: p.lat, lon: p.lon }; open('clima'); M.flyTo(spot, 7.5); }
on('here', () => { if (current().name === 'clima' && spot?.auto) { spot = home(); drawPin(); drawObs(); spotLine(spot); render(); } });
act('spotpage', () => open('lugar', { n: spot.n, lat: spot.lat, lon: spot.lon }));
onInput('spot', el => { spot = places()[+el.value]; el.blur(); drawPin(); drawObs(); spotLine(spot); M.flyTo(spot, 6.5); render(); });
const IC = {
  wind: '<path d="M3 9h11a3 3 0 1 0-3-3M3 13h15.500a2.750 2.750 0 1 1-2.750 2.750M3 17h7a2.250 2.250 0 1 1-2.250 2.250"/>', gust: '<path d="M5 3v18M5 5l14 2.500v6L5 16M10 6v9M15 6.800v7.400"/>', rain: '<path d="M7 14.500a4 4 0 0 1 .3-8A5.500 5.500 0 0 1 17.800 8a3.300 3.300 0 0 1-.3 6.500M8.500 17.500l-1 3M13 17.500l-1 3M17.500 17.500l-1 3"/>',
  temp: '<path d="M12 3a2.200 2.200 0 0 0-2.200 2.200v8.300a4.200 4.200 0 1 0 4.400 0V5.200A2.200 2.200 0 0 0 12 3zM12 9v8"/>', sky: '<path d="M7 18.500a4.500 4.500 0 0 1 .3-9 6 6 0 0 1 11.500 1.800 3.600 3.600 0 0 1-.3 7.200z"/>', obs: '<circle cx="12" cy="12" r="1.500"/><path d="M7.800 16.200a6 6 0 0 1 0-8.400M16.200 7.800a6 6 0 0 1 0 8.400M4.900 19.100a10 10 0 0 1 0-14.200M19.100 4.900a10 10 0 0 1 0 14.200"/>'
};
const modes = () => `<div class="lays" role="group" aria-label="Capa del mapa">${[['wind', 'Viento'], ['gust', 'Ráfagas'], ['rain', 'Lluvia'], ['temp', 'Temp.'], ['sky', 'Nubes'], ['obs', 'En vivo']].map(([k, t]) => `<button data-act="wxmode:${k}" aria-pressed="${k === mode}"><svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>${t}</button>`).join('')}</div>`;
const playBtn = () => mode === 'obs' ? '' : `<button class="ic" data-act="play" aria-label="${playing ? 'Pausar' : 'Ver cómo cambia en el mapa'}"><svg viewBox="0 0 24 24" aria-hidden="true">${playing ? '<path d="M8 5v14M16 5v14"/>' : '<path d="M8 5l11 7-11 7z" fill="currentColor"/>'}</svg></button>`;
view('clima', {
  title: 'Clima', snap: 'peek', peek: 340, layers, legend: () => current().name !== 'clima' ? '' : scale() + `<em id="wxst" role="status">${status()}</em>`,
  extra: () => `<select data-change="spot" aria-label="Lugar del pronóstico">${places().map((x, i) => `<option value="${i}" ${spot && x.n === spot.n ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}</select><output id="when">${mode === 'obs' ? 'ahora' : label(at)}</output>${playBtn()}`,
  enter() { document.documentElement.toggleAttribute('data-clima', true); if (!spot || spot.auto || spot.me) spot = home(); drawPin(); drawObs(); spotLine(spot); drawField(); M.fitIceland(); render(true); },
  // con otra pantalla encima no corren ni el viento animado ni la reproducción; al volver, `enter` rearma todo
  pause() { document.documentElement.removeAttribute('data-clima'); spotLine(null); stop(); endSlide(); want++; clearTimeout(soon); forget(); flow(null); M.drawPin(null); },
  leave() { this.pause(); M.drawNums([]); },
  html() {
    if (!spot) return ''; settle(); seen = null;
    if (mode === 'obs') return modes() + obsHtml();
    const f = pointForecast(spot), G = placeGusts(spot), l = axis(f); if (at > l.at(-1).t + 6 * HOUR) at = nowHour();
    if (f) seen = { p: spot, f, G, night: true };
    return `${modes()}${dayChips(l, f, G, spot)}${table(l, G, spot)}<div id="wxday">${f ? daySum(seen) : noFc()}</div>${spot.me ? '' : `<button class="btn alt" data-act="spotpage">Ver ficha de ${esc(spot.n)}: camino, nafta, cámaras</button>`}
      ${warnHtml()}<details id="wxcr">${credit()}</details>${auroraHtml()}
      <h3>Unidad del viento</h3>${seg('unit', [['kmh', 'km/h'], ['ms', 'm/s, como los carteles']], unit())}
      <div class="row wrap"><button class="btn alt" data-act="fuentes">De dónde sale cada dato</button><a class="btn alt" href="https://en.vedur.is/" target="_blank" rel="noopener">Abrir Veður</a></div>`;
  }
});
act('unit', u => { setUnit(u); drawObs(); drawField(); emit('chips'); render(); });
act('wxmode', m => { if (m === 'obs') stop(); mode = m; drawObs(); drawField(); relayer(); render(); });
function stop() { if (!playing) return; playing = null; const b = $('#extra [data-act=play]'); if (b) b.outerHTML = playBtn(); }
act('play', async () => {
  if (playing) return stop();
  const me = playing = {}; render();
  // avanza columna por columna cuando el mapa siguiente ya está listo: con poca señal va más lento, pero no saltea horas. Sin señal pasan los números guardados
  while (playing === me && current().name === 'clima' && !document.hidden) {
    const [t] = ahead(at), x = hours(); if (!x || t > cols(x).at(-1).dataset.t) { choose(nowHour()); break; }
    const wait = choose(t); next(mode, at); await Promise.all([wait, new Promise(ok => setTimeout(ok, 500))]);
    if (state === 'fail' && (navigator.onLine !== false || !vedurNums().length)) break;
  }
  if (playing === me) { stop(); if (current().name === 'clima') drawField(); }
});

const auroraHtml = () => '<h3>Auroras</h3><button class="btn alt" data-act="auroras">Ver dónde hay más chance esta noche</button>';
on('wx', () => { drawObs(); if (current().name !== 'clima') return; settle(); drawAreas(at); spotLine(spot); if (mode === 'obs') return;
  if (state === 'ok' && shown && !matches()) return void drawField(); // pasó la hora
  if (live.grid && painted !== live.grid.t) { paintNums(); drawPin(); foot(); showStatus(); } });
on('runs', () => { if (current().name !== 'clima' || playing || mode === 'obs' || !runs[0]) return; if (!shown || !fresh(shown)) drawField(); else { late = false; showStatus(); } });
on('mapstyle', () => { if (shown && current().name === 'clima') paint(shown); });

/* ---------- adelantar el primer mapa ---------- */
// Con la app ya abierta y rutas, alertas y pronóstico en pantalla, se deja listo el mapa de viento de esta hora (unos 200 KB): así Clima abre al
// instante. Una vez por uso, sin apuro, y nunca sin señal, con señal muy mala o con el ahorro de datos prendido
let ready = false, quiet = 0;
const arrived = () => live.roads && live.alertsTried && live.gridTried && runs.length && (performance.now() > 15e3 || Object.keys(sources).some(k => /rutas en vivo/i.test(k)));
function prepare(ms = 2000) { // espera a que pasen unos segundos sin que llegue nada
  clearTimeout(quiet); if (ready) return;
  quiet = setTimeout(() => {
    const c = navigator.connection; if (ready || document.hidden || navigator.onLine === false || c?.saveData || /2g/.test(c?.effectiveType) || ['clima', 'auroras'].includes(current().name)) return;
    if (!arrived() || !M.map.areTilesLoaded()) return prepare(Math.min(ms * 1.5, 3e4));
    ready = true; frame('wind', Math.floor(Date.now() / HOUR) * HOUR, 5).catch(() => {});
  }, ms);
}
for (const e of ['roads', 'wx', 'runs', 'sources']) on(e, () => prepare());
document.addEventListener('visibilitychange', () => { if (document.hidden) ready = false; else prepare(); });
