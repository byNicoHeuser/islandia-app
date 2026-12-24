// Clima: elegir lugar, día y hora una sola vez, y verlo igual en el mapa y en el panel.
import { $, $$, esc, on, emit, km, fmtKm, hUTC, hm, isoDay, dayLabel, ago, setUnit, unit, U, spd, windLvl, meanLvl, WIND_TXT, dirTxt, sunTimes, DIAS, pad2 } from './core.js';
import { live, nearest, pointForecast, placeGusts, gustIdx, aurora, hourIdx, ALERT, loadGusts } from './feeds.js';
import * as M from './map.js';
import { here, view, act, onInput, open, render, aim, current, relayer, setSnap, seg, lv, lvm, SIGN, wxIcon, arrow } from './ui.js';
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
    <p class="note">Viento en ${U()}. Pronóstico de Veður para ${esc(f.n)}, a ${fmtKm(f.km)}${f.e > 300 ? ` y a ${f.e} m de altura` : ''}, calculado ${ago(live.grid.run)}.${Date.parse(day) - Date.now() > 2 * DAY ? ' Tan lejos da un dato cada 3 o 6 horas y puede cambiar bastante.' : ''} ${G === undefined ? 'Bajando las ráfagas de Open-Meteo…' : G ? 'Ráfagas de Open-Meteo.' : 'No se pudieron bajar las ráfagas de Open-Meteo.'}</p>`;
}
act('wxday', d => { stop(); setDay(d); if (current().name === 'clima') { drawField(); relayer(); } render(); aim('.hours'); });
act('wxhour', h => { stop(); hour = +h; if (current().name === 'clima') { drawField(); relayer(); } render(); });

/* ---------- mapa del clima ---------- */
const field = () => mode === 'gust' ? live.gust : live.grid;
const fieldIdx = () => mode === 'gust' ? gustIdx(when()) : hourIdx(when());
export const drawField = () => { settle(); M.drawField(mode, fieldIdx()); };
const isNow = () => when() - Date.now() < HOUR;
const layers = () => ['alerts', 'alerts-line', ...(field() ? ['field', ...(mode === 'wind' || mode === 'gust' ? ['wind'] : mode === 'sky' ? [] : ['nums'])] : []), ...(mode === 'gust' && isNow() ? ['stations'] : [])];
const LEG = {
  wind: () => [`Viento, ${U()}`, ['#ffcf1f', `${spd(10)} fuerte`], ['#e0671c', `${spd(15)} muy fuerte`], ['#d3172f', `${spd(20)} peligroso`]],
  gust: () => [`Ráfagas, ${U()}`, ['#ffcf1f', `${spd(13)} fuerte`], ['#e0671c', `${spd(20)} muy fuerte`], ['#d3172f', `${spd(25)} peligroso`]],
  rain: () => ['Milímetros por hora', ['#1e50be', 'lluvia'], ['#6e46d2', 'nieve']],
  temp: () => ['Temperatura, °C', ['#508ce6', 'bajo cero'], ['#fabe6e', 'sobre cero']],
  sky: () => ['Nubes', ['#28c88c', 'despejado'], ['#6f7f89', 'nublado']]
};
export const legend = ([t, ...l]) => `<b>${t}</b>${l.map(([c, x]) => `<span><i style="--c:${c}"></i>${x}</span>`).join('')}`;

const places = () => { const h = here(), a = []; if (picked) a.push(picked); if (h) a.push({ n: 'Donde estás', lat: h.lat, lon: h.lon, me: 1 }); return [...a, ...dayStops().map(s => ({ n: s.n, lat: s.lat, lon: s.lon })), ...M.TOWNS].filter((x, i, l) => l.findIndex(y => y.n === x.n) === i); };
export function pickSpot(p) { // tocar el mapa en Clima cambia el lugar sin salir de la pantalla
  const t = nearest(M.TOWNS, p), s = live.grid && nearest(live.grid.pts, p);
  picked = spot = { lat: p.lat, lon: p.lon, n: p.n || (t && t.d < 5 ? t.x.n : s ? 'Cerca de ' + s.x.n : 'Este punto') }; M.drawPin(spot); render();
}
onInput('spot', el => { spot = places()[+el.value]; el.blur(); M.drawPin(spot.me ? null : spot); M.flyTo(spot, 6.5); render(); aim('.hours'); });
view('clima', {
  title: 'Clima', snap: 'peek', peek: 290, layers, legend: () => legend(LEG[mode]()),
  extra: () => `<select data-change="spot" aria-label="Lugar del pronóstico">${places().map((x, i) => `<option value="${i}" ${spot && x.n === spot.n ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}</select>`,
  enter() { const h = here(); if (!spot || spot.me) spot = h ? { n: 'Donde estás', lat: h.lat, lon: h.lon, me: 1 } : places()[0]; drawField(); M.drawPin(spot.me ? null : spot); M.fitIceland(); render(true); },
  leave() { stop(); M.drawPin(null); },
  html() {
    if (!spot) return ''; settle();
    const f = pointForecast(spot), g = field(), tried = mode === 'gust' ? live.gustTried : live.gridTried, min = day === isoDay() ? nowHour() : 0;
    return `${f ? strip(f) : `<p class="note">${noFc()}</p>`}
      <div class="time"><button class="ic" data-act="play" aria-label="${playing ? 'Pausar' : 'Ver cómo cambia en el mapa'}">${playing ? '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>'}</button>
        <input type="range" min="${min}" max="23" value="${hour}" ${min === 23 ? 'disabled' : ''} data-input="step" aria-label="Hora del mapa"><output id="when">${dayLabel(when())} ${hUTC(when())}</output></div>
      ${seg('wxmode', [['wind', 'Viento'], ['gust', 'Ráfagas'], ['rain', 'Lluvia'], ['temp', 'Temp.'], ['sky', 'Nubes']], mode)}
      ${!g && tried ? '<p class="note old">No se pudo bajar esta capa del mapa.</p><button class="btn alt" data-act="reload">Probar de nuevo</button>' : !g ? '<p class="note">Bajando el mapa…</p>' : fieldIdx() < 0 ? '<p class="note old">No hay datos del mapa para esa hora.</p>' : ''}
      ${warnHtml()}${f ? forecast(spot, { days: false }) : ''}${auroraHtml()}
      <h3>Unidad del viento</h3>${seg('unit', [['kmh', 'km/h'], ['ms', 'm/s, como los carteles']], unit())}
      <div class="row wrap"><button class="btn alt" data-act="fuentes">De dónde sale cada dato</button><a class="btn alt" href="https://en.vedur.is/" target="_blank" rel="noopener">Abrir Veður</a></div>`;
  }
});
act('unit', u => { setUnit(u); M.drawStations(); drawField(); emit('chips'); render(); });
act('wxmode', m => { mode = m; if (m === 'gust' && !live.gust) loadGusts(); if (m === 'sky' && day === isoDay() && hour < 22 && nowHour() > 2) hour = 22; drawField(); relayer(); render(); });
function moveTo(h) {
  const was = isNow(); hour = h; drawField(); if (was !== isNow()) relayer();
  const o = $('#when'); if (o) o.textContent = `${dayLabel(when())} ${hUTC(when())}`;
  const cols = $$('.hours [data-t]'); if (cols.length) { const c = cols.reduce((a, b) => Math.abs(b.dataset.t - when()) < Math.abs(a.dataset.t - when()) ? b : a); cols.forEach(x => x.setAttribute('aria-pressed', x === c)); aim('.hours'); }
}
onInput('step', el => { stop(); moveTo(+el.value); });
function stop() { if (playing) { clearInterval(playing); playing = null; } }
act('play', () => {
  if (playing) stop(); else playing = setInterval(() => {
    if (current().name !== 'clima' || document.hidden) return stop();
    if (hour < 23) { moveTo(hour + 1); const r = $('input[type=range]', $('#body')); if (r) r.value = hour; return; }
    const next = isoDay(Date.parse(day) + DAY); if (!setDay(next)) { stop(); setDay(isoDay()); } else hour = 0;
    drawField(); render(); aim('.dstrip'); aim('.hours');
  }, 550);
  render();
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
on('wx', () => { M.drawStations(); M.drawAlerts(live.warnings || []); if (field()) drawField(); if (current().name === 'clima') relayer(); });
