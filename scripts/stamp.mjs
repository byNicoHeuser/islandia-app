// Al publicar: escribe en sw.js la huella de cada archivo de la app y, a partir de ellas, la versión.
// Así el teléfono baja solo lo que cambió, y una publicación sin cambios en la app (las hay todos los días, por los datos) no reinstala nada.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const dir = process.argv[2], sha = b => createHash('sha256').update(b).digest('hex').slice(0, 16); // igual que en sw.js
const sw = readFileSync(dir + '/sw.js', 'utf8'), list = [...sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]).filter(f => f !== './');
const hash = Object.fromEntries(list.map(f => [f, sha(readFileSync(`${dir}/${f}`))])), v = 'isl-' + sha(sw + JSON.stringify(hash)).slice(0, 10), mark = "const V = 'isl-dev', HASH = {};";
if (!hash['index.html'] || !sw.includes(mark)) throw new Error('sw.js cambió: revisar scripts/stamp.mjs');
writeFileSync(dir + '/sw.js', sw.replace(mark, `const V = '${v}', HASH = ${JSON.stringify(hash)};`));
console.log('versión', v, list.length, 'archivos');
