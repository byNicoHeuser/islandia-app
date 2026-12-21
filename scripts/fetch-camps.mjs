// Copia el estado abierto/cerrado (OPIÐ / LOKAÐ) del listado público de Parka a data/campings.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// En el listado, la etiqueta de cada camping viene antes del título con su link.
export function parse(html) {
  const s = {}, re = /\b(OPIÐ|LOKAÐ)(?![\p{L}])|<h[1-6][^>]*>\s*<a[^>]+href="(?:https:\/\/parka\.is)?\/(?:camping\/)?([a-z0-9-]+)\/?"/giu;
  const text = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/&ETH;|&#208;|&#xD0;/gi, 'Ð');
  let tag = null;
  for (const m of text.matchAll(re)) {
    if (m[1]) tag = m[1].toUpperCase();
    else if (tag) { s[m[2]] = tag === 'OPIÐ' ? 'open' : 'closed'; tag = null; }
  }
  return s;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await fetch('https://parka.is/camping/', { headers: { 'user-agent': 'Mozilla/5.0 (compatible; road-trip-app)' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error('Parka respondió ' + r.status);
  const html = await r.text(), s = parse(html), n = Object.keys(s).length;
  console.log('campings', n, 'abiertos', Object.values(s).filter(x => x === 'open').length);
  if (n < 10) { // cambió la página: mejor no publicar nada que publicar algo mal leído
    const at = [...html.matchAll(/>\s*(OPIÐ|LOKAÐ|OPI&ETH;|LOKA&ETH;)\s*</gi)].map(m => m.index);
    console.log('largo', html.length, 'etiquetas', at.length); if (at.length) console.log(html.slice(at[0] - 1200, at[0] + 1800));
    throw new Error('No se pudo leer el listado de Parka');
  }
  mkdirSync('data', { recursive: true });
  writeFileSync('data/campings.json', JSON.stringify({ t: new Date().toISOString(), s }));
}
