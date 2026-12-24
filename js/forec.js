// Lee el XML del pronóstico por estación de Veður y lo compacta. Lo usan la app y scripts/fetch-forecast.mjs.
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

// `stations`: lista con i (número), n (nombre), y, x, e (altura). Las horas y los textos repetidos se guardan una sola vez.
export function pack(all, stations) {
  const by = new Map(stations.map(s => [s.i, s])), words = [], hours = [], idx = (list, v, k = v) => { let i = list.findIndex(x => (Array.isArray(x) ? x.join() : x) === k); if (i < 0) i = list.push(v) - 1; return i; };
  const st = all.filter(s => by.has(s.id)).map(s => { const o = by.get(s.id); return { i: s.id, n: o.n, y: o.y, x: o.x, e: o.e, a: s.a, h: idx(hours, s.h, s.h.join()), f: s.f, d: s.d, t: s.t, w: s.w.map(w => idx(words, w)), r: s.r, c: s.n }; });
  return { t: new Date().toISOString(), words, hours, st };
}
