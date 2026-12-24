// Copia el pronóstico por estación de Veðurstofa Íslands a data/forecast.json.
// Servicio: https://www.vedur.is/media/vedurstofan/XMLthjonusta.pdf (type=forec). No trae ráfagas.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DEG = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const tag = (s, t) => { const m = s.match(new RegExp(`<${t}>([^<]*)</${t}>`)); return m ? m[1].trim() : ''; };
const num = v => v === '' || isNaN(+v.replace(',', '.')) ? null : +v.replace(',', '.');
const iso = v => v.replace(' ', 'T') + 'Z'; // Islandia usa UTC todo el año

// Devuelve por estación: hora de la corrida y columnas h (hora), f (viento medio m/s), d (grados), t (°C), w (texto), r (mm), n (nubes %)
export function parse(xml) {
  const out = [];
  for (const m of xml.matchAll(/<station\b([^>]*)>([\s\S]*?)<\/station>/g)) {
    const id = +(m[1].match(/\bid="(\d+)"/) || [])[1], rows = [...m[2].matchAll(/<forecast>([\s\S]*?)<\/forecast>/g)].map(x => x[1]);
    const s = { id, a: tag(m[2], 'atime'), h: [], f: [], d: [], t: [], w: [], r: [], n: [] };
    for (const r of rows) {
      const f = num(tag(r, 'F')), time = tag(r, 'ftime'); if (f == null || !time) continue;
      const d = DEG.indexOf(tag(r, 'D').toUpperCase());
      s.h.push(Date.parse(iso(time)) / 3600e3); s.f.push(f); s.d.push(d < 0 ? null : d * 22.5); s.t.push(num(tag(r, 'T'))); s.w.push(tag(r, 'W')); s.r.push(num(tag(r, 'R'))); s.n.push(num(tag(r, 'N')));
    }
    if (id && s.h.length) out.push(s);
  }
  return out;
}

async function get(u, type) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(u, { signal: AbortSignal.timeout(40000) }); if (r.ok) return await r[type](); console.log(u.slice(0, 90), r.status); } catch (e) { console.log(u.slice(0, 90), e.message, e.cause?.code || ''); }
    await new Promise(ok => setTimeout(ok, 3000));
  }
  return null;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync('data', { recursive: true });
  const LAST = 'https://bynicoheuser.github.io/islandia-app/data/forecast.json', all = [];
  let stations = await get('https://api.vedur.is/weather/stations?active=true', 'json');
  if (!stations?.length) { // la lista de estaciones y el pronóstico son servicios distintos: si se cae la lista, sirve la de la última copia
    stations = ((await get(LAST, 'json'))?.st || []).map(s => ({ station: s.i, name: s.n, lat: s.y, lon: s.x, ele: s.e }));
    console.log('lista de estaciones de la última copia:', stations.length);
  }
  for (let i = 0; i < stations.length; i += 50) { // de a 50 y de a uno por vez, para no cargar el servicio
    const ids = stations.slice(i, i + 50).map(s => s.station).join(';');
    all.push(...parse(await get(`https://xmlweather.vedur.is/?op_w=xml&type=forec&lang=en&view=xml&ids=${ids}&params=F;D;T;W;R;N`, 'text') || ''));
  }
  const by = new Map(stations.map(s => [s.station, s])), words = [], hours = [], idx = (list, v, k = v) => { let i = list.findIndex(x => (Array.isArray(x) ? x.join() : x) === k); if (i < 0) i = list.push(v) - 1; return i; };
  const st = all.filter(s => by.has(s.id)).map(s => { const o = by.get(s.id); return { i: s.id, n: o.name, y: +(+o.lat).toFixed(4), x: +(+o.lon).toFixed(4), e: Math.round(o.ele), a: s.a, h: idx(hours, s.h, s.h.join()), f: s.f, d: s.d, t: s.t, w: s.w.map(w => idx(words, w)), r: s.r, c: s.n }; });
  if (st.length >= 30) {
    const js = JSON.stringify({ t: new Date().toISOString(), words, hours, st });
    writeFileSync('data/forecast.json', js);
    console.log('pronóstico', st.length, 'de', stations.length, 'estaciones, bytes', js.length, 'series de horas', hours.map(h => h.length), 'corridas', [...new Set(st.map(s => s.a))], words);
    for (const s of st.slice(0, 2)) console.log(s.n, s.i, 'desde', new Date(hours[s.h][0] * 3600e3).toISOString(), JSON.stringify({ f: s.f.slice(0, 8), d: s.d.slice(0, 8), t: s.t.slice(0, 8), r: s.r.slice(0, 8), c: s.c.slice(0, 8) }));
  } else { // si Veður no responde, se vuelve a publicar la última copia con su fecha original
    console.log('Veður no respondió bien:', st.length, 'estaciones');
    const old = await get(LAST, 'text');
    if (old) writeFileSync('data/forecast.json', old);
    process.exitCode = 1;
  }
}
