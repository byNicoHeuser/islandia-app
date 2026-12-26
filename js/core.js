// Utilidades, almacenamiento y pedidos de datos con respaldo local.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Versión de prueba: abierta fuera del sitio publicado (y de una compu de desarrollo). Usa los datos ya publicados
// y olvida todo al cerrar la pestaña, porque ese dominio se comparte con páginas ajenas.
export const TRIAL = !/(^|\.)github\.io$|^localhost$/.test(location.hostname);
export const DATA = TRIAL ? 'https://bynicoheuser.github.io/islandia-app/data/' : 'data/';
// Dirección del relevo de rutas en Cloudflare (relay/worker.js), sin barra final. Vacía: se usa solo la copia de GitHub.
export const RELAY = 'https://islandia-app.nicoheuser16.workers.dev';
const box = TRIAL ? sessionStorage : localStorage;
export const store = {
  get(k, d) { try { const v = box.getItem('isl.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { box.setItem('isl.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { box.removeItem('isl.' + k); } catch {} }
};

const bus = new EventTarget();
export const on = (n, f) => bus.addEventListener(n, e => f(e.detail));
export const emit = (n, d) => bus.dispatchEvent(new CustomEvent(n, { detail: d }));

/* ---------- geografía ---------- */
export const rad = d => d * Math.PI / 180;
export function km(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export const inIceland = p => !!p && p.lat > 62.8 && p.lat < 67.3 && p.lon > -25.5 && p.lon < -12.5;
export const navUrl = (s, mode = 'driving') => `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}&travelmode=${mode}`;
export const appleUrl = s => `https://maps.apple.com/?daddr=${s.lat},${s.lon}&dirflg=d`;

/* ---------- formato ---------- */
export const pad2 = n => String(n).padStart(2, '0');
export const fmtKm = d => d < 1 ? Math.round(d * 1000) + ' m' : (d < 10 ? d.toFixed(1).replace('.', ',') : Math.round(d)) + ' km';
export const fmtDur = h => { const m = Math.round(h * 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + pad2(m % 60) : ''); };
export const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
export const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
// Islandia usa UTC todo el año: todas las horas de la app son hora islandesa.
export const isoDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
export const hUTC = t => { const d = new Date(t); return pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()); };
export const dayLabel = t => { const d = isoDay(t); return d === isoDay() ? 'hoy' : d === isoDay(Date.now() + 864e5) ? 'mañana' : DIAS[new Date(t).getUTCDay()] + ' ' + new Date(t).getUTCDate(); };
export const hm = h => { const m = Math.round(h * 60); return pad2(Math.floor(m / 60) % 24) + ':' + pad2(m % 60); };
export function ago(t) { const m = Math.round((Date.now() - t) / 6e4); return m < 2 ? 'recién' : m < 60 ? `hace ${m} min` : m < 48 * 60 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`; }

/* ---------- nombres ---------- */
// para comparar nombres: sin acentos ni signos, y con las letras dobles como una (Seljalandsfoss, Hella). También sirve para muchos, uno por renglón
export const key = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ð/g, 'd').replace(/þ/g, 'th').replace(/æ/g, 'ae').replace(/[^a-z0-9\n]+/g, ' ').replace(/ ?\n ?/g, '\n').trim().replace(/([a-z])\1+/g, '$1');
// cuántas letras hay que cambiar para que lo escrito sea el comienzo de alguna palabra del nombre
export function typos(w, id) {
  let best = 9; for (let s = 0; s >= 0; s = id.indexOf(' ', s) + 1 || -1) {
    const t = id.slice(s, s + w.length + 2); let row = Array.from({ length: t.length + 1 }, (_, j) => j);
    for (let i = 1; i <= w.length; i++) { const p = row; row = [i]; for (let j = 1; j <= t.length; j++) row[j] = Math.min(p[j] + 1, row[j - 1] + 1, p[j - 1] + (w[i - 1] === t[j - 1] ? 0 : 1)); }
    best = Math.min(best, Math.min(...row) + (s ? .5 : 0)); // a igualdad, primero los que empiezan así
  } return best;
}

/* ---------- viento ---------- */
// los datos vienen siempre en m/s; acá se elige cómo mostrarlos
let kmh = store.get('unit', 'kmh') !== 'ms';
export const unit = () => kmh ? 'kmh' : 'ms';
export const setUnit = u => { kmh = u !== 'ms'; store.set('unit', u); };
export const U = () => kmh ? 'km/h' : 'm/s';
export const spd = v => Math.round(kmh ? v * 3.6 : v);
export const windLvl = g => g == null ? 0 : g < 13 ? 0 : g < 20 ? 1 : g < 25 ? 2 : 3;
// viento medio previsto: con el mismo nivel de peligro, el medio es más bajo que la ráfaga
export const meanLvl = f => f == null ? 0 : f < 10 ? 0 : f < 15 ? 1 : f < 20 ? 2 : 3;
export const WIND_TXT = ['Viento tranquilo', 'Viento fuerte: agarrá las puertas al abrir', 'Viento muy fuerte: evitá zonas expuestas', 'Viento peligroso: no salgas a la ruta'];
const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
export const dirTxt = d => d == null || isNaN(d) ? '' : DIRS[Math.round(d / 22.5) % 16];

/* ---------- sol y luna ---------- */
// posición del sol (Astronomical Almanac, 0,01 grados): declinación en radianes y ecuación del tiempo en grados
function sunAt(t) {
  const n = t / 864e5 - 10957.5, g = rad(357.528 + .9856003 * n), L = 280.46 + .9856474 * n, l = rad(L + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)), e = rad(23.439 - 4e-7 * n);
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) * 180 / Math.PI;
  return { dec: Math.asin(Math.sin(e) * Math.sin(l)), eq: ((L - ra) % 360 + 540) % 360 - 180 };
}
const altitude = (lat, dec, h) => Math.asin(Math.sin(rad(lat)) * Math.sin(dec) + Math.cos(rad(lat)) * Math.cos(dec) * Math.cos(h)) * 180 / Math.PI;
// altura del sol en grados. Devuelve una función por punto, para no repetir la cuenta en cada píxel de un mapa
export function sunAlt(t) { const { dec, eq } = sunAt(t), h = (t % 864e5) / 36e5 * 15 - 180 + eq; return (lat, lon) => altitude(lat, dec, rad(h + lon)); }
// amanecer y atardecer en horas UTC, o null si ese día no sale o no se pone
export function sunTimes(dateISO, lat, lon) {
  const t0 = Date.parse(dateISO + 'T00:00:00Z');
  const at = side => { let h = 12 - lon / 15; for (let i = 0; i < 3; i++) { const { dec, eq } = sunAt(t0 + h * 36e5), c = (Math.cos(rad(90.833)) - Math.sin(rad(lat)) * Math.sin(dec)) / (Math.cos(rad(lat)) * Math.cos(dec)); if (c > 1 || c < -1) return null; h = 12 + (-lon - eq + side * Math.acos(c) * 180 / Math.PI) / 15; } return h; };
  const rise = at(-1), set = at(1); return rise == null || set == null ? null : { rise, set };
}
// luna (Meeus abreviado): altura con error de 1,6 grados y parte iluminada con menos de 1 punto
export function moonAt(t, lat, lon) {
  const d = t / 864e5 - 10957.5, s = x => Math.sin(rad(x)), c = x => Math.cos(rad(x)), L = 218.316 + 13.176396 * d, M = 134.963 + 13.064993 * d, F = 93.272 + 13.22935 * d, D = 297.85 + 12.190749 * d, S = 357.528 + .9856003 * d;
  const l = rad(L + 6.289 * s(M) - 1.274 * s(M - 2 * D) + .658 * s(2 * D) - .186 * s(S)), b = rad(5.128 * s(F)), e = rad(23.439);
  const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
  const i = 180 - D - 6.289 * s(M) + 2.1 * s(S) - 1.274 * s(2 * D - M) - .658 * s(2 * D);
  return { alt: altitude(lat, dec, rad(280.16 + 360.9856235 * d + lon) - ra), lit: Math.round((1 + c(i)) / 2 * 100) };
}

/* ---------- avisos en pantalla ---------- */
// con `undo`, el aviso trae un botón para volver atrás y dura más
export function toast(msg, undo) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t);
  if (undo) { const b = document.createElement('button'); b.textContent = 'Deshacer'; b.onclick = () => { t.hidden = true; undo(); }; t.append(b); }
  toast.t = setTimeout(() => t.hidden = true, undo ? 6000 : 2800);
}
export async function copy(txt, okMsg) { try { await navigator.clipboard.writeText(txt); toast(okMsg); return true; } catch { toast('No se pudo copiar'); return false; } }

/* ---------- pedidos ---------- */
export const sources = {};
export const wait = ms => new Promise(ok => setTimeout(ok, ms));
export const soon = (p, ms) => Promise.race([p, wait(ms)]); // undefined si no llegó a tiempo
// Hay redes donde api.vedur.is no se encuentra (visto en dic 2026): ahí se pide lo mismo por el relevo. Descubrirlo puede llevar de milésimas
// a decenas de segundos, así que se recuerda entre visitas. Una memoria equivocada no deja a nadie sin datos: si el camino elegido falla
// o no contesta en 4 segundos se prueba el otro, y en cada arranque (y cada 10 minutos) se tantea de nuevo el directo sin frenar nada.
const VEDUR = 'https://api.vedur.is/';
let detour = Date.now() - store.get('detour', 0) < 7 * 864e5, probed = 0;
const setDetour = on => { if (on === detour) return; detour = on; if (on) store.set('detour', probed = Date.now()); else store.del('detour'); };
function probe() {
  if (Date.now() - probed < 10 * 6e4) return; probed = Date.now();
  fetch(VEDUR + 'cap/v1/capbroker/active/category/Met', { signal: AbortSignal.timeout(10000) }).then(r => { if (r.ok) setDetour(false); }, () => {});
}
export async function get(url, opt) {
  if (!RELAY || !url.startsWith(VEDUR)) return fetch(url, opt);
  const alt = RELAY + '/vedur/' + url.slice(VEDUR.length), direct = () => fetch(url, opt);
  const relay = async () => { const r = await fetch(alt, opt); if (r.status < 500) return r; await wait(1000); return fetch(alt, opt); }; // Veður a veces falla una vez suelta
  const was = detour, one = (was ? relay : direct)(); let r;
  if (was) probe();
  try { r = await soon(one, 4000); } catch (e) { if (!(e instanceof TypeError) || navigator.onLine === false) throw e; } // solo si no se pudo conectar vale la pena probar el otro
  if (r && (r.ok || !was)) return r;
  const two = (was ? direct : relay)(), good = (p, on) => p.then(x => { if (!x.ok) throw 0; setDetour(on); return x; });
  try { return await Promise.any([good(one, was), good(two, !was)]); } catch { return r || two; }
}
export async function getData(name, url, { timeout = 15000, cacheKey, maxAge = 0, valid = d => !!d, init } = {}) {
  const c = cacheKey ? store.get(cacheKey) : null;
  if (c && maxAge && Date.now() - c.t < maxAge) { sources[name] = { ok: true, t: c.t }; return { d: c.d, t: c.t, stale: false }; }
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await get(url, { signal: ctl.signal, ...init });
    if (!r.ok) throw new Error('error ' + r.status);
    const d = r.status === 204 ? [] : await r.json(); // Veður contesta 204 cuando no hay alertas
    if (!valid(d)) throw new Error('respuesta vacía');
    const t = Date.now();
    if (cacheKey) store.set(cacheKey, { t, d });
    sources[name] = { ok: true, t }; emit('sources');
    return { d, t, stale: false };
  } catch (e) {
    sources[name] = { ok: false, t: Date.now(), msg: e.name === 'AbortError' ? 'tardó demasiado' : navigator.onLine === false ? 'sin conexión' : /429/.test(e.message) ? 'muchos pedidos juntos' : e instanceof TypeError ? 'no respondió' : e.message, last: c ? c.t : null };
    emit('sources');
    return c ? { d: c.d, t: c.t, stale: true } : null;
  } finally { clearTimeout(to); }
}
