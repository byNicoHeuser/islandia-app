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
for (const k of ['Vegagerðin: avisos', 'Vegagerðin: trazado de rutas']) delete sources[k];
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
let trip = store.get('trip', null);
if (!trip || (trip.v || 0) < ISL.TRIP_VERSION) { trip = JSON.parse(JSON.stringify(ISL.sampleTrip)); store.set('trip', trip); store.del('routes'); store.del('dayManual'); }
let viewDay = null;                            // día que se está mirando con las flechas (no se guarda)
let pos = store.get('lastpos', null);          // {lat, lon, acc, t}
let routes = store.get('routes', {});          // key -> [[lat,lon],...]
let full = null;                               // ruta completa con distancias acumuladas
let prog = null;                               // progreso calculado
const saveTrip = () => { store.set('trip', trip); };

function tripDayNow() { // índice del día real; -n antes del viaje, >= largo después
  if (!trip.start) return null;
  const d0 = new Date(trip.start + 'T00:00:00');
  const today = new Date(localISO() + 'T00:00:00');
  return Math.round((today - d0) / 864e5);
}
function dayIndex() {
  const n = trip.days.length;
  if (viewDay != null) return Math.min(Math.max(0, viewDay), n - 1);
  const t = tripDayNow();
  if (t != null) return Math.min(Math.max(0, t), n - 1);
  const m = store.get('dayManual', 0);
  return Math.min(Math.max(0, m), n - 1);
}
function dayISO(i) {
  if (!trip.start) return '';
  const d = new Date(trip.start + 'T00:00:00'); d.setDate(d.getDate() + i); return localISO(d);
}
function dayDate(i) {
  if (!trip.start) return '';
  const d = new Date(trip.start + 'T00:00:00'); d.setDate(d.getDate() + i);
  return DIAS[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1);
}

/* ============ mapa ============ */
const map = L.map('map', { zoomControl: false, attributionControl: true }).setView([64.9, -18.6], 6);
const baseStreet = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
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
  const nk = trip.days[di].stops.findIndex((s, k) => !s.via && !prog.doneStops.has(k));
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
  visStops(trip.days[di]).forEach(({ s, k, num }) => {
    const cls = prog && prog.doneStops.has(k) ? 'done' : (prog && prog.next && prog.next.k === k ? 'next' : '');
    L.marker([s.lat, s.lon], { icon: stopIcon(num, cls + (s.opt ? ' opt' : '')) }).bindPopup(`<b>${esc(s.n)}</b>${s.opt ? ' <i>(opcional)</i>' : ''}<br><a href="${navUrl(s)}" target="_blank" rel="noopener">Google Maps</a> · <a href="${appleUrl(s)}" target="_blank" rel="noopener">Apple Maps</a>`).addTo(lyStops);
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
const appleUrl = s => `https://maps.apple.com/?daddr=${s.lat},${s.lon}&dirflg=d`;
function visStops(d) { let n = 0; return d.stops.map((s, k) => ({ s, k })).filter(x => !x.s.via).map(x => ({ ...x, num: ++n })); }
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
  d.stops.forEach((s, k) => { if (!s.via) list.push({ id: 's' + k, n: s.n, lat: s.lat, lon: s.lon }); });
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
    getData('Pronóstico (Open-Meteo)', `${OM}?latitude=${lats}&longitude=${lons}&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_gusts_10m_max,precipitation_sum&hourly=wind_gusts_10m,temperature_2m,weather_code&wind_speed_unit=ms&timezone=Atlantic%2FReykjavik&forecast_days=16`, { cacheKey: 'c.wxroute' })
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
  // Copia que GitHub Actions publica cada 30 min (Vegagerðin no deja pedir desde el navegador)
  const m = await getData('Vegagerðin: estado de rutas', 'data/roads.json?v=' + Math.floor(Date.now() / 3e5), { cacheKey: 'c.roadsmirror' });
  if (m && m.segs && m.segs.length) {
    roads = m.segs; roadPts = m.pts;
    if (m.geo && Object.keys(m.geo).length) roadGeo = m.geo;
    roads.__t = m.t; if (m.__stale) roads.__stale = m.__stale;
  }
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

/* ============ render: hoy ============ */
// Amanecer/atardecer (algoritmo NOAA simplificado), devuelve horas UTC (= hora de Islandia)
function sunTimes(dateISO, lat, lon) {
  const d = new Date(dateISO + 'T12:00:00Z');
  const n = Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5);
  const g = 2 * Math.PI / 365 * (n - 1);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const c = (Math.cos(rad(90.833)) / (Math.cos(rad(lat)) * Math.cos(dec))) - Math.tan(rad(lat)) * Math.tan(dec);
  if (c > 1 || c < -1) return null;
  const ha = Math.acos(c) * 180 / Math.PI;
  const rise = (720 - 4 * (lon + ha) - eq) / 60, set = (720 - 4 * (lon - ha) - eq) / 60;
  return { rise, set };
}
const hm = h => pad2(Math.floor(h)) + ':' + pad2(Math.round((h % 1) * 60) % 60);
function untilTxt(ms) {
  const m = Math.round(ms / 60e3); if (m < 60) return m + ' min';
  const h = Math.floor(m / 60); if (h < 48) return h + ' h ' + pad2(m % 60) + ' min';
  return Math.round(h / 24) + ' días';
}
const riskCls = r => r === 'ALTO' ? 'l3' : r === 'medio' ? 'l1' : '';
function renderTrip() {
  const di = dayIndex(), d = trip.days[di], dd = dayDate(di), iso = dayISO(di);
  const tnow = tripDayNow(), isToday = tnow === di, before = tnow != null && tnow < 0;
  const vs = visStops(d);
  const pct = prog && prog.dayKm ? Math.min(100, Math.round(100 * (prog.doneKm || 0) / prog.dayKm)) : 0;
  const last = d.stops[d.stops.length - 1] || d.stops[0];
  let status = '';
  if (before && viewDay == null) status = `<p class="count">Faltan <b>${-tnow}</b> día${tnow === -1 ? '' : 's'} para el viaje</p>`;
  else if (isToday) {
    if (!pos) status = '<button class="btn" id="geobtn">Activar ubicación para ver por dónde van</button>';
    else if (prog && prog.snapped < 0 && prog.off != null) status = `<p class="muted">Estás a ${fmtKm(prog.off)} de la ruta de hoy.</p>`;
    else status = `<div class="bar"><i style="width:${pct}%"></i></div><div class="muted small">${fmtKm(prog.doneKm || 0)} de ${fmtKm(prog.dayKm || 0)} · ${pct}% del día</div>`;
  }
  // luz del día
  let sun = '';
  const st = iso && last ? sunTimes(iso, last.lat, last.lon) : null;
  if (st) {
    const now = new Date(), nowH = now.getUTCHours() + now.getUTCMinutes() / 60;
    const left = isToday ? (nowH < st.rise ? 'Todavía no amaneció' : nowH < st.set ? 'Quedan ' + fmtDur(st.set - nowH) + ' de luz' : 'Ya es de noche') : '';
    sun = `<div class="kv"><div><b>${hm(st.rise)}</b><span>Amanece</span></div><div><b>${hm(st.set)}</b><span>Anochece</span></div><div><b>${fmtDur(st.set - st.rise)}</b><span>${left || 'De luz'}</span></div></div>`;
  }
  const evs = (d.events || []).map(e => `<div class="ev"><b>${esc(e.t)}</b> ${esc(e.n)}</div>`).join('');
  $('#tripcard').innerHTML = `
    <div class="row"><div class="grow muted small">Día ${di + 1} de ${trip.days.length}${dd ? ' · ' + dd : ''}${isToday ? ' · hoy' : ''}</div>
      ${d.risk ? `<span class="tag ${riskCls(d.risk)}">Riesgo ${esc(d.risk.toLowerCase())}</span>` : ''}</div>
    <div class="title">${esc(d.title || 'Día ' + (di + 1))}</div>
    <div class="muted">${esc(d.km ? d.km + ' km' : (prog && prog.dayKm ? fmtKm(prog.dayKm) : ''))}${d.sleep && d.sleep !== '—' ? ' · Duermen en ' + esc(d.sleep) : ''}</div>
    ${status}${sun}${evs ? '<div class="evs">' + evs + '</div>' : ''}
    <div class="daynav"><button class="btn sm ghost light" id="dprev">‹ Día anterior</button>
      ${viewDay != null && tnow != null ? '<button class="btn sm ghost light" id="dtoday">Hoy</button>' : ''}
      <button class="btn sm ghost light" id="dnext">Día siguiente ›</button></div>`;
  const gb = $('#geobtn'); if (gb) gb.onclick = () => startGeo(true);
  $('#dprev').onclick = () => shiftDay(-1); $('#dnext').onclick = () => shiftDay(1);
  const dt = $('#dtoday'); if (dt) dt.onclick = () => { viewDay = null; afterDayChange(); };

  // cuenta regresiva
  const ms = ISL.milestones.map(m => ({ ...m, ms: new Date(m.t) - Date.now() })).filter(m => m.ms > -30 * 60e3 && m.ms < 36 * 3600e3);
  $('#countdown').innerHTML = ms.map(m => `<div class="cd"><span>${esc(m.n)}</span><b>${m.ms > 0 ? 'en ' + untilTxt(m.ms) : 'ahora'}</b></div>`).join('');
  $('#countdown').hidden = !ms.length;

  // próxima parada
  const n = isToday && prog && prog.next;
  if (n) {
    const eta = n.kmLeft / 70;
    const w = stopWx(di, n.k);
    $('#nextstop').innerHTML = `<div class="muted small">Próxima parada</div><div class="title">${esc(n.s.n)}</div>
      <div class="muted">${fmtKm(n.kmLeft)} · ~${fmtDur(eta)} de manejo${w ? ' · ' + w : ''}</div>
      <div style="margin-top:8px"><a class="btn" href="${navUrl(n.s)}" target="_blank" rel="noopener">Google Maps</a><a class="btn ghost" href="${appleUrl(n.s)}" target="_blank" rel="noopener">Apple Maps</a></div>`;
    $('#nextstop').hidden = false;
  } else $('#nextstop').hidden = true;

  // paradas
  $('#daystops').innerHTML = `<b>Paradas</b>
    <ul class="stops">${vs.map(({ s, k, num }) => {
      const cls = prog && isToday && prog.doneStops.has(k) ? 'done' : (n && n.k === k ? 'next' : '');
      return `<li class="${cls}"><span class="dot">${num}</span><span class="sn">${esc(s.n)}${s.opt ? ' <span class="opt">opcional</span>' : ''}</span>
        <span class="wx">${stopWx(di, k) || ''}</span><a class="go" href="${navUrl(s)}" target="_blank" rel="noopener" aria-label="Navegar a ${esc(s.n)}">›</a></li>`;
    }).join('')}</ul>`;

  // plan B
  const opts = vs.filter(x => x.s.opt).map(x => x.s.n);
  $('#planb').innerHTML = (d.planB || opts.length) ? `<b>Plan B${d.risk === 'ALTO' ? ' · día de riesgo alto' : ''}</b>
    ${d.planB ? `<p>${esc(d.planB)}</p>` : ''}
    ${opts.length ? `<p class="small"><b>Se recorta primero:</b> ${opts.map(esc).join(', ')}.</p>` : ''}
    <a class="btn sm" href="https://umferdin.is/en" target="_blank" rel="noopener">Ver estado de rutas</a>` : '';
  $('#planb').hidden = !(d.planB || opts.length);
  $('#planb').className = 'card planb ' + (d.risk === 'ALTO' ? 'hi' : '');

  // alertas resumidas
  const al = [];
  if (warnings && warnings.length) al.push(`<div class="alert y">Veðurstofa tiene ${warnings.length} alerta${warnings.length > 1 ? 's' : ''} meteorológica${warnings.length > 1 ? 's' : ''} vigente${warnings.length > 1 ? 's' : ''}. <a href="https://en.vedur.is/" target="_blank" rel="noopener">Ver en Veður</a></div>`);
  const bad = roadRows('route').filter(r => r.sev >= 3);
  if (bad.length) al.push(`<div class="alert ${bad[0].sev >= 8 ? 'r' : 'o'}">${bad.length} tramo${bad.length > 1 ? 's' : ''} de la ruta de este día con problemas: ${bad.slice(0, 3).map(r => esc(r.name) + ' (' + esc(r.label.toLowerCase()) + ')').join(', ')}. <a href="#" data-go="rutas">Ver rutas</a></div>`);
  const g = maxGustDay(di);
  if (g != null && windLvl(g) >= 1) al.push(`<div class="alert ${windLvl(g) >= 3 ? 'r' : windLvl(g) >= 2 ? 'o' : 'y'}">Ráfagas de hasta ${Math.round(g)} m/s en la ruta de este día. ${windTxt[windLvl(g)]}.</div>`);
  $('#tripalerts').innerHTML = al.join('');
}
function shiftDay(dx) {
  viewDay = Math.min(Math.max(0, dayIndex() + dx), trip.days.length - 1);
  if (!trip.start) { store.set('dayManual', viewDay); viewDay = null; }
  afterDayChange();
}
function wxDayIdx(w, di) { const iso = dayISO(di) || localISO(); return w.daily.time.indexOf(iso); }
function stopWx(di, k) {
  if (!wxRoute) return '';
  const w = wxRoute[k]; if (!w || !w.daily) return '';
  const i = wxDayIdx(w, di); if (i < 0) return '';
  const g = w.daily.wind_gusts_10m_max[i];
  return `${Math.round(w.daily.temperature_2m_max[i])}° · <span class="lvl${windLvl(g)}">ráf. ${Math.round(g)}</span>`;
}
function maxGustDay(di) {
  if (!wxRoute) return null;
  const v = wxRoute.map(w => { if (!w.daily) return null; const i = wxDayIdx(w, di); return i < 0 ? null : w.daily.wind_gusts_10m_max[i]; }).filter(x => x != null);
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
  $('#wxroute').innerHTML = !wxRoute ? '<div class="muted">Cargando…</div>' : (wxDayIdx(wxRoute[0], dayIndex()) < 0 ? '<div class="muted">El pronóstico de este día aparece unos 15 días antes.</div>' : '') + d.stops.map((s, k) => {
    const w = wxRoute[k]; if (!w || !w.daily || s.via) return '';
    const i = wxDayIdx(w, dayIndex()); if (i < 0) return '';
    const g = w.daily.wind_gusts_10m_max[i];
    return `<div class="drow"><span class="t">${k + 1}</span><span>${esc(s.n)}<br><span class="muted small">${esc(WMO[w.daily.weather_code[i]] || '')}</span></span>
      <span style="text-align:right"><b>${Math.round(w.daily.temperature_2m_min[i])}° / ${Math.round(w.daily.temperature_2m_max[i])}°</b><br><span class="small lvl${windLvl(g)}">ráf. ${Math.round(g)} m/s</span></span></div>`;
  }).join('');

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
    $('#roadsum').innerHTML = `<div class="muted small">${roadScope === 'route' ? 'Tu ruta de hoy' : roadScope === 'trip' ? 'Todo el viaje' : 'Toda Islandia'}${roads.__t ? ' · actualizado ' + new Date(roads.__t).toTimeString().slice(0, 5) : ''}${roads.__stale ? ' · sin conexión' : ''}</div>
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

/* ============ grupo: campings, checklist, gastos ============ */
const CUR = ['ISK', 'EUR', 'USD', 'ARS'];
const defTodo = () => ISL.checklist.map(t => ({ t, ok: false }));
function getPeople() { return store.get('people', ['Nico', 'Persona 2', 'Persona 3', 'Persona 4', 'Persona 5']); }
function getRates() { return store.get('rates', { ISK: 1, EUR: 145, USD: 125, ARS: 0.1 }); }
function renderGroup() {
  // campings
  const ok = store.get('campOk', {});
  $('#camps').innerHTML = ISL.campings.map((c, i) => `<label class="chk"><input type="checkbox" data-camp="${i}" ${ok[i] ? 'checked' : ''}>
    <span><b>${esc(c.n)}</b><br><span class="small muted">Noche del día ${c.d + 1}${dayDate(c.d) ? ' (' + dayDate(c.d) + ')' : ''} · ${esc(c.where)}${c.note ? ' · ' + esc(c.note) : ''}</span></span></label>`).join('');
  const nOk = ISL.campings.filter((_, i) => ok[i]).length;
  $('#campsum').textContent = nOk + ' de ' + ISL.campings.length + ' confirmados abiertos';
  // checklist
  const items = store.get('todo', defTodo());
  $('#todo').innerHTML = items.map((it, i) => `<label class="chk"><input type="checkbox" data-todo="${i}" ${it.ok ? 'checked' : ''}><span>${esc(it.t)}</span><button class="mini" data-deltodo="${i}" aria-label="Quitar">✕</button></label>`).join('');
  // gastos
  const ppl = getPeople(), rates = getRates(), ex = store.get('expenses', []);
  $('#people').innerHTML = ppl.map((n, i) => `<input value="${esc(n)}" data-person="${i}" aria-label="Persona ${i + 1}">`).join('');
  const prevPayer = $('#xpayer').value;
  $('#xpayer').innerHTML = ppl.map((n, i) => `<option value="${i}" ${String(i) === prevPayer ? 'selected' : ''}>${esc(n)}</option>`).join('');
  $('#xsplit').innerHTML = ppl.map((n, i) => `<label class="pill2"><input type="checkbox" value="${i}" checked> ${esc(n)}</label>`).join('');
  $('#rates').innerHTML = CUR.filter(c => c !== 'ISK').map(c => `<label>1 ${c} = <input type="number" step="any" inputmode="decimal" value="${rates[c]}" data-rate="${c}"> ISK</label>`).join('');
  const bal = ppl.map(() => 0); let total = 0;
  for (const e of ex) {
    const v = e.amt * (rates[e.cur] || 1); total += v;
    const sp = e.split && e.split.length ? e.split : ppl.map((_, i) => i);
    bal[e.payer] = (bal[e.payer] || 0) + v;
    for (const i of sp) bal[i] = (bal[i] || 0) - v / sp.length;
  }
  const tr = settle(bal);
  const eur = v => Math.round(v / (rates.EUR || 145));
  const isk = v => Math.round(v).toLocaleString('es');
  $('#xsum').innerHTML = ex.length ? `<div class="muted small">Total gastado</div><div class="title">${isk(total)} ISK <span class="muted" style="font-size:16px">≈ ${eur(total)} €</span></div>
    ${tr.length ? tr.map(t => `<div class="cd"><span>${esc(ppl[t.from])} le debe a ${esc(ppl[t.to])}</span><b>${isk(t.v)} ISK · ${eur(t.v)} €</b></div>`).join('') : '<p>Están todos a mano.</p>'}
    <button class="btn sm" id="xcopy">Copiar resumen</button>` : '<div class="muted">Todavía no hay gastos cargados.</div>';
  $('#xlist').innerHTML = ex.slice().reverse().map(e => `<div class="pk"><div class="top"><b>${esc(e.desc || 'Gasto')}</b><span>${esc(e.amt.toLocaleString('es'))} ${esc(e.cur)}</span></div>
    <div class="row small muted"><span class="grow">Pagó ${esc(ppl[e.payer] || '?')} · ${e.split && e.split.length < ppl.length ? 'entre ' + e.split.map(i => esc(ppl[i])).join(', ') : 'entre todos'} · ${esc(e.date || '')}</span>
    <button class="mini" data-delx="${e.id}" aria-label="Borrar gasto">✕</button></div></div>`).join('');
  const xc = $('#xcopy'); if (xc) xc.onclick = async () => {
    const txt = ['Gastos Islandia', ...ex.map(e => `${e.date} ${e.desc || 'Gasto'}: ${e.amt} ${e.cur} (pagó ${ppl[e.payer]})`), '', ...tr.map(t => `${ppl[t.from]} → ${ppl[t.to]}: ${Math.round(t.v)} ISK (${eur(t.v)} EUR)`)].join('\n');
    try { await navigator.clipboard.writeText(txt); toast('Resumen copiado'); } catch { toast('No se pudo copiar'); }
  };
}
function settle(bal) {
  const deb = bal.map((v, i) => ({ i, v })).filter(x => x.v < -1).sort((a, b) => a.v - b.v);
  const cre = bal.map((v, i) => ({ i, v })).filter(x => x.v > 1).sort((a, b) => b.v - a.v);
  const out = []; let a = 0, b = 0;
  while (a < deb.length && b < cre.length) {
    const m = Math.min(-deb[a].v, cre[b].v);
    out.push({ from: deb[a].i, to: cre[b].i, v: m });
    deb[a].v += m; cre[b].v -= m;
    if (deb[a].v > -1) a++;
    if (cre[b].v < 1) b++;
  }
  return out;
}
$('#v-grupo').addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.camp != null) { const ok = store.get('campOk', {}); ok[d.camp] = t.checked; store.set('campOk', ok); renderGroup(); }
  else if (d.todo != null) { const it = store.get('todo', defTodo()); it[+d.todo].ok = t.checked; store.set('todo', it); }
  else if (d.person != null) { const p = getPeople(); p[+d.person] = t.value.trim() || 'Persona ' + (+d.person + 1); store.set('people', p); renderGroup(); }
  else if (d.rate) { const r = getRates(); r[d.rate] = +t.value || r[d.rate]; store.set('rates', r); renderGroup(); }
});
$('#v-grupo').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.deltodo != null) { e.preventDefault(); const it = store.get('todo', defTodo()); it.splice(+b.dataset.deltodo, 1); store.set('todo', it); renderGroup(); }
  if (b.dataset.delx) { const ex = store.get('expenses', []).filter(x => String(x.id) !== b.dataset.delx); store.set('expenses', ex); renderGroup(); toast('Gasto borrado'); }
});
$('#todoform').onsubmit = e => { e.preventDefault(); const v = $('#todonew').value.trim(); if (!v) return; const it = store.get('todo', defTodo()); it.push({ t: v, ok: false }); store.set('todo', it); $('#todonew').value = ''; renderGroup(); };
$('#xform').onsubmit = e => {
  e.preventDefault();
  const amt = parseFloat(String($('#xamt').value).replace(',', '.'));
  if (!(amt > 0)) { toast('Poné un monto'); return; }
  const split = [...$$('#xsplit input')].filter(x => x.checked).map(x => +x.value);
  if (!split.length) { toast('Elegí entre quiénes se divide'); return; }
  const ex = store.get('expenses', []);
  ex.push({ id: Date.now(), desc: $('#xdesc').value.trim(), amt, cur: $('#xcur').value, payer: +$('#xpayer').value, split, date: new Date().toLocaleDateString('es', { day: 'numeric', month: 'numeric' }) });
  store.set('expenses', ex); store.set('lastcur', $('#xcur').value);
  $('#xdesc').value = ''; $('#xamt').value = ''; renderGroup(); toast('Gasto guardado');
};
$('#xcur').innerHTML = CUR.map(c => `<option ${c === store.get('lastcur', 'ISK') ? 'selected' : ''}>${c}</option>`).join('');
$('#flights').innerHTML = ISL.flights.map(f => `<div class="pk"><div class="top"><b>${esc(f.f)}</b><span class="muted small">${esc(f.d)}</span></div><div class="small">${esc(f.r)}</div></div>`).join('');

/* ============ navegación y ciclo ============ */
function go(v) {
  $$('.view').forEach(x => x.classList.toggle('active', x.id === 'v-' + v));
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if (v === 'viaje') setTimeout(() => map.invalidateSize(), 50);
  if (v === 'mas') renderEditor();
  if (v === 'grupo') renderGroup();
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
  await Promise.allSettled([refreshWeather(), refreshVedur(), refreshKp(), refreshRoads()]);
  b.classList.remove('spin');
}
$('#refresh').onclick = refreshAll;

// arranque
renderSources(); renderTimer(); renderTop(); renderParkList(); renderRoads(); renderTrip();
go(['viaje', 'clima', 'grupo', 'rutas', 'parking', 'mas'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'viaje');
buildRoute().then(() => { computeProgress(); drawMap(true); renderTrip(); renderRoads(); drawRoads(); });
refreshAll();
scheduleTimers();
startGeo(false);
setInterval(() => { const pk = store.get('park', null); if (pk && $('#v-parking').classList.contains('active')) renderTimer(); renderTop(); }, 1000);
setInterval(refreshAll, 10 * 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { const l = sources['Pronóstico (Open-Meteo)']; if (!l || Date.now() - l.t > 5 * 60e3) refreshAll(); } });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
