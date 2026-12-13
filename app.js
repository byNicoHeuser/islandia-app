{
'use strict';
/* ============ utilidades ============ */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('isl.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('isl.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem('isl.' + k); } catch {} }
};
const R = 6371;
const rad = d => d * Math.PI / 180;
function km(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const fmtKm = d => d < 1 ? Math.round(d * 1000) + ' m' : (d < 10 ? d.toFixed(1) : Math.round(d)) + ' km';
const fmtDur = h => { const m = Math.round(h * 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
const hhmm = s => (s || '').slice(11, 16);
const pad2 = n => String(n).padStart(2, '0');
function localISO(d = new Date()) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2600); }
function modal(html) { $('#modalbody').innerHTML = html; $('#modal').hidden = false; }
$('#modalclose').onclick = () => $('#modal').hidden = true;
$('#modal').onclick = e => { if (e.target.id === 'modal') $('#modal').hidden = true; };

/* ============ fuentes de datos ============ */
const sources = store.get('sources', {});
function mark(name, ok, msg) { sources[name] = { ok, t: Date.now(), msg: msg || '' }; store.set('sources', sources); renderSources(); }
async function getData(name, url, { json = true, timeout = 15000, headers, proxy = false, cacheKey, maxAge = 0 } = {}) {
  const ck = cacheKey || ('c.' + name);
  if (maxAge) { const c = store.get(ck); if (c && Date.now() - c.t < maxAge) return c.d; }
  const tryFetch = async u => {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(u, { signal: ctl.signal, headers });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return json ? await r.json() : await r.text();
    } finally { clearTimeout(to); }
  };
  try {
    let d;
    try { d = await tryFetch(url); }
    catch (e) {
      const px = store.get('proxy', '');
      if (proxy && px) d = await tryFetch(px + encodeURIComponent(url)); else throw e;
    }
    mark(name, true);
    if (cacheKey !== false) store.set(ck, { t: Date.now(), d });
    return d;
  } catch (e) {
    mark(name, false, e.name === 'AbortError' ? 'tiempo agotado' : (e.message || 'bloqueado'));
    const c = store.get(ck);
    if (c) { c.d.__stale = c.t; return c.d; }
    return null;
  }
}

/* ============ estado del viaje ============ */
let trip = store.get('trip', null) || JSON.parse(JSON.stringify(ISL.sampleTrip));
let pos = store.get('lastpos', null);          // {lat, lon, acc, t}
let routes = store.get('routes', {});          // key -> [[lat,lon],...]
let full = null;                               // ruta completa con distancias acumuladas
let prog = null;                               // progreso calculado
const saveTrip = () => { store.set('trip', trip); };

function dayIndex() {
  const n = trip.days.length;
  if (trip.start) {
    const d0 = new Date(trip.start + 'T00:00:00');
    const today = new Date(localISO() + 'T00:00:00');
    const i = Math.round((today - d0) / 864e5);
    if (i >= 0 && i < n) return i;
  }
  const m = store.get('dayManual', 0);
  return Math.min(Math.max(0, m), n - 1);
}
function dayDate(i) {
  if (!trip.start) return '';
  const d = new Date(trip.start + 'T00:00:00'); d.setDate(d.getDate() + i);
  return DIAS[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1);
}

/* ============ mapa ============ */
const map = L.map('map', { zoomControl: false, attributionControl: true }).setView([64.9, -18.6], 6);
const baseStreet = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { maxZoom: 19, subdomains: 'abcd', attribution: '© OpenStreetMap © CARTO' }).addTo(map);
const baseTopo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, subdomains: 'abc', attribution: '© OpenStreetMap © OpenTopoMap' });
const lyRoute = L.layerGroup().addTo(map);
const lyStops = L.layerGroup().addTo(map);
const lyRoads = L.layerGroup().addTo(map);
const lyRoadPts = L.layerGroup().addTo(map);
const lyParks = L.layerGroup();
const lyStations = L.layerGroup();
const lyMe = L.layerGroup().addTo(map);
L.control.layers({ 'Mapa': baseStreet, 'Relieve': baseTopo }, {
  'Mi ruta': lyRoute, 'Paradas': lyStops, 'Estado de rutas': lyRoads, 'Avisos en la ruta': lyRoadPts,
  'Parkings pagos': lyParks, 'Estaciones Veður': lyStations
}, { position: 'topright' }).addTo(map);
L.control.zoom({ position: 'bottomright' }).addTo(map);

let follow = false;
const LocCtl = L.Control.extend({
  onAdd() {
    const b = L.DomUtil.create('button', 'locbtn');
    b.setAttribute('aria-label', 'Centrar en mi ubicación');
    b.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" fill="currentColor"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
    L.DomEvent.disableClickPropagation(b);
    b.onclick = () => { follow = !follow; b.classList.toggle('on', follow); if (pos) map.setView([pos.lat, pos.lon], Math.max(map.getZoom(), 11)); else startGeo(true); };
    return b;
  }
});
map.addControl(new LocCtl({ position: 'bottomright' }));

let pickDay = -1; // modo "tocar el mapa para agregar parada"
map.on('click', e => {
  if (pickDay < 0) return;
  const d = trip.days[pickDay];
  const n = prompt2default('Parada ' + (d.stops.length + 1));
  d.stops.push({ n, lat: +e.latlng.lat.toFixed(5), lon: +e.latlng.lng.toFixed(5) });
  pickDay = -1; saveTrip(); afterTripChange(); toast('Parada agregada'); go('mas');
});
function prompt2default(s) { return s; }

const stopIcon = (txt, cls) => L.divIcon({ className: '', html: `<div class="mk ${cls}">${esc(txt)}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] });
const meIcon = L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });

/* ============ rutas (OSRM) ============ */
const dayKey = d => d.stops.map(s => s.lat.toFixed(4) + ',' + s.lon.toFixed(4)).join(';');
async function routeFor(d) {
  if (d.stops.length < 2) return d.stops.map(s => [s.lat, s.lon]);
  const k = dayKey(d);
  if (routes[k]) return routes[k];
  const coords = d.stops.map(s => s.lon + ',' + s.lat).join(';');
  const j = await getData('Rutas (OSRM)', `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`, { cacheKey: false, timeout: 20000 });
  if (j && j.routes && j.routes[0]) {
    const g = j.routes[0].geometry.coordinates.map(c => [+c[1].toFixed(5), +c[0].toFixed(5)]);
    routes[k] = g;
    // limpiar rutas viejas que ya no se usan
    const keep = new Set(trip.days.map(dayKey));
    for (const key of Object.keys(routes)) if (!keep.has(key)) delete routes[key];
    store.set('routes', routes);
    return g;
  }
  return d.stops.map(s => [s.lat, s.lon]);
}
async function buildRoute() {
  const pts = [];
  for (let i = 0; i < trip.days.length; i++) {
    const g = await routeFor(trip.days[i]);
    for (const p of g) pts.push({ lat: p[0], lon: p[1], day: i });
  }
  let c = 0;
  for (let i = 0; i < pts.length; i++) { if (i && pts[i].day === pts[i - 1].day) c += km(pts[i - 1], pts[i]); pts[i].cum = c; }
  // posición de cada parada sobre la ruta de su día
  const stopIdx = trip.days.map((d, di) => d.stops.map(s => {
    let best = -1, bd = 1e9;
    for (let i = 0; i < pts.length; i++) { if (pts[i].day !== di) continue; const dd = km(s, pts[i]); if (dd < bd) { bd = dd; best = i; } }
    return best;
  }));
  const dayStart = trip.days.map((_, di) => pts.findIndex(p => p.day === di));
  const dayEnd = trip.days.map((_, di) => { let e = -1; for (let i = 0; i < pts.length; i++) if (pts[i].day === di) e = i; return e; });
  full = { pts, stopIdx, dayStart, dayEnd, total: c };
}

function computeProgress() {
  const di = dayIndex();
  prog = { di, snapped: -1, off: null, next: null, doneStops: new Set() };
  if (!full) return;
  const ds = full.dayStart[di], de = full.dayEnd[di];
  if (ds < 0) return;
  prog.dayKm = full.pts[de].cum - full.pts[ds].cum;
  if (!pos) return;
  let best = -1, bd = 1e9;
  for (let i = ds; i <= de; i++) { const d = km(pos, full.pts[i]); if (d < bd) { bd = d; best = i; } }
  prog.off = bd;
  if (bd > 40) return; // demasiado lejos de la ruta de hoy
  prog.snapped = best;
  prog.doneKm = full.pts[best].cum - full.pts[ds].cum;
  const si = full.stopIdx[di];
  trip.days[di].stops.forEach((s, k) => {
    if (k === 0 || si[k] <= best || km(pos, s) < 0.4) prog.doneStops.add(k);
  });
  const nk = trip.days[di].stops.findIndex((_, k) => !prog.doneStops.has(k));
  if (nk >= 0) {
    const s = trip.days[di].stops[nk];
    prog.next = { k: nk, s, kmLeft: Math.max(full.pts[si[nk]].cum - full.pts[best].cum, km(pos, s)) };
  }
}

function drawMap(fit) {
  lyRoute.clearLayers(); lyStops.clearLayers();
  const di = dayIndex();
  if (full) {
    const byDay = trip.days.map(() => []);
    full.pts.forEach(p => byDay[p.day].push([p.lat, p.lon]));
    byDay.forEach((ll, i) => {
      if (i === di) return;
      L.polyline(ll, { color: i < di ? '#8a9aa6' : '#5aa5ec', weight: 3, opacity: .7, dashArray: i < di ? '' : '6 6' }).addTo(lyRoute);
    });
    const today = byDay[di];
    if (prog && prog.snapped >= 0) {
      const cut = prog.snapped - full.dayStart[di];
      L.polyline(today.slice(0, cut + 1), { color: '#8a9aa6', weight: 6, opacity: .9 }).addTo(lyRoute);
      L.polyline(today.slice(cut), { color: '#02529c', weight: 6, opacity: .95 }).addTo(lyRoute);
    } else L.polyline(today, { color: '#02529c', weight: 6, opacity: .95 }).addTo(lyRoute);
  }
  trip.days[di].stops.forEach((s, k) => {
    const cls = prog && prog.doneStops.has(k) ? 'done' : (prog && prog.next && prog.next.k === k ? 'next' : '');
    L.marker([s.lat, s.lon], { icon: stopIcon(k + 1, cls) }).bindPopup(`<b>${esc(s.n)}</b><br><a href="${navUrl(s)}" target="_blank" rel="noopener">Navegar hasta acá</a>`).addTo(lyStops);
  });
  drawMe();
  if (fit) {
    const ll = trip.days[di].stops.map(s => [s.lat, s.lon]);
    if (pos && prog && prog.off != null && prog.off < 40) ll.push([pos.lat, pos.lon]);
    if (ll.length) map.fitBounds(ll, { padding: [30, 30], maxZoom: 11 });
  }
}
function drawMe() {
  lyMe.clearLayers();
  if (pos) {
    if (pos.acc && pos.acc < 2000) L.circle([pos.lat, pos.lon], { radius: pos.acc, color: '#1a73e8', weight: 1, fillOpacity: .08 }).addTo(lyMe);
    L.marker([pos.lat, pos.lon], { icon: meIcon, zIndexOffset: 1000 }).addTo(lyMe);
  }
  const car = store.get('park', null);
  if (car && car.lat) L.marker([car.lat, car.lon], { icon: L.divIcon({ className: '', html: '<div class="carmk">P</div>', iconSize: [30, 30], iconAnchor: [15, 15] }) }).bindPopup('Tu auto').addTo(lyMe);
}
const navUrl = s => `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}&travelmode=driving`;

/* ============ geolocalización ============ */
let geoWatch = null;
function startGeo(center) {
  if (!navigator.geolocation) { toast('Este teléfono no da ubicación'); return; }
  if (geoWatch != null) { if (center && pos) map.setView([pos.lat, pos.lon], 11); return; }
  geoWatch = navigator.geolocation.watchPosition(p => {
    const first = !pos || Date.now() - (pos.t || 0) > 3e5;
    pos = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
    store.set('lastpos', pos);
    mark('GPS del teléfono', true);
    computeProgress(); drawMap(false); renderTrip(); renderParkList();
    if (follow || (center && first)) map.setView([pos.lat, pos.lon], Math.max(map.getZoom(), 11));
    if (first) refreshWeather();
  }, err => { mark('GPS del teléfono', false, err.message); if (center) toast('Activá la ubicación para ver tu progreso'); },
  { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 });
}

/* ============ viento y clima ============ */
const WMO = { 0: 'Despejado', 1: 'Mayormente despejado', 2: 'Parcialmente nublado', 3: 'Nublado', 45: 'Niebla', 48: 'Niebla con escarcha', 51: 'Llovizna débil', 53: 'Llovizna', 55: 'Llovizna fuerte', 56: 'Llovizna helada', 57: 'Llovizna helada fuerte', 61: 'Lluvia débil', 63: 'Lluvia', 65: 'Lluvia fuerte', 66: 'Lluvia helada', 67: 'Lluvia helada fuerte', 71: 'Nieve débil', 73: 'Nieve', 75: 'Nieve fuerte', 77: 'Granizo fino', 80: 'Chaparrones', 81: 'Chaparrones fuertes', 82: 'Chaparrones violentos', 85: 'Chaparrones de nieve', 86: 'Nevadas fuertes', 95: 'Tormenta eléctrica', 96: 'Tormenta con granizo', 99: 'Tormenta con granizo' };
const windLvl = g => g == null ? 0 : g < 13 ? 0 : g < 20 ? 1 : g < 25 ? 2 : 3;
const windTxt = ['Viento tranquilo para manejar', 'Viento fuerte: cuidado con las puertas', 'Viento muy fuerte: evitá rutas expuestas', 'Peligroso: no salgas a la ruta'];
const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const dirTxt = d => d == null ? '' : dirs[Math.round(d / 22.5) % 16];
const arrow = d => `<svg class="arrow" viewBox="0 0 24 24" style="transform:rotate(${(d || 0) + 180}deg)"><path d="M12 3l5 14-5-3-5 3z" fill="currentColor"/></svg>`;
const OM = 'https://api.open-meteo.com/v1/forecast';
const omQ = '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,cloud_cover' +
  '&hourly=temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,cloud_cover' +
  '&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_gusts_10m_max,precipitation_sum,sunrise,sunset,daylight_duration' +
  '&wind_speed_unit=ms&timezone=Atlantic%2FReykjavik&forecast_days=7';

let wxPlace = store.get('wxPlace', 'me');
let wx = null, wxRoute = null, vedurSt = null, vedurObs = null, warnings = null, kp = null;

function wxPlaces() {
  const di = dayIndex(), d = trip.days[di];
  const list = [];
  if (pos) list.push({ id: 'me', n: 'Mi ubicación', lat: pos.lat, lon: pos.lon });
  if (prog && prog.next) list.push({ id: 'next', n: 'Próxima: ' + prog.next.s.n, lat: prog.next.s.lat, lon: prog.next.s.lon });
  d.stops.forEach((s, k) => list.push({ id: 's' + k, n: s.n, lat: s.lat, lon: s.lon }));
  return list;
}
function currentWxPlace() {
  const L2 = wxPlaces();
  return L2.find(p => p.id === wxPlace) || L2[0];
}

async function refreshWeather() {
  const p = currentWxPlace(); if (!p) return;
  const d = trip.days[dayIndex()];
  const lats = d.stops.map(s => s.lat.toFixed(3)).join(','), lons = d.stops.map(s => s.lon.toFixed(3)).join(',');
  const [a, b] = await Promise.all([
    getData('Pronóstico (Open-Meteo)', `${OM}?latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}${omQ}`, { cacheKey: 'c.wx.' + p.id }),
    getData('Pronóstico (Open-Meteo)', `${OM}?latitude=${lats}&longitude=${lons}&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_gusts_10m_max,precipitation_sum&hourly=wind_gusts_10m,temperature_2m,weather_code&wind_speed_unit=ms&timezone=Atlantic%2FReykjavik&forecast_days=7`, { cacheKey: 'c.wxroute' })
  ]);
  wx = a; wxRoute = b ? (Array.isArray(b) ? b : [b]) : null;
  renderWeather(); renderTrip(); renderTop();
}
async function refreshVedur() {
  const [st, ob, wr] = await Promise.all([
    getData('Veður: estaciones', 'https://api.vedur.is/weather/stations?active=true', { proxy: true, maxAge: 7 * 864e5 }),
    getData('Veður: observaciones', 'https://api.vedur.is/weather/observations/aws/hour/latest?parameters=basic', { proxy: true, cacheKey: 'c.vobs' }),
    getData('Veður: alertas', 'https://api.vedur.is/cap/v1/capbroker/active/category/Met/', { proxy: true })
  ]);
  if (Array.isArray(st)) vedurSt = st;
  if (Array.isArray(ob)) vedurObs = ob;
  warnings = Array.isArray(wr) ? wr : null;
  drawStations(); renderWeather(); renderTop(); renderTrip();
}
async function refreshKp() {
  const j = await getData('Auroras: índice Kp (NOAA)', 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json', { maxAge: 3 * 3600e3 });
  if (!j) return;
  const rows = Array.isArray(j[0]) ? j.slice(1).map(r => ({ t: r[0], kp: +r[1], obs: r[2] })) : j.map(r => ({ t: r.time_tag, kp: +r.kp, obs: r.observed }));
  kp = rows.filter(r => r.t).map(r => ({ ...r, d: new Date(r.t.replace(' ', 'T') + (r.t.endsWith('Z') ? '' : 'Z')) }));
  renderWeather();
}

function stationsWithObs() {
  if (!vedurSt || !vedurObs) return [];
  const byId = new Map(vedurSt.map(s => [s.station, s]));
  return vedurObs.map(o => { const s = byId.get(o.station); return s ? { ...o, lat: s.lat, lon: s.lon, ele: s.ele } : null; }).filter(o => o && o.t != null);
}
function nearestObs(p) {
  let best = null, bd = 1e9;
  for (const o of stationsWithObs()) { const d = km(p, o); if (d < bd && o.f != null) { bd = d; best = o; } }
  return best ? { ...best, dist: bd } : null;
}
function drawStations() {
  lyStations.clearLayers();
  for (const o of stationsWithObs()) {
    const lv = windLvl(o.fg ?? o.f);
    L.circleMarker([o.lat, o.lon], { radius: 6, weight: 1, color: '#fff', fillOpacity: .9, fillColor: ['#1f9d6a', '#e0a100', '#e0571c', '#dc1e35'][lv] })
      .bindPopup(`<b>${esc(o.name)}</b><br>${esc(o.t)}° · viento ${esc(o.f ?? '–')} m/s, ráfagas ${esc(o.fg ?? '–')} m/s ${esc(o.d_txt || '')}<br><small>${esc(hhmm(o.time))} h</small>`).addTo(lyStations);
  }
}

function auroraScore() {
  if (!wx || !wx.hourly) return null;
  const h = wx.hourly; const today = h.time[0].slice(0, 10);
  const night = h.time.map((t, i) => ({ t, i })).filter(x => (x.t.slice(0, 10) === today && +x.t.slice(11, 13) >= 21) || (x.t > today && +x.t.slice(11, 13) <= 2 && x.t.slice(0, 10) !== today && x.i < 52));
  if (!night.length) return null;
  const cloud = night.reduce((a, x) => a + (h.cloud_cover[x.i] ?? 100), 0) / night.length;
  const dl = wx.daily && wx.daily.daylight_duration ? wx.daily.daylight_duration[0] / 3600 : 10;
  let kmax = null;
  if (kp) {
    const now = new Date(), end = new Date(now.getTime() + 18 * 3600e3);
    const fut = kp.filter(r => r.d >= new Date(now.getTime() - 3 * 3600e3) && r.d <= end);
    if (fut.length) kmax = Math.max(...fut.map(r => r.kp));
  }
  const base = kmax == null ? .5 : kmax < 2 ? .3 : kmax < 3 ? .55 : kmax < 4 ? .8 : 1;
  const dark = dl > 19 ? 0 : dl > 17 ? .3 : 1;
  const s = base * dark * (1 - cloud / 100);
  return { s, cloud: Math.round(cloud), kmax, dl };
}

/* ============ estado de rutas (Vegagerðin) ============ */
const COND = {
  GREIDFAERT: ['Transitable', '#1f9d6a', 0], HALKUBLETTIR: ['Placas de hielo', '#5fb4e6', 2], HALKA: ['Hielo', '#1d6fd1', 3],
  FLUGHALT: ['Muy resbaladiza', '#b0109e', 5], KRAP: ['Aguanieve', '#7d9fb5', 2], SNJOTHEKJA: ['Nieve en la calzada', '#8f86ff', 3],
  THAEFINGUR: ['Nieve pesada', '#7b4fd6', 4], THUNGFAERT: ['Difícil de transitar', '#e0571c', 5], FAERT_FJALLABILUM: ['Solo 4x4 de montaña', '#a0522d', 6],
  OFAERT_VEDUR: ['Intransitable por clima', '#dc1e35', 8], OFAERT_ANNAD: ['Intransitable', '#dc1e35', 8], LOKAD: ['Cerrada', '#5b0010', 9],
  EKKI_I_THJONUSTU: ['Sin servicio invernal', '#8a96a0', 1], OTHEKKT: ['Sin datos', '#b8c2ca', 0]
};
const EXTRA = { ALLUR_AKSTUR_BANN: 'Prohibido circular', ELJAGANGUR: 'Chaparrones de nieve', FAERT_FJALLABILUM: 'Solo 4x4 de montaña', MOKSTUR: 'Limpiando nieve', OSLETTUR_VEGUR: 'Calzada irregular', OVEDUR: 'Mal tiempo', SANDBYLUR: 'Tormenta de arena', SKAFRENNINGUR: 'Nieve volada', SNJOKOMA: 'Nevando', STEINKAST: 'Caída de piedras', STORHRID: 'Temporal', THOKA: 'Niebla' };
const PTS = { VEGAVINNA: 'Obras', DYR_A_VEGI: 'Animales en la ruta', HOLUR_I_VEGI: 'Pozos en la calzada', ALLUR_AKSTUR_BANN: 'Prohibido circular', VATNASKEMMDIR: 'Daños por agua', STEINKAST: 'Caída de piedras', OSLETTUR_VEGUR: 'Calzada irregular', ANNAD: 'Otro aviso' };
let roads = null, roadPts = null, roadGeo = null, roadScope = 'route';

const pick = (o, k) => o[k] ?? o[k.toLowerCase()] ?? o[k[0].toLowerCase() + k.slice(1)];
function xmlRows(txt, tag) {
  const doc = new DOMParser().parseFromString(txt, 'application/xml');
  return [...doc.getElementsByTagName(tag)].map(n => { const o = {}; for (const c of n.children) o[c.localName] = c.getAttribute('i:nil') === 'true' ? null : c.textContent; return o; });
}
async function vgGet(name, url, tag, opts = {}) {
  const t = await getData(name, url, { json: false, proxy: true, headers: { Accept: 'application/json' }, ...opts });
  if (t == null) return null;
  const s = String(t).trim();
  if (s.startsWith('[') || s.startsWith('{')) { const j = JSON.parse(s); return Array.isArray(j) ? j : (j.features || j); }
  return xmlRows(s, tag);
}
async function refreshRoads() {
  const [a, b] = await Promise.all([
    vgGet('Vegagerðin: estado de rutas', 'https://gagnaveita.vegagerdin.is/api/faerd2017_1', 'Faerd2017'),
    vgGet('Vegagerðin: avisos', 'https://gagnaveita.vegagerdin.is/api/faerdpunktar2017_1', 'FaerdPunktar2017')
  ]);
  if (a) roads = a; if (b) roadPts = b;
  if (!roadGeo) await loadRoadGeo();
  drawRoads(); renderRoads(); renderTrip(); renderTop();
}
async function loadRoadGeo() {
  const c = store.get('roadgeo', null);
  if (c && Date.now() - c.t < 7 * 864e5) { roadGeo = c.g; return; }
  const j = await getData('Vegagerðin: trazado de rutas', 'https://gagnaveita.vegagerdin.is/geoserver/gis/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=gis:faerdferlar2017_1&outputFormat=application/json&srsName=EPSG:4326', { proxy: true, cacheKey: false, timeout: 40000 });
  if (!j || !j.features) return;
  const g = {};
  for (const f of j.features) {
    const p = f.properties || {};
    const id = p.IdButur ?? p.idbutur ?? p.IDBUTUR ?? p.id_butur;
    if (id == null || !f.geometry) continue;
    const lines = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates];
    g[id] = (g[id] || []).concat(lines.map(l => l.filter((_, i) => i % 3 === 0 || i === l.length - 1).map(c => [+c[1].toFixed(4), +c[0].toFixed(4)])));
  }
  roadGeo = g; store.set('roadgeo', { t: Date.now(), g });
}
function routeSample(scope) {
  if (!full) return [];
  const di = dayIndex();
  const out = []; let last = null;
  for (const p of full.pts) {
    if (scope === 'route' && p.day !== di) continue;
    if (!last || km(last, p) > 1.5) { out.push(p); last = p; }
  }
  return out;
}
function nearLine(lines, sample, maxKm = 2) {
  for (const l of lines) for (let i = 0; i < l.length; i += 2) { const q = { lat: l[i][0], lon: l[i][1] }; for (const s of sample) if (Math.abs(s.lat - q.lat) < .05 && km(s, q) < maxKm) return true; }
  return false;
}
function roadRows(scope) {
  if (!roads) return [];
  const sample = scope === 'all' ? null : routeSample(scope);
  return roads.map(r => {
    const id = pick(r, 'IdButur'); const code = pick(r, 'AstandYfirbord') || 'OTHEKKT';
    const c = COND[code] || [code, '#999', 1];
    return { id, name: pick(r, 'FulltNafnButs') || pick(r, 'StuttNafnButs') || 'Tramo', code, label: c[0], color: c[1], sev: c[2],
      extra: pick(r, 'AstandVidbotaruppl'), desc: pick(r, 'AstandLysingEn') || pick(r, 'AstandLysing'), when: pick(r, 'DagsButurBreyttist'),
      geo: roadGeo ? roadGeo[id] : null };
  }).filter(r => {
    if (scope === 'all') return r.sev > 0 || (r.extra && r.extra !== 'OTHEKKT');
    return r.geo && nearLine(r.geo, sample);
  }).sort((a, b) => b.sev - a.sev);
}
function drawRoads() {
  lyRoads.clearLayers(); lyRoadPts.clearLayers();
  if (roads && roadGeo) for (const r of roadRows('trip')) for (const l of r.geo) L.polyline(l, { color: r.color, weight: 4, opacity: .9 }).bindPopup(`<b>${esc(r.name)}</b><br>${esc(r.label)}${r.extra && EXTRA[r.extra] ? ' · ' + esc(EXTRA[r.extra]) : ''}`).addTo(lyRoads);
  for (const p of pointRows('trip')) L.circleMarker([p.lat, p.lon], { radius: 7, color: '#fff', weight: 2, fillColor: '#e0a100', fillOpacity: 1 }).bindPopup(`<b>${esc(p.label)}</b><br>${esc(p.txt || '')}`).addTo(lyRoadPts);
}
function pointRows(scope) {
  if (!roadPts) return [];
  const sample = scope === 'all' ? null : routeSample(scope);
  return roadPts.map(p => ({ lat: +pick(p, 'Breidd'), lon: +pick(p, 'Lengd'), code: pick(p, 'Astand'), label: PTS[pick(p, 'Astand')] || pick(p, 'LysingEn') || 'Aviso', txt: pick(p, 'AthsEn') || pick(p, 'Aths'), until: pick(p, 'GildirTil') }))
    .filter(p => p.lat && (scope === 'all' || sample.some(s => Math.abs(s.lat - p.lat) < .05 && km(s, p) < 2)));
}

/* ============ render: viaje ============ */
function renderTrip() {
  const di = dayIndex(), d = trip.days[di];
  const dd = dayDate(di);
  const pct = prog && prog.dayKm ? Math.min(100, Math.round(100 * (prog.doneKm || 0) / prog.dayKm)) : 0;
  let status;
  if (!pos) status = '<p class="muted">Activá la ubicación para ver por dónde vas.</p><button class="btn" id="geobtn">Activar ubicación</button>';
  else if (prog && prog.snapped < 0 && prog.off != null) status = `<p class="muted">Estás a ${fmtKm(prog.off)} de la ruta de hoy.</p>`;
  else status = `<div class="bar"><i style="width:${pct}%"></i></div><div class="muted small">${fmtKm(prog.doneKm || 0)} de ${fmtKm(prog.dayKm || 0)} · ${pct}% del día</div>`;
  $('#tripcard').innerHTML = `
    <div class="muted small">Día ${di + 1} de ${trip.days.length}${dd ? ' · ' + dd : ''}</div>
    <div class="title">${esc(d.title || 'Día ' + (di + 1))}</div>
    <div class="muted">${esc(d.stops[0]?.n || '')} → ${esc(d.stops[d.stops.length - 1]?.n || '')}${prog && prog.dayKm ? ' · ' + fmtKm(prog.dayKm) : ''}</div>
    ${status}`;
  const gb = $('#geobtn'); if (gb) gb.onclick = () => startGeo(true);

  // próxima parada
  const n = prog && prog.next;
  if (n) {
    const eta = n.kmLeft / 70;
    const w = stopWx(di, n.k);
    $('#nextstop').innerHTML = `<div class="row"><div class="grow"><div class="muted small">Próxima parada</div><div class="title">${esc(n.s.n)}</div>
      <div class="muted">${fmtKm(n.kmLeft)} · ~${fmtDur(eta)} de manejo${w ? ' · ' + w : ''}</div></div>
      <a class="btn" href="${navUrl(n.s)}" target="_blank" rel="noopener">Navegar</a></div>`;
    $('#nextstop').hidden = false;
  } else $('#nextstop').hidden = true;

  // paradas del día
  $('#daystops').innerHTML = `<div class="row"><b class="grow">Paradas de hoy</b>
      <button class="btn sm ghost" id="dprev" aria-label="Día anterior">‹</button><button class="btn sm ghost" id="dnext" aria-label="Día siguiente">›</button></div>
    <ul class="stops">${d.stops.map((s, k) => {
      const cls = prog && prog.doneStops.has(k) ? 'done' : (n && n.k === k ? 'next' : '');
      return `<li class="${cls}"><span class="dot">${k + 1}</span><span class="sn">${esc(s.n)}</span><span class="wx">${stopWx(di, k) || ''}</span></li>`;
    }).join('')}</ul>`;
  $('#dprev').onclick = () => shiftDay(-1); $('#dnext').onclick = () => shiftDay(1);

  // alertas resumidas
  const al = [];
  if (warnings && warnings.length) al.push(`<div class="alert y">Veðurstofa tiene ${warnings.length} alerta${warnings.length > 1 ? 's' : ''} meteorológica${warnings.length > 1 ? 's' : ''} vigente${warnings.length > 1 ? 's' : ''}. <a href="https://en.vedur.is/" target="_blank" rel="noopener">Ver en Veður</a></div>`);
  const bad = roadRows('route').filter(r => r.sev >= 3);
  if (bad.length) al.push(`<div class="alert ${bad[0].sev >= 8 ? 'r' : 'o'}">${bad.length} tramo${bad.length > 1 ? 's' : ''} de tu ruta de hoy con problemas: ${bad.slice(0, 3).map(r => esc(r.name) + ' (' + esc(r.label.toLowerCase()) + ')').join(', ')}. <a href="#" data-go="rutas">Ver rutas</a></div>`);
  const g = maxGustToday();
  if (g != null && windLvl(g) >= 1) al.push(`<div class="alert ${windLvl(g) >= 3 ? 'r' : windLvl(g) >= 2 ? 'o' : 'y'}">Ráfagas de hasta ${Math.round(g)} m/s en tu ruta de hoy. ${windTxt[windLvl(g)]}.</div>`);
  $('#tripalerts').innerHTML = al.join('');
}
function shiftDay(dx) {
  if (trip.start) { toast('El día se elige solo por la fecha. Podés cambiarla en "SOS y más".'); return; }
  store.set('dayManual', Math.min(Math.max(0, dayIndex() + dx), trip.days.length - 1));
  afterDayChange();
}
function stopWx(di, k) {
  if (!wxRoute || di !== dayIndex()) return '';
  const w = wxRoute[k]; if (!w || !w.daily) return '';
  const t = localISO(); let i = w.daily.time.indexOf(t); if (i < 0) i = 0;
  const g = w.daily.wind_gusts_10m_max[i];
  return `${Math.round(w.daily.temperature_2m_max[i])}° · <span class="lvl${windLvl(g)}">ráf. ${Math.round(g)}</span>`;
}
function maxGustToday() {
  if (!wxRoute) return null;
  const t = localISO();
  const v = wxRoute.map(w => { if (!w.daily) return null; const i = w.daily.time.indexOf(t); return i < 0 ? null : w.daily.wind_gusts_10m_max[i]; }).filter(x => x != null);
  return v.length ? Math.max(...v) : null;
}

/* ============ render: clima ============ */
function renderWeather() {
  const places = wxPlaces();
  $('#wxplaces').innerHTML = places.map(p => `<button class="chip ${p.id === (currentWxPlace() || {}).id ? 'on' : ''}" data-wx="${esc(p.id)}">${esc(p.n)}</button>`).join('');
  $$('#wxplaces .chip').forEach(b => b.onclick = () => { wxPlace = b.dataset.wx; store.set('wxPlace', wxPlace); renderWeather(); refreshWeather(); });
  const p = currentWxPlace();
  if (!wx || !wx.current) { $('#wxnow').innerHTML = '<div class="muted">Cargando pronóstico…</div>'; return; }
  const c = wx.current, lv = windLvl(c.wind_gusts_10m);
  $('#wxnow').innerHTML = `
    <div class="muted small">${esc(p ? p.n : '')}${wx.__stale ? ' · sin conexión, datos de las ' + new Date(wx.__stale).toTimeString().slice(0, 5) : ''}</div>
    <div class="row"><div class="big">${Math.round(c.temperature_2m)}°</div><div class="grow"><b>${esc(WMO[c.weather_code] || '')}</b><br><span class="muted">Sensación ${Math.round(c.apparent_temperature)}°</span></div></div>
    <div class="kv">
      <div><b class="wind">${arrow(c.wind_direction_10m)}${Math.round(c.wind_speed_10m)}</b><span>Viento m/s ${dirTxt(c.wind_direction_10m)}</span></div>
      <div><b class="lvl${lv}">${Math.round(c.wind_gusts_10m)}</b><span>Ráfagas m/s</span></div>
      <div><b>${c.precipitation}</b><span>Precip. mm</span></div>
    </div>
    <p style="margin:10px 0 0"><span class="tag l${lv}">${windTxt[lv]}</span></p>`;

  // alertas Veður
  $('#wxwarn').innerHTML = warnings == null ? '' : warnings.length
    ? `<div class="alert y"><b>${warnings.length} alerta${warnings.length > 1 ? 's' : ''} de Veðurstofa vigente${warnings.length > 1 ? 's' : ''}.</b> Revisá zona y color antes de salir. <a href="https://en.vedur.is/" target="_blank" rel="noopener">Abrir Veður</a></div>`
    : '<div class="alert i">Sin alertas meteorológicas vigentes de Veðurstofa.</div>';

  // estación más cercana
  const o = p && nearestObs(p);
  $('#wxstation').innerHTML = o ? `<div class="muted small">Medición real · estación Veður más cercana</div>
      <div class="row"><div class="grow"><b>${esc(o.name)}</b> <span class="muted">a ${fmtKm(o.dist)}</span><br><span class="muted small">${esc(hhmm(o.time))} h</span></div>
      <div style="text-align:right"><b>${esc(o.t)}°</b><br><span class="lvl${windLvl(o.fg ?? o.f)}">${esc(o.f)} m/s · ráf. ${esc(o.fg ?? '–')}</span> ${esc(o.d_txt || '')}</div></div>`
    : `<div class="muted small">Mediciones de estaciones Veður no disponibles ahora.</div>`;

  // horas
  const h = wx.hourly; const now = new Date(); const nowStr = localISO(now) + 'T' + pad2(now.getUTCHours()) + ':00';
  let i0 = h.time.findIndex(t => t >= nowStr); if (i0 < 0) i0 = 0;
  const maxG = Math.max(20, ...h.wind_gusts_10m.slice(i0, i0 + 24));
  $('#wxhours').innerHTML = h.time.slice(i0, i0 + 24).map((t, j) => {
    const i = i0 + j;
    return `<div class="hour"><div class="muted">${hhmm(t)}</div><b>${Math.round(h.temperature_2m[i])}°</b>
      <div class="gb"><i style="height:${100 * h.wind_speed_10m[i] / maxG}%"></i><i style="height:${100 * h.wind_gusts_10m[i] / maxG}%"></i></div>
      <div class="lvl${windLvl(h.wind_gusts_10m[i])}"><b style="font-size:14px">${Math.round(h.wind_speed_10m[i])}/${Math.round(h.wind_gusts_10m[i])}</b></div>
      <div class="muted" style="font-size:11px">${h.precipitation[i] ? h.precipitation[i] + ' mm' : '&nbsp;'}</div></div>`;
  }).join('');

  // ruta de hoy
  const d = trip.days[dayIndex()];
  $('#wxroute').innerHTML = wxRoute ? d.stops.map((s, k) => {
    const w = wxRoute[k]; if (!w || !w.daily) return '';
    let i = w.daily.time.indexOf(localISO()); if (i < 0) i = 0;
    const g = w.daily.wind_gusts_10m_max[i];
    return `<div class="drow"><span class="t">${k + 1}</span><span>${esc(s.n)}<br><span class="muted small">${esc(WMO[w.daily.weather_code[i]] || '')}</span></span>
      <span style="text-align:right"><b>${Math.round(w.daily.temperature_2m_min[i])}° / ${Math.round(w.daily.temperature_2m_max[i])}°</b><br><span class="small lvl${windLvl(g)}">ráf. ${Math.round(g)} m/s</span></span></div>`;
  }).join('') : '<div class="muted">Cargando…</div>';

  // días
  const dy = wx.daily;
  const tmin = Math.min(...dy.temperature_2m_min), tmax = Math.max(...dy.temperature_2m_max), sp = Math.max(1, tmax - tmin);
  $('#wxdays').innerHTML = dy.time.map((t, i) => {
    const dt = new Date(t + 'T12:00:00');
    return `<div class="drow"><span class="t">${i ? DIAS[dt.getDay()] + ' ' + dt.getDate() : 'Hoy'}</span>
      <span><span class="small">${esc(WMO[dy.weather_code[i]] || '')}</span><span class="tr" style="display:block;margin-top:4px"><i style="left:${100 * (dy.temperature_2m_min[i] - tmin) / sp}%;right:${100 - 100 * (dy.temperature_2m_max[i] - tmin) / sp}%"></i></span></span>
      <span style="text-align:right"><b>${Math.round(dy.temperature_2m_min[i])}° / ${Math.round(dy.temperature_2m_max[i])}°</b><br><span class="small lvl${windLvl(dy.wind_gusts_10m_max[i])}">ráf. ${Math.round(dy.wind_gusts_10m_max[i])}</span>${dy.precipitation_sum[i] ? ' <span class="small muted">' + dy.precipitation_sum[i] + ' mm</span>' : ''}</span></div>`;
  }).join('');

  // auroras
  const a = auroraScore();
  const lab = a == null ? '' : a.s < .15 ? 'Muy baja' : a.s < .35 ? 'Baja' : a.s < .6 ? 'Media' : a.s < .8 ? 'Buena' : 'Excelente';
  $('#wxaurora').innerHTML = `
    ${a ? `<div class="row"><div class="grow"><div class="muted small">Chance de ver auroras esta noche</div><div class="title">${lab}</div>
      <div class="muted small">Kp máx ${a.kmax == null ? '–' : a.kmax.toFixed(1)} · nubes ${a.cloud}% entre 21 y 2 h${a.dl > 19 ? ' · noches demasiado claras' : ''}</div></div>
      <div class="big" style="font-size:34px">${Math.round(a.s * 100)}%</div></div>` : ''}
    <div class="kv" style="grid-template-columns:repeat(3,minmax(0,1fr))">
      <div style="background:var(--bg)"><b>${hhmm(dy.sunrise[0])}</b><span>Amanecer</span></div>
      <div style="background:var(--bg)"><b>${hhmm(dy.sunset[0])}</b><span>Atardecer</span></div>
      <div style="background:var(--bg)"><b>${fmtDur(dy.daylight_duration[0] / 3600)}</b><span>De luz</span></div>
    </div>
    <a class="rowlink" href="https://en.vedur.is/weather/forecasts/aurora/" target="_blank" rel="noopener">Mapa de nubosidad y auroras de Veður</a>`;
}

/* ============ render: rutas ============ */
function renderRoads() {
  const rows = roadRows(roadScope);
  const st = sources['Vegagerðin: estado de rutas'];
  if (!roads) {
    $('#roadsum').innerHTML = `<div class="title">Sin datos de rutas</div><p class="muted">${st && !st.ok ? 'Vegagerðin no respondió (' + esc(st.msg) + '). ' : ''}Abrí Umferðin para ver el estado oficial.</p><a class="btn" href="https://umferdin.is/en" target="_blank" rel="noopener">Abrir Umferðin</a>`;
  } else {
    const worst = rows[0];
    const probs = rows.filter(r => r.sev >= 2);
    $('#roadsum').innerHTML = `<div class="muted small">${roadScope === 'route' ? 'Tu ruta de hoy' : roadScope === 'trip' ? 'Todo el viaje' : 'Toda Islandia'}${roads.__stale ? ' · datos guardados' : ''}</div>
      <div class="title">${!rows.length ? (roadGeo || roadScope === 'all' ? 'Sin novedades' : 'Cargando trazado…') : probs.length ? probs.length + ' tramo' + (probs.length > 1 ? 's' : '') + ' con hielo, nieve o cierres' : 'Todo transitable'}</div>
      ${worst ? `<div class="muted">Lo peor: ${esc(worst.name)} · ${esc(worst.label)}</div>` : ''}`;
  }
  $('#roadlist').innerHTML = rows.length ? `<div class="card">${rows.slice(0, 150).map(r => `<div class="road"><i class="sw" style="background:${r.color}"></i><div><b>${esc(r.name)}</b>
      <span class="small">${esc(r.label)}${r.extra && EXTRA[r.extra] ? ' · ' + esc(EXTRA[r.extra]) : ''}</span>${r.desc ? '<br><span class="small muted">' + esc(r.desc) + '</span>' : ''}</div></div>`).join('')}</div>` : '';
  const pts = pointRows(roadScope);
  $('#roadpoints').innerHTML = pts.length ? `<div class="card">${pts.slice(0, 80).map(p => `<div class="road"><i class="sw" style="background:#e0a100"></i><div><b>${esc(p.label)}</b>${p.txt ? '<span class="small muted">' + esc(p.txt) + '</span>' : ''}</div></div>`).join('')}</div>` : '<div class="card muted">Sin avisos puntuales.</div>';
  $('#roadlegend').innerHTML = Object.values(COND).filter(c => c[2] > 0 || c[0] === 'Transitable').map(c => `<span><i style="background:${c[1]}"></i>${c[0]}</span>`).join('');
}
$$('.seg button').forEach(b => b.onclick = () => { $$('.seg button').forEach(x => x.classList.toggle('on', x === b)); roadScope = b.dataset.scope; renderRoads(); });

/* ============ parking ============ */
const DURS = [30, 60, 120, 180, 240, 480];
let pDur = store.get('pdur', 60);
function renderTimer() {
  const pk = store.get('park', null);
  if (pk && pk.start) {
    const end = pk.start + pk.mins * 60e3, left = end - Date.now();
    const neg = left < 0, a = Math.abs(left);
    const t = Math.floor(a / 3600e3) + ':' + pad2(Math.floor(a / 60e3) % 60) + ':' + pad2(Math.floor(a / 1e3) % 60);
    $('#ptimer').innerHTML = `<div class="muted small">${esc(pk.name || 'Parking')} · hasta las ${new Date(end).toTimeString().slice(0, 5)}</div>
      <div class="timer" style="color:${neg ? '#ff7b8a' : left < 10 * 60e3 ? '#ffd166' : '#fff'}">${neg ? '−' : ''}${t}</div>
      <div class="muted small">${neg ? 'Se venció el tiempo' : 'Tiempo restante'}</div>
      <div style="margin-top:10px"><button class="btn sm" id="p15">+15 min</button><button class="btn sm" id="p60">+1 h</button>
      ${pk.lat ? `<a class="btn sm" href="https://www.google.com/maps/dir/?api=1&destination=${pk.lat},${pk.lon}&travelmode=walking" target="_blank" rel="noopener">Ir al auto</a>` : ''}
      <button class="btn sm red" id="pstop">Terminar</button></div>`;
    $('#p15').onclick = () => extend(15); $('#p60').onclick = () => extend(60);
    $('#pstop').onclick = () => { store.del('park'); clearTimers(); renderTimer(); renderTop(); drawMe(); };
  } else {
    const near = nearestPark();
    $('#ptimer').innerHTML = `<div class="muted small">Recordatorio de parking</div><div class="title">¿Cuánto te quedás?</div>
      <div class="durs">${DURS.map(m => `<button class="chip ${m === pDur ? 'on' : ''}" data-m="${m}">${m < 60 ? m + ' min' : m / 60 + ' h'}</button>`).join('')}</div>
      <button class="btn wide" id="pstart" style="background:#fff;color:#0d1b26">Empezar${near && near.d < 1 ? ' en ' + esc(near.p.n) : ''}</button>
      <p class="muted small" style="margin:6px 0 0">Guarda dónde dejaste el auto y te avisa 10 min antes. Pagá igual en la app del cartel.</p>`;
    $$('#ptimer .durs .chip').forEach(b => b.onclick = () => { pDur = +b.dataset.m; store.set('pdur', pDur); renderTimer(); });
    $('#pstart').onclick = startPark;
  }
}
function nearestPark() {
  if (!pos) return null;
  let b = null; for (const p of ISL.parkings) { const d = km(pos, p); if (!b || d < b.d) b = { p, d }; }
  return b;
}
function startPark() {
  const near = nearestPark();
  store.set('park', { start: Date.now(), mins: pDur, lat: pos?.lat, lon: pos?.lon, name: near && near.d < 1 ? near.p.n : 'Parking' });
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  scheduleTimers(); renderTimer(); renderTop(); drawMe(); toast('Recordatorio activado');
}
function extend(m) { const pk = store.get('park'); if (!pk) return; pk.mins += m; store.set('park', pk); scheduleTimers(); renderTimer(); renderTop(); }
let tmrs = [];
function clearTimers() { tmrs.forEach(clearTimeout); tmrs = []; }
function notify(t) {
  try { if ('Notification' in window && Notification.permission === 'granted') navigator.serviceWorker?.ready.then(r => r.showNotification('Ísland', { body: t, icon: 'icon-192.png', tag: 'park' })).catch(() => new Notification('Ísland', { body: t })); } catch {}
  if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
  toast(t);
}
function scheduleTimers() {
  clearTimers(); const pk = store.get('park'); if (!pk) return;
  const end = pk.start + pk.mins * 60e3;
  const w = end - 10 * 60e3 - Date.now(); if (w > 0) tmrs.push(setTimeout(() => notify('Te quedan 10 minutos de parking'), w));
  const e = end - Date.now(); if (e > 0) tmrs.push(setTimeout(() => notify('Se terminó el tiempo de parking'), e));
}
function renderParkList() {
  const ref = pos || (prog && prog.next ? prog.next.s : trip.days[dayIndex()].stops[0]);
  const list = ISL.parkings.map(p => ({ p, d: ref ? km(ref, p) : 0 })).sort((a, b) => a.d - b.d);
  $('#plist').innerHTML = `<div class="card">${list.map(({ p, d }) => `<div class="pk"><div class="top"><b>${esc(p.n)}</b><span class="muted small" style="white-space:nowrap">${fmtKm(d)}</span></div>
    <div class="small">${esc(p.price)}</div>${p.note ? `<div class="small muted">${esc(p.note)}</div>` : ''}
    <div class="badges">${p.apps.map(a => { const ap = ISL.payApps[a]; return ap.url ? `<a class="badge ${a}" href="${ap.url}" target="_blank" rel="noopener">${ap.name}</a>` : `<span class="badge">${ap.name}</span>`; }).join('')}
    <a class="badge" href="${navUrl(p)}" target="_blank" rel="noopener">Cómo llegar</a></div></div>`).join('')}</div>`;
  lyParks.clearLayers();
  ISL.parkings.forEach(p => L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: '<div class="pmk">P</div>', iconSize: [20, 20], iconAnchor: [10, 10] }) }).bindPopup(`<b>${esc(p.n)}</b><br>${esc(p.price)}<br>${p.apps.map(a => esc(ISL.payApps[a].name)).join(', ')}`).addTo(lyParks));
}

/* ============ barra superior ============ */
function renderTop() {
  const out = [];
  if (wx && wx.current) { const c = wx.current; out.push(`<span class="pill">${Math.round(c.temperature_2m)}° · ${Math.round(c.wind_gusts_10m)} m/s</span>`); }
  if (warnings && warnings.length) out.push(`<span class="pill warn">${warnings.length} alerta${warnings.length > 1 ? 's' : ''}</span>`);
  const pk = store.get('park', null);
  if (pk && pk.start) { const l = pk.start + pk.mins * 60e3 - Date.now(); out.push(`<span class="pill ${l < 0 ? 'bad' : l < 6e5 ? 'warn' : ''}">P ${l < 0 ? 'vencido' : Math.ceil(l / 60e3) + ' min'}</span>`); }
  $('#topinfo').innerHTML = out.join('');
}

/* ============ editor de itinerario ============ */
function renderEditor() {
  $('#tripstart').value = trip.start || '';
  $('#daypick').innerHTML = trip.days.map((d, i) => `<option value="${i}" ${i === dayIndex() ? 'selected' : ''}>Día ${i + 1} · ${esc(d.title || '')}</option>`).join('');
  $('#daypick').disabled = !!trip.start;
  $('#editor').innerHTML = trip.days.map((d, i) => `<div class="card day" data-d="${i}">
    <div class="hd"><b>${i + 1}</b><input value="${esc(d.title || '')}" data-title="${i}" aria-label="Nombre del día ${i + 1}"><button class="mini" data-deld="${i}" aria-label="Borrar día">✕</button></div>
    ${d.stops.map((s, k) => `<div class="st"><span>${k + 1}. ${esc(s.n)}</span>
      <button class="mini" data-up="${i},${k}" aria-label="Subir">↑</button><button class="mini" data-dn="${i},${k}" aria-label="Bajar">↓</button><button class="mini" data-dels="${i},${k}" aria-label="Quitar">✕</button></div>`).join('')}
    <div class="srch"><input placeholder="Agregar lugar (ej. Dettifoss)" data-q="${i}"><button class="btn sm" data-find="${i}">Buscar</button></div>
    <div class="res" data-res="${i}"></div>
    <button class="btn sm ghost" data-here="${i}">Mi ubicación</button><button class="btn sm ghost" data-tap="${i}">Tocar en el mapa</button>
  </div>`).join('');
  $('#tripjson').value = JSON.stringify(trip, null, 1);
}
$('#editor').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const ds = b.dataset;
  const sw = (i, a, c) => { const s = trip.days[i].stops; if (c < 0 || c >= s.length) return; [s[a], s[c]] = [s[c], s[a]]; };
  if (ds.deld != null) { if (trip.days.length > 1) trip.days.splice(+ds.deld, 1); }
  else if (ds.up) { const [i, k] = ds.up.split(',').map(Number); sw(i, k, k - 1); }
  else if (ds.dn) { const [i, k] = ds.dn.split(',').map(Number); sw(i, k, k + 1); }
  else if (ds.dels) { const [i, k] = ds.dels.split(',').map(Number); trip.days[i].stops.splice(k, 1); }
  else if (ds.here != null) { if (!pos) { startGeo(false); toast('Esperando ubicación…'); return; } trip.days[+ds.here].stops.push({ n: 'Mi ubicación', lat: +pos.lat.toFixed(5), lon: +pos.lon.toFixed(5) }); }
  else if (ds.tap != null) { pickDay = +ds.tap; go('viaje'); toast('Tocá el mapa donde querés la parada'); return; }
  else if (ds.find != null) { await searchPlace(+ds.find); return; }
  else if (ds.pick) { const [i, j] = ds.pick.split('|'); const r = searchRes[j]; trip.days[+i].stops.push({ n: r.n, lat: r.lat, lon: r.lon }); }
  else return;
  saveTrip(); afterTripChange();
});
$('#editor').addEventListener('change', e => { const t = e.target; if (t.dataset.title != null) { trip.days[+t.dataset.title].title = t.value; saveTrip(); renderTrip(); } });
$('#editor').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.q != null) { e.preventDefault(); searchPlace(+e.target.dataset.q); } });
let searchRes = [];
async function searchPlace(i) {
  const q = document.querySelector(`[data-q="${i}"]`).value.trim(); if (!q) return;
  const box = document.querySelector(`[data-res="${i}"]`); box.innerHTML = '<div class="muted small">Buscando…</div>';
  const j = await getData('Búsqueda de lugares (OSM)', `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=is&limit=6&accept-language=es&q=${encodeURIComponent(q)}`, { cacheKey: false });
  searchRes = (j || []).map(r => ({ n: r.name || r.display_name.split(',')[0], full: r.display_name, lat: +(+r.lat).toFixed(5), lon: +(+r.lon).toFixed(5) }));
  box.innerHTML = searchRes.length ? searchRes.map((r, j2) => `<button data-pick="${i}|${j2}"><b>${esc(r.n)}</b><br><span class="small muted">${esc(r.full)}</span></button>`).join('') : '<div class="muted small">No encontré ese lugar.</div>';
}
$('#addday').onclick = () => { const last = trip.days[trip.days.length - 1]; const s = last.stops[last.stops.length - 1]; trip.days.push({ title: 'Día ' + (trip.days.length + 1), stops: s ? [{ ...s }] : [] }); saveTrip(); afterTripChange(); };
$('#resettrip').onclick = () => { trip = JSON.parse(JSON.stringify(ISL.sampleTrip)); saveTrip(); afterTripChange(); toast('Itinerario de ejemplo cargado'); };
$('#tripstart').onchange = e => { trip.start = e.target.value; saveTrip(); afterDayChange(); renderEditor(); };
$('#daypick').onchange = e => { store.set('dayManual', +e.target.value); afterDayChange(); };
$('#copytrip').onclick = async () => { try { await navigator.clipboard.writeText($('#tripjson').value); toast('Copiado'); } catch { $('#tripjson').select(); toast('Seleccionado: copialo a mano'); } };
$('#loadtrip').onclick = () => { try { const t = JSON.parse($('#tripjson').value); if (!t.days || !t.days.length) throw 0; trip = t; saveTrip(); afterTripChange(); toast('Itinerario cargado'); } catch { toast('Ese texto no es un itinerario válido'); } };
$('#copyloc').onclick = async () => {
  if (!pos) { startGeo(false); toast('Esperando ubicación…'); return; }
  const t = `Estoy acá: https://maps.google.com/?q=${pos.lat.toFixed(5)},${pos.lon.toFixed(5)} (precisión ${Math.round(pos.acc || 0)} m)`;
  $('#locout').textContent = t;
  try { await navigator.clipboard.writeText(t); toast('Ubicación copiada'); } catch {}
};
$('#proxy').value = store.get('proxy', '');
$('#proxy').onchange = e => { store.set('proxy', e.target.value.trim()); refreshAll(); };
$('#links').innerHTML = ISL.links.map(l => `<a class="rowlink" href="${l.u}" target="_blank" rel="noopener">${esc(l.n)}</a>`).join('') + '<a class="rowlink" href="tel:1777">Estado de rutas por teléfono: 1777</a>';

function renderSources() {
  const el = $('#sources'); if (!el) return;
  const names = Object.keys(sources).sort();
  el.innerHTML = names.length ? names.map(n => { const s = sources[n]; return `<div class="srcrow"><span>${esc(n)}</span><span class="${s.ok ? 'ok' : 'ko'}">${s.ok ? 'OK ' + new Date(s.t).toTimeString().slice(0, 5) : 'Falla: ' + esc(s.msg)}</span></div>`; }).join('') : '<div class="muted">Todavía sin datos.</div>';
}

/* ============ navegación y ciclo ============ */
function go(v) {
  $$('.view').forEach(x => x.classList.toggle('active', x.id === 'v-' + v));
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if (v === 'viaje') setTimeout(() => map.invalidateSize(), 50);
  if (v === 'mas') renderEditor();
  if (location.hash.slice(1) !== v) history.replaceState(null, '', '#' + v);
}
$$('#tabs button').forEach(b => b.onclick = () => go(b.dataset.v));
document.addEventListener('click', e => { const a = e.target.closest('[data-go]'); if (a) { e.preventDefault(); go(a.dataset.go); } });

async function afterTripChange() {
  renderEditor(); renderTrip();
  await buildRoute(); computeProgress(); drawMap(true); renderTrip(); renderRoads(); drawRoads();
  refreshWeather();
}
function afterDayChange() { computeProgress(); drawMap(true); renderTrip(); renderRoads(); drawRoads(); refreshWeather(); renderEditor(); }

async function refreshAll() {
  const b = $('#refresh'); b.classList.add('spin');
  await Promise.allSettled([refreshWeather(), refreshVedur(), refreshRoads(), refreshKp()]);
  b.classList.remove('spin');
}
$('#refresh').onclick = refreshAll;

// arranque
renderSources(); renderTimer(); renderTop(); renderParkList(); renderRoads(); renderTrip();
go(['viaje', 'clima', 'rutas', 'parking', 'mas'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'viaje');
buildRoute().then(() => { computeProgress(); drawMap(true); renderTrip(); renderRoads(); drawRoads(); });
refreshAll();
scheduleTimers();
startGeo(false);
setInterval(() => { const pk = store.get('park', null); if (pk && $('#v-parking').classList.contains('active')) renderTimer(); renderTop(); }, 1000);
setInterval(refreshAll, 10 * 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { const l = sources['Pronóstico (Open-Meteo)']; if (!l || Date.now() - l.t > 5 * 60e3) refreshAll(); } });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
