// Al publicar: escribe en sw.js la huella de cada archivo de la app y, a partir de ellas, la versión.
// Así el teléfono baja solo lo que cambió, y una publicación sin cambios en la app (las hay todos los días, por los datos) no reinstala nada.
// También agrega la huella a la dirección de los scripts y del estilo en index.html. Safari reusa los scripts que tiene en memoria aunque la página
// sea nueva, incluso con el service worker andando: con otra dirección no puede juntar los de una versión con la página de otra.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const dir = process.argv[2], sha = b => createHash('sha256').update(b).digest('hex').slice(0, 16); // igual que en sw.js
const sw = readFileSync(dir + '/sw.js', 'utf8'), list = [...sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]).filter(f => f !== './');
const hash = Object.fromEntries(list.map(f => [f, sha(readFileSync(`${dir}/${f}`))])), tagged = list.filter(f => /^(js\/|data\.js$|style\.css$)/.test(f)); // los mismos que en sw.js
let page = readFileSync(dir + '/index.html', 'utf8');
for (const f of tagged) { const was = page; page = page.replaceAll(`="${f}"`, `="${f}?${hash[f]}"`); if (page === was) throw new Error(`falta ${f} en index.html`); }
// los `import` entre archivos dicen solo el nombre: este mapa les da la dirección con huella. Tiene que ir antes del primer módulo
const map = JSON.stringify({ imports: Object.fromEntries(tagged.filter(f => f.startsWith('js/')).map(f => ['./' + f, `./${f}?${hash[f]}`])) });
page = page.replace('<link rel="modulepreload"', `<script type="importmap">${map}</script>\n$&`); writeFileSync(dir + '/index.html', page); hash['index.html'] = sha(page);
const v = 'isl-' + sha(sw + JSON.stringify(hash)).slice(0, 10), mark = "const V = 'isl-dev', HASH = {};";
if (!page.includes('importmap') || !sw.includes(mark)) throw new Error('sw.js cambió: revisar scripts/stamp.mjs');
writeFileSync(dir + '/sw.js', sw.replace(mark, `const V = '${v}', HASH = ${JSON.stringify(hash)};`));
console.log('versión', v, list.length, 'archivos');
