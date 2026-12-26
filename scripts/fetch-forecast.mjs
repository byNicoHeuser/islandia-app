// Copia el pronóstico por estación de Veðurstofa Íslands a data/forecast.json.
// Servicio: https://www.vedur.is/media/vedurstofan/XMLthjonusta.pdf (type=forec). No trae ráfagas.
import { mkdirSync, writeFileSync } from 'node:fs';
import { parse, pack } from '../js/forec.js';

// Lugares que Veður pronostica con un número que no está en su lista de estaciones activas. Si alguno no responde, no entra en la copia
const EXTRA = [[571, 'Egilsstaðir', 65.2833, -14.4025, 23], [798, 'Vík í Mýrdal', 63.4202, -19.0098, 15], [772, 'Kirkjubæjarklaustur', 63.7895, -18.0543, 30], [705, 'Höfn í Hornafirði', 64.251, -15.2134, 4], [252, 'Bolungarvík', 66.161, -23.2532, 18], [815, 'Stórhöfði', 63.3997, -20.2883, 118]]
  .map(([station, name, lat, lon, ele]) => ({ station, name, lat, lon, ele }));

async function get(u, type) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(u, { signal: AbortSignal.timeout(40000) }); if (r.ok) return await r[type](); console.log(u.slice(0, 90), r.status); } catch (e) { console.log(u.slice(0, 90), e.message, e.cause?.code || ''); }
    await new Promise(ok => setTimeout(ok, 3000));
  }
  return null;
}

{
  mkdirSync('data', { recursive: true });
  const LAST = 'https://bynicoheuser.github.io/islandia-app/data/forecast.json', all = [];
  let stations = await get('https://api.vedur.is/weather/stations?active=true', 'json');
  if (!stations?.length) { // la lista de estaciones y el pronóstico son servicios distintos: si se cae la lista, sirve la de la última copia
    stations = ((await get(LAST, 'json'))?.st || []).map(s => ({ station: s.i, name: s.n, lat: s.y, lon: s.x, ele: s.e }));
    console.log('lista de estaciones de la última copia:', stations.length);
  }
  stations.push(...EXTRA.filter(e => !stations.some(s => s.station === e.station)));
  for (let i = 0; i < stations.length; i += 50) { // de a 50 y de a uno por vez, para no cargar el servicio
    const ids = stations.slice(i, i + 50).map(s => s.station).join(';');
    all.push(...parse(await get(`https://xmlweather.vedur.is/?op_w=xml&type=forec&lang=en&view=xml&ids=${ids}&params=F;D;T;W;R;N`, 'text') || ''));
  }
  const out = pack(all, stations.map(s => ({ i: s.station, n: s.name, y: +(+s.lat).toFixed(4), x: +(+s.lon).toFixed(4), e: Math.round(s.ele) }))), { st, hours, words } = out;
  if (st.length >= 30) {
    const js = JSON.stringify(out);
    writeFileSync('data/forecast.json', js);
    console.log('pronóstico', st.length, 'de', stations.length, 'estaciones, bytes', js.length, 'series de horas', hours.map(h => h.length), 'corridas', [...new Set(st.map(s => s.a))], words);
    console.log('fuera de la lista:', EXTRA.map(e => `${e.name} ${st.some(s => s.i === e.station) ? 'sí' : 'no'}`).join(', '));
    for (const s of st.slice(0, 2)) console.log(s.n, s.i, 'desde', new Date(hours[s.h][0] * 3600e3).toISOString(), JSON.stringify({ f: s.f.slice(0, 8), d: s.d.slice(0, 8), t: s.t.slice(0, 8), r: s.r.slice(0, 8), c: s.c.slice(0, 8) }));
  } else { // si Veður no responde, se vuelve a publicar la última copia con su fecha original
    console.log('Veður no respondió bien:', st.length, 'estaciones');
    const old = await get(LAST, 'text');
    if (old) writeFileSync('data/forecast.json', old);
    process.exitCode = 1;
  }
}
