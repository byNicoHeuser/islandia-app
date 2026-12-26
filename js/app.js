// Arranque: ubicación, barra superior y actualización de datos.
import { TRIAL, $, store, on, emit, toast, inIceland, U, hUTC } from './core.js';
import { live, loadRoads, loadVedur, loadForecast, loadKp, gridAt, hourIdx, nearest, loadServices, loadGas, loadCamps } from './feeds.js';
import { loadRuns, tidy } from './grid.js';
import * as M from './map.js';
import { state, here, open, act, render, current, lv, lvm } from './ui.js';
import { parkChanged, tick, focusSearch } from './tools.js';
import { alertChip } from './alerts.js';
import { mapPart } from './trip.js';

/* ---------- ubicación ---------- */
let watch = null, wantCenter = false, heard = 0; // heard: cuándo se empezó a escuchar o llegó algo por última vez
// `quiet`: si el GPS lleva más de ese tiempo callado (en ms), se empieza de nuevo
function locate(center, quiet = Infinity) {
  if (!navigator.geolocation) { state.geoErr = 2; emit('geo'); return center && toast('Este teléfono no da ubicación'); }
  wantCenter = center;
  if (center && state.pos && Date.now() - state.pos.t < 6e4) { wantCenter = false; goMe(); }
  if (watch != null && Date.now() - heard > quiet) { navigator.geolocation.clearWatch(watch); watch = null; }
  if (watch != null) return;
  heard = Date.now();
  watch = navigator.geolocation.watchPosition(p => {
    const first = !here(); heard = Date.now(); state.geoErr = null;
    state.pos = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
    store.set('lastpos', state.pos); M.drawMe(state.pos);
    if (wantCenter) { wantCenter = false; goMe(); }
    if (first) { chips(); emit('here'); if (['rutas', 'parking', 'cerca'].includes(current().name)) render(); }
    emit('geo');
  }, err => { navigator.geolocation.clearWatch(watch); watch = null; state.geoErr = err.code; emit('geo'); if (wantCenter) toast(err.code === 1 ? 'Activá la ubicación en los permisos del navegador' : 'No llega la señal de GPS'); }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 });
}
function goMe() { if (inIceland(state.pos)) M.flyTo(state.pos, 11); else { toast('Todavía no estás en Islandia'); M.fitIceland(); } }
act('locate', () => locate(true)); on('locate', ms => locate(false, ms)); // la pantalla de emergencia pide ubicación sin mover el mapa ni tapar nada

/* ---------- barra superior ---------- */
// lo medido cerca y hace menos de una hora; si no hay, el pronóstico, y se dice que lo es
function nowHere(p) {
  const s = nearest(live.stations, p, x => Date.now() - x.time < 36e5);
  if (s && s.d < 15) return `<button class="here" data-act="measured">${s.x.t == null ? '' : `${Math.round(s.x.t)}°, `}${s.x.fg == null ? 'viento' : 'ráfagas'} ${lv(s.x.fg ?? s.x.f)} ${U()}<small>medido ${hUTC(s.x.time)}</small></button>`;
  const i = hourIdx(Date.now()), f = gridAt(p, 'f', i), t = gridAt(p, 't', i);
  return f == null || t == null ? '' : `<button class="here" data-act="chip:clima">Previsto: ${Math.round(t)}°, viento ${lvm(f)} ${U()}</button>`;
}
function chips() {
  const out = TRIAL ? ['<span>Versión de prueba</span>'] : [], p = here();
  if (navigator.onLine === false) out.push('<span>Sin señal</span>');
  const [al, mine] = alertChip(); if (mine) out.push(al);
  if (p) out.push(nowHere(p));
  if (!mine) out.push(al);
  const mp = mapPart(); if (mp != null) out.push(`<button data-act="mapa">Mapa: ${mp}%</button>`);
  const k = store.get('park', null);
  if (k && !k.day) { const m = Math.ceil((k.start + k.mins * 6e4 - Date.now()) / 6e4); out.push(`<button class="${m <= 0 ? 'x' : m <= 10 ? 'w' : ''}" data-act="chip:parking">${m <= 0 ? 'Parking vencido' : `Parking: ${m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + m % 60 + ' min'}`}</button>`); }
  const h = out.join(''), was = $('#chips').innerHTML; if (was !== h) { $('#chips').innerHTML = h; if (!was !== !h) M.refit(); } // la fila aparece o se va: cambia el lugar que queda para el mapa
}
act('chip', v => open(v, {}, { to: 'mid' }));
$('#q').addEventListener('focus', focusSearch);
on('chips', chips); on('wx', chips); addEventListener('online', () => { chips(); refresh(); }); addEventListener('offline', chips);

/* ---------- datos ---------- */
let last = 0;
async function refresh() { last = Date.now(); await Promise.allSettled([loadRoads(), loadVedur(), loadForecast(), loadKp(), loadCamps(), loadRuns(), live.gas && loadGas()]); chips(); }
on('refresh', refresh);

['c.gustmap2', 'c.grid2', 'c.here', ...Array.from({ length: 20 }, (_, i) => 'c.day' + i)].forEach(store.del); // copias del pronóstico anterior
M.initMap();
const tab = { rutas: 'rutas', clima: 'clima', parking: 'parking', cerca: 'cerca', viaje: 'viaje', auroras: 'auroras', campings: 'campings', grupo: 'viaje' }[location.hash.slice(1)] || 'rutas';
M.drawParks(ISL.parkings); open(tab); if (tab !== 'viaje') { if (here() && tab !== 'clima') M.flyTo(here(), 7.5); else M.fitIceland(); } M.drawMe(here()); parkChanged(); chips();
setTimeout(() => { loadServices(); loadGas(); }, store.get('c.osm', null) ? 0 : 3000); // nafta y hospitales también sirven en otras pantallas
const first = refresh(); locate(false); tidy();
setInterval(tick, 1000); setInterval(chips, 20e3); setInterval(() => { if (!document.hidden) refresh(); }, 5 * 6e4);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 6e4) refresh(); });
if (!TRIAL && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  // la app abre desde el teléfono; si hay una versión nueva, se aplica sola al abrir o avisa si ya la estabas usando
  const sw = navigator.serviceWorker, had = sw.controller, born = Date.now(); let used = false, done = false; addEventListener('pointerdown', () => used = true, { once: true });
  sw.addEventListener('controllerchange', () => { if (!had) M.keepTiles(); if (!had || done) return; done = true; if (!used && Date.now() - born < 15e3) location.reload(); else toast('Hay una versión nueva: la ves la próxima vez que abras la app'); });
  // si la instalación se corta por falta de señal, se reintenta: lo que ya había llegado no se vuelve a bajar
  let asked = false; const later = () => { if (!sw.controller) setTimeout(install, 3e4); };
  const install = () => sw.register('sw.js', { updateViaCache: 'none' }).then(r => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'redundant') later(); }); }, later);
  // la primera visita se guarda después del mapa y los datos, para no quitarles señal; a lo sumo a los 15 s, o al salir de la app: sin esto no abre sin señal
  const once = () => { if (!asked) { asked = true; install(); } };
  if (had) once(); else { Promise.all([first, new Promise(ok => on('mapidle', ok))]).then(once); setTimeout(once, 15e3); document.addEventListener('visibilitychange', () => { if (document.hidden) once(); }); addEventListener('pagehide', once); }
}
