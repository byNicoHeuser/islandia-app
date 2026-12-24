// Mapa: estilo propio sobre teselas vectoriales de OpenFreeMap, con una base mínima incluida en la app.
import * as ml from '../vendor/maplibre-gl.mjs';
import { emit, km, rad, windLvl, spd } from './core.js';
import { live, SERV } from './feeds.js';
ml.setWorkerUrl(new URL('../vendor/maplibre-gl-worker.mjs', import.meta.url).href);

const dark = matchMedia('(prefers-color-scheme: dark)');
const PAL = {
  light: { land: '#e6ebdf', sea: '#a9c9d6', ice: '#fbfdfd', green: '#d5dfc6', town: '#d9d5cc', road: '#ffffff', roadCase: '#b3b9ad', minor: '#f6f7f2', ink: '#17303a', halo: '#f3f6ee', seaInk: '#3d6f84', me: '#4a3ba6' },
  dark: { land: '#22363b', sea: '#122831', ice: '#46606a', green: '#263d3b', town: '#31454a', road: '#6c8188', roadCase: '#1a2c31', minor: '#40565c', ink: '#eaf1ee', halo: '#1a2c31', seaInk: '#7fa5b4', me: '#b7abff' }
};
export let C = PAL[dark.matches ? 'dark' : 'light'];
const FONT = ['Overpass Semi'], BOLD = ['Overpass Heavy'];
const abs = p => new URL('../' + p, import.meta.url).href;
const FC = f => ({ type: 'FeatureCollection', features: f || [] });
const pt = (p, props) => ({ type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } });
const line = (coords, props) => ({ type: 'Feature', properties: props || {}, geometry: { type: 'LineString', coordinates: coords } });

export const TOWNS = [['Reykjavík', 64.146, -21.94], ['Keflavík (aeropuerto)', 63.985, -22.605], ['Selfoss', 63.933, -21.003], ['Vík', 63.419, -19.006], ['Kirkjubæjarklaustur', 63.79, -18.058], ['Höfn', 64.254, -15.208], ['Egilsstaðir', 65.265, -14.395], ['Mývatn (Reykjahlíð)', 65.642, -16.91], ['Húsavík', 66.045, -17.338], ['Akureyri', 65.684, -18.09], ['Blönduós', 65.66, -20.28], ['Borgarnes', 64.538, -21.92], ['Stykkishólmur', 65.075, -22.73], ['Ísafjörður', 66.075, -23.135]].map(t => ({ n: t[0], lat: t[1], lon: t[2] }));

const empty = () => ({ type: 'geojson', data: FC() });
const blank = Object.assign(document.createElement('canvas'), { width: 2, height: 2 }).toDataURL();
const BOX = { w: -25.4, e: -12.6, s: 62.9, n: 66.9 };
const vis = v => ({ visibility: v ? 'visible' : 'none' });
const z = (...a) => ['interpolate', ['exponential', 1.5], ['zoom'], ...a];

function style() {
  const nm = ['coalesce', ['get', 'name:latin'], ['get', 'name']];
  const txt = (size, extra) => ({ 'text-font': FONT, 'text-field': nm, 'text-size': size, 'text-max-width': 8, ...extra });
  const halo = c => ({ 'text-color': c || C.ink, 'text-halo-color': C.halo, 'text-halo-width': 1.6 });
  const omt = (id, type, layer, o) => ({ id, type, source: 'omt', 'source-layer': layer, ...o });
  return {
    version: 8,
    'font-faces': { 'Overpass Semi': abs('assets/overpass-latin-600-normal.woff2'), 'Overpass Heavy': abs('assets/overpass-latin-800-normal.woff2') },
    sources: {
      base: { type: 'geojson', data: baseData || FC() }, towns: { type: 'geojson', data: FC(TOWNS.map(t => pt(t, { n: t.n.split(' (')[0] }))) },
      omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
      field: { type: 'image', url: blank, coordinates: [[BOX.w, BOX.n], [BOX.e, BOX.n], [BOX.e, BOX.s], [BOX.w, BOX.s]] },
      roads: empty(), points: empty(), alerts: empty(), cams: empty(), wind: empty(), stations: empty(), parks: empty(), services: empty(), camps: empty(), trip: empty(), stops: empty(), route: empty(), me: empty(), acc: empty(), car: empty(), pin: empty()
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': C.land } },
      omt('ice', 'fill', 'landcover', { filter: ['==', ['get', 'class'], 'ice'], paint: { 'fill-color': C.ice } }),
      omt('green', 'fill', 'landcover', { filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'wetland', 'farmland']]], paint: { 'fill-color': C.green, 'fill-opacity': .7 } }),
      omt('town', 'fill', 'landuse', { filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'industrial', 'retail']]], paint: { 'fill-color': C.town } }),
      { id: 'b-ice', type: 'fill', source: 'base', filter: ['==', ['get', 'k'], 'ice'], paint: { 'fill-color': C.ice } },
      { id: 'field', type: 'raster', source: 'field', layout: vis(false), paint: { 'raster-opacity': .78, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } },
      { id: 'b-sea', type: 'fill', source: 'base', filter: ['==', ['get', 'k'], 'sea'], paint: { 'fill-color': C.sea } },
      omt('water', 'fill', 'water', { paint: { 'fill-color': C.sea } }),
      omt('river', 'line', 'waterway', { minzoom: 8, paint: { 'line-color': C.sea, 'line-width': z(8, .5, 14, 2.5) } }),
      { id: 'b-road', type: 'line', source: 'base', filter: ['==', ['get', 'k'], 'road'], paint: { 'line-color': C.roadCase, 'line-width': z(5, .8, 10, 3) } },
      omt('path', 'line', 'transportation', { minzoom: 11, filter: ['in', ['get', 'class'], ['literal', ['track', 'path']]], paint: { 'line-color': C.roadCase, 'line-width': 1.2, 'line-dasharray': [3, 2] } }),
      omt('minor', 'line', 'transportation', { minzoom: 9, filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'tertiary']]], layout: { 'line-cap': 'round' }, paint: { 'line-color': C.minor, 'line-width': z(9, .6, 16, 9) } }),
      omt('road-case', 'line', 'transportation', { filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]], layout: { 'line-cap': 'round' }, paint: { 'line-color': C.roadCase, 'line-width': z(5, 1.4, 10, 5, 16, 18) } }),
      omt('road', 'line', 'transportation', { filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]], layout: { 'line-cap': 'round' }, paint: { 'line-color': C.road, 'line-width': z(5, .6, 10, 3, 16, 14) } }),
      omt('building', 'fill', 'building', { minzoom: 14, paint: { 'fill-color': C.roadCase, 'fill-opacity': .6 } }),
      { id: 'alerts', type: 'fill', source: 'alerts', layout: vis(false), paint: { 'fill-color': ['get', 'c'], 'fill-opacity': .14 } },
      { id: 'alerts-line', type: 'line', source: 'alerts', layout: vis(false), paint: { 'line-color': ['get', 'c'], 'line-width': 2.5 } },
      { id: 'trip', type: 'line', source: 'trip', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.me, 'line-width': ['case', ['get', 'on'], 5, 2.5], 'line-opacity': ['case', ['get', 'on'], .95, .45] } },
      { id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.ink, 'line-width': z(5, 7, 12, 14), 'line-opacity': .9 } },
      { id: 'roads-mont', type: 'line', source: 'roads', minzoom: 5.2, filter: ['get', 'mont'], paint: { 'line-color': ['get', 'color'], 'line-width': z(5, .8, 12, 3), 'line-dasharray': [3, 2], 'line-opacity': .75 } },
      { id: 'roads-case', type: 'line', source: 'roads', filter: ['!', ['get', 'mont']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.halo, 'line-width': z(5, 4, 12, 10.5) } },
      { id: 'roads', type: 'line', source: 'roads', filter: ['!', ['get', 'mont']], layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['get', 'sev'] }, paint: { 'line-color': ['get', 'color'], 'line-width': z(5, 2.6, 12, 7) } },
      { id: 'roads-closed', type: 'line', source: 'roads', filter: ['all', ['>=', ['get', 'sev'], 8], ['!', ['get', 'mont']]], paint: { 'line-color': '#fff', 'line-width': z(5, .8, 12, 2.6), 'line-dasharray': [2, 2] } },
      { id: 'acc', type: 'fill', source: 'acc', paint: { 'fill-color': C.me, 'fill-opacity': .12 } },
      omt('shield', 'symbol', 'transportation_name', { minzoom: 7, filter: ['all', ['has', 'ref'], ['<=', ['length', ['get', 'ref']], 4]], layout: { 'symbol-placement': 'line', 'symbol-spacing': 350, 'text-field': ['get', 'ref'], 'text-font': BOLD, 'text-size': 11, 'text-rotation-alignment': 'viewport', 'icon-image': 'shield', 'icon-rotation-alignment': 'viewport', 'icon-text-fit': 'both', 'icon-text-fit-padding': [2, 5, 1, 5] }, paint: { 'text-color': '#17303a' } }),
      omt('l-water', 'symbol', 'water_name', { minzoom: 8, layout: txt(12), paint: { ...halo(C.seaInk), 'text-halo-color': C.sea } }),
      omt('l-peak', 'symbol', 'mountain_peak', { minzoom: 9.5, layout: txt(11), paint: halo(C.ink) }),
      omt('l-small', 'symbol', 'place', { minzoom: 8.5, filter: ['in', ['get', 'class'], ['literal', ['hamlet', 'suburb', 'isolated_dwelling']]], layout: txt(12), paint: halo() }),
      omt('l-village', 'symbol', 'place', { minzoom: 6, filter: ['==', ['get', 'class'], 'village'], layout: txt(z(6, 11, 12, 16)), paint: halo() }),
      omt('l-town', 'symbol', 'place', { filter: ['in', ['get', 'class'], ['literal', ['city', 'town']]], layout: txt(z(5, 13, 12, 20), { 'text-font': BOLD }), paint: halo() }),
      { id: 'b-label', type: 'symbol', source: 'towns', layout: { ...txt(13), 'text-field': ['get', 'n'] }, paint: halo() },
      { id: 'services', type: 'symbol', source: 'services', layout: { ...vis(false), 'icon-image': ['concat', 's-', ['get', 'k']], 'icon-size': z(6, .55, 11, 1), 'icon-padding': 0, 'symbol-sort-key': ['get', 'o'], 'text-field': ['step', ['zoom'], '', 7, ['get', 'l']], 'text-font': BOLD, 'text-size': 13, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-optional': true }, paint: halo() },
      { id: 'camps', type: 'symbol', source: 'camps', layout: { ...vis(false), 'icon-image': ['case', ['get', 'ok'], 's-camp', 'campq'], 'icon-size': z(5, .8, 10, 1.1), 'icon-allow-overlap': true, 'text-field': ['step', ['zoom'], '', 7.5, ['get', 'n']], 'text-font': FONT, 'text-size': 12.5, 'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-optional': true }, paint: halo() },
      { id: 'parks', type: 'symbol', source: 'parks', layout: { ...vis(false), 'icon-image': 'parking', 'icon-size': z(6, .65, 10, 1), 'icon-allow-overlap': true, 'text-field': ['step', ['zoom'], '', 9, ['get', 'n']], 'text-font': FONT, 'text-size': 12, 'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-optional': true }, paint: halo() },
      { id: 'cams', type: 'symbol', source: 'cams', minzoom: 6.8, layout: { ...vis(false), 'icon-image': 'cam', 'icon-size': z(6, .55, 11, 1), 'icon-padding': 1 } },
      { id: 'points', type: 'symbol', source: 'points', layout: { ...vis(false), 'icon-image': ['step', ['zoom'], ['case', ['get', 'ban'], 'closed', ''], 6.3, ['case', ['get', 'ban'], 'closed', 'warn']], 'icon-size': z(5, .45, 11, 1), 'icon-allow-overlap': true } },
      { id: 'wind', type: 'symbol', source: 'wind', filter: ['!', ['get', 'calm']], layout: { ...vis(false), 'icon-image': 'arrow', 'icon-rotate': ['+', ['get', 'd'], 180], 'icon-size': ['interpolate', ['linear'], ['get', 'f'], 0, .55, 20, 1.05], 'icon-padding': 9, 'text-field': ['get', 'l'], 'text-font': BOLD, 'text-size': 13, 'text-offset': [0, 1.25], 'text-anchor': 'top', 'symbol-sort-key': ['-', 0, ['get', 'f']] }, paint: { ...halo(), 'icon-color': C.ink } },
      { id: 'nums', type: 'symbol', source: 'wind', layout: { ...vis(false), 'text-field': ['get', 'l'], 'text-font': BOLD, 'text-size': 13, 'text-padding': 8, 'symbol-sort-key': ['get', 'o'] }, paint: halo() },
      { id: 'stations', type: 'symbol', source: 'stations', minzoom: 6, layout: { ...vis(false), 'icon-image': ['concat', 'st', ['get', 'lv']], 'text-field': ['get', 'l'], 'text-font': BOLD, 'text-size': 12, 'icon-padding': 1 }, paint: { 'text-color': ['match', ['get', 'lv'], 1, '#17303a', '#fff'] } },
      { id: 'stops', type: 'symbol', source: 'stops', layout: { 'icon-image': ['case', ['get', 'opt'], 'stopopt', 'stop'], 'icon-allow-overlap': true, 'text-allow-overlap': true, 'text-field': ['get', 'l'], 'text-font': BOLD, 'text-size': 13 }, paint: { 'text-color': ['case', ['get', 'opt'], '#4a3ba6', '#fff'] } },
      { id: 'car', type: 'symbol', source: 'car', layout: { 'icon-image': 'car', 'icon-allow-overlap': true } },
      { id: 'pin', type: 'symbol', source: 'pin', layout: { 'icon-image': 'pin', 'icon-anchor': 'bottom', 'icon-allow-overlap': true } },
      { id: 'me', type: 'symbol', source: 'me', layout: { 'icon-image': 'me', 'icon-allow-overlap': true, 'icon-ignore-placement': true } }
    ]
  };
}

/* ---------- dibujos: señales de servicio azules, como en la ruta ---------- */
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 2}" height="${h * 2}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const sq = (c, inner) => svg(28, 28, `<rect x="1.5" y="1.5" width="25" height="25" rx="5" fill="${c}" stroke="#fff" stroke-width="2"/>${inner}`);
const pen = w => `fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`, st = pen(2.2), BLUE = '#1457a8';
export const PICTO = {
  fuel: `<path ${st} d="M8.5 21V9a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 15.500 9v12M7.500 21h9M8.500 13h7M15.500 12h2v5.500a1.300 1.300 0 0 0 2.600 0V11l-2-2"/>`,
  toilets: `<circle cx="10" cy="8" r="1.900" fill="#fff"/><path ${st} d="M10 12v4.500M10 16.500V21M7.500 13h5"/><circle cx="18" cy="8" r="1.900" fill="#fff"/><path ${st} d="M18 12l-2.500 5h5zM18 17v4"/>`,
  supermarket: `<path ${st} d="M6.500 8h2.300l2 8.500h7.700L20.500 11H9.700"/><circle cx="12" cy="20" r="1.500" fill="#fff"/><circle cx="17.500" cy="20" r="1.500" fill="#fff"/>`,
  pool: `<path ${st} d="M6.500 17c1.500-1.500 3-1.500 4.500 0s3 1.500 4.500 0 3-1.500 5 0M6.500 21c1.500-1.500 3-1.500 4.500 0s3 1.500 4.500 0 3-1.500 5 0M10 13V8.500a1.800 1.800 0 0 1 3.500 0M16 13V8.500a1.800 1.800 0 0 1 3.500 0"/>`,
  camp: `<path ${st} d="M6.500 20.500 14 8l7.500 12.500zM14 14l-3.200 6.300M14 14l3.200 6.300"/>`,
  health: `<path ${pen(4)} d="M14 8v12M8 14h12"/>`
};
const IMGS = {
  campq: svg(28, 28, `<rect x="2" y="2" width="24" height="24" rx="5" fill="#fff" stroke="${BLUE}" stroke-width="2" stroke-dasharray="3 2.200"/>${PICTO.camp.replaceAll('#fff', BLUE)}`),
  parking: sq(BLUE, `<path ${pen(3)} d="M11 21V8h4.300a3.700 3.700 0 0 1 0 7.500H11"/>`),
  cam: sq('#17303a', `<path ${st} d="M7 11h2.500L11 8.800h6L18.500 11H21v8.500H7z"/><circle cx="14" cy="15" r="2.300" fill="none" stroke="#fff" stroke-width="2"/>`),
  warn: svg(30, 28, '<path d="M15 3 27.500 25h-25z" fill="#ffcf1f" stroke="#d3172f" stroke-width="3.200" stroke-linejoin="round"/><path d="M15 11v6.500M15 21v.3" stroke="#17303a" stroke-width="2.600" stroke-linecap="round"/>'),
  closed: svg(28, 28, '<circle cx="14" cy="14" r="11" fill="#ffcf1f" stroke="#d3172f" stroke-width="4.500"/>'),
  stop: svg(28, 28, '<circle cx="14" cy="14" r="12.500" fill="#4a3ba6" stroke="#fff" stroke-width="2"/>'),
  stopopt: svg(28, 28, '<circle cx="14" cy="14" r="12" fill="#fff" stroke="#4a3ba6" stroke-width="2.500" stroke-dasharray="3 2.200"/>'),
  car: sq('#4a3ba6', `<path ${st} d="M7.500 18.500v-4l2-5h9l2 5v4zM7.500 14.500h13M9.500 18.500v2M18.500 18.500v2"/>`),
  pin: svg(30, 40, '<path d="M15 38.500C15 38.500 27 24 27 14.500a12 12 0 0 0-24 0C3 24 15 38.500 15 38.500z" fill="#ffcf1f" stroke="#17303a" stroke-width="2.500"/><circle cx="15" cy="14.500" r="4.500" fill="#17303a"/>'),
  me: svg(26, 26, '<circle cx="13" cy="13" r="11" fill="#fff"/><circle cx="13" cy="13" r="8" fill="#4a3ba6"/>'),
  ...Object.fromEntries(['#2f9e6e', '#ffcf1f', '#e0671c', '#d3172f'].map((c, i) => ['st' + i, svg(28, 22, `<rect x="1.500" y="1.500" width="25" height="19" rx="9.500" fill="${c}" stroke="#fff" stroke-width="2"/>`)])),
  ...Object.fromEntries(Object.keys(PICTO).map(k => ['s-' + k, sq(k === 'health' ? '#c4152b' : BLUE, PICTO[k])]))
};
const toImg = s => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'data:image/svg+xml,' + encodeURIComponent(s); });
async function addImages() {
  const all = await Promise.all(Object.entries(IMGS).map(async ([k, s]) => [k, await toImg(s)]));
  for (const [k, i] of all) if (!map.hasImage(k)) map.addImage(k, i, { pixelRatio: 2 });
  if (!map.hasImage('shield')) map.addImage('shield', await toImg(svg(20, 16, '<rect x="1" y="1" width="18" height="14" rx="3" fill="#ffcf1f" stroke="#17303a" stroke-width="1.500"/>')), { pixelRatio: 2, stretchX: [[10, 30]], stretchY: [[10, 22]], content: [6, 5, 34, 27] });
  if (!map.hasImage('arrow')) { // máscara SDF para poder teñirla según el tema
    const n = 56, c = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = c.getContext('2d', { willReadFrequently: true });
    g.lineWidth = 7; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(28, 48); g.lineTo(28, 10); g.moveTo(14, 24); g.lineTo(28, 9); g.lineTo(42, 24); g.stroke();
    const d = g.getImageData(0, 0, n, n), out = new Uint8ClampedArray(n * n * 4), R = 8;
    const inside = (x, y) => x >= 0 && y >= 0 && x < n && y < n && d.data[(y * n + x) * 4 + 3] > 127;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const me = inside(x, y); let b = R;
      for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) if (inside(x + j, y + i) !== me) b = Math.min(b, Math.hypot(i, j));
      out[(y * n + x) * 4 + 3] = Math.max(0, Math.min(255, 191 + (me ? b : -b) * 255 / (R * 4) * 2));
    }
    map.addImage('arrow', { width: n, height: n, data: out }, { pixelRatio: 2, sdf: true });
  }
}

/* ---------- mapa ---------- */
let baseData = null, omtOk = false, ready = false;
export let map;
const data = {}, shown = {};
const mainBounds = [[-24.4, 63.3], [-13.6, 66.6]];
// contorno, glaciares y rutas principales incluidos en la app: se ven antes que las teselas y sin señal
async function loadBase() {
  try {
    const f = await (await fetch(abs('assets/iceland.json'))).json();
    const holes = f.features.filter(x => x.properties.k === 'land').map(x => x.geometry.coordinates[0]);
    baseData = FC([{ type: 'Feature', properties: { k: 'sea' }, geometry: { type: 'Polygon', coordinates: [[[-60, 50], [20, 50], [20, 75], [-60, 75], [-60, 50]], ...holes] } }, ...f.features.filter(x => x.properties.k !== 'land')]);
    if (ready) map.getSource('base')?.setData(baseData);
  } catch {}
}
export function initMap() {
  loadBase();
  map = new ml.Map({ container: 'map', style: style(), bounds: mainBounds, maxBounds: [[-62, 30], [24, 79]], minZoom: 3.6, maxZoom: 18, dragRotate: false, pitchWithRotate: false, attributionControl: false });
  map.touchZoomRotate.disableRotation();
  map.addControl(new ml.AttributionControl({ compact: true }), 'top-right');
  map.once('idle', () => document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  const setup = async () => {
    await addImages(); ready = true; baseVisible(); if (baseData) map.getSource('base')?.setData(baseData);
    for (const k in data) map.getSource(k)?.setData(data[k]);
    for (const k in shown) setVis(k, shown[k]);
    emit('mapstyle');
  };
  map.on('style.load', setup);
  map.on('sourcedata', e => { if (!omtOk && e.sourceId === 'omt' && e.tile) { omtOk = true; baseVisible(); } });
  map.on('error', () => {}); // sin señal las teselas fallan: queda la base
  map.on('click', onTap);
  map.on('moveend', () => emit('mapmove'));
  dark.addEventListener('change', () => { C = PAL[dark.matches ? 'dark' : 'light']; ready = false; omtOk = false; map.setStyle(style(), { diff: false }); });
}
function baseVisible() { if (ready) for (const l of ['b-sea', 'b-ice', 'b-road', 'b-label']) map.setLayoutProperty(l, 'visibility', omtOk ? 'none' : 'visible'); }
export function setData(k, features) { data[k] = FC(features); if (ready) map.getSource(k)?.setData(data[k]); }
function setVis(k, v) { shown[k] = v; if (ready && map.getLayer(k)) map.setLayoutProperty(k, 'visibility', v ? 'visible' : 'none'); }
// muestra solo las capas de la herramienta activa
const TOOL_LAYERS = ['alerts', 'alerts-line', 'nums', 'roads-mont', 'roads', 'roads-case', 'roads-closed', 'points', 'cams', 'field', 'wind', 'stations', 'parks', 'services', 'camps', 'trip', 'stops', 'route'];
export function showLayers(list) { TOOL_LAYERS.forEach(l => setVis(l, list.includes(l))); }

const HIT = ['pin', 'car', 'points', 'cams', 'parks', 'services', 'camps', 'stops', 'stations', 'roads', 'roads-mont'];
function onTap(e) {
  const { x, y } = e.point, layers = HIT.filter(l => map.getLayer(l) && shown[l] !== false);
  const f = map.queryRenderedFeatures([[x - 11, y - 11], [x + 11, y + 11]], { layers }).sort((a, b) => HIT.indexOf(a.layer.id) - HIT.indexOf(b.layer.id))[0];
  emit('maptap', { hit: f && { layer: f.layer.id, id: f.properties.id }, lat: e.lngLat.lat, lon: e.lngLat.lng });
}

/* ---------- capas ---------- */
export function drawRoads(only) {
  const list = only || live.roads || [];
  setData('roads', list.flatMap(r => (r.geo || []).filter(l => l.length > 1).map(l => line(l.map(c => [c[1], c[0]]), { id: r.id, color: r.color, sev: r.sev, mont: r.cls === 'mont' }))));
  setData('points', live.points.map((p, i) => pt(p, { id: i, ban: p.ban })));
  setData('cams', live.cams.map(c => pt(c, { id: c.id })));
}
export function drawStations() { setData('stations', live.stations.map((s, i) => pt(s, { id: i, l: String(spd(s.fg ?? s.f)), lv: windLvl(s.fg ?? s.f) }))); }
export const drawAlerts = list => setData('alerts', list.filter(a => a.poly.length > 2).map(a => ({ type: 'Feature', properties: { c: ['', '#e0b400', '#e0671c', '#d3172f'][a.color] }, geometry: { type: 'Polygon', coordinates: [a.poly.map(p => [p[1], p[0]])] } })));
export const drawParks = list => setData('parks', list.map((p, i) => pt(p, { id: i, n: p.n })));
// fuel: 'd' o 'b' escribe el precio debajo de cada estación; si no entran todos, ganan los más baratos
export const drawServices = (k, fuel) => setData('services', (live.services || []).map((s, i) => ({ s, i, v: fuel && s.gas ? s.gas[fuel] : null })).filter(x => x.s.k === k).map(x => pt(x.s, { id: x.i, k: x.s.k, o: x.v ?? (x.s.n ? 998 : 999), l: x.v == null ? '' : x.v.toFixed(1).replace('.', ',') })));
export const drawCamps = list => setData('camps', list.map(c => pt(c, { id: c.id, n: c.n, ok: !!c.ok })));
export const drawTrip = (lines, stops) => { setData('trip', lines.map(l => line(l.c, { on: l.on }))); setData('stops', stops.map(s => pt(s, { id: s.id, l: String(s.num), opt: !!s.opt }))); };
export const drawRoute = coords => setData('route', coords ? [line(coords)] : []);
export const drawPin = p => setData('pin', p ? [pt(p, {})] : []);
export const drawCar = p => setData('car', p && p.lat ? [pt(p, {})] : []);
export function drawMe(p) {
  setData('me', p ? [pt(p, {})] : []);
  const ring = []; if (p && p.acc > 30 && p.acc < 3000) for (let i = 0; i <= 40; i++) { const a = i / 40 * 2 * Math.PI, r = p.acc / 111320; ring.push([p.lon + r * Math.cos(a) / Math.cos(rad(p.lat)), p.lat + r * Math.sin(a)]); }
  setData('acc', ring.length ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }] : []);
}

/* ---------- campo de viento, lluvia o nubes ---------- */
// Cada modo devuelve [r,g,b,a] según el valor. Tranquilo = transparente: solo se pinta lo que importa.
const ramp = stops => v => {
  if (v <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) if (v < stops[i][0]) { const [a, x] = stops[i - 1], [b, y] = stops[i], k = (v - a) / (b - a); return x.map((c, j) => c + (y[j] - c) * k); }
  return stops[stops.length - 1][1];
};
const RAMP = {
  wind: ramp([[7, [255, 207, 31, 0]], [10, [255, 207, 31, 170]], [13, [250, 160, 30, 200]], [15, [226, 96, 28, 220]], [20, [211, 23, 47, 230]], [28, [120, 10, 70, 240]]]),
  gust: ramp([[9, [255, 207, 31, 0]], [13, [255, 207, 31, 170]], [18, [250, 160, 30, 200]], [22, [226, 96, 28, 220]], [25, [211, 23, 47, 230]], [35, [120, 10, 70, 240]]]),
  rain: ramp([[.05, [60, 130, 210, 0]], [.4, [60, 130, 210, 120]], [2, [30, 80, 190, 200]], [6, [70, 30, 150, 235]]]),
  snow: ramp([[.05, [150, 120, 240, 0]], [.3, [150, 120, 240, 140]], [1.5, [110, 70, 210, 215]], [4, [70, 20, 150, 240]]]),
  temp: ramp([[-15, [50, 60, 190, 225]], [-6, [80, 140, 230, 200]], [-1, [150, 190, 240, 130]], [.5, [235, 235, 230, 40]], [4, [250, 200, 130, 150]], [9, [240, 130, 50, 205]], [16, [200, 50, 40, 230]]]),
  sky: ramp([[0, [40, 200, 140, 205]], [30, [40, 200, 140, 120]], [60, [140, 155, 165, 60]], [100, [90, 105, 118, 190]]])
};
let cv; const cache = {};
const KEY = { wind: 'f', gust: 'g', rain: 'p', temp: 't', sky: 'c' };
const W = 110, H = 84, mercY = lat => Math.log(Math.tan(Math.PI / 4 + rad(lat) / 2));
export function drawField(mode, i) {
  const g = mode === 'gust' ? live.gust : live.grid; if (!g || i < 0 || !map) return;
  const from = mode === 'gust' ? 'gust' : 'grid'; let weights = cache[from];
  if (!weights || weights.n !== g.pts.length) { // pesos por píxel: se calculan una sola vez
    weights = cache[from] = { n: g.pts.length, w: [] };
    const y0 = mercY(BOX.n), y1 = mercY(BOX.s);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const m = y0 + (y1 - y0) * (y + .5) / H, lat = (2 * Math.atan(Math.exp(m)) - Math.PI / 2) * 180 / Math.PI, lon = BOX.w + (BOX.e - BOX.w) * (x + .5) / W;
      const l = []; let s = 0, near = 9;
      g.pts.forEach((p, k) => { const dx = (p.lon - lon) * .43, dy = p.lat - lat, d = dx * dx + dy * dy; near = Math.min(near, d); if (d < .7) { const q = 1 / (d * d + .002); l.push(k, q); s += q; } });
      weights.w.push({ l, s, a: Math.max(0, Math.min(1, (.62 - Math.sqrt(near)) * 4)) });
    }
  }
  cv ||= Object.assign(document.createElement('canvas'), { width: W, height: H });
  const cx = cv.getContext('2d'), im = cx.createImageData(W, H);
  const val = (key, w) => { let s = 0, q = 0; for (let k = 0; k < w.l.length; k += 2) { const v = g.pts[w.l[k]][key][i]; if (v != null) { s += v * w.l[k + 1]; q += w.l[k + 1]; } } return q ? s / q : null; };
  weights.w.forEach((w, k) => {
    if (!w.a || !w.s) return;
    let c; if (val(KEY[mode], w) == null) return;
    if (mode === 'rain') { const sn = RAMP.snow(val('s', w)), ra = RAMP.rain(val('p', w)); c = sn[3] >= ra[3] * .6 ? sn : ra; }
    else c = RAMP[mode](val(KEY[mode], w));
    im.data.set([c[0], c[1], c[2], c[3] * w.a], k * 4);
  });
  cx.putImageData(im, 0, 0);
  const src = map.getSource('field'); if (src) src.updateImage({ url: cv.toDataURL() });
  const k = KEY[mode];
  setData('wind', mode === 'wind' || mode === 'gust' ? g.pts.filter(p => p[k][i] != null).map(p => pt(p, { f: p[k][i], d: p.d[i] ?? 0, calm: p.d[i] == null, l: String(spd(p[k][i])) })) :
    mode === 'temp' ? g.pts.filter(p => p.t[i] != null).map(p => pt(p, { l: Math.round(p.t[i]) + '°', o: p.e > 500 ? 1 : 0 })) :
    mode === 'rain' ? g.pts.map(p => ({ p, v: (p.p[i] || 0) + (p.s[i] || 0) })).filter(x => x.v >= .2).map(({ p, v }) => pt(p, { l: v.toFixed(1).replace('.', ','), o: -v })) : []);
}

/* ---------- cámara ---------- */
export let padBottom = 0;
export const setPad = b => { padBottom = b; };
const pads = () => ({ top: 168, left: 14, right: 14, bottom: Math.min(padBottom + 30, innerHeight - 260) });
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const flyTo = (p, zoom) => map.easeTo({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), zoom || 0), offset: [0, -(padBottom - 60) / 2], duration: calm.matches ? 0 : 600 });
export function fit(coords, maxZoom = 12) {
  if (!coords.length) return;
  const b = new ml.LngLatBounds(coords[0], coords[0]); coords.forEach(c => b.extend(c));
  map.fitBounds(b, { padding: pads(), maxZoom, duration: calm.matches ? 0 : 600 });
}
export const zoomOut = z => { if (map.getZoom() > z + 1) map.easeTo({ zoom: z, duration: calm.matches ? 0 : 600 }); };
export const fitIceland = () => fit(mainBounds);
// parte del mapa que no tapa el panel
export function inView(p) { const q = map.project([p.lon, p.lat]); return q.x > 0 && q.y > 60 && q.x < innerWidth && q.y < innerHeight - padBottom; }
export const center = () => { const c = map.unproject([innerWidth / 2, (innerHeight - padBottom + 60) / 2]); return { lat: c.lat, lon: c.lng }; };

/* ---------- mapa sin señal ---------- */
// La clave de caché no lleva la versión de las teselas (igual que en sw.js), así lo descargado sirve aunque cambien.
export const tileKey = u => u.replace(/(\/planet\/)[^/]+(\/\d+\/\d+\/\d+)/, '$1v$2');
const TILES = 'isl-tiles-v3';
export async function downloadOffline(progress) {
  const tj = await fetch('https://tiles.openfreemap.org/planet'); if (!tj.ok) throw new Error('sin mapa');
  const cache = await caches.open(TILES); await cache.put('https://tiles.openfreemap.org/planet', tj.clone());
  const tpl = (await tj.json()).tiles[0], list = [];
  const X = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z), Y = (lat, z) => Math.floor((1 - mercY(lat) / Math.PI) / 2 * 2 ** z);
  for (let z = 4; z <= 10; z++) for (let x = X(-24.7, z); x <= X(-13.3, z); x++) for (let y = Y(66.7, z); y <= Y(63.2, z); y++) list.push(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y));
  let done = 0, bytes = 0, bad = 0; const q = list.slice();
  // OpenFreeMap pide como máximo 4 pedidos a la vez, 3000 teselas y 50 MB por descarga
  await Promise.all([0, 1, 2, 3].map(async () => {
    while (q.length && bytes < 48e6) {
      const u = q.shift(), k = tileKey(u);
      try { const hit = await cache.match(k); if (!hit) { const r = await fetch(u); if (!r.ok) throw 0; const b = await r.blob(); bytes += b.size; await cache.put(k, new Response(b, { headers: { "Content-Type": "application/x-protobuf" } })); } } catch { bad++; }
      progress(++done / list.length);
    }
  }));
  navigator.storage?.persist?.();
  if (bad + q.length > list.length * .03) throw new Error('incompleto');
  return bytes;
}
export { km, SERV };
