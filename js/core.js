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

// Amanecer y atardecer (algoritmo NOAA simplificado), en horas UTC
export function sunTimes(dateISO, lat, lon) {
  const d = new Date(dateISO + 'T12:00:00Z');
  const n = Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5);
  const g = 2 * Math.PI / 365 * (n - 1);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const c = (Math.cos(rad(90.833)) / (Math.cos(rad(lat)) * Math.cos(dec))) - Math.tan(rad(lat)) * Math.tan(dec);
  if (c > 1 || c < -1) return null;
  const ha = Math.acos(c) * 180 / Math.PI;
  return { rise: (720 - 4 * (lon + ha) - eq) / 60, set: (720 - 4 * (lon - ha) - eq) / 60 };
}

/* ---------- avisos en pantalla ---------- */
export function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2800); }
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
