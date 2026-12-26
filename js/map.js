// Mapa: estilo propio sobre teselas vectoriales de OpenFreeMap, con una base mínima incluida en la app.
import { $, emit, on, km, rad, windLvl, spd, store } from './core.js';
import { live, SERV } from './feeds.js';
import { BOX, W, H } from './grid.js';

const dark = matchMedia('(prefers-color-scheme: dark)');
const PAL = {
  light: { land: '#e6ebdf', sea: '#a9c9d6', ice: '#fbfdfd', green: '#d5dfc6', town: '#d9d5cc', road: '#ffffff', roadCase: '#b3b9ad', minor: '#f6f7f2', ink: '#17303a', halo: '#f3f6ee', seaInk: '#3d6f84', me: '#4a3ba6', coast: '#24414b' },
  dark: { land: '#22363b', sea: '#122831', ice: '#46606a', green: '#263d3b', town: '#31454a', road: '#6c8188', roadCase: '#1a2c31', minor: '#40565c', ink: '#eaf1ee', halo: '#1a2c31', seaInk: '#7fa5b4', me: '#b7abff', coast: '#0b1c22' }
};
export let C = PAL[dark.matches ? 'dark' : 'light'];
const FONT = ['Overpass Semi'], BOLD = ['Overpass Heavy'];
// número y, debajo, de quién es. Con el país entero a la vista, solo ocho nombres; más cerca, los pueblos y las paradas; desde zoom 7, todas las estaciones
const withName = k => ['format', ['get', 'l'], {}, ['case', ['<=', ['get', 'r'], k], ['concat', '\n', ['get', 'n']], ''], { 'font-scale': .7, 'text-font': ['literal', FONT] }], NAMED = ['step', ['zoom'], withName(0), 6, withName(1), 7, withName(2)];
const abs = p => new URL('../' + p, import.meta.url).href;
// MapLibre (270 KB y sus estilos) baja aparte: el estado de rutas del panel no lo espera. Con mala señal se insiste hasta que llegue
const again = async (f, n = 0) => { try { return await f(n); } catch { await new Promise(ok => setTimeout(ok, 3000)); return again(f, n + 1); } };
// Al volver a abrir, todo está en el teléfono: primero sale lo guardado (panel y primer dibujo) y después arranca MapLibre, que ocupa el procesador un buen rato
const saved = navigator.serviceWorker?.controller && new Promise(ok => { on('roads', () => { if (live.roads?.some(r => r.geo)) setTimeout(ok, 60); }); setTimeout(ok, 1500); });
const lib = Promise.all([again(async n => { await saved; return import('../vendor/maplibre-gl.mjs' + (n ? '?' + n : '')); }), again(() => new Promise((onload, onerror) => $('link[rel=stylesheet]').before(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: abs('vendor/maplibre-gl.css'), onload, onerror }))))]).then(l => l[0]);
const FC = f => ({ type: 'FeatureCollection', features: f || [] });
const pt = (p, props) => ({ type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } });
const line = (coords, props) => ({ type: 'Feature', properties: props || {}, geometry: { type: 'LineString', coordinates: coords } });

export const TOWNS = [['Reykjavík', 64.146, -21.94], ['Keflavík (aeropuerto)', 63.985, -22.605], ['Selfoss', 63.933, -21.003], ['Vík', 63.419, -19.006], ['Kirkjubæjarklaustur', 63.79, -18.058], ['Höfn', 64.254, -15.208], ['Egilsstaðir', 65.265, -14.395], ['Mývatn (Reykjahlíð)', 65.642, -16.91], ['Húsavík', 66.045, -17.338], ['Akureyri', 65.684, -18.09], ['Blönduós', 65.66, -20.28], ['Borgarnes', 64.538, -21.92], ['Stykkishólmur', 65.075, -22.73], ['Ísafjörður', 66.075, -23.135]].map(t => ({ n: t[0], lat: t[1], lon: t[2] }));

const empty = () => ({ type: 'geojson', data: FC() });
// lienzo del mapa del clima: MapLibre lo toma del documento por su id
const cv = Object.assign(document.createElement('canvas'), { id: 'fieldcv', width: W, height: H, hidden: true }); document.body.append(cv);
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
      terrain: { type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 11, tiles: ['https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'], bounds: [-25, 63, -13, 67], attribution: '<a href="https://registry.opendata.aws/terrain-tiles/">Relieve: Terrain Tiles</a>' },
      field: { type: 'canvas', canvas: 'fieldcv', animate: false, coordinates: [[BOX.w, BOX.n], [BOX.e, BOX.n], [BOX.e, BOX.s], [BOX.w, BOX.s]] },
      roads: empty(), points: empty(), alerts: empty(), cams: empty(), wind: empty(), stations: empty(), parks: empty(), services: empty(), camps: empty(), trip: empty(), stops: empty(), route: empty(), sel: empty(), me: empty(), acc: empty(), car: empty(), pin: empty()
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': C.land } },
      omt('ice', 'fill', 'landcover', { filter: ['==', ['get', 'class'], 'ice'], paint: { 'fill-color': C.ice } }),
      omt('green', 'fill', 'landcover', { filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'wetland', 'farmland']]], paint: { 'fill-color': C.green, 'fill-opacity': .7 } }),
      omt('town', 'fill', 'landuse', { filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'industrial', 'retail']]], paint: { 'fill-color': C.town } }),
      { id: 'b-ice', type: 'fill', source: 'base', filter: ['==', ['get', 'k'], 'ice'], paint: { 'fill-color': C.ice } },
      { id: 'b-sea', type: 'fill', source: 'base', filter: ['==', ['get', 'k'], 'sea'], paint: { 'fill-color': C.sea } },
      omt('water', 'fill', 'water', { paint: { 'fill-color': C.sea } }),
      { id: 'field', type: 'raster', source: 'field', layout: vis(false), paint: { 'raster-opacity': .92, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } },
      { id: 'hill', type: 'hillshade', source: 'terrain', layout: vis(false), paint: { 'hillshade-exaggeration': .42, 'hillshade-shadow-color': '#33454c', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#33454c' } },
      omt('glacier', 'line', 'landcover', { filter: ['==', ['get', 'class'], 'ice'], layout: vis(false), paint: { 'line-color': C.coast, 'line-width': .7, 'line-opacity': .6 } }),
      omt('coast', 'line', 'water', { layout: vis(false), paint: { 'line-color': C.coast, 'line-width': z(4, .7, 10, 1.6) } }),
      omt('river', 'line', 'waterway', { minzoom: 8, paint: { 'line-color': C.sea, 'line-width': z(8, .5, 14, 2.5) } }),
      { id: 'b-road', type: 'line', source: 'base', filter: ['==', ['get', 'k'], 'road'], paint: { 'line-color': C.roadCase, 'line-width': z(5, .8, 10, 3) } },
      omt('path', 'line', 'transportation', { minzoom: 11, filter: ['in', ['get', 'class'], ['literal', ['track', 'path']]], paint: { 'line-color': C.roadCase, 'line-width': 1.2, 'line-dasharray': [3, 2] } }),
      omt('minor', 'line', 'transportation', { minzoom: 9, filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'tertiary']]], layout: { 'line-cap': 'round' }, paint: { 'line-color': C.minor, 'line-width': z(9, .6, 16, 9) } }),
      omt('road-case', 'line', 'transportation', { filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]], layout: { 'line-cap': 'round' }, paint: { 'line-color': C.roadCase, 'line-width': z(5, 1.4, 10, 5, 16, 18) } }),
      omt('road', 'line', 'transportation', { filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]], layout: { 'line-cap': 'round' }, paint: { 'line-color': C.road, 'line-width': z(5, .6, 10, 3, 16, 14) } }),
      omt('building', 'fill', 'building', { minzoom: 14, paint: { 'fill-color': C.roadCase, 'fill-opacity': .6 } }),
      // llenas las que rigen a la hora elegida; las de otra hora, solo el borde punteado
      { id: 'alerts', type: 'fill', source: 'alerts', filter: ['get', 'on'], layout: vis(false), paint: { 'fill-color': ['get', 'c'], 'fill-opacity': .24 } },
      { id: 'alerts-case', type: 'line', source: 'alerts', filter: ['get', 'on'], layout: vis(false), paint: { 'line-color': '#17303a', 'line-width': 5.5, 'line-opacity': .8 } },
      { id: 'alerts-line', type: 'line', source: 'alerts', filter: ['get', 'on'], layout: vis(false), paint: { 'line-color': ['get', 'c'], 'line-width': 3 } },
      { id: 'alerts-off-case', type: 'line', source: 'alerts', filter: ['!', ['get', 'on']], layout: vis(false), paint: { 'line-color': '#17303a', 'line-width': 4.5, 'line-dasharray': [1.11, .89], 'line-opacity': .6 } },
      { id: 'alerts-off', type: 'line', source: 'alerts', filter: ['!', ['get', 'on']], layout: vis(false), paint: { 'line-color': ['get', 'c'], 'line-width': 2.5, 'line-dasharray': [2, 1.6] } },
      { id: 'trip', type: 'line', source: 'trip', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.me, 'line-width': ['case', ['get', 'on'], 5, 2.5], 'line-opacity': ['case', ['get', 'on'], .95, .45] } },
      { id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.ink, 'line-width': z(5, 7, 12, 14), 'line-opacity': .9 } },
      { id: 'sel', type: 'line', source: 'sel', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.me, 'line-width': z(5, 10.6, 12, 15) } }, // el tramo abierto: 4 px de cada lado de la línea de color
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
      { id: 'wind', type: 'symbol', source: 'wind', filter: ['!', ['get', 'calm']], layout: { ...vis(false), 'icon-image': 'arrow', 'icon-rotate': ['+', ['get', 'd'], 180], 'icon-size': ['interpolate', ['linear'], ['get', 'f'], 0, .55, 20, 1.05], 'icon-padding': 9, 'text-field': NAMED, 'text-font': BOLD, 'text-size': 13, 'text-offset': [0, 1.25], 'text-anchor': 'top', 'symbol-sort-key': ['case', ['==', ['get', 'r'], 0], -999, ['-', 0, ['get', 'f']]] }, paint: { ...halo(), 'icon-color': C.ink } },
      { id: 'nums', type: 'symbol', source: 'wind', filter: ['!=', ['get', 'r'], 0], layout: { ...vis(false), 'text-field': NAMED, 'text-font': BOLD, 'text-size': 15, 'text-line-height': 1.05, 'text-anchor': 'top', 'text-offset': [0, .55], 'text-padding': 5, 'symbol-sort-key': ['get', 'o'] }, paint: halo() },
      // los ocho lugares de referencia, en su propia capa, arriba: el orden de llegada solo vale dentro de cada pedazo del mapa
      { id: 'nums-top', type: 'symbol', source: 'wind', filter: ['==', ['get', 'r'], 0], layout: { ...vis(false), 'text-field': NAMED, 'text-font': BOLD, 'text-size': 15, 'text-line-height': 1.05, 'text-anchor': 'top', 'text-offset': [0, .55], 'text-padding': 5, 'symbol-sort-key': ['get', 'o'] }, paint: halo() },
      { id: 'stations', type: 'symbol', source: 'stations', minzoom: 3, layout: { ...vis(false), 'icon-image': ['concat', 'st', ['get', 'lv'], ['case', ['get', 'on'], 'on', '']], 'icon-size': ['case', ['get', 'on'], 1.3, 1], 'icon-offset': ['case', ['get', 'up'], ['literal', [0, -19]], ['literal', [0, 0]]], 'text-offset': ['case', ['get', 'up'], ['literal', [0, -1.65]], ['literal', [0, 0]]], 'text-field': ['get', 'l'], 'text-font': BOLD, 'text-size': ['case', ['get', 'on'], 15, 12], 'icon-padding': 1, 'symbol-sort-key': ['case', ['get', 'on'], 0, 1] }, paint: { 'text-color': ['match', ['get', 'lv'], 1, '#17303a', '#fff'] } },
      { id: 'stops', type: 'symbol', source: 'stops', layout: { 'icon-image': ['case', ['get', 'opt'], 'stopopt', 'stop'], 'icon-allow-overlap': true, 'text-allow-overlap': true, 'text-field': ['get', 'l'], 'text-font': BOLD, 'text-size': 13 }, paint: { 'text-color': ['case', ['get', 'opt'], '#4a3ba6', '#fff'] } },
      { id: 'car', type: 'symbol', source: 'car', layout: { 'icon-image': 'car', 'icon-allow-overlap': true } },
      { id: 'pin', type: 'symbol', source: 'pin', layout: { 'icon-image': 'pin', 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'text-field': ['get', 'l'], 'text-font': BOLD, 'text-size': 17, 'text-anchor': 'bottom', 'text-offset': [0, -2.5], 'text-allow-overlap': true }, paint: { ...halo(), 'text-halo-width': 2.2 } },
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
  ...Object.fromEntries(['#2f9e6e', '#ffcf1f', '#e0671c', '#d3172f', '#2368c9', '#8a5a2b'].flatMap((c, i) => [['', '#fff', 2], ['on', '#4a3ba6', 3]].map(([k, b, w]) => ['st' + i + k, svg(28, 22, `<rect x="1.500" y="1.500" width="25" height="19" rx="9.500" fill="${c}" stroke="${b}" stroke-width="${w}"/>`)]))),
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
let baseData = null, omtOk = false, tiled = false, ready = false;
export let map;
const data = {}, shown = {};
const mainBounds = [[-24.4, 63.3], [-13.6, 66.6]];
// contorno, glaciares y rutas principales incluidos en la app: se ven antes que las teselas y sin señal
async function loadBase() {
  try {
    const f = await (await fetch(abs('assets/iceland.json'))).json();
    const holes = f.features.filter(x => x.properties.k === 'land').map(x => x.geometry.coordinates[0]);
    baseData = FC([{ type: 'Feature', properties: { k: 'sea' }, geometry: { type: 'Polygon', coordinates: [[[-60, 50], [20, 50], [20, 75], [-60, 75], [-60, 50]], ...holes] } }, ...f.features.filter(x => x.properties.k !== 'land')]);
    if (ready) map.getSource('base')?.setData(baseData); sketch();
  } catch {}
}
// Cámara de reserva hasta que arranca MapLibre: hace sus mismas cuentas (Mercator, mundo de 512 px), así el panel ya sabe qué se ve y a qué distancia, y el mapa nace en esa posición
function stub() {
  const el = $('#map'), hold = el.appendChild(document.createElement('i')), calls = []; let z = 5, x = 0, y = 0;
  const side = () => 512 * 2 ** z, at = ([lon, lat]) => [(lon + 180) / 360, (1 - mercY(lat) / Math.PI) / 2], mx = () => el.clientWidth / 2, my = () => el.clientHeight / 2;
  const unproject = ([a, b]) => ({ lng: (x + (a - mx()) / side()) * 360 - 180, lat: (2 * Math.atan(Math.exp(Math.PI * (1 - 2 * (y + (b - my()) / side())))) - Math.PI / 2) * 180 / Math.PI });
  return {
    unproject, getZoom: () => z, getCenter: () => unproject([mx(), my()]),
    project: c => { const [a, b] = at(c); return { x: mx() + (a - x) * side(), y: my() + (b - y) * side() }; },
    easeTo({ center, zoom = z, offset = [0, 0] }) { if (center) [x, y] = at(center); z = zoom; x -= offset[0] / side(); y -= offset[1] / side(); box = null; sketch(); },
    fitBounds([so, ne], { padding: p, maxZoom }) {
      const [a, d] = at(so), [c, b] = at(ne); z = Math.min(maxZoom, Math.log2(Math.min((el.clientWidth - p.left - p.right) / (c - a), (el.clientHeight - p.top - p.bottom) / (d - b)) / 512));
      x = (a + c) / 2 + (p.right - p.left) / 2 / side(); y = (b + d) / 2 + (p.bottom - p.top) / 2 / side(); box = null; sketch();
    },
    // lo que se pida antes de tiempo (avisos, el lienzo del viento) pasa al mapa de verdad
    on: (...a) => { calls.push(['on', ...a]); }, once: (...a) => { calls.push(['once', ...a]); }, getSource() {}, getLayer() {}, isSourceLoaded: () => false, areTilesLoaded: () => false, getCanvas: () => hold,
    pass(to) { calls.forEach(([f, ...a]) => to[f](...a)); while (hold.nextSibling && hold.nextSibling !== to.getCanvasContainer()) to.getCanvas().after(hold.nextSibling); hold.remove(); }
  };
}
/* ---------- primer dibujo ---------- */
// MapLibre tarda en arrancar y arma el mapa por mosaicos. Hasta que termina, un lienzo común muestra lo mismo: la base y el estado de rutas, con los mismos colores y en el mismo lugar. Se saca cuando el mapa ya lo pintó, o apenas alguien lo mueve
let early = null, draft = null, turn = 0, inked = '';
// un cuadro después, para que el panel con el estado salga primero; y solo si cambió algo
const sketch = () => { if (draft && !turn) turn = requestAnimationFrame(() => setTimeout(() => { turn = 0; if (!draft || !baseData) return; const now = [shown.roads, early.getZoom(), early.getCenter().lng, ...[...roads].map(([id, r]) => id + r.color + r.geo.length)].join(); if (now !== inked) { inked = now; ink(); } })); };
const unsketch = () => { draft?.remove(); draft = null; };
function ink() {
  const w = draft.clientWidth, h = draft.clientHeight, r = Math.min(devicePixelRatio || 1, 2), zoom = early.getZoom(), g = draft.getContext('2d'); draft.width = w * r; draft.height = h * r; g.scale(r, r); g.lineJoin = 'round';
  const wide = (a, y, b, x) => y + (x - y) * Math.max(0, Math.min(1, (1.5 ** (zoom - a) - 1) / (1.5 ** (b - a) - 1))); // igual que z()
  // cada punto se proyecta una sola vez; se saltean los que caen casi encima del anterior, también entre pedazos seguidos de una misma ruta
  const o = early.project([0, 0]), k = early.project([360, 0]).x - o.x, line = (p, l, x, y) => { for (let i = 0, n = l.length - 1; i <= n; i++) { const c = l[i], X = o.x + c[x] / 360 * k, Y = o.y - mercY(c[y]) / Math.PI / 2 * k; if (i < n && Math.abs(X - p.a) + Math.abs(Y - p.b) < 2) continue; p.a = X; p.b = Y; i ? p.lineTo(X, Y) : p.moveTo(X, Y); } };
  const base = {}; for (const { properties: { k }, geometry: { type, coordinates: c } } of baseData.features) for (const l of type === 'Polygon' ? c : [c]) line(base[k] ||= new Path2D(), l, 0, 1);
  const stroke = (p, color, width, dash = [], cap = 'butt') => { g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash.map(d => d * width)); g.lineCap = cap; g.stroke(p); };
  g.fillStyle = C.land; g.fillRect(0, 0, w, h); g.fillStyle = C.ice; g.fill(base.ice, 'evenodd'); g.fillStyle = C.sea; g.fill(base.sea, 'evenodd'); stroke(base.road, C.roadCase, wide(5, .8, 10, 3));
  if (shown.roads === false || !roads.size) return;
  const by = new Map(), shut = new Path2D(); let mont = null; // un trazo por color, de lo menos a lo más grave
  for (const q of [...roads.values()].sort((a, b) => a.sev - b.sev)) { if (q.mont) mont ||= [new Path2D(), q.color]; else if (!by.has(q.color)) by.set(q.color, new Path2D()); for (const l of q.geo) { line(q.mont ? mont[0] : by.get(q.color), l, 1, 0); if (q.sev >= 8 && !q.mont) line(shut, l, 1, 0); } }
  if (mont && zoom >= 5.2) { g.globalAlpha = .75; stroke(...mont, wide(5, .8, 12, 3), [3, 2]); g.globalAlpha = 1; }
  for (const p of by.values()) stroke(p, C.halo, wide(5, 4, 12, 10.5), [], 'round');
  for (const [c, p] of by) stroke(p, c, wide(5, 2.6, 12, 7), [], 'round');
  stroke(shut, '#fff', wide(5, .8, 12, 2.6), [2, 2]);
}
export async function initMap() {
  early = map = stub(); draft = $('#map').appendChild(Object.assign(document.createElement('canvas'), { style: `position:absolute;inset:0;width:100%;height:100%;pointer-events:none;background:${C.sea}` })); loadBase();
  const ml = await lib; ml.setWorkerUrl(abs('vendor/maplibre-gl-worker.mjs')); C = PAL[dark.matches ? 'dark' : 'light'];
  map = new ml.Map({ container: 'map', style: style(), center: early.getCenter(), zoom: early.getZoom(), maxBounds: [[-62, 30], [24, 79]], minZoom: 3.6, maxZoom: 18, dragRotate: false, pitchWithRotate: false, attributionControl: false, transformRequest: noteTile });
  early.pass(map); $('#map').append(draft); map.touchZoomRotate.disableRotation();
  map.on('movestart', unsketch); for (const e of ['move', 'resize']) map.on(e, () => { box = null; });
  const due = Date.now() + 3000, done = () => { if (ready && (laid.size || Date.now() > due) && ['base', 'roads'].every(k => map.isSourceLoaded(k))) { map.off('render', done); unsketch(); } }; map.on('render', done); map.once('idle', unsketch);
  map.addControl(new ml.AttributionControl({ compact: true }), 'top-right');
  map.once('idle', () => document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  const setup = async () => {
    // con toda la isla a la vista, el mapa pide también el Atlántico al sur (y con él las Islas Británicas: 400 KB). Mientras lo tape el panel, no se baja
    const src = map.getSource('omt'), has = src.hasTile.bind(src);
    src.hasTile = id => { const { z, y } = id.canonical; return has(id) && (z > 4 || map.project([0, Math.atan(Math.sinh(Math.PI * (1 - y / 2 ** (z - 1)))) * 180 / Math.PI]).y < innerHeight - padBottom); };
    await addImages(); ready = true; baseVisible(); if (baseData) map.getSource('base')?.setData(baseData);
    laid = new Map(); for (const k in sent) delete sent[k]; for (const k in data) push(k);
    for (const k in shown) setVis(k, shown[k]);
    emit('mapstyle');
  };
  map.on('style.load', setup);
  map.on('sourcedata', e => { if (e.sourceId !== 'omt' || omtOk) return; tiled ||= !!e.tile; if (tiled && map.isSourceLoaded('omt')) { omtOk = true; baseVisible(); } });
  map.on('error', () => {}); // sin señal las teselas fallan: queda la base
  map.on('click', onTap);
  map.on('moveend', () => emit('mapmove'));
  map.on('idle', () => { emit('mapidle'); keepTiles(); });
  map.on('movestart', e => { if (e.originalEvent) { last = null; touched = Date.now(); } });
  dark.addEventListener('change', () => { C = PAL[dark.matches ? 'dark' : 'light']; ready = omtOk = tiled = false; unsketch(); map.setStyle(style(), { diff: false }); });
}
// Primera visita: los mosaicos bajan antes de que haya service worker y no quedarían guardados. Cuando ya está, se le piden de nuevo: salen de la memoria del navegador, sin gastar señal
const loose = new Set(), sw = navigator.serviceWorker;
function noteTile(url) { if (!sw?.controller && /openfreemap|elevation-tiles/.test(url)) loose.add(url); }
export function keepTiles() { if (sw?.controller) for (const u of loose) { loose.delete(u); fetch(u, { cache: 'force-cache' }).catch(() => {}); } }
function baseVisible() { if (ready) for (const l of ['b-sea', 'b-ice', 'b-road', 'b-label']) map.setLayoutProperty(l, 'visibility', omtOk ? 'none' : 'visible'); }
// pasarle datos al mapa es lo más caro del hilo principal: no se repite lo que ya tiene, y lo de otras pantallas espera a que se abran
const sent = {}, NONE = JSON.stringify(FC()), LATER = ['stations', 'services', 'camps', 'parks'];
export function setData(k, features) { data[k] = FC(features); push(k); }
function push(k) {
  const src = ready && map.getSource(k); if (!src || LATER.includes(k) && shown[k] === false) return; if (k === 'roads') return pushRoads(src);
  const s = JSON.stringify(data[k]); if (s !== (sent[k] ?? NONE)) { sent[k] = s; src.setData(data[k]); }
}
// el trazado (17 mil puntos) va una sola vez; después, solo los tramos que cambiaron de estado
let roads = new Map(), laid = new Map();
const LOOK = ['color', 'sev', 'mont'], shape = r => ({ type: 'MultiLineString', coordinates: r.geo.map(l => l.map(c => [c[1], c[0]])) });
const same = (a, b) => a === b || a.length === b.length && a.every((l, i) => l.length === b[i].length && l.every((c, j) => c[0] === b[i][j][0] && c[1] === b[i][j][1]));
function pushRoads(src) {
  const add = [], update = [], remove = [...laid.keys()].filter(id => !roads.has(id));
  for (const [id, r] of roads) {
    const o = laid.get(id); if (!o) { add.push({ type: 'Feature', id, properties: { id, color: r.color, sev: r.sev, mont: r.mont }, geometry: shape(r) }); continue; }
    const diff = LOOK.filter(k => o[k] !== r[k]), moved = !same(o.geo, r.geo);
    if (diff.length || moved) update.push({ id, addOrUpdateProperties: diff.map(key => ({ key, value: r[key] })), ...(moved && { newGeometry: shape(r) }) });
  }
  if (!laid.size && add.length) src.setData(FC(add)); else if (add.length + update.length + remove.length) src.updateData({ add, update, remove });
  laid = roads;
}
// el relieve pesa 500 KB y es adorno: la primera vez espera a los datos (o 8 s). Una vez guardado en el teléfono sale junto con lo demás
let hill = store.get('hill', 0), hillWait = 0;
export function relief() { clearTimeout(hillWait); if (hill === 0) { hill = -1; if (hillWait) setVis('hill', shown.hill); } }
function setVis(k, v) {
  shown[k] = v; if (k === 'hill' && v && hill === 0) { hillWait ||= setTimeout(relief, 8000); v = false; }
  if (ready && map.getLayer(k)) map.setLayoutProperty(k, 'visibility', v ? 'visible' : 'none');
  if (k === 'hill' && v && hill < 0) map.once('idle', () => { if (hill < 0 && shown.hill && map.isSourceLoaded('terrain')) store.set('hill', hill = 1); });
}
// muestra solo las capas de la herramienta activa
const TOOL_LAYERS = ['alerts', 'alerts-case', 'alerts-line', 'alerts-off-case', 'alerts-off', 'nums', 'nums-top', 'roads-mont', 'roads', 'roads-case', 'roads-closed', 'points', 'cams', 'field', 'hill', 'glacier', 'coast', 'wind', 'stations', 'parks', 'services', 'camps', 'trip', 'stops', 'route'];
export function showLayers(list) { TOOL_LAYERS.forEach(l => setVis(l, list.includes(l))); LATER.forEach(k => { if (shown[k] && data[k]) push(k); }); }

const HIT = ['pin', 'car', 'points', 'cams', 'parks', 'services', 'camps', 'stops', 'stations'], LINES = ['roads', 'roads-mont'];
// distancia en la pantalla entre el dedo y un ícono, o el punto más cercano de una línea
function gap({ geometry: g, layer }, { x, y }) {
  const at = c => { const p = map.project(c); return [p.x - x, p.y - y]; };
  if (g.type === 'Point') { const [a, b] = at(g.coordinates); return Math.hypot(a, b - (layer.id === 'pin' ? 20 : 0)); }
  let d = 1e9; for (const l of g.type === 'LineString' ? [g.coordinates] : g.coordinates) l.map(at).forEach(([a, b], i, o) => { const [p, q] = o[i - 1] || [a, b], u = a - p, v = b - q, n = u * u + v * v, t = n ? Math.max(0, Math.min(1, -(p * u + q * v) / n)) : 0; d = Math.min(d, Math.hypot(p + t * u, q + t * v)); });
  return d;
}
// Un ícono gana solo a menos de 16 px de su centro. Si no, la línea más cercana: `roads` trae también las que quedaron a menos de 6 px de ella
function onTap(e) {
  const { x, y } = e.point, under = (list, r) => map.queryRenderedFeatures([[x - r, y - r], [x + r, y + r]], { layers: list.filter(l => map.getLayer(l) && shown[l] !== false) }).map(f => ({ layer: f.layer.id, id: f.properties.id, d: gap(f, e.point) })).sort((a, b) => a.d - b.d || list.indexOf(a.layer) - list.indexOf(b.layer));
  const icon = under(HIT, 11)[0], lines = under(LINES, 18), hit = icon && (icon.d < 16 || !lines.length) ? icon : lines[0];
  emit('maptap', { hit, roads: [...new Set(lines.filter(l => l.d < lines[0].d + 6).map(l => l.id))], lat: e.lngLat.lat, lon: e.lngLat.lng, closer: map.getZoom() < 6 && (() => map.easeTo({ zoom: Math.max(6, map.getZoom() + 2), around: e.lngLat, duration: ms() }, { originalEvent: e.originalEvent })) });
}

/* ---------- capas ---------- */
export function drawRoads(only, ok = () => true) {
  roads = new Map((only || live.roads || []).map(r => [r.id, { color: r.color, sev: r.sev, mont: r.cls === 'mont', geo: (r.geo || []).filter(l => l.length > 1) }]).filter(([, r]) => r.geo.length)); setData('roads'); sketch();
  setData('points', live.points.map((p, i) => ({ p, i })).filter(x => ok(x.p)).map(({ p, i }) => pt(p, { id: i, ban: p.ban })));
  setData('cams', live.cams.filter(ok).map(c => pt(c, { id: c.id })));
}
// con más de una hora, una medición ya no es "ahora": con temporal, a los 40 minutos el nivel de peligro cambió 3 de cada 10 veces
export const isNow = s => Date.now() - s.time < 36e5;
// lo medido: la ráfaga, o la temperatura con azul bajo cero. `sel`: la estación elegida, que va más grande, con borde violeta y, si estás al lado, corrida para que tu punto no la tape. Sin datos nuevos de quién pide, queda como estaba
let how = [false, null];
export function drawStations(temp = how[0], sel = how[1]) {
  how = [temp, sel]; const on = s => !!sel && s.lat === sel.lat && s.lon === sel.lon, tag = (s, i) => ({ id: i, on: on(s), up: on(s) && !!sel.up });
  setData('stations', live.stations.map((s, i) => ({ s, i })).filter(x => isNow(x.s) && (!temp || x.s.t != null)).map(({ s, i }) => pt(s, temp ? { ...tag(s, i), l: Math.round(s.t) + '°', lv: s.t <= 0 ? 4 : 5 } : { ...tag(s, i), l: String(spd(s.fg ?? s.f)), lv: windLvl(s.fg ?? s.f) })));
}
// `on`: rige a la hora que muestra el mapa. Las más graves se dibujan últimas, para que ninguna quede tapada
export const drawAlerts = list => setData('alerts', list.filter(a => a.poly.length > 2).sort((a, b) => a.color - b.color).map(a => ({ type: 'Feature', properties: { on: !!a.on, c: ['', '#e0b400', '#e0671c', '#d3172f'][a.color] }, geometry: { type: 'Polygon', coordinates: [a.poly.map(p => [p[1], p[0]])] } })));
export const drawParks = list => setData('parks', list.map((p, i) => pt(p, { id: i, n: p.n })));
// fuel: 'd' o 'b' escribe el precio debajo de cada estación; si no entran todos, ganan los más baratos
export const drawServices = (k, fuel) => setData('services', (live.services || []).map((s, i) => ({ s, i, v: fuel && s.gas ? s.gas[fuel] : null })).filter(x => x.s.k === k).map(x => pt(x.s, { id: x.i, k: x.s.k, o: x.v ?? (x.s.n ? 998 : 999), l: x.v == null ? '' : x.v.toFixed(1).replace('.', ',') })));
export const drawCamps = list => setData('camps', list.map(c => pt(c, { id: c.id, n: c.n, ok: !!c.ok })));
export const drawTrip = (lines, stops) => { setData('trip', lines.map(l => line(l.c, { on: l.on }))); setData('stops', stops.map(s => pt(s, { id: s.id, l: String(s.num), opt: !!s.opt }))); };
export const drawSel = r => setData('sel', r ? (r.geo || []).filter(l => l.length > 1).map(l => line(l.map(c => [c[1], c[0]]))) : []);
export const drawRoute = coords => setData('route', coords ? [line(coords)] : []);
export const drawPin = p => setData('pin', p ? [pt(p, { l: p.l || '' })] : []);
export const drawCar = p => setData('car', p && p.lat ? [pt(p, {})] : []);
export function drawMe(p) {
  setData('me', p ? [pt(p, {})] : []);
  const ring = []; if (p && p.acc > 30 && p.acc < 3000) for (let i = 0; i <= 40; i++) { const a = i / 40 * 2 * Math.PI, r = p.acc / 111320; ring.push([p.lon + r * Math.cos(a) / Math.cos(rad(p.lat)), p.lat + r * Math.sin(a)]); }
  setData('acc', ring.length ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }] : []);
}

/* ---------- mapa del clima ---------- */
// colores por valor. De 10 m/s de viento medio para arriba, los mismos del resto de la app: amarillo, naranja y rojo
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const RAMP = {
  wind: [[0, '#eef4ea'], [3, '#cfe8d8'], [6, '#9fd6cb'], [8, '#7cc6b4'], [10, '#ffdc4a'], [13, '#f9a52f'], [15, '#e8661f'], [20, '#d3172f'], [28, '#7a0a4a'], [40, '#3c0a50']],
  gust: [[0, '#eef4ea'], [5, '#cfe8d8'], [9, '#9fd6cb'], [12, '#7cc6b4'], [13, '#ffdc4a'], [17, '#f9a52f'], [20, '#e8661f'], [25, '#d3172f'], [35, '#7a0a4a'], [50, '#3c0a50']],
  temp: [[-25, '#5b2a8c'], [-15, '#3f4fc0'], [-8, '#4f94e0'], [-3, '#9cc9f0'], [-.2, '#dcebf5'], [.2, '#f6f0d8'], [3, '#fbdc92'], [7, '#f7b04e'], [12, '#e8702c'], [20, '#bf2a2a']],
  rain: [[.04, '#5b9bdc00'], [.1, '#8fbfea'], [.5, '#5b9bdc'], [2, '#2a5fc4'], [5, '#23318f'], [12, '#4a1470']],
  snow: [[.04, '#b9a4f000'], [.1, '#cdbdf5'], [.5, '#a98bec'], [2, '#7a4fd0'], [5, '#4c1f98'], [12, '#2a0a5c']],
  aur: [[0, '#79828c'], [.15, '#8d989d'], [.35, '#9fc9b6'], [.6, '#3fbd86'], [.85, '#0f9a62'], [1, '#067a4c']],
  sky: [[0, '#1c6f86'], [20, '#3f93a4'], [50, '#a9c4c9'], [80, '#dfe5e6'], [100, '#f7f8f8']]
};
const LUTS = {};
// tabla de 1024 colores por modo: pintar el mapa es solo buscar en ella
function lut(mode) {
  if (LUTS[mode]) return LUTS[mode];
  const r = RAMP[mode].map(([v, h]) => [v, [...hex(h), h.length > 7 ? parseInt(h.slice(7), 16) : 255]]), lo = r[0][0], hi = r.at(-1)[0], t = new Uint32Array(1024), b = new Uint8Array(t.buffer);
  for (let i = 0; i < 1024; i++) { const v = lo + (hi - lo) * i / 1023; let k = 1; while (k < r.length - 1 && v > r[k][0]) k++; const [a, x] = r[k - 1], [c, y] = r[k], q = Math.max(0, Math.min(1, (v - a) / (c - a))); for (let j = 0; j < 4; j++) b[i * 4 + j] = x[j] + (y[j] - x[j]) * q; }
  return LUTS[mode] = { t, lo, k: 1023 / (hi - lo) / 100 };
}
// referencia con los valores escritos encima: cada tramo entre marcas mide lo mismo, así los valores chicos también se distinguen
export function ramp(mode, stops, txt = v => v) {
  const r = RAMP[mode], n = stops.length - 1, at = v => { let k = 1; while (k < r.length - 1 && v > r[k][0]) k++; const [a, x] = r[k - 1], [c, y] = r[k], q = Math.max(0, Math.min(1, (v - a) / (c - a))), X = hex(x), Y = hex(y); return X.map((m, i) => Math.round(m + (Y[i] - m) * q)); };
  const css = []; for (let i = 0; i <= n * 4; i++) { const k = Math.min(n - 1, i >> 2), v = stops[k] + (stops[k + 1] - stops[k]) * (i / 4 - k); css.push(`rgb(${at(v)}) ${i / (n * 4) * 100}%`); }
  const dark = v => { const [a, b, c] = at(v); return a * .299 + b * .587 + c * .114 < 140; };
  return `<div class="ramp" style="background:linear-gradient(90deg,${css})">${stops.slice(1, -1).map((v, i) => `<span style="left:${(i + 1) / n * 100}%;--t:${dark(v) ? '#fff' : '#17303a'}">${txt(v)}</span>`).join('')}</div>`;
}
let hold = 0;
export function paintField(f) {
  const g = cv.getContext('2d'), im = g.createImageData(W, H), o = new Uint32Array(im.data.buffer), [a, b] = f.a, n = W * H, L = lut(f.mode === 'rain' ? 'rain' : f.mode), S = f.mode === 'rain' && lut('snow'), lo = L.lo * 100;
  for (let i = 0; i < n; i++) {
    if (S) { const v = a[i], T = b[i] * 2 > v ? S : L, k = (v - lo) * L.k; o[i] = T.t[k < 0 ? 0 : k > 1023 ? 1023 : k | 0]; continue; }
    const k = ((f.mode === 'wind' ? Math.sqrt(a[i] * a[i] + b[i] * b[i]) : a[i]) - lo) * L.k; o[i] = L.t[k < 0 ? 0 : k > 1023 ? 1023 : k | 0];
  }
  g.putImageData(im, 0, 0);
  // borde esfumado para que no se vea el recorte del modelo sobre el mar
  g.globalCompositeOperation = 'destination-in';
  for (const [x, y] of [[W, 0], [0, H]]) { const d = g.createLinearGradient(0, 0, x, y); d.addColorStop(0, '#0000'); d.addColorStop(.09, '#000'); d.addColorStop(.91, '#000'); d.addColorStop(1, '#0000'); g.fillStyle = d; g.fillRect(0, 0, W, H); }
  g.globalCompositeOperation = 'source-over'; upload();
}
// el color de otra hora queda apagado mientras baja el que corresponde
export const dim = on => { if (ready && map.getLayer('field')) map.setPaintProperty('field', 'raster-opacity', on ? .35 : .92); };
export function clearField() { cv.getContext('2d').clearRect(0, 0, W, H); upload(); }
// MapLibre copia el lienzo a la placa solo mientras "se reproduce": se prende un instante y se apaga
function upload() { const s = map.getSource('field'); if (!s) return; s.play(); clearTimeout(hold); hold = setTimeout(() => map.getSource('field')?.pause(), 150); }
on('mapstyle', upload);
export const drawNums = list => setData('wind', list.map(p => pt(p, { l: p.l, n: p.n, r: p.r, o: p.o ?? 0, d: p.d ?? 0, f: p.f ?? 0, calm: p.d == null })));

/* ---------- cámara ---------- */
// lo que tapa el panel: `padBottom`, ahora; `padLow`, con el panel en lo más bajo. "Lo que se ve" se cuenta siempre con esta última:
// así abrir el panel para leer una lista no cambia la lista
export let padBottom = 0; let padLow = 0, padLeft = 0;
export const setPad = (now, low, left = 0) => {
  const less = now < padBottom; padBottom = now; padLow = low; padLeft = left; box = null;
  if (less && ready) map.setLayoutProperty('bg', 'visibility', 'visible'); // el mapa revisa qué teselas quedaron a la vista (ver `hasTile`)
};
// la parte del mapa sin controles encima, medida en la pantalla
function pads() {
  const at = q => [...document.querySelectorAll(q)].map(e => e.getBoundingClientRect()).filter(b => b.height), H = innerHeight, side = innerWidth > H && H < 520, low = at('#legend')[0];
  const top = Math.max(0, ...at('#search,#chips>*').map(b => b.bottom)) + 20, base = (low ? H - low.top : side ? document.querySelector('#dock').offsetHeight : padBottom) + 14, left = side ? at('#sheet')[0].right + 20 : 20;
  // el botón de ubicación ocupa una esquina: se le deja la fila o la columna, lo que achique menos la isla (es 1,55 veces más ancha que alta)
  const w = innerWidth - left, h = H - top - base, row = Math.min(w - 20, (h - 50) * 1.55) > Math.min(w - 74, h * 1.55), bottom = base + (row ? 50 : 0);
  return { top, left, right: row ? 20 : 74, bottom: Math.min(bottom, H - top - 60) };
}
const calm = matchMedia('(prefers-reduced-motion: reduce)'), ms = () => calm.matches ? 0 : 600;
// Los movimientos esperan a que el panel tenga su altura final (un microtask). El último se repite si cambia esa altura, salvo que la persona haya movido el mapa
let last = null, seen = '', frozen = false; export let touched = 0;
// Mientras MapLibre no arrancó se acomoda al momento: el mapa de verdad nace en esa posición
const move = f => { if (frozen) return; last = f; if (map === early) { f(); emit('mapmove'); } else queueMicrotask(() => { if (last === f) { seen = JSON.stringify(pads()); f(); } }); };
export const refit = () => { if (last && (map === early || JSON.stringify(pads()) !== seen)) move(last); };
export const freeze = f => { frozen = true; try { f(); } finally { frozen = false; } }; // para volver a una pantalla sin que mueva el mapa
export const camera = () => ({ center: map.getCenter(), zoom: map.getZoom(), last });
export function restore(c) { last = c.last; map.easeTo({ center: c.center, zoom: c.zoom, duration: ms() }); }
export const flyTo = (p, zoom) => move(() => { const a = pads(); map.easeTo({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), zoom || 0), offset: [(a.left - a.right) / 2, (a.top - a.bottom) / 2], duration: ms() }); });
// corre el mapa solo si el punto quedó tapado
export const reveal = p => queueMicrotask(() => { const a = pads(), q = map.project([p.lon, p.lat]); if (q.x < a.left || q.x > innerWidth - a.right || q.y < a.top + 40 || q.y > innerHeight - a.bottom) flyTo(p); });
export const fit = (coords, maxZoom = 12) => coords.length && move(() => fitNow(coords, maxZoom));
function fitNow(coords, maxZoom) {
  // centro y zoom por separado: en pantallas chicas el zoom tiene un mínimo y `fitBounds` dejaría el lugar fuera de la vista
  const X = coords.map(c => c[0] / 360), Y = coords.map(c => mercY(c[1]) / (2 * Math.PI)), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), a = pads();
  const zoom = Math.log2(Math.min((innerWidth - a.left - a.right) / (x1 - x0 || 1e-9), (innerHeight - a.top - a.bottom) / (y1 - y0 || 1e-9)) / 512);
  map.easeTo({ center: [(x0 + x1) * 180, (2 * Math.atan(Math.exp((y0 + y1) * Math.PI)) - Math.PI / 2) * 180 / Math.PI], zoom: Math.min(maxZoom, Math.max(3.9, zoom)), offset: [(a.left - a.right) / 2, (a.top - a.bottom) / 2], duration: ms() });
}
export const fitIceland = () => fit(mainBounds);
// parte del mapa que no tapa el panel
let box = null; // en grados: el mapa no gira, así que alcanza con dos esquinas para revisar miles de puntos
export function inView(p) {
  if (!box) { const a = map.unproject([padLeft, 60]), b = map.unproject([innerWidth, innerHeight - padLow]); box = { w: a.lng, n: a.lat, e: b.lng, s: b.lat }; }
  return p.lon > box.w && p.lon < box.e && p.lat < box.n && p.lat > box.s;
}
export const center = () => { const c = map.unproject([(innerWidth + padLeft) / 2, (innerHeight - padLow + 60) / 2]); return { lat: c.lat, lon: c.lng }; };

/* ---------- mapa sin señal ---------- */
// La clave de caché no lleva la versión de las teselas (igual que en sw.js), así lo descargado sirve aunque cambien.
export const tileKey = u => u.replace(/(\/planet\/)[^/]+(\/\d+\/\d+\/\d+)/, '$1v$2');
const mercY = lat => Math.log(Math.tan(Math.PI / 4 + rad(lat) / 2));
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
      progress(++done / list.length, (done - bad) / list.length);
    }
  }));
  navigator.storage?.persist?.();
  if (bad + q.length > list.length * .03) throw Object.assign(new Error('incompleto'), { part: (done - bad) / list.length });
  return bytes;
}
export { km, SERV };
