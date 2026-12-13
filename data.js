// Datos fijos de la app: itinerario de ejemplo, parkings pagos y enlaces útiles.
// Precios de parkings: icelandtours.is (fines de 2026) y reykjavik.is. Pueden cambiar.

window.ISL = window.ISL || {};

// Viaje real: Ring Road antihoraria, 14 al 24/2/2027, 5 personas en van 4x4 durmiendo en campings.
// opt: parada opcional (lo primero que se recorta). via: punto de paso para forzar la ruta (no se muestra).
ISL.TRIP_VERSION = 2;
ISL.sampleTrip = {
  v: 2,
  name: 'Islandia feb 2027',
  start: '2027-02-14',
  days: [
    { title: 'Llegada y Reykjanes', km: '90', sleep: 'Camping Reykjamörk, Hveragerði', risk: 'bajo',
      events: [{ t: '15:40', n: 'Llega Nico (FI543 desde París)' }, { t: '16:00', n: 'El grupo lo busca en KEF con la van' }],
      stops: [
        { n: 'Aeropuerto Keflavík', lat: 63.985, lon: -22.6056 },
        { n: 'Krýsuvík – Seltún', lat: 63.896, lon: -22.053 },
        { n: 'Camping Reykjamörk (Hveragerði)', lat: 64.0005, lon: -21.1897 } ] },
    { title: 'Círculo Dorado', km: '270', sleep: 'Hamragarðar (confirmar; alternativa Hotel Fljótshlíð)', risk: 'medio',
      planB: 'Si hay viento o hielo, recortar Brúarfoss y Kerið. Gullfoss tiene sendero inferior cerrado en invierno.',
      stops: [
        { n: 'Camping Reykjamörk (Hveragerði)', lat: 64.0005, lon: -21.1897 },
        { n: 'Þingvellir', lat: 64.2559, lon: -21.1299 },
        { n: 'Brúarfoss', lat: 64.2643, lon: -20.5157, opt: true },
        { n: 'Geysir', lat: 64.3104, lon: -20.3024 },
        { n: 'Gullfoss', lat: 64.3271, lon: -20.1199 },
        { n: 'Kerið', lat: 64.041, lon: -20.885, opt: true },
        { n: 'Hamragarðar (Seljalandsfoss)', lat: 63.6187, lon: -19.9902 } ] },
    { title: 'Cascadas del sur (día colchón)', km: '80–120', sleep: 'Camping Skógar', risk: 'bajo',
      planB: 'Es el día colchón: si el día 2 se atrasó, se recupera acá. Reynisfjara solo si sobra luz.',
      stops: [
        { n: 'Hamragarðar (Seljalandsfoss)', lat: 63.6187, lon: -19.9902 },
        { n: 'Gluggafoss', lat: 63.6936, lon: -19.864 },
        { n: 'Seljalandsfoss', lat: 63.6156, lon: -19.9886 },
        { n: 'Gljúfrabúi', lat: 63.6206, lon: -19.9862 },
        { n: 'Skógafoss', lat: 63.5321, lon: -19.5114 },
        { n: 'Kvernufoss', lat: 63.5283, lon: -19.4837 },
        { n: 'Reynisfjara al atardecer', lat: 63.4044, lon: -19.0447, opt: true },
        { n: 'Camping Skógar', lat: 63.529, lon: -19.51 } ] },
    { title: 'Vík y Skaftafell + cueva de hielo', km: '175', sleep: 'Camping Skaftafell', risk: 'medio',
      events: [{ t: '13:30', n: 'Cueva de hielo y glaciar (Icelandia), Skaftafell Base Camp. Sin reservar todavía' }],
      planB: 'En Reynisfjara no acercarse al agua (olas traicioneras). Si la cueva pasa a la mañana, se cambia con Svartifoss del día 5.',
      stops: [
        { n: 'Camping Skógar', lat: 63.529, lon: -19.51 },
        { n: 'Reynisfjara', lat: 63.4044, lon: -19.0447 },
        { n: 'Iglesia de Vík', lat: 63.4195, lon: -19.0109 },
        { n: 'Eldhraun', lat: 63.723, lon: -18.35, opt: true },
        { n: 'Stjórnarfoss', lat: 63.7975, lon: -18.028, opt: true },
        { n: 'Lómagnúpur', lat: 63.955, lon: -17.47, opt: true },
        { n: 'Skaftafell Base Camp', lat: 64.0161, lon: -16.9663 } ] },
    { title: 'Glaciares y Stokksnes', km: '150', sleep: 'Viking Café, Stokksnes', risk: 'medio',
      planB: 'Fjallsárlón es lo primero que se recorta. Vestrahorn conviene al atardecer.',
      stops: [
        { n: 'Skaftafell Base Camp', lat: 64.0161, lon: -16.9663 },
        { n: 'Svartifoss', lat: 64.0275, lon: -16.9753 },
        { n: 'Fjallsárlón', lat: 64.015, lon: -16.372, opt: true },
        { n: 'Jökulsárlón', lat: 64.0784, lon: -16.2306 },
        { n: 'Diamond Beach', lat: 64.0444, lon: -16.1781 },
        { n: 'Viking Café (Stokksnes y Vestrahorn)', lat: 64.2483, lon: -14.9686 } ] },
    { title: 'Fiordos del este por la costa', km: '260', sleep: 'Camp Egilsstaðir', risk: 'medio',
      planB: 'El paso de Öxi (939) está cerrado en invierno: ir siempre por la costa (ruta 1 por los fiordos).',
      stops: [
        { n: 'Viking Café (Stokksnes y Vestrahorn)', lat: 64.2483, lon: -14.9686 },
        { n: 'Hvalnes', lat: 64.404, lon: -14.541 },
        { n: 'Djúpivogur', lat: 64.6567, lon: -14.285 },
        { n: 'Breiðdalsvík', lat: 64.792, lon: -14.013, via: true },
        { n: 'Fáskrúðsfjörður', lat: 64.933, lon: -14.008, via: true },
        { n: 'Reyðarfjörður', lat: 65.032, lon: -14.219, via: true },
        { n: 'Fardagafoss', lat: 65.229, lon: -14.338 },
        { n: 'Camp Egilsstaðir', lat: 65.2653, lon: -14.3948 } ] },
    { title: 'Dettifoss y Mývatn', km: '230 (320 con Stuðlagil)', sleep: 'Vogar, Mývatn', risk: 'ALTO',
      planB: 'Egilsstaðir–Mývatn es alto y se cierra con tormentas: mirá umferdin.is antes de salir. Si cierra, quedarse otra noche en Egilsstaðir. Recortar primero Stuðlagil, después Krafla/Víti. Dettifoss solo por la 862 y si figura abierta.',
      stops: [
        { n: 'Camp Egilsstaðir', lat: 65.2653, lon: -14.3948 },
        { n: 'Stuðlagil', lat: 65.1569, lon: -15.3089, opt: true },
        { n: 'Dettifoss (por la 862)', lat: 65.814, lon: -16.4, opt: false },
        { n: 'Hverir', lat: 65.6411, lon: -16.809 },
        { n: 'Krafla y Víti', lat: 65.719, lon: -16.755, opt: true },
        { n: 'Mývatn Nature Baths', lat: 65.6309, lon: -16.8486, opt: true },
        { n: 'Camping Vogar (Mývatn)', lat: 65.626, lon: -16.918 } ] },
    { title: 'Mývatn → Akureyri → Blönduós', km: '240', sleep: 'Blönduós (confirmar)', risk: 'medio',
      planB: 'Si el día 7 quedó corto, Hverir y Krafla se pueden hacer a la mañana. Forest Lagoon es opcional.',
      stops: [
        { n: 'Camping Vogar (Mývatn)', lat: 65.626, lon: -16.918 },
        { n: 'Grjótagjá', lat: 65.6262, lon: -16.8828 },
        { n: 'Dimmuborgir', lat: 65.591, lon: -16.911 },
        { n: 'Skútustaðagígar', lat: 65.568, lon: -17.039 },
        { n: 'Goðafoss', lat: 65.6828, lon: -17.5502 },
        { n: 'Forest Lagoon', lat: 65.683, lon: -18.065, opt: true },
        { n: 'Akureyri', lat: 65.6885, lon: -18.1262 },
        { n: 'Blönduós', lat: 65.661, lon: -20.287 } ] },
    { title: 'Hacia Snæfellsnes', km: '260', sleep: 'Camping Grundarfjörður', risk: 'ALTO',
      planB: 'Holtavörðuheiði (ruta 1) y el cruce de Snæfellsnes por la 56 se cierran con tormentas. Si la 56 está cerrada, rodear por la 54. Si todo cierra, dormir en Borgarnes.',
      stops: [
        { n: 'Blönduós', lat: 65.661, lon: -20.287 },
        { n: 'Borgarnes (paso)', lat: 64.5383, lon: -21.9206, via: true },
        { n: 'Vatnaleið (ruta 56)', lat: 64.915, lon: -22.665, via: true },
        { n: 'Kirkjufell y Kirkjufellsfoss', lat: 64.927, lon: -23.309 },
        { n: 'Camping Grundarfjörður', lat: 64.924, lon: -23.26 } ] },
    { title: 'Snæfellsnes y Reykjavík', km: '200–280', sleep: 'Reykjavík Eco Campsite', risk: 'medio',
      planB: 'Arnarstapi y Djúpalónssandur solo si el clima ayuda. Si no, directo a Reykjavík con más tiempo en la ciudad.',
      stops: [
        { n: 'Camping Grundarfjörður', lat: 64.924, lon: -23.26 },
        { n: 'Kirkjufell con luz de mañana', lat: 64.9415, lon: -23.3065 },
        { n: 'Djúpalónssandur', lat: 64.752, lon: -23.9, opt: true },
        { n: 'Arnarstapi', lat: 64.7676, lon: -23.6237, opt: true },
        { n: 'Hallgrímskirkja', lat: 64.1417, lon: -21.9266 },
        { n: 'Sun Voyager', lat: 64.1476, lon: -21.9223 },
        { n: 'Reykjavík Eco Campsite', lat: 64.144, lon: -21.877 } ] },
    { title: 'Devolver la van y volar', km: '50', sleep: '—', risk: 'bajo',
      events: [{ t: '12:45', n: 'Estar en KEF (van devuelta antes)' }, { t: '14:45', n: 'Vuelo HV6888 a Ámsterdam' }],
      planB: 'Blue Lagoon queda a 20 min del aeropuerto, solo si sobra tiempo.',
      stops: [
        { n: 'Reykjavík Eco Campsite', lat: 64.144, lon: -21.877 },
        { n: 'Blue Lagoon', lat: 63.8804, lon: -22.4495, opt: true },
        { n: 'Aeropuerto Keflavík', lat: 63.985, lon: -22.6056 } ] }
  ]
};

ISL.campings = [
  { n: 'Camping Reykjamörk', d: 0, where: 'Hveragerði' },
  { n: 'Hamragarðar', d: 1, where: 'Seljalandsfoss', note: 'Alternativa: Hotel Fljótshlíð' },
  { n: 'Camping Skógar', d: 2, where: 'Skógafoss' },
  { n: 'Camping Skaftafell', d: 3, where: 'Parque Nacional Vatnajökull' },
  { n: 'Viking Café', d: 4, where: 'Stokksnes' },
  { n: 'Camp Egilsstaðir', d: 5, where: 'Egilsstaðir' },
  { n: 'Camping Vogar', d: 6, where: 'Mývatn' },
  { n: 'Camping Blönduós', d: 7, where: 'Blönduós' },
  { n: 'Camping Grundarfjörður', d: 8, where: 'Grundarfjörður' },
  { n: 'Reykjavík Eco Campsite', d: 9, where: 'Laugardalur, Reykjavík' }
];

ISL.checklist = [
  'Microcrampones (5)', 'Linterna frontal', 'Tarjeta con PIN para cargar combustible', 'Seguro de viaje',
  'Reservar cueva de hielo (Icelandia, 17/2 13:30)', 'Confirmar campings abiertos (una semana antes)',
  'Instalar la app 112 Iceland', 'Descargar mapa offline de Islandia en Google Maps', 'Cargar plan de viaje en safetravel.is'
];

ISL.flights = [
  { d: 'Sáb 13/2', f: 'Air France AF597', r: 'San José SJO 17:25 → París CDG 10:55 (14/2)' },
  { d: 'Dom 14/2', f: 'Icelandair FI543', r: 'París CDG 13:00 → Keflavík KEF 15:40' },
  { d: 'Mié 24/2', f: 'Transavia HV6888', r: 'Keflavík KEF 14:45 → Ámsterdam AMS 18:55' },
  { d: 'Sáb 27/2', f: 'Vueling VY1057', r: 'Ámsterdam AMS 13:25 → Barcelona BCN 15:45' },
  { d: 'Mar 2/3', f: 'LATAM LA8115 + LA8130', r: 'Barcelona 11:50 → São Paulo 19:05 / 22:15 → Ezeiza 01:15 (3/3)' }
];

// Hitos con cuenta regresiva (hora de Islandia = UTC)
ISL.milestones = [
  { n: 'Llegás a Keflavík (FI543)', t: '2027-02-14T15:40:00Z' },
  { n: 'Estar en KEF con la van devuelta', t: '2027-02-24T12:45:00Z' },
  { n: 'Vuelo HV6888 a Ámsterdam', t: '2027-02-24T14:45:00Z' }
];

// app: 'parka' | 'easypark' | 'checkit' | 'maquina' | 'otro'
ISL.parkings = [
  { n: 'Reykjavík centro (zonas P1–P4)', lat: 64.1470, lon: -21.9400, price: 'P1 660 kr/h · P2 240 kr/h · P3 240 kr/h (2 h) · P4 240 kr/h', apps: ['easypark', 'parka'], note: 'P1 máx 3 h. Pago 9–20 h días hábiles, 10–20 h fines de semana (P3 y P4 tienen otros horarios).' },
  { n: 'Þingvellir', lat: 64.2560, lon: -21.1240, price: '1000 kr', apps: ['checkit', 'maquina'], note: 'Gratis de 18:00 a 08:00.' },
  { n: 'Reykjadalur', lat: 64.0230, lon: -21.2120, price: '300 kr 1 h · 1000 kr 5 h', apps: ['parka'] },
  { n: 'Geysir', lat: 64.3110, lon: -20.3000, price: 'desde 1080 kr', apps: ['parka'] },
  { n: 'Kerið', lat: 64.0410, lon: -20.8850, price: 'Parking gratis · entrada 700 kr', apps: [] },
  { n: 'Urriðafoss', lat: 63.9160, lon: -20.6740, price: '750 kr (2 h)', apps: ['parka'], note: '10 minutos gratis.' },
  { n: 'Seljalandsfoss', lat: 63.6160, lon: -19.9930, price: 'desde 900 kr', apps: ['checkit', 'maquina'] },
  { n: 'Skógafoss', lat: 63.5300, lon: -19.5120, price: 'desde 1000 kr (8 h)', apps: ['parka'] },
  { n: 'Kvernufoss', lat: 63.5280, lon: -19.4840, price: '750 kr', apps: ['parka'] },
  { n: 'Sólheimajökull', lat: 63.5310, lon: -19.3690, price: '750 kr', apps: ['parka'] },
  { n: 'Avión de Sólheimasandur', lat: 63.4590, lon: -19.3650, price: '750 kr', apps: ['parka'] },
  { n: 'Dyrhólaey', lat: 63.4020, lon: -19.1280, price: '750 kr', apps: ['parka'] },
  { n: 'Reynisfjara', lat: 63.4050, lon: -19.0450, price: 'Abajo 1000 kr · arriba 750 kr (3 h)', apps: ['otro'] },
  { n: 'Fjaðrárgljúfur', lat: 63.7710, lon: -18.1720, price: '1000 kr', apps: ['parka'] },
  { n: 'Skaftafell', lat: 64.0160, lon: -16.9660, price: '1100 kr', apps: ['parka'], note: '50% de descuento en Jökulsárlón el mismo día.' },
  { n: 'Fjallsárlón', lat: 64.0150, lon: -16.3720, price: '1000 kr', apps: ['parka'] },
  { n: 'Jökulsárlón / Diamond Beach', lat: 64.0480, lon: -16.1790, price: '1100 kr por día', apps: ['parka'] },
  { n: 'Stokksnes', lat: 64.2480, lon: -14.9690, price: '1000 kr', apps: ['otro'], note: 'Se paga en el café Viking.' },
  { n: 'Hengifoss', lat: 65.0720, lon: -14.8800, price: '1000 kr', apps: ['checkit'] },
  { n: 'Stuðlagil', lat: 65.1570, lon: -15.3090, price: '1000 kr (cada lado)', apps: ['parka'] },
  { n: 'Hverir', lat: 65.6410, lon: -16.8090, price: '1400 kr', apps: ['easypark'] },
  { n: 'Hverfjall', lat: 65.6050, lon: -16.8720, price: '1200 kr', apps: ['parka'] },
  { n: 'Húsavík', lat: 66.0450, lon: -17.3400, price: '250 kr 1.ª h · 500 kr/h extra', apps: ['parka'], note: 'Solo del 1/5 al 30/9. Cámara lee la patente.' },
  { n: 'Akureyri centro', lat: 65.6830, lon: -18.0900, price: 'P1 218 kr/h · P2 109 kr/h', apps: ['parka', 'easypark'], note: 'Días hábiles 10–16 h.' },
  { n: 'Hvítserkur', lat: 65.6060, lon: -20.6370, price: '1100 kr', apps: ['parka'] },
  { n: 'Dynjandi', lat: 65.7330, lon: -23.2000, price: 'desde 1100 kr', apps: ['parka'] },
  { n: 'Kirkjufell', lat: 64.9270, lon: -23.3090, price: '1400 kr', apps: ['easypark', 'maquina'] },
  { n: 'PN Snæfellsjökull (Lóndrangar)', lat: 64.7360, lon: -23.7760, price: '1110 kr', apps: ['parka'] },
  { n: 'Glanni', lat: 64.7470, lon: -21.5450, price: '1000 kr', apps: ['parka'] },
  { n: 'Seltún (Krýsuvík)', lat: 63.8960, lon: -22.0530, price: '750 kr', apps: ['checkit'] },
  { n: 'Reykjanesviti', lat: 63.8150, lon: -22.7040, price: '1000 kr', apps: ['parka'] },
  { n: 'Fagradalsfjall', lat: 63.8950, lon: -22.2700, price: '1000 kr', apps: ['parka'] }
];

ISL.payApps = {
  parka:    { name: 'Parka',     url: 'https://parka.is/' },
  easypark: { name: 'EasyPark',  url: 'https://www.easypark.com/' },
  checkit:  { name: 'Checkit',   url: 'https://checkit.is/' },
  maquina:  { name: 'Máquina',   url: '' },
  otro:     { name: 'En el lugar', url: '' }
};

ISL.links = [
  { n: 'Estado de rutas (umferdin.is)', u: 'https://umferdin.is/en' },
  { n: 'Veður (pronóstico oficial)', u: 'https://en.vedur.is/' },
  { n: 'SafeTravel (alertas)', u: 'https://safetravel.is/' },
  { n: 'Pronóstico de auroras', u: 'https://en.vedur.is/weather/forecasts/aurora/' },
  { n: 'Parka', u: 'https://parka.is/' },
  { n: 'EasyPark', u: 'https://www.easypark.com/' }
];
