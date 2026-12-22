// Herramientas del mapa: Rutas, Clima, Parking, Cerca, un lugar, el camino y SOS.
import { $, esc, store, on, km, fmtKm, fmtDur, plural, hUTC, hm, dayLabel, isoDay, ago, toast, copy, navUrl, appleUrl, windLvl, meanLvl, WIND_TXT, dirTxt, sunTimes, DIAS, inIceland, emit, pad2 } from './core.js';
import { live, COND, roadsStale, nearest, pointForecast, placeGusts, gustIdx, aurora, hourIdx, gridAt, SERV, ALERT, loadServices, campShut, loadRoads, searchPlaces } from './feeds.js';
import * as M from './map.js';
import { state, here, view, act, onInput, open, back, render, current, relayer, setSnap, seg, chips, lv, lvm, SIGN } from './ui.js';
import { route, analyze, routeGusts } from './route.js';
import { trip, dayIndex, dayStops } from './trip.js';

const from = () => here() || M.center();
const dist = p => { const h = here(); return h ? fmtKm(km(h, p)) : ''; };
const go = p => `<a class="btn" href="${navUrl(p)}" target="_blank" rel="noopener">Navegar</a>`;
// encuadra donde estás y lo más cercano, para ver opciones sin mover el mapa
const fitNear = list => { const h = here(); if (h) M.fit([h, ...list.slice().sort((a, b) => km(h, a) - km(h, b)).slice(0, 4)].map(p => [p.lon, p.lat])); };
const place = p => { open('lugar', p); };

/* ================= RUTAS ================= */
const camPic = (c, s = c.shots[0]) => `<button class="cam" data-act="cam:${esc(c.id)}"><img loading="lazy" src="${esc(s.url)}" alt="" data-cam><span>${esc(c.n)}</span></button>`;
let onlyBad = store.get('onlyBad', false);
view('rutas', {
  title: 'Estado de rutas', snap: 'peek', layers: () => ['roads', 'roads-case', 'roads-closed', 'points', 'cams'],
  html() {
    if (!live.roads) return `<p class="lead">${live.roadsTried ? 'No se pudo bajar el estado de rutas.' : 'Bajando el estado de rutas…'}</p><div class="row wrap"><button class="btn" data-act="reload">Probar de nuevo</button><a class="btn alt" href="https://umferdin.is/en" target="_blank" rel="noopener">Abrir Umferðin</a></div>`;
    const seen = live.roads.filter(r => r.geo && r.geo.some(l => l.some((c, i) => i % 3 === 0 && M.inView({ lat: c[0], lon: c[1] }))));
    const shut = seen.filter(r => r.sev >= 8), bad = seen.filter(r => r.sev >= 2 && r.sev < 8), pts = live.points.filter(M.inView), cams = live.cams.filter(M.inView);
    const me = from(); cams.sort((a, b) => km(me, a) - km(me, b));
    const list = [...shut, ...bad];
    return `<div class="tally"><div class="${shut.length ? 'bad' : ''}"><b>${shut.length}</b> ${shut.length === 1 ? 'cerrada' : 'cerradas'}</div><div><b>${bad.length}</b> con hielo o nieve</div><div><b>${seen.length - list.length}</b> sin problemas</div></div>
      <p class="note ${roadsStale() ? 'old' : ''}">En lo que ves del mapa. Vegagerðin, ${ago(live.roadsT)}.${roadsStale() ? ' Puede haber cambiado: confirmá en <a href="https://umferdin.is/en" target="_blank" rel="noopener">Umferðin</a>.' : ''}</p>
      <button class="switch" role="switch" aria-checked="${onlyBad}" data-act="onlybad"><span>Mostrar solo rutas con problemas</span><i></i></button>
      ${cams.length ? `<h3>Cámaras en esta zona</h3><div class="strip cams">${cams.slice(0, 12).map(c => camPic(c)).join('')}</div>` : ''}
      ${list.length ? `<h3>Para tener en cuenta</h3><ul class="list">${list.slice(0, 40).map(r => `<li><button data-act="road:${r.id}"><i class="sw" style="--c:${r.color}"></i><span><b>${esc(r.name)}</b><small>${esc(r.label)}${r.extra ? ', ' + esc(r.extra) : ''}</small></span></button></li>`).join('')}</ul>${list.length > 40 ? `<p class="note">Hay ${list.length - 40} más. Acercá el mapa para verlos.</p>` : ''}` : ''}
      ${pts.length ? `<h3>Avisos</h3><ul class="list">${pts.slice(0, 20).map(p => `<li><button data-act="point:${live.points.indexOf(p)}"><i class="sw" style="--c:#ffcf1f"></i><span><b>${esc(p.label)}</b><small>${esc(p.txt)}</small></span></button></li>`).join('')}</ul>` : ''}
      <details><summary>Qué significa cada color</summary><div class="legend">${Object.entries(COND).filter(([k]) => !/^OFAERT_ANNAD$/.test(k)).map(([, c]) => `<span><i style="--c:${c[1]}"></i>${c[0]}</span>`).join('')}</div></details>
      <div class="row wrap"><a class="btn alt" href="https://umferdin.is/en" target="_blank" rel="noopener">Umferðin</a><a class="btn alt" href="tel:1777">Llamar al 1777</a></div>`;
  }
});
act('onlybad', () => { onlyBad = !onlyBad; store.set('onlyBad', onlyBad); drawRoads(); render(); });
export const drawRoads = () => M.drawRoads(onlyBad && live.roads ? live.roads.filter(r => r.sev >= 2) : null);
act('reload', () => { toast('Actualizando…'); emit('refresh'); });
act('road', id => {
  const r = (live.roads || []).find(x => String(x.id) === String(id)); if (!r) return;
  const c = (r.geo || []).flat(); if (c.length) M.fit(c.map(x => [x[1], x[0]]), 11);
  open('tramo', { r, mid: c.length ? { lat: c[c.length >> 1][0], lon: c[c.length >> 1][1] } : null });
});
view('tramo', {
  title: a => a.r.name, snap: 'peek',
  html({ r, mid }) {
    const cams = mid ? live.cams.map(c => ({ c, d: Math.min(...r.geo.flat().map(g => km(c, { lat: g[0], lon: g[1] }))) })).filter(x => x.d < 3).map(x => x.c) : [];
    const s = mid && nearest(live.stations, mid);
    return `<p class="lead"><i class="sw" style="--c:${r.color}"></i>${esc(r.label)}${r.extra ? ', ' + esc(r.extra) : ''}</p>
      ${s && s.d < 30 ? stationLine(s) : ''}
      ${cams.length ? `<div class="strip cams">${cams.map(c => camPic(c)).join('')}</div>` : ''}
      ${mid ? `<div class="row wrap"><button class="btn" data-act="check:${mid.lat}:${mid.lon}:${encodeURIComponent(r.name)}">¿Cómo está el camino hasta acá?</button></div>` : ''}<p class="note">Vegagerðin, ${ago(live.roadsT)}.</p>`;
  }
});
act('point', i => { const p = live.points[i]; if (p) { M.flyTo(p, 10); open('aviso', p); } });
view('aviso', { title: a => a.label, snap: 'peek', html: a => `<p class="lead">${esc(a.txt || 'Vegagerðin marcó un aviso en este punto.')}</p><p class="note">Vegagerðin, ${ago(live.roadsT)}.</p>` });

act('cam', id => { const c = live.cams.find(x => x.id === id); if (c) { M.flyTo(c, 10); open('camara', c); } });
view('camara', {
  title: a => a.n, snap: 'mid',
  html(c) {
    const s = nearest(live.stations, c);
    return `<div class="shots">${c.shots.map(x => `<figure><img src="${esc(x.url)}${x.url.includes('?') ? '&' : '?'}t=${Math.floor(Date.now() / 3e5)}" alt="Cámara ${esc(c.n)} ${esc(x.txt)}" data-cam><figcaption>${esc(x.txt)}</figcaption></figure>`).join('')}</div>
      ${s && s.d < 15 ? stationLine(s) : ''}<div class="row wrap"><button class="btn" data-act="check:${c.lat}:${c.lon}:${encodeURIComponent(c.n)}">¿Cómo está el camino hasta acá?</button></div><p class="note">Imagen de Vegagerðin. De noche puede verse oscura.</p>`;
  }
});
document.addEventListener('error', e => { if (e.target.dataset?.cam !== undefined) e.target.closest('.cam, figure')?.classList.add('off'); }, true);
const stationLine = ({ x, d }) => `<div class="meas"><span>Medido en <b>${esc(x.n)}</b>, a ${fmtKm(d)}<small>${hUTC(x.time)}</small></span><span>${x.t == null ? '' : `<b>${Math.round(x.t)}°</b>`} ráfagas ${lv(x.fg ?? x.f)}${x.road == null ? '' : `<small>Asfalto ${Math.round(x.road)}°${x.road <= 0 ? ', puede haber hielo' : ''}</small>`}</span></div>`;

/* ================= CLIMA ================= */
let mode = 'wind', step = 0, playing = null, spot = null;
const t0 = () => Math.floor(Date.now() / 3600e3) * 3600e3;
const when = () => t0() + step * 3600e3;
const wxLayers = () => ['alerts', 'alerts-line', ...((mode === 'gust' ? live.gust : live.grid) ? ['field', ...(mode === 'wind' || mode === 'gust' ? ['wind'] : [])] : []), ...(mode === 'gust' && step === 0 ? ['stations'] : [])];
const LEG = { wind: ['#ffcf1f', 'fuerte, 10', '#e0671c', 'muy fuerte, 15', '#d3172f', 'peligroso, 20 m/s'], gust: ['#ffcf1f', 'fuerte, 13', '#e0671c', 'muy fuerte, 20', '#d3172f', 'peligroso, 25 m/s'], rain: ['#1e50be', 'lluvia', '#6e46d2', 'nieve'], sky: ['#28c88c', 'despejado', '#8c9ba5', 'nublado'] };
view('clima', {
  title: 'Clima en el mapa', snap: 'peek', layers: wxLayers,
  enter() { step = Math.min(step, 47); drawField(); M.zoomOut(6.4); const p = here(); if (p) loadSpot(p, 'Donde estás'); else loadSpot(dayStops()[0] || M.TOWNS[0]); },
  html() {
    const g = mode === 'gust' ? live.gust : live.grid, i = fieldIdx(), t = when(), L = LEG[mode], tried = mode === 'gust' ? live.gustTried : live.gridTried;
    return `${seg('wxmode', [['wind', 'Viento'], ['gust', 'Ráfagas'], ['rain', 'Lluvia'], ['sky', 'Cielo']], mode)}
      ${g ? `<div class="time"><button class="ic" data-act="play" aria-label="${playing ? 'Pausar' : 'Ver cómo cambia'}">${playing ? '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>'}</button>
        <input type="range" min="0" max="47" value="${step}" data-input="step" aria-label="Hora del pronóstico"><output id="when">${dayLabel(t)} ${hUTC(t)}</output></div>
        <div class="legend tight">${[0, 2, 4].filter(k => L[k]).map(k => `<span><i style="--c:${L[k]}"></i>${L[k + 1]}</span>`).join('')}</div>${i < 0 ? '<p class="note old">Este pronóstico guardado ya no cubre esa hora. Conectate para actualizarlo.</p>' : ''}` : tried ? '<p class="lead">No se pudo bajar el pronóstico del mapa.</p><button class="btn alt" data-act="reload">Probar de nuevo</button>' : '<p class="lead">Bajando el pronóstico…</p>'}
      <p class="note">${mode === 'gust' ? `Ráfagas previstas por <b>Open-Meteo</b>${g ? ', ' + ago(g.t) : ''}: Veður no las publica. Es una estimación entre puntos separados por unos 45 km.${step === 0 ? ' Etiquetas de color, al acercarte: ráfagas medidas.' : ''}` : `${mode === 'wind' ? 'Viento medio previsto' : 'Pronóstico'} de <b>Veður</b>${live.grid ? `, de las ${hUTC(live.grid.run)}` : ''}.`}</p>
      ${warnHtml()}${spotHtml()}${auroraHtml()}
      <p class="note">Pronóstico, mediciones y alertas de Veðurstofa Íslands${live.grid ? `, pronóstico copiado ${ago(live.grid.t)}` : ''}. Ráfagas previstas de Open-Meteo. Actividad solar de NOAA. Detalle oficial en <a href="https://en.vedur.is/" target="_blank" rel="noopener">vedur.is</a>.</p>`;
  }
});
const fieldIdx = () => mode === 'gust' ? gustIdx(when()) : hourIdx(when());
const drawField = () => { M.drawField(mode, fieldIdx()); };
act('wxmode', m => { mode = m; if (m === 'sky' && step === 0) { const h = new Date().getUTCHours(); step = h < 2 ? 0 : (22 - h + 24) % 24; } drawField(); relayer(); render(true); });
function moveTo(v) { const was = step === 0; step = v; drawField(); if (was !== (step === 0)) relayer(); const o = $('#when'); if (o) o.textContent = `${dayLabel(when())} ${hUTC(when())}`; }
onInput('step', el => moveTo(+el.value));
act('play', () => { if (playing) { clearInterval(playing); playing = null; } else playing = setInterval(() => { if (current().name !== 'clima' || document.hidden) { clearInterval(playing); playing = null; return; } moveTo((step + 1) % 48); const r = $('input[type=range]', $('#body')); if (r) r.value = step; }, 550); render(true); });
export function warnHtml() {
  const w = live.warnings;
  if (!w) return live.wxTried ? '<p class="note old">No se pudieron bajar las alertas de Veður. Mirá <a href="https://en.vedur.is/alerts" target="_blank" rel="noopener">vedur.is</a>.</p>' : '';
  if (!w.length) return '';
  return `<div class="warn">${SIGN.care}<div>${w.slice(0, 6).map(a => `<b>Alerta ${ALERT[a.color]}: ${esc(a.title.toLowerCase())}</b><small>${esc(a.area)}${a.from > Date.now() ? `, desde ${dayLabel(a.from)} ${hUTC(a.from)}` : ''}${a.to ? `, hasta ${dayLabel(a.to)} ${hUTC(a.to)}` : ''}</small><p lang="en">${esc(a.txt)}</p>`).join('')}<a href="https://en.vedur.is/alerts" target="_blank" rel="noopener">Ver en Veður</a></div></div>`;
}
function loadSpot(p, name) { spot = { ...p, n: name || p.n || 'Este lugar' }; render(); }
const fcFrom = f => `Veður para ${esc(f.n)}, a ${fmtKm(f.km)}${f.e > 300 ? ` y a ${f.e} m de altura` : ''}`;
const gustNote = g => g === undefined ? 'Bajando las ráfagas de Open-Meteo…' : g ? 'Ráfagas: Open-Meteo, para este punto.' : 'No se pudieron bajar las ráfagas de Open-Meteo.';
function hours(f, G, n = 24) {
  const l = f.steps.filter(x => x.t < t0() + n * 3600e3), max = Math.max(20, ...l.map(x => x.f));
  return `<div class="key"><span>Arriba, viento medio (Veður)</span>${G ? '<span>Abajo, ráfagas (Open-Meteo)</span>' : ''}</div><div class="strip hours" role="list">${l.map(x => `<div role="listitem"><small>${hUTC(x.t)}</small><b>${x.c == null ? '' : Math.round(x.c) + '°'}</b><span class="col"><i class="b${meanLvl(x.f)}" style="height:${100 * x.f / max}%"></i></span>${lvm(x.f)}${G ? `<span class="gu">${G.get(x.t) == null ? '' : lv(G.get(x.t))}</span>` : ''}<small>${x.r ? x.r.toFixed(1).replace('.', ',') + ' mm' : ''}</small></div>`).join('')}</div>`;
}
const noFc = () => live.grid ? 'Veður no tiene una estación con pronóstico a menos de 40 km, o la copia guardada ya venció.' : live.gridTried ? 'No se pudo bajar el pronóstico de Veður.' : 'Bajando pronóstico…';
function spotHtml() {
  if (!spot) return '';
  const f = pointForecast(spot); if (!f) return `<h3>${esc(spot.n)}</h3><p class="note">${noFc()}</p>`;
  const c = f.now, s = nearest(live.stations, spot), dir = dirTxt(c.d), G = placeGusts(spot), g0 = G && G.get(c.t), top = day => G ? Math.max(-1, ...[...G].filter(([t, v]) => v != null && t >= c.t && isoDay(t) === day).map(x => x[1])) : -1;
  return `<h3>${esc(spot.n)}</h3>
    <div class="now"><b class="big">${c.c == null ? '' : Math.round(c.c) + '°'}</b><span><b>${esc(c.w)}</b><small>previsto para las ${hUTC(c.t)}</small></span><span class="end">viento ${lvm(c.f)} m/s<small>${dir ? 'del ' + dir : 'sin dirección fija'}</small>${g0 == null ? '' : `ráfagas ${lv(g0)} m/s`}</span></div>
    <p class="note">${WIND_TXT[Math.max(meanLvl(c.f), windLvl(g0))]}. Pronóstico de ${fcFrom(f)}. ${gustNote(G)}</p>
    ${s && s.d < 40 ? stationLine(s) : ''}
    <h3>Próximas 24 horas, viento en m/s</h3>${hours(f, G)}
    <h3>Próximos días</h3><ul class="days">${f.days.map((d, i) => `<li><b>${d.day === isoDay() ? 'Hoy' : DIAS[new Date(d.day).getUTCDay()] + ' ' + new Date(d.day).getUTCDate()}</b><span>${esc(d.w)}</span><span>${Math.round(d.min)}° a ${Math.round(d.max)}°</span><span class="two">${lvm(d.f)}${top(d.day) < 0 ? '' : lv(top(d.day))}</span></li>`).join('')}</ul>
    <p class="note">El primer número es el viento medio más fuerte del día (Veður)${G ? '; el segundo, la ráfaga más fuerte (Open-Meteo, hasta 7 días)' : ''}. Después del tercer día Veður da un dato cada 3 o 6 horas.</p>`;
}
function auroraHtml() {
  if (!spot) return ''; const a = aurora(spot); if (!a) return '';
  return `<h3>Auroras esta noche</h3><div class="now"><span><b>${a.label}</b><small>Nubes ${a.cloud}% entre las 21 y las 2</small></span><span class="end">${a.kp == null ? '' : `Kp <b>${a.kp.toFixed(1).replace('.', ',')}</b>`}</span></div><button class="btn alt" data-act="skymap">Ver dónde se despeja</button>`;
}
act('skymap', () => { mode = 'sky'; const a = aurora(spot); step = Math.max(0, Math.min(47, Math.round(((a ? a.from : Date.now()) + 3600e3 - t0()) / 3600e3))); if (current().name !== 'clima') open('clima', {}, { to: 'peek' }); drawField(); relayer(); setSnap('peek'); M.fitIceland(); render(true); });

/* ================= PARKING ================= */
const DUR = [30, 60, 120, 180, 240, 480];
let dur = store.get('pdur', 60), tmrs = [];
const plate = () => store.get('plate', '');
const parkIdx = p => ISL.parkings.indexOf(p);
function timer() {
  const k = store.get('park', null); if (!k || !k.start) return '';
  const left = k.start + k.mins * 6e4 - Date.now(), a = Math.abs(left);
  return `<div class="timer ${left < 0 ? 'over' : left < 6e5 ? 'soon' : ''}"><div><small>${left < 0 ? 'Se venció en' : 'Te queda en'} ${esc(k.name || 'el parking')}</small><b id="clock">${Math.floor(a / 36e5)}:${pad2(Math.floor(a / 6e4) % 60)}:${pad2(Math.floor(a / 1e3) % 60)}</b></div>
    <div class="row wrap"><button class="btn alt" data-act="pext:15">+15 min</button><button class="btn alt" data-act="pext:60">+1 h</button>${k.lat ? `<a class="btn" href="${navUrl(k, 'walking')}" target="_blank" rel="noopener">Ir al auto</a>` : ''}<button class="btn alt" data-act="pstop">Terminar</button></div></div>`;
}
view('parking', {
  title: 'Parkings pagos', snap: 'mid', layers: () => ['parks'],
  enter: () => fitNear(ISL.parkings),
  html() {
    const f = from(), l = ISL.parkings.map(p => ({ p, d: km(f, p) })).sort((a, b) => a.d - b.d);
    return `${timer()}<form class="inline" data-submit="plate"><label>Patente de la van<input name="p" value="${esc(plate())}" placeholder="AB123" autocapitalize="characters" autocomplete="off" data-change="plate"></label></form>
      <p class="note">Al pagar, la app copia la patente para que solo tengas que pegarla.</p>
      <h3>${here() ? 'Más cerca tuyo' : 'Más cerca del centro del mapa'}</h3>
      <ul class="list">${l.map(({ p, d }) => `<li><button data-act="park:${parkIdx(p)}"><span class="pp">P</span><span><b>${esc(p.n)}</b><small>${esc(p.price)}</small></span><em>${fmtKm(d)}</em></button></li>`).join('')}</ul>
      <p class="note">Precios de fines de 2026. Si el cartel dice otra cosa, vale el cartel.</p>`;
  }
});
onInput('plate', el => { const v = (el.value ?? el.elements?.p.value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''); store.set('plate', v); if (el.elements) el.elements.p.blur(); toast(v ? 'Patente guardada' : 'Patente borrada'); });
act('park', i => { const p = ISL.parkings[i]; M.flyTo(p, 11); open('pago', { i: +i }); });
view('pago', {
  title: a => ISL.parkings[a.i].n, snap: 'mid',
  html({ i }) {
    const p = ISL.parkings[i], k = store.get('park', null);
    return `<p class="lead">${esc(p.price)}</p>${p.note ? `<p>${esc(p.note)}</p>` : ''}
      ${p.apps.length ? `<h3>1. Pagá</h3><div class="row wrap">${p.apps.map(a => { const x = ISL.payApps[a]; return x.url ? `<a class="btn" href="${x.url}" target="_blank" rel="noopener" data-act="pay">Pagar con ${esc(x.name)}</a>` : `<span class="tagx">${a === 'maquina' ? 'También en la máquina del lugar' : 'Se paga en el lugar'}</span>`; }).join('')}</div><p class="note">${plate() ? `Se copia la patente ${esc(plate())}.` : 'Cargá la patente en Parking y se copia sola.'}</p>` : ''}
      <h3>${p.apps.length ? '2. Poné el recordatorio' : 'Recordatorio'}</h3>${chips('pdur', DUR.map(m => [m, m < 60 ? m + ' min' : m / 60 + ' h']), dur)}
      <button class="btn" data-act="pstart:${i}">${k ? 'Reemplazar el recordatorio' : 'Avisarme 10 min antes'}</button>
      <p class="note">Guarda dónde dejaste el auto. El aviso suena con la app abierta: para algo largo, poné también una alarma.</p>
      <div class="row wrap">${go(p)}<button class="btn alt" data-act="check:${p.lat}:${p.lon}:${encodeURIComponent(p.n)}">¿Cómo está el camino?</button></div>`;
  }
});
act('pay', () => { if (plate()) copy(plate(), 'Patente copiada'); });
act('pdur', m => { dur = +m; store.set('pdur', dur); render(); });
act('pstart', i => {
  const p = ISL.parkings[i], h = here(), at = h && km(h, p) < 2 ? h : p;
  store.set('park', { start: Date.now(), mins: dur, lat: at.lat, lon: at.lon, name: p.n });
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  parkChanged(); open('parking', {}, { to: 'mid' }); toast('Recordatorio activado');
});
act('pext', m => { const k = store.get('park'); if (!k) return; k.mins += +m; store.set('park', k); parkChanged(); render(); });
act('pstop', () => { store.del('park'); parkChanged(); render(); });
function notify(t) {
  try { if ('Notification' in window && Notification.permission === 'granted') navigator.serviceWorker?.ready.then(r => r.showNotification('Ísland', { body: t, icon: 'icon-192.png', tag: 'park' })); } catch {}
  navigator.vibrate?.([300, 150, 300]); toast(t);
}
export function parkChanged() {
  tmrs.forEach(clearTimeout); tmrs = []; const k = store.get('park', null); M.drawCar(k); emit('chips'); if (!k) return;
  const end = k.start + k.mins * 6e4, a = end - 6e5 - Date.now(), b = end - Date.now();
  if (a > 0) tmrs.push(setTimeout(() => notify('Te quedan 10 minutos de parking'), a)); if (b > 0) tmrs.push(setTimeout(() => notify('Se terminó el tiempo de parking'), b));
}
export function tick() { if (current().name === 'parking' && store.get('park', null)) { const c = $('#clock'); if (c) { const d = document.createElement('div'); d.innerHTML = timer(); c.textContent = $('#clock', d).textContent; } } }

/* ================= CERCA ================= */
let kind = store.get('kind', 'fuel'); if (kind === 'camp') kind = 'fuel';
view('cerca', {
  title: 'Cerca', snap: 'mid', layers: () => ['services'],
  enter() { M.drawServices(kind); if (!live.services) loadServices(); else fitNear(live.services.filter(s => s.k === kind)); },
  html() {
    const f = from(), l = (live.services || []).map((s, i) => ({ s, i })).filter(x => x.s.k === kind).map(x => ({ ...x, d: km(f, x.s) })).sort((a, b) => a.d - b.d).slice(0, 25);
    return `${chips('kind', Object.entries(SERV), kind)}
      ${live.services ? l.length ? `<ul class="list">${l.map(({ s, i, d }) => `<li><button data-act="serv:${i}"><svg class="pic" viewBox="0 0 28 28"><rect width="28" height="28" rx="6" fill="${kind === 'health' ? '#c4152b' : '#1457a8'}"/>${M.PICTO[kind]}</svg><span><b>${esc(s.n || SERV[kind])}</b><small>${esc([s.x, s.h].filter(Boolean).join(', '))}</small></span><em>${fmtKm(d)}</em></button></li>`).join('')}</ul>` : '<p class="lead">No hay ninguno cargado.</p>' : live.servTried ? '<p class="lead">No se pudo bajar la lista.</p><button class="btn" data-act="servload">Probar de nuevo</button>' : '<p class="lead">Bajando la lista de toda Islandia. Queda guardada para usarla sin señal.</p>'}
      <p class="note">${here() ? 'Ordenado por distancia desde donde estás.' : 'Ordenado desde el centro del mapa.'} Datos de OpenStreetMap; en invierno confirmá los horarios.</p>`;
  }
});
act('kind', k => { if (k === 'camp') return open('campings'); kind = k; store.set('kind', k); M.drawServices(k); render(true); fitNear((live.services || []).filter(s => s.k === k)); });
act('servload', () => { live.servTried = false; render(); loadServices(true); });
act('serv', i => { const s = live.services[i]; if (!s) return; M.flyTo(s, 12); place({ lat: s.lat, lon: s.lon, n: s.n || SERV[s.k], serv: s }); });

/* ================= CAMPINGS DE INVIERNO ================= */
const camp = id => ISL.winterCamps.find(c => c.id === id), CHECKED = ISL.CAMPS_CHECKED.split('-').reverse().map(Number).join('/');
const campPic = ok => ok ? `<svg class="pic" viewBox="0 0 28 28"><rect width="28" height="28" rx="6" fill="#1457a8"/>${M.PICTO.camp}</svg>` : `<svg class="pic" viewBox="0 0 28 28"><rect x="1" y="1" width="26" height="26" rx="6" fill="#fff" stroke="#1457a8" stroke-width="2" stroke-dasharray="3 2.200"/>${M.PICTO.camp.replaceAll('#fff', '#1457a8')}</svg>`;
const campLink = w => /parka\.is/.test(w) ? 'Ver y reservar en Parka' : /campeasy/.test(w) ? 'Ver ficha en CampEasy' : /ferdalag|\/\/www\.(east|west|northiceland)\./.test(w) ? 'Ficha oficial de turismo' : 'Página oficial';
const campSays = c => c.ok ? 'Abre en invierno' : 'Sin confirmar: llamá antes';
const campRow = (c, sub, f) => `<li><button data-act="camp:${c.id}">${campPic(c.ok)}<span><b>${esc(c.n)}</b><small>${esc(sub)}</small></span><em>${f ? fmtKm(km(f, c)) : ''}</em></button></li>`;
const openCamps = () => ISL.winterCamps.filter(c => !campShut(c));
// aviso para las noches del viaje que caen en un camping cerrado o dudoso
export function nightWarn(i) {
  const d = trip().days[i], c = d && ISL.campings.find(x => x.bad && (d.sleep || '').includes(x.key)); if (!c) return '';
  return `<div class="campbad"><b>${esc(c.n)} puede estar cerrado</b><p>${esc(c.bad)} <a href="${esc(c.src)}" target="_blank" rel="noopener">Ver la fuente</a></p><ul class="list">${c.alt.map(camp).filter(x => x && !campShut(x, Date.parse(trip().start) + i * 864e5)).map(x => campRow(x, campSays(x))).join('')}</ul></div>`;
}
view('campings', {
  title: 'Campings en invierno', snap: 'mid', layers: () => ['camps'],
  enter() { const l = openCamps(); M.drawCamps(l); if (here()) fitNear(l); else M.fitIceland(); },
  html() {
    const f = from(), by = l => l.sort((a, b) => km(f, a) - km(f, b)), shut = by(ISL.winterCamps.filter(c => campShut(c)));
    return `<ul class="list">${by(openCamps()).map(c => campRow(c, campSays(c), f)).join('')}</ul>
      ${shut.length ? `<h3>Cerrados hoy, no están en el mapa</h3><ul class="list">${shut.map(c => campRow(c, campShut(c), f)).join('')}</ul>` : ''}
      <p class="note">Apertura revisada a mano el ${CHECKED}. ${live.camps ? `Los que usan Parka se comparan además con su estado allí, copiado ${ago(live.camps.t)}.` : 'No se pudo bajar el estado del día de Parka.'} No hay una fuente en vivo para todos: llamá antes de contar con uno.</p>`;
  }
});
act('campings', () => current().name === 'campings' ? back() : open('campings'));
view('camping', {
  title: a => a.n, snap: 'mid', layers: () => ['camps'], enter(a) { M.drawPin(a); }, leave: () => M.drawPin(null),
  html(c) {
    const shut = campShut(c), st = live.camps && c.p && live.camps.s[c.p];
    return `<p class="lead">${shut ? esc(shut) : campSays(c)}</p>
      <p>${c.ok ? `Lo informa ${esc(c.src)}` : `Lo listan ${esc(c.src)}, pero no encontré confirmación del camping`}. Revisado el ${CHECKED}.${st === 'open' ? ` En Parka figura abierto (${ago(live.camps.t)}).` : ''}</p>
      ${c.note ? `<p>${esc(c.note)}</p>` : ''}
      <a class="btn main" href="${esc(c.w)}" target="_blank" rel="noopener">${campLink(c.w)}</a>
      ${campLink(c.w) === 'Página oficial' ? '' : '<p class="note">No encontré una página propia de este camping.</p>'}
      <div class="row wrap">${c.ph ? `<a class="btn alt" href="tel:${c.ph.replace(/ /g, '')}">Llamar</a>` : ''}${go(c)}<button class="btn alt" data-act="check:${c.lat}:${c.lon}:${encodeURIComponent(c.n)}">¿Cómo está el camino?</button></div>
      ${c.ph ? `<p class="note">${esc(c.ph)}</p>` : ''}`;
  }
});
act('camp', id => { const c = camp(id); if (!c) return; M.drawCamps(openCamps()); M.flyTo(c, 10); open('camping', c); });
on('camps', () => { if (['campings', 'camping'].includes(current().name)) { M.drawCamps(openCamps()); render(); } });

/* ================= UN LUGAR ================= */
view('lugar', {
  title: a => a.n || 'Este punto', snap: 'mid',
  enter: a => M.drawPin(a),
  leave: () => M.drawPin(null),
  html(a) {
    const near = (live.roads || []).filter(r => r.geo).map(r => ({ r, d: Math.min(...r.geo.map(l => Math.min(...l.map(c => Math.abs(c[0] - a.lat) < .3 ? km(a, { lat: c[0], lon: c[1] }) : 99)))) })).filter(x => x.d < 8).sort((x, y) => x.d - y.d).slice(0, 2);
    const cam = nearest(live.cams, a), pk = nearest(ISL.parkings, a), fu = nearest((live.services || []).filter(s => s.k === 'fuel'), a), f = pointForecast(a), G = placeGusts(a), s = a.serv;
    const rows = [
      ...near.map(({ r }) => `<li><button data-act="road:${r.id}"><i class="sw" style="--c:${r.color}"></i><span><b>${esc(r.name)}</b><small>${esc(r.label)}${r.extra ? ', ' + esc(r.extra) : ''}</small></span></button></li>`),
      pk && pk.d < 3 ? `<li><button data-act="park:${parkIdx(pk.x)}"><span class="pp">P</span><span><b>${esc(pk.x.n)}</b><small>${esc(pk.x.price)}</small></span><em>${fmtKm(pk.d)}</em></button></li>` : '',
      fu && !(s && s.k === 'fuel') ? `<li><button data-act="serv:${live.services.indexOf(fu.x)}"><svg class="pic" viewBox="0 0 28 28"><rect width="28" height="28" rx="6" fill="#1457a8"/>${M.PICTO.fuel}</svg><span><b>${esc(fu.x.n || 'Nafta')}</b><small>Nafta más cercana</small></span><em>${fmtKm(fu.d)}</em></button></li>` : ''
    ].join('');
    return `${dist(a) ? `<p class="note">A ${dist(a)} de donde estás, en línea recta.</p>` : ''}
      <button class="btn main" data-act="check:${a.lat}:${a.lon}:${encodeURIComponent(a.n || 'este punto')}">¿Cómo está el camino?</button>
      <div class="row wrap">${go(a)}<a class="btn alt" href="${appleUrl(a)}" target="_blank" rel="noopener">Apple Maps</a><button class="btn alt" data-act="addstop">Sumar al viaje</button></div>
      ${s && (s.h || s.ph || /^https?:/.test(s.w)) ? `<p>${s.h ? `Horario: ${esc(s.h)}<br>` : ''}${s.ph ? `<a href="tel:${esc(s.ph.replace(/[^+\d]/g, ''))}">${esc(s.ph)}</a><br>` : ''}${/^https?:/.test(s.w) ? `<a href="${esc(s.w)}" target="_blank" rel="noopener">Sitio web</a>` : ''}</p>` : ''}
      ${f ? `<h3>${f.now.c == null ? '' : Math.round(f.now.c) + '°, '}${esc(f.now.w.toLowerCase())}. Viento en m/s</h3>${hours(f, G, 18)}<p class="note">Pronóstico de ${fcFrom(f)}. ${gustNote(G)}</p>` : `<p class="note">${noFc()}</p>`}
      ${rows ? `<h3>Alrededor</h3><ul class="list">${rows}</ul>` : ''}
      ${cam && cam.d < 25 ? `<h3>Cámara a ${fmtKm(cam.d)}</h3><div class="strip cams">${cam.x.shots.slice(0, 3).map(x => camPic(cam.x, x)).join('')}</div>` : ''}`;
  }
});
act('addstop', () => {
  const a = current().args; if (current().name !== 'lugar') return;
  open('sumar', a, { to: 'mid' });
});
view('sumar', { title: 'Sumar al viaje', html: a => `<label class="fld">Nombre<input id="newname" value="${esc(a.n || 'Parada nueva')}"></label><h3>¿Qué día?</h3><ul class="list">${trip().days.map((d, i) => `<li><button data-act="addto:${i}"><span class="pp n">${i + 1}</span><span><b>${esc(d.title)}</b></span></button></li>`).join('')}</ul>` });
act('addto', i => { const a = current().args; emit('addstop', { day: +i, stop: { n: $('#newname').value.trim() || 'Parada nueva', lat: +a.lat.toFixed(5), lon: +a.lon.toFixed(5) } }); back(); });

/* ================= EL CAMINO ================= */
let chk = null;
const DEP = [[0, 'Ahora'], [2, 'En 2 h'], [4, 'En 4 h'], ['m', 'Mañana 9 h']];
const depart = k => k === 'm' ? +new Date(isoDay(Date.now() + 864e5) + 'T09:00:00Z') : Date.now() + k * 3600e3;
const origins = () => [...(here() ? [{ n: 'Donde estás', lat: here().lat, lon: here().lon }] : []), ...dayStops().map(s => ({ n: s.n, lat: s.lat, lon: s.lon })), ...M.TOWNS];
act('check', (lat, lon, n) => {
  const o = origins(); let f = o[0]; const to = { n: decodeURIComponent(n), lat: +lat, lon: +lon };
  if (!here() && km(f, to) < 1) f = o.find(x => km(x, to) > 1);
  openCheck([f, to], to.n);
});
export function openCheck(pts, title, day) { chk = { pts, title, dep: 0, day, res: null, rt: null, busy: true }; M.drawPin(null); open('camino', {}, { to: 'mid' }); runCheck(true); }
async function runCheck(fit) {
  const c = chk; c.busy = true; c.fail = false; render();
  const rt = await route(c.pts); if (rt) await routeGusts(rt); if (c !== chk) return;
  c.busy = false; c.rt = rt; if (!rt) { c.fail = true; return render(); }
  c.res = analyze(rt, depart(c.dep)); M.drawRoute(rt.line); if (fit) M.fit(rt.line); render();
}
view('camino', {
  title: () => chk.day != null ? `Camino del día ${chk.day + 1}` : `Hasta ${chk.title}`,
  layers: () => ['route', 'roads', 'roads-case', 'roads-closed', 'points', 'cams'], leave() { M.drawRoute(null); chk = null; },
  html() {
    const c = chk, r = c.res;
    const o = origins(), head = `${c.day == null ? `<label class="fld side">Salís de<select data-change="origin">${o.map((x, i) => `<option value="${i}" ${km(x, c.pts[0]) < .05 ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}</select></label>` : ''}${chips('dep', DEP, c.dep)}`;
    if (c.busy) return head + '<p class="lead">Revisando rutas, viento y luz…</p>';
    if (c.fail) return head + `<p class="lead">No se pudo calcular el recorrido.</p><p>Hace falta señal, o no hay ruta en auto hasta ese punto.</p><button class="btn" data-act="recheck">Probar de nuevo</button>`;
    const bad = r.segs.filter(s => s.sev >= 2), to = c.pts[c.pts.length - 1];
    return `<div class="verdict v-${r.level}">${SIGN[r.level]}<div><h2>${r.title}</h2><p>${r.why.map(esc).join('. ')}.</p></div></div>
      ${head}
      <div class="facts"><div><b>${fmtKm(c.rt.km)}</b><small>de ruta</small></div><div><b>${fmtDur(c.rt.h)}</b><small>sin paradas ni nieve</small></div><div><b>${hUTC(r.arrive)}</b><small>${r.sun ? (r.dark ? 'llegás de noche' : `anochece ${hm(r.sun.set)}`) : 'llegada'}</small></div></div>
      ${bar(r)}
      ${r.wind ? `<p>Lo más ventoso: viento medio de ${lvm(r.wind.f)} m/s previsto por Veður para las ${hUTC(r.wind.t)} cerca del km ${Math.round(r.wind.at)}, según ${esc(r.wind.n)}.</p>` : ''}
      ${r.om ? `<p>Ráfaga más fuerte prevista por Open-Meteo: ${lv(r.om.g)} m/s para las ${hUTC(r.om.t)} cerca del km ${Math.round(r.om.at)}.</p>` : ''}
      ${r.gust ? `<p>Ráfaga más fuerte medida en el camino: ${lv(r.gust.g)} m/s en ${esc(r.gust.n)} a las ${hUTC(r.gust.t)}.</p>` : ''}
      ${bad.length ? `<h3>Tramos con problemas</h3><ul class="list">${bad.map(s => `<li><button data-act="road:${s.id}"><i class="sw" style="--c:${s.color}"></i><span><b>${esc(s.name)}</b><small>${esc(s.label)}${s.extra ? ', ' + esc(s.extra) : ''}</small></span><em>km ${Math.round(s.from)}</em></button></li>`).join('')}</ul>` : ''}
      ${r.points.length ? `<h3>Avisos en el camino</h3><ul class="list">${r.points.map(p => `<li><div><i class="sw" style="--c:#ffcf1f"></i><span><b>${esc(p.label)}</b><small>${esc(p.txt)}</small></span><em>km ${Math.round(p.at)}</em></div></li>`).join('')}</ul>` : ''}
      ${r.cams.length ? `<h3>Cámaras en orden de paso</h3><div class="strip cams">${r.cams.slice(0, 20).map(x => camPic(x)).join('')}</div>` : ''}
      ${r.fuel.length ? `<p>Nafta en el camino: ${r.fuel.filter((x, i, a) => !i || x.at - a[i - 1].at > 3).slice(0, 8).map(x => `${esc(x.n || 'estación')} (km ${Math.round(x.at)})`).join(', ')}.</p>` : ''}
      <div class="row wrap">${go(to)}<a class="btn alt" href="https://umferdin.is/en" target="_blank" rel="noopener">Confirmar en Umferðin</a></div>
      <p class="note">Es una ayuda con datos públicos, no una garantía. El viento medio es de Veður; las ráfagas previstas, de Open-Meteo, porque Veður no las publica. El estado de rutas es el de ahora${live.roadsT ? ` (${ago(live.roadsT)})` : ''}, aunque salgas más tarde.${r.coverage < .95 && live.roads ? ` Vegagerðin informa el ${Math.round(r.coverage * 100)}% de este recorrido.` : ''} Con cierres manda siempre la barrera.</p>`;
  }
});
// el recorrido dibujado como una tira: color del estado en cada tramo
const bar = r => `<div class="roadbar" role="img" aria-label="Estado a lo largo del recorrido">${r.segs.filter(s => s.code !== 'OTHEKKT').sort((a, b) => a.sev - b.sev).map(s => `<i style="left:${100 * s.from / r.total}%;width:${Math.max(.8, 100 * (s.to - s.from) / r.total)}%;background:${s.color}"></i>`).join('')}</div><div class="ends"><small>Salida</small><small>Llegada</small></div>`;
act('dep', k => { if (!chk) return; chk.dep = k === 'm' ? 'm' : +k; if (chk.rt) chk.res = analyze(chk.rt, depart(chk.dep)); render(); });
act('recheck', () => runCheck(true));
onInput('origin', el => { chk.pts[0] = origins()[+el.value]; el.blur(); runCheck(true); });
export function recheck() { if (current().name === 'camino' && chk && chk.rt) { chk.res = analyze(chk.rt, depart(chk.dep)); render(); } }

/* ================= BUSCAR Y SOS ================= */
let results = [], q = '', searching = false;
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ð/g, 'd').replace(/þ/g, 'th').replace(/æ/g, 'ae');
const known = () => [...M.TOWNS, ...ISL.parkings, ...trip().days.flatMap(d => d.stops)].filter((x, i, a) => a.findIndex(y => y.n === x.n) === i);
view('buscar', {
  title: 'Buscar', snap: 'full',
  html: () => `<ul class="list">${results.map((r, i) => `<li><button data-act="res:${i}"><i class="sw" style="--c:#ffcf1f"></i><span><b>${esc(r.n)}</b><small>${esc(r.sub || '')}</small></span><em>${dist(r)}</em></button></li>`).join('')}</ul>${searching ? '<p class="lead">Buscando…</p>' : q && !results.length ? '<p class="lead">No aparece. Probá con el nombre en islandés o tocá el mapa.</p>' : ''}<p class="note">${q ? 'Tocá Buscar en el teclado para ver toda Islandia.' : 'Escribí un lugar, o tocá cualquier punto del mapa.'}</p>`
});
function local() { const n = norm(q.trim()); results = n ? known().filter(x => norm(x.n).includes(n)).slice(0, 8) : M.TOWNS.slice(0, 8); }
onInput('q', el => { q = el.value; local(); if (current().name !== 'buscar') open('buscar'); else render(true); });
export function focusSearch() { local(); if (current().name !== 'buscar') open('buscar'); }
onInput('search', async f => {
  q = f.elements.q.value.trim(); if (!q) return; f.elements.q.blur(); searching = true; local(); render(true);
  const asked = q, r = await searchPlaces(q); if (asked !== q) return; searching = false;
  if (!r) toast('Sin conexión: solo se busca en los lugares guardados'); else results = [...results, ...r.filter(x => !results.some(y => km(x, y) < .5))]; if (current().name === 'buscar') render(true);
});
act('res', i => { const r = results[i]; $('#q').value = ''; q = ''; back(); M.flyTo(r, 11); place({ n: r.n, lat: r.lat, lon: r.lon }); });

view('sos', {
  title: 'Emergencia', snap: 'full',
  html() {
    const p = state.pos, h = nearest((live.services || []).filter(s => s.k === 'health' && /Hospital|Centro/.test(s.x)), from());
    return `<a class="call" href="tel:112">Llamar al 112</a><p>Policía, ambulancia y rescate. Atienden en inglés.</p>
      <h3>Dónde estás</h3>${p ? `<p class="coords">${p.lat.toFixed(5)}<br>${p.lon.toFixed(5)}</p><p class="note">Precisión ${Math.round(p.acc || 0)} m, ${ago(p.t)}.</p><button class="btn" data-act="share">Mandar mi ubicación</button>` : '<p>Todavía no hay ubicación.</p><button class="btn" data-act="locate">Activar ubicación</button>'}
      ${h ? `<h3>Atención médica más cercana</h3><ul class="list"><li><button data-act="serv:${live.services.indexOf(h.x)}"><svg class="pic" viewBox="0 0 28 28"><rect width="28" height="28" rx="6" fill="#c4152b"/>${M.PICTO.health}</svg><span><b>${esc(h.x.n || h.x.x)}</b><small>${esc(h.x.x)}</small></span><em>${fmtKm(h.d)}</em></button></li></ul>` : ''}
      <h3>También sirve</h3><div class="row wrap"><a class="btn alt" href="tel:1777">Rutas: 1777</a><a class="btn alt" href="https://safetravel.is/" target="_blank" rel="noopener">SafeTravel</a></div>`;
  }
});
act('sos', () => open('sos'));
act('share', async () => {
  const p = state.pos; if (!p) return; const text = `Estoy acá: ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)} https://maps.google.com/?q=${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
  if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } } copy(text, 'Ubicación copiada');
});

/* ================= TOQUES EN EL MAPA ================= */
on('maptap', ({ hit, lat, lon }) => {
  if (hit) {
    const { layer, id } = hit;
    if (layer === 'cams') { const c = live.cams.find(x => x.id === String(id)); if (c) return open('camara', c); }
    if (layer === 'parks') return open('pago', { i: id });
    if (layer === 'camps') { const c = camp(id); if (c) return open('camping', c); }
    if (layer === 'services') { const s = live.services[id]; return place({ lat: s.lat, lon: s.lon, n: s.n || SERV[s.k], serv: s }); }
    if (layer === 'points') return open('aviso', live.points[id]);
    if (layer === 'roads') { const r = live.roads.find(x => x.id === id); if (r) return open('tramo', { r, mid: { lat, lon } }); }
    if (layer === 'stations') { const s = live.stations[id]; return place({ lat: s.lat, lon: s.lon, n: s.n }); }
    if (layer === 'stops') { const s = dayStops()[id]; if (s) return place({ lat: s.lat, lon: s.lon, n: s.n }); }
    if (layer === 'car') return open('parking');
    if (layer === 'pin') return;
  }
  if (!inIceland({ lat, lon })) return;
  place({ lat, lon });
});
on('wx', () => { M.drawStations(); M.drawAlerts(live.warnings || []); if (live.grid || live.gust) drawField(); if (current().name === 'clima') relayer(); recheck(); if (['clima', 'lugar', 'tramo', 'camara', 'viaje'].includes(current().name)) render(); });
on('roads', () => { live.roadsTried = true; drawRoads(); M.drawStations(); recheck(); if (['rutas', 'lugar', 'camara'].includes(current().name)) render(); });
on('services', () => { live.servTried = true; M.drawServices(kind); recheck(); if (['cerca', 'lugar', 'sos'].includes(current().name)) render(); });
let mv; on('mapmove', () => { clearTimeout(mv); mv = setTimeout(() => { if (current().name === 'rutas' || (['parking', 'cerca'].includes(current().name) && !here())) render(); }, 180); });
export { loadRoads };
