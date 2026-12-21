// Panel sobre el mapa: una sola pantalla, con herramientas abajo y un panel que se arrastra.
import { $, $$, esc, emit, store, inIceland, meanLvl } from './core.js';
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
  if (TOOLS.includes(name)) { const gone = stack; stack = [{ name, args }]; gone.slice(1).reverse().forEach(g => views[g.name].leave?.()); }
  else if (replace || prev.name === name) stack[stack.length - 1] = { name, args };
  else stack.push({ name, args });
  enter(to || views[name].snap || 'mid');
}
export function back() { if (stack.length > 1) { const gone = stack.pop(); views[gone.name].leave?.(); enter(snap === 'peek' ? 'peek' : views[current().name].snap || 'mid'); $('#body').scrollTop = current().scroll || 0; } }
function enter(to) {
  const c = current(), v = views[c.name], tool = stack[0].name;
  $$('#dock button').forEach(b => { const on = b.dataset.tool === tool; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
  $('#camps').setAttribute('aria-pressed', /^camping/.test(c.name));
  showLayers(v.layers ? v.layers(c.args) : views[tool].layers ? views[tool].layers(stack[0].args) : []);
  $('#back').hidden = stack.length < 2;
  setSnap(to); render(true); v.enter?.(c.args);
  if (TOOLS.includes(tool)) history.replaceState(null, '', '#' + tool);
}
export const relayer = () => { const c = current(), v = views[c.name]; showLayers(v.layers ? v.layers(c.args) : views[stack[0].name].layers(stack[0].args)); };

export function render(force) {
  const c = current(), v = views[c.name], body = $('#body');
  // no pisar lo que la persona está escribiendo
  if (!force && body.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  $('#title').textContent = typeof v.title === 'function' ? v.title(c.args) : v.title;
  const sc = $$('.strip', body).map(x => x.scrollLeft), top = body.scrollTop;
  const det = $$('details', body).map(d => d.open);
  body.innerHTML = v.html(c.args);
  if (!force) { $$('.strip', body).forEach((x, i) => x.scrollLeft = sc[i] || 0); $$('details', body).forEach((d, i) => d.open = det[i] ?? d.open); body.scrollTop = top; } else body.scrollTop = 0;
  v.after?.(c.args);
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  if (b.tagName === 'A' && !b.getAttribute('href')) e.preventDefault();
  const [n, ...a] = b.dataset.act.split(':'); actions[n]?.(...a, b);
});
for (const ev of ['input', 'change', 'submit']) document.addEventListener(ev, e => { const n = e.target.dataset?.[ev]; if (n) { if (ev === 'submit') e.preventDefault(); const [k, ...a] = n.split(':'); inputs[k]?.(e.target, ...a); } });

/* ---------- alturas del panel ---------- */
const sheet = $('#sheet');
const dockH = () => $('#dock').offsetHeight;
const heights = () => { const H = innerHeight - dockH(); return { peek: Math.min(214, H * .4), mid: Math.round(H * .56), full: H - 64 }; };
function apply(h) { sheet.style.height = h + 'px'; document.documentElement.style.setProperty('--sheet', h + 'px'); }
export function setSnap(s) { snap = s; const h = heights()[s]; sheet.dataset.snap = s; apply(h); setPad(Math.min(h, heights().mid) + dockH()); $('#grab').setAttribute('aria-expanded', s !== 'peek'); emit('mapmove'); }
addEventListener('resize', () => setSnap(snap));
let drag = null;
const head = $('#head');
head.addEventListener('pointerdown', e => { if (e.target.closest('button:not(#grab)')) return; drag = { y: e.clientY, h: sheet.offsetHeight, t: Date.now(), moved: false }; head.setPointerCapture(e.pointerId); });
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
export const lv = (g, txt) => `<b class="g g${g < 13 ? 0 : g < 20 ? 1 : g < 25 ? 2 : 3}">${txt ?? Math.round(g)}</b>`;
export const lvm = f => `<b class="g g${meanLvl(f)}">${Math.round(f)}</b>`; // viento medio previsto
// señales de tránsito islandesas para el veredicto
export const SIGN = {
  ok: '<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="27" fill="#1457a8" stroke="#fff" stroke-width="3"/><path d="M30 46V16M18 28l12-13 12 13" fill="none" stroke="#fff" stroke-width="6"/></svg>',
  care: '<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M30 7 55 51H5z" fill="#ffcf1f" stroke="#d3172f" stroke-width="6" stroke-linejoin="round"/><path d="M30 22v14M30 42v1" stroke="#17303a" stroke-width="5" stroke-linecap="round"/></svg>',
  stop: '<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="24" fill="#ffcf1f" stroke="#d3172f" stroke-width="9"/></svg>',
  unknown: '<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="26" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="7 5"/><path d="M23 24a7 7 0 1 1 10 6c-2 1-3 2-3 5M30 42v.500" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>'
};
SIGN.hard = SIGN.care;
