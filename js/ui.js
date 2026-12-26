// Panel sobre el mapa: una sola pantalla, con herramientas abajo y un panel que se arrastra.
import { $, $$, esc, emit, store, inIceland, windLvl, meanLvl, spd } from './core.js';
import { setPad, showLayers, camera, restore, freeze, refit, touched } from './map.js';

export const state = { pos: store.get('lastpos', null), geoErr: null };
// ubicación útil: solo si es reciente y está en Islandia
export const here = () => state.pos && Date.now() - state.pos.t < 2 * 3600e3 && inIceland(state.pos) ? state.pos : null;

const views = {}, actions = {}, inputs = {};
export const view = (name, def) => { views[name] = def; };
export const act = (name, fn) => { actions[name] = fn; };
export const onInput = (name, fn) => { inputs[name] = fn; };

let stack = [{ name: 'rutas', args: {} }], snap = 'peek';
export const current = () => stack[stack.length - 1], root = () => stack[0].name;
const TOOLS = ['rutas', 'clima', 'parking', 'cerca', 'viaje'], ONCE = ['campings', 'auroras', 'buscar', 'sos', 'fuentes', 'alertas']; // de estas hay una sola: si ya está abierta más atrás, se vuelve a ella

// Cada pantalla apilada suma un paso en el historial del teléfono: así su gesto o botón de volver hace lo mismo que el de la app
let skip = 0; // hasta cuándo ignorar el aviso de un paso que dio la propia app
const go = n => { if (n) { skip = Date.now() + 800; history.go(n); } }, depth = () => stack.length - 1;
const mark = add => history[add ? 'pushState' : 'replaceState']({ d: depth() }, '', '#' + stack[0].name);
addEventListener('popstate', e => {
  if (Date.now() < skip) { skip = 0; return mark(); }
  const d = e.state?.d ?? 0; if (d > depth()) return go(depth() - d);
  while (depth() > d) pop(depth() - d === 1);
});

export function open(name, args = {}, { replace = false, to } = {}) {
  const prev = current(), tool = TOOLS.includes(name), was = stack.findIndex((x, i) => i && x.name === name);
  if (tool) { const gone = stack; stack = [{ name, args }]; go(1 - gone.length); gone.reverse().forEach(g => views[g.name].leave?.()); }
  else if (replace || prev.name === name) stack[stack.length - 1] = { name, args };
  else if (ONCE.includes(name) && was > 0) { const gone = stack.splice(was); stack.push({ name, args }); go(1 - gone.length); gone.reverse().forEach(g => views[g.name].leave?.()); }
  else {
    // se guarda cómo quedó la pantalla para encontrarla igual al volver
    const f = document.activeElement; Object.assign(prev, { scroll: $('#body').scrollTop, snap, strips: $$('.strip', $('#body')).map(x => x.scrollLeft), cam: camera(), at: Date.now(), focus: f?.dataset?.act });
    views[prev.name].pause?.(prev.args); stack.push({ name, args }); mark(true);
  }
  enter(to || views[name].snap || 'mid'); if (tool) mark();
  if (document.activeElement?.id !== 'q') $('#title').focus({ preventScroll: true });
}
function pop(show) {
  const gone = stack.pop(); views[gone.name].leave?.(gone.args); if (!show) return;
  const c = current(); freeze(() => enter(c.snap || views[c.name].snap || 'mid'));
  if (c.cam && touched < c.at) restore(c.cam); // si la persona movió el mapa, queda donde lo dejó
  $$('.strip', $('#body')).forEach((x, i) => { if (c.strips?.[i] != null) x.scrollLeft = c.strips[i]; }); aim('.hours'); $('#body').scrollTop = c.scroll || 0;
  (c.focus && $(`[data-act="${CSS.escape(c.focus)}"]`) || $('#title')).focus({ preventScroll: true });
}
export const back = () => { if (depth()) history.back(); };
function enter(to) {
  const c = current(), v = views[c.name], tool = stack[0].name, own = /^camping|^auroras$/.test(c.name);
  $$('#dock button').forEach(b => { const on = b.dataset.tool === tool && !own; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('#camps').setAttribute('aria-pressed', /^camping/.test(c.name)); $('#aur').setAttribute('aria-pressed', c.name === 'auroras');
  document.documentElement.toggleAttribute('data-sub', stack.length > 1 && !['campings', 'auroras'].includes(c.name));
  showLayers(v.layers ? v.layers(c.args) : views[tool].layers ? views[tool].layers(stack[0].args) : []);
  $('#back').hidden = stack.length < 2;
  setSnap(to); v.enter?.(c.args); render(true);
}
export const relayer = () => { const c = current(), v = views[c.name]; showLayers(v.layers ? v.layers(c.args) : views[stack[0].name].layers(stack[0].args)); };

let paused = false, owed = false; // mientras la persona desliza una tira no se rehace el panel; lo pendiente se dibuja al soltarla
export function pauseRender(on) { paused = on; if (!on && owed) { owed = false; render(); } }
export function render(force) {
  if (force) paused = owed = false; else if (paused) { owed = true; return; }
  const c = current(), v = views[c.name];
  // no pisar lo que la persona está escribiendo
  if (!force && body.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  $('#title').textContent = typeof v.title === 'function' ? v.title(c.args) : v.title;
  const sc = $$('.strip', body).map(x => x.scrollLeft), top = body.scrollTop;
  const det = $$('details', body).map(d => d.open), act = body.contains(document.activeElement) && document.activeElement.dataset.act;
  const pics = new Map($$('img[data-src]', body).filter(i => i.at && !i.closest('.off')).map(i => [i.dataset.src, i]));
  body.innerHTML = v.html(c.args); photos(pics);
  const root = views[stack[0].name], leg = (v.legend || (v.layers ? null : root.legend))?.(c.args) || ''; $('#legend').innerHTML = leg; $('#legend').hidden = !leg;
  const x = v.extra?.(c.args) || '', ex = $('#extra'), f = ex.contains(document.activeElement) && document.activeElement; if (f?.tagName !== 'SELECT') { ex.innerHTML = x; if (f) $(`[data-act="${CSS.escape(f.dataset.act)}"]`, ex)?.focus({ preventScroll: true }); }
  if (!force) { $$('.strip', body).forEach((x, i) => { if (sc[i]) x.scrollLeft = sc[i]; }); aim('.hours'); $$('details', body).forEach((d, i) => d.open = det[i] ?? d.open); if (body.scrollTop !== top) body.scrollTop = top; if (act) body.querySelector(`[data-act="${CSS.escape(act)}"]`)?.focus({ preventScroll: true }); } else { body.scrollTop = 0; aim('[data-aim]'); }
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
export function aim(sel, glide) { for (const x of $$(sel, $('#body'))) { const e = $('[aria-pressed=true]', x); if (e) x.scrollTo({ left: x.classList.contains('hours') ? toMark(x, e.offsetLeft) : e.offsetLeft - 18, behavior: glide && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' }); } }
// En la tabla por hora lo elegido queda en una marca a 130 px del borde. En las puntas la marca se corre, para llegar a la primera columna (a 64, contra los rótulos) y a la última
const COL = 44, LAB = 64, room = x => [x.scrollWidth - x.clientWidth, x.clientWidth - COL];
export const markAt = x => { const s = x.scrollLeft, [max, end] = room(x); return s + Math.max(LAB + Math.min(130 - LAB, s), end - max + s); };
const toMark = (x, c) => { const [max, end] = room(x); return Math.max(0, Math.min(max, c < 260 - LAB ? (c - LAB) / 2 : c - 130, (c - end + max) / 2)); };

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  if (b.tagName === 'A' && !b.getAttribute('href')) e.preventDefault();
  const [n, ...a] = b.dataset.act.split(':'); actions[n]?.(...a, b);
});
for (const ev of ['input', 'change', 'submit']) document.addEventListener(ev, e => { const n = e.target.dataset?.[ev]; if (n) { if (ev === 'submit') e.preventDefault(); const [k, ...a] = n.split(':'); inputs[k]?.(e.target, ...a); } });

/* ---------- alturas del panel ---------- */
const sheet = $('#sheet'), body = $('#body'), ORDER = ['peek', 'mid', 'full'];
const dockH = () => $('#dock').offsetHeight;
// con el teléfono acostado el panel va al costado, a todo lo alto
const side = () => innerWidth > innerHeight && innerHeight < 520;
const heights = () => { const H = innerHeight - dockH(); if (side()) return { peek: H - 12, mid: H - 12, full: H - 12 }; return { peek: Math.min(views[current().name]?.peek || 214, H * .52), mid: Math.round(H * .56), full: H - 64 }; };
function apply(h) { sheet.style.height = h + 'px'; document.documentElement.style.setProperty('--sheet', h + 'px'); }
// `hand`: lo cambió la persona, y el mapa se reacomoda al lugar que queda
export function setSnap(s, hand) {
  const h = heights(), was = snap; snap = s; sheet.dataset.snap = document.documentElement.dataset.snap = s; apply(h[s]);
  if (side()) setPad(dockH(), dockH(), 392); else setPad(Math.min(h[s], h.mid) + dockH(), h.peek + dockH());
  $('#grab').setAttribute('aria-expanded', s !== 'peek'); $('#grab').setAttribute('aria-label', s === 'full' ? 'Achicar el panel' : 'Agrandar el panel');
  if (hand && s === 'peek') body.scrollTop = 0;
  if (hand && s !== was && s !== 'full') refit();
}
addEventListener('resize', () => { setSnap(snap); refit(); emit('mapmove'); });
let drag = null;
const head = $('#head'), hold = (y, h = sheet.offsetHeight) => ({ y, h, t: Date.now(), moved: false });
function pull(y) { const h = heights(); sheet.classList.add('drag'); apply(Math.max(120, Math.min(h.full, drag.h + drag.y - y))); }
function letGo(y) {
  const h = heights(), now = sheet.offsetHeight, v = (drag.y - y) / Math.max(1, Date.now() - drag.t); sheet.classList.remove('drag');
  if (Math.abs(v) > .5) { const i = ORDER.findIndex(k => h[k] > drag.h - 10); setSnap(ORDER[Math.max(0, Math.min(2, i + (v > 0 ? 1 : -1)))], true); }
  else setSnap(ORDER.reduce((a, b) => Math.abs(h[b] - now) < Math.abs(h[a] - now) ? b : a), true);
  drag = null;
}
head.addEventListener('pointerdown', e => { if (e.target.closest('button:not(#grab),select')) return; drag = hold(e.clientY); head.setPointerCapture(e.pointerId); });
head.addEventListener('pointermove', e => { if (!drag) return; if (Math.abs(drag.y - e.clientY) > 5) drag.moved = true; if (drag.moved) pull(e.clientY); });
head.addEventListener('pointerup', e => { if (!drag) return; if (drag.moved) return letGo(e.clientY); drag = null; setSnap(snap === 'peek' ? 'mid' : 'peek', true); });
head.addEventListener('pointercancel', () => { if (drag) { drag = null; sheet.classList.remove('drag'); setSnap(snap); } });
$('#grab').addEventListener('click', e => { if (!e.detail) setSnap(ORDER[(ORDER.indexOf(snap) + 1) % 3], true); }); // teclado y lector de pantalla
// El contenido también mueve el panel: hacia arriba cuando está en lo más bajo, y hacia abajo cuando la lista ya está en el principio
let touch = null;
body.addEventListener('touchstart', e => { const t = e.touches[0]; touch = e.touches.length === 1 && !side() && !e.target.closest('input,textarea,select') ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
body.addEventListener('touchmove', e => {
  if (!touch) return; const t = e.touches[0], dy = touch.y - t.clientY;
  if (!drag) {
    if (Math.hypot(dy, touch.x - t.clientX) < 4) return;
    if (Math.abs(dy) < Math.abs(touch.x - t.clientX) * 1.2 || !(dy > 0 ? snap === 'peek' : snap !== 'peek' && body.scrollTop <= 0)) { touch = null; return; }
    drag = hold(t.clientY);
  }
  if (e.cancelable) e.preventDefault(); pull(t.clientY);
}, { passive: false });
for (const n of ['touchend', 'touchcancel']) body.addEventListener(n, e => { if (touch && drag) letGo(e.changedTouches[0].clientY); touch = null; });
$('#back').onclick = back;
$$('#dock button').forEach(b => b.onclick = () => stack.length === 1 && stack[0].name === b.dataset.tool ? setSnap(snap === 'peek' ? 'mid' : 'peek', true) : open(b.dataset.tool));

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
