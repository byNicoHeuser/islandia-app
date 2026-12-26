// Herramientas del mapa: Rutas, Clima, Parking, Cerca, un lugar, el camino y SOS.
import { $, $$, esc, store, on, km, key, typos, fmtKm, fmtDur, plural, hUTC, hm, dayLabel, isoDay, ago, toast, copy, navUrl, appleUrl, U, inIceland, emit, pad2, spd, DIAS } from './core.js';
import { live, CLS, openHours, roadsStale, nearest, SERV, loadServices, loadGas, campShut, loadRoads, searchPlaces, tonight, ALERT } from './feeds.js';
import * as M from './map.js';
import { state, here, view, act, onInput, open, back, render, aim, current, root, seg, chips, lv, lvm, SIGN, photo } from './ui.js';
import { pickAurora } from './aurora.js';
import { forecast, stationLine, pickSpot, goSpot, nightHtml, setDay } from './wx.js';
import { route, analyze, at as wayAt, routeGusts, openRoute } from './route.js';
import { trip, dayStops, campOf, campNight, people, ahead } from './trip.js';
import { tapAlert } from './alerts.js';
import { brief, lines } from './hours.js';

const from = () => here() || M.center();
const dist = p => { const h = here(); return h ? fmtKm(km(h, p)) : ''; };
// via: puntos [lon, lat] por donde tiene que pasar, para que Google no vuelva a elegir el camino cerrado
const go = (p, via = [], main = '') => `<a class="btn ${main}" href="${navUrl(p)}${via.length ? '&waypoints=' + via.map(v => v[1] + ',' + v[0]).join('%7C') : ''}" target="_blank" rel="noopener">Navegar</a>`;
// encuadra donde estás y lo más cercano, para ver opciones sin mover el mapa
const fitNear = list => { const h = here(); if (h) M.fit([h, ...list.slice().sort((a, b) => km(h, a) - km(h, b)).slice(0, 4)].map(p => [p.lon, p.lat])); };
const place = p => { open('lugar', p); };
// distancia de un punto a la línea de un tramo, en km
const toLine = (p, r) => { const k = 111.19 * Math.cos(p.lat * Math.PI / 180); let b = 1e9; for (const l of r.geo || []) for (let i = 1; i < l.length; i++) {
  const x = (l[i - 1][1] - p.lon) * k, y = (l[i - 1][0] - p.lat) * 111.19, u = (l[i][1] - p.lon) * k - x, v = (l[i][0] - p.lat) * 111.19 - y, q = u * u + v * v, t = q ? Math.max(0, Math.min(1, -(x * u + y * v) / q)) : 0; b = Math.min(b, Math.hypot(x + t * u, y + t * v)); } return b; };

/* ================= RUTAS ================= */
// la marca cambia cada 5 minutos: sin ella el navegador repite la imagen vieja mientras la app sigue abierta
const camUrl = u => `${u}${u.includes('?') ? '&' : '?'}t=${Math.floor(Date.now() / 3e5)}`;
const camPic = (c, s = c.shots[0]) => `<button class="cam" data-act="cam:${esc(c.id)}">${photo(s.url)}<span>${esc(c.n)}</span></button>`;
let onlyBad = store.get('onlyBad', false), ring = store.get('ring', false);
const RING = new Set(ISL.ringRoad); let nearRing = null;
// avisos y cámaras a menos de 1 km de la Ring Road; se calcula una vez por cada copia del estado
function onRing(p) {
  if (nearRing?.of !== live.roads) { const c = new Set(); for (const r of live.roads) if (RING.has(r.id)) for (const l of r.geo || []) l.forEach((q, i) => { const w = l[i - 1] || q, n = Math.max(1, Math.ceil(km({ lat: w[0], lon: w[1] }, { lat: q[0], lon: q[1] }) / .4)); for (let s = 1; s <= n; s++) c.add(Math.round((w[0] + (q[0] - w[0]) * s / n) * 100) + ',' + Math.round((w[1] + (q[1] - w[1]) * s / n) * 50)); }); nearRing = { of: live.roads, c }; }
  const a = Math.round(p.lat * 100), b = Math.round(p.lon * 50); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (nearRing.c.has((a + i) + ',' + (b + j))) return true; return false;
}
/* La Ring Road por partes: contesta "¿está abierta de Vík a Höfn?" con lo guardado, también sin señal */
const byId = id => (live.roads || []).find(r => r.id === id), segsOf = p => p[3].map(byId).filter(Boolean);
const long = r => (r.geo || []).reduce((s, l) => s + l.reduce((a, c, i) => i ? a + km({ lat: l[i - 1][0], lon: l[i - 1][1] }, { lat: c[0], lon: c[1] }) : 0, 0), 0) || 1;
// lo peor, en palabras. "Libre" solo si todos los tramos están verdes
function partSays(l) {
  const n = f => l.filter(f).length, of = x => `en ${x} de ${plural(l.length, 'tramo', 'tramos')}`, nd = n(r => r.cls === 'nd'), shut = n(r => r.cls === 'shut' || r.cls === 'mont'), hard = n(r => r.cls === 'hard'), ice = l.filter(r => r.cls === 'ice'), odd = l.filter(r => r.cls === 'ok' && r.risk > 1), ok = n(r => r.cls === 'ok');
  if (!l.length || nd === l.length) return 'Sin datos ahora';
  const snow = ice.filter(r => /nieve/i.test(r.label)).length, what = snow === ice.length ? 'Nieve' : snow ? 'Hielo o nieve' : 'Hielo';
  return (shut ? `Cerrada en ${plural(shut, 'tramo', 'tramos')}` : hard ? `Difícil ${of(hard)}` : ice.length ? `${what} ${of(ice.length)}` : odd.length ? `${odd[0].extra[0].toUpperCase() + odd[0].extra.slice(1)} ${of(odd.length)}` : nd ? `Libre ${of(ok)}` : 'Libre') + (nd ? `, ${nd} sin datos` : '');
}
const partBar = l => `<i class="pbar">${l.map(r => `<i ${r.cls === 'nd' ? 'class="nd" ' : ''}style="flex:${long(r).toFixed(1)};--c:${r.color}"></i>`).join('')}</i>`;
// la parte donde está la persona, si hay un tramo de la ruta 1 a menos de 15 km
function partHere() { const h = here(); if (!h) return -1; const b = ISL.ringParts.map((p, i) => ({ i, d: Math.min(...segsOf(p).map(r => toLine(h, r))) })).sort((a, b) => a.d - b.d)[0]; return b.d < 15 ? b.i : -1; }
function partList() {
  const me = partHere(), n = ISL.ringParts.length;
  return Array.from({ length: n }, (_, k) => (k + Math.max(0, me)) % n).map(i => { const p = ISL.ringParts[i], l = segsOf(p); return `<li><button data-act="part:${i}"><span><b>${p[0]} a ${p[1]}</b>${i === me ? '<u>Estás acá</u>' : ''}${partBar(l)}<small>${partSays(l)}</small></span><em>${p[2]} km</em></button></li>`; });
}
act('part', i => { const c = segsOf(ISL.ringParts[i]).flatMap(r => (r.geo || []).flat()); if (c.length) M.fit(c.map(x => [x[1], x[0]])); open('parte', { i: +i }); });
const townOf = n => M.TOWNS.find(t => t.n.startsWith(n));
view('parte', {
  title: a => `${ISL.ringParts[a.i][0]} a ${ISL.ringParts[a.i][1]}`, snap: 'mid',
  html({ i }) {
    const p = ISL.ringParts[i], l = segsOf(p), start = townOf(p[0]), mid = r => { const g = (r?.geo || []).flat(), c = g[g.length >> 1]; return c ? { lat: c[0], lon: c[1] } : start; };
    // en orden de paso: el tramo más cercano, y adentro del tramo, la distancia al anterior
    const along = (list, max) => list.map(x => { let b = 0, d = 1e9; l.forEach((r, k) => { const y = toLine(x, r); if (y < d) { d = y; b = k; } }); return { x, d, o: b * 1e3 + km(x, b ? mid(l[b - 1]) : start) }; }).filter(o => o.d < max).sort((a, b) => a.o - b.o).map(o => o.x);
    const pts = along(live.points, .5), cams = along(live.cams, .8), alt = i === 0 && byId(ISL.ringAlt);
    return `<p class="lead">${partSays(l)}</p>${partBar(l)}<p class="note">${p[2]} km. Vegagerðin, ${ago(live.roadsT)}.</p>
      <button class="btn main" data-act="partway:${i}">¿Cómo está el camino?</button>
      ${cams.length ? `<h3>Cámaras en orden de paso</h3><div class="strip cams">${cams.slice(0, 20).map(c => camPic(c)).join('')}</div>` : ''}
      ${pts.length ? `<h3>Avisos</h3><ul class="list">${pts.map(x => notice(x)).join('')}</ul>` : ''}
      <h3>Tramos en orden</h3><ul class="list">${l.map(r => roadRow(r)).join('')}</ul>
      ${alt ? `<h3>Alternativa a Hellisheiði, por la ruta 39</h3><ul class="list">${roadRow(alt)}</ul>` : ''}`;
  }
});
act('partway', i => { const p = ISL.ringParts[i], a = townOf(p[0]), b = townOf(p[1]); openCheck([{ ...a }, { ...b }], p[1]); });
// número de ruta en el cartel amarillo del mapa. "Hringvegur" es la 1: con el cartel al lado, repetirlo solo ocupa lugar
const nrOf = r => r.nr || (RING.has(r.id) && r.id !== ISL.ringAlt ? '1' : ''), sign = r => nrOf(r) ? `<i class="nr">${esc(nrOf(r))}</i>` : '', short = r => String(nrOf(r)) === '1' ? r.name.replace(/^Hringvegur\.?:\s*/, '') : r.name;
const roadRow = (r, side = '') => `<li><button data-act="road:${r.id}"><i class="sw" style="--c:${r.color}"></i><span><b>${sign(r)}${esc(short(r))}</b><small>${esc(r.code === 'OTHEKKT' ? 'Sin datos ahora' : r.label)}${r.extra ? ', ' + esc(r.extra) : ''}</small></span>${side ? `<em>${side}</em>` : ''}</button></li>`;
/* Para tener en cuenta: primero la ruta del viaje. Adentro de cada grupo, por gravedad y después por distancia */
const RANK = { shut: 1, hard: 2 }, rank = r => /prohibido/i.test(r.label) ? 0 : RANK[r.cls] || (r.risk > 4 ? 2 : 3), unfold = new Set();
function heed(l) {
  const h = here(), me = h || M.center(), own = r => String(nrOf(r)) === '1', o = l.map(r => ({ r, k: rank(r), d: toLine(me, r) })).sort((a, b) => a.k - b.k || a.d - b.d);
  const group = (key, title, g) => { const all = unfold.has(key) || g.length <= 12; return g.length ? `<h3>${title}</h3><ul class="list">${(all ? g : g.slice(0, 10)).map(x => roadRow(x.r, h && x.d < 900 ? x.d < .5 ? 'acá' : 'a ' + fmtKm(x.d) : '')).join('')}</ul>${all ? '' : `<button class="btn alt" data-act="unfold:${key}">Ver las ${g.length}</button>`}` : ''; };
  return group('ring', 'Para tener en cuenta en la Ring Road', o.filter(x => own(x.r))) + group('rest', `Para tener en cuenta en otras rutas${ring ? '' : ' de la zona'}`, o.filter(x => !own(x.r)));
}
act('unfold', k => { unfold.add(k); render(); });
// un aviso en una lista: lo que está solo en islandés se muestra resumido o se invita a leerlo
const notice = (p, side) => `<li><button data-act="point:${p.i}"><i class="sw" style="--c:#ffcf1f"></i><span><b>${esc(p.label)}</b><small>${esc(p.sum || (p.is ? 'En islandés: tocá para traducirlo' : p.txt))}</small></span>${side ? `<em>${side}</em>` : ''}</button></li>`;
view('rutas', {
  title: 'Estado de rutas', snap: 'peek', peek: 250, after() { const e = lastCam && $(`.cams [data-act="cam:${CSS.escape(lastCam)}"]`, $('#body')); if (e) e.parentNode.scrollLeft = e.offsetLeft - 18; }, layers: () => ['roads', 'roads-mont', 'roads-case', 'roads-closed', 'points', 'cams'],
  html() {
    if (!live.roads) return `<p class="lead">${live.roadsTried ? 'No se pudo bajar el estado de rutas.' : 'Bajando el estado de rutas…'}</p><div class="row wrap"><button class="btn" data-act="reload">Probar de nuevo</button><a class="btn alt" href="https://umferdin.is/en" target="_blank" rel="noopener">Abrir Umferðin</a></div>`;
    const all = !live.roads.some(r => r.geo); // sin el trazado todavía no se sabe qué hay a la vista: se cuenta toda Islandia, nunca "0 cerradas"
    const seen = live.roads.filter(ring ? r => RING.has(r.id) && r.id !== ISL.ringAlt : r => all || r.geo && r.geo.some(l => l.some((c, i) => i % 3 === 0 && M.inView({ lat: c[0], lon: c[1] }))));
    const of = k => seen.filter(r => r.cls === k), shut = of('shut'), hard = of('hard'), ice = of('ice'), mont = of('mont'), me = from(), near = l => l.map(x => ({ x, d: km(me, x) })).sort((a, b) => a.x.minor - b.x.minor || a.d - b.d).map(o => o.x), pts = near(live.points.filter(ring ? onRing : M.inView)), cams = live.cams.filter(c => M.inView(c) && (!ring || onRing(c)));
    cams.sort((a, b) => km(me, a) - km(me, b));
    const list = [...shut, ...hard, ...ice, ...seen.filter(r => r.cls === 'ok' && r.risk > 1)], nd = of('nd'), n = (k, l, t) => `<div style="--c:${CLS[k].color}"><b>${l.length}</b> ${t}</div>`;
    // lo gris no es "todo bien": si es la mitad o más, se dice antes que la cuenta; si es todo, en lugar de la cuenta
    const none = nd.length === seen.length, grey = nd.length ? `<button class="grey" data-act="grey"><i class="sw" style="--c:${CLS.nd.color}"></i><b>${none ? `Vegagerðin no informa ninguna ruta ${ring ? 'de la Ring Road' : all ? 'de Islandia' : 'de esta zona'} ahora` : `${nd.length} de ${plural(seen.length, 'tramo', 'tramos')} sin datos ahora`}</b><span>Por qué</span></button>` : '', most = nd.length * 2 >= seen.length;
    return `${seg('ring', [['', 'Todas las rutas'], ['1', 'Solo Ring Road']], ring ? '1' : '')}
      ${most ? grey : ''}${nd.length && none ? '' : `<div class="tally">${n('shut', shut, shut.length === 1 ? 'cerrada' : 'cerradas')}${n('hard', hard, hard.length === 1 ? 'difícil' : 'difíciles')}${n('ice', ice, 'hielo/nieve')}${n('ok', of('ok'), of('ok').length === 1 ? 'libre' : 'libres')}${n('nd', of('nd'), 'sin datos')}${n('mont', mont, 'sin servicio')}</div>`}${most ? '' : grey}
      ${ring ? `<h3>Por partes</h3><ul class="list parts">${partList().join('')}</ul>` : ''}
      <p class="note ${roadsStale() ? 'old' : ''}">${ring ? 'Tramos de toda la Ring Road, la ruta 1.' : all ? 'Tramos de toda Islandia.' : 'Tramos en lo que ves del mapa.'} Vegagerðin, ${ago(live.roadsT)}.</p>
      ${Date.now() - live.roadsT > 36e5 ? `<p class="note">Vegagerðin lo actualiza cada pocos minutos y esta copia puede haber quedado vieja. Antes de salir, mirá el oficial.</p><a class="btn main" href="https://umferdin.is/en" target="_blank" rel="noopener">Ver el estado en vivo en Umferðin</a>` : ''}
      <button class="switch" role="switch" aria-checked="${onlyBad}" data-act="onlybad"><span>Ocultar rutas libres</span><i></i></button>
      ${cams.length ? `<h3>Cámaras en esta zona</h3><div class="strip cams">${cams.slice(0, 12).map(c => camPic(c)).join('')}</div>` : ''}
      ${heed(list)}
      ${pts.length ? `<h3>Avisos</h3><ul class="list">${pts.slice(0, 20).map(p => notice(p, dist(p) && 'a ' + dist(p))).join('')}</ul>${pts.length > 20 ? `<p class="note">Hay ${pts.length - 20} más. Acercá el mapa para verlos.</p>` : ''}` : ''}
      <details><summary>Qué significa cada color</summary><ul class="plain">${Object.values(CLS).map(c => `<li><i class="sw" style="--c:${c.color}"></i><span><b>${c.short[0].toUpperCase() + c.short.slice(1)}</b><small>${c.long}</small></span></li>`).join('')}</ul></details>
      <div class="row wrap"><a class="btn alt" href="https://umferdin.is/en" target="_blank" rel="noopener">Umferðin</a><a class="btn alt" href="tel:1777">Llamar al 1777</a></div>`;
  }
});
act('ring', v => { ring = !!v; store.set('ring', ring); drawRoads(); if (ring) M.fitIceland(); render(); });
act('onlybad', () => { onlyBad = !onlyBad; store.set('onlyBad', onlyBad); drawRoads(); render(); });
export const drawRoads = () => M.drawRoads(live.roads && (onlyBad || ring) ? live.roads.filter(r => (!ring || RING.has(r.id)) && (!onlyBad || r.cls !== 'ok')) : null, ring && live.roads ? onRing : () => true);
act('grey', () => open('grises'));
view('grises', { title: 'Por qué hay rutas en gris', snap: 'mid', html: () => `<p class="lead">Gris no quiere decir libre.</p><p>Vegagerðin no tiene un estado cargado para ese tramo. A la noche pasa en casi toda la isla, porque muchas rutas se atienden solo de día.</p><p>Tocá un tramo para ver su horario y sus cámaras, o llamá al 1777, de 6:30 a 22.</p><div class="row wrap"><a class="btn" href="tel:1777">Llamar al 1777</a><a class="btn alt" href="https://umferdin.is/en" target="_blank" rel="noopener">Ver en Umferðin</a></div>` });
act('reload', () => { toast('Actualizando…'); emit('refresh'); });
act('road', id => {
  const r = (live.roads || []).find(x => String(x.id) === String(id)); if (!r) return;
  const c = (r.geo || []).flat(); if (c.length) M.fit(c.map(x => [x[1], x[0]]), 11);
  open('tramo', { r, mid: c.length ? { lat: c[c.length >> 1][0], lon: c[c.length >> 1][1] } : null });
});
view('tramo', {
  title: a => a.r.name, snap: 'peek', enter: a => M.drawSel(a.r), pause: () => M.drawSel(null), leave: () => M.drawSel(null),
  html({ r, mid }) {
    const cams = mid ? live.cams.map(c => ({ c, d: Math.min(...r.geo.flat().map(g => km(c, { lat: g[0], lon: g[1] }))) })).filter(x => x.d < 3).map(x => x.c) : [];
    const s = mid && nearest(live.stations, mid);
    const h = openHours(r), blind = r.code === 'OTHEKKT';
    return `<p class="lead"><i class="sw" style="--c:${r.color}"></i>${blind ? 'Sin datos ahora' : esc(r.label)}${r.extra ? ', ' + esc(r.extra) : ''}</p>
      ${blind ? `<p>${h ? `Vegagerðin atiende este tramo ${h}. Fuera de ese horario puede no haber estado.` : r.hours === 0 ? 'No tiene horario fijo de servicio en invierno.' : 'Gris no quiere decir libre: no hay un estado cargado.'}</p>` : ''}
      ${s && s.d < 30 ? stationLine(s) : ''}
      ${cams.length ? `<div class="strip cams">${cams.map(c => camPic(c)).join('')}</div>` : ''}
      ${mid ? `<div class="row wrap"><button class="btn" data-act="check:${mid.lat}:${mid.lon}:${encodeURIComponent(r.name)}">¿Cómo está el camino hasta acá?</button></div>` : ''}<p class="note">${r.reg && !blind ? `Vegagerðin registró este estado a las ${hUTC(r.reg)}, ${ago(r.reg)}, y publicó la lista ${ago(live.roadsT)}.` : `Vegagerðin, ${ago(live.roadsT)}.`}</p>`;
  }
});
// dos rutas casi en el mismo lugar y con estado distinto: elige la persona, no la app
view('cual', { title: '¿Cuál de estas?', snap: 'peek', html: a => `<ul class="list">${a.list.map(r => roadRow(r)).join('')}</ul>` });
act('point', i => { const p = live.points[i]; if (p) { M.flyTo(p, 10); open('aviso', p); } });
const dm = t => { const d = new Date(t); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}${Math.abs(t - Date.now()) > 300 * 864e5 ? '/' + d.getUTCFullYear() : ''}`; };
view('aviso', { title: a => a.label, snap: 'mid', html: a => `${a.sum ? `<p class="lead">${esc(a.sum)}.</p><p class="note">Resumen automático, hecho con palabras sueltas del texto en islandés. Puede equivocarse.</p>` : ''}
  ${a.txt ? `${a.is ? '<h3>Texto original, en islandés</h3>' : ''}<p lang="${a.is ? 'is' : 'en'}" class="orig">${esc(a.txt)}</p><a class="btn" href="https://translate.google.com/?sl=${a.is ? 'is' : 'en'}&tl=es&op=translate&text=${encodeURIComponent(a.txt)}" target="_blank" rel="noopener">Traducir</a>` : '<p class="lead">Vegagerðin lo marcó en este punto, sin más detalle.</p>'}
  <p class="note">${a.since ? `Publicado el ${dm(a.since)}${a.until ? `, vale hasta el ${dm(a.until)}` : ''}. ` : ''}Vegagerðin, ${ago(live.roadsT)}.</p>` });

// Las cámaras de una tira se miran una tras otra. `i`, cuál se está viendo; `box`, de qué tira salió: al volver queda en la última vista
act('cam', (id, b) => openCam(id, b.closest?.('.strip')));
function openCam(id, box) {
  const c = live.cams.find(x => x.id === id), cards = box ? $$('[data-act^="cam:"]', box) : []; if (!c) return;
  const ids = [...new Set(cards.map(x => x.dataset.act.slice(4)))], way = check()?.res?.cams || [], list = ids.map(k => ({ id: k, at: way.find(x => x.id === k)?.at }));
  M.flyTo(c, 10); open('camara', { c, list, i: ids.indexOf(id), box: $$('.strip', $('#body')).indexOf(box), w: cards[1] ? cards[1].offsetLeft - cards[0].offsetLeft : 0 });
}
let lastCam = null; // en Rutas la lista se rehace cuando el mapa termina de volver: hasta entonces se recuerda la cámara
const camAt = (a, n) => live.cams.find(x => x.id === a.list[a.i + n]?.id);
function camGo(n) { const a = current().args, c = current().name === 'camara' && camAt(a, n); if (c) { M.flyTo(c, 10); open('camara', { ...a, c, i: a.i + n }, { replace: true, to: $('#sheet').dataset.snap }); } }
act('camgo', n => camGo(+n));
act('camtry', b => { const f = b.closest('figure'), i = $('img', f); f.classList.remove('off'); i.src = i.src.replace(/&r=\d+$/, '') + '&r=' + Date.now(); });
view('camara', {
  title: a => a.c.n, snap: 'mid',
  enter(a) { const n = camAt(a, 1); if (n) new Image().src = camUrl(n.shots[0].url); }, // la que sigue ya queda bajada
  leave(a) { const p = a && current(); if (p?.strips && a.box >= 0) { p.strips[a.box] = a.i * a.w; p.focus = 'cam:' + a.c.id; } if (p?.name === 'rutas' && a.list.length > 1) lastCam = a.c.id; },
  html({ c, list, i }) {
    const s = nearest(live.stations, c), many = list.length > 1, nav = (n, t) => { const x = camAt({ list, i }, n); return `<button class="btn alt" data-act="camgo:${n}" ${x ? '' : 'disabled'}><small>${t}</small><span>${x ? esc(x.n) : n < 0 ? 'Es la primera' : 'Es la última'}</span></button>`; };
    return `${many ? `<p class="note">${i + 1} de ${list.length}${list[i].at != null ? `, km ${Math.round(list[i].at)} del camino` : dist(c) ? `, a ${dist(c)}` : ''}</p>` : ''}
      <div class="shots">${c.shots.map(x => `<figure><img src="${esc(camUrl(x.url))}" alt="Cámara ${esc(c.n)} ${esc(x.txt)}" data-cam><div class="gone">Sin imagen. <button class="btn alt" data-act="camtry">Probar de nuevo</button></div><figcaption>${esc(x.txt)}</figcaption></figure>`).join('')}</div>
      ${s && s.d < 15 ? stationLine(s) : ''}<div class="row wrap"><button class="btn" data-act="check:${c.lat}:${c.lon}:${encodeURIComponent(c.n)}">¿Cómo está el camino hasta acá?</button></div><p class="note">Imagen de Vegagerðin. De noche puede verse oscura.</p>
      ${many ? `<div class="camnav">${nav(-1, 'Anterior')}${nav(1, 'Siguiente')}</div>` : ''}`;
  }
});
// deslizar la foto de costado hace lo mismo que los botones
let slide = null;
$('#body').addEventListener('touchstart', e => { const t = e.touches[0]; slide = e.touches.length === 1 && e.target.closest('.shots') ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
$('#body').addEventListener('touchend', e => { if (!slide) return; const t = e.changedTouches[0], dx = t.clientX - slide.x, dy = t.clientY - slide.y; slide = null; if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) camGo(dx < 0 ? 1 : -1); }, { passive: true });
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
on('geo', () => { if (!had && here()) { had = true; again(); } });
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
    return `${chips('kind', Object.entries(SERV).filter(([k]) => k !== 'camp'), kind).replace('class=', 'data-aim class=')}${askPos()}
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
act('campings', () => open('campings'));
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
const wayBtn = (a, look) => `<button class="btn ${look}" data-act="check:${a.lat}:${a.lon}:${encodeURIComponent(a.n || 'este punto')}">¿Cómo está el camino?</button>`;
view('lugar', {
  title: a => a.n || 'Este punto', snap: 'mid',
  enter: a => M.drawPin(a),
  leave: () => M.drawPin(null),
  html(a) {
    const near = (live.roads || []).filter(r => r.geo).map(r => ({ r, d: Math.min(...r.geo.map(l => Math.min(...l.map(c => Math.abs(c[0] - a.lat) < .3 ? km(a, { lat: c[0], lon: c[1] }) : 99)))) })).filter(x => x.d < 8).sort((x, y) => x.d - y.d).slice(0, 2);
    const cam = nearest(live.cams, a), pk = nearest(ISL.parkings, a), fu = nearest((live.services || []).filter(s => s.k === 'fuel' && !s.dud && !sea(s)), a), s = a.serv, g = s && s.gas, close = s && here() && km(here(), a) < 10; // a mano, lo que se quiere es ir
    const rows = [
      ...near.map(({ r }) => roadRow(r)),
      pk && pk.d < 3 ? `<li><button data-act="park:${parkIdx(pk.x)}"><span class="pp">P</span><span><b>${esc(pk.x.n)}</b><small>${esc(pk.x.price)}</small></span><em>${fmtKm(pk.d)}</em></button></li>` : '',
      fu && !(s && s.k === 'fuel') ? `<li><button data-act="serv:${live.services.indexOf(fu.x)}"><svg class="pic" viewBox="0 0 28 28"><rect width="28" height="28" rx="6" fill="#1457a8"/>${M.PICTO.fuel}</svg><span><b>${esc(fu.x.n || 'Nafta')}</b><small>Nafta más cercana${fu.x.gas ? `. Diésel ${kr(fu.x.gas.d)}, 95 ${kr(fu.x.gas.b)}` : ''}</small></span><em>${fmtKm(fu.d)}</em></button></li>` : ''
    ].join('');
    return `${g ? `<div class="facts"><div><b>${kr(g.d)}</b><small>diésel, por litro</small></div><div><b>${kr(g.b)}</b><small>nafta 95, por litro</small></div></div>${g.dd ? `<p class="note">Con llavero o app de ${esc(g.co)}: diésel ${kr(g.dd)}, nafta ${kr(g.bd)}.</p>` : ''}<p class="note">Gasvaktin, precios bajados ${ago(live.gasT)}. En el surtidor puede haber cambiado.</p>` : ''}${dist(a) ? `<p class="note">A ${dist(a)} de donde estás, en línea recta.</p>` : ''}
      ${close ? go(a, [], 'main') : wayBtn(a, 'main')}
      <div class="row wrap">${close ? wayBtn(a, 'alt') : go(a)}<a class="btn alt" href="${appleUrl(a)}" target="_blank" rel="noopener">Apple Maps</a><button class="btn alt" data-act="addstop">Sumar al viaje</button></div>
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
// cada consulta vive en los argumentos de su vista: así, al volver, la anterior está como quedó
// `on`: día de salida (AAAA-MM-DD); `h`: hora, o null para ahora mismo
const HOUR = 3600e3, today = () => isoDay(), plus = n => isoDay(Date.now() + n * 864e5), nowH = () => new Date().getUTCHours();
const depart = c => c.h == null ? Date.now() : Date.parse(c.on + 'T00:00:00Z') + c.h * HOUR;
// si la hora elegida ya pasó, se corre a ahora
const settle = c => { if (c.on < today()) { c.on = today(); c.h = null; } if (c.on === today() && c.h != null && c.h <= nowH()) c.h = null; };
const dayTxt = d => d === today() ? 'Hoy' : d === plus(1) ? 'Mañana' : d === plus(2) ? 'Pasado mañana' : `El ${DIAS[new Date(d).getUTCDay()]} ${+d.slice(8)}/${+d.slice(5, 7)}`;
// más allá de donde llega el pronóstico no hay nada que comparar
const tooFar = c => Date.parse(c.on + 'T06:00:00Z') > (live.grid ? live.grid.times.at(-1) : Date.now() + 9 * 864e5);
const origins = () => [...(here() ? [{ n: 'Donde estás', lat: here().lat, lon: here().lon }] : []), ...dayStops().map(s => ({ n: s.n, lat: s.lat, lon: s.lon })), ...M.TOWNS];
act('check', (lat, lon, n) => {
  const o = origins(); let f = o[0]; const to = { n: decodeURIComponent(n), lat: +lat, lon: +lon };
  if (!here() && km(f, to) < 1) f = o.find(x => km(x, to) > 1);
  openCheck([f, to], to.n);
});
// `title` es el título completo cuando la consulta es de un día del viaje (`day`); `date`, la fecha de ese día; `stay`, las horas de visita; `part`, si es lo que queda ('rest') o el día entero ('all')
export function openCheck(pts, title, { day, skip = [], date, stay = 0, part } = {}) {
  const later = date > today(), c = { pts, title, day, skip, stay, part, date: later ? date : null, on: later ? date : today(), h: later ? 9 : null, res: null, rt: null, busy: true };
  M.drawPin(null); open('camino', c, { to: innerHeight < 700 ? 'full' : 'mid' }); runCheck(c); // en un teléfono bajo, a media altura no entra la respuesta
}
const calc = c => { settle(c); if (c.rt) c.res = analyze(c.rt, depart(c)); }, onTop = c => current().args === c;
async function runCheck(c) {
  const k = c.run = {}; c.busy = true; c.fail = false; if (onTop(c)) render();
  let rt = await route(c.pts); if (rt) { rt = await openRoute(c.pts, rt).catch(() => null) || rt; await routeGusts(rt); } if (c.run !== k) return; // mientras tanto se pidió otro origen
  c.busy = false; c.rt = rt; c.fail = !rt; calc(c);
  if (onTop(c)) { if (rt) { M.drawRoute(rt.line); M.fit(rt.line); } render(); aim('.dep'); } // si hay otra pantalla encima, se dibuja al volver
}
view('camino', {
  title: c => c.day != null ? c.title : `Hasta ${c.title}`,
  extra: c => c.day != null ? c.part ? `<select class="from" data-change="daypart" aria-label="Qué parte del día"><option value="rest">Lo que queda</option><option value="all" ${c.part === 'all' ? 'selected' : ''}>El día completo</option></select>` : '' : `<select class="from" data-change="origin" aria-label="Desde dónde salís">${origins().map((x, i) => `<option value="${i}" ${km(x, c.pts[0]) < .05 ? 'selected' : ''}>Desde ${esc(x.n === 'Donde estás' ? 'donde estás' : x.n)}</option>`).join('')}</select>`,
  layers: () => ['route', 'roads', 'roads-mont', 'roads-case', 'roads-closed', 'points', 'cams'], enter(c) { calc(c); M.drawRoute(c.rt?.line); }, leave: () => M.drawRoute(null),
  html(c) {
    const r = c.res;
    if (c.busy) return '<p class="lead">Revisando rutas, viento y luz…</p>';
    if (c.fail) return `<p class="lead">No se pudo calcular el recorrido.</p><p>Hace falta señal, o no hay ruta en auto hasta ese punto.</p><button class="btn" data-act="recheck">Probar de nuevo</button>`;
    const bad = r.segs.filter(s => s.risk >= 2), to = c.pts[c.pts.length - 1], far = tooFar(c);
    // en un glaciar o una playa sin camino, el recorrido termina antes: se dice antes que nada
    const [lon, lat] = c.rt.line[c.rt.line.length - 1], gap = km({ lat, lon }, to), short = gap > 1 ? `El auto llega hasta ${fmtKm(gap)} de este punto.` : '';
    return `${far ? '<p class="lead">Falta mucho para tener pronóstico. Este es el estado de las rutas hoy.</p>' + (short && `<p>${short}</p>`) : `${when(c)}
      <div class="verdict v-${r.tone}">${SIGN[r.level]}<div><h2>${r.title}</h2><p>${short && `<b>${short}</b> `}${r.why.map(esc).join('. ')}.</p></div></div>`}
      ${worst(r, far)}
      ${bar(r)}
      ${c.rt.avoids ? `<p>El camino más corto está cerrado (${esc([...new Set(c.rt.avoids)].slice(0, 2).join('; '))}). Este da la vuelta por otro lado: ${fmtKm(Math.max(0, c.rt.more))} más.</p>` : ''}
      ${c.skip.length ? `<p class="note">Sin contar ${esc(c.skip.join(', '))}. Para revisar ese desvío, tocá el lugar en el día.</p>` : ''}
      <div class="facts"><div><b>${fmtKm(c.rt.km)}</b><small>de ruta</small></div><div><b>${fmtDur(c.rt.h)}</b><small>sin paradas ni nieve</small></div>${far ? '' : `<div><b>${hUTC(r.arrive)}</b><small>${r.sun ? (r.dark ? 'llegás de noche' : `anochece ${hm(r.sun.set)}`) : 'llegada'}</small></div>`}</div>
      ${far || !c.stay ? '' : `<p class="note">Con las visitas de las paradas (${fmtDur(c.stay)}), cerca de las ${hUTC(Math.round((r.arrive + c.stay * 36e5) / 3e5) * 3e5)}.</p>`}
      ${far ? '' : `${r.wind ? `<p>Lo más ventoso: viento medio de ${lvm(r.wind.f)} ${U()} previsto por Veður para las ${hUTC(r.wind.t)} cerca del km ${Math.round(r.wind.at)}, según ${esc(r.wind.n)}.</p>` : ''}
      ${r.om ? `<p>Ráfaga más fuerte prevista por Open-Meteo: ${lv(r.om.g)} ${U()} para las ${hUTC(r.om.t)} cerca del km ${Math.round(r.om.at)}.</p>` : ''}
      ${r.gust ? `<p>Ráfaga más fuerte medida en el camino: ${lv(r.gust.g)} ${U()} en ${esc(r.gust.n)} a las ${hUTC(r.gust.t)}.</p>` : ''}`}
      ${bad.length ? `<h3>Tramos con problemas</h3><ul class="list">${bad.map(s => `<li><button data-act="road:${s.id}"><i class="sw" style="--c:${s.color}"></i><span><b>${esc(s.name)}</b><small>${esc(s.label)}${s.extra ? ', ' + esc(s.extra) : ''}</small></span><em>km ${Math.round(s.from)}</em></button></li>`).join('')}</ul>` : ''}
      ${r.points.length ? `<h3>Avisos en el camino</h3><ul class="list">${r.points.map(p => notice(p, 'km ' + Math.round(p.at))).join('')}</ul>` : ''}
      ${r.cams.length ? `<h3>Cámaras en orden de paso</h3><div class="strip cams">${r.cams.slice(0, 20).map(x => camPic(x)).join('')}</div>` : ''}
      ${r.tolls.length ? `<h3>Peajes</h3><ul class="list">${r.tolls.map(p => `<li><a href="${p.w}" target="_blank" rel="noopener"><span class="pp">kr</span><span><b>${esc(p.n)}, ${esc(p.price)}</b><small>${esc(p.how)}</small></span><em>km ${Math.round(p.at)}</em></a></li>`).join('')}</ul>` : ''}
      ${wayFuel(r.fuel)}
      <div class="row wrap">${c.rt.avoids ? go(to, [1 / 3, 2 / 3].map(k => c.rt.line[Math.floor(c.rt.line.length * k)])) : go(to)}<a class="btn alt" href="https://umferdin.is/en" target="_blank" rel="noopener">Confirmar en Umferðin</a></div>
      <p class="note">Es una ayuda con datos públicos, no una garantía. El viento medio es de Veður; las ráfagas previstas, de Open-Meteo, porque Veður no las publica. El estado de rutas es el de ahora${live.roadsT ? ` (${ago(live.roadsT)})` : ''}, aunque salgas más tarde.${r.coverage < .95 && live.roads ? ` Vegagerðin informa el ${Math.round(r.coverage * 100)}% de este recorrido.` : ''} Con cierres manda siempre la barrera.</p>`;
  }
});
/* A qué hora salir: un botón por hora con la peor ráfaga del recorrido, y una frase que elige */
const MOON = '<svg class="moon" viewBox="0 0 30 30" aria-hidden="true"><path d="M19 5a10.500 10.500 0 1 0 7 14.500A9 9 0 0 1 19 5z"/></svg>';
function table(c) {
  const k = [c.rt, c.on, live.grid, live.warnings, live.stations, Math.floor(Date.now() / 6e5)]; if (c.tab?.k.every((x, i) => x === k[i])) return c.tab.l;
  const first = c.on === today() ? nowH() + 1 : 6, last = c.on === today() ? Math.min(23, Math.max(18, nowH() + 6)) : 18, hs = [...(c.on === today() ? [null] : []), ...Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i)];
  c.tab = { k, l: hs.map(h => ({ h, ...wayAt(c.rt, depart({ on: c.on, h })) })) }; return c.tab.l;
}
const gustOf = x => x.missGust ? null : x.om?.g ?? null, meanOf = x => x.missWind ? null : x.wind?.f ?? null;
function when(c) {
  const l = table(c), blow = l.some(x => gustOf(x) != null), val = blow ? gustOf : meanOf, all = l.filter(x => val(x) != null), shut = c.res.closed.length || c.res.ban.length, hour = x => x.h == null ? 'ahora' : x.h === 1 ? 'a la 1' : `a las ${x.h}`;
  // el color es el peligro de esa hora (ráfagas, viento medio y alertas de Veður). Se elige primero por ese nivel, después llegar de día y después el viento más bajo
  const best = all.slice().sort((a, b) => a.risk - b.risk || a.dark - b.dark || val(a) - val(b))[0], name = dayTxt(c.on), what = blow ? 'ráfagas' : 'viento medio';
  const say = !best || l.length < 2 ? '' : best.risk > 2 ? `${name} no hay una buena hora: ${val(best) >= (blow ? 25 : 20) ? `${what} de ${spd(Math.min(...all.map(val)))} ${U()} o más todo el día` : 'hay alerta roja todo el día'}.`
    : `${name} ${best.risk > 1 ? 'lo menos malo es' : 'conviene'} salir ${hour(best)}: ${what} de hasta ${spd(val(best))} ${U()} y llegás de ${best.dark ? 'noche' : 'día'}.`;
  return `${c.date ? '' : seg('dday', [0, 1, 2].map(n => [plus(n), ['Hoy', 'Mañana', 'Pasado'][n]]), c.on)}
    <div class="leave"><p><b>${say || `${name}, a qué hora salir`}</b>${say && !blow ? ' Sin ráfagas para ese día: ordenado por viento medio.' : ''}${shut && say ? ' Eso vale si abre la ruta: como está ahora, no se puede pasar.' : ''}</p>
    <div class="strip dep" role="group" aria-label="A qué hora salir" data-aim>${l.map(x => { const v = val(x); return `<button data-act="dep:${x.h ?? 'now'}" aria-pressed="${x.h === c.h}" aria-label="Salir ${hour(x)}: ${v == null ? 'sin dato' : `${what} de hasta ${spd(v)} ${U()}`}${x.al ? `, alerta ${ALERT[x.al]} de Veður` : ''}${x.dark ? ', llegás de noche' : ''}"><small>${x.h == null ? 'Ahora' : x.h + ' h'}</small>${v == null ? '<b class="g none">s/d</b>' : `<b class="g g${x.risk}">${spd(v)}</b>`}${x.dark ? MOON : ''}</button>`; }).join('')}</div>
    <p class="note">${blow ? 'Peor ráfaga' : 'Viento medio más fuerte'} del camino, ${U()}. ${l.some(x => x.dark) ? 'La luna: llegás de noche.' : ''}${c.on === today() ? '' : ' El estado de la ruta es el de ahora.'}</p></div>`;
}
// lo peor del camino en una línea que se toca, y otra para el viento si es naranja o rojo
function worst(r, far) {
  const w = r.worst, p = !far && r.peak;
  return (w ? `<button class="worst" data-act="road:${w.s.id}"><i class="sw" style="--c:${w.s.color}"></i><span><b>Lo peor: ${esc([w.s.sev >= 2 && w.s.label.toLowerCase(), w.s.extra].filter(Boolean).join(', '))}</b>, km ${Math.round(w.from)} a ${Math.round(w.to)}.${w.road != null ? ` Asfalto a ${Math.round(w.road)}°.` : ''}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>` : '')
    + (p ? `<p class="gale">Viento: ${p.mean ? `medio de ${lvm(p.v)}` : `${p.now ? 'ráfaga medida' : 'ráfagas'} de ${lv(p.v)}`} ${U()} cerca del km ${Math.round(p.at)}, a las ${hUTC(p.t)}.</p>` : '');
}
// el recorrido dibujado como una tira: color del estado en cada tramo, rayado donde no hay datos y recuadrado donde está lo peor
const bar = r => { const x = (a, b, min) => `left:${100 * a / r.total}%;width:${Math.max(min, 100 * (b - a) / r.total)}%`;
  return `<div class="barbox"><div class="roadbar" role="img" aria-label="Estado a lo largo del recorrido">${r.segs.filter(s => s.known).sort((a, b) => a.risk - b.risk).flatMap(s => s.runs.map(([a, b]) => `<i style="${x(a, b, .8)};background:${s.color}"></i>`)).join('')}</div>${r.worst ? `<i class="mark" style="${x(r.worst.from, r.worst.to, 2)}"></i>` : ''}<div class="ends"><small>km 0</small><small>km ${Math.round(r.total)}</small></div></div>`; };
// las que están a menos de 3 km una de otra cuentan como una: se muestra la más barata. Costco vende solo a socios
function wayFuel(all) {
  const l = []; for (const x of all) { if (x.gas?.co === 'Costco') continue; const v = x.gas?.[fuel] ?? null, a = l.at(-1); if (a && x.at - a.x.at < 3) { if (v != null && (a.v == null || v < a.v)) l[l.length - 1] = { x, v }; } else l.push({ x, v }); }
  if (!l.length) return ''; const best = Math.min(...l.map(o => o.v ?? 1e9)), many = l.filter(o => o.v != null).length > 1;
  const row = ({ x, v }) => `<li><button data-act="serv:${live.services.findIndex(s => s.k === 'fuel' && s.lat === x.lat && s.lon === x.lon)}"><svg class="pic" viewBox="0 0 28 28"><rect width="28" height="28" rx="6" fill="#1457a8"/>${M.PICTO.fuel}</svg><span><b>${esc(x.n || SERV.fuel)}</b>${many && v === best ? '<small class="hr on">La más barata del camino</small>' : ''}</span><em>${v == null ? '' : `<b class="price">${kr(v)}</b>`}<small>km ${Math.round(x.at)}</small></em></button></li>`;
  return `<h3>Nafta en el camino</h3><ul class="list">${l.slice(0, 8).map(row).join('')}</ul><p class="note">${fuel === 'd' ? 'Diésel' : 'Nafta 95'}, por litro.${l.length > 8 ? ` Hay ${l.length - 8} más adelante.` : ''}</p>`;
}
const check = () => current().name === 'camino' ? current().args : null;
act('dep', k => { const c = check(); if (!c) return; c.h = k === 'now' ? null : +k; calc(c); render(); });
act('dday', d => { const c = check(); if (!c) return; if (d === today()) c.h = null; else if (c.h == null || c.h < 6 || c.h > 18) c.h = 9; c.on = d; calc(c); render(); aim('.dep'); });
act('recheck', () => { const c = check(); if (c) runCheck(c); });
onInput('origin', el => { const c = check(); el.blur(); if (c) { c.pts[0] = origins()[+el.value]; runCheck(c); } });
export function recheck() { const c = check(); if (c?.rt) { calc(c); render(); } }

/* ================= BUSCAR Y SOS ================= */
let results = [], q = '', searching = false, wide = null; // wide: la última búsqueda por internet, { q, l }; l es null si no hubo señal
let P = null, noList = false; // js/places.js, con todos los lugares de Islandia; se carga al abrir el buscador
async function loadPlaces() {
  if (P) return; const m = await import('./places.js').catch(() => null), ok = !!m && await m.load(); if (P) return;
  noList = !ok; if (ok) P = m; local(); if (current().name === 'buscar') render(true);
}
const SHOP = { fuel: 'Estación de servicio', supermarket: 'Súper', pool: 'Pileta', health: 'Salud' };
const OSM = { city: 'Ciudad', town: 'Pueblo', village: 'Pueblo', hamlet: 'Caserío', municipality: 'Municipio', county: 'Municipio', suburb: 'Barrio', waterfall: 'Cascada', peak: 'Monte', ridge: 'Monte', volcano: 'Volcán', glacier: 'Glaciar', beach: 'Playa', bay: 'Bahía o fiordo', fjord: 'Fiordo', cape: 'Cabo', island: 'Isla', islet: 'Isla', valley: 'Valle', water: 'Lago', river: 'Río', hot_spring: 'Termas', geyser: 'Géiser', cave_entrance: 'Cueva', viewpoint: 'Mirador', attraction: 'Atracción', museum: 'Museo', church: 'Iglesia', place_of_worship: 'Iglesia', hotel: 'Hotel', guest_house: 'Alojamiento', hostel: 'Hostel', camp_site: 'Camping', parking: 'Parking', restaurant: 'Restaurante', cafe: 'Café', fuel: 'Estación de servicio', swimming_pool: 'Pileta', farm: 'Granja', isolated_dwelling: 'Granja', locality: 'Paraje', road: 'Ruta o calle', residential: 'Calle', bridge: 'Puente' };
// todo lo que ya está en el teléfono y tiene nombre. Un mismo nombre en el mismo lugar aparece una sola vez, con el primer tipo de esta lista
let pool = { of: [] };
function known() {
  const of = [live.services, live.stations, live.cams, live.grid, trip()]; if (of.every((x, i) => x === pool.of[i])) return pool.l;
  const as = (l, k) => (l || []).map(x => ({ n: x.n, lat: x.lat, lon: x.lon, k })), seen = new Map(), all = [...as(M.TOWNS, 'Pueblo'), ...as(trip().days.flatMap(d => d.stops), 'Parada del viaje'), ...as(ISL.parkings, 'Parking pago'), ...as(ISL.winterCamps, 'Camping'), ...as(live.grid?.pts, 'Estación meteorológica'), ...as(live.stations, 'Estación meteorológica'), ...as(live.cams, 'Cámara'), ...(live.services || []).filter(s => SHOP[s.k]).map(s => ({ n: s.n, lat: s.lat, lon: s.lon, k: SHOP[s.k], serv: s }))];
  const l = all.filter(x => { if (!x.n || !x.lat) return false; x.id = key(x.n); x.id0 = key(x.n.split(' (')[0]); const had = seen.get(x.id) || []; if (had.some(y => km(x, y) < 3)) return false; seen.set(x.id, [...had, x]); return true; });
  pool = { of, l }; return l;
}
// 0 igual, 1 empieza igual, 2 empieza una palabra, 3 está adentro
const fit = (w, x) => x.id === w || x.id0 === w ? 0 : x.id.startsWith(w) ? 1 : x.id.includes(' ' + w) ? 2 : x.id.includes(w) ? 3 : -1;
const SPOT = new Set(['Pueblo', 'Ciudad', 'Parada del viaje', 'Camping']), GEAR = new Set(['Estación meteorológica', 'Cámara']); // estos ceden ante el lugar que se llama igual; un parking se muestra aparte
function local(w = key(q)) {
  const me = from(), out = wide?.q === q.trim() && wide.l || []; if (!w) { results = M.TOWNS.slice(0, 8).map(x => ({ ...x, k: 'Pueblo' })); return; }
  const n = w.replace(/ /g, '').length, slack = n > 7 ? 2 : n > 4 ? 1 : 0, same = (x, y, d = 3) => x.id === y.id && km(x, y) < d;
  // de lo propio (viaje, servicios) y de la lista de toda Islandia sale un solo orden: parecido del nombre, qué tan conocido es y distancia
  const row = (x, s) => ({ x, s: s + (SPOT.has(x.k) ? 0 : .6), d: km(me, x) }), sort = l => l.sort((a, b) => a.s - b.s || a.d - b.d);
  const join = (mine, all) => { const l = all.filter(o => !mine.some(m => !GEAR.has(m.x.k) && m.x.k !== 'Parking pago' && same(m.x, o.x))); return sort([...mine.filter(m => !GEAR.has(m.x.k) || !all.some(o => same(m.x, o.x))), ...l]); };
  let l = join(known().map(x => ({ x, f: fit(w, x) })).filter(o => o.f >= 0).map(o => row(o.x, o.f)), P ? P.find(w, me) : []);
  l = sort([...l, ...out.filter(x => !l.some(o => same(o.x, x, .5) && o.x.k === x.k)).map(x => { const f = fit(w, x); return row(x, f < 0 ? 4 : f); })]).slice(0, 20);
  if (l.length < 3 && slack) l.push(...join(known().map(x => ({ x, f: typos(w, x.id) })).filter(o => o.f < slack + 1).map(o => row(o.x, o.f)), P ? P.guess(w, me, slack) : []).filter(o => !l.some(y => same(y.x, o.x))).slice(0, 8));
  if (!l.length && / \d+ ?[a-z]?$/.test(w)) return local(w.replace(/ \d+ ?[a-z]?$/, '')); // los números de puerta no están guardados: se muestra la calle
  results = l.map(o => o.x);
}
// tipo y zona, para distinguir lugares que se llaman igual
function kindOf(x) { const t = nearest(P?.towns.length ? P.towns : M.TOWNS, x), n = t && t.x.n.split(' (')[0]; return [x.k, !t || t.d < 1 && x.k === 'Pueblo' ? '' : t.d < 3 ? `en ${n}` : `a ${fmtKm(t.d)} de ${n}`].filter(Boolean).join(', '); }
view('buscar', {
  title: 'Buscar', snap: 'full',
  html() {
    const asked = wide?.q === q.trim() && wide, off = !navigator.onLine || asked && !asked.l, w = q.trim(), some = P ? `los ${Math.floor(P.count / 1000)}.000 lugares guardados en el teléfono` : 'los lugares guardados';
    return `<ul class="list">${results.map((r, i) => `<li><button data-act="res:${i}"><i class="sw" style="--c:#ffcf1f"></i><span><b>${esc(r.n)}</b><small>${esc(kindOf(r))}</small></span><em>${dist(r)}</em></button></li>`).join('')}</ul>
      ${!w ? `<p class="note">Escribí un lugar, o tocá cualquier punto del mapa.${P ? ` Se busca en ${some}, con o sin señal.` : ''}</p>` : searching ? '<p class="lead" role="status">Buscando…</p>' : `${results.length ? asked?.l && !asked.l.length ? '<p class="note">Por internet no apareció nada más.</p>' : '' : P || noList ? `<p class="lead" role="status">No está entre ${some}. Probá con menos letras o tocá el mapa.</p>` : ''}
      ${P || noList ? '' : '<p class="note" role="status">Abriendo la lista de toda Islandia…</p>'}${off ? `<p class="note">Sin señal: se busca en ${some}.</p>` : ''}${!asked?.l && navigator.onLine ? '<button class="btn alt" data-act="wide">Buscar también por internet</button><p class="note">Sirve para direcciones con número y comercios.</p>' : ''}`}`;
  }
});
onInput('q', el => { q = el.value; searching = false; local(); if (current().name !== 'buscar') open('buscar'); else render(true); });
export function focusSearch() { loadPlaces(); local(); if (current().name !== 'buscar') open('buscar'); }
// afuera se busca solo cuando la persona lo pide: el servidor de OpenStreetMap no permite consultar en cada letra
async function searchWide() {
  const asked = q.trim(); if (!asked || searching) return; $('#q').blur(); if (!navigator.onLine) return; searching = true; local(); render(true);
  const l = await searchPlaces(asked); if (asked !== q.trim()) return;
  searching = false; wide = { q: asked, l: l && l.map(x => ({ ...x, k: OSM[x.type] || OSM[x.kind] || '', id: key(x.n) })) }; local(); if (current().name === 'buscar') render(true);
}
onInput('search', f => { q = f.elements.q.value; searchWide(); }); act('wide', searchWide);
for (const e of ['online', 'offline']) addEventListener(e, () => { if (current().name === 'buscar') render(true); });
act('res', i => { const r = results[i]; $('#q').value = ''; q = ''; if (root() === 'clima') return goSpot(r); M.flyTo(r, 11); open('lugar', { n: r.n, lat: r.lat, lon: r.lon, serv: r.serv }, { replace: true }); });

// Emergencia: lo que se lee por teléfono tiene que ser de ahora. Una ubicación vieja o imprecisa se dice como tal
const sharp = p => p && Date.now() - p.t < 5 * 6e4 && (p.acc || 0) <= 200;
const north = p => `${Math.abs(p.lat).toFixed(5)} ${p.lat < 0 ? 'S' : 'N'}`, west = p => `${Math.abs(p.lon).toFixed(5)} ${p.lon < 0 ? 'O' : 'E'}`;
const since = t => (isoDay(t) === isoDay() ? 'de las ' : `del ${+isoDay(t).slice(8)}/${+isoDay(t).slice(5, 7)} a las `) + hUTC(t);
const WAYS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
// la frase en inglés para leerle al 112: ruta si está a menos de 200 m, y el pueblo más cercano
function spoken(p) {
  const r = (live.roads || []).map(x => ({ x, d: toLine(p, x) })).filter(x => x.d < .2).sort((a, b) => a.d - b.d)[0]?.x, nr = r && (r.nr || RING.has(r.id) && '1'), t = inIceland(p) && nearest(M.TOWNS, p);
  const way = t && WAYS[Math.round(Math.atan2((p.lon - t.x.lon) * Math.cos(p.lat * Math.PI / 180), p.lat - t.x.lat) * 4 / Math.PI + 8) % 8], at = t && (t.d < 6 ? 'near ' : `about ${Math.round(t.d)} km ${way} of `) + t.x.n.split(' (')[0];
  const coords = `Coordinates${p.acc > 200 ? `, accurate to about ${p.acc < 1000 ? Math.round(p.acc) + ' m' : Math.round(p.acc / 1000) + ' km'}` : ''}: ${Math.abs(p.lat).toFixed(5)} ${p.lat < 0 ? 'south' : 'north'}, ${Math.abs(p.lon).toFixed(5)} ${p.lon < 0 ? 'west' : 'east'}.`, place = [nr && `on Road ${nr}`, at].filter(Boolean).join(', '), h = Math.round((Date.now() - p.t) / 36e5);
  return `${sharp(p) ? place ? `We are ${place}. ` : '' : `Our last known position${h ? `, ${h} hour${h > 1 ? 's' : ''} ago,` : ''} was ${place || 'here'}. `}${coords}`;
}
const mapsAt = p => `https://maps.google.com/?q=${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
const GEO_NO = 'El teléfono no deja ver tu ubicación. Activala en Ajustes, Privacidad, Localización, Safari.';
function whereHtml() {
  const p = state.pos, ok = sharp(p), err = state.geoErr;
  const wait = ok ? '' : err === 1 ? `<p class="ko"><b>${GEO_NO}</b></p>` : `<p class="lead" role="status">${err ? 'No llega la señal de GPS. Se vuelve a probar solo cada 15 segundos.' : 'Buscando GPS…'}</p>`;
  if (!p) return `<h3>Dónde estás</h3>${wait}<p><b>No hay ubicación.</b> Decile al 112 el número de ruta y el último pueblo o cartel que viste.</p>${err === 1 ? '<button class="btn" data-act="geo">Probar de nuevo</button>' : ''}`;
  const old = Date.now() - p.t > 5 * 6e4 ? `De ${ago(p.t)}. Puede que ya no estés ahí.` : '', wide = p.acc > 200 ? `Puede estar corrida hasta ${p.acc < 1000 ? Math.round(p.acc) + ' m' : Math.round(p.acc / 1000) + ' km'}.` : '';
  return `<h3>${ok ? 'Dónde estás' : 'Última ubicación conocida'}</h3>${ok ? '' : `<p class="ko"><b>${[old, wide].filter(Boolean).join(' ')}</b></p>`}
    <p class="coords ${ok ? '' : 'old'}">${north(p)}<br>${west(p)}</p>${ok ? `<p class="note">Precisión ${Math.round(p.acc || 0)} m, ${ago(p.t)}.</p>` : ''}
    <div class="row wrap"><button class="btn" data-act="share">Mandar mi ubicación</button><button class="btn alt" data-act="coords">Copiar</button></div>${wait}
    <h3>Para decir por teléfono</h3><p class="speak" lang="en">${esc(spoken(p))}</p>
    <a class="btn alt" href="sms:112?&body=${encodeURIComponent('We need help. ' + spoken(p) + ' ' + mapsAt(p))}">Mensaje al 112</a><p class="note">Solo si no podés hablar. No está comprobado que ande con un chip de otro país: primero llamá.</p>`;
}
let sosWait = 0, sosHere = false, said = '';
view('sos', {
  title: 'Emergencia', snap: 'full',
  enter() { emit('locate', 15e3); clearInterval(sosWait); sosWait = setInterval(() => { emit('locate', 45e3); where(); }, 15e3); }, pause: () => clearInterval(sosWait), leave: () => clearInterval(sosWait),
  html() {
    // sin una ubicación de hoy no se puede decir qué queda cerca: se listan las cinco guardias
    const f = here(), pic = `<svg class="pic" viewBox="0 0 28 28"><rect width="28" height="28" rx="6" fill="#c4152b"/>${M.PICTO.health}</svg>`; sosHere = !!f; said = whereHtml();
    const er = ISL.er.map((e, i) => ({ e, i, d: f ? byRoad(f, e) : 0 })).sort((x, y) => x.d - y.d).slice(0, f ? 2 : 9);
    const h = f && (live.services || []).filter(s => s.k === 'health' && /Hospital|Centro/.test(s.x) && /heilsug|HSN|HVE|HSU|HSS/i.test(s.n) && !ISL.er.some(e => km(e, s) < 1) && !(onIsland(s) && !onIsland(f))).map(x => ({ x, d: byRoad(f, x) })).sort((a, b) => a.d - b.d)[0];
    return `<a class="call" href="tel:112">Llamar al 112</a><p>Policía, ambulancia y rescate. Atienden en inglés.</p>
      <div id="where">${said}</div>
      <h3>Si no es de vida o muerte</h3><a class="btn" href="tel:1700">Enfermería por teléfono: 1700</a><p class="note">Atiende las 24 horas. Te dicen si hace falta ir y a dónde: en los pueblos el centro de salud abre pocas horas.</p>
      <h3>Hospitales con guardia las 24 horas</h3><ul class="list">${er.map(({ e, i, d }) => `<li><button data-act="er:${i}">${pic}<span><b>${esc(e.n)}</b><small>${esc(e.at)}</small></span><em>${f ? fmtKm(Math.round(d)) : ''}</em></button></li>`).join('')}</ul>
      ${h ? `<h3>Centro de salud más cercano</h3><ul class="list"><li><button data-act="serv:${live.services.indexOf(h.x)}">${pic}<span><b>${esc(h.x.n)}</b><small>${esc(h.x.h ? brief(h.x.h).t : 'Sin horario cargado: llamá antes al 1700')}</small></span><em>${fmtKm(h.d < 10 ? h.d : Math.round(h.d))}</em></button></li></ul>` : ''}
      ${f ? '<p class="note">Kilómetros por ruta, aproximados: funcionan sin señal.</p>' : ''}
      <h3>También sirve</h3><div class="row wrap"><a class="btn alt" href="tel:1777">Rutas: 1777</a><a class="btn alt" href="https://safetravel.is/" target="_blank" rel="noopener">SafeTravel</a><a class="btn alt" href="https://www.112.is/en" target="_blank" rel="noopener">112.is</a></div><p class="note">El 1777 atiende de 6:30 a 22. Si con chip extranjero no entra, es el <a href="tel:+3545221100">+354 522 1100</a>.</p>`;
  }
});
// solo se cambia el texto de la ubicación, y nunca mientras el dedo está apoyado ahí: el botón de llamar no se mueve
function where() { const e = $('#where'); if (!e || current().name !== 'sos' || e.matches(':active')) return; if (!!here() !== sosHere) return render(); const h = whereHtml(); if (said !== h) e.innerHTML = said = h; }
on('geo', where);
// cuánto hay por ruta, a ojo y sin señal: cerca, la recta más un tercio; lejos, hasta la ruta 1, por ella para el lado más corto y hasta el destino
const ringAt = p => ISL.ring.reduce((a, [lat, lon], i) => { const d = km(p, { lat, lon }); return d < a.d ? { d, i } : a; }, { d: Infinity });
function byRoad(a, b) { const d = km(a, b), x = ringAt(a), y = ringAt(b), n = Math.abs(x.i - y.i); return d < 30 ? d * 1.3 : Math.max(d * 1.1, 20 * Math.min(n, ISL.ring.length - n) + 1.3 * (Math.max(0, x.d - 7) + Math.max(0, y.d - 7))); }
// Vestmannaeyjar, Grímsey y Hrísey: hay que ir en ferry o avión, así que no son "lo más cercano" para quien está en la isla grande
const onIsland = p => p.lat < 63.5 && p.lon > -20.45 && p.lon < -20.1 || p.lat > 66.5 && p.lon < -17.7 && p.lon > -18.2 || p.lat > 65.97 && p.lat < 66.04 && p.lon > -18.44 && p.lon < -18.32;
act('er', i => { const e = ISL.er[i]; place({ n: e.n, lat: e.lat, lon: e.lon, serv: { k: 'health', n: e.n, h: '24/7', ph: e.ph, w: '' } }); M.flyTo(e, 11); });
act('sos', () => open('sos'));
act('geo', () => { state.geoErr = null; where(); emit('locate', 0); });
act('coords', () => { const p = state.pos; if (p) copy(`${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`, 'Coordenadas copiadas'); });
act('share', async () => {
  const p = state.pos; if (!p) return;
  const at = `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)} (precisión ${Math.round(p.acc || 0)} m`, text = sharp(p) ? `Estoy acá: ${at}, ${hUTC(p.t)} hora de Islandia) ${mapsAt(p)}` : `Mi última ubicación, ${since(p.t)}, hora de Islandia: ${at}) ${mapsAt(p)}`;
  if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } } copy(text, 'Ubicación copiada');
});

/* ================= TOQUES EN EL MAPA ================= */
on('maptap', ({ hit, roads, lat, lon, closer }) => {
  if (current().name === 'clima') { const s = hit && hit.layer === 'stations' && live.stations[hit.id]; if (inIceland({ lat, lon })) pickSpot(s || { lat, lon }); return; }
  if (current().name === 'auroras') return pickAurora({ lat, lon });
  if (current().name === 'alertas') return tapAlert({ lat, lon });
  // con toda la isla a la vista una yema tapa varias rutas: primero se acerca
  if (closer && (hit ? hit.layer.startsWith('roads') : inIceland({ lat, lon }))) return closer();
  M.reveal({ lat, lon });
  if (hit) {
    const { layer, id } = hit;
    if (layer === 'cams') { const c = live.cams.find(x => x.id === String(id)); if (c) return openCam(c.id, check() && $(`[data-act="cam:${CSS.escape(c.id)}"]`, $('#body'))?.closest('.strip')); }
    if (layer === 'parks') return open('pago', { i: id });
    if (layer === 'camps') { const c = camp(id); if (c) return open('camping', c); }
    if (layer === 'services') { const s = live.services[id]; return place({ lat: s.lat, lon: s.lon, n: servName(s), serv: s }); }
    if (layer === 'points') return open('aviso', live.points[id]);
    if (layer.startsWith('roads')) { const l = roads.map(byId).filter(Boolean), r = l[0]; if (l.some(o => o.label !== r.label || o.extra !== r.extra)) return open('cual', { list: l.slice(0, 4) }); if (r) return open('tramo', { r, mid: { lat, lon } }); }
    if (layer === 'stations') { const s = live.stations[id]; return place({ lat: s.lat, lon: s.lon, n: s.n }); }
    if (layer === 'stops') { const s = dayStops()[id]; if (s) return place({ lat: s.lat, lon: s.lon, n: s.n }); }
    if (layer === 'car') return open('parking');
    if (layer === 'pin') return;
  }
  if (!inIceland({ lat, lon })) return;
  place({ lat, lon });
});
on('wx', () => { recheck(); if (['clima', 'lugar', 'tramo', 'camara', 'viaje', 'camping', 'campings'].includes(current().name)) render(); });
on('roads', () => { live.roadsTried = true; drawRoads(); M.drawStations(); recheck(); if (['rutas', 'parte', 'lugar', 'camara'].includes(current().name)) render(); });
on('svc', () => { if (['rutas', 'parte', 'tramo', 'camino', 'sos'].includes(current().name)) render(); });
on('services', () => { live.servTried = true; drawServ(); recheck(); if (['cerca', 'lugar', 'sos'].includes(current().name)) render(); });
let mv; on('mapmove', () => { clearTimeout(mv); mv = setTimeout(() => { if (current().name === 'rutas' || (['parking', 'cerca'].includes(current().name) && !here())) render(); lastCam = null; }, 180); });
export { loadRoads };
