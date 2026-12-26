// Auroras: dónde y a qué hora hay más chance cada noche. Cruza nubes, actividad magnética, cercanía al óvalo y oscuridad.
import { $, esc, on, getData, km, fmtKm, hUTC, isoDay, DIAS, inIceland, sunAlt, moonAt } from './core.js';
import { live, nearest, campShut, fcAt, hourIdx, loadKp } from './feeds.js';
import { frame, forget, fresh, runs, valueAt, latAt, lonAt, W, H } from './grid.js';
import * as M from './map.js';
import { view, act, open, back, render, current, here, chips, aim } from './ui.js';
import { campOn } from './trip.js';
import { askPos } from './tools.js';

const HOUR = 3600e3, DAY = 864e5, STEPS = [18, 20, 22, 24, 26, 28, 30]; // de 18 a 6 de la mañana, cada 2 horas
const LABEL = s => s < .15 ? 'Muy difícil' : s < .35 ? 'Poco probable' : s < .6 ? 'Puede ser' : 'Buena chance';

/* ---------- actividad magnética ---------- */
let outlook = null; // Kp medio de cada día, a 45 días
// NOAA publica a varios días el índice Ap; este es el Kp medio que le corresponde
const AP = [[0, 0], [5, 1.3], [10, 2.4], [15, 3], [25, 3.9], [40, 4.9], [60, 5.7], [100, 6.7], [200, 8], [400, 9]];
const apToKp = a => { const i = Math.max(1, AP.findIndex(x => x[0] >= a)), [x0, y0] = AP[i - 1], [x1, y1] = AP[i]; return Math.min(9, y0 + (a - x0) / (x1 - x0) * (y1 - y0)); };
const N = 'https://services.swpc.noaa.gov/';
async function loadOutlook() {
  if (!outlook) await getData('Actividad solar a varios días (NOAA)', N + 'json/45-day-forecast.json', { cacheKey: 'c.ap45', maxAge: 6 * HOUR, valid: d => d?.data?.length > 10 }).then(r => {
    const m = new Map((r?.d.data || []).filter(x => x.metric === 'ap').map(x => [String(x.time).slice(0, 10), apToKp(+x.value)])); if (m.size) outlook = m;
  });
}
// lo de ahora mismo no entra en el puntaje: son datos aparte, y el del óvalo pesa casi 1 MB. Se pide cuando el mapa ya está dibujado
async function loadNow() {
  nowT = Date.now();
  await Promise.allSettled([
    getData('Óvalo de auroras (NOAA)', N + 'json/ovation_aurora_latest.json', { timeout: 20000, valid: d => d?.coordinates?.length > 1e4 }).then(r => { if (r) live.oval = { t: Date.parse(r.d['Observation Time']), to: Date.parse(r.d['Forecast Time']), by: new Map(r.d.coordinates.filter(c => c[1] >= 60 && c[1] <= 72).map(c => [c[0] + ',' + c[1], c[2]])) }; }),
    // media de los últimos 30 minutos: un valor suelto sube y baja sin que cambie nada
    getData('Viento solar (NOAA)', N + 'products/geospace/propagated-solar-wind-1-hour.json', { valid: d => d?.length > 5 && d[0].includes('bz') }).then(r => { if (!r) return; const z = r.d[0].indexOf('bz'), l = r.d.slice(1).filter(x => x[z] != null).slice(-30); if (l.length) live.bz = { v: l.reduce((a, x) => a + +x[z], 0) / l.length, t: Date.parse(l.at(-1)[0]) }; })
  ]);
}
// primero el pronóstico de 3 días en bloques de 3 h; si no llega, la media diaria del pronóstico de 45 días
const kp3h = t => (live.kp || []).find(x => t >= x.t && t < x.t + 3 * HOUR);
function kpAt(t) {
  const k = kp3h(t); if (k) return { kp: k.kp, far: false };
  const d = outlook?.get(isoDay(t)); return d == null ? null : { kp: d, far: true };
}
// el borde sur del óvalo baja unos 2 grados por cada punto de Kp. Más al sur todavía se ve, bajo sobre el horizonte norte
// con Kp 2 ya hay aurora la mayoría de las noches despejadas en esta latitud (en Kiruna, 3 de cada 4 horas con Kp de 2 o más)
const strength = kp => [.2, .4, .72, .8, .9, 1][Math.min(5, Math.floor(kp))] + (kp < 5 ? (kp % 1) * [.2, .32, .08, .1, .1][Math.floor(kp)] : 0);
const oval = (lat, kp) => Math.max(0, Math.min(1, 1 + (lat + .5 - (66.5 - 2 * kp)) / 6));
// oscuridad: nada con el sol a menos de 6 grados bajo el horizonte, plena desde 12
const dark = (lat, lon, alt) => Math.max(0, Math.min(1, (-alt(lat, lon) - 6) / 6));
// luna durante las horas oscuras de una noche: cuánto ilumina y cuándo no está
function moonText(n, p) {
  const t0 = Date.parse(n + 'T16:00:00Z'), l = Array.from({ length: 97 }, (_, i) => t0 + i * HOUR / 6).filter(t => sunAlt(t)(p.lat, p.lon) < -8).map(t => ({ t, ...moonAt(t, p.lat, p.lon) })); if (!l.length) return '';
  const lit = l[l.length >> 1].lit, up = l.map(x => x.alt > 0), a = up.indexOf(true), z = up.lastIndexOf(true); if (lit < 15) return `Luna casi nueva (${lit}%): no molesta.`;
  if (a < 0) return `Sin luna en toda la noche.`;
  return `Luna iluminada ${lit}%, ${up.every(Boolean) ? 'arriba toda la noche' : a === 0 ? `se pone a las ${hUTC(l[z].t)}` : z === l.length - 1 ? `sale a las ${hUTC(l[a].t)}` : `arriba de ${hUTC(l[a].t)} a ${hUTC(l[z].t)}`}${lit > 60 ? ': tapa las auroras débiles' : ''}.`;
}

/* ---------- una noche ---------- */
// la noche lleva la fecha del día en que empieza; antes de las 6 sigue siendo la de ayer
const tonight = () => isoDay(Date.now() - 6 * HOUR);
const hours = n => STEPS.map(h => Date.parse(n + 'T00:00:00Z') + h * HOUR).filter(t => t > Date.now() - HOUR);
const nights = () => { const end = Math.min(Math.max(0, ...runs.map(r => r.times.at(-1))), Date.now() + 9 * DAY), l = []; for (let t = Date.parse(tonight() + 'T00:00:00Z'); t + 22 * HOUR < end; t += DAY) l.push(isoDay(t)); return l; };
let night = null, hour = 'all', data = null, state = 'load', want = 0, spot = null, got = 0; let seen = '', nowT = 0; // con qué datos se armó el puntaje y cuándo se pidió lo de "ahora mismo"
// nubes promediadas en unos 30 km: el modelo ubica mal cada claro. Contra nubes medidas, el error baja de 35 a 26 puntos (229 casos)
function smooth(a, R = 11) {
  const o = new Int16Array(a.length), b = new Float32Array(a.length);
  for (let y = 0; y < H; y++) { let s = 0, n = 0; const r = y * W; for (let x = 0; x < R; x++) { s += a[r + x]; n++; } for (let x = 0; x < W; x++) { if (x + R < W) { s += a[r + x + R]; n++; } if (x - R > 0) { s -= a[r + x - R - 1]; n--; } b[r + x] = s / n; } }
  for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let y = 0; y < R; y++) { s += b[y * W + x]; n++; } for (let y = 0; y < H; y++) { if (y + R < H) { s += b[(y + R) * W + x]; n++; } if (y - R > 0) { s -= b[(y - R - 1) * W + x]; n--; } o[y * W + x] = s / n; } }
  return o;
}
// chance en un punto con una nubosidad dada, de 0 a 1
const chance = (p, t, c) => { const k = kpAt(t); return Math.max(0, 1 - c / 100) * (k ? strength(k.kp) * oval(p.lat, k.kp) : 1) * dark(p.lat, p.lon, sunAlt(t)); };
// un mapa de chance por hora, en centésimos de 0 a 1
function score(f, t) {
  f = f.soft ? f : { ...f, a: [smooth(f.a[0])], soft: true };
  const o = new Int16Array(W * H), k = kpAt(t), s = sunAlt(t), c = f.a[0], A = new Float32Array(H), D = new Float32Array(40);
  for (let y = 0; y < H; y++) A[y] = k ? strength(k.kp) * oval(latAt(y), k.kp) : 1;
  for (let y = 0; y < H; y++) {
    const la = latAt(y); for (let i = 0; i < 40; i++) D[i] = dark(la, lonAt(i / 39 * (W - 1)), s);
    for (let x = 0; x < W; x++) o[y * W + x] = Math.max(0, 100 - c[y * W + x] / 100) * A[y] * D[Math.round(x / (W - 1) * 39)];
  }
  return { mode: 'aur', t, m: f.m, ref: f.ref, a: [o], cloud: f, kp: k };
}
// la noche entera: el mejor tramo de dos horas en cada lugar, para que un claro suelto no engañe
function whole(l) {
  if (l.length < 2) return l[0]; const o = new Int16Array(W * H);
  for (let i = 1; i < l.length; i++) { const a = l[i - 1].a[0], b = l[i].a[0]; for (let k = 0; k < o.length; k++) { const v = (a[k] + b[k]) >> 1; if (v > o[k]) o[k] = v; } }
  return { ...l[0], a: [o] };
}
async function load(again) { // again: ya hay un mapa a la vista y salió una corrida nueva; el anterior queda hasta tener el nuevo
  const k = ++want, T = hours(night); forget(); got = 0; if (again !== true) { state = 'load'; data = null; M.clearField(); M.drawNums([]); render(); }
  try {
    // el orden de los lugares sale de la noche entera: se cuenta cuántas horas llegaron, pero no se muestra un puntaje a medias
    const sky = T.map(t => frame('sky', t).then(f => { if (k === want) { got++; if (!data) render(); } return { f, t }; })), sun = Promise.resolve(live.kp || loadKp()).then(() => T.every(kp3h) || loadOutlook());
    const [r] = await Promise.all([Promise.allSettled(sky), sun.catch(() => {})]); if (k !== want) return;
    const l = r.filter(x => x.value).map(x => score(x.value.f, x.value.t)); if (!l.length) throw new Error('sin nubes');
    data = { l, all: whole(l), miss: T.length - l.length }; state = 'ok'; seen = mark(); paint(); render(); M.relief();
    if (night === tonight()) loadNow().then(() => { if (k === want) render(); });
  } catch { if (k === want) { state = 'fail'; render(); } }
}
const shown = () => data && (hour === 'all' ? data.all : data.l.find(x => x.t === hour)) || null;
const pct = v => Math.round(v * 100);
function paint() {
  const f = shown(); if (!f || current().name !== 'auroras') return;
  M.paintField(f); M.drawNums(M.TOWNS.map(p => ({ ...p, l: String(pct(best(p).all)) })));
  M.drawPin(spot ? { ...spot, l: String(pct(best(spot).all)) } : null);
}
// mejor hora de un lugar y las nubes que tiene a esa hora: las de Veður si hay una estación a menos de 15 km (v), si no las del modelo (m)
function best(p) {
  const l = data.l.map(f => { const m = valueAt(f.cloud, p)?.[0] ?? 100, w = fcAt(p, 'c', hourIdx(f.t)), v = w && w.d < 15 ? w.v : null; return { t: f.t, s: chance(p, f.t, v ?? m), c: v ?? m, m, v }; }), b = l.reduce((a, x) => x.s > a.s ? x : a);
  // la noche entera vale lo que su mejor tramo de dos horas, igual que en el mapa
  return { ...b, l, all: hour !== 'all' ? l.find(x => x.t === hour)?.s ?? 0 : l.length < 2 ? b.s : Math.max(...l.slice(1).map((x, i) => (x.s + l[i].s) / 2)) };
}
const clouds = x => `${Math.round(x.c)}% de nubes${x.v == null ? '' : ' según Veður'}${x.v != null && Math.abs(x.v - x.m) >= 50 ? `, pero ${Math.round(x.m)}% según el modelo: dudoso` : ''}`;
const nightName = n => n === tonight() ? 'Esta noche' : DIAS[new Date(n).getUTCDay()] + ' ' + new Date(n).getUTCDate();
function kpText() {
  const k = data.l.map(f => f.kp).filter(Boolean); if (!k.length) return null;
  const m = k.reduce((a, b) => b.kp > a.kp ? b : a); return { ...m, w: m.kp < 2 ? 'baja' : m.kp < 3.5 ? 'normal' : m.kp < 5 ? 'alta' : 'muy alta, tormenta magnética' };
}
// el punto del que se habla al entrar: donde estás o, sin ubicación, donde duermen esa noche
const mySpot = () => { const h = here(), c = !h && campOn(night); return h ? { lat: h.lat, lon: h.lon, n: 'Donde estás', me: 1, auto: 1 } : c ? { lat: c.lat, lon: c.lon, n: c.n, auto: 1 } : null; };
const h2 = t => new Date(t).getUTCHours();
// la respuesta para un punto: si conviene salir, cuándo y por qué
function verdict(one, k) {
  const v = one.all, me = spot.me, there = me ? 'Acá' : /^(A|Este) /.test(spot.n) ? spot.n : `En ${spot.n.replace(/,.*| \(.*/, '')}`, L = one.l;
  const pair = L.slice(1).map((x, i) => ({ s: (x.s + L[i].s) / 2, a: L[i].t, b: x.t })).reduce((a, x) => a && a.s >= x.s ? a : x, null), when = hour !== 'all' || !pair ? `a las ${h2(hour === 'all' ? one.t : hour)}` : `entre las ${h2(pair.a)} y las ${h2(pair.b)}`;
  const c = L.map(x => Math.round(x.c)), lo = Math.min(...c), hi = Math.max(...c), from = f => { const i = c.findLastIndex(x => !f(x)) + 1; return i > 0 && i < c.length ? L[i].t : 0; }, shut = from(x => x >= 80), open = from(x => x <= 40), low = shut && Math.min(...c.slice(L.findIndex(x => x.t === shut))), then = hour === 'all' ? '' : ` ${when}`;
  const sky = lo >= 80 ? `Nubes ${lo === hi ? hi : `${lo} a ${hi}`}% toda la noche` : hi <= 25 ? 'Cielo despejado toda la noche' : shut ? `Nubes ${low < 100 ? `${low}% o más` : '100%'} desde las ${h2(shut)}` : open ? `Se despeja a las ${h2(open)}` : `Nubes ${Math.round(one.c)}% a las ${h2(one.t)}, la mejor hora`;
  const src = one.v == null ? '' : ' según Veður', doubt = one.v != null && Math.abs(one.v - one.m) >= 50 ? ` Para las ${h2(one.t)} el modelo prevé ${Math.round(one.m)}% de nubes: dudoso.` : '';
  return `<p class="lead">${esc(v < .15 ? `${there} no vale la pena salir${then}` : v < .35 ? `${there}, poco probable${then}` : v < .6 ? `${there} puede ser: ${me ? 'asómense' : 'mejor'} ${when}` : me ? `Vale la pena salir: mejor ${when}` : `${there} vale la pena: mejor ${when}`)}</p>
    <p>${sky}${src}${k ? `, y actividad ${k.w} (Kp ${num(k.kp)})` : ''}. Puntaje ${pct(v)} de 100.${doubt}</p>`;
}
const num = v => v.toFixed(1).replace('.', ',').replace(',0', '');
function body() {
  if (state === 'load') return `<p class="note">Bajando nubes y actividad magnética${got ? `: ${got} de ${hours(night).length} horas` : ''}…</p>`;
  if (state === 'fail') return `<p class="note old">${navigator.onLine === false ? 'Sin señal: no hay datos guardados de esta noche.' : 'No se pudo armar el mapa de auroras.'}</p><button class="btn alt" data-act="aurretry">Probar de nuevo</button>`;
  const k = kpText(), h = here(), at = hour === 'all' ? null : hour;
  const bed = campOn(night), base = h || bed, cand = [...M.TOWNS.map(t => ({ ...t, k: 'Pueblo' })), ...ISL.winterCamps.filter(c => !campShut(c, Date.parse(night) + 22 * HOUR)).map(c => ({ ...c, k: 'Camping' }))].map(p => ({ p, b: best(p), d: base ? km(base, p) : null })).sort((a, b) => b.b.all - a.b.all);
  const pick = (l, n, out = []) => { for (const x of l) if (out.length < n && !out.some(y => km(y.p, x.p) < 12)) out.push(x); return out; }, ten = x => Math.round(x.b.all * 10);
  // cerca: hasta 120 km, por puntaje en decenas y después por distancia; donde duermen, siempre primero
  const mine = bed && { p: { ...bed, k: 'Donde duermen' }, b: best(bed), d: h ? km(h, bed) : null }, near = base ? cand.filter(x => x.d < 120 && x.b.all >= .05).sort((a, b) => ten(b) - ten(a) || a.d - b.d) : [];
  const top = base ? pick(near, 8, mine ? [mine] : []) : pick(cand, 8), king = cand[0];
  // mejor cerca: 15 puntos más que acá, y de las que están casi iguales, la que queda a menos km
  const max = king?.b.all ?? 0, one = spot && best(spot), by = spot ? cand.map(x => ({ ...x, d: km(spot, x.p) })).filter(x => x.d < 120 && x.b.all >= one.all + .15).sort((a, b) => a.d - b.d) : [], alt = by.find(x => x.b.all >= Math.max(...by.map(y => y.b.all)) - .1), bz = night === tonight() && live.bz && Date.now() - live.bz.t < 2 * HOUR ? live.bz : null, P0 = spot || h || M.TOWNS[0], ov = night === tonight() && live.oval && Date.now() - live.oval.t < 2 * HOUR ? Math.max(0, ...[0, 1, 2, 3, 4, 5].map(i => live.oval.by.get(`${Math.round(360 + P0.lon)},${Math.round(P0.lat) + i}`) ?? 0)) : null;
  if (!data.l.some(f => dark(65, -19, sunAlt(f.t)) > 0)) return '<p class="lead">No oscurece lo suficiente</p><p>En esta época la noche islandesa es demasiado clara para ver auroras.</p>';
  const row = ({ p, b, d }) => `<li><button data-act="aurspot:${p.lat}:${p.lon}:${encodeURIComponent(p.n)}"><i class="sc" style="--v:${b.all}">${pct(b.all)}</i><span><b>${esc(p.n)}</b><small>${p.k}. ${at ? `A las ${hUTC(at)}` : `Mejor cerca de las ${hUTC(b.t)}`}, ${clouds(at ? b.l.find(x => x.t === at) || b : b)}</small></span><em>${d == null ? '' : fmtKm(d)}</em></button></li>`;
  const sky = `${!k ? 'Todavía no hay pronóstico de actividad magnética: el mapa muestra solo cielo despejado y oscuro.' : one ? k.far ? 'El Kp es la media que NOAA estima para ese día.' : '' : `Actividad magnética ${k.w}: Kp ${num(k.kp)}${k.far ? ', la media que NOAA estima para ese día' : ''}.`} ${moonText(night, P0)}`;
  return `${one ? `${verdict(one, k)}
    ${alt ? `<div class="say"><b>Mejor cerca: ${esc(alt.p.n)}, ${pct(alt.b.all)}, a ${fmtKm(alt.d)}.</b><div class="row wrap"><button class="btn" data-act="check:${alt.p.lat}:${alt.p.lon}:${encodeURIComponent(alt.p.n)}">¿Cómo está el camino?</button><button class="btn alt" data-act="aurspot:${alt.p.lat}:${alt.p.lon}:${encodeURIComponent(alt.p.n)}">Ver su noche</button></div></div>` : ''}
    <h3>${esc(spot.n)}, hora por hora</h3><div class="aurh">${one.l.map(x => `<div><small>${hUTC(x.t).slice(0, 2)} h</small><i style="--v:${x.s}"></i><b>${pct(x.s)}</b><small>nubes ${Math.round(x.c)}%</small></div>`).join('')}</div>${spot.me ? '' : `<div class="row wrap"><button class="btn alt" data-act="check:${spot.lat}:${spot.lon}:${encodeURIComponent(spot.n)}">¿Cómo está el camino?</button>${h ? '<button class="btn alt" data-act="aurme">Volver a donde estás</button>' : ''}</div>`}
    <p class="note">${sky}</p>` : `<p class="lead">${max < .15 ? 'Noche muy difícil en toda Islandia' : `Mejor zona: ${esc(king.p.n)}`}</p>
    <p>${LABEL(max)}${max < .15 ? '' : `, sobre todo cerca de las ${hUTC(king.b.t)}, con ${clouds(king.b)}`}. ${sky}</p>`}
    ${askPos(spot ? 'uso el camping donde duermen esa noche' : 'no puedo decirte si conviene salir donde estás')}
    ${top.length ? `<h3>${!base ? 'Dónde conviene ir' : h ? 'Cerca de ustedes' : 'Cerca de donde duermen'}</h3><ul class="list">${top.map(row).join('')}</ul>` : ''}
    ${base ? `<h3>Lo mejor de Islandia</h3><ul class="list">${row(king)}</ul>` : ''}<p class="note">Tocá cualquier punto del mapa para ver su noche hora por hora.</p>
    ${ov != null || bz ? `<h3>Ahora mismo, según NOAA</h3><ul class="plain">${ov != null ? `<li><span><b>${ov}% de probabilidad de aurora hacia el norte</b><small>Desde ${esc((spot || (h ? { n: 'donde estás' } : M.TOWNS[0])).n)}, previsto para las ${hUTC(live.oval.to || live.oval.t)}. No tiene en cuenta si está nublado ni si es de noche.</small></span></li>` : ''}${bz ? `<li><span><b>Viento solar: Bz ${num(bz.v)} nT, ${bz.v <= -5 ? 'muy favorable' : bz.v <= -3 ? 'favorable' : bz.v < 3 ? 'neutro' : 'poco favorable'}</b><small>Media de 30 minutos, hasta las ${hUTC(bz.t)}. Negativo ayuda: si baja de -5, salí a mirar en la próxima hora.</small></span></li>` : ''}</ul>` : ''}
    <details><summary>Cómo se calcula el puntaje</summary><p>Va de 0 a 100 y es un cálculo de esta app para comparar lugares y noches, no una probabilidad medida. Multiplica cuatro cosas:</p><ul class="plain"><li><span><b>Cielo despejado</b><small>Es lo que más cambia de un lugar a otro. En pueblos, campings y el punto que elijas, las nubes que prevé Veður si tiene una estación a menos de 15 km. En el color del mapa y en el resto, el modelo de 2 km (DMI) los primeros dos días y ECMWF después. Veður y el modelo a veces no coinciden: cuando pasa, se avisa.</small></span></li><li><span><b>Actividad magnética (Kp)</b><small>Pronóstico de NOAA por 3 horas; más lejos, su media diaria. Casi igual para toda Islandia.</small></span></li><li><span><b>Cercanía al óvalo de auroras</b><small>Con actividad baja, el norte tiene algo de ventaja. Es una aproximación.</small></span></li><li><span><b>Oscuridad</b><small>Cuenta desde que el sol está 6 grados bajo el horizonte.</small></span></li></ul><p>No cuenta la luz de los pueblos ni la luna: alejate de las luces y mirá hacia el norte.</p></details>
    <div class="row wrap"><a class="btn alt" href="https://en.vedur.is/weather/forecasts/aurora/" target="_blank" rel="noopener">Pronóstico oficial de Veður</a></div>`;
}
view('auroras', {
  title: 'Auroras', snap: 'peek', peek: 300, layers: () => ['field', 'hill', 'coast', 'glacier', 'nums'],
  legend: () => `<b>Chance de 0 a 100</b>${M.ramp('aur', [0, .15, .35, .6, 1], v => Math.round(v * 100))}`,
  enter() { if (!night || night < tonight()) night = tonight(); hour = 'all'; spot = mySpot(); M.fitIceland(); load(); },
  leave() { want++; forget(); data = null; M.drawPin(null); M.drawNums([]); M.clearField(); },
  html() {
    const l = nights(); if (!l.includes(night)) l.unshift(night);
    return `${chips('aurnight', l.map(n => [n, nightName(n)]), night).replace('class="strip', 'data-aim class="strip')}
      ${data ? chips('aurhour', [['all', 'Toda la noche'], ...data.l.map(f => [f.t, hUTC(f.t)])], hour) : ''}${body()}`;
  }
});
act('auroras', () => current().name === 'auroras' ? back() : open('auroras'));
act('aurme', () => { spot = mySpot(); paint(); render(true); });
on('pos', () => { const h = here(); if (h && current().name === 'auroras' && (!spot || spot.auto && (!spot.me || km(spot, h) > 3))) { spot = mySpot(); if (data) paint(); render(); } });
act('aurnight', n => { night = n; if (!spot || spot.auto) spot = mySpot(); hour = 'all'; load(); aim('.chips'); });
act('aurhour', h => { hour = h === 'all' ? h : +h; paint(); render(); });
act('aurretry', load);
export function pickAurora(p) { if (!data || !inIceland(p)) return; const t = nearest(M.TOWNS, p); spot = { lat: p.lat, lon: p.lon, n: p.n || (t && t.d < 8 ? t.x.n : t ? `A ${fmtKm(t.d)} de ${t.x.n}` : 'Este punto') }; paint(); render(); }
act('aurspot', (la, lo, n) => { const p = { lat: +la, lon: +lo, n: decodeURIComponent(n) }; pickAurora(p); M.flyTo(p, 7); $('#body').scrollTop = 0; });
on('mapstyle', paint);
on('runs', () => { if (current().name === 'auroras' && (state === 'load' || data?.l.some(x => !fresh(x.cloud)))) load(!!data); });
// con la pantalla abierta: si llega otro Kp u otro pronóstico de Veður se rehace el puntaje sin borrar el mapa, y lo de "ahora mismo" se vuelve a pedir
const mark = () => (live.grid?.t || 0) + '|' + (live.kp || []).map(k => k.kp).join(); 
on('wx', () => {
  if (!data || current().name !== 'auroras') return;
  if (Date.now() - nowT > 4 * 6e4 && night === tonight()) loadNow().then(() => { if (data && current().name === 'auroras') render(); });
  if (mark() === seen) return; seen = mark(); const l = data.l.map(f => score(f.cloud, f.t)); data = { ...data, l, all: whole(l) }; paint(); render();
});
