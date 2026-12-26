// Auroras: dónde y a qué hora hay más chance cada noche. Cruza nubes, actividad magnética, cercanía al óvalo y oscuridad.
import { $, esc, on, getData, km, fmtKm, rad, hUTC, isoDay, DIAS, inIceland } from './core.js';
import { live, nearest, campShut } from './feeds.js';
import { frame, forget, fresh, runs, valueAt, latAt, lonAt, W, H } from './grid.js';
import * as M from './map.js';
import { view, act, open, back, render, current, here, chips, aim } from './ui.js';
import { campOn } from './trip.js';
import { askPos } from './tools.js';

const HOUR = 3600e3, DAY = 864e5, STEPS = [18, 20, 22, 24, 26, 28, 30]; // de 18 a 6 de la mañana, cada 2 horas
const LABEL = s => s < .15 ? 'Muy difícil' : s < .35 ? 'Poco probable' : s < .6 ? 'Puede ser' : 'Buena chance';

/* ---------- actividad magnética ---------- */
let outlook = null; // Kp máximo de cada día, a 27 días
const N = 'https://services.swpc.noaa.gov/';
async function loadOutlook() {
  if (!outlook) await fetch(N + 'text/27-day-outlook.txt', { signal: AbortSignal.timeout(15000) }).then(r => r.ok ? r.text() : '').then(t => {
    const m = new Map(); for (const x of t.matchAll(/^(\d{4} \w{3} \d{2})\s+\d+\s+\d+\s+(\d+)/gm)) m.set(isoDay(Date.parse(x[1] + ' UTC')), +x[2]); if (m.size) outlook = m;
  }).catch(() => {});
}
// lo de ahora mismo no entra en el puntaje: son datos aparte, y el del óvalo pesa casi 1 MB. Se pide cuando el mapa ya está dibujado
async function loadNow() {
  await Promise.allSettled([
    getData('Óvalo de auroras (NOAA)', N + 'json/ovation_aurora_latest.json', { timeout: 20000, valid: d => d?.coordinates?.length > 1e4 }).then(r => { if (r) live.oval = { t: Date.parse(r.d['Observation Time']), by: new Map(r.d.coordinates.filter(c => c[1] >= 60 && c[1] <= 70).map(c => [c[0] + ',' + c[1], c[2]])) }; }),
    getData('Viento solar (NOAA)', N + 'products/summary/solar-wind-mag-field.json', { valid: d => d?.[0]?.bz_gsm != null }).then(r => { if (r) live.bz = { v: +r.d[0].bz_gsm, t: Date.parse(r.d[0].time_tag) }; })
  ]);
}
// primero el pronóstico de 3 días en bloques de 3 h; si no llega, el máximo diario del panorama de 27 días
const kp3h = t => (live.kp || []).find(x => t >= x.t && t < x.t + 3 * HOUR);
function kpAt(t) {
  const k = kp3h(t); if (k) return { kp: k.kp, far: false };
  const d = outlook?.get(isoDay(t)); return d == null ? null : { kp: d, far: true };
}
// el borde sur del óvalo baja unos 2 grados por cada punto de Kp. Más al sur todavía se ve, bajo sobre el horizonte norte
const strength = kp => [.2, .38, .58, .76, .9, 1][Math.min(5, Math.floor(kp))] + (kp < 5 ? (kp % 1) * [.18, .2, .18, .14, .1][Math.floor(kp)] : 0);
const oval = (lat, kp) => Math.max(0, Math.min(1, 1 + (lat + .5 - (66.5 - 2 * kp)) / 6));
// oscuridad: nada con el sol a menos de 6 grados bajo el horizonte, plena desde 12
function sun(t) { const d = new Date(t), n = (t - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY, g = 2 * Math.PI / 365.24 * n; return { dec: rad(-23.44) * Math.cos(2 * Math.PI / 365.24 * (n + 10)), h: rad(15 * (d.getUTCHours() + d.getUTCMinutes() / 60 - 12) - .25 * (7.4 * Math.sin(g - .06) + 9.9 * Math.sin(2 * g + .36))) }; }
const dark = (lat, lon, { dec, h }) => { const a = Math.asin(Math.sin(rad(lat)) * Math.sin(dec) + Math.cos(rad(lat)) * Math.cos(dec) * Math.cos(h + rad(lon))) * 180 / Math.PI; return Math.max(0, Math.min(1, (-a - 6) / 6)); };
const moon = t => { const a = ((t - Date.UTC(2000, 0, 6, 18, 14)) / DAY / 29.530588 % 1 + 1) % 1; return Math.round((1 - Math.cos(2 * Math.PI * a)) / 2 * 100); };

/* ---------- una noche ---------- */
// la noche lleva la fecha del día en que empieza; antes de las 6 sigue siendo la de ayer
const tonight = () => isoDay(Date.now() - 6 * HOUR);
const hours = n => STEPS.map(h => Date.parse(n + 'T00:00:00Z') + h * HOUR).filter(t => t > Date.now() - HOUR);
const nights = () => { const end = Math.min(Math.max(0, ...runs.map(r => r.times.at(-1))), Date.now() + 9 * DAY), l = []; for (let t = Date.parse(tonight() + 'T00:00:00Z'); t + 22 * HOUR < end; t += DAY) l.push(isoDay(t)); return l; };
let night = null, hour = 'all', data = null, state = 'load', want = 0, spot = null, got = 0;
// un mapa de chance por hora, en centésimos de 0 a 1
function score(f, t) {
  const o = new Int16Array(W * H), k = kpAt(t), s = sun(t), c = f.a[0], A = new Float32Array(H), D = new Float32Array(40);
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
    const sky = T.map(t => frame('sky', t).then(f => { if (k === want) { got++; if (!data) render(); } return { f, t }; }));
    const [r] = await Promise.all([Promise.allSettled(sky), T.every(kp3h) || loadOutlook()]); if (k !== want) return;
    const l = r.filter(x => x.value).map(x => score(x.value.f, x.value.t)); if (!l.length) throw new Error('sin nubes');
    data = { l, all: whole(l), miss: T.length - l.length }; state = 'ok'; paint(); render(); M.relief();
    if (night === tonight()) loadNow().then(() => { if (k === want) render(); });
  } catch { if (k === want) { state = 'fail'; render(); } }
}
const shown = () => data && (hour === 'all' ? data.all : data.l.find(x => x.t === hour)) || null;
const pct = v => Math.round(v * 100);
function paint() {
  const f = shown(); if (!f || current().name !== 'auroras') return;
  M.paintField(f); M.drawNums(M.TOWNS.map(p => ({ p, v: valueAt(f, p) })).filter(x => x.v).map(({ p, v }) => ({ ...p, l: String(pct(v[0])) })));
  M.drawPin(spot ? { ...spot, l: String(pct(valueAt(f, spot)?.[0] ?? 0)) } : null);
}
// mejor hora de un lugar y las nubes que tiene a esa hora
function best(p) {
  const l = data.l.map(f => ({ t: f.t, s: valueAt(f, p)?.[0] ?? 0, c: valueAt(f.cloud, p)?.[0] ?? 100 })), b = l.reduce((a, x) => x.s > a.s ? x : a);
  return { ...b, l, all: valueAt(shown(), p)?.[0] ?? 0 };
}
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
  return `<p class="lead">${esc(v < .15 ? `${there} no vale la pena salir${then}` : v < .35 ? `${there}, poco probable${then}` : v < .6 ? `${there} puede ser: ${me ? 'asómense' : 'mejor'} ${when}` : me ? `Vale la pena salir: mejor ${when}` : `${there} vale la pena: mejor ${when}`)}</p>
    <p>${sky}${k ? `, y actividad ${k.w} (Kp ${num(k.kp)})` : ''}. Puntaje ${pct(v)} de 100.</p>`;
}
const num = v => v.toFixed(1).replace('.', ',').replace(',0', '');
function body() {
  if (state === 'load') return `<p class="note">Bajando nubes y actividad magnética${got ? `: ${got} de ${hours(night).length} horas` : ''}…</p>`;
  if (state === 'fail') return `<p class="note old">${navigator.onLine === false ? 'Sin señal: no hay datos guardados de esta noche.' : 'No se pudo armar el mapa de auroras.'}</p><button class="btn alt" data-act="aurretry">Probar de nuevo</button>`;
  const k = kpText(), h = here(), at = hour === 'all' ? null : hour, F = shown();
  const bed = campOn(night), base = h || bed, cand = [...M.TOWNS.map(t => ({ ...t, k: 'Pueblo' })), ...ISL.winterCamps.filter(c => !campShut(c, Date.parse(night) + 22 * HOUR)).map(c => ({ ...c, k: 'Camping' }))].map(p => ({ p, b: best(p), d: base ? km(base, p) : null })).sort((a, b) => b.b.all - a.b.all);
  const pick = (l, n, out = []) => { for (const x of l) if (out.length < n && !out.some(y => km(y.p, x.p) < 12)) out.push(x); return out; }, ten = x => Math.round(x.b.all * 10);
  // cerca: hasta 120 km, por puntaje en decenas y después por distancia; donde duermen, siempre primero
  const mine = bed && { p: { ...bed, k: 'Donde duermen' }, b: best(bed), d: h ? km(h, bed) : null }, near = base ? cand.filter(x => x.d < 120 && x.b.all >= .05).sort((a, b) => ten(b) - ten(a) || a.d - b.d) : [];
  const top = base ? pick(near, 8, mine ? [mine] : []) : pick(cand, 8), king = cand[0];
  // mejor cerca: 15 puntos más que acá, y de las que están casi iguales, la que queda a menos km
  const max = king?.b.all ?? 0, one = spot && best(spot), by = spot ? cand.map(x => ({ ...x, d: km(spot, x.p) })).filter(x => x.d < 120 && x.b.all >= one.all + .15).sort((a, b) => a.d - b.d) : [], alt = by.find(x => x.b.all >= Math.max(...by.map(y => y.b.all)) - .1), bz = night === tonight() && live.bz && Date.now() - live.bz.t < 2 * HOUR ? live.bz : null, ov = night === tonight() && live.oval && Date.now() - live.oval.t < 2 * HOUR && live.oval.by.get(`${Math.round(360 + (spot || h || M.TOWNS[0]).lon)},${Math.round((spot || h || M.TOWNS[0]).lat)}`);
  if (!data.l.some(f => dark(65, -19, sun(f.t)) > 0)) return '<p class="lead">No oscurece lo suficiente</p><p>En esta época la noche islandesa es demasiado clara para ver auroras.</p>';
  const row = ({ p, b, d }) => `<li><button data-act="aurspot:${p.lat}:${p.lon}:${encodeURIComponent(p.n)}"><i class="sc" style="--v:${b.all}">${pct(b.all)}</i><span><b>${esc(p.n)}</b><small>${p.k}. ${at ? `A las ${hUTC(at)}` : `Mejor cerca de las ${hUTC(b.t)}`}, nubes ${Math.round(at ? valueAt(F.cloud, p)?.[0] ?? 0 : b.c)}%</small></span><em>${d == null ? '' : fmtKm(d)}</em></button></li>`;
  const sky = `${!k ? 'Todavía no hay pronóstico de actividad magnética: el mapa muestra solo cielo despejado y oscuro.' : one ? k.far ? 'El Kp es el máximo que NOAA estima para ese día.' : '' : `Actividad magnética ${k.w}: Kp ${num(k.kp)}${k.far ? ', el máximo que NOAA estima para ese día' : ''}.`} Luna iluminada ${moon(Date.parse(night) + DAY)}%${moon(Date.parse(night) + DAY) > 70 ? ': cuando está alta, tapa las auroras débiles' : ''}.`;
  return `${one ? `${verdict(one, k)}
    ${alt ? `<div class="say"><b>Mejor cerca: ${esc(alt.p.n)}, ${pct(alt.b.all)}, a ${fmtKm(alt.d)}.</b><div class="row wrap"><button class="btn" data-act="check:${alt.p.lat}:${alt.p.lon}:${encodeURIComponent(alt.p.n)}">¿Cómo está el camino?</button><button class="btn alt" data-act="aurspot:${alt.p.lat}:${alt.p.lon}:${encodeURIComponent(alt.p.n)}">Ver su noche</button></div></div>` : ''}
    <h3>${esc(spot.n)}, hora por hora</h3><div class="aurh">${one.l.map(x => `<div><small>${hUTC(x.t).slice(0, 2)} h</small><i style="--v:${x.s}"></i><b>${pct(x.s)}</b><small>nubes ${Math.round(x.c)}%</small></div>`).join('')}</div>${spot.me ? '' : `<div class="row wrap"><button class="btn alt" data-act="check:${spot.lat}:${spot.lon}:${encodeURIComponent(spot.n)}">¿Cómo está el camino?</button>${h ? '<button class="btn alt" data-act="aurme">Volver a donde estás</button>' : ''}</div>`}
    <p class="note">${sky}</p>` : `<p class="lead">${max < .15 ? 'Noche muy difícil en toda Islandia' : `Mejor zona: ${esc(king.p.n)}`}</p>
    <p>${LABEL(max)}${max < .15 ? '' : `, sobre todo cerca de las ${hUTC(king.b.t)}, con ${Math.round(king.b.c)}% de nubes`}. ${sky}</p>`}
    ${askPos(spot ? 'uso el camping donde duermen esa noche' : 'no puedo decirte si conviene salir donde estás')}
    ${top.length ? `<h3>${!base ? 'Dónde conviene ir' : h ? 'Cerca de ustedes' : 'Cerca de donde duermen'}</h3><ul class="list">${top.map(row).join('')}</ul>` : ''}
    ${base ? `<h3>Lo mejor de Islandia</h3><ul class="list">${row(king)}</ul>` : ''}<p class="note">Tocá cualquier punto del mapa para ver su noche hora por hora.</p>
    ${ov != null && ov !== false || bz ? `<h3>Ahora mismo, según NOAA</h3><ul class="plain">${ov != null && ov !== false ? `<li><span><b>${ov}% de probabilidad de aurora arriba de las nubes</b><small>${esc((spot || (h ? { n: 'Donde estás' } : M.TOWNS[0])).n)}. No tiene en cuenta si está nublado ni si es de noche.</small></span></li>` : ''}${bz ? `<li><span><b>Viento solar: Bz ${num(bz.v)} nT, ${bz.v <= -5 ? 'muy favorable' : bz.v < 0 ? 'favorable' : 'poco favorable'}</b><small>Negativo ayuda. Si baja de -5, salí a mirar en la próxima hora.</small></span></li>` : ''}</ul>` : ''}
    <details><summary>Cómo se calcula el puntaje</summary><p>Va de 0 a 100 y es un cálculo de esta app para comparar lugares y noches, no una probabilidad medida. Multiplica cuatro cosas:</p><ul class="plain"><li><span><b>Cielo despejado</b><small>Es lo que más cambia de un lugar a otro. Mapa de nubes de 2 km (DMI) los primeros dos días y ECMWF después.</small></span></li><li><span><b>Actividad magnética (Kp)</b><small>Pronóstico de NOAA por 3 horas; más lejos, su panorama de 27 días. Casi igual para toda Islandia.</small></span></li><li><span><b>Cercanía al óvalo de auroras</b><small>Con actividad baja, el norte tiene algo de ventaja. Es una aproximación.</small></span></li><li><span><b>Oscuridad</b><small>Cuenta desde que el sol está 6 grados bajo el horizonte.</small></span></li></ul><p>No cuenta la luz de los pueblos ni la luna: alejate de las luces y mirá hacia el norte.</p></details>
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
