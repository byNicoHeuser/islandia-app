// Herramientas del mapa: Rutas, Clima, Parking, Cerca, un lugar, el camino y SOS.
import { $, esc, store, on, km, fmtKm, fmtDur, plural, hUTC, hm, dayLabel, isoDay, ago, toast, copy, navUrl, appleUrl, U, inIceland, emit, pad2 } from './core.js';
import { live, CLS, roadsStale, nearest, SERV, loadServices, loadGas, campShut, loadRoads, searchPlaces, tonight } from './feeds.js';
import * as M from './map.js';
import { state, here, view, act, onInput, open, back, render, current, root, seg, chips, lv, lvm, SIGN, wxIcon, photo } from './ui.js';
import { pickAurora } from './aurora.js';
import { forecast, stationLine, pickSpot, goSpot, nightHtml, setDay } from './wx.js';
import { route, analyze, routeGusts, openRoute } from './route.js';
import { trip, dayStops, campOf, campNight, people, ahead } from './trip.js';
import { tapAlert } from './alerts.js';
import { brief, lines } from './hours.js';

const from = () => here() || M.center();
const dist = p => { const h = here(); return h ? fmtKm(km(h, p)) : ''; };
// via: puntos [lon, lat] por donde tiene que pasar, para que Google no vuelva a elegir el camino cerrado
const go = (p, via = []) => `<a class="btn" href="${navUrl(p)}${via.length ? '&waypoints=' + via.map(v => v[1] + ',' + v[0]).join('%7C') : ''}" target="_blank" rel="noopener">Navegar</a>`;
// encuadra donde estás y lo más cercano, para ver opciones sin mover el mapa
const fitNear = list => { const h = here(); if (h) M.fit([h, ...list.slice().sort((a, b) => km(h, a) - km(h, b)).slice(0, 4)].map(p => [p.lon, p.lat])); };
const place = p => { open('lugar', p); };

/* ================= RUTAS ================= */
const camPic = (c, s = c.shots[0]) => `<button class="cam" data-act="cam:${esc(c.id)}">${photo(s.url)}<span>${esc(c.n)}</span></button>`;
let onlyBad = store.get('onlyBad', false), ring = store.get('ring', false);
const RING = new Set(ISL.ringRoad); let nearRing = null;
// avisos y cámaras a menos de 1 km de la Ring Road; se calcula una vez por cada copia del estado
function onRing(p) {
  if (nearRing?.of !== live.roads) { const c = new Set(); for (const r of live.roads) if (RING.has(r.id)) for (const l of r.geo || []) l.forEach((q, i) => { const w = l[i - 1] || q, n = Math.max(1, Math.ceil(km({ lat: w[0], lon: w[1] }, { lat: q[0], lon: q[1] }) / .4)); for (let s = 1; s <= n; s++) c.add(Math.round((w[0] + (q[0] - w[0]) * s / n) * 100) + ',' + Math.round((w[1] + (q[1] - w[1]) * s / n) * 50)); }); nearRing = { of: live.roads, c }; }
  const a = Math.round(p.lat * 100), b = Math.round(p.lon * 50); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (nearRing.c.has((a + i) + ',' + (b + j))) return true; return false;
}
view('rutas', {
  title: 'Estado de rutas', snap: 'peek', layers: () => ['roads', 'roads-mont', 'roads-case', 'roads-closed', 'points', 'cams'],
  html() {
    if (!live.roads) return `<p class="lead">${live.roadsTried ? 'No se pudo bajar el estado de rutas.' : 'Bajando el estado de rutas…'}</p><div class="row wrap"><button class="btn" data-act="reload">Probar de nuevo</button><a class="btn alt" href="https://umferdin.is/en" target="_blank" rel="noopener">Abrir Umferðin</a></div>`;
    const all = !live.roads.some(r => r.geo); // sin el trazado todavía no se sabe qué hay a la vista: se cuenta toda Islandia, nunca "0 cerradas"
    const seen = live.roads.filter(ring ? r => RING.has(r.id) : r => all || r.geo && r.geo.some(l => l.some((c, i) => i % 3 === 0 && M.inView({ lat: c[0], lon: c[1] }))));
    const of = k => seen.filter(r => r.cls === k), shut = of('shut'), hard = of('hard'), ice = of('ice'), mont = of('mont'), pts = live.points.filter(ring ? onRing : M.inView), cams = live.cams.filter(c => M.inView(c) && (!ring || onRing(c)));
    const me = from(); cams.sort((a, b) => km(me, a) - km(me, b));
    const list = [...shut, ...hard, ...ice], n = (k, l, t) => `<div style="--c:${CLS[k].color}"><b>${l.length}</b> ${t}</div>`;
    return `${seg('ring', [['', 'Todas las rutas'], ['1', 'Solo Ring Road']], ring ? '1' : '')}
      <div class="tally">${n('shut', shut, shut.length === 1 ? 'cerrada' : 'cerradas')}${n('hard', hard, hard.length === 1 ? 'difícil' : 'difíciles')}${n('ice', ice, 'hielo/nieve')}${n('ok', of('ok'), of('ok').length === 1 ? 'libre' : 'libres')}${n('nd', of('nd'), 'sin datos')}${n('mont', mont, 'sin servicio')}</div>
      <p class="note ${roadsStale() ? 'old' : ''}">${ring ? 'Tramos de toda la Ring Road, la ruta 1.' : all ? 'Tramos de toda Islandia.' : 'Tramos en lo que ves del mapa.'} Vegagerðin, ${ago(live.roadsT)}.</p>
      ${Date.now() - live.roadsT > 36e5 ? `<p class="note">Vegagerðin lo actualiza cada pocos minutos y esta copia puede haber quedado vieja. Antes de salir, mirá el oficial.</p><a class="btn main" href="https://umferdin.is/en" target="_blank" rel="noopener">Ver el estado en vivo en Umferðin</a>` : ''}
      <button class="switch" role="switch" aria-checked="${onlyBad}" data-act="onlybad"><span>Mostrar solo rutas con problemas</span><i></i></button>
      ${cams.length ? `<h3>Cámaras en esta zona</h3><div class="strip cams">${cams.slice(0, 12).map(c => camPic(c)).join('')}</div>` : ''}
      ${list.length ? `<h3>Para tener en cuenta</h3><ul class="list">${list.slice(0, 40).map(r => `<li><button data-act="road:${r.id}"><i class="sw" style="--c:${r.color}"></i><span><b>${esc(r.name)}</b><small>${esc(r.label)}${r.extra ? ', ' + esc(r.extra) : ''}</small></span></button></li>`).join('')}</ul>${list.length > 40 ? `<p class="note">Hay ${list.length - 40} más. Acercá el mapa para verlos.</p>` : ''}` : ''}
      ${pts.length ? `<h3>Avisos</h3><ul class="list">${pts.slice(0, 20).map(p => `<li><button data-act="point:${live.points.indexOf(p)}"><i class="sw" style="--c:#ffcf1f"></i><span><b>${esc(p.label)}</b><small>${esc(p.txt)}</small></span></button></li>`).join('')}</ul>` : ''}
      <details><summary>Qué significa cada color</summary><ul class="plain">${Object.values(CLS).map(c => `<li><i class="sw" style="--c:${c.color}"></i><span><b>${c.short[0].toUpperCase() + c.short.slice(1)}</b><small>${c.long}</small></span></li>`).join('')}</ul></details>
      <div class="row wrap"><a class="btn alt" href="https://umferdin.is/en" target="_blank" rel="noopener">Umferðin</a><a class="btn alt" href="tel:1777">Llamar al 1777</a></div>`;
  }
});
act('ring', v => { ring = !!v; store.set('ring', ring); drawRoads(); if (ring) M.fitIceland(); render(); });
act('onlybad', () => { onlyBad = !onlyBad; store.set('onlyBad', onlyBad); drawRoads(); render(); });
export const drawRoads = () => M.drawRoads(live.roads && (onlyBad || ring) ? live.roads.filter(r => (!ring || RING.has(r.id)) && (!onlyBad || ['ice', 'hard', 'shut'].includes(r.cls))) : null, ring && live.roads ? onRing : () => true);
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
      ${mid ? `<div class="row wrap"><button class="btn" data-act="check:${mid.lat}:${mid.lon}:${encodeURIComponent(r.name)}">¿Cómo está el camino hasta acá?</button></div>` : ''}<p class="note">${r.reg ? `Vegagerðin registró este estado a las ${hUTC(r.reg)}, ${ago(r.reg)}, y publicó la lista ${ago(live.roadsT)}.` : `Vegagerðin, ${ago(live.roadsT)}.`}</p>`;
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

/* ================= PARKING ================= */
const DUR = [30, 60, 120, 180, 240, 480], durs = act => chips(act, DUR.map(m => [m, m < 60 ? m + ' min' : m / 60 + ' h']), act === 'pdur' ? dur : 0).replace('class=', 'data-aim class=');
let dur = store.get('pdur', 60), tmrs = [], more = false; // more: se abrió la app de pago para sumar tiempo y falta saber cuánto
const plate = () => store.get('plate', '');
const parkIdx = p => ISL.parkings.indexOf(p);
const parkEnd = k => k.start + k.mins * 6e4, at = t => (isoDay(t) === isoDay() ? '' : dayLabel(t) + ' ') + hUTC(t);
function timer() {
  const k = store.get('park', null); if (!k || !k.start) return '';
  const end = parkEnd(k), left = end - Date.now(), a = Math.abs(left), p = ISL.parkings[k.i], pay = p && p.n === k.name ? p.apps.map(x => ISL.payApps[x]).filter(x => x.url) : [];
  const car = k.lat ? `<a class="btn main" href="${navUrl(k, 'walking')}" target="_blank" rel="noopener">Ir al auto</a>` : '', stop = '<button class="btn alt" data-act="pstop">Terminar</button>';
  if (k.day) return `<div class="timer"><div><small>El auto quedó en</small><b class="where">${esc(k.name || 'el parking')}</b><small>Pagaste el día: no hay aviso.</small></div>${car}<div class="row wrap">${stop}</div></div>`;
  return `<div class="timer ${left < 0 ? 'over' : left < 6e5 ? 'soon' : ''}"><div><small>${left < 0 ? 'Se venció en' : 'Te queda en'} ${esc(k.name || 'el parking')}</small><b id="clock">${Math.floor(a / 36e5)}:${pad2(Math.floor(a / 6e4) % 60)}:${pad2(Math.floor(a / 1e3) % 60)}</b><span class="end">${left < 0 ? 'Venció' : 'Vence'} a las ${at(end)}</span></div>
    ${more ? `<h3>¿Cuánto pagaste?</h3><p>Cuenta desde ahora.</p>${durs('ppaid')}<button class="btn alt" data-act="pnot">No pagué</button>` : `${car}<div class="row wrap">${pay.map(x => `<a class="btn alt" href="${x.url}" target="_blank" rel="noopener" data-act="pmore">Pagar más tiempo${pay.length > 1 ? ` con ${esc(x.name)}` : ''}</a>`).join('')}${stop}</div>
    ${left > 6e5 ? `<p class="hint">Poné también una alarma del teléfono a las ${at(end - 6e5)}: con la app cerrada, el aviso puede no sonar.</p>` : ''}
    <details><summary>Corregir el reloj</summary><p class="hint">Esto no paga, solo mueve el aviso.</p><div class="row wrap"><button class="btn alt" data-act="pext:15">+15 min</button><button class="btn alt" data-act="pext:60">+1 h</button></div></details>`}</div>`;
}
// la patente se carga una vez; en la lista y al pagar queda en una línea
const plateBox = () => { const f = `<form class="inline" data-submit="plate"><label>Patente de la van<input name="p" value="${esc(plate())}" placeholder="AB123" autocapitalize="characters" autocomplete="off" data-change="plate"></label></form>`; return plate() ? `<details><summary><span>Patente <b data-plate>${esc(plate())}</b>, tocá para cambiar</span></summary>${f}</details>` : f; };
view('parking', {
  title: 'Parkings pagos', snap: 'mid', layers: () => ['parks'],
  enter: () => fitNear(ISL.parkings),
  html() {
    const f = from(), l = ISL.parkings.map(p => ({ p, d: km(f, p) })).sort((a, b) => a.d - b.d);
    const rows = l => `<ul class="list">${l.map(({ p, d }) => `<li><button data-act="park:${parkIdx(p)}"><span class="pp">P</span><span><b>${esc(p.n)}</b><small>${esc(p.price)}</small></span><em>${fmtKm(d)}</em></button></li>`).join('')}</ul>`;
    return `${timer()}${askPos()}<h3>${here() ? 'Más cerca tuyo' : 'Más cerca del centro del mapa'}</h3>${rows(l.slice(0, 5))}
      ${plateBox()}<p class="note">Al pagar, la app copia la patente para que solo tengas que pegarla.</p>
      <h3>Los demás</h3>${rows(l.slice(5))}
      <p class="note">Precios de fines de 2026, para una van de hasta 5 asientos: con 6 a 9 suele ser más caro. Si el cartel dice otra cosa, vale el cartel. Casi todos leen la patente con cámaras y no hay barrera: si no pagás, la rentadora cobra el parking más un recargo.</p>`;
  }
});
// al salir del campo no se rehace la pantalla: el toque que lo cerró puede ser el del botón de pagar
onInput('plate', el => { const v = (el.value ?? el.elements?.p.value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''); store.set('plate', v); for (const e of document.querySelectorAll('[data-plate]')) e.textContent = v; if (el.elements) { el.elements.p.blur(); render(); } toast(v ? 'Patente guardada' : 'Patente borrada'); });
act('park', i => { const p = ISL.parkings[i]; M.flyTo(p, 11); open('pago', { i: +i }); });
view('pago', {
  title: a => ISL.parkings[a.i].n, snap: 'mid',
  enter({ i }) { const t = ISL.parkings[i].t; dur = t < 1440 ? t : store.get('pdur', 60); },
  html({ i }) {
    const p = ISL.parkings[i], k = store.get('park', null), day = p.t >= 1440, pay = p.apps.length;
    return `<p class="lead">${esc(p.price)}</p>${p.note ? `<p>${esc(p.note)}</p>` : ''}
      ${pay ? `<h3>1. Pagá</h3><div class="row wrap">${p.apps.map(a => { const x = ISL.payApps[a]; return x.url ? `<a class="btn" href="${x.url}" target="_blank" rel="noopener" data-act="pay">Pagar con ${esc(x.name)}</a>` : `<span class="tagx">${a === 'maquina' ? 'También en la máquina del lugar' : 'Se paga en el lugar'}</span>`; }).join('')}</div>${plateBox()}<p class="note">La patente se copia sola al tocar Pagar, para pegarla en la app.</p>` : ''}
      <h3>${pay ? '2. ' : ''}${day ? 'Pagás el día: no hace falta aviso' : `${pay ? 'Poné el' : 'El'} recordatorio`}</h3>${day ? '' : durs('pdur')}
      <button class="btn" data-act="pstart:${i}">${day ? 'Guardar dónde quedó el auto' : k ? 'Reemplazar el recordatorio' : 'Avisarme 10 min antes'}</button>
      ${day ? '' : '<p class="note">Guarda también dónde dejaste el auto. El aviso suena con la app abierta: para algo largo, poné además una alarma.</p>'}
      <div class="row wrap">${go(p)}<button class="btn alt" data-act="check:${p.lat}:${p.lon}:${encodeURIComponent(p.n)}">¿Cómo está el camino?</button></div>`;
  }
});
act('pay', () => { if (plate()) copy(plate(), 'Patente copiada'); });
act('pdur', m => { dur = +m; store.set('pdur', dur); render(); });
// `i`: con qué app se pagó, para poder pagar más. `day`: pagado el día entero, sin aviso; se borra solo a la medianoche
act('pstart', i => {
  const p = ISL.parkings[i], h = here(), at = h && km(h, p) < 2 ? h : p, now = Date.now(), day = p.t >= 1440;
  more = false; store.set('park', { start: now, mins: day ? Math.ceil((Date.parse(isoDay(now)) + 864e5 - now) / 6e4) : dur, lat: at.lat, lon: at.lon, name: p.n, i: +i, ...(day ? { day: 1 } : {}) });
  if (!day && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  parkChanged(); open('parking', {}, { to: 'mid' }); toast(day ? 'Lugar del auto guardado' : `Recordatorio activado: vence a las ${hUTC(now + dur * 6e4)}`);
});
const moveEnd = f => { const k = store.get('park'); if (!k) return; k.mins = f(k); more = false; store.set('park', k); parkChanged(); render(); toast(`Vence a las ${at(parkEnd(k))}`); };
act('pext', m => moveEnd(k => k.mins + +m));
act('pmore', () => { if (plate()) copy(plate(), 'Patente copiada'); more = true; setTimeout(render, 500); }); // después del toque, para no cortar el enlace
act('ppaid', m => moveEnd(k => Math.round((Math.max(parkEnd(k), Date.now() + m * 6e4) - k.start) / 6e4)));
act('pnot', () => { more = false; render(); });
act('pstop', () => { const k = store.get('park'); more = false; store.del('park'); parkChanged(); render(); toast('Recordatorio borrado', () => { store.set('park', k); parkChanged(); render(); }); });
function notify(t) {
  try { if ('Notification' in window && Notification.permission === 'granted') navigator.serviceWorker?.ready.then(r => r.showNotification('Ísland', { body: t, icon: 'icon-192.png', tag: 'park' })); } catch {}
  navigator.vibrate?.([300, 150, 300]); toast(t);
}
export function parkChanged() {
  let k = store.get('park', null); if (k?.day && parkEnd(k) <= Date.now()) { store.del('park'); k = null; if (current().name === 'parking') render(); }
  tmrs.forEach(clearTimeout); tmrs = []; M.drawCar(k); emit('chips'); if (!k) return;
  const b = parkEnd(k) - Date.now(), a = b - 6e5; if (k.day) return tmrs.push(setTimeout(parkChanged, b + 1000));
  if (a > 0) tmrs.push(setTimeout(() => notify('Te quedan 10 minutos de parking'), a)); if (b > 0) tmrs.push(setTimeout(() => notify('Se terminó el tiempo de parking'), b));
}
// el reloj corre solo; si cambia de estado (por vencer, vencido) se rehace la tarjeta
export function tick() { const c = current().name === 'parking' && $('#clock'); if (!c) return; const d = document.createElement('div'); d.innerHTML = timer(); if ($('.timer', d)?.className !== c.closest('.timer').className) return render(); c.textContent = $('#clock', d).textContent; }

/* ================= CERCA ================= */
// sin ubicación se dice arriba de todo, con el botón para arreglarlo; se va solo al llegar la primera posición
let denied = false, had = !!here();
const again = () => { if (['campings', 'auroras', 'parking', 'cerca', 'viaje'].includes(current().name)) render(); };
navigator.permissions?.query({ name: 'geolocation' }).then(p => { denied = p.state === 'denied'; p.onchange = () => { denied = p.state === 'denied'; again(); }; }).catch(() => {});
on('pos', () => { if (!had && here()) { had = true; again(); } });
export function askPos(but = 'las distancias son desde el centro del mapa') {
  if (here()) return ''; const away = state.pos && Date.now() - state.pos.t < 2 * 3600e3;
  return `<div class="say ask"><span><b>${away ? 'Todavía no estás en Islandia' : 'No tengo tu ubicación'}:</b> ${but}.${!away && denied ? ` Activala en ${/iPhone|iPad/.test(navigator.userAgent) ? 'Ajustes del iPhone, Privacidad, Localización' : 'los permisos del navegador'}.` : ''}</span>${away || denied ? '' : '<button class="btn" data-act="locate">Usar mi ubicación</button>'}</div>`;
}
let kind = store.get('kind', 'fuel'), fuel = store.get('fuel', 'd'), order = 'near'; if (kind === 'camp') kind = 'fuel';
const kr = v => v == null ? 'sin dato' : v.toFixed(1).replace('.', ',') + ' kr';
const drawServ = () => M.drawServices(kind, kind === 'fuel' ? fuel : null);
const mine = () => (live.services || []).map((s, i) => ({ s, i })).filter(x => x.s.k === kind);
// Vestmannaeyjar queda cerca en línea recta, pero se va en ferry: al final de las listas y nunca recomendada, salvo estando ahí
const onIsle = p => p.lat > 63.38 && p.lat < 63.47 && p.lon > -20.36 && p.lon < -20.18, sea = p => onIsle(p) && !(here() && onIsle(here()));
// baños y piletas: lo que está a menos de 80 m es lo mismo, y una pileta sin nombre a menos de 200 m de una con nombre es parte de ella
let uniq = { of: null };
function tidyServ() {
  if (uniq.of !== live.services || uniq.kind !== kind) {
    const l = []; for (const x of mine().sort((a, b) => !a.s.n - !b.s.n)) {
      const near = l.find(y => Math.abs(y.s.lat - x.s.lat) < .002 && km(y.s, x.s) < (kind === 'pool' && y.s.n && !x.s.n ? .2 : .08));
      if (near) near.s = { ...near.s, h: near.s.h || x.s.h, fee: near.s.fee || x.s.fee }; else l.push({ ...x });
    } uniq = { of: live.services, kind, l };
  }
  return uniq.l;
}
// la mayoría no tiene nombre: se la reconoce por lo que tiene al lado
const ONE = { toilets: 'Baños', pool: 'Pileta' };
function servName(s) {
  if (s.n || !ONE[s.k]) return s.n || !s.dud && s.x || SERV[s.k];
  const r = nearest([...live.services.filter(x => x.n && !ONE[x.k] && Math.abs(x.lat - s.lat) < .003), ...ISL.parkings, ...trip().days.flatMap(d => d.stops)], s); return ONE[s.k] + (r && r.d < .3 ? `, junto a ${r.x.n}` : '');
}
const feeTxt = f => !f ? '' : f === 'no' ? 'Gratis' : f === 'yes' ? 'Pago' : `Pago: ${f}`;
const GO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.500 20 4l-7.500 16-2-6.500z"/></svg>';
const fitServ = () => fitNear(mine().map(x => x.s).filter(s => !sea(s)));
const far = (s, d) => sea(s) ? '<small>En la isla,<br>ferry</small>' : fmtKm(d);
const cheapest = l => l.reduce((a, b) => Math.round(b.v) < Math.round(a.v) ? b : a); // por décimas no: gana la que viene antes en la lista
// qué estación conviene: la más barata que queda de paso hoy o, sin recorrido, la que ahorra de verdad contando el desvío
function pickFuel(all) {
  const l = all.filter(x => x.s.gas?.co !== 'Costco' && !x.s.dud && !sea(x.s)), road = ahead(); // Costco vende solo a socios: aparece en la lista, pero no se recomienda
  if (road) {
    const on = l.map(x => ({ ...x, at: road.to(x.s) })).filter(x => x.at != null).sort((a, b) => a.at - b.at), near = on.filter(x => x.v != null && x.at < 120);
    if (near.length) {
      const b = cheapest(near), next = on.find(x => x.at > b.at + 1), gap = (next ? next.at : road.left) - b.at;
      return { b, t: 'La más barata de paso', say: `A ${fmtKm(b.at)}, en el camino de hoy.${gap > 60 ? next ? ` Después no hay otra por ${fmtKm(gap)}.` : ` Después no hay otra en los ${fmtKm(gap)} que quedan.` : ''}` };
    }
  }
  const zone = l.filter(x => x.v != null && x.d < 40); if (!zone.length) return null;
  const near = cheapest(zone.filter(x => x.d < zone[0].d + 1)); // las que están una al lado de la otra cuentan como una
  // en 50 litros, menos la ida y vuelta de más: la van gasta unos 11 litros cada 100 km
  const net = x => (near.v - x.v) * 50 - 2 * (x.d - near.d) * .11 * x.v, b = zone.reduce((a, x) => net(x) > net(a) ? x : a), k = Math.round(net(b) / 100) * 100;
  return net(b) > 300 ? { b, t: 'La que conviene', say: `A ${fmtKm(b.d)}. Ahorrás unos ${k.toLocaleString('es')} kr en 50 litros, ya descontado el desvío.` } : { b: near, t: `La que conviene${near === zone[0] ? ': la más cercana' : ''}`, say: `A ${fmtKm(near.d)}${near === zone[0] ? '' : ', la más barata de las más cercanas'}.` };
}
view('cerca', {
  title: 'Cerca', snap: 'mid', layers: () => ['services'],
  enter() { drawServ(); if (!live.services) loadServices(); loadGas(); fitServ(); },
  html() {
    const f = from(), all = (ONE[kind] ? tidyServ() : mine()).map(x => ({ ...x, d: km(f, x.s), v: x.s.gas ? x.s.gas[fuel] : null })).sort((a, b) => a.d - b.d), F = kind === 'fuel' && live.gas;
    const best = F && pickFuel(all), cheap = F && order === 'cheap', zone = cheap ? all.filter(x => x.v != null && x.d < 40 && !sea(x.s)) : all; // "más barata" compara solo lo que queda a 40 km
    const l = (cheap ? zone.sort((a, b) => a.v - b.v || a.d - b.d) : all.sort((a, b) => sea(a.s) - sea(b.s) || a.d - b.d)).slice(0, kind === 'fuel' ? 25 : 40).map(x => ({ ...x, h: kind === 'fuel' ? null : brief(x.s.h) }));
    const ready = kind === 'fuel' ? live.services && all.length : live.osm, on = l.filter(x => !x.h?.shut).slice(0, 25), off = l.filter(x => x.h?.shut).slice(0, 12);
    const row = ({ s, i, d, v, h }) => {
      const name = servName(s), bare = name === ONE[kind], hr = h && (s.h || !ONE[kind]) ? `<small class="hr ${h.c}">${esc(h.t)}</small>` : '', sub = [s.n || s.dud ? s.x : '', feeTxt(s.fee), bare ? 'sin nombre en el mapa' : ''].filter(Boolean).join(', ');
      return `<li class="two"><button data-act="serv:${i}"><svg class="pic" viewBox="0 0 28 28"><rect width="28" height="28" rx="6" fill="${kind === 'health' ? '#c4152b' : '#1457a8'}"/>${M.PICTO[kind]}</svg><span><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}${hr}</span><em>${v != null ? `<b class="price">${kr(v)}</b><small>${far(s, d)}</small>` : far(s, d)}</em></button><a class="ic go" href="${navUrl(s, here() && d < 1.5 ? 'walking' : 'driving')}" target="_blank" rel="noopener" aria-label="Navegar a ${esc(name)}">${GO}</a></li>`;
    };
    return `${chips('kind', Object.entries(SERV), kind).replace('class=', 'data-aim class=')}${askPos()}
      ${F ? `${seg('fuel', [['d', 'Diésel'], ['b', 'Nafta 95']], fuel)}${seg('order', [['near', 'Más cerca'], ['cheap', 'Más barata']], order)}
        ${best ? `<button class="best" data-act="serv:${best.b.i}"><span><small>${best.t}</small><b>${esc(best.b.s.n)}</b><small>${best.say}</small></span><b class="price">${kr(best.b.v)}</b></button>` : ''}` : kind === 'fuel' && live.gasTried ? '<p class="note old">No se pudieron bajar los precios de Gasvaktin.</p>' : ''}
      ${ready ? l.length ? `${on.length ? `<ul class="list">${on.map(row).join('')}</ul>` : ''}${off.length ? `<h3>Cerrados ahora</h3><ul class="list">${off.map(row).join('')}</ul>` : ''}${cheap && l.length < 2 ? '<p class="note">No hay otra a menos de 40 km.</p>' : ''}` : cheap ? '<p class="lead">No hay ninguna con precio a menos de 40 km.</p>' : '<p class="lead">No hay ninguno cargado.</p>' : live.servTried ? '<p class="lead">No se pudo bajar la lista.</p><button class="btn" data-act="servload">Probar de nuevo</button>' : '<p class="lead">Bajando la lista de toda Islandia. Queda guardada para usarla sin señal.</p>'}
      <p class="note">${here() ? 'Distancia en línea recta desde donde estás.' : ''} ${F ? `Precios por litro de <a href="https://gasvaktin.is/" target="_blank" rel="noopener">Gasvaktin</a>, sin descuentos, bajados ${ago(live.gasT)}.` : 'Horarios de OpenStreetMap: en invierno y en feriados pueden cambiar.'}</p>`;
  }
});
act('kind', k => { if (k === 'camp') return open('campings'); kind = k; store.set('kind', k); drawServ(); render(true); fitServ(); });
act('fuel', k => { fuel = k; store.set('fuel', k); drawServ(); render(); });
act('order', o => { order = o; render(); });
act('servload', () => { live.servTried = false; render(); loadServices(true); });
act('serv', i => { const s = live.services[i]; if (!s) return; M.flyTo(s, 12); place({ lat: s.lat, lon: s.lon, n: servName(s), serv: s }); });

/* ================= CAMPINGS DE INVIERNO ================= */
const camp = id => ISL.winterCamps.find(c => c.id === id), CHECKED = ISL.CAMPS_CHECKED.split('-').reverse().map(Number).join('/');
const campPic = ok => ok ? `<svg class="pic" viewBox="0 0 28 28"><rect width="28" height="28" rx="6" fill="#1457a8"/>${M.PICTO.camp}</svg>` : `<svg class="pic" viewBox="0 0 28 28"><rect x="1" y="1" width="26" height="26" rx="6" fill="#fff" stroke="#1457a8" stroke-width="2" stroke-dasharray="3 2.200"/>${M.PICTO.camp.replaceAll('#fff', '#1457a8')}</svg>`;
const campLink = w => /parka\.is/.test(w) ? 'Ver y reservar en Parka' : /campeasy/.test(w) ? 'Ver ficha en CampEasy' : /ferdalag|\/\/www\.(east|west|northiceland)\./.test(w) ? 'Ficha oficial de turismo' : 'Página oficial';
const campOk = id => !!store.get('campOk', {})[id];
const campSays = c => campOk(c.id) ? 'Confirmado por ustedes' : c.sms ? 'Solo con reserva: SMS el día antes' : c.ok ? 'Abre en invierno' : 'Sin confirmar: llamá antes';
// la misma noche que cuenta la ficha: mínima y viento más fuerte, de 18 a 9
const night = c => { const n = tonight(c, undefined, false); return n ? `${Math.round(n.min)}° ${lvm(n.wind.v)}` : ''; };
// mensaje para reservar, con la noche que figura en el viaje; sin fecha en el viaje, para mañana
const smsUrl = c => {
  const next = isoDay(Date.now() + 864e5), d = campNight(c.id) || next, day = new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return `sms:${c.ph.replace(/ /g, '')}?&body=${encodeURIComponent(`Hello! Can we stay ${d === next ? 'tomorrow night, ' : d === isoDay() ? 'tonight, ' : 'on the night of '}${day}, with one campervan and ${people().length} people? Thank you`)}`;
};
const callBtn = (c, k, txt = `Llamar al ${c.ph}`) => c.ph ? `<a class="btn ${k}" href="tel:${c.ph.replace(/ /g, '')}">${txt}</a>` : '';
const campRow = (c, sub, f) => `<li><button data-act="camp:${c.id}">${campPic(c.ok)}<span><b>${esc(c.n)}</b><small>${esc(sub)}</small></span><em>${f ? fmtKm(km(f, c)) : ''}${f && night(c) ? `<small>${night(c)}</small>` : ''}</em></button></li>`;
const openCamps = () => ISL.winterCamps.filter(c => !campShut(c));
// tarjeta de dónde duermen: estado, noche y cómo avisar, sin entrar a la ficha
export function campCard(c, label, day) {
  const n = tonight(c, day), sure = campOk(c.id);
  return `<div class="nite"><button data-act="nite:${c.id}:${day || ''}">${campPic(c.ok || sure)}<span><small>${label}</small><b>${esc(c.n)}</b><small>${esc(campShut(c, day ? Date.parse(day) : undefined) || campSays(c))}</small>${n ? `<span>Mínima ${Math.round(n.min)}°, viento hasta ${lvm(n.wind.v)} ${U()}</span>` : ''}</span></button>
    <div class="row wrap">${c.sms && !sure ? `<a class="btn" href="${smsUrl(c)}">Mandar SMS</a>` : callBtn(c, sure || c.ok ? 'alt' : '', 'Llamar')}<a class="btn alt" href="${navUrl(c)}" target="_blank" rel="noopener">Navegar</a></div></div>`;
}
// el día antes de un camping que se reserva por mensaje
export function smsWarn(i) {
  const c = campOf(i); if (!c?.sms || campOk(c.id)) return '';
  return `<div class="campbad"><b>Hoy: mandar el SMS a ${esc(c.n.split(',')[0])} para mañana</b><p>Sin reserva no reciben. El mensaje ya sale escrito, en inglés.</p><div class="row wrap"><a class="btn" href="${smsUrl(c)}">Mandar SMS</a><button class="btn alt" data-act="campok:${c.id}:1">Ya está</button></div></div>`;
}
// aviso para las noches del viaje que caen en un camping cerrado o dudoso
export function nightWarn(i) {
  const d = trip().days[i], w = campOf(i), c = d && ISL.campings.find(x => x.bad && (w ? x.id === w.id : (d.sleep || '').includes(x.key))); if (!c || campOk(c.id)) return '';
  return `<div class="campbad"><b>${esc(c.n)} puede estar cerrado</b><p>${esc(c.bad)} <a href="${esc(c.src)}" target="_blank" rel="noopener">Ver la fuente</a></p><ul class="list">${c.alt.map(camp).filter(x => x && !campShut(x, Date.parse(trip().start) + i * 864e5)).map(x => campRow(x, campSays(x))).join('')}</ul></div>`;
}
view('campings', {
  title: 'Campings en invierno', snap: 'mid', layers: () => ['camps'],
  enter() { const l = openCamps(); M.drawPin(null); M.drawCamps(l); if (here()) fitNear(l); else M.fitIceland(); },
  html() {
    const f = from(), by = l => l.sort((a, b) => km(f, a) - km(f, b)), shut = by(ISL.winterCamps.filter(c => campShut(c)));
    return `${askPos()}<p class="note">Del más cercano al más lejano. A la derecha, la mínima y el viento más fuerte (${U()}) de esta noche, hasta las 9.</p><ul class="list">${by(openCamps()).map(c => campRow(c, campSays(c), f)).join('')}</ul>
      ${shut.length ? `<h3>Cerrados hoy, no están en el mapa</h3><ul class="list">${shut.map(c => campRow(c, campShut(c), f)).join('')}</ul>` : ''}
      <p class="note">Apertura revisada a mano el ${CHECKED}. ${live.camps ? `Los que usan Parka se comparan además con su estado allí, copiado ${ago(live.camps.t)}.` : 'No se pudo bajar el estado del día de Parka.'} No hay una fuente en vivo para todos: llamá antes de contar con uno.</p>`;
  }
});
act('campings', () => current().name === 'campings' ? back() : open('campings'));
view('camping', {
  title: a => a.n, snap: 'mid', layers: () => ['camps'], enter(a) { M.drawPin(a); }, leave: () => M.drawPin(null),
  html(c) {
    const shut = campShut(c, c.on ? Date.parse(c.on) : undefined), sure = campOk(c.id), st = live.camps && c.p && live.camps.s[c.p], own = campLink(c.w), ask = c.ph && !c.ok;
    const web = k => `<a class="btn ${k}" href="${esc(c.w)}" target="_blank" rel="noopener">${own}</a>`;
    return `<p class="lead">${esc(shut && !sure ? shut : campSays(c))}</p>${shut && sure ? `<p>${esc(shut)}.</p>` : ''}
      ${nightHtml(c, c.on)}
      ${c.sms && !sure ? `<a class="btn main" href="${smsUrl(c)}">Mandar SMS para reservar</a>` : ask && !sure ? callBtn(c, 'main') : web('main')}
      <div class="row wrap">${ask && !sure && !c.sms ? '' : callBtn(c, 'alt')}${go(c)}${ask && !sure ? web('alt') : ''}<button class="btn alt" data-act="check:${c.lat}:${c.lon}:${encodeURIComponent(c.n)}">¿Cómo está el camino?</button></div>
      <button class="switch" role="switch" aria-checked="${sure}" data-act="campok:${c.id}"><span>Confirmado: ya hablamos y abre</span><i></i></button>
      ${c.note ? `<p>${esc(c.note)}</p>` : ''}
      <p class="note">${c.ok ? `Que abre en invierno lo informa ${esc(c.src)}` : `Lo listan ${esc(c.src)}, pero no encontré confirmación del camping`}. Revisado el ${CHECKED}.${st === 'open' ? ` En Parka figura abierto (${ago(live.camps.t)}).` : ''}${own === 'Página oficial' ? '' : ' No encontré una página propia de este camping.'}</p>
      ${forecast(c, { night: false })}`;
  }
});
// `on`: la noche del viaje (AAAA-MM-DD) desde la que se abrió; sin fecha, la de hoy
export function openCamp(c, on) { M.drawCamps(openCamps()); M.flyTo(c, 10); if (on) setDay(on); open('camping', { ...c, on }); }
act('camp', id => { const c = camp(id); if (c) openCamp(c); });
act('nite', (id, on) => openCamp(camp(id), on));
act('campok', (id, yes) => { const o = store.get('campOk', {}); o[id] = yes === '1' || !o[id]; store.set('campOk', o); render(); });
on('camps', () => { const n = current().name; if (['campings', 'camping'].includes(n)) M.drawCamps(openCamps()); if (['campings', 'camping', 'viaje'].includes(n)) render(); });

/* ================= UN LUGAR ================= */
view('lugar', {
  title: a => a.n || 'Este punto', snap: 'mid',
  enter: a => M.drawPin(a),
  leave: () => M.drawPin(null),
  html(a) {
    const near = (live.roads || []).filter(r => r.geo).map(r => ({ r, d: Math.min(...r.geo.map(l => Math.min(...l.map(c => Math.abs(c[0] - a.lat) < .3 ? km(a, { lat: c[0], lon: c[1] }) : 99)))) })).filter(x => x.d < 8).sort((x, y) => x.d - y.d).slice(0, 2);
    const cam = nearest(live.cams, a), pk = nearest(ISL.parkings, a), fu = nearest((live.services || []).filter(s => s.k === 'fuel' && !s.dud), a), s = a.serv, g = s && s.gas;
    const rows = [
      ...near.map(({ r }) => `<li><button data-act="road:${r.id}"><i class="sw" style="--c:${r.color}"></i><span><b>${esc(r.name)}</b><small>${esc(r.label)}${r.extra ? ', ' + esc(r.extra) : ''}</small></span></button></li>`),
      pk && pk.d < 3 ? `<li><button data-act="park:${parkIdx(pk.x)}"><span class="pp">P</span><span><b>${esc(pk.x.n)}</b><small>${esc(pk.x.price)}</small></span><em>${fmtKm(pk.d)}</em></button></li>` : '',
      fu && !(s && s.k === 'fuel') ? `<li><button data-act="serv:${live.services.indexOf(fu.x)}"><svg class="pic" viewBox="0 0 28 28"><rect width="28" height="28" rx="6" fill="#1457a8"/>${M.PICTO.fuel}</svg><span><b>${esc(fu.x.n || 'Nafta')}</b><small>Nafta más cercana${fu.x.gas ? `. Diésel ${kr(fu.x.gas.d)}, 95 ${kr(fu.x.gas.b)}` : ''}</small></span><em>${fmtKm(fu.d)}</em></button></li>` : ''
    ].join('');
    return `${g ? `<div class="facts"><div><b>${kr(g.d)}</b><small>diésel, por litro</small></div><div><b>${kr(g.b)}</b><small>nafta 95, por litro</small></div></div>${g.dd ? `<p class="note">Con llavero o app de ${esc(g.co)}: diésel ${kr(g.dd)}, nafta ${kr(g.bd)}.</p>` : ''}<p class="note">Gasvaktin, precios bajados ${ago(live.gasT)}. En el surtidor puede haber cambiado.</p>` : ''}${dist(a) ? `<p class="note">A ${dist(a)} de donde estás, en línea recta.</p>` : ''}
      <button class="btn main" data-act="check:${a.lat}:${a.lon}:${encodeURIComponent(a.n || 'este punto')}">¿Cómo está el camino?</button>
      <div class="row wrap">${go(a)}<a class="btn alt" href="${appleUrl(a)}" target="_blank" rel="noopener">Apple Maps</a><button class="btn alt" data-act="addstop">Sumar al viaje</button></div>
      ${s && (s.h || s.ph || /^https?:/.test(s.w)) ? `<p>${s.h ? `<b class="hr ${brief(s.h).c}">${esc(brief(s.h).t)}</b><br>${(lines(s.h) || []).map(esc).join('<br>')}<br>` : ''}${s.ph ? `<a href="tel:${esc(s.ph.replace(/[^+\d]/g, ''))}">${esc(s.ph)}</a><br>` : ''}${/^https?:/.test(s.w) ? `<a href="${esc(s.w)}" target="_blank" rel="noopener">Sitio web</a>` : ''}</p>` : ''}
      ${forecast(a)}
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
export function openCheck(pts, title, day, skip = []) { chk = { pts, title, dep: 0, day, skip, res: null, rt: null, busy: true }; M.drawPin(null); open('camino', {}, { to: 'mid' }); runCheck(true); }
async function runCheck(fit) {
  const c = chk; c.busy = true; c.fail = false; render();
  let rt = await route(c.pts); if (rt) { rt = await openRoute(c.pts, rt).catch(() => null) || rt; await routeGusts(rt); } if (c !== chk) return;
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
    const bad = r.segs.filter(s => s.risk >= 2), to = c.pts[c.pts.length - 1];
    return `<div class="verdict v-${r.level}">${SIGN[r.level]}<div><h2>${r.title}</h2><p>${r.why.map(esc).join('. ')}.</p></div></div>
      ${head}
      ${c.rt.avoids ? `<p>El camino más corto está cerrado (${esc([...new Set(c.rt.avoids)].slice(0, 2).join('; '))}). Este da la vuelta por otro lado: ${fmtKm(Math.max(0, c.rt.more))} más.</p>` : ''}
      ${c.skip.length ? `<p class="note">Sin contar ${esc(c.skip.join(', '))}. Para revisar ese desvío, tocá el lugar en el día.</p>` : ''}
      <div class="facts"><div><b>${fmtKm(c.rt.km)}</b><small>de ruta</small></div><div><b>${fmtDur(c.rt.h)}</b><small>sin paradas ni nieve</small></div><div><b>${hUTC(r.arrive)}</b><small>${r.sun ? (r.dark ? 'llegás de noche' : `anochece ${hm(r.sun.set)}`) : 'llegada'}</small></div></div>
      ${bar(r)}
      ${r.wind ? `<p>Lo más ventoso: viento medio de ${lvm(r.wind.f)} ${U()} previsto por Veður para las ${hUTC(r.wind.t)} cerca del km ${Math.round(r.wind.at)}, según ${esc(r.wind.n)}.</p>` : ''}
      ${r.om ? `<p>Ráfaga más fuerte prevista por Open-Meteo: ${lv(r.om.g)} ${U()} para las ${hUTC(r.om.t)} cerca del km ${Math.round(r.om.at)}.</p>` : ''}
      ${r.gust ? `<p>Ráfaga más fuerte medida en el camino: ${lv(r.gust.g)} ${U()} en ${esc(r.gust.n)} a las ${hUTC(r.gust.t)}.</p>` : ''}
      ${bad.length ? `<h3>Tramos con problemas</h3><ul class="list">${bad.map(s => `<li><button data-act="road:${s.id}"><i class="sw" style="--c:${s.color}"></i><span><b>${esc(s.name)}</b><small>${esc(s.label)}${s.extra ? ', ' + esc(s.extra) : ''}</small></span><em>km ${Math.round(s.from)}</em></button></li>`).join('')}</ul>` : ''}
      ${r.points.length ? `<h3>Avisos en el camino</h3><ul class="list">${r.points.map(p => `<li><div><i class="sw" style="--c:#ffcf1f"></i><span><b>${esc(p.label)}</b><small>${esc(p.txt)}</small></span><em>km ${Math.round(p.at)}</em></div></li>`).join('')}</ul>` : ''}
      ${r.cams.length ? `<h3>Cámaras en orden de paso</h3><div class="strip cams">${r.cams.slice(0, 20).map(x => camPic(x)).join('')}</div>` : ''}
      ${r.tolls.length ? `<h3>Peajes</h3><ul class="list">${r.tolls.map(p => `<li><a href="${p.w}" target="_blank" rel="noopener"><span class="pp">kr</span><span><b>${esc(p.n)}, ${esc(p.price)}</b><small>${esc(p.how)}</small></span><em>km ${Math.round(p.at)}</em></a></li>`).join('')}</ul>` : ''}
      ${r.fuel.length ? `<p>Nafta en el camino: ${r.fuel.filter((x, i, a) => !i || x.at - a[i - 1].at > 3).slice(0, 8).map(x => `${esc(x.n || 'estación')} (km ${Math.round(x.at)}${x.gas ? `, diésel ${kr(x.gas.d)}` : ''})`).join(', ')}.</p>` : ''}
      <div class="row wrap">${c.rt.avoids ? go(to, [1 / 3, 2 / 3].map(k => c.rt.line[Math.floor(c.rt.line.length * k)])) : go(to)}<a class="btn alt" href="https://umferdin.is/en" target="_blank" rel="noopener">Confirmar en Umferðin</a></div>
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
act('res', i => { const r = results[i]; $('#q').value = ''; $('#q').blur(); q = ''; if (root() === 'clima') return goSpot(r); M.flyTo(r, 11); open('lugar', { n: r.n, lat: r.lat, lon: r.lon }, { replace: true }); });

view('sos', {
  title: 'Emergencia', snap: 'full',
  html() {
    const p = state.pos, f = from(), clinics = (live.services || []).filter(s => s.k === 'health' && /Hospital|Centro/.test(s.x) && /heilsug|HSN|HVE|HSU|HSS/i.test(s.n) && !ISL.er.some(e => km(e, s) < 1) && !(onIsland(s) && !onIsland(f))), h = clinics.map(x => ({ x, d: byRoad(f, x) })).sort((a, b) => a.d - b.d)[0], er = ISL.er.map(e => ({ e, d: byRoad(f, e) })).sort((x, y) => x.d - y.d).slice(0, 2);
    const pic = `<svg class="pic" viewBox="0 0 28 28"><rect width="28" height="28" rx="6" fill="#c4152b"/>${M.PICTO.health}</svg>`;
    return `<a class="call" href="tel:112">Llamar al 112</a><p>Policía, ambulancia y rescate. Atienden en inglés.</p>
      <h3>Dónde estás</h3>${p ? `<p class="coords">${p.lat.toFixed(5)}<br>${p.lon.toFixed(5)}</p><p class="note">Precisión ${Math.round(p.acc || 0)} m, ${ago(p.t)}.</p><button class="btn" data-act="share">Mandar mi ubicación</button>` : '<p>Todavía no hay ubicación.</p><button class="btn" data-act="locate">Activar ubicación</button>'}
      <h3>Si no es de vida o muerte</h3><a class="btn" href="tel:1700">Enfermería por teléfono: 1700</a><p class="note">Atiende las 24 horas. Te dicen si hace falta ir y a dónde: en los pueblos el centro de salud abre pocas horas.</p>
      <h3>Hospitales con guardia las 24 horas</h3><ul class="list">${er.map(({ e, d }) => `<li><button data-act="er:${ISL.er.indexOf(e)}">${pic}<span><b>${esc(e.n)}</b><small>${esc(e.at)}</small></span><em>${fmtKm(Math.round(d))}</em></button></li>`).join('')}</ul>
      ${h ? `<h3>Centro de salud más cercano</h3><ul class="list"><li><button data-act="serv:${live.services.indexOf(h.x)}">${pic}<span><b>${esc(h.x.n)}</b><small>${esc(h.x.h ? brief(h.x.h).t : 'Sin horario cargado: llamá antes al 1700')}</small></span><em>${fmtKm(h.d < 10 ? h.d : Math.round(h.d))}</em></button></li></ul>` : ''}
      <p class="note">Kilómetros por ruta, aproximados: funcionan sin señal.</p>
      <h3>También sirve</h3><div class="row wrap"><a class="btn alt" href="tel:1777">Rutas: 1777</a><a class="btn alt" href="https://safetravel.is/" target="_blank" rel="noopener">SafeTravel</a></div><p class="note">El 1777 atiende de 6:30 a 22.</p>`;
  }
});
// cuánto hay por ruta, a ojo y sin señal: cerca, la recta más un tercio; lejos, hasta la ruta 1, por ella para el lado más corto y hasta el destino
const ringAt = p => ISL.ring.reduce((a, [lat, lon], i) => { const d = km(p, { lat, lon }); return d < a.d ? { d, i } : a; }, { d: Infinity });
function byRoad(a, b) { const d = km(a, b), x = ringAt(a), y = ringAt(b), n = Math.abs(x.i - y.i); return d < 30 ? d * 1.3 : Math.max(d * 1.1, 20 * Math.min(n, ISL.ring.length - n) + 1.3 * (Math.max(0, x.d - 7) + Math.max(0, y.d - 7))); }
// Vestmannaeyjar, Grímsey y Hrísey: hay que ir en ferry o avión, así que no son "lo más cercano" para quien está en la isla grande
const onIsland = p => p.lat < 63.5 && p.lon > -20.45 && p.lon < -20.1 || p.lat > 66.5 && p.lon < -17.7 && p.lon > -18.2 || p.lat > 65.97 && p.lat < 66.04 && p.lon > -18.44 && p.lon < -18.32;
act('er', i => { const e = ISL.er[i]; place({ n: e.n, lat: e.lat, lon: e.lon, serv: { k: 'health', n: e.n, h: '24/7', ph: e.ph, w: '' } }); M.flyTo(e, 11); });
act('sos', () => open('sos'));
act('share', async () => {
  const p = state.pos; if (!p) return; const text = `Estoy acá: ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)} https://maps.google.com/?q=${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
  if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } } copy(text, 'Ubicación copiada');
});

/* ================= TOQUES EN EL MAPA ================= */
on('maptap', ({ hit, lat, lon }) => {
  if (current().name === 'clima') { const s = hit && hit.layer === 'stations' && live.stations[hit.id]; if (inIceland({ lat, lon })) pickSpot(s || { lat, lon }); return; }
  if (current().name === 'auroras') return pickAurora({ lat, lon });
  if (current().name === 'alertas') return tapAlert({ lat, lon });
  M.reveal({ lat, lon });
  if (hit) {
    const { layer, id } = hit;
    if (layer === 'cams') { const c = live.cams.find(x => x.id === String(id)); if (c) return open('camara', c); }
    if (layer === 'parks') return open('pago', { i: id });
    if (layer === 'camps') { const c = camp(id); if (c) return open('camping', c); }
    if (layer === 'services') { const s = live.services[id]; return place({ lat: s.lat, lon: s.lon, n: s.n || SERV[s.k], serv: s }); }
    if (layer === 'points') return open('aviso', live.points[id]);
    if (layer.startsWith('roads')) { const r = live.roads.find(x => x.id === id); if (r) return open('tramo', { r, mid: { lat, lon } }); }
    if (layer === 'stations') { const s = live.stations[id]; return place({ lat: s.lat, lon: s.lon, n: s.n }); }
    if (layer === 'stops') { const s = dayStops()[id]; if (s) return place({ lat: s.lat, lon: s.lon, n: s.n }); }
    if (layer === 'car') return open('parking');
    if (layer === 'pin') return;
  }
  if (!inIceland({ lat, lon })) return;
  place({ lat, lon });
});
on('wx', () => { recheck(); if (['clima', 'lugar', 'tramo', 'camara', 'viaje', 'camping', 'campings'].includes(current().name)) render(); });
on('roads', () => { live.roadsTried = true; drawRoads(); M.drawStations(); recheck(); if (['rutas', 'lugar', 'camara'].includes(current().name)) render(); });
on('services', () => { live.servTried = true; drawServ(); recheck(); if (['cerca', 'lugar', 'sos'].includes(current().name)) render(); });
let mv; on('mapmove', () => { clearTimeout(mv); mv = setTimeout(() => { if (current().name === 'rutas' || (['parking', 'cerca'].includes(current().name) && !here())) render(); }, 180); });
export { loadRoads };
