// Datos fijos de la app: itinerario de ejemplo, parkings pagos y enlaces útiles.
// Precios de parkings: icelandtours.is (fines de 2026) y reykjavik.is. Pueden cambiar.

window.ISL = window.ISL || {};

ISL.sampleTrip = {
  name: 'Ring Road (ejemplo)',
  start: '',
  days: [
    { title: 'Llegada', stops: [
      { n: 'Aeropuerto Keflavík', lat: 63.985, lon: -22.6056 },
      { n: 'Blue Lagoon', lat: 63.8804, lon: -22.4495 },
      { n: 'Reykjavík', lat: 64.1466, lon: -21.9426 } ] },
    { title: 'Círculo Dorado', stops: [
      { n: 'Reykjavík', lat: 64.1466, lon: -21.9426 },
      { n: 'Þingvellir', lat: 64.2559, lon: -21.1299 },
      { n: 'Geysir', lat: 64.3104, lon: -20.3024 },
      { n: 'Gullfoss', lat: 64.3271, lon: -20.1199 },
      { n: 'Kerið', lat: 64.041, lon: -20.885 },
      { n: 'Selfoss', lat: 63.9331, lon: -20.9971 } ] },
    { title: 'Costa sur', stops: [
      { n: 'Selfoss', lat: 63.9331, lon: -20.9971 },
      { n: 'Seljalandsfoss', lat: 63.6156, lon: -19.9886 },
      { n: 'Skógafoss', lat: 63.5321, lon: -19.5114 },
      { n: 'Reynisfjara', lat: 63.4044, lon: -19.0447 },
      { n: 'Vík', lat: 63.4186, lon: -19.006 } ] },
    { title: 'Glaciares', stops: [
      { n: 'Vík', lat: 63.4186, lon: -19.006 },
      { n: 'Fjaðrárgljúfur', lat: 63.771, lon: -18.1717 },
      { n: 'Skaftafell', lat: 64.0161, lon: -16.9663 },
      { n: 'Jökulsárlón', lat: 64.0784, lon: -16.2306 },
      { n: 'Diamond Beach', lat: 64.0444, lon: -16.1781 },
      { n: 'Höfn', lat: 64.2539, lon: -15.2082 } ] },
    { title: 'Fiordos del este', stops: [
      { n: 'Höfn', lat: 64.2539, lon: -15.2082 },
      { n: 'Stokksnes', lat: 64.2483, lon: -14.9686 },
      { n: 'Djúpivogur', lat: 64.6567, lon: -14.285 },
      { n: 'Egilsstaðir', lat: 65.2653, lon: -14.3948 } ] },
    { title: 'Hacia Mývatn', stops: [
      { n: 'Egilsstaðir', lat: 65.2653, lon: -14.3948 },
      { n: 'Stuðlagil', lat: 65.1569, lon: -15.3089 },
      { n: 'Dettifoss', lat: 65.8146, lon: -16.3846 },
      { n: 'Hverir', lat: 65.6411, lon: -16.809 },
      { n: 'Mývatn (Reykjahlíð)', lat: 65.644, lon: -16.911 } ] },
    { title: 'Norte', stops: [
      { n: 'Mývatn (Reykjahlíð)', lat: 65.644, lon: -16.911 },
      { n: 'Goðafoss', lat: 65.6828, lon: -17.5502 },
      { n: 'Akureyri', lat: 65.6885, lon: -18.1262 } ] },
    { title: 'Vuelta al oeste', stops: [
      { n: 'Akureyri', lat: 65.6885, lon: -18.1262 },
      { n: 'Hvítserkur', lat: 65.606, lon: -20.637 },
      { n: 'Borgarnes', lat: 64.5383, lon: -21.9206 } ] },
    { title: 'Snæfellsnes', stops: [
      { n: 'Borgarnes', lat: 64.5383, lon: -21.9206 },
      { n: 'Kirkjufell', lat: 64.9415, lon: -23.3065 },
      { n: 'Arnarstapi', lat: 64.7676, lon: -23.6237 },
      { n: 'Reykjavík', lat: 64.1466, lon: -21.9426 } ] }
  ]
};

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
  { n: 'Veður (pronóstico oficial)', u: 'https://en.vedur.is/' },
  { n: 'Umferðin (mapa de rutas)', u: 'https://umferdin.is/en' },
  { n: 'SafeTravel (alertas)', u: 'https://safetravel.is/' },
  { n: 'Pronóstico de auroras', u: 'https://en.vedur.is/weather/forecasts/aurora/' },
  { n: 'Parka', u: 'https://parka.is/' },
  { n: 'EasyPark', u: 'https://www.easypark.com/' }
];
