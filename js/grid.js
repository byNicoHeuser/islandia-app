// Mapa del clima: lee la grilla de dos modelos directo de los archivos abiertos de Open-Meteo, sin copia intermedia.
// Hasta unas 60 h, HARMONIE de 2 km (DMI, Dinamarca, con dominio hasta Islandia); después, ECMWF de 9 km. Veður arma su mapa igual, con su propio HARMONIE.
import { store, getData, emit, rad } from './core.js';

const S3 = 'https://openmeteo.s3.amazonaws.com/data_spatial/', HOUR = 3600e3;
export const BOX = { w: -28, e: -10.5, s: 62, n: 68 }, W = 600, H = 490, N = W * H;
export const MODEL = { dmi: 'HARMONIE de 2 km (DMI)', ec: 'ECMWF de 9 km' };
const DIR = { dmi: 'dmi_harmonie_arome_europe', ec: 'ecmwf_ifs' };

/* ---------- corridas disponibles ---------- */
export const runs = []; // { m, base, ref, times }, primero la más detallada
const path = (m, iso) => `${S3}${DIR[m]}/${iso.slice(0, 10).replaceAll('-', '/')}/${iso.slice(11, 16).replace(':', '')}Z/`;
const stamp = t => new Date(t).toISOString().slice(0, 16).replace(':', '');
const readRun = (m, d) => ({ m, ref: Date.parse(d.reference_time), base: path(m, d.reference_time), times: d.valid_times.map(x => Date.parse(x)) });
const done = d => d && d.completed && d.valid_times?.length, half = r => new Date(r.ref).getUTCHours() % 12;
// al abrir se usan las corridas conocidas de la vez pasada, así el mapa no espera la respuesta de S3. `old`: por su edad ya tiene que haber
// otra (DMI publica cada 3 h con unas 3 de demora; ECMWF, cada 6 con 6), y entonces con ella no se baja nada nuevo
export let asked = false; let asking = null; const LIFE = { dmi: 5.75 * HOUR, ec: 12 * HOUR }, waits = [];
try {
  const get = (m, k) => { const d = store.get(k)?.d; return done(d) ? readRun(m, d) : null; }, a = get('dmi', 'c.run.dmi'), b = get('ec', 'c.run.ec'), c = b && half(b) ? get('ec', 'c.run.ec2') : null;
  for (const r of [a, b, c]) if (r) runs.push({ ...r, old: Date.now() - (r === c ? b : r).ref > LIFE[r.m] });
} catch { runs.length = 0; }
const wake = () => waits.splice(0).forEach(f => f());
function use(l) { if (l.length) runs.splice(0, runs.length, ...l); wake(); emit('runs'); }
export const loadRuns = () => asking ||= ask().finally(() => { asking = null; asked = true; wake(); });
async function ask() {
  // S3 no dice cuánto vale su respuesta y el navegador podría repetir una vieja: se le pregunta siempre
  const get = (m, url, key) => getData(m === 'dmi' ? 'Mapa del clima de 2 km (DMI)' : 'Mapa del clima a varios días (ECMWF)', url, { cacheKey: key, valid: done, init: { cache: 'no-cache' } });
  const one = get('dmi', `${S3}${DIR.dmi}/latest.json`, 'c.run.dmi'), two = get('ec', `${S3}${DIR.ec}/latest.json`, 'c.run.ec').then(async b => {
    const r = b && readRun('ec', b.d); if (!r || !half(r)) return r ? [r] : [];
    // las corridas de las 6 y las 18 llegan a 6 días; la anterior, a 15. Una corrida completa no cambia más: si ya se conoce, no se vuelve a pedir
    const iso = r.ref - 6 * HOUR, had = store.get('c.run.ec2')?.d, c = done(had) && Date.parse(had.reference_time) === iso ? had : (await get('ec', path('ec', new Date(iso).toISOString()) + 'meta.json', 'c.run.ec2'))?.d;
    return c ? [r, readRun('ec', c)] : [r];
  });
  const a = await one; if (a) use([readRun('dmi', a.d), ...runs.filter(r => r.m === 'ec')]); // alcanza para los primeros dos días: no espera a la otra
  const l = [...a ? [readRun('dmi', a.d)] : [], ...await two]; asked = true; use(l);
}
// corrida y hora que corresponden a un momento: exacta mientras haya dato por hora, si no la más cercana
function slot(t) {
  for (const r of runs) {
    if (t < r.times[0] || t > r.times.at(-1)) continue;
    let b = 0; r.times.forEach((x, i) => { if (Math.abs(x - t) < Math.abs(r.times[b] - t)) b = i; });
    return { r, t: r.times[b], gap: b ? (r.times[b] - r.times[b - 1]) / HOUR : 1 };
  }
  return null;
}
// ¿puede haber algo más nuevo que esta corrida? Solo mientras no contestó S3
const doubt = r => !asked && runs.slice(0, runs.indexOf(r) + 1).some(x => x.old);
export const fresh = f => { const s = slot(f.t); return !!s && s.r.m === f.m && s.r.ref === f.ref && !doubt(s.r); }; // un mapa ya pintado, ¿es de la última corrida que se conoce?

/* ---------- pedidos: en qué orden salen ---------- */
// S3 atiende por HTTP/1.1: el navegador abre 6 conexiones por servidor y el resto hace cola. La cola se maneja acá: primero lo que alguien
// espera (p = 0), después lo que se adelanta, que deja 2 libres para que un toque encuentre lugar. Lo que ya nadie quiere (p = Infinity) no sale
const GONE = new Error('ya no hace falta'), queue = []; let busy = 0, era = 0;
function pump() {
  for (;;) {
    let best = null, p = Infinity;
    for (const q of [...queue]) { const u = Math.min(...[...q.who].map(j => j.p)); if (u === Infinity) { queue.splice(queue.indexOf(q), 1); q.no(GONE); } else if (u < p) { p = u; best = q; } }
    if (!best || busy >= (p ? 4 : 6)) return;
    queue.splice(queue.indexOf(best), 1); busy++; best.go(p).then(best.ok, best.no).finally(() => { busy--; pump(); });
  }
}
// quien cambia de hora, de capa o de pantalla suelta lo anterior: lo que está en camino termina de llegar y queda por si vuelve; lo demás no se pide
export function forget() { era++; for (const e of mem.values()) e.job.p = Infinity; }
const raise = (j, p) => { j.p = Math.min(j.p, p); if (j.kid) raise(j.kid, p); };

/* ---------- lectura parcial de cada archivo: solo los bloques de Islandia ---------- */
// El final del archivo describe las variables. El índice de bloques de cada una está un poco antes, a una distancia del final que en DMI casi no
// cambia de una hora a otra: se pide a ojo junto con el final y se ahorra un viaje. Si no era ahí, se lee donde diga la descripción
const TAIL = 8192, SLACK = 2000, NEAR = { dmi: { wind_speed_10m: 59000, wind_direction_10m: 54700, wind_gusts_10m: 28100, temperature_2m: 134000, cloud_cover: 146300, precipitation: 50700 } };
class Remote {
  constructor(m, url) { this.url = url; this.near = NEAR[m]; this.got = new Map(); }
  async ask(p, init) {
    // no-store: con la memoria del navegador de por medio, Chrome atiende de a uno los pedidos de partes de un mismo archivo
    for (let i = 0; ; i++) try { const r = await fetch(this.url, { ...init, cache: 'no-store', priority: p ? 'low' : 'high', signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('error ' + r.status); return init.method ? +r.headers.get('content-length') : new Uint8Array(await r.arrayBuffer()); } catch (e) { if (i) throw e; }
  }
  part(o, n, job, init) { // un solo pedido por parte, aunque la esperen varios mapas
    if (job.p === Infinity) return Promise.reject(GONE);
    const k = o + ':' + n, c = { o, n, who: new Set([job]) }; this.got.set(k, c);
    c.b = new Promise((ok, no) => { queue.push({ who: c.who, go: p => this.ask(p, init), ok, no }); pump(); });
    c.b.catch(() => { if (this.got.get(k) === c) this.got.delete(k); }); return c.b;
  }
  async length(job) { const c = this.got.get('-1:0'); c?.who.add(job); return this.size ||= await (c ? c.b : this.part(-1, 0, job, { method: 'HEAD' })); }
  count() { return this.size; }
  getBytes(o, n, job = { p: 0 }) {
    if (job.name) { if (this.near) this.near[job.name] = this.size - o; job.name = ''; } // lo primero que se lee de una variable es su índice
    for (const c of this.got.values()) if (o >= c.o && o + n <= c.o + c.n) { c.who.add(job); return c.b.then(b => b.subarray(o - c.o, o - c.o + n)); }
    return this.part(o, n, job, { headers: { Range: `bytes=${o}-${o + n - 1}` } });
  }
  async collectPrefetchTasks(o, n, job) { return [() => this.getBytes(o, n, job).catch(() => {})]; }
  async open(job, names) {
    const lib = om(); lib.catch(() => {}); await this.length(job);
    const end = this.getBytes(this.size - TAIL, TAIL, job), l = [];
    for (const d of names.map(n => this.near?.[n]).filter(d => d > TAIL).sort((a, b) => b - a)) { const a = this.size - d - SLACK, b = Math.min(this.size - TAIL, a + 2 * SLACK + 1200); if (l.length && a <= l.at(-1)[1]) l.at(-1)[1] = b; else l.push([a, b]); }
    for (const [a, b] of l) this.getBytes(a, b - a, job).catch(() => {});
    await end; const m = await lib; this.r ||= m.OmFileReader.create(this); this.r.catch(() => { this.r = null; }); return { m, r: await this.r };
  }
  free() { for (const [k, c] of this.got) if (c.o !== this.size - TAIL && [...c.who].every(j => j.done)) this.got.delete(k); }
}
let lib = null; const files = new Map();
const om = () => lib ||= import('../vendor/om/file-reader.mjs').then(async m => { await m.initWasm(); return m; }).catch(e => { lib = null; throw e; });
function file({ r, t }) { const url = `${r.base}${stamp(t)}.om`, f = files.get(url) || new Remote(r.m, url); files.delete(url); files.set(url, f); if (files.size > 8) files.delete(files.keys().next().value); return f; }
// el largo de los archivos que siguen no pesa nada, los deja listos y de paso abre las conexiones que en un momento van a hacer falta
const peek = t => { const s = slot(t); if (s) file(s).length({ p: 1 }).catch(() => {}); };
async function read({ m, r }, name, ranges, job) {
  const v = await r.getChildByName(name); if (!v) throw new Error('falta ' + name);
  try { return await v.read({ type: m.OmDataType.FloatArray, ranges, ioSizeMerge: 6000n, ioSizeMax: 32768n, prefetchConcurrency: 99, signal: { name, get p() { return job.p; }, get done() { return job.done; } } }); } finally { v.dispose(); }
}

/* ---------- de la grilla del modelo a la del mapa ---------- */
const mercY = lat => Math.log(Math.tan(Math.PI / 4 + rad(lat) / 2)), Y0 = mercY(BOX.n), Y1 = mercY(BOX.s);
export const latAt = y => (2 * Math.atan(Math.exp(Y0 + (Y1 - Y0) * (y + .5) / H)) - Math.PI / 2) * 180 / Math.PI, lonAt = x => BOX.w + (BOX.e - BOX.w) * (x + .5) / W;
const plans = {};
// para cada píxel, los cuatro puntos del modelo que lo rodean y su peso: i y j son los de la izquierda en cada fila; el otro es el siguiente
const plan = m => plans[m] ||= (m === 'dmi' ? planDmi : planEc)();
function planDmi() { // cónica de Lambert: el ángulo depende solo de la longitud y el radio solo de la latitud, así que las cuentas caras se hacen una vez por fila y por columna
  const R = 6371229, p = rad(55.5), n = Math.sin(p), F = Math.cos(p) * Math.tan(Math.PI / 4 + p / 2) ** n / n, rho = la => R * F / Math.tan(Math.PI / 4 + rad(la) / 2) ** n, r0 = rho(55.5), ang = lo => n * rad(lo + 8);
  const oh = rho(39.670998), ox = oh * Math.sin(ang(-25.421997)), oy = r0 - oh * Math.cos(ang(-25.421997)), S = new Float64Array(W), K = new Float64Array(W);
  for (let x = 0; x < W; x++) { const a = ang(lonAt(x)); S[x] = Math.sin(a); K[x] = Math.cos(a); }
  const px = new Float32Array(N), py = new Float32Array(N); let x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0;
  for (let y = 0, k = 0; y < H; y++) { const h = rho(latAt(y)); for (let x = 0; x < W; x++, k++) { const a = (h * S[x] - ox) / 2000, b = (r0 - h * K[x] - oy) / 2000; px[k] = a; py[k] = b; if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; } }
  x0 = Math.floor(x0); y0 = Math.floor(y0); const w = Math.ceil(x1) + 1 - x0, h = Math.ceil(y1) + 1 - y0, i = new Int32Array(N), j = new Int32Array(N), q = new Float32Array(N * 4);
  for (let k = 0, z = 0; k < N; k++, z += 4) { const a = Math.floor(px[k]), b = Math.floor(py[k]), u = px[k] - a, v = py[k] - b; i[k] = (b - y0) * w + a - x0; j[k] = i[k] + w; q[z] = (1 - u) * (1 - v); q[z + 1] = u * (1 - v); q[z + 2] = (1 - u) * v; q[z + 3] = u * v; }
  return { i, j, q, ranges: [{ start: y0, end: y0 + h }, { start: x0, end: x0 + w }] };
}
function planEc() { // grilla gaussiana octaédrica: 2560 filas; la fila r, desde el polo, tiene 20 + 4r puntos. El recuadro no cruza Greenwich: el punto siguiente es siempre el de al lado
  const row = la => ((90 - la) / 180 * (4 * 2560 + 2) - 3) / 4, at = r => 2 * r * r + 18 * r;
  const a = Math.floor(row(BOX.n)) - 1, b = Math.ceil(row(BOX.s)) + 2, i = new Int32Array(N), j = new Int32Array(N), q = new Float32Array(N * 4);
  for (let y = 0; y < H; y++) { const f = row(latAt(y)), r = Math.floor(f), v = f - r; for (let e = 0; e < 2; e++) { const s = r + e, g = e ? v : 1 - v, n = 20 + 4 * s, o = at(s) - at(a), l = e ? j : i; for (let x = 0, k = y * W, z = k * 4 + e * 2; x < W; x++, k++, z += 4) { const c = (lonAt(x) + 360) / 360 * n, d = Math.floor(c), u = c - d; l[k] = o + d; q[z] = g * (1 - u); q[z + 1] = g * u; } } }
  return { i, j, q, ranges: [{ start: 0, end: 1 }, { start: at(a), end: at(b) }] };
}
function warp({ i, j, q }, a, k = 100) { const o = new Int16Array(N); for (let p = 0, z = 0; p < N; p++, z += 4) { const b = i[p], c = j[p]; o[p] = Math.round(k * (a[b] * q[z] + a[b + 1] * q[z + 1] + a[c] * q[z + 2] + a[c + 1] * q[z + 3])); } return o; }
// de fuerza y dirección a componentes. La dirección viene en grados enteros: alcanza con 361 senos y cosenos
const SIN = Float64Array.from({ length: 361 }, (_, d) => Math.sin(rad(d))), COS = Float64Array.from({ length: 361 }, (_, d) => Math.cos(rad(d)));
function split(f, d) { const n = f.length, u = new Float32Array(n), v = new Float32Array(n); for (let k = 0; k < n; k++) { const g = d[k], t = g >= 0 && g <= 360 && g === (g | 0), a = t ? 0 : rad(g); u[k] = -f[k] * (t ? SIN[g] : Math.sin(a)); v[k] = -f[k] * (t ? COS[g] : Math.cos(a)); } return [u, v]; }

/* ---------- un mapa: una variable a una hora ---------- */
// capas de cada modo, en centésimos: viento [u, v], ráfagas [ráfaga, u, v], lluvia [total, nieve], temperatura [t], nubes [c]
const VARS = { gust: ['wind_gusts_10m'], rain: ['precipitation', 'snowfall_water_equivalent'], temp: ['temperature_2m'], sky: ['cloud_cover'] };
async function build(mode, s, job) {
  const { r, t, gap } = s, src = file(s), names = VARS[mode] || (r.m === 'dmi' ? ['wind_speed_10m', 'wind_direction_10m'] : ['wind_u_component_10m', 'wind_v_component_10m']), opened = src.open(job, names);
  if (!job.p && [...mem.values()].filter(e => !e.job.p && !e.job.done).length === 1) for (const n of [1, 2, 3]) peek(t + n * HOUR); // no si se piden muchas horas juntas, como en Auroras
  // las ráfagas se ven con las flechas del viento: es el mapa de viento de esa misma corrida y hora
  const uv = mode === 'gust' ? exact('wind', s, job.p) : null; if (uv) { job.kid = uv.job; uv.f.catch(() => {}); }
  const P = plan(r.m), f = await opened, a = await Promise.all(names.map(n => read(f, n, P.ranges, job)));
  job.done = true; src.free();
  const l = mode === 'wind' && r.m === 'dmi' ? split(...a) : a, o = l.map(x => warp(P, x, mode === 'rain' ? 100 / gap : 100));
  return uv ? [...o, ...(await uv.f).a] : o;
}
const mem = new Map(), BOXC = 'isl-grid-v1', key = (mode, t) => new URL(`grid/${mode}/${t}`, location.href).href;
// lo ya visto queda en el teléfono: abre al instante y sirve sin señal
async function kept(mode, t) {
  try { const r = await (await caches.open(BOXC)).match(key(mode, t)); if (!r) return null; const b = await r.arrayBuffer(), n = N * 2; return { mode, t, m: r.headers.get('x-m'), ref: +r.headers.get('x-ref'), a: Array.from({ length: b.byteLength / n }, (_, i) => new Int16Array(b, i * n, W * H)) }; } catch { return null; }
}
async function keep(f) { try { await (await caches.open(BOXC)).put(key(f.mode, f.t), new Response(new Blob(f.a), { headers: { 'x-m': f.m, 'x-ref': String(f.ref) } })); } catch {} }
export async function tidy() { try { const c = await caches.open(BOXC); for (const r of await c.keys()) if (+r.url.split('/').pop() < Date.now() - 2 * HOUR) c.delete(r); } catch {} }
// el mapa de esa corrida y esa hora, y ningún otro
function exact(mode, s, p) {
  const k = [mode, s.r.m, s.r.ref, s.t].join(); let e = mem.get(k);
  if (e) { mem.delete(k); mem.set(k, e); raise(e.job, p); return e; }
  const job = { p }; e = { job, f: (async () => {
    if (!p) { om().catch(() => {}); file(s).length(job).catch(() => {}); } // mientras se mira si ya está en el teléfono, se adelanta lo que no pesa
    const old = await kept(mode, s.t); if (old && old.m === s.r.m && old.ref === s.r.ref) { job.done = true; return old; }
    for (;;) try { const f = { mode, t: s.t, m: s.r.m, ref: s.r.ref, a: await build(mode, s, job) }; keep(f); return f; } catch (e) { if (e !== GONE || job.p === Infinity) throw e; } // lo soltaron y lo volvieron a pedir
  })() };
  mem.set(k, e); e.f.catch(() => { if (mem.get(k) === e) mem.delete(k); }); if (mem.size > 30) mem.delete(mem.keys().next().value);
  return e;
}
// p: 0 si alguien lo está esperando; más alto, si se adelanta. Con algo en `forget` de por medio, un pedido viejo no vuelve a empezar
export async function frame(mode, when, p = 0) {
  const e = era, still = () => { if (e !== era) throw GONE; }; let s;
  if (!asked || !runs.length) loadRuns();
  while ((!(s = slot(when)) || doubt(s.r)) && asking) { // lo guardado se ve mientras tanto; al llegar la corrida nueva, el aviso 'runs' hace dibujar otra vez
    const news = new Promise(ok => waits.push(ok)), old = s && await kept(mode, s.t); if (old) return old;
    await news; still();
  }
  if (!s) { const f = await kept(mode, when); if (f) return f; throw new Error('sin datos'); }
  try { return await exact(mode, s, p).f; } catch (x) {
    if (x === GONE) throw x;
    if (!asked) { await loadRuns(); still(); const n = slot(when); if (n && n.r.ref !== s.r.ref) return frame(mode, when, p); }
    const old = await kept(mode, s.t); if (old) return old; throw x;
  }
}
// valores en un punto, en unidades reales, o null fuera del mapa
export function valueAt(f, p) {
  const x = (p.lon - BOX.w) / (BOX.e - BOX.w) * W - .5, y = (mercY(p.lat) - Y0) / (Y1 - Y0) * H - .5, a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b;
  if (a < 0 || b < 0 || a >= W - 1 || b >= H - 1) return null;
  const k = b * W + a; return f.a.map(l => (l[k] * (1 - u) * (1 - v) + l[k + 1] * u * (1 - v) + l[k + W] * (1 - u) * v + l[k + W + 1] * u * v) / 100);
}
