// Panel sobre el mapa: una sola pantalla, con herramientas abajo y un panel que se arrastra.
import { $, $$, esc, emit, store, inIceland, windLvl, meanLvl, spd } from './core.js';
import { setPad, showLayers } from './map.js';

export const state = { pos: store.get('lastpos', null), geoErr: null };
// ubicación útil: solo si es reciente y está en Islandia
export const here = () => state.pos && Date.now() - state.pos.t < 2 * 3600e3 && inIceland(state.pos) ? state.pos : null;

const views = {}, actions = {}, inputs = {};
export const view = (name, def) => { views[name] = def; };
export const act = (name, fn) => { actions[name] = fn; };
export const onInput = (name, fn) => { inputs[name] = fn; };

let stack = [{ name: 'rutas', args: {} }], snap = 'peek';
export const current = () => stack[stack.length - 1];
const TOOLS = ['rutas', 'clima', 'parking', 'cerca', 'viaje'];

export function open(name, args = {}, { replace = false, to } = {}) {
  const prev = current(); prev.scroll = $('#body').scrollTop;
  if (TOOLS.includes(name)) { const gone = stack; stack = [{ name, args }]; gone.reverse().forEach(g => views[g.name].leave?.()); }
  else if (replace || prev.name === name) stack[stack.length - 1] = { name, args };
  else stack.push({ name, args });
  enter(to || views[name].snap || 'mid');
}
export function back() { if (stack.length > 1) { const gone = stack.pop(); views[gone.name].leave?.(); enter(snap === 'peek' ? 'peek' : views[current().name].snap || 'mid'); $('#body').scrollTop = current().scroll || 0; } }
function enter(to) {
  const c = current(), v = views[c.name], tool = stack[0].name;
  $$('#dock button').forEach(b => { const on = b.dataset.tool === tool; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
  $('#camps').setAttribute('aria-pressed', /^camping/.test(c.name)); $('#aur').setAttribute('aria-pressed', c.name === 'auroras');
  showLayers(v.layers ? v.layers(c.args) : views[tool].layers ? views[tool].layers(stack[0].args) : []);
  $('#back').hidden = stack.length < 2;
  setSnap(to); v.enter?.(c.args); render(true);
  if (TOOLS.includes(tool)) history.replaceState(null, '', '#' + tool);
}
export const relayer = () => { const c = current(), v = views[c.name]; showLayers(v.layers ? v.layers(c.args) : views[stack[0].name].layers(stack[0].args)); };

export function render(force) {
  const c = current(), v = views[c.name], body = $('#body');
  // no pisar lo que la persona está escribiendo
  if (!force && body.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  $('#title').textContent = typeof v.title === 'function' ? v.title(c.args) : v.title;
  const sc = $$('.strip', body).map(x => x.scrollLeft), top = body.scrollTop;
  const det = $$('details', body).map(d => d.open), act = body.contains(document.activeElement) && document.activeElement.dataset.act;
  const pics = new Map($$('img[data-src]', body).filter(i => i.at && !i.closest('.off')).map(i => [i.dataset.src, i]));
  body.innerHTML = v.html(c.args); photos(pics);
  const root = views[stack[0].name], leg = (v.legend || (v.layers ? null : root.legend))?.(c.args) || ''; $('#legend').innerHTML = leg; $('#legend').hidden = !leg;
  const x = v.extra?.(c.args) || ''; if (!$('#extra').contains(document.activeElement)) $('#extra').innerHTML = x;
  if (!force) { $$('.strip', body).forEach((x, i) => { if (sc[i]) x.scrollLeft = sc[i]; }); $$('details', body).forEach((d, i) => d.open = det[i] ?? d.open); if (body.scrollTop !== top) body.scrollTop = top; if (act) body.querySelector(`[data-act="${CSS.escape(act)}"]`)?.focus({ preventScroll: true }); } else { body.scrollTop = 0; aim('[data-aim]'); }
  v.after?.(c.args);
}

/* ---------- fotos de las cámaras ---------- */
// Cada foto se pide recién cuando está por verse: la tira tiene que asomar en el panel y la foto, en la tira (con una de margen). Con el panel bajo serían medio mega que le saca señal al estado de rutas.
export const photo = url => `<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" data-src="${esc(url)}" alt="" data-cam>`;
const near = (root, rootMargin, f) => new IntersectionObserver((l, o) => l.forEach(e => { if (e.isIntersecting) { o.unobserve(e.target); f(e.target); } }), { root, rootMargin });
let rows = null, eyes = [];
function photos(old) {
  rows ||= near($('#body'), '40px 0px', row => { const o = near(row, '0px 180px', load); eyes.push(o); $$('img[data-src]', row).forEach(i => o.observe(i)); });
  rows.disconnect(); eyes.forEach(o => o.disconnect()); eyes = [];
  // el panel se escribe de nuevo con cada dato: la foto que ya estaba pasa tal cual, sin parpadeo ni otro pedido
  for (const i of $$('img[data-src]', $('#body'))) { const was = old.get(i.dataset.src); if (was) i.replaceWith(was); rows.observe((was || i).closest('.strip') || (was || i).parentNode); }
}
// Vegagerðin da cada foto por buena un minuto: pasado eso se pregunta si hay otra, con la anterior a la vista hasta que llegue
function load(i) {
  const url = i.dataset.src, first = !i.at; if (!first && Date.now() - i.at < 6e4) return;
  i.at = Date.now(); if (first) { i.ok = i.at; i.src = url; return; }
  const n = new Image(); n.alt = n.dataset.cam = ''; n.dataset.src = url; n.at = n.ok = i.at; n.onload = () => i.replaceWith(n);
  n.onerror = () => { if (Date.now() - i.ok > 9e5) i.closest('.cam')?.classList.add('off'); }; // si no llega, queda la anterior hasta 15 minutos: más vieja ya no dice cómo está el camino
  n.src = url + (url.includes('?') ? '&' : '?') + 't=' + Math.floor(i.at / 6e4); // con la misma dirección, el navegador repite la foto que ya tiene en pantalla
}

// corre las tiras horizontales para que lo elegido quede a la vista
export function aim(sel) { for (const x of $$(sel, $('#body'))) { const e = $('[aria-pressed=true]', x); if (e) x.scrollLeft = e.offsetLeft - (x.classList.contains('hours') ? 130 : 18); } }

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  if (b.tagName === 'A' && !b.getAttribute('href')) e.preventDefault();
  const [n, ...a] = b.dataset.act.split(':'); actions[n]?.(...a, b);
});
for (const ev of ['input', 'change', 'submit']) document.addEventListener(ev, e => { const n = e.target.dataset?.[ev]; if (n) { if (ev === 'submit') e.preventDefault(); const [k, ...a] = n.split(':'); inputs[k]?.(e.target, ...a); } });

/* ---------- alturas del panel ---------- */
const sheet = $('#sheet');
const dockH = () => $('#dock').offsetHeight;
const heights = () => { const H = innerHeight - dockH(); return { peek: Math.min(views[current().name]?.peek || 214, H * .46), mid: Math.round(H * .56), full: H - 64 }; };
function apply(h) { sheet.style.height = h + 'px'; document.documentElement.style.setProperty('--sheet', h + 'px'); }
export function setSnap(s) { snap = s; const h = heights()[s]; sheet.dataset.snap = s; apply(h); setPad(Math.min(h, heights().mid) + dockH()); $('#grab').setAttribute('aria-expanded', s !== 'peek'); emit('mapmove'); }
addEventListener('resize', () => setSnap(snap));
let drag = null;
const head = $('#head');
head.addEventListener('pointerdown', e => { if (e.target.closest('button:not(#grab),select')) return; drag = { y: e.clientY, h: sheet.offsetHeight, t: Date.now(), moved: false }; head.setPointerCapture(e.pointerId); });
head.addEventListener('pointermove', e => { if (!drag) return; const d = drag.y - e.clientY; if (Math.abs(d) > 5) drag.moved = true; if (drag.moved) { sheet.classList.add('drag'); const h = heights(); apply(Math.max(120, Math.min(h.full, drag.h + d))); } });
const end = e => {
  if (!drag) return; sheet.classList.remove('drag');
  const h = heights(), now = sheet.offsetHeight, v = (drag.y - e.clientY) / Math.max(1, Date.now() - drag.t), order = ['peek', 'mid', 'full'];
  if (!drag.moved) setSnap(snap === 'peek' ? 'mid' : 'peek');
  else if (Math.abs(v) > .5) { const i = order.findIndex(k => h[k] > drag.h - 10); setSnap(order[Math.max(0, Math.min(2, i + (v > 0 ? 1 : -1)))]); }
  else setSnap(order.reduce((a, b) => Math.abs(h[b] - now) < Math.abs(h[a] - now) ? b : a));
  drag = null;
};
head.addEventListener('pointerup', end); head.addEventListener('pointercancel', () => { if (drag) { drag = null; sheet.classList.remove('drag'); setSnap(snap); } });
$('#grab').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSnap(snap === 'peek' ? 'mid' : snap === 'mid' ? 'full' : 'peek'); } });
$('#back').onclick = back;
$$('#dock button').forEach(b => b.onclick = () => stack.length === 1 && stack[0].name === b.dataset.tool ? setSnap(snap === 'peek' ? 'mid' : 'peek') : open(b.dataset.tool));

/* ---------- piezas ---------- */
export const seg = (action, items, on) => `<div class="seg">${items.map(([k, t]) => `<button data-act="${action}:${k}" aria-pressed="${k === on}">${esc(t)}</button>`).join('')}</div>`;
export const chips = (action, items, on) => `<div class="strip chips">${items.map(([k, t]) => `<button class="chip" data-act="${action}:${k}" aria-pressed="${String(k) === String(on)}">${t}</button>`).join('')}</div>`;
export const lv = g => `<b class="g g${windLvl(g)}">${spd(g)}</b>`; // ráfaga
export const lvm = f => `<b class="g g${meanLvl(f)}">${spd(f)}</b>`; // viento medio previsto
// dibujos del clima
const CLOUD = '<path class="c" d="M8 23a5.500 5.500 0 0 1-.6-10.960A7.500 7.500 0 0 1 22 11.500a5.800 5.800 0 0 1 1 11.500z"/>', SUN = '<circle class="s" cx="15" cy="15" r="6"/><path class="r" d="M15 4.500v-2M15 27.500v-2M4.500 15h-2M27.500 15h-2M7.600 7.600 6.200 6.200M23.800 23.800l-1.400-1.400M7.600 22.400l-1.400 1.400M23.800 6.200l-1.400 1.400"/>', MOON = '<path class="m" d="M19 5a10.500 10.500 0 1 0 7 14.500A9 9 0 0 1 19 5z"/>';
const UP = `<g transform="translate(0 -4)">${CLOUD}</g>`, drop = x => `<path class="d" d="M${x} 21.500l-1.600 4.500"/>`, flake = (x, y) => `<circle class="f" cx="${x}" cy="${y}" r="1.700"/>`;
const WXI = { clear: SUN, night: MOON, partly: `<g transform="translate(9 -3) scale(.7)">${SUN}</g>${CLOUD}`, partlyn: `<g transform="translate(9 -2) scale(.7)">${MOON}</g>${CLOUD}`, cloud: CLOUD, rain: UP + drop(10) + drop(15.500) + drop(21), snow: UP + flake(9.500, 23) + flake(15, 26) + flake(20.500, 23), sleet: UP + drop(10) + flake(15.500, 25) + drop(21), fog: `${UP}<path class="r g" d="M6 22.500h18M9 26.500h12"/>`, storm: `${UP}<path class="b" d="M16.500 18.500l-4 5.500h4l-2 4.500"/>` };
export const wxIcon = (k, night) => `<svg class="wx" viewBox="0 0 30 30" aria-hidden="true">${WXI[night && k === 'clear' ? 'night' : night && k === 'partly' ? 'partlyn' : k] || CLOUD}</svg>`;
// flecha hacia donde sopla (el dato dice de dónde viene)
export const arrow = d => `<svg class="ar" viewBox="0 0 16 16" aria-hidden="true" style="rotate:${d + 180}deg"><path d="M8 14V3M3.500 7 8 2.500 12.500 7"/></svg>`;
// señales de tránsito islandesas para el veredicto
export const SIGN = {
  ok: '<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="27" fill="#1457a8" stroke="#fff" stroke-width="3"/><path d="M30 46V16M18 28l12-13 12 13" fill="none" stroke="#fff" stroke-width="6"/></svg>',
  care: '<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M30 7 55 51H5z" fill="#ffcf1f" stroke="#d3172f" stroke-width="6" stroke-linejoin="round"/><path d="M30 22v14M30 42v1" stroke="#17303a" stroke-width="5" stroke-linecap="round"/></svg>',
  stop: '<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="24" fill="#ffcf1f" stroke="#d3172f" stroke-width="9"/></svg>',
  unknown: '<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="26" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="7 5"/><path d="M23 24a7 7 0 1 1 10 6c-2 1-3 2-3 5M30 42v.500" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>'
};
SIGN.hard = SIGN.care;
