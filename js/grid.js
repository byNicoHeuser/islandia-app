// Mapa del clima: lee la grilla de dos modelos directo de los archivos abiertos de Open-Meteo, sin copia intermedia.
// Hasta unas 60 h, HARMONIE de 2 km (DMI, Dinamarca, con dominio hasta Islandia); después, ECMWF de 9 km. Veður arma su mapa igual, con su propio HARMONIE.
import { store, getData, emit, rad } from './core.js';

const S3 = 'https://openmeteo.s3.amazonaws.com/data_spatial/', HOUR = 3600e3;
export const BOX = { w: -28, e: -10.5, s: 62, n: 68 }, W = 600, H = 490;
export const MODEL = { dmi: 'HARMONIE de 2 km (DMI)', ec: 'ECMWF de 9 km' };
const DIR = { dmi: 'dmi_harmonie_arome_europe', ec: 'ecmwf_ifs' };

/* ---------- corridas disponibles ---------- */
export const runs = []; // { m, base, ref, times }, primero la más detallada
const path = (m, iso) => `${S3}${DIR[m]}/${iso.slice(0, 10).replaceAll('-', '/')}/${iso.slice(11, 16).replace(':', '')}Z/`;
const stamp = t => new Date(t).toISOString().slice(0, 16).replace(':', '');
const readRun = (m, d) => ({ m, ref: Date.parse(d.reference_time), base: path(m, d.reference_time), times: d.valid_times.map(x => Date.parse(x)) });
export async function loadRuns() {
  const ok = d => d && d.completed && d.valid_times?.length, get = (m, url, key) => getData(m === 'dmi' ? 'Mapa del clima de 2 km (DMI)' : 'Mapa del clima a varios días (ECMWF)', url, { cacheKey: key, valid: ok });
  const [a, b] = await Promise.all([get('dmi', `${S3}${DIR.dmi}/latest.json`, 'c.run.dmi'), get('ec', `${S3}${DIR.ec}/latest.json`, 'c.run.ec')]);
  const l = []; if (a) l.push(readRun('dmi', a.d));
  if (b) {
    const r = readRun('ec', b.d); l.push(r);
    // las corridas de las 6 y las 18 llegan a 6 días; la anterior, a 15
    if (new Date(r.ref).getUTCHours() % 12) { const c = await get('ec', path('ec', new Date(r.ref - 6 * HOUR).toISOString()) + 'meta.json', 'c.run.ec2'); if (c) l.push(readRun('ec', c.d)); }
  }
  if (l.length) runs.splice(0, runs.length, ...l);
  emit('runs');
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

/* ---------- lectura parcial de cada archivo: solo los bloques de Islandia ---------- */
class Remote {
  constructor(url) { this.url = url; this.parts = new Map(); }
  async ask(init) {
    for (let i = 0; ; i++) try { const r = await fetch(this.url, { ...init, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error('error ' + r.status); return r; } catch (e) { if (i) throw e; }
  }
  // el índice está al final del archivo: un solo pedido alcanza para abrirlo
  async count() { if (!this.size) { this.size = +(await this.ask({ method: 'HEAD' })).headers.get('content-length'); this.at = Math.max(0, this.size - 32768); this.tail = await this.range(this.at, this.size - this.at); } return this.size; }
  async range(o, n) { return new Uint8Array(await (await this.ask({ headers: { Range: `bytes=${o}-${o + n - 1}` } })).arrayBuffer()); }
  getBytes(o, n) {
    if (this.tail && o >= this.at) return Promise.resolve(this.tail.subarray(o - this.at, o - this.at + n));
    const k = o + ':' + n; let p = this.parts.get(k);
    if (!p) { p = this.range(o, n); this.parts.set(k, p); p.catch(() => this.parts.delete(k)); }
    return p;
  }
  async collectPrefetchTasks(o, n) { return [() => this.getBytes(o, n).catch(() => {})]; }
}
let lib; const files = new Map();
function file(url) {
  let f = files.get(url);
  if (!f) {
    f = (async () => { const m = await (lib ||= import('../vendor/om/file-reader.mjs')); const src = new Remote(url); return { m, src, r: await m.OmFileReader.create(src) }; })();
    files.set(url, f); f.catch(() => { files.delete(url); lib = null; });
    if (files.size > 5) files.delete(files.keys().next().value);
  }
  return f;
}
async function read(url, name, ranges) {
  const { m, src, r } = await file(url), v = await r.getChildByName(name); if (!v) throw new Error('falta ' + name);
  const a = await v.read({ type: m.OmDataType.FloatArray, ranges, ioSizeMerge: 6000n, prefetchConcurrency: 6 });
  src.parts.clear(); return a;
}

/* ---------- de la grilla del modelo a la del mapa ---------- */
const mercY = lat => Math.log(Math.tan(Math.PI / 4 + rad(lat) / 2)), Y0 = mercY(BOX.n), Y1 = mercY(BOX.s);
export const latAt = y => (2 * Math.atan(Math.exp(Y0 + (Y1 - Y0) * (y + .5) / H)) - Math.PI / 2) * 180 / Math.PI, lonAt = x => BOX.w + (BOX.e - BOX.w) * (x + .5) / W;
const plans = {};
// para cada píxel, los cuatro puntos del modelo que lo rodean y su peso
const plan = m => plans[m] ||= (m === 'dmi' ? planDmi : planEc)();
function planDmi() {
  const R = 6371229, p = rad(55.5), n = Math.sin(p), F = Math.cos(p) * Math.tan(Math.PI / 4 + p / 2) ** n / n, rho = la => R * F / Math.tan(Math.PI / 4 + rad(la) / 2) ** n, r0 = rho(55.5);
  const xy = (la, lo) => { const a = n * rad(lo + 8), h = rho(la); return [h * Math.sin(a), r0 - h * Math.cos(a)]; }, [ox, oy] = xy(39.670998, -25.421997);
  const px = new Float32Array(W * H), py = new Float32Array(W * H); let x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0;
  for (let y = 0, k = 0; y < H; y++) { const la = latAt(y); for (let x = 0; x < W; x++, k++) { const q = xy(la, lonAt(x)), a = px[k] = (q[0] - ox) / 2000, b = py[k] = (q[1] - oy) / 2000; if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; } }
  x0 = Math.floor(x0); y0 = Math.floor(y0); const w = Math.ceil(x1) + 1 - x0, h = Math.ceil(y1) + 1 - y0, i = new Int32Array(W * H * 4), q = new Float32Array(W * H * 4);
  for (let k = 0; k < W * H; k++) { const a = Math.floor(px[k]), b = Math.floor(py[k]), u = px[k] - a, v = py[k] - b, j = (b - y0) * w + a - x0; i.set([j, j + 1, j + w, j + w + 1], k * 4); q.set([(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v], k * 4); }
  return { i, q, ranges: [{ start: y0, end: y0 + h }, { start: x0, end: x0 + w }] };
}
function planEc() { // grilla gaussiana octaédrica: 2560 filas; la fila r, desde el polo, tiene 20 + 4r puntos
  const row = la => ((90 - la) / 180 * (4 * 2560 + 2) - 3) / 4, at = r => 2 * r * r + 18 * r;
  const a = Math.floor(row(BOX.n)) - 1, b = Math.ceil(row(BOX.s)) + 2, i = new Int32Array(W * H * 4), q = new Float32Array(W * H * 4);
  for (let y = 0, k = 0; y < H; y++) { const f = row(latAt(y)), r = Math.floor(f), v = f - r; for (let x = 0; x < W; x++, k++) [[r, 1 - v], [r + 1, v]].forEach(([s, g], z) => { const n = 20 + 4 * s, c = (lonAt(x) + 360) / 360 * n, d = Math.floor(c), u = c - d, o = at(s) - at(a); i[k * 4 + z * 2] = o + d % n; i[k * 4 + z * 2 + 1] = o + (d + 1) % n; q[k * 4 + z * 2] = g * (1 - u); q[k * 4 + z * 2 + 1] = g * u; }); }
  return { i, q, ranges: [{ start: 0, end: 1 }, { start: at(a), end: at(b) }] };
}
const warp = ({ i, q }, a, k = 100) => { const o = new Int16Array(W * H); for (let p = 0, j = 0; p < o.length; p++, j += 4) o[p] = Math.round(k * (a[i[j]] * q[j] + a[i[j + 1]] * q[j + 1] + a[i[j + 2]] * q[j + 2] + a[i[j + 3]] * q[j + 3])); return o; };

/* ---------- un mapa: una variable a una hora ---------- */
// capas de cada modo, en centésimos: viento [u, v], ráfagas [ráfaga, u, v], lluvia [total, nieve], temperatura [t], nubes [c]
async function build(mode, { r, t, gap }) {
  const P = plan(r.m), url = `${r.base}${stamp(t)}.om`, get = n => read(url, n, P.ranges);
  const wind = async () => {
    if (r.m === 'ec') { const u = await get('wind_u_component_10m'), v = await get('wind_v_component_10m'); return [warp(P, u), warp(P, v)]; }
    const f = await get('wind_speed_10m'), d = await get('wind_direction_10m'), u = new Float32Array(f.length), v = new Float32Array(f.length);
    for (let k = 0; k < f.length; k++) { const a = rad(d[k]); u[k] = -f[k] * Math.sin(a); v[k] = -f[k] * Math.cos(a); }
    return [warp(P, u), warp(P, v)];
  };
  if (mode === 'wind') return wind();
  if (mode === 'gust') { const g = warp(P, await get('wind_gusts_10m')); return [g, ...await wind()]; }
  if (mode === 'rain') { const a = await get('precipitation'), s = await get('snowfall_water_equivalent'); return [warp(P, a, 100 / gap), warp(P, s, 100 / gap)]; }
  return [warp(P, await get(mode === 'temp' ? 'temperature_2m' : 'cloud_cover'))];
}
const mem = new Map(), BOXC = 'isl-grid-v1', key = (mode, t) => new URL(`grid/${mode}/${t}`, location.href).href;
// lo ya visto queda en el teléfono: abre al instante y sirve sin señal
async function kept(mode, t) {
  try { const r = await (await caches.open(BOXC)).match(key(mode, t)); if (!r) return null; const b = await r.arrayBuffer(), n = W * H * 2; return { mode, t, m: r.headers.get('x-m'), ref: +r.headers.get('x-ref'), a: Array.from({ length: b.byteLength / n }, (_, i) => new Int16Array(b, i * n, W * H)) }; } catch { return null; }
}
async function keep(f) { try { await (await caches.open(BOXC)).put(key(f.mode, f.t), new Response(new Blob(f.a), { headers: { 'x-m': f.m, 'x-ref': String(f.ref) } })); } catch {} }
export async function tidy() { try { const c = await caches.open(BOXC); for (const r of await c.keys()) if (+r.url.split('/').pop() < Date.now() - 2 * HOUR) c.delete(r); } catch {} }
export function frame(mode, when) {
  const s = slot(when); if (!s) return kept(mode, when).then(f => { if (f) return f; throw new Error('sin datos'); });
  const k = [mode, s.r.m, s.r.ref, s.t].join(); let p = mem.get(k);
  if (p) { mem.delete(k); mem.set(k, p); return p; }
  p = (async () => {
    const old = await kept(mode, s.t); if (old && old.m === s.r.m && old.ref === s.r.ref) return old;
    try { const f = { mode, t: s.t, m: s.r.m, ref: s.r.ref, a: await build(mode, s) }; keep(f); return f; } catch (e) { if (old) return old; throw e; }
  })();
  mem.set(k, p); p.catch(() => mem.delete(k)); if (mem.size > 30) mem.delete(mem.keys().next().value);
  return p;
}
// valores en un punto, en unidades reales, o null fuera del mapa
export function valueAt(f, p) {
  const x = (p.lon - BOX.w) / (BOX.e - BOX.w) * W - .5, y = (mercY(p.lat) - Y0) / (Y1 - Y0) * H - .5, a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b;
  if (a < 0 || b < 0 || a >= W - 1 || b >= H - 1) return null;
  const k = b * W + a; return f.a.map(l => (l[k] * (1 - u) * (1 - v) + l[k + 1] * u * (1 - v) + l[k + W] * (1 - u) * v + l[k + W + 1] * u * v) / 100);
}
