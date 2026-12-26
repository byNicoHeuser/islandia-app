// Todos los lugares con nombre de Islandia, guardados en el teléfono: assets/places.txt, que arma scripts/build-places.py (ahí está el formato).
// Son más de 200.000, así que no se hace un objeto por lugar: se busca en un solo texto y se leen nada más que los renglones que coinciden.
// Este archivo y la lista se cargan recién al abrir el buscador, para no demorar el arranque.
import { key, km, typos, wait } from './core.js';

const S = 63.1, N = 67.3, W = -25, E = -13, SIZE = { 4: [8836, 8836], 5: [62000, 117000] }; // igual que en scripts/build-places.py
const LEVEL = [0, .6, .9, 1.5]; // lo que resta que un nombre sea poco conocido: Gullfoss va antes que un paraje llamado Gull
let text = '', rows, keys = '', starts, ends = [], kinds = {}, job;
export let count = 0, towns = [];

// dónde empieza cada renglón
function lines(s, n) { const a = new Uint32Array(n + 1); for (let i = 1, p = 0; i < n; i++) a[i] = p = s.indexOf('\n', p) + 1; a[n] = s.length + 1; return a; }
function points(i) {
  const at = text.indexOf('\t', rows[i]), n = text.slice(rows[i], at), l = []; let p = at + 1;
  while (p < rows[i + 1] - 1) {
    const c = text[p++], size = c >= 'a' ? 4 : 5, [a, o] = SIZE[size]; let v = 0; for (let j = 0; j < size; j++) v = v * 94 + text.charCodeAt(p++) - 33;
    l.push({ n, k: kinds[c], lat: +(S + (Math.floor(v / o) + .5) / a * (N - S)).toFixed(5), lon: +(W + (v % o + .5) / o * (E - W)).toFixed(5) });
  }
  return l;
}
async function read() {
  const r = await fetch('assets/places.txt'); if (!r.ok) throw new Error('lista de lugares ' + r.status);
  const all = await r.text(), cut = all.indexOf('\n'), head = JSON.parse(all.slice(0, cut)), n = head.levels.reduce((a, b) => a + b), t = all.slice(cut + 1), k = [];
  // de a pedazos, para que se pueda seguir escribiendo mientras se prepara
  for (let a = 0; a < t.length;) { let b = t.indexOf('\n', a + 3e5); if (b < 0) b = t.length; k.push(key(t.slice(a, b).replace(/\t.*/g, ''))); a = b + 1; await wait(0); }
  text = t; rows = lines(t, n); kinds = head.kinds; keys = '\n' + k.join('\n') + '\n'; starts = lines(keys.slice(1, -1), n);
  let sum = 0; ends = head.levels.map(x => sum += x); count = head.n; towns = head.towns.map(([n, lat, lon]) => ({ n, lat, lon }));
}
// true cuando la lista está lista; false si no se pudo leer (la próxima vez se intenta de nuevo)
export const load = () => job ||= read().then(() => true, () => { job = null; return false; });

// renglón que contiene la posición p de `keys`
function lineAt(p) { let a = 0, b = starts.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (starts[m] < p) a = m; else b = m; } return a; }
// renglones que contienen `s`, cada uno una vez. Están ordenados por importancia: al cortar en `max` quedan los más conocidos
function* having(s, max) { for (let p = keys.indexOf(s), n = 0; p >= 0 && n < max; n++) { const i = lineAt(p + (s[0] === '\n' || s[0] === ' ' ? 2 : 1)); yield i; p = keys.indexOf(s, starts[i + 1]); } }
const level = i => LEVEL[ends.findIndex(e => i < e)];
function rank(got, me, max) {
  const l = []; for (const [i, s] of got) { const id = keys.slice(starts[i] + 1, starts[i + 1]); for (const x of points(i)) l.push({ x: { ...x, id }, s: s + level(i), d: km(me, x) }); }
  return l.sort((a, b) => a.s - b.s || a.d - b.d).slice(0, max);
}
// lugares cuyo nombre coincide con `w` (ya pasado por `key`), como { x, s, d }: s ordena, menos es mejor
export function find(w, me, max = 40) {
  const got = new Map(), look = (w, more) => ['\n' + w + '\n', '\n' + w, ' ' + w, w].forEach((s, fit) => { for (const i of having(s, 150)) if (!got.has(i)) got.set(i, fit + more); });
  look(w, 0); if (/\bp/.test(w)) look(w.replace(/\bp/g, 'th'), .1); // la þ de Þingvellir se suele escribir como p
  return rank(got, me, max);
}
// lo mismo con hasta `slack` letras cambiadas. Si hay pocos errores, alguna parte de lo escrito está bien: solo se comparan los nombres que la tienen
export function guess(w, me, slack, max = 10) {
  const got = new Map(), size = Math.ceil(w.length / (slack + 1));
  for (let a = 0; a < w.length; a += size) for (const i of having(w.slice(a, a + size), 3000)) if (!got.has(i)) got.set(i, typos(w, keys.slice(starts[i] + 1, starts[i + 1])));
  for (const [i, s] of got) if (s >= slack + 1) got.delete(i);
  return rank(got, me, max);
}
