// Clima: elegir lugar, día y hora una sola vez, y verlo igual en el mapa y en el panel.
import { $, $$, esc, on, emit, km, fmtKm, hUTC, hm, isoDay, dayLabel, ago, setUnit, unit, U, spd, windLvl, meanLvl, WIND_TXT, dirTxt, sunTimes, DIAS, pad2 } from './core.js';
import { live, nearest, pointForecast, placeGusts, aurora, ALERT } from './feeds.js';
import { frame, valueAt, loadRuns, runs, MODEL } from './grid.js';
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
act('wxday', d => { stop(); setDay(d); if (current().name === 'clima') { drawField(); relayer(); } render(); aim('.hours'); });
act('wxhour', h => { stop(); hour = +h; if (current().name === 'clima') { drawField(); relayer(); } render(); });

/* ---------- mapa del clima ---------- */
// cada mapa es una hora de un modelo; `shown` es el que se ve y `state`, si el pedido está bajando o falló
let shown = null, state = 'load', want = 0, soon = 0;
const val = (f, v) => f.mode === 'wind' ? Math.hypot(v[0], v[1]) : v[0];
const write = { wind: v => `${spd(v)}`, gust: v => `${spd(v)}`, temp: v => `${Math.round(v)}°`, rain: v => v < .05 ? '' : mm(v), sky: v => `${Math.round(v)}%` };
const from = v => (Math.atan2(-v[0], -v[1]) * 180 / Math.PI + 360) % 360; // de dónde viene
const uv = f => f.mode === 'wind' ? f.a : f.mode === 'gust' ? f.a.slice(1) : null;
const GRID = []; for (let la = 63.4; la < 66.7; la += .28) for (let lo = -24.4; lo < -13.4; lo += .62) GRID.push({ lat: la, lon: lo });
function drawPin() {
  if (!spot) return; const v = mode !== 'obs' && shown && shown.mode === mode && valueAt(shown, spot), t = v ? write[mode](val(shown, v)) || '0' : '';
  M.drawPin(spot.me && !t ? null : { ...spot, l: t && t + (mode === 'wind' || mode === 'gust' ? ' ' + U() : mode === 'rain' ? ' mm' : '') });
}
function paint(f) {
  shown = f; state = 'ok'; M.paintField(f); flow(uv(f)); drawPin();
  const arrows = still() && uv(f), at = arrows ? GRID : M.TOWNS;
  M.drawNums(at.map(p => ({ p, v: valueAt(f, p) })).filter(x => x.v).map(({ p, v }) => ({ ...p, l: write[mode](val(f, v)), f: arrows ? val(f, v) : 0, d: arrows ? from(f.mode === 'gust' ? v.slice(1) : v) : null })));
}
function wipe() { shown = null; M.clearField(); flow(null); M.drawNums([]); drawPin(); }
const status = () => state === 'fail' ? navigator.onLine === false ? 'Sin señal: esta hora no quedó guardada' : 'No se pudo bajar este mapa' : state === 'load' ? 'Bajando el mapa…' : '';
function showStatus() { const e = $('#wxst'); if (e) e.textContent = status(); }
export async function drawField() {
  settle(); const k = ++want, m = mode, t = when();
  if (m === 'obs') { state = 'ok'; wipe(); return; }
  // otra capa no puede quedar pintada con la escala nueva; otra hora sí espera sobre la anterior
  const slow = setTimeout(() => { if (k !== want) return; state = 'load'; if (shown && shown.mode !== m) wipe(); showStatus(); }, 120);
  try {
    if (!runs.length) await loadRuns();
    const f = await frame(m, t); if (k !== want || current().name !== 'clima') return;
    paint(f); foot();
    // las horas que siguen, para que mover la barra sea inmediato
    clearTimeout(soon); if (!playing) soon = setTimeout(() => { if (k === want) for (const n of [1, 2]) frame(m, t + n * HOUR).catch(() => {}); }, 700);
  } catch { if (k === want) { state = 'fail'; wipe(); } }
  finally { clearTimeout(slow); if (k === want) showStatus(); }
}
const credit = () => mode === 'obs' ? `Lo que miden ahora las estaciones de Veður y Vegagerðin: ráfaga en ${U()}. Tocá una para ver el detalle.` : shown ? `Mapa: modelo ${MODEL[shown.m]}, calculado ${ago(shown.ref)}${Math.abs(shown.t - when()) >= HOUR ? `, dato de las ${hUTC(shown.t)}` : ''}. Tocá cualquier punto para ver su valor.` : '';
function foot() { const e = $('#wxcr'); if (e) e.textContent = credit(); }
const layers = () => ['alerts', 'alerts-line', ...(mode === 'obs' ? ['stations'] : ['field', 'hill', 'coast', 'glacier', still() && (mode === 'wind' || mode === 'gust') ? 'wind' : 'nums'])];
// referencia: la misma escala de colores del mapa, con los valores que importan
const LEG = { wind: ['Viento', 0, 28, [5, 10, 15, 20]], gust: ['Ráfagas', 0, 35, [5, 13, 20, 25]], temp: ['Temperatura', -20, 20, [-15, -5, 0, 5, 15]], sky: ['Cielo tapado', 0, 100, [0, 50, 100]], rain: ['Lluvia', .1, 12, [1, 5, 10]] };
function scale() {
  if (mode === 'obs') return legend([`Ráfaga medida, ${U()}`, ['#2f9e6e', 'tranquilo'], ['#ffcf1f', `${spd(13)}`], ['#e0671c', `${spd(20)}`], ['#d3172f', `${spd(25)}`]]);
  const [n, a, b, t] = LEG[mode], w = mode === 'wind' || mode === 'gust', bar = m => `<i class="bar" style="background:linear-gradient(90deg,${M.rampCss(m, a, b)})"></i>`;
  return `<b>${n}${w ? `, ${U()}` : mode === 'temp' ? ', °C' : mode === 'rain' ? ' y nieve, mm por hora' : ', %'}</b><div class="scale">${bar(mode)}${mode === 'rain' ? bar('snow') : ''}<div>${t.map(v => `<span style="left:${(v - a) / (b - a) * 100}%">${w ? spd(v) : v}</span>`).join('')}</div></div>`;
}
export const legend = ([t, ...l]) => `<b>${t}</b>${l.map(([c, x]) => `<span><i style="--c:${c}"></i>${x}</span>`).join('')}`;

const places = () => { const h = here(), a = []; if (picked) a.push(picked); if (h) a.push({ n: 'Donde estás', lat: h.lat, lon: h.lon, me: 1 }); return [...a, ...dayStops().map(s => ({ n: s.n, lat: s.lat, lon: s.lon })), ...M.TOWNS].filter((x, i, l) => l.findIndex(y => y.n === x.n) === i); };
export function pickSpot(p) { // tocar el mapa en Clima cambia el lugar sin salir de la pantalla
  const t = nearest(M.TOWNS, p), s = live.grid && nearest(live.grid.pts, p);
  picked = spot = { lat: p.lat, lon: p.lon, n: p.n || (t && t.d < 5 ? t.x.n : s ? 'Cerca de ' + s.x.n : 'Este punto') }; drawPin(); render();
}
onInput('spot', el => { spot = places()[+el.value]; el.blur(); drawPin(); M.flyTo(spot, 6.5); render(); aim('.hours'); });
view('clima', {
  title: 'Clima', snap: 'peek', peek: 290, layers, legend: () => scale() + `<em id="wxst" role="status">${status()}</em>`,
  extra: () => `<select data-change="spot" aria-label="Lugar del pronóstico">${places().map((x, i) => `<option value="${i}" ${spot && x.n === spot.n ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}</select>`,
  enter() { const h = here(); if (!spot || spot.me) spot = h ? { n: 'Donde estás', lat: h.lat, lon: h.lon, me: 1 } : places()[0]; drawPin(); drawField(); M.fitIceland(); render(true); },
  leave() { stop(); want++; flow(null); M.drawPin(null); M.drawNums([]); },
  html() {
    if (!spot) return ''; settle();
    const f = pointForecast(spot), min = day === isoDay() ? nowHour() : 0;
    return `${f ? strip(f) : `<p class="note">${noFc()}</p>`}
      ${mode === 'obs' ? '' : `<div class="time"><button class="ic" data-act="play" aria-label="${playing ? 'Pausar' : 'Ver cómo cambia en el mapa'}">${playing ? '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>'}</button>
        <input type="range" min="${min}" max="23" value="${hour}" ${min === 23 ? 'disabled' : ''} data-input="step" aria-label="Hora del mapa"><output id="when">${dayLabel(when())} ${hUTC(when())}</output></div>`}
      ${chips('wxmode', [['wind', 'Viento'], ['gust', 'Ráfagas'], ['rain', 'Lluvia y nieve'], ['temp', 'Temperatura'], ['sky', 'Nubes'], ['obs', 'Medido ahora']], mode)}
      <p id="wxcr" class="note">${credit()}</p>
      ${warnHtml()}${f ? forecast(spot, { days: false }) : ''}${auroraHtml()}
      <h3>Unidad del viento</h3>${seg('unit', [['kmh', 'km/h'], ['ms', 'm/s, como los carteles']], unit())}
      <div class="row wrap"><button class="btn alt" data-act="fuentes">De dónde sale cada dato</button><a class="btn alt" href="https://en.vedur.is/" target="_blank" rel="noopener">Abrir Veður</a></div>`;
  }
});
act('unit', u => { setUnit(u); M.drawStations(); drawField(); emit('chips'); render(); });
act('wxmode', m => { mode = m; if (m === 'sky' && day === isoDay() && hour < 22 && nowHour() > 2) hour = 22; drawField(); relayer(); render(); });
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
    for (const n of [2, 3]) frame(mode, when() + n * HOUR).catch(() => {});
    if (hour < 23) { const wait = moveTo(hour + 1), r = range(); if (r) r.value = hour; await Promise.all([wait, new Promise(ok => setTimeout(ok, 500))]); if (state === 'fail') break; continue; }
    if (!setDay(isoDay(Date.parse(day) + DAY))) { setDay(isoDay()); break; }
    hour = 0; const wait = drawField(); render(); aim('.dstrip'); aim('.hours'); await wait;
  }
  if (playing === me) { stop(); drawField(); render(); }
});

/* ---------- alertas y auroras ---------- */
export function warnHtml() {
  const w = live.warnings;
  if (!w) return live.wxTried ? '<p class="note old">No se pudieron bajar las alertas de Veður. Mirá <a href="https://en.vedur.is/alerts" target="_blank" rel="noopener">vedur.is</a>.</p>' : '';
  if (!w.length) return '';
  return `<div class="warn">${SIGN.care}<div>${w.slice(0, 6).map(a => `<b>Alerta ${ALERT[a.color]}: ${esc(a.title.toLowerCase())}</b><small>${esc(a.area)}${a.from > Date.now() ? `, desde ${dayLabel(a.from)} ${hUTC(a.from)}` : ''}${a.to ? `, hasta ${dayLabel(a.to)} ${hUTC(a.to)}` : ''}</small><p lang="en">${esc(a.txt)}</p>`).join('')}<a href="https://en.vedur.is/alerts" target="_blank" rel="noopener">Ver en Veður</a></div></div>`;
}
function auroraHtml() {
  const a = spot && aurora(spot, day); if (!a) return '';
  return `<h3>Auroras, noche de ${day === isoDay() ? 'hoy' : dayName(day).toLowerCase()}</h3><div class="now"><span><b>${a.label}</b><small>Nubes ${a.cloud}% entre las 21 y las 2</small></span><span class="end">${a.kp == null ? '<small>Actividad solar: sin dato todavía</small>' : `Kp <b>${a.kp.toFixed(1).replace('.', ',')}</b><small>actividad solar</small>`}</span></div><button class="btn alt" data-act="skymap">Ver en el mapa dónde se despeja</button>`;
}
act('skymap', () => { stop(); mode = 'sky'; const a = aurora(spot, day); if (a && a.from + HOUR > Date.now()) { day = isoDay(a.from); hour = 22; } drawField(); relayer(); setSnap('peek'); M.fitIceland(); render(true); });
on('wx', () => { M.drawStations(); M.drawAlerts(live.warnings || []); });
on('runs', () => { if (current().name === 'clima' && !playing && mode !== 'obs' && runs[0] && shown?.ref !== runs[0].ref) drawField(); });
on('mapstyle', () => { if (shown && current().name === 'clima') paint(shown); });
