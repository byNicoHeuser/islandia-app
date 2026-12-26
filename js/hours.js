// Horarios de OpenStreetMap ("Mo-Fr 09:00-18:00; Sa 10:00-14:00"): abierto o cerrado ahora, y el mismo horario en castellano.
// Entiende días y meses sueltos, en lista o en rango, varios tramos por día, `off` y cierres pasada la medianoche. Lo que no entiende da null.
const DAY = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], p2 = n => String(n).padStart(2, '0');
const TOKEN = new RegExp(`\\s*(?:(24/7)|(\\d{1,2}):(\\d{2})\\s*-\\s*(\\d{1,2}):(\\d{2})(?!\\+)|(${MON.join('|')})(?: (\\d{1,2})(?!\\d|:\\d))?|(${DAY.join('|')}|PH)|(off|closed)|(open)|([-,:]))`, 'y');
const memo = new Map();
function parse(text) {
  if (memo.has(text)) return memo.get(text);
  const rules = []; let ph = /easter|PH/.test(text), ok = true;
  for (const part of text.split(';').filter(x => x.trim() && !/easter/.test(x))) { // las reglas de Pascua solo valen para feriados sueltos
    let r = null, range = false, i = 0, last = null, first = true; TOKEN.lastIndex = 0;
    const open = dates => { r = { d: dates, w: [], t: [], add: !first }; first = false; rules.push(r); };
    while (part.slice(i).trim()) {
      TOKEN.lastIndex = i; const m = TOKEN.exec(part); if (!m) { ok = false; break; } i = TOKEN.lastIndex;
      const [, all, h1, m1, h2, m2, mon, md, day, off, , sep] = m, sel = mon || day;
      if (sep) { range = sep === '-' ? !!last || (ok = false) : false; continue; }
      if (!r || sel && (r.t.length || r.off)) open(mon || !r ? [] : r.d);
      if (mon) { const k = p2(MON.indexOf(mon) + 1), a = k + '-' + p2(md || 1), b = k + '-' + p2(md || 31); if (range && last === 'mon') r.d.at(-1)[1] = b; else r.d.push([a, b]); }
      else if (day === 'PH') { if (range) ok = false; r.ph = true; }
      else if (day) { const k = DAY.indexOf(day); if (range && last === 'day') for (let j = r.w.at(-1); j !== k;) r.w.push(j = (j + 1) % 7); else r.w.push(k); }
      else if (off) r.off = true;
      else if (all) r.t.push([0, 1440]);
      else if (h1) { const a = h1 * 60 + +m1, b = h2 * 60 + +m2; r.t.push([a, b <= a ? b + 1440 : b]); }
      last = mon ? 'mon' : day && day !== 'PH' ? 'day' : null; range = false;
    }
  }
  // una regla solo para feriados no cuenta para el resto de los días; una sin horas es "abierto todo el día"
  const use = rules.filter(r => !r.ph || r.w.length); for (const r of use) if (!r.t.length && !r.off) r.t.push([0, 1440]);
  const out = ok && use.length ? { rules: use, ph, off: rules.some(r => r.ph && r.off) } : null; memo.set(text, out); return out;
}
// tramos de un día, en minutos desde su medianoche. Una regla pisa a la anterior; separada con coma, o igual a otra, se suma
function spans(P, t) {
  const d = new Date(t), md = p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()), w = d.getUTCDay(), key = r => JSON.stringify([r.d, r.w]); let l = [], was = '';
  for (const r of P.rules) if ((!r.w.length || r.w.includes(w)) && (!r.d.length || r.d.some(([a, b]) => a <= b ? md >= a && md <= b : md >= a || md <= b))) { l = r.off ? [] : r.add || key(r) === was ? [...l, ...r.t] : r.t; was = key(r); }
  return l;
}
const D = 864e5, M = 6e4;
// { open, until } o { open: false, next }, en milisegundos. until: null si no cierra; next: null si no abre en toda la semana. null si no se entiende
export function state(text, now = Date.now()) {
  const P = text && parse(text); if (!P) return null;
  const d0 = Math.floor(now / D) * D, l = []; for (let k = -1; k < 8; k++) for (const [a, b] of spans(P, d0 + k * D)) l.push([d0 + k * D + a * M, d0 + k * D + b * M]);
  l.sort((a, b) => a[0] - b[0]); const cur = l.find(([a, b]) => a <= now && now < b); if (!cur) return { open: false, next: l.find(([a]) => a > now)?.[0] ?? null };
  let end = cur[1]; for (const [a, b] of l) if (a <= end && b > end) end = b;
  return { open: true, until: end >= d0 + 7 * D ? null : end };
}
const hm = t => { const d = new Date(t); return d.getUTCHours() + ':' + p2(d.getUTCMinutes()); }, LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
// feriados de fecha fija en Islandia: ese día el horario común no vale
const FIXED = ['01-01', '05-01', '06-17', '12-24', '12-25', '12-26', '12-31'];
// una línea para la lista: { c: color, t: texto, shut }
export function brief(text, now = Date.now()) {
  const s = state(text, now); if (!s) return { c: '', t: text || 'Sin horario cargado', shut: false };
  if (FIXED.includes(new Date(now).toISOString().slice(5, 10)) && !(s.open && s.until == null)) return parse(text).off ? { c: 'no', shut: true, t: 'Cerrado hoy, es feriado' } : { c: 'soon', shut: false, t: 'Hoy es feriado: confirmá el horario' };
  if (s.open) { const left = s.until && Math.ceil((s.until - now) / M); return s.until == null ? { c: 'on', t: 'Abierto las 24 horas' } : left <= 30 ? { c: 'soon', t: `Cierra en ${left} min` } : { c: 'on', t: `Abierto hasta las ${hm(s.until)}` }; }
  const k = s.next && Math.floor(s.next / D) - Math.floor(now / D); return { c: 'no', shut: true, t: s.next == null ? 'Cerrado en esta época' : `Cerrado, abre ${k === 0 ? 'a las' : k === 1 ? 'mañana' : `el ${LONG[new Date(s.next).getUTCDay()]}`} ${hm(s.next)}` };
}
// el horario completo en castellano, un renglón por regla. null si no se entiende
export function lines(text) {
  const P = text && parse(text); if (!P) return null; if (text.trim() === '24/7') return ['Abierto las 24 horas'];
  const h = m => { const x = m % 1440 || (m ? 1440 : 0), y = Math.floor(x / 60); return y + (x % 60 ? ':' + p2(x % 60) : ''); }, MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const list = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l.at(-1), date = x => { const [m, d] = x.split('-'); return `${+d} de ${MES[m - 1]}`; };
  const days = w => { if (!w.length || w.length > 6) return 'todos los días'; const g = []; for (const x of w) { const a = g.at(-1); if (a && (a.at(-1) + 1) % 7 === x) a.push(x); else g.push([x]); } const n = x => LONG[x] + (/o$/.test(LONG[x]) ? 's' : ''); return list(g.flatMap(a => a.length > 2 ? [`${n(a[0])} a ${n(a.at(-1))}`] : a.map(n))); };
  const out = P.rules.map(r => { const s = `${r.d.length ? list(r.d.map(([a, b]) => a === b ? date(a) : /-01$/.test(a) && /-31$/.test(b) ? a.slice(0, 2) === b.slice(0, 2) ? MES[a.slice(0, 2) - 1] : `${MES[a.slice(0, 2) - 1]} a ${MES[b.slice(0, 2) - 1]}` : `${date(a)} al ${date(b)}`)) + ', ' : ''}${days(r.w)}, ${r.off ? 'cerrado' : list(r.t.map(([a, b]) => a === 0 && b === 1440 ? 'las 24 horas' : `${h(a)} a ${h(b)}`))}`; return s[0].toUpperCase() + s.slice(1); });
  return P.ph ? [...out, 'En feriados puede cambiar'] : out;
}
