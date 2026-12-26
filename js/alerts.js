// Alertas de clima de Veður: si te tocan, cuándo rigen y dónde. La lista, la línea del mapa y las marcas de la tabla salen de acá.
import { $, esc, on, isoDay, dayLabel, hUTC, pad2, ago } from './core.js';
import { live, loadVedur, inPoly, alertAt, ALERT } from './feeds.js';
import * as M from './map.js';
import { here, view, act, open, render, current } from './ui.js';
import { trip, dayIndex } from './trip.js';
import { timeNow, setTime } from './wx.js';

const DAY = 864e5, COLOR = ['', '#ffcf1f', '#e0671c', '#d3172f'], all = () => live.warnings || [], inside = (p, a) => a.poly.length > 2 && inPoly(p, a.poly), end = a => a.to || Infinity, key = a => [a.title, a.area, a.from].join('|');
export const AREAS = ['alerts', 'alerts-case', 'alerts-line', 'alerts-off-case', 'alerts-off']; // capas del mapa
const worst = l => l.reduce((a, b) => b.color > a.color ? b : a);
// las que rigen en un lugar a cierta hora; sin hora, las que siguen vigentes o están por empezar
export const alertsAt = (p, t) => all().filter(a => inside(p, a) && (t == null || alertAt(a, t)));
export const alertColor = (p, t) => { const l = alertsAt(p, t); return l.length ? COLOR[worst(l).color] : ''; };
export const dayMark = (p, day) => { const t = Date.parse(day + 'T00:00:00Z'), l = alertsAt(p).filter(a => a.from < t + DAY && end(a) > Math.max(t, Date.now())); return l.length ? worst(l) : null; };

/* ---------- ¿nos toca? ---------- */
// paradas del viaje que quedan adentro los días en que rige
function stopsIn(a) {
  const T = trip(), d0 = T.start ? Date.parse(T.start + 'T00:00:00Z') : Date.parse(isoDay()) - dayIndex() * DAY;
  return T.days.flatMap((d, i) => { const t = d0 + i * DAY; return t < end(a) && t + DAY > Math.max(a.from, Date.now()) ? d.stops.filter(s => !s.via && inside(s, a)) : []; });
}
const ZONES = { 'south': 'Sur', 'southeast': 'Sudeste', 'south east': 'Sudeste', 'southwest': 'Sudoeste', 'west': 'Oeste', 'east': 'Este', 'east at glettingi': 'Este, Glettingur', 'eastfjords': 'Fiordos del Este', 'east fjords': 'Fiordos del Este', 'westfjords': 'Fiordos del Oeste', 'northwest': 'Noroeste', 'north west': 'Noroeste', 'strandir and northwest': 'Strandir y Noroeste', 'strandir and north west': 'Strandir y Noroeste', 'north': 'Norte', 'northeast': 'Nordeste', 'north east': 'Nordeste', 'central highlands': 'Tierras Altas', 'highlands': 'Tierras Altas', 'faxafloi': 'Faxaflói', 'faxaflói': 'Faxaflói', 'faxa bay': 'Faxaflói', 'breidafjordur': 'Breiðafjörður', 'capital area': 'Zona de Reykjavík', 'capital region': 'Zona de Reykjavík', 'greater reykjavik area': 'Zona de Reykjavík' };
const zone = s => ZONES[String(s).toLowerCase().replace(/^the /, '').replace(/\biceland\b/g, '').replace(/\s+/g, ' ').trim()] || s;
// orden: primero donde estás, después las paradas y al final el resto; en cada grupo, la más grave
export function ranked() {
  const h = here();
  return all().map(a => { const me = !!h && inside(h, a), stops = stopsIn(a); return { a, me, stops, k: me ? 0 : stops.length ? 1 : 2 }; }).sort((x, y) => x.k - y.k || y.a.color - x.a.color || x.a.from - y.a.from);
}
const hour = t => { const d = new Date(t), m = d.getUTCMinutes(); return d.getUTCHours() + (m ? ':' + pad2(m) : ''); };
const when = a => { if (a.unread) return 'Veður avisa que existe, pero no llegaron la zona ni la hora: mirala en su página'; const f = a.from > Date.now(), same = isoDay(a.from) === isoDay(a.to); return !a.to ? f ? `desde ${dayLabel(a.from)} a las ${hour(a.from)}` : 'rige ahora' : !f ? `rige hasta ${dayLabel(a.to)} a las ${hour(a.to)}` : same ? `${dayLabel(a.from)} de ${hour(a.from)} a ${hour(a.to)}` : `de ${dayLabel(a.from)} a las ${hour(a.from)} a ${dayLabel(a.to)} a las ${hour(a.to)}`; };
const say = a => a.unread ? 'Alerta sin detalle' : `Alerta ${ALERT[a.color]} de ${a.title.toLowerCase()}`;
const names = l => [...new Set(l.map(s => s.n))].slice(0, 2).join(' y ');

/* ---------- la lista ---------- */
const row = ({ a, me, stops }, shown, to = 'alert') => `<li><button data-act="${to}:${esc(encodeURIComponent(key(a)))}" ${to === 'alert' ? `aria-expanded="${shown}"` : ''}><i class="sw" style="--c:${COLOR[a.color]}"></i><span><b>${esc(say(a))}</b><small>${a.area ? esc(zone(a.area)) + ', ' : ''}${when(a)}</small>${me ? '<small class="mine">Te toca: estás en la zona</small>' : stops.length ? `<small class="mine">En tu ruta: ${esc(names(stops))}</small>` : ''}</span></button>${shown ? `<div class="altxt"><small>Texto de Veður, en inglés</small><p lang="en">${esc(a.txt || 'Sin texto.')}</p></div>` : ''}</li>`;
const retry = '<div class="row wrap"><button class="btn alt" data-act="alerts">Probar de nuevo</button><a class="btn alt" href="https://en.vedur.is/alerts" target="_blank" rel="noopener">Ver alertas en Veður</a></div>';
// lo que no son alertas: que no hay, que Veður no contesta o que lo último es viejo
const rest = () => !live.warnings ? live.alertsTried ? `<p class="note old">Veður no contestó al pedir las alertas, así que no sé si hay alguna. Miralas en su página antes de salir.</p>${retry}` : '' : live.alertsBad ? `<p class="note old">Alertas de ${ago(live.alertsT)}: Veður no contestó desde entonces.</p>${retry}` : all().length ? '' : `<p class="note">Sin alertas de clima en Islandia, según Veður, ${ago(live.alertsT)}.</p>`;
export const warnHtml = () => `${all().length ? `<ul class="list alerts">${ranked().slice(0, 6).map(x => row(x, false, 'alertas')).join('')}</ul>${all().length > 6 ? `<button class="btn alt" data-act="alertas">Ver las ${all().length} alertas</button>` : ''}` : ''}${rest()}`;
view('alertas', {
  title: 'Alertas de clima', snap: 'mid', layers: () => AREAS,
  enter({ k }) { const l = ranked().map(x => x.a), a = k && l.find(x => key(x) === k); if (a) setTime(a.from); drawAreas(timeNow()); frameOn(a ? [a] : l); },
  html({ k }) {
    const l = ranked(), mine = l.filter(x => x.k < 2), far = l.filter(x => x.k === 2), ul = x => `<ul class="list alerts">${x.map(y => row(y, key(y.a) === k)).join('')}</ul>`;
    return `${mine.length ? ul(mine) : ''}${far.length ? `${mine.length ? '<h3>En otras zonas</h3>' : '<p class="note">Ninguna donde estás ni en tu ruta.</p>'}${ul(far)}` : ''}${rest()}
      ${l.length ? `<p class="note">En el mapa, zona llena: rige ${dayLabel(timeNow())} a las ${hUTC(timeNow())}. Con borde punteado: rige a otra hora. Veður, ${ago(live.alertsT)}.</p><a class="btn alt" href="https://en.vedur.is/alerts" target="_blank" rel="noopener">Ver en Veður</a>` : ''}`;
  }
});
const frameOn = l => { const c = l.flatMap(a => a.poly.map(p => [p[1], p[0]])); if (c.length) M.fit(c, 8); else M.fitIceland(); };
act('alertas', k => open('alertas', { k: typeof k === 'string' ? decodeURIComponent(k) : null }));
// abrir una la encuadra y lleva el mapa a la hora en que empieza
act('alert', k => toggle(decodeURIComponent(k)));
function toggle(id) {
  const c = current().args, a = all().find(x => key(x) === id); c.k = c.k === id ? null : id;
  if (a && c.k) { setTime(a.from); frameOn([a]); } drawAreas(timeNow()); render();
  const b = $('#body'), e = $('[aria-expanded=true]', b)?.parentNode, d = e ? e.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom : 0; if (d > 0) b.scrollTop += Math.min(d + 8, e.getBoundingClientRect().top - b.getBoundingClientRect().top - 4); // que se lea sin buscarlo
}
act('alerts', async b => { if (b) b.disabled = true; await loadVedur(); });
// tocar el mapa en esta pantalla abre la alerta de esa zona
export function tapAlert(p) { const x = ranked().find(x => inside(p, x.a)); if (x) { current().args.k = null; toggle(key(x.a)); } }

/* ---------- en el mapa y en la barra ---------- */
export const drawAreas = t => M.drawAlerts(all().map(a => ({ ...a, on: alertAt(a, t) })));
// línea sobre el panel de Clima: hay una alerta en el lugar elegido
export function spotLine(p) {
  const e = $('#alert'), l = p ? alertsAt(p) : [], a = l.length && worst(l), was = e.hidden; e.hidden = !a; if (p && was !== e.hidden) M.refit(); // ocupa lugar del mapa
  if (!a) return;
  e.dataset.act = 'alertas:' + encodeURIComponent(key(a)); e.className = 'al' + a.color; e.textContent = `${say(a)}, ${when(a)}`;
}
export function alertChip() {
  const l = ranked(), mine = l.filter(x => x.k < 2); if (!l.length) return ['', false];
  if (!mine.length) return [`<button data-act="alertas">${l.length === 1 ? '1 alerta, no es en tu ruta' : `${l.length} alertas, ninguna en tu ruta`}</button>`, false];
  const a = worst(mine.map(x => x.a)), me = mine.some(x => x.a === a && x.me); return [`<button class="al${a.color}" data-act="alertas">Alerta ${ALERT[a.color]} ${me ? 'donde estás' : 'en tu ruta'}</button>`, true];
}
on('wx', () => { if (current().name === 'alertas') { drawAreas(timeNow()); render(); } });
