// Clima: elegir lugar, día y hora una sola vez, y verlo igual en el mapa y en el panel.
import { $, $$, esc, on, emit, km, fmtKm, hUTC, hm, isoDay, dayLabel, ago, setUnit, unit, U, spd, windLvl, meanLvl, WIND_TXT, dirTxt, sunTimes, DIAS, pad2, sources } from './core.js';
import { live, nearest, pointForecast, placeGusts, tonight, loadVedur, hourIdx, ALERT } from './feeds.js';
import { frame, forget, fresh, asked, valueAt, runs, MODEL } from './grid.js';
import { flow, still } from './flow.js';
import * as M from './map.js';
import { here, view, act, onInput, open, render, aim, current, relayer, setSnap, seg, chips, lv, lvm, SIGN, wxIcon, arrow } from './ui.js';
import { dayStops } from './trip.js';

const HOUR = 3600e3, DAY = 864e5;
let mode = 'wind', day = isoDay(), hour = new Date().getUTCHours(), playing = null, spot = null, picked = null;
const nowHour = () => new Date().getUTCHours();
// si pasó la medianoche o la hora elegida, se corre a ahora
function settle() { if (day < isoDay()) { day = isoDay(); hour = nowHour(); } if (day === isoDay() && hour < nowHour()) hour = nowHour(); }
const when = () => Date.parse(day + 'T00:00:00Z') + hour * HOUR;
const lastTime = () => live.grid ? live.grid.times.at(-1) : Date.now();
export function setDay(d) { if (live.grid && d >= isoDay() && Date.parse(d + 'T12:00:00Z') <= lastTime()) { day = d; hour = d === isoDay() ? nowHour() : 12; return true; } return false; }
const dayName = d => d === isoDay() ? 'Hoy' : d === isoDay(Date.now() + DAY) ? 'Mañana' : DIAS[new Date(d).getUTCDay()] + ' ' + new Date(d).getUTCDate();
const dayLong = d => { const s = new Date(d).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }); return s[0].toUpperCase() + s.slice(1); };
const deg = v => v == null || !isFinite(v) ? '' : Math.round(v) + '°';
const mm = v => v < 10 ? v.toFixed(1).replace('.', ',') : Math.round(v);

/* ---------- piezas del pronóstico, compartidas por Clima, un lugar y los campings ---------- */
export const stationLine = ({ x, d }) => `<div class="meas"><span>Medido en <b>${esc(x.n)}</b>, a ${fmtKm(d)}<small>${ago(x.time)}</small></span><span>${x.t == null ? '' : `<b>${Math.round(x.t)}°</b>`} ráfagas ${lv(x.fg ?? x.f)} ${U()}${x.road == null ? '' : `<small>Asfalto ${Math.round(x.road)}°${x.road <= 0 ? ', puede haber hielo' : ''}</small>`}</span></div>`;
const strip = f => `<div class="strip dstrip" role="group" aria-label="Día del pronóstico" data-aim>${f.days.map(d => `<button class="dcard" data-act="wxday:${d.day}" aria-pressed="${d.day === day}" aria-label="${esc(dayLong(d.day))}: ${esc(d.w)}, de ${deg(d.min)} a ${deg(d.max)}, viento hasta ${spd(d.f)} ${U()}"><b>${dayName(d.day)}</b><span>${wxIcon(d.k)}<i>${deg(d.max)}<small>${deg(d.min)}</small></i></span>${lvm(d.f)}</button>`).join('')}</div>`;
function table(d, G, p) {
  const s = sunTimes(day, p.lat, p.lon), t0 = Date.parse(day + 'T00:00:00Z'), night = t => { const h = (t - t0) / HOUR; return s ? h < s.rise || h > s.set : false; };
  const col = d.steps.reduce((a, x) => Math.abs(x.t - when()) < Math.abs(a.t - when()) ? x : a);
  return `<div class="strip hours" data-aim><div class="lab" aria-hidden="true"><span></span><span></span><span>°C</span><span>Viento</span><span></span>${G ? '<span>Ráfaga</span>' : ''}<span>mm</span></div>${d.steps.map(x => `<button data-act="wxhour:${(x.t - t0) / HOUR}" data-t="${x.t}" aria-pressed="${x === col}" aria-label="${hUTC(x.t)}, ${esc(x.w)}, ${deg(x.c)}, viento ${spd(x.f)} ${U()} ${dirTxt(x.d) ? 'del ' + dirTxt(x.d) : ''}${G?.get(x.t) != null ? `, ráfagas ${spd(G.get(x.t))}` : ''}${x.r ? `, ${mm(x.r)} milímetros` : ''}"><small>${pad2((x.t - t0) / HOUR)}</small>${wxIcon(x.k, night(x.t))}<b>${deg(x.c)}</b>${lvm(x.f)}<span class="dir">${x.d == null ? '' : arrow(x.d)}</span>${G ? `<span class="gu">${G.get(x.t) == null ? '' : lv(G.get(x.t))}</span>` : ''}<small class="mm">${x.r ? mm(x.r) : ''}</small></button>`).join('')}</div>`;
}
const noFc = () => live.grid ? 'Veður no tiene una estación con pronóstico a menos de 40 km, o la copia guardada ya venció.' : live.gridTried ? 'No se pudo bajar el pronóstico de Veður.' : 'Bajando pronóstico…';
export function forecast(p, { days = true } = {}) {
  settle();
  const f = pointForecast(p); if (!f) return `<p class="note">${noFc()}</p>`;
  const d = f.days.find(x => x.day === day) || f.days[0]; if (d.day !== day) { day = d.day; hour = d.day === isoDay() ? nowHour() : 12; }
  const G = placeGusts(p), today = day === isoDay(), sun = sunTimes(day, p.lat, p.lon), peak = d.steps.reduce((a, b) => b.f > a.f ? b : a);
  const gusts = G ? [...G].filter(([t, v]) => v != null && isoDay(t) === day && (!today || t >= f.now.t)) : [], gp = gusts.length ? gusts.reduce((a, b) => b[1] > a[1] ? b : a) : null;
  const danger = Math.max(meanLvl(d.f), windLvl(gp && gp[1])), s = today && nearest(live.stations, p);
  // tramo de horas seguidas con ese mismo nivel, para saber cuándo conviene moverse
  const L = d.steps.map(x => Math.max(meanLvl(x.f), windLvl(G && G.get(x.t)))), w = danger ? L.indexOf(danger) : -1; const a = w; let z = w;
  if (w >= 0) while (L[z + 1] === danger) z++;
  const again = w >= 0 && L.indexOf(danger, z + 1) > 0, span = w < 0 || d.steps.length < 3 || a === 0 && z === L.length - 1 ? '' : ` ${a === z ? `A las ${hUTC(d.steps[a].t)}` : `De ${hUTC(d.steps[a].t)} a ${hUTC(d.steps[z].t)}`}${again ? ' y en otros momentos del día' : ''}.`;
  return `${days ? strip(f) : ''}
    <h3>${today ? 'Hoy' : dayLong(day)}</h3>
    <div class="now">${wxIcon(today ? f.now.k : d.k)}<b class="big">${deg(today ? f.now.c : d.max)}</b><span><b>${esc(today ? f.now.w : d.w)}</b><small>${today ? 'Previsto para ahora' : `Mínima ${deg(d.min)}`}${d.mm >= .1 ? `. ${d.max <= 0 ? 'Nieve' : d.snow ? 'Nieve o lluvia' : 'Lluvia'}: ${mm(d.mm)} mm` : ''}</small></span></div>
    <p class="say s${danger}"><b>${WIND_TXT[danger]}.</b>${span} Hasta ${spd(d.f)} ${U()} a las ${hUTC(peak.t)}${gp ? `, con ráfagas de ${spd(gp[1])} a las ${hUTC(gp[0])}` : ''}.${sun ? ` Luz de ${hm(sun.rise)} a ${hm(sun.set)}.` : ''}</p>
    ${table(d, G, p)}
    ${s && s.d < 40 ? stationLine(s) : ''}
    <p class="note">Viento en ${U()}. Pronóstico de Veður para ${esc(f.n)}, a ${fmtKm(f.km)}${f.e > 300 ? ` y a ${f.e} m de altura` : ''}, calculado ${ago(live.grid.run)}.${Date.parse(day) - Date.now() > 2 * DAY ? ' Tan lejos da un dato cada 3 o 6 horas y puede cambiar bastante.' : ''} ${G === undefined ? 'Bajando las ráfagas de Open-Meteo…' : G ? 'Ráfagas de Open-Meteo (modelo de 2 km los primeros dos días).' : 'No se pudieron bajar las ráfagas de Open-Meteo.'}</p>`;
}
// "Esta noche": lo que hace falta saber para dormir en la van y salir a la mañana. `day`, para la noche de otro día
export function nightHtml(p, day) {
  const n = tonight(p, day); if (!n) return '';
  const lvl = Math.max(meanLvl(n.wind.v), windLvl(n.gust?.v)), span = r => `de ${new Date(r[0]).getUTCHours()} a ${new Date(r[1]).getUTCHours()}`, cm = Math.round(n.snow);
  const fall = [n.snow >= .1 ? n.snow < 1 ? 'Algo de nieve, menos de 1 cm' : `Nieve: unos ${cm} cm, ${span(n.snows)}` : '', n.rain >= .1 ? `Lluvia: ${mm(n.rain)} mm${n.snow >= .1 ? '' : ', ' + span(n.wets)}` : ''].filter(Boolean).join('. ') || 'Sin nieve ni lluvia';
  return `<div class="say s${Math.max(lvl, n.snow >= 10 ? 1 : 0)} night"><small>${n.on ? 'Lo que queda de la noche, hasta las 9' : `${day && day !== isoDay() ? 'Esa noche' : 'Esta noche'}, de 18 a 9`}</small><b>${fall}.</b> Mínima ${deg(n.min)}. Viento hasta ${spd(n.wind.v)} ${U()}${n.gust ? `, ráfagas de ${spd(n.gust.v)} a las ${new Date(n.gust.t).getUTCHours()}` : ''}.${n.snow >= 10 ? ' Puede tapar la salida: dejá la pala a mano.' : ''}${n.snow >= 1 ? '<small>1 mm de agua es cerca de 1 cm de nieve.</small>' : ''}</div>`;
}
act('wxday', d => { stop(); setDay(d); if (current().name === 'clima') { drawField(); relayer(); } render(); aim('.hours'); });
act('wxhour', h => { stop(); hour = +h; if (current().name === 'clima') { drawField(); relayer(); } render(); });

/* ---------- mapa del clima ---------- */
// cada mapa es una hora de un modelo; `shown` es el que se ve y `state`, si el pedido está bajando o falló
let obsTemp = false, painted = 0; // de qué copia de Veður son los números dibujados
let shown = null, shownAt = 0, state = 'load', want = 0, soon = 0, late = false; // late: se ve uno guardado y todavía no se sabe si hay otro más nuevo
const val = (f, v) => f.mode === 'wind' ? Math.hypot(v[0], v[1]) : v[0];
const write = { wind: v => `${spd(v)}`, gust: v => `${spd(v)}`, temp: v => `${Math.round(v)}°`, rain: v => v < .05 ? '' : mm(v), sky: v => `${Math.round(v)}%` };
const from = v => (Math.atan2(-v[0], -v[1]) * 180 / Math.PI + 360) % 360; // de dónde viene
const uv = f => f.mode === 'wind' ? f.a : f.mode === 'gust' ? f.a.slice(1) : null;
const GRID = []; for (let la = 63.4; la < 66.7; la += .28) for (let lo = -24.4; lo < -13.4; lo += .62) GRID.push({ lat: la, lon: lo });
// lo que prevé Veður en sus estaciones para esa hora: donde existe, manda sobre el modelo. No publica ráfagas
const VK = { wind: 'f', temp: 't', sky: 'c' };
const vAt = (p, i) => i < 0 ? null : mode === 'rain' ? p.p[i] == null ? null : p.p[i] + (p.s[i] || 0) : VK[mode] ? p[VK[mode]][i] : null;
const vedurNums = () => { const i = hourIdx(when()); return (live.grid?.pts || []).map(p => ({ p, v: vAt(p, i) })).filter(x => x.v != null); };
const vedurHere = p => { const i = hourIdx(when()), n = live.grid && nearest(live.grid.pts, p, x => vAt(x, i) != null); return n && n.d < 10 ? vAt(n.x, i) : null; };
// ¿el color que se ve es de esta capa y esta hora? Mientras baja el que corresponde, el anterior queda apagado
const matches = () => !!shown && shown.mode === mode && shownAt === when();
function drawPin() {
  if (!spot) return; const of = mode === 'obs' ? null : vedurHere(spot), v = of == null && matches() && valueAt(shown, spot), t = of != null ? write[mode](of) || '0' : v ? write[mode](val(shown, v)) || '0' : '';
  M.drawPin(spot.me && !t ? null : { ...spot, l: t && t + (mode === 'wind' || mode === 'gust' ? ' ' + U() : mode === 'rain' ? ' mm' : '') });
}
// Los números no esperan al color: los de Veður ya están en el teléfono. Del modelo salen solo donde Veður no publica (ráfagas) o si falta su pronóstico
function paintNums() {
  painted = live.grid?.t || 0; const arrows = still() && (mode === 'wind' || mode === 'gust'), own = mode === 'obs' ? [] : vedurNums();
  if (own.length) { const i = hourIdx(when()); return M.drawNums(own.map(({ p, v }) => ({ lat: p.lat, lon: p.lon, l: write[mode](v), o: mode === 'rain' ? -v : p.e > 400 ? 1 : 0, f: v, d: arrows ? p.d[i] : null })).filter(x => x.l)); }
  M.drawNums(!matches() ? [] : (arrows ? GRID : M.TOWNS).map(p => ({ p, v: valueAt(shown, p) })).filter(x => x.v).map(({ p, v }) => ({ ...p, l: write[mode](val(shown, v)), f: arrows ? val(shown, v) : 0, d: arrows ? from(mode === 'gust' ? v.slice(1) : v) : null })));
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
  settle(); const k = ++want, m = mode, t = when(); clearTimeout(soon); forget(); // lo que se bajaba para otra hora u otra capa ya no hace falta
  if (m === 'obs') { state = 'ok'; wipe(); return; }
  if (vedurNums().length) { paintNums(); if (spot && vedurHere(spot) != null) drawPin(); } // al instante; el resto espera un momento, por si el mapa ya está listo
  // otra capa no puede quedar pintada con la escala nueva; el color de otra hora sí queda, apagado, hasta que llegue el suyo
  const slow = setTimeout(() => { if (k !== want) return; state = 'load'; if (shown && shown.mode !== m) wipe(); else if (shown && !matches()) { M.dim(true); flow(null); } paintNums(); drawPin(); showStatus(); }, 120);
  try {
    const f = await frame(m, t); if (k !== want || current().name !== 'clima') return;
    late = !asked && !fresh(f); paint(f, t); foot();
    // las horas que siguen, para que mover la barra sea inmediato; recién después, el relieve
    if (!playing) soon = setTimeout(() => { if (k === want) next(m, t).then(M.relief); }, 300);
  } catch { if (k === want) { state = 'fail'; wipe(); foot(); } }
  finally { clearTimeout(slow); if (k === want) showStatus(); }
}
// la hora siguiente sale primero. Se piden de nuevo en cada cambio: `frame` no baja dos veces lo mismo
const next = (m, t) => Promise.allSettled(navigator.connection?.saveData ? [] : [1, 2].map(n => frame(m, t + n * HOUR, n)));
const credit = () => {
  const own = vedurNums().length, c = matches() ? `modelo ${MODEL[shown.m]}, calculado ${ago(shown.ref)}${Math.abs(shown.t - when()) >= HOUR ? `, dato de las ${hUTC(shown.t)}` : ''}.` : '';
  if (!own && !c) return '';
  return `${own ? `<b>Números: Veður</b>, pronóstico en sus estaciones, calculado ${ago(live.grid.run)}. ${c && '<b>Color de fondo:</b>'}` : `${mode === 'gust' ? 'Veður no publica ráfagas previstas. ' : ''}<b>Números y color:</b>`} ${c} ${own && c ? 'Al tocar un punto ves el valor de Veður si hay una estación a menos de 10 km; si no, el del modelo.' : ''}`;
};
function foot() { const e = $('#wxcr'); if (e) e.innerHTML = credit(); }
const layers = () => ['alerts', 'alerts-line', ...(mode === 'obs' ? ['stations'] : ['field', 'hill', 'coast', 'glacier', still() && (mode === 'wind' || mode === 'gust') ? 'wind' : 'nums'])];
// referencia: la misma escala de colores del mapa, con los valores que importan
const LEG = { wind: ['Viento', [0, 5, 10, 15, 20, 28]], gust: ['Ráfagas', [0, 5, 13, 20, 25, 35]], temp: ['°C', [-20, -10, -5, 0, 5, 10, 20]], sky: ['Nubes, %', [0, 25, 50, 75, 100]], rain: ['Lluvia', [.1, .5, 2, 5, 12]] };
function scale() {
  if (mode === 'obs') return obsTemp ? legend(['Medido ahora', ['#2368c9', 'cero o menos'], ['#8a5a2b', 'sobre cero']]) : legend([`Ráfaga medida, ${U()}`, ['#2f9e6e', '0'], ['#ffcf1f', spd(13)], ['#e0671c', spd(20)], ['#d3172f', spd(25)]]);
  const [n, t] = LEG[mode], w = mode === 'wind' || mode === 'gust';
  if (mode === 'rain') return ['rain', 'snow'].map(m => `<b>${m === 'rain' ? 'Lluvia' : 'Nieve'}</b>${M.ramp(m, t, v => String(v).replace('.', ','))}`).join('');
  return `<b>${n}${w ? ' ' + U() : ''}</b>${M.ramp(mode, t, w ? spd : v => v)}`;
}
export const legend = ([t, ...l]) => `<b>${t}</b>${l.map(([c, x]) => `<span><i style="--c:${c}"></i>${x}</span>`).join('')}`;

// lo que miden las estaciones en este momento: aparte del pronóstico, para no confundirlos
function obsHtml() {
  const l = live.stations, n = nearest(l, spot), x = n?.x, W = l.filter(s => (s.fg ?? s.f) != null).sort((a, b) => (b.fg ?? b.f) - (a.fg ?? a.f)).slice(0, 5);
  if (!l.length) return `<p class="note old">${live.wxTried ? 'No llegaron las mediciones.' : 'Bajando las mediciones…'}</p><button class="btn alt" data-act="alerts">Probar de nuevo</button>`;
  return `<p><b>Esto no es pronóstico.</b> Cada número es lo que mide en este momento una estación meteorológica: ${obsTemp ? 'la temperatura del aire' : `la ráfaga más fuerte de los últimos minutos, en ${U()}`}. Sirve para ver si ya se puede salir.</p>
    ${seg('obskind', [['wind', 'Viento'], ['temp', 'Temperatura']], obsTemp ? 'temp' : 'wind')}
    ${x ? `<h3>${esc(x.n)}</h3><p class="note">La estación más cercana a ${spot.me ? 'donde estás' : esc(spot.n)}, a ${fmtKm(n.d)}. Midió ${ago(x.time)}.</p><div class="facts"><div><b>${x.t == null ? '-' : Math.round(x.t) + '°'}</b><small>aire</small></div><div><b>${spd(x.f)}</b><small>viento, ${U()}${dirTxt(x.d) ? ', del ' + dirTxt(x.d) : ''}</small></div><div><b>${spd(x.fg ?? x.f)}</b><small>ráfaga</small></div>${x.road == null ? '' : `<div><b>${Math.round(x.road)}°</b><small>asfalto${x.road <= 0 ? ', puede haber hielo' : ''}</small></div>`}</div>` : ''}
    <h3>Donde más sopla ahora</h3><ul class="list">${W.map(s => `<li><button data-act="obsgo:${s.lat}:${s.lon}:${encodeURIComponent(s.n)}"><span><b>${esc(s.n)}</b><small>${ago(s.time)}</small></span><em>${lv(s.fg ?? s.f)}</em></button></li>`).join('')}</ul>
    <p class="note">Estaciones de Veður, cada 10 minutos, y de Vegagerðin. Tocá otra en el mapa para ver su detalle.</p>`;
}
act('obskind', k => { obsTemp = k === 'temp'; M.drawStations(obsTemp); render(); });
act('obsgo', (la, lo, n) => { const p = { lat: +la, lon: +lo, n: decodeURIComponent(n) }; pickSpot(p); M.flyTo(p, 7.5); });
// la medición más cercana a donde estás, desde la chapa de arriba
act('measured', () => { const h = here(); mode = 'obs'; obsTemp = false; if (h) spot = { n: 'Donde estás', lat: h.lat, lon: h.lon, me: 1 }; M.drawStations(false); open('clima', {}, { to: 'mid' }); });
const places = () => { const h = here(), a = []; if (picked) a.push(picked); if (h) a.push({ n: 'Donde estás', lat: h.lat, lon: h.lon, me: 1 }); return [...a, ...dayStops().map(s => ({ n: s.n, lat: s.lat, lon: s.lon })), ...M.TOWNS].filter((x, i, l) => l.findIndex(y => y.n === x.n) === i); };
export function pickSpot(p) { // tocar el mapa en Clima cambia el lugar sin salir de la pantalla
  const t = nearest(M.TOWNS, p), s = live.grid && nearest(live.grid.pts, p);
  picked = spot = { lat: p.lat, lon: p.lon, n: p.n || (t && t.d < 5 ? t.x.n : s ? 'Cerca de ' + s.x.n : 'Este punto') }; drawPin(); render();
}
onInput('spot', el => { spot = places()[+el.value]; el.blur(); drawPin(); M.flyTo(spot, 6.5); render(); aim('.hours'); });
view('clima', {
  title: 'Clima', snap: 'peek', peek: 290, layers, legend: () => scale() + `<em id="wxst" role="status">${status()}</em>`,
  extra: () => `<select data-change="spot" aria-label="Lugar del pronóstico">${places().map((x, i) => `<option value="${i}" ${spot && x.n === spot.n ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}</select>`,
  enter() { const h = here(); document.documentElement.toggleAttribute('data-clima', true); if (!spot || spot.me) spot = h ? { n: 'Donde estás', lat: h.lat, lon: h.lon, me: 1 } : places()[0]; drawPin(); drawField(); M.fitIceland(); render(true); },
  leave() { document.documentElement.removeAttribute('data-clima'); stop(); want++; clearTimeout(soon); forget(); flow(null); M.drawPin(null); M.drawNums([]); },
  html() {
    if (!spot) return ''; settle();
    const f = pointForecast(spot), min = day === isoDay() ? nowHour() : 0;
    const modes = chips('wxmode', [['wind', 'Viento'], ['gust', 'Ráfagas'], ['rain', 'Lluvia y nieve'], ['temp', 'Temperatura'], ['sky', 'Nubes'], ['obs', 'Estaciones en vivo']], mode);
    if (mode === 'obs') return modes + warnHtml() + obsHtml();
    return `${f ? strip(f) : `<p class="note">${noFc()}</p>`}
      <div class="time"><button class="ic" data-act="play" aria-label="${playing ? 'Pausar' : 'Ver cómo cambia en el mapa'}">${playing ? '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>'}</button>
        <input type="range" min="${min}" max="23" value="${hour}" ${min === 23 ? 'disabled' : ''} data-input="step" aria-label="Hora del mapa"><output id="when">${dayLabel(when())} ${hUTC(when())}</output></div>
      ${modes}
      <p id="wxcr" class="note">${credit()}</p>
      ${warnHtml()}${f ? forecast(spot, { days: false }) : ''}${auroraHtml()}
      <h3>Unidad del viento</h3>${seg('unit', [['kmh', 'km/h'], ['ms', 'm/s, como los carteles']], unit())}
      <div class="row wrap"><button class="btn alt" data-act="fuentes">De dónde sale cada dato</button><a class="btn alt" href="https://en.vedur.is/" target="_blank" rel="noopener">Abrir Veður</a></div>`;
  }
});
act('unit', u => { setUnit(u); M.drawStations(obsTemp && mode === 'obs'); drawField(); emit('chips'); render(); });
act('wxmode', m => { mode = m; if (m === 'sky' && day === isoDay() && hour < 22 && nowHour() > 2) hour = 22; M.drawStations(obsTemp && m === 'obs'); drawField(); relayer(); render(); aim('.chips'); });
function moveTo(h) {
  hour = h; const done = drawField();
  const o = $('#when'); if (o) o.textContent = `${dayLabel(when())} ${hUTC(when())}`;
  const cols = $$('.hours [data-t]'); if (cols.length) { const c = cols.reduce((a, b) => Math.abs(b.dataset.t - when()) < Math.abs(a.dataset.t - when()) ? b : a); cols.forEach(x => x.setAttribute('aria-pressed', x === c)); aim('.hours'); }
  return done;
}
onInput('step', el => { stop(); moveTo(+el.value); });
const range = () => $('input[type=range]', $('#body'));
function stop() { playing = null; }
act('play', async () => {
  if (playing) { stop(); return render(); }
  const me = playing = {}; render();
  // avanza cuando el mapa siguiente ya está listo: con poca señal va más lento, pero no saltea horas
  while (playing === me && current().name === 'clima' && !document.hidden) {
    if (hour < 23) { const wait = moveTo(hour + 1), r = range(); next(mode, when()); if (r) r.value = hour; await Promise.all([wait, new Promise(ok => setTimeout(ok, 500))]); if (state === 'fail') break; continue; }
    if (!setDay(isoDay(Date.parse(day) + DAY))) { setDay(isoDay()); break; }
    hour = 0; const wait = drawField(); next(mode, when()); render(); aim('.dstrip'); aim('.hours'); await wait;
  }
  if (playing === me) { stop(); drawField(); render(); }
});

/* ---------- alertas y auroras ---------- */
export function warnHtml() {
  const w = live.warnings, more = '<div class="row wrap"><button class="btn alt" data-act="alerts">Probar de nuevo</button><a class="btn alt" href="https://en.vedur.is/alerts" target="_blank" rel="noopener">Ver alertas en Veður</a></div>';
  if (!w) return live.alertsTried ? `<p class="note old">Veður no contestó al pedir las alertas, así que no sé si hay alguna. Miralas en su página antes de salir.</p>${more}` : '';
  const late = live.alertsBad ? `<p class="note old">Alertas de ${ago(live.alertsT)}: Veður no contestó desde entonces.</p>${more}` : '';
  if (!w.length) return late || `<p class="note">Sin alertas de clima en Islandia, según Veður, ${ago(live.alertsT)}.</p>`;
  return `<div class="warn">${SIGN.care}<div>${w.slice(0, 6).map(a => `<b>Alerta ${ALERT[a.color]}: ${esc(a.title.toLowerCase())}</b><small>${esc(a.area)}${a.from > Date.now() ? `, desde ${dayLabel(a.from)} ${hUTC(a.from)}` : ''}${a.to ? `, hasta ${dayLabel(a.to)} ${hUTC(a.to)}` : ''}</small><p lang="en">${esc(a.txt)}</p>`).join('')}<a href="https://en.vedur.is/alerts" target="_blank" rel="noopener">Ver en Veður</a></div></div>${late}`;
}
act('alerts', async b => { if (b) b.disabled = true; await loadVedur(); });
const auroraHtml = () => '<h3>Auroras</h3><button class="btn alt" data-act="auroras">Ver dónde hay más chance esta noche</button>';
on('wx', () => { M.drawStations(obsTemp && mode === 'obs'); M.drawAlerts(live.warnings || []); if (current().name === 'clima' && live.grid && painted !== live.grid.t) { paintNums(); drawPin(); foot(); showStatus(); } });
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
