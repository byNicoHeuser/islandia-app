// Copia el estado abierto/cerrado (OPIÐ / LOKAÐ) del listado público de Parka a data/campings.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Cada tarjeta empieza con la etiqueta de estado; el primer link que sigue es el del camping.
export function parse(html) {
  const s = {}, parts = html.split(/class="badge[^"]*"[^>]*>\s*(OPIÐ|LOKAÐ)\s*</u);
  for (let i = 1; i < parts.length; i += 2) {
    const m = parts[i + 1].match(/href="(?:https?:\/\/(?:www\.)?parka\.is)?\/?(?:camping\/)?([a-z0-9-]+)\/?"/i);
    if (m && m[1] !== 'privacy-policy') s[m[1].toLowerCase()] = parts[i] === 'OPIÐ' ? 'open' : 'closed';
  }
  return s;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await fetch('https://parka.is/camping/', { headers: { 'user-agent': 'Mozilla/5.0 (compatible; road-trip-app)' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error('Parka respondió ' + r.status);
  const html = await r.text(), s = parse(html), n = Object.keys(s).length;
  console.log('campings', n, 'abiertos', Object.values(s).filter(x => x === 'open').length);
  if (n < 10) { // cambió la página: mejor no publicar nada que publicar algo mal leído
    const cards = html.split(/>\s*(?:OPIÐ|LOKAÐ)\s*</u);
    console.log('largo', html.length, 'tarjetas', cards.length - 1, 'links', (cards[1] || '').match(/(?:href|onclick)="[^"]{0,120}"/gi));
    throw new Error('No se pudo leer el listado de Parka');
  }
  mkdirSync('data', { recursive: true });
  writeFileSync('data/campings.json', JSON.stringify({ t: new Date().toISOString(), s }));
}
