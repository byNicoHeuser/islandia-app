// Viento animado sobre el mapa: partículas que siguen la grilla del modelo.
import { map } from './map.js';
import { BOX, W, H } from './grid.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
let cv, cx, raf = 0, wind = null, parts = [], view = null, last = 0, moving = false;
export const still = () => calm.matches; // quien pidió menos movimiento ve flechas fijas
function size() {
  const r = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight; if (cv.width !== Math.round(w * r)) { cv.width = Math.round(w * r); } if (cv.height !== Math.round(h * r)) cv.height = Math.round(h * r);
  cx.setTransform(r, 0, 0, r, 0, 0); cx.clearRect(0, 0, w, h);
  // el mapa no gira: de píxel a grilla alcanza con una escala
  const a = map.project([BOX.w, BOX.n]), b = map.project([BOX.e, BOX.s]); view = { w, h, x: a.x, y: a.y, kx: W / (b.x - a.x), ky: H / (b.y - a.y) };
  parts = Array.from({ length: Math.min(900, Math.round(w * h / 480)) }, () => born({}));
}
const born = p => { p.x = Math.random() * view.w; p.y = Math.random() * view.h; p.n = 20 + Math.random() * 60; return p; };
function draw(now) {
  raf = requestAnimationFrame(draw); if (now - last < 31 || moving || document.hidden) return; last = now;
  const { w, h, x, y, kx, ky } = view, [U, V] = wind;
  cx.globalCompositeOperation = 'destination-in'; cx.fillStyle = 'rgba(0,0,0,.9)'; cx.fillRect(0, 0, w, h); cx.globalCompositeOperation = 'source-over';
  cx.lineCap = 'round';
  // tres trazos, uno por fuerza: así se dibuja todo con tres pasadas
  const by = [[], [], []];
  for (const p of parts) {
    const i = (p.x - x) * kx | 0, j = (p.y - y) * ky | 0;
    if (--p.n < 0 || i < 0 || j < 0 || i >= W || j >= H || p.x > w || p.y > h || p.x < 0 || p.y < 0) { born(p); continue; }
    const u = U[j * W + i] / 100, v = V[j * W + i] / 100, f = Math.hypot(u, v), s = (.35 + f * .13) / (f || 1), a = p.x, b = p.y;
    p.x += u * s; p.y -= v * s; by[f < 5 ? 0 : f < 12 ? 1 : 2].push(a, b, p.x, p.y);
  }
  by.forEach((l, k) => { cx.strokeStyle = `rgba(255,255,255,${[.55, .8, .95][k]})`; cx.lineWidth = [1, 1.4, 1.9][k]; cx.beginPath(); for (let i = 0; i < l.length; i += 4) { cx.moveTo(l[i], l[i + 1]); cx.lineTo(l[i + 2], l[i + 3]); } cx.stroke(); });
}
export function flow(uv) {
  if (!uv || calm.matches) { cancelAnimationFrame(raf); raf = 0; wind = null; if (cv) cx.clearRect(0, 0, cv.width, cv.height); return; }
  if (!cv) {
    cv = Object.assign(document.createElement('canvas'), { id: 'flow' }); cx = cv.getContext('2d'); map.getCanvas().after(cv);
    map.on('movestart', () => { moving = true; cx.clearRect(0, 0, cv.width, cv.height); });
    map.on('moveend', () => { moving = false; if (wind) size(); }); map.on('resize', () => { if (wind) size(); });
  }
  const fresh = !wind; wind = uv; if (fresh) size(); if (!raf) raf = requestAnimationFrame(draw);
}
