// Viaje: día a día, gastos, pendientes y ajustes. Usa las mismas claves guardadas que la versión anterior.
import { $, $$, esc, store, on, emit, getData, km, fmtKm, fmtDur, hm, DIAS, sunTimes, toast, copy, sources, ago, plural, inIceland } from './core.js';
import { live, loadServices, OM } from './feeds.js';
import * as M from './map.js';
import { here, view, act, onInput, open, render, current, seg, chips, lv } from './ui.js';
import { route } from './route.js';
import { openCheck, warnHtml, nightWarn } from './tools.js';

let T = store.get('trip', null);
if (!T || !T.days || (T.v || 0) < ISL.TRIP_VERSION) { T = structuredClone(ISL.sampleTrip); store.set('trip', T); }
export const trip = () => T;
let tab = 'dia', seen = null, daily = null, dailyKey = '', lines = {};

const midnight = i => T.start ? Date.parse(T.start + 'T00:00:00Z') + i * 864e5 : null;
const realDay = () => T.start ? Math.floor((Date.now() - Date.parse(T.start + 'T00:00:00Z')) / 864e5) : null;
const clamp = i => Math.min(Math.max(0, i), T.days.length - 1);
export const dayIndex = () => clamp(seen ?? realDay() ?? store.get('dayManual', 0));
const dateOf = i => { const t = midnight(i); if (t == null) return ''; const d = new Date(t); return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
export const dayStops = (i = dayIndex()) => T.days[i].stops.filter(s => !s.via).map((s, k) => ({ ...s, num: k + 1, id: k }));
const save = () => { store.set('trip', T); };

/* ---------- mapa del viaje ---------- */
async function drawTrip(fit) {
  const i = dayIndex(), mine = d => d.stops.map(s => [s.lon, s.lat]);
  const paint = () => M.drawTrip(T.days.map((d, k) => ({ c: lines[k] || mine(d), on: k === i })).filter(l => l.c.length > 1).sort((a, b) => a.on - b.on), dayStops(i));
  paint(); if (fit) M.fit(mine(T.days[i]));
  if (T.days[i].stops.length > 1) { const r = await route(T.days[i].stops); if (r) { lines[i] = r.line; if (i === dayIndex()) paint(); } }
}
async function loadDaily() {
  const s = dayStops(), k = dayIndex() + JSON.stringify(s.map(x => [x.lat, x.lon])); if (!s.length) return;
  const m = midnight(dayIndex()); daily = dailyKey === k ? daily : null; dailyKey = k;
  if (m == null || m - Date.now() > 15 * 864e5 || m < Date.now() - 864e5) return;
  const r = await getData('Pronóstico del viaje (Open-Meteo)', `${OM}&latitude=${s.map(x => x.lat.toFixed(3))}&longitude=${s.map(x => x.lon.toFixed(3))}&daily=temperature_2m_max,wind_gusts_10m_max&forecast_days=16`, { cacheKey: 'c.day' + dayIndex() });
  if (r && dailyKey === k) { daily = [].concat(r.d); if (current().name === 'viaje') render(); }
}
const stopWx = n => { const d = daily && daily[n] && daily[n].daily; if (!d) return ''; const i = d.time.indexOf(new Date(midnight(dayIndex())).toISOString().slice(0, 10)); return i < 0 || d.wind_gusts_10m_max[i] == null ? '' : `${Math.round(d.temperature_2m_max[i])}° ${lv(d.wind_gusts_10m_max[i])}`; };

/* ---------- vista ---------- */
view('viaje', {
  title: 'Viaje', snap: 'mid', layers: () => ['trip', 'stops'],
  enter() { drawTrip(true); loadDaily(); },
  html: () => seg('vtab', [['dia', 'Día'], ['gastos', 'Gastos'], ['listas', 'Listas'], ['ajustes', 'Ajustes']], tab) + { dia, gastos, listas, ajustes }[tab]()
});
act('vtab', t => { tab = t; render(true); });

function dia() {
  const i = dayIndex(), d = T.days[i], r = realDay(), today = r === i, s = dayStops(i), last = s[s.length - 1], iso = midnight(i) && new Date(midnight(i)).toISOString().slice(0, 10);
  const sun = iso && last && sunTimes(iso, last.lat, last.lon), now = (Date.now() % 864e5) / 36e5;
  const light = !sun ? '' : today && now > sun.rise && now < sun.set ? `Quedan ${fmtDur(sun.set - now)} de luz. Anochece ${hm(sun.set)}.` : `Amanece ${hm(sun.rise)} y anochece ${hm(sun.set)}.`;
  const ms = ISL.milestones.map(m => ({ ...m, ms: new Date(m.t) - Date.now() })).filter(m => m.ms > -18e5 && m.ms < 36 * 36e5);
  return `<div class="daynav"><button class="ic" data-act="day:-1" aria-label="Día anterior" ${i ? '' : 'disabled'}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
      <div><h2>${esc(d.title || 'Día ' + (i + 1))}</h2><small>Día ${i + 1} de ${T.days.length}${dateOf(i) ? ', ' + dateOf(i) : ''}${today ? ', hoy' : ''}</small></div>
      <button class="ic" data-act="day:1" aria-label="Día siguiente" ${i < T.days.length - 1 ? '' : 'disabled'}><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div>
    ${r != null && r < 0 && i === 0 ? `<p class="lead">${r === -1 ? 'Falta 1 día' : `Faltan ${-r} días`} para salir.</p>` : ''}${r != null && seen != null && r >= 0 && r < T.days.length && !today ? '<button class="btn alt" data-act="today">Volver a hoy</button>' : ''}
    ${ms.map(m => `<p class="lead">${esc(m.n)}: ${m.ms > 0 ? 'en ' + fmtDur(m.ms / 36e5) : 'ahora'}</p>`).join('')}
    ${today ? warnHtml() : ''}
    <p>${d.km ? `${esc(d.km)} km. ` : ''}${light}${d.sleep && d.sleep !== '—' ? ` Duermen en ${esc(d.sleep)}.` : ''}</p>
    ${nightWarn(i)}
    ${(d.events || []).map(e => `<p class="ev"><b>${esc(e.t)}</b> ${esc(e.n)}</p>`).join('')}
    ${s.length > 1 ? `<button class="btn main" data-act="checkday">${today ? '¿Cómo está el camino hoy?' : '¿Cómo está este camino?'}</button>` : ''}
    <ul class="list">${s.map(x => `<li><button data-act="stop:${x.id}"><span class="pp n ${x.opt ? 'o' : ''}">${x.num}</span><span><b>${esc(x.n)}</b>${x.opt ? '<small>Opcional, se recorta primero</small>' : ''}</span><em>${stopWx(x.id) || (here() ? fmtKm(km(here(), x)) : '')}</em></button></li>`).join('')}</ul>
    ${d.planB ? `<h3>Plan B${d.risk === 'ALTO' ? ', día de riesgo alto' : ''}</h3><p>${esc(d.planB)}</p>` : ''}
    <button class="btn alt" data-act="edit">Editar este día</button>`;
}
act('day', n => { seen = clamp(dayIndex() + +n); if (!T.start) store.set('dayManual', seen); drawTrip(true); loadDaily(); render(true); });
act('today', () => { seen = null; drawTrip(true); loadDaily(); render(true); });
act('stop', i => { const s = dayStops()[i]; if (s) { M.flyTo(s, 11); open('lugar', { lat: s.lat, lon: s.lon, n: s.n }); } });
act('checkday', () => { const d = T.days[dayIndex()]; openCheck(d.stops.map(s => ({ n: s.n, lat: s.lat, lon: s.lon })), d.title, dayIndex()); });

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
const changed = () => { save(); lines = {}; drawTrip(false); loadDaily(); render(true); };
// los borrados piden un segundo toque
function twice(b, txt) { if (b.dataset.sure) return true; b.dataset.sure = 1; const old = b.textContent; b.textContent = txt; setTimeout(() => { if (b.isConnected) { b.textContent = old; delete b.dataset.sure; } }, 3500); return false; }
onInput('dname', (el, i) => { T.days[i].title = el.value.trim(); save(); });
act('mv', (i, k, n) => { const s = T.days[i].stops, j = +k + +n; if (s[j]) { [s[k], s[j]] = [s[j], s[k]]; changed(); } });
act('rm', (i, k) => { T.days[i].stops.splice(+k, 1); changed(); });
act('newday', () => { const l = T.days[T.days.length - 1].stops.at(-1); T.days.push({ title: 'Día ' + (T.days.length + 1), stops: l ? [{ n: l.n, lat: l.lat, lon: l.lon }] : [] }); seen = T.days.length - 1; save(); lines = {}; open('viaje'); });
act('delday', (i, b) => { if (!twice(b, 'Tocá de nuevo para borrarlo')) return; T.days.splice(+i, 1); seen = null; save(); lines = {}; open('viaje'); });
on('addstop', ({ day, stop }) => { T.days[day].stops.push(stop); save(); delete lines[day]; toast(`Sumado al día ${day + 1}`); });

/* ---------- gastos ---------- */
const CUR = ['ISK', 'EUR', 'USD', 'ARS'];
const people = () => store.get('people', ['Nico', 'Persona 2', 'Persona 3', 'Persona 4', 'Persona 5']);
const rates = () => store.get('rates', { ISK: 1, EUR: 145, USD: 125, ARS: 0.1 });
const nf = v => Math.round(v).toLocaleString('es');
function balance() {
  const P = people(), R = rates(), ex = store.get('expenses', []), bal = P.map(() => 0); let total = 0;
  for (const e of ex) { const v = e.amt * (R[e.cur] || 1), sp = e.split && e.split.length ? e.split : P.map((_, i) => i); total += v; bal[e.payer] = (bal[e.payer] || 0) + v; for (const i of sp) bal[i] = (bal[i] || 0) - v / sp.length; }
  const deb = bal.map((v, i) => ({ i, v })).filter(x => x.v < -1).sort((a, b) => a.v - b.v), cre = bal.map((v, i) => ({ i, v })).filter(x => x.v > 1).sort((a, b) => b.v - a.v), pay = [];
  for (let a = 0, b = 0; a < deb.length && b < cre.length;) { const m = Math.min(-deb[a].v, cre[b].v); pay.push({ from: deb[a].i, to: cre[b].i, v: m }); deb[a].v += m; cre[b].v -= m; if (deb[a].v > -1) a++; if (cre[b].v < 1) b++; }
  return { ex, total, pay, P, R };
}
function gastos() {
  const { ex, total, pay, P, R } = balance(), eur = v => nf(v / (R.EUR || 145)), cur = store.get('lastcur', 'ISK'), payer = store.get('lastpayer', 0);
  return `<form class="xf" data-submit="expense"><div class="amt"><input name="amt" inputmode="decimal" placeholder="Monto" aria-label="Monto" autocomplete="off"><select name="cur" aria-label="Moneda">${CUR.map(c => `<option ${c === cur ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
      <input name="desc" placeholder="Qué fue" aria-label="Qué fue" autocomplete="off">
      <label class="fld side">Pagó<select name="payer">${P.map((n, i) => `<option value="${i}" ${i === payer ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <fieldset><legend>Se divide entre</legend>${P.map((n, i) => `<label class="tick"><input type="checkbox" name="split" value="${i}" checked><span>${esc(n)}</span></label>`).join('')}</fieldset>
      <button class="btn main">Guardar gasto</button></form>
    ${ex.length ? `<h3>Total: ${nf(total)} ISK, unos ${eur(total)} €</h3>${pay.length ? `<ul class="plain">${pay.map(t => `<li><span>${esc(P[t.from])} le debe a ${esc(P[t.to])}</span><b>${nf(t.v)} ISK</b></li>`).join('')}</ul>` : '<p>Están todos a mano.</p>'}<button class="btn alt" data-act="xcopy">Copiar resumen</button>
    <h3>Gastos cargados</h3><ul class="list edit">${ex.slice().reverse().map(e => `<li><div><span><b>${esc(e.desc || 'Gasto')}</b><small>Pagó ${esc(P[e.payer] || '?')}, ${e.split && e.split.length < P.length ? 'entre ' + e.split.map(i => esc(P[i])).join(', ') : 'entre todos'}${e.date ? ', ' + esc(e.date) : ''}</small></span><em>${esc(e.amt.toLocaleString('es'))} ${esc(e.cur)}</em><button class="ic" data-act="xdel:${e.id}" aria-label="Borrar ${esc(e.desc || 'gasto')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></li>`).join('')}</ul>` : '<p class="note">Cargá el primero y la app calcula quién le debe a quién.</p>'}
    <details><summary>Nombres y tipo de cambio</summary>${P.map((n, i) => `<label class="fld side">Persona ${i + 1}<input value="${esc(n)}" data-change="person:${i}"></label>`).join('')}${CUR.slice(1).map(c => `<label class="fld side">1 ${c} en ISK<input type="number" step="any" inputmode="decimal" value="${R[c]}" data-change="rate:${c}"></label>`).join('')}<p class="note">Los gastos quedan solo en este teléfono.</p></details>`;
}
let undo = null;
onInput('expense', f => {
  const amt = parseFloat(f.elements.amt.value.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')), split = $$('input[name=split]:checked', f).map(x => +x.value);
  if (!(amt > 0)) return toast('Poné un monto'); if (!split.length) return toast('Elegí entre quiénes se divide');
  const ex = store.get('expenses', []); ex.push({ id: Date.now(), desc: f.elements.desc.value.trim(), amt, cur: f.elements.cur.value, payer: +f.elements.payer.value, split, date: new Date().toLocaleDateString('es', { day: 'numeric', month: 'numeric' }) });
  if (!store.set('expenses', ex)) return toast('No se pudo guardar: el teléfono no tiene espacio');
  store.set('lastcur', f.elements.cur.value); store.set('lastpayer', +f.elements.payer.value); render(true); toast('Gasto guardado');
});
act('xdel', (id, b) => { const ex = store.get('expenses', []); if (undo !== id) { undo = id; b.classList.add('sure'); toast('Tocá de nuevo la cruz para borrarlo'); setTimeout(() => { undo = null; b.classList.remove('sure'); }, 3500); return; } store.set('expenses', ex.filter(x => String(x.id) !== id)); undo = null; render(); toast('Gasto borrado'); });
act('xcopy', () => { const { ex, pay, P, R } = balance(); copy(['Gastos Islandia', ...ex.map(e => `${e.date || ''} ${e.desc || 'Gasto'}: ${e.amt} ${e.cur} (pagó ${P[e.payer]})`), '', ...pay.map(t => `${P[t.from]} le debe a ${P[t.to]}: ${Math.round(t.v)} ISK (${Math.round(t.v / (R.EUR || 145))} EUR)`)].join('\n'), 'Resumen copiado'); });
onInput('person', (el, i) => { const p = people(); p[i] = el.value.trim() || 'Persona ' + (+i + 1); store.set('people', p); });
onInput('rate', (el, c) => { const r = rates(); if (+el.value > 0) { r[c] = +el.value; store.set('rates', r); } });

/* ---------- listas ---------- */
const todos = () => store.get('todo', ISL.checklist.map(t => ({ t, ok: false })));
function listas() {
  const ok = store.get('campOk', {}), td = todos();
  return `<h3>Pendientes</h3><ul class="checks">${td.map((x, i) => `<li><label><input type="checkbox" data-change="todo:${i}" ${x.ok ? 'checked' : ''}><span>${esc(x.t)}</span></label><button class="ic" data-act="tdel:${i}" aria-label="Quitar ${esc(x.t)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>`).join('')}</ul>
    <form class="inline" data-submit="tnew"><input name="t" placeholder="Agregar pendiente" aria-label="Agregar pendiente" autocomplete="off"><button class="btn">Agregar</button></form>
    <h3>Campings confirmados: ${ISL.campings.filter((_, i) => ok[i]).length} de ${ISL.campings.length}</h3><p class="note">Muchos cierran en invierno. Marcá cada uno cuando sepas que abre.</p><button class="btn alt" data-act="campings">Ver los que abren en invierno</button>
    <ul class="checks">${ISL.campings.map((c, i) => `<li><label><input type="checkbox" data-change="camp:${i}" ${ok[i] ? 'checked' : ''}><span>${esc(c.n)}<small>Noche ${c.d + 1}, ${esc(c.where)}${c.note ? '. ' + esc(c.note) : ''}${c.bad ? '. ' + esc(c.bad) : ''}</small></span></label></li>`).join('')}</ul>
    <h3>Vuelos</h3><ul class="plain">${ISL.flights.map(f => `<li><span>${esc(f.d)}, ${esc(f.f)}<small>${esc(f.r)}</small></span></li>`).join('')}</ul>`;
}
onInput('todo', (el, i) => { const t = todos(); t[i].ok = el.checked; store.set('todo', t); });
onInput('camp', (el, i) => { const o = store.get('campOk', {}); o[i] = el.checked; store.set('campOk', o); el.blur(); render(); });
act('tdel', i => { const t = todos(); t.splice(+i, 1); store.set('todo', t); render(); });
onInput('tnew', f => { const v = f.elements.t.value.trim(); if (!v) return; const t = todos(); t.push({ t: v, ok: false }); store.set('todo', t); render(true); });

/* ---------- ajustes ---------- */
let dl = null;
function ajustes() {
  const saved = store.get('offline', 0), S = Object.entries(sources).sort();
  return `<h3>Usar sin señal</h3><p>${saved ? `Mapa de Islandia guardado ${ago(saved)}.` : 'Guardá el mapa de toda Islandia y los servicios en el teléfono. Hacelo con wifi antes de salir.'}</p>
    ${dl != null ? `<progress id="dl" max="1" value="${dl}">Descargando</progress>` : `<button class="btn ${saved ? 'alt' : ''}" data-act="offline">${saved ? 'Actualizar' : 'Guardar mapa'}</button>`}
    <h3>Itinerario</h3><label class="fld side">Primer día<input type="date" value="${esc(T.start || '')}" data-change="start"></label>
    <details><summary>Copiar o pegar el itinerario</summary><textarea id="json" rows="6" aria-label="Itinerario en texto">${esc(JSON.stringify(T))}</textarea><div class="row wrap"><button class="btn alt" data-act="jcopy">Copiar</button><button class="btn alt" data-act="jload">Cargar este texto</button><button class="btn alt danger" data-act="jreset">Volver al original</button></div></details>
    <h3>De dónde salen los datos</h3><ul class="plain">${S.map(([n, s]) => `<li><span>${esc(n)}</span><b class="${s.ok ? '' : 'ko'}">${s.ok ? ago(s.t) : esc(s.msg)}</b></li>`).join('') || '<li>Todavía no se pidió nada.</li>'}</ul><button class="btn alt" data-act="reload">Actualizar todo</button>`;
}
act('offline', async () => {
  if (dl != null) return; dl = 0; render();
  try { loadServices(!live.services); await M.downloadOffline(p => { dl = p; const e = $('#dl'); if (e) e.value = p; }); store.set('offline', Date.now()); toast('Mapa guardado en el teléfono'); }
  catch { toast('La descarga quedó incompleta. Probá de nuevo con wifi: sigue desde donde quedó.'); }
  dl = null; if (current().name === 'viaje') render(true);
});
onInput('start', el => { T.start = el.value; seen = null; save(); drawTrip(false); loadDaily(); });
act('jcopy', () => copy($('#json').value, 'Itinerario copiado'));
act('jload', () => { try { const t = JSON.parse($('#json').value); if (!t.days.length || !t.days.every(d => Array.isArray(d.stops) && d.stops.every(s => inIceland(s)))) throw 0; T = { v: ISL.TRIP_VERSION, ...t }; seen = null; lines = {}; save(); toast('Itinerario cargado'); drawTrip(true); } catch { toast('Ese texto no es un itinerario válido'); } });
act('jreset', b => { if (!twice(b, 'Tocá de nuevo: se pierden tus cambios')) return; T = structuredClone(ISL.sampleTrip); seen = null; lines = {}; save(); drawTrip(true); render(true); toast('Itinerario original cargado'); });
on('sources', () => { if (current().name === 'viaje' && tab === 'ajustes' && dl == null && !$('details[open]', $('#body'))) render(); });
