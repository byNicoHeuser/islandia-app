// Datos fijos de la app: itinerario, parkings pagos y enlaces útiles.
// Precios de parkings: icelandtours.is (fines de 2026) y reykjavik.is. Pueden cambiar.

window.ISL = window.ISL || {};

// Viaje real: Ring Road antihoraria, 14 al 24/2/2027, 5 personas en van 4x4 durmiendo en campings.
// Los días y lugares salen del itinerario de Rexby (24/12/2026). Son lugares que les gustaría ver, no paradas obligatorias.
// min: duración de la visita según Rexby. w: qué mirar en invierno. h: horas al volante aproximadas.
// opt: el acceso suele cerrarse o es un desvío; "¿Cómo está el camino?" no lo cuenta. p: [lat, lon] por donde pasa el auto, si no es el lugar mismo.
// via: punto de paso para forzar la ruta (no se muestra).
ISL.TRIP_VERSION = 3;
ISL.sampleTrip = {
  v: 3,
  name: 'Islandia feb 2027',
  start: '2027-02-14',
  days: [
    { title: 'Llegada y Reykjanes', km: '155', h: 2.5, sleep: 'Camping Reykjamörk, Hveragerði', risk: 'bajo',
      events: [{ t: '15:40', n: 'Llega Nico (FI543 desde París)' }, { t: '16:00', n: 'El grupo lo busca en KEF con la van' }],
      planB: 'Saliendo del aeropuerto a las 16 quedan unas dos horas de luz: alcanza para Seltún y poco más. Lo demás se puede saltear para ir directo a Hveragerði.',
      stops: [
        { n: 'Aeropuerto Keflavík', lat: 63.98149, lon: -22.62819 },
        { n: 'Grænavatn', lat: 63.88456, lon: -22.05483, min: 5 },
        { n: 'Krýsuvík (Seltún)', lat: 63.89493, lon: -22.05357, min: 60 },
        { n: 'Focas de Strandarkirkja', lat: 63.83719, lon: -21.71036, min: 30 },
        { n: 'Cueva Arnarker', lat: 63.89293, lon: -21.49507, min: 60, opt: true, w: 'Camino de ripio, en invierno puede estar cerrado. Hace falta linterna' },
        { n: 'Hveradalir', lat: 64.02019, lon: -21.39731, min: 60 },
        { n: 'Camping Reykjamörk (Hveragerði)', lat: 63.99893, lon: -21.18165 } ] },
    { title: 'Hveragerði y cascadas del sur', km: '195', h: 3.5, sleep: 'Camping Skógar (confirmar)', risk: 'medio',
      planB: 'Reykjadalur se lleva media mañana (8 km a pie ida y vuelta). Si hay viento o mucha nieve, saltearlo y seguir a Kerið y las cascadas.',
      stops: [
        { n: 'Camping Reykjamörk (Hveragerði)', lat: 63.99893, lon: -21.18165 },
        { n: 'Parque geotérmico de Hveragerði', lat: 64.00099, lon: -21.1871, min: 90, w: 'Confirmar el horario de invierno' },
        { n: 'Reykjadalur (río caliente)', lat: 64.04746, lon: -21.22164, min: 150, w: '8 km a pie ida y vuelta, solo con buen tiempo y poca nieve' },
        { n: 'Kerið', lat: 64.04128, lon: -20.88515, min: 30 },
        { n: 'Urriðafoss', lat: 63.92461, lon: -20.67219, min: 15 },
        { n: 'Gluggafoss (Merkjárfoss)', lat: 63.72093, lon: -19.89258, min: 30 },
        { n: 'Gljúfrabúi', lat: 63.62086, lon: -19.98645, min: 30, w: 'Muy resbaloso, llevar microcrampones' },
        { n: 'Írárfoss', lat: 63.57608, lon: -19.82986, min: 15 },
        { n: 'Camping Skógar', lat: 63.52795, lon: -19.51268 } ] },
    { title: 'Skógafoss, Vík y Skaftafell', km: '200', h: 3, sleep: 'Camping Skaftafell', risk: 'medio',
      planB: 'Sólheimajökull son 3 horas si hacen la caminata guiada sobre el glaciar. Sin ella entra mucho mejor el resto. Fjaðrárgljúfur es la otra parada larga.',
      stops: [
        { n: 'Camping Skógar', lat: 63.52795, lon: -19.51268 },
        { n: 'Skógafoss', lat: 63.53205, lon: -19.51137, min: 30, w: 'La escalera se cierra si hay mucho hielo' },
        { n: 'Kvernufoss', lat: 63.52894, lon: -19.48023, min: 30 },
        { n: 'Sólheimajökull', lat: 63.53379, lon: -19.35929, min: 180, w: 'Al hielo solo con guía. No acercarse a la laguna' },
        { n: 'Iglesia de Vík', lat: 63.4205, lon: -19.00288, min: 15 },
        { n: 'Eldhraun', lat: 63.74587, lon: -18.16104, min: 30 },
        { n: 'Fjaðrárgljúfur', lat: 63.77128, lon: -18.17182, min: 90 },
        { n: 'Stjórnarfoss', lat: 63.79975, lon: -18.0613, min: 30 },
        { n: 'Hamrafoss', lat: 63.85456, lon: -17.87124, min: 10 },
        { n: 'Lómagnúpur', lat: 63.95618, lon: -17.47871, min: 15 },
        { n: 'Camping Skaftafell', lat: 64.01553, lon: -16.97162 } ] },
    { title: 'Skaftafell, glaciares y Höfn', km: '130', h: 2, sleep: 'Camping Höfn (confirmar)', risk: 'medio',
      events: [{ t: '13:30', n: 'Cueva de hielo y glaciar (Icelandia), Skaftafell Base Camp. Sin reservar todavía' }],
      planB: 'Con la cueva de hielo a las 13:30, a la mañana entran Hundafoss y Svartifoss, que son la misma caminata. Múlagljúfur es lo primero para recortar.',
      stops: [
        { n: 'Camping Skaftafell', lat: 64.01553, lon: -16.97162 },
        { n: 'Hundafoss', lat: 64.01993, lon: -16.98051, min: 15 },
        { n: 'Svartifoss', lat: 64.02753, lon: -16.97531, min: 90 },
        { n: 'Svínafellsjökull', lat: 63.99999, lon: -16.89341, min: 120, w: 'Protección Civil desaconsejó andar por el glaciar por riesgo de derrumbe (2018): mirarlo desde el mirador y no quedarse mucho' },
        { n: 'Múlagljúfur', lat: 63.98958, lon: -16.4588, min: 150, w: 'Sendero de primavera a otoño, en invierno depende de la nieve' },
        { n: 'Diamond Beach', lat: 64.04433, lon: -16.17766, min: 30 },
        { n: 'Camping Höfn', lat: 64.25832, lon: -15.20303 } ] },
    { title: 'Stokksnes y fiordos del este', km: '300', h: 4.5, sleep: 'Camp Egilsstaðir', risk: 'medio',
      planB: 'El paso de Öxi (939) se cierra en invierno: ir siempre por la costa, aunque el GPS lo proponga. Gilsárfoss alarga la vuelta por el fiordo.',
      stops: [
        { n: 'Camping Höfn', lat: 64.25832, lon: -15.20303 },
        { n: 'Stokksnes y Vestrahorn', lat: 64.25494, lon: -14.99332, min: 60, w: 'Con las montañas tapadas no vale la pena' },
        { n: 'Naustin, Papafjörður', lat: 64.32101, lon: -14.94474, min: 30 },
        { n: 'Skútafoss', lat: 64.34158, lon: -14.94507, min: 30, w: 'Camino con pozos' },
        { n: 'Faro de Hvalnes', lat: 64.40233, lon: -14.54014, min: 15 },
        { n: 'Snædalsfoss', lat: 64.64299, lon: -14.53834, min: 40, w: '20 minutos a pie desde Bragðavellir' },
        { n: 'Folaldafoss', lat: 64.80367, lon: -14.55944, min: 30, opt: true, w: 'Está sobre la ruta 939 (Öxi), que suele cerrar en invierno' },
        { n: 'Breiðdalsvík', lat: 64.792, lon: -14.013, via: true },
        { n: 'Gilsárfoss', lat: 64.92648, lon: -13.91504, min: 30 },
        { n: 'Fardagafoss', lat: 65.26861, lon: -14.31518, min: 60, w: 'El sendero depende de la nieve' },
        { n: 'Camp Egilsstaðir', lat: 65.25837, lon: -14.40706 } ] },
    { title: 'Stuðlagil, Dettifoss y Mývatn', km: '275', h: 4.5, sleep: 'Vogar, Mývatn', risk: 'ALTO',
      planB: 'Egilsstaðir–Mývatn es alto y se cierra con tormentas: mirar umferdin.is antes de salir. Si cierra, quedarse otra noche en Egilsstaðir. Selfoss, Dettifoss y Hafragilsfoss van juntos y solo por el lado oeste (862), si figura abierta. Leirhnjúkur se puede cambiar por Hverir, que está sobre la ruta.',
      stops: [
        { n: 'Camp Egilsstaðir', lat: 65.25837, lon: -14.40706 },
        { n: 'Rjúkandi', lat: 65.33437, lon: -15.08104, min: 10 },
        { n: 'Stuðlagil', lat: 65.18438, lon: -15.258, min: 90, w: 'El lado este son 4 km a pie. El oeste tiene mirador al lado del auto' },
        { n: 'Selfoss', lat: 65.79838, lon: -16.38271, min: 30, opt: true, p: [65.8115, -16.40024], w: 'Solo si la 862 está abierta' },
        { n: 'Dettifoss', lat: 65.8115, lon: -16.40024, min: 60, opt: true, w: 'Solo si la 862 está abierta. La 864, del otro lado, cierra en invierno' },
        { n: 'Hafragilsfoss', lat: 65.83229, lon: -16.40055, min: 30, opt: true, p: [65.8115, -16.40024], w: 'Solo si la 862 está abierta' },
        { n: 'Víti (Krafla)', lat: 65.71757, lon: -16.75492, min: 30 },
        { n: 'Leirhnjúkur', lat: 65.72078, lon: -16.79412, min: 90, w: 'Difícil de llegar con mucha nieve' },
        { n: 'Hverir', lat: 65.64091, lon: -16.80931, min: 60 },
        { n: 'Blue Lake', lat: 65.64039, lon: -16.84761, min: 30 },
        { n: 'Hverfjall', lat: 65.60861, lon: -16.87167, min: 45, opt: true, w: 'El camino de ripio puede quedar intransitable' },
        { n: 'Camping Vogar (Mývatn)', lat: 65.62373, lon: -16.91864 } ] },
    { title: 'Goðafoss, Akureyri y Dalvík', km: '195', h: 3, sleep: 'Skeið, Svarfaðardalur (solo con reserva: SMS el día antes)', risk: 'medio',
      planB: 'Si el día 6 quedó corto, Hverir y Hverfjall se pueden hacer a la mañana. Foss y Forest Lagoon son dos baños casi juntos: con uno alcanza.',
      stops: [
        { n: 'Camping Vogar (Mývatn)', lat: 65.62373, lon: -16.91864 },
        { n: 'Goðafoss', lat: 65.68278, lon: -17.55019, min: 30 },
        { n: 'Foss (río caliente, Akureyri)', lat: 65.69388, lon: -18.05935, min: 90, w: 'En invierno el agua muchas veces no alcanza para bañarse' },
        { n: 'Forest Lagoon', lat: 65.67009, lon: -18.04207, min: 120 },
        { n: 'Geirufoss', lat: 65.62912, lon: -18.57818, min: 30, w: 'Con mucha nieve no se llega' },
        { n: 'Dalvík', lat: 65.97267, lon: -18.53129 },
        { n: 'Þverárfoss', lat: 65.8952, lon: -18.62565, min: 30 },
        { n: 'Svarfaðardalur', lat: 65.86229, lon: -18.72725, w: 'Vale por el paisaje, si está despejado' },
        { n: 'Camping Skeið (Svarfaðardalur)', lat: 65.85751, lon: -18.75865 } ] },
    { title: 'Skagafjörður y Vatnsnes', km: '325', h: 5, sleep: 'Illugastaðir, Vatnsnes', risk: 'ALTO',
      planB: 'De Skeið a Kotárfoss hay unos 107 km, por Akureyri y el paso de Öxnadalsheiði, que se cierra con tormentas. Rexby no los cuenta. A Vatnsnes se llega por la 716 o la 711, de ripio: si están mal, saltear Hvítserkur y dormir en otro lado, porque el camping también queda sobre la 711.',
      stops: [
        { n: 'Camping Skeið (Svarfaðardalur)', lat: 65.85751, lon: -18.75865 },
        { n: 'Kotárfoss', lat: 65.44252, lon: -19.03888, min: 60, w: 'Hay que cruzar el arroyo varias veces. No entrar con el agua alta' },
        { n: 'Glaumbær', lat: 65.6104, lon: -19.50439, min: 60, w: 'Confirmar si el museo abre en invierno' },
        { n: 'Playa Borgarsandur', lat: 65.74794, lon: -19.56029 },
        { n: 'Vatnsdalshólar', lat: 65.48886, lon: -20.35829, min: 15 },
        { n: 'Kolugljúfur', lat: 65.33338, lon: -20.5713, min: 30 },
        { n: 'Borgarvirki', lat: 65.47482, lon: -20.59739, opt: true, w: 'La 717 puede quedar intransitable: así figuraba el 24/12/2026' },
        { n: 'Hvítserkur', lat: 65.60638, lon: -20.63524, min: 60, w: 'Estacionar arriba y bajar a pie. Mirar la marea' },
        { n: 'Camping Illugastaðir (Vatnsnes)', lat: 65.60755, lon: -20.87811 } ] },
    { title: 'Península de Snæfellsnes', km: '520', h: 8, sleep: 'Hverinn, Kleppjárnsreykir (confirmar)', risk: 'ALTO',
      planB: 'Es el día más largo y no entra completo. Para acortar: llegar hasta Kirkjufell y volver por la 56 (Vatnaleið), sin dar la vuelta por Arnarstapi. Los pasos se cierran con tormentas; si todo cierra, ir por la ruta 1 hasta Borgarnes.',
      stops: [
        { n: 'Camping Illugastaðir (Vatnsnes)', lat: 65.60755, lon: -20.87811 },
        { n: 'Kolugljúfur', lat: 65.33338, lon: -20.5713, min: 30, opt: true, w: 'Repetido: también está el día 8' },
        { n: 'Cascadas de Skraumá', lat: 65.0069, lon: -21.88607, min: 20 },
        { n: 'Álftafjörður', lat: 64.98725, lon: -22.61456 },
        { n: 'Selvallafoss', lat: 64.94137, lon: -22.90728, min: 15 },
        { n: 'Kolgrafarfjörður', lat: 64.9464, lon: -23.12367, min: 15 },
        { n: 'Grundarfoss', lat: 64.91044, lon: -23.22073, min: 20 },
        { n: 'Reflejo de Kirkjufell', lat: 64.92449, lon: -23.30772, min: 30 },
        { n: 'Kirkjufellsfoss', lat: 64.92622, lon: -23.31136, min: 30 },
        { n: 'Kerlingarfoss', lat: 64.89478, lon: -23.7979, min: 15, opt: true, w: 'Camino sin mantenimiento en invierno, y puede estar congelada' },
        { n: 'Svöðufoss', lat: 64.89522, lon: -23.81181, min: 30 },
        { n: 'Puerto de Arnarstapi', lat: 64.77056, lon: -23.61915, min: 60 },
        { n: 'Rauðfeldsgjá', lat: 64.79923, lon: -23.64682, min: 60, w: 'Con más de 0° puede caer hielo adentro' },
        { n: 'Bjarnarfoss', lat: 64.84792, lon: -23.4035, min: 10 },
        { n: 'Ytri Tunga (focas)', lat: 64.80274, lon: -23.08032, min: 30 },
        { n: 'Gerðuberg', lat: 64.85776, lon: -22.36734, min: 15 },
        { n: 'Landbrotalaug', lat: 64.83225, lon: -22.31843, min: 60, w: 'El pozo chico es para dos personas' },
        { n: 'Grábrók', lat: 64.78167, lon: -21.56222, min: 45 },
        { n: 'Camping Hverinn (Kleppjárnsreykir)', lat: 64.65512, lon: -21.40616 } ] },
    { title: 'Hraunfossar y Círculo Dorado', km: '400', h: 6, sleep: 'Airport Camping, Sandgerði', risk: 'medio',
      planB: 'Es la última noche y el camping queda cerca del aeropuerto. Si van justos, dejar Brúarfoss y Faxafoss. No tomar la 550 (Kaldidalur) ni la 52 (Uxahryggir), que cierran en invierno.',
      stops: [
        { n: 'Camping Hverinn (Kleppjárnsreykir)', lat: 64.65512, lon: -21.40616 },
        { n: 'Hraunfossar', lat: 64.7029, lon: -20.97717, min: 60 },
        { n: 'Fossarétt', lat: 64.35309, lon: -21.45189, min: 15 },
        { n: 'Þórufoss', lat: 64.26073, lon: -21.37007, min: 30 },
        { n: 'Öxarárfoss (Þingvellir)', lat: 64.26588, lon: -21.11712, min: 30 },
        { n: 'Brúarfoss', lat: 64.2643, lon: -20.51575, min: 30 },
        { n: 'Geysir y Strokkur', lat: 64.31037, lon: -20.30236, min: 30, p: [64.3096, -20.3022] },
        { n: 'Gullfoss', lat: 64.32707, lon: -20.11995, min: 60, w: 'El mirador de abajo se cierra con hielo' },
        { n: 'Faxafoss', lat: 64.22574, lon: -20.33813, min: 15 },
        { n: 'Airport Camping (Sandgerði)', lat: 64.03938, lon: -22.69784 } ] },
    { title: 'Devolver la van y volar', km: '15', h: 0.5, sleep: '—', risk: 'bajo',
      events: [{ t: '12:45', n: 'Estar en KEF (van devuelta antes)' }, { t: '14:45', n: 'Vuelo HV6888 a Ámsterdam' }],
      stops: [
        { n: 'Airport Camping (Sandgerði)', lat: 64.03938, lon: -22.69784 },
        { n: 'Aeropuerto Keflavík', lat: 63.98149, lon: -22.62819 } ] }
  ]
};

// id: el mismo de winterCamps; con él se guarda en el teléfono cuáles están confirmados
ISL.campings = [
  { id: 'hveragerdi', n: 'Camping Reykjamörk', d: 0, where: 'Hveragerði' },
  { id: 'skogar', n: 'Camping Skógar', d: 1, where: 'Skógafoss', key: 'Skógar',
    bad: 'Rexby avisa (marzo de 2026) que está cerrado y que lo van a mudar. CampEasy lo da abierto todo el año, así que llamá antes: +354 863 8064.', src: 'https://campeasy.com/campsites/skogar-campsite', alt: ['smaratun', 'hellisholar'] },
  { id: 'skaftafell', n: 'Camping Skaftafell', d: 2, where: 'Parque Nacional Vatnajökull' },
  { id: 'hofn', n: 'Camping Höfn', d: 3, where: 'Höfn', key: 'Höfn',
    bad: 'Rexby, Visit Iceland y CampEasy lo dan abierto todo el año, pero otra guía dice que abre solo del 15 de abril al 30 de septiembre. Llamá antes: +354 478 1606.', src: 'http://www.campsite.is', alt: ['viking'] },
  { id: 'egilsstadir', n: 'Camp Egilsstaðir', d: 4, where: 'Egilsstaðir' },
  { id: 'vogar', n: 'Camping Vogar', d: 5, where: 'Mývatn' },
  { id: 'skeid', n: 'Camping Skeið', d: 6, where: 'Svarfaðardalur', note: 'Solo con reserva: SMS el día antes al +354 866 7036' },
  { id: 'illugastadir', n: 'Camping Illugastaðir', d: 7, where: 'Vatnsnes' },
  { id: 'hverinn', n: 'Camping Hverinn', d: 8, where: 'Kleppjárnsreykir', note: 'Sin confirmar en invierno: llamar antes' },
  { id: 'sandgerdi', n: 'Airport Camping', d: 9, where: 'Sandgerði' }
];

// Campings que abren en invierno. ok: lo dice su página, el parque nacional, la oficina de turismo o su ficha en Parka.
// Sin ok: lo dicen guías de alquiler de campers, pero no una fuente propia. p: ficha en Parka, para el estado del día.
// sms: se reserva por mensaje de texto, el día antes. shut: cierre dentro del invierno, [desde, hasta] en mes-día. Revisado a mano en la fecha CAMPS_CHECKED.
ISL.CAMPS_CHECKED = '2026-12-21';
ISL.winterCamps = [
  { id: 'reykjavik', n: 'Reykjavík Eco Campsite', lat: 64.14615, lon: -21.87602, ok: 1, ph: '+354 568 6944', w: 'https://www.reykjavikcampsite.is/', src: 'su página', note: 'En invierno abre solo el área A, para campers y motorhomes.' },
  { id: 'sandgerdi', n: 'Airport Camping, Sandgerði', lat: 64.03966, lon: -22.6975, ok: 1, ph: '+354 854 8424', w: 'https://www.airportcamping.is/', p: 'sandgerdi', src: 'su ficha en Parka', note: 'El más cercano al aeropuerto. La ficha indica apertura desde el 9 de enero.' },
  { id: 'gardskagi', n: 'Garðskagi', lat: 64.08232, lon: -22.69166, ok: 1, ph: '+354 893 8909', w: 'https://www.gardskagi.com/campsite', p: 'garskagi-campsite', src: 'su ficha en Parka', note: 'La ficha indica apertura desde el 11 de enero.' },
  { id: 'hveragerdi', n: 'Reykjamörk, Hveragerði', lat: 63.99893, lon: -21.18165, ok: 1, ph: '+354 844 6617', w: 'https://parka.is/hveragerdi', p: 'hveragerdi', src: 'su ficha en Parka' },
  { id: 'gesthus', n: 'Gesthús, Selfoss', lat: 63.93386, lon: -20.99306, ok: 1, ph: '+354 482 3585', w: 'https://gesthus.is/campsite/', src: 'su página' },
  { id: 'thingvellir', n: 'Þingvellir, Nyrðri-Leirar', lat: 64.27792, lon: -21.0939, ok: 1, ph: '+354 488 1800', w: 'https://thingvellir.is/en/service/camping/', src: 'el parque nacional', note: 'Es el único sector del parque abierto en invierno.' },
  { id: 'skjol', n: 'Skjól, cerca de Geysir', lat: 64.31118, lon: -20.23382, ok: 1, ph: '+354 899 4541', w: 'https://www.skjolcenter.is/', src: 'la oficina de turismo del sur', note: 'No hace falta reservar.' },
  { id: 'hellisholar', n: 'Hellishólar, Fljótshlíð', lat: 63.72463, lon: -20.03842, ok: 1, ph: '+354 487 8360', w: 'https://hellisholar.is/camping/', p: 'hellisholar', src: 'su página', note: 'Según Foxie Campers, en invierno se estaciona junto a los baños.' },
  { id: 'smaratun', n: 'Hótel Fljótshlíð (Smáratún)', lat: 63.72425, lon: -20.01256, ok: 1, ph: '+354 487 1416', w: 'https://smaratun.is', src: 'el portal nacional de turismo', note: 'Camping y cocina abiertos todo el año.' },
  { id: 'skogar', n: 'Skógar, Skógafoss', lat: 63.52463, lon: -19.50664, ph: '+354 863 8064', w: 'https://www.ferdalag.is/en/service/skogar-camping-ground', src: 'el portal nacional de turismo y CampEasy', note: 'Se mudó: ya no está junto a la cascada, sino en el bosque de Skógar, a unos 2 km a pie (Northbound, 2026). El punto del mapa es el viejo: pedí la ubicación nueva por teléfono.' },
  { id: 'skaftafell', n: 'Skaftafell', lat: 64.01611, lon: -16.96929, ok: 1, ph: '+354 470 8300', w: 'https://www.vatnajokulsthjodgardur.is/en/areas/skaftafell/tjaldsvaedid-i-skaftafelli', src: 'el parque nacional', note: 'En invierno abren solo las zonas A y C. No hay agua afuera, solo adentro, ni cocina techada.' },
  { id: 'hofn', n: 'Höfn', lat: 64.25832, lon: -15.20303, ph: '+354 478 1606', w: 'http://www.campsite.is', src: 'Visit Iceland y CampEasy', note: 'Otra guía dice que la oficina regional lo da abierto solo del 15 de abril al 30 de septiembre.' },
  { id: 'viking', n: 'Viking Café, Stokksnes', lat: 64.25497, lon: -14.99334, ok: 1, ph: '+354 478 2577', w: 'http://www.vestrahorn.is/', src: 'el portal nacional de turismo', note: 'En invierno el agua de afuera suele estar congelada, según reseñas.' },
  { id: 'djupivogur', n: 'Djúpivogur', lat: 64.65631, lon: -14.28058, ok: 1, ph: '+354 478 8887', w: 'https://parka.is/djupivogur', p: 'djupivogur', src: 'su ficha en Parka', note: 'Servicios reducidos de diciembre a febrero.' },
  { id: 'fossardalur', n: 'Fossárdalur', lat: 64.75579, lon: -14.49859, ok: 1, ph: '+354 477 1122', w: 'https://parka.is/fossardalur', p: 'fossardalur', src: 'su ficha en Parka' },
  { id: 'egilsstadir', n: 'Camp Egilsstaðir', lat: 65.25835, lon: -14.40766, ok: 1, ph: '+354 470 0750', w: 'https://campegilsstadir.is/', src: 'su página', note: 'Abierto las 24 horas. De noviembre a marzo la recepción puede cerrar algunos días.' },
  { id: 'asbrandsstadir', n: 'Ásbrandsstaðir, Vopnafjörður', lat: 65.70626, lon: -14.91851, ok: 1, ph: '+354 473 1459', w: 'https://www.east.is/en/service/asbrandsstadir', src: 'la oficina de turismo del este' },
  { id: 'vogar', n: 'Vogar, Mývatn', lat: 65.62398, lon: -16.91927, ok: 1, ph: '+354 464 4399', w: 'http://is.vogartravelservice.com/', src: 'la oficina de turismo del norte', note: 'Cocina techada y duchas calientes.' },
  { id: 'hlid', n: 'Hlíð, Mývatn', lat: 65.64927, lon: -16.9187, ph: '+354 781 8628', w: 'https://www.northiceland.is/en/food-accommodation/camping/camper-winter-service/hlid-travel-service', note: 'La oficina de turismo da otro teléfono: +354 899 6203.', src: 'CampEasy y Foxie Campers' },
  { id: 'cja', n: 'CJA, Laugar', lat: 65.70172, lon: -17.34981, ok: 1, ph: '+354 864 3757', w: 'https://cja.is', p: 'cja', src: 'su ficha en Parka', note: 'Conviene reservar.' },
  { id: 'vaglaskogur', n: 'Vaglaskógur', lat: 65.70683, lon: -17.89101, ok: 1, ph: '+354 860 4714', w: 'https://parka.is/vaglaskogur', p: 'vaglaskogur', src: 'su ficha en Parka', note: 'En invierno, solo motorhomes en el sector F y sin electricidad.' },
  { id: 'hamrar', n: 'Hamrar, Akureyri', lat: 65.64809, lon: -18.08022, ok: 1, ph: '+354 461 2260', w: 'https://www.hamrar.is/', src: 'su página' },
  { id: 'skeid', n: 'Skeið, Svarfaðardalur', lat: 65.85751, lon: -18.75865, ph: '+354 866 7036', sms: 1, w: 'https://www.skeid.net/', src: 'Rexby y CampEasy', note: 'Solo con reserva: SMS el día antes. Revisado el 24/12/2026.' },
  { id: 'illugastadir', n: 'Illugastaðir, Vatnsnes', lat: 65.608, lon: -20.87748, ok: 1, ph: '+354 869 8099', w: 'https://parka.is/illugastadir-vatnsnesi', p: 'illugastadir-vatnsnesi', src: 'su ficha en Parka', shut: ['05-01', '06-20'], note: 'Queda sobre la ruta 711, apartado de la ruta 1. Mirá el estado del camino antes de ir.' },
  { id: 'steinsstadir', n: 'Steinsstaðalaug, Varmahlíð', lat: 65.46779, lon: -19.35509, ph: '+354 899 8762', w: 'https://campeasy.com/campsites/steinsstadalaug-camping/', src: 'CampEasy y Foxie Campers' },
  { id: 'hverinn', n: 'Hverinn, Kleppjárnsreykir', lat: 64.65484, lon: -21.40675, ph: '+354 625 8888', w: 'https://www.hverinn.is', note: 'Su página da otro teléfono: +354 820 1310.', src: 'CampEasy, Foxie Campers y tjalda.is' },
  { id: 'fossatun', n: 'Fossatún, Borgarfjörður', lat: 64.59332, lon: -21.57674, ok: 1, ph: '+354 433 5800', w: 'https://fossatun.is/accommodation/fossatun-campground/', src: 'su página', shut: ['12-01', '01-31'] },
  { id: 'snorrastadir', n: 'Snorrastaðir (Eldborg)', lat: 64.7731, lon: -22.30501, ok: 1, w: 'https://parka.is/snorrastadir', p: 'snorrastadir', src: 'su ficha en Parka', note: 'Cocina de 8 a 22 y baños las 24 horas.' },
  { id: 'stykkisholmur', n: 'Stykkishólmur', lat: 65.07101, lon: -22.73156, ph: '+354 853 1075', w: 'https://www.west.is/en/service/stykkisholmur-camping-ground', src: 'tjalda.is y Foxie Campers' },
  { id: 'grundarfjordur', n: 'Grundarfjörður', lat: 64.92059, lon: -23.25816, ok: 1, ph: '+354 831 7242', w: 'https://parka.is/grundarfjordur', p: 'grundarfjordur', src: 'su ficha en Parka', note: 'En invierno hay baño y electricidad, según Foxie Campers.' }
];

ISL.checklist = [
  'Microcrampones (5)', 'Linterna frontal', 'Tarjeta con PIN para cargar combustible', 'Seguro de viaje',
  'Reservar cueva de hielo (Icelandia, 17/2 13:30)', 'Reservar Camping Skeið (SMS el 19/2 al +354 866 7036)', 'Confirmar campings abiertos (una semana antes)',
  'Instalar la app 112 Iceland', 'Guardar el mapa de la app (Viaje, Ajustes)', 'Descargar mapa offline de Islandia en Google Maps', 'Cargar plan de viaje en safetravel.is'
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

// app: 'parka' | 'easypark' | 'checkit' | 'maquina' | 'otro'. t: minutos que cubre el precio, si se sabe; 1440, el día entero
ISL.parkings = [
  { n: 'Reykjavík centro (zonas P1–P4)', lat: 64.1470, lon: -21.9400, price: 'P1 660 kr/h · P2 240 kr/h · P3 240 kr/h (2 h) · P4 240 kr/h', apps: ['easypark', 'parka'], note: 'P1 máx 3 h. Pago 9–20 h días hábiles, 10–20 h fines de semana (P3 y P4 tienen otros horarios).' },
  { n: 'Þingvellir', lat: 64.2560, lon: -21.1240, price: '1000 kr (6 a 9 asientos: 1200)', t: 1440, apps: ['checkit', 'maquina'], note: 'Vale todo el día en los parkings del parque.' },
  { n: 'Reykjadalur', lat: 64.0230, lon: -21.2120, price: '300 kr 1 h · 1000 kr 5 h', apps: ['parka'] },
  { n: 'Geysir', lat: 64.3110, lon: -20.3000, price: 'desde 1080 kr', apps: ['parka'] },
  { n: 'Kerið', lat: 64.0410, lon: -20.8850, price: 'Parking gratis · entrada 700 kr por persona', apps: [] },
  { n: 'Urriðafoss', lat: 63.9160, lon: -20.6740, price: '750 kr (2 h)', t: 120, apps: ['parka'], note: '10 minutos gratis.' },
  { n: 'Seljalandsfoss', lat: 63.6160, lon: -19.9930, price: '900 a 1000 kr', apps: ['checkit', 'maquina'] },
  { n: 'Skógafoss', lat: 63.5300, lon: -19.5120, price: 'desde 1000 kr (8 h)', t: 480, apps: ['parka'] },
  { n: 'Kvernufoss', lat: 63.5280, lon: -19.4840, price: '750 kr', apps: ['parka'] },
  { n: 'Sólheimajökull', lat: 63.5310, lon: -19.3690, price: '750 kr', apps: ['parka'] },
  { n: 'Avión de Sólheimasandur', lat: 63.4590, lon: -19.3650, price: '750 kr', apps: ['parka'] },
  { n: 'Dyrhólaey', lat: 63.4020, lon: -19.1280, price: '750 kr', apps: ['parka'] },
  { n: 'Reynisfjara', lat: 63.4050, lon: -19.0450, price: 'Abajo 1000 kr · arriba 750 kr (3 h)', t: 180, apps: ['parka'] },
  { n: 'Fjaðrárgljúfur', lat: 63.7710, lon: -18.1720, price: '1000 kr', apps: ['parka'] },
  { n: 'Skaftafell', lat: 64.0160, lon: -16.9660, price: '1110 kr (6 a 9 asientos: 1440)', apps: ['parka'], note: '50% de descuento en Jökulsárlón el mismo día.' },
  { n: 'Fjallsárlón', lat: 64.0150, lon: -16.3720, price: '1000 kr', apps: ['parka'] },
  { n: 'Jökulsárlón / Diamond Beach', lat: 64.0480, lon: -16.1790, price: '1110 kr por día (6 a 9 asientos: 1440)', t: 1440, apps: ['parka'] },
  { n: 'Stokksnes', lat: 64.2480, lon: -14.9690, price: '1100 a 1200 kr por persona', apps: ['otro'], note: 'Se paga en el café Viking. Es por persona, no por auto: entre cinco, hasta 6000 kr.' },
  { n: 'Hengifoss', lat: 65.0720, lon: -14.8800, price: '1000 kr', apps: ['checkit'] },
  { n: 'Stuðlagil', lat: 65.1570, lon: -15.3090, price: '1000 kr (cada lado)', apps: ['parka'] },
  { n: 'Hverir', lat: 65.6410, lon: -16.8090, price: '1200 a 1400 kr', apps: ['easypark'] },
  { n: 'Hverfjall', lat: 65.6050, lon: -16.8720, price: '1000 a 1200 kr', apps: ['parka'] },
  { n: 'Húsavík', lat: 66.0450, lon: -17.3400, price: '250 kr 1.ª h · 500 kr/h extra', apps: ['parka'], note: 'Solo del 1/5 al 30/9. Cámara lee la patente.' },
  { n: 'Akureyri centro', lat: 65.6830, lon: -18.0900, price: 'P1 225 kr/h · P2 113 kr/h', apps: ['parka', 'easypark'], note: 'Días hábiles 10–16 h.' },
  { n: 'Hvítserkur', lat: 65.6060, lon: -20.6370, price: '1100 kr', apps: ['parka'] },
  { n: 'Dynjandi', lat: 65.7330, lon: -23.2000, price: 'desde 1100 kr', apps: ['parka'] },
  { n: 'Kirkjufell', lat: 64.9270, lon: -23.3090, price: '1000 a 1400 kr', apps: ['easypark', 'maquina'] },
  { n: 'PN Snæfellsjökull (Lóndrangar)', lat: 64.7360, lon: -23.7760, price: '1110 kr', apps: ['parka'] },
  { n: 'Glanni', lat: 64.7470, lon: -21.5450, price: '1000 kr', apps: ['parka'] },
  { n: 'Seltún (Krýsuvík)', lat: 63.8960, lon: -22.0530, price: '750 kr', apps: ['checkit'] },
  { n: 'Reykjanesviti', lat: 63.8150, lon: -22.7040, price: '1000 kr', apps: ['parka'] },
  { n: 'Fagradalsfjall', lat: 63.8950, lon: -22.2700, price: '1000 kr', apps: ['parka'] },
  { n: 'Hveradalir', lat: 64.0202, lon: -21.3973, price: 'desde 1000 kr', apps: ['parka'] },
  { n: 'Gluggafoss', lat: 63.7209, lon: -19.8926, price: '1000 kr', apps: ['parka'] },
  { n: 'Iglesia de Vík', lat: 63.4205, lon: -19.0029, price: '500 kr', apps: ['parka'] },
  { n: 'Múlagljúfur', lat: 63.9896, lon: -16.4588, price: '1000 kr', apps: ['parka'], note: '10 minutos gratis. Vale hasta la medianoche.' },
  { n: 'Víti (Krafla)', lat: 65.7176, lon: -16.7549, price: '800 kr', apps: ['easypark'] },
  { n: 'Leirhnjúkur', lat: 65.7125, lon: -16.7720, price: '800 kr', apps: ['easypark'], note: 'Se cobra aparte de Víti.' },
  { n: 'Illugastaðir (focas)', lat: 65.6076, lon: -20.8781, price: '1000 kr', apps: ['parka'], note: 'Gratis si duermen en el camping.' },
  { n: 'Ytri Tunga (focas)', lat: 64.8027, lon: -23.0803, price: '650 a 900 kr', apps: ['checkit', 'maquina'] },
  { n: 'Brúarfoss', lat: 64.2643, lon: -20.5158, price: '750 kr (4 h)', apps: ['parka'] },
  { n: 'Faxafoss', lat: 64.2262, lon: -20.3360, price: '900 kr (8 h)', apps: ['parka'] }
];

// Peajes: son dos en toda Islandia, los dos en la ruta 1. No hay barrera, una cámara lee la patente. Revisado el 26/12/2026 (vegagerdin.is, veggjald.is, Höldur)
ISL.tolls = [
  { n: 'Puente de Hornafjörður', lat: 64.2937, lon: -15.3500, price: '1500 kr', w: 'https://spolur.is/en', how: 'Hasta 3,5 toneladas; más pesada, 2100. Se paga después de cruzar, en spolur.is: la patente puede tardar 12 horas en aparecer.' },
  { n: 'Túnel Vaðlaheiðargöng', lat: 65.7152, lon: -17.9718, price: '2216 kr', w: 'https://www.veggjald.is/en', how: 'Hasta 3,5 toneladas; más pesada, 3087. Se paga en veggjald.is, desde 24 horas antes hasta 24 horas después. Si no, la rentadora suma un recargo.' }
];

// Estaciones que figuran en OpenStreetMap pero ya no venden. Reykjahlíð: sin nafta desde noviembre de 2026 (mbl.is, 3/11/2026)
ISL.noFuel = [{ n: 'N1 Reykjahlíð', lat: 65.6417, lon: -16.9112 }];

// La ruta 1 cada 20 km, arrancando en Reykjavík hacia el sur (OSRM): sirve para estimar sin señal cuánto hay por ruta y no en línea recta sobre los glaciares
ISL.ring = [[64.13,-21.8], [64.04,-21.47], [63.98,-21.15], [63.94,-20.78], [63.87,-20.47], [63.74,-20.23], [63.6,-19.99], [63.53,-19.62], [63.47,-19.26], [63.42,-18.98], [63.47,-18.6], [63.62,-18.45], [63.74,-18.18], [63.85,-17.9], [63.95,-17.61], [63.95,-17.22], [63.99,-16.89], [63.88,-16.63], [64.01,-16.37], [64.12,-16.09], [64.19,-15.75], [64.29,-15.44], [64.28,-15.05], [64.42,-14.87], [64.42,-14.54], [64.55,-14.61], [64.64,-14.5], [64.7,-14.39], [64.75,-14.38], [64.72,-14.05], [64.8,-13.89], [64.87,-13.76], [64.94,-14.06], [65.04,-14.34], [65.21,-14.35], [65.36,-14.51], [65.38,-14.75], [65.31,-15.15], [65.39,-15.43], [65.46,-15.74], [65.46,-16.02], [65.57,-16.06], [65.65,-16.4], [65.65,-16.82], [65.59,-17.12], [65.71,-17.37], [65.71,-17.66], [65.7,-18.01], [65.75,-18.26], [65.61,-18.51], [65.47,-18.73], [65.43,-19.14], [65.55,-19.4], [65.51,-19.73], [65.59,-20.09], [65.61,-20.31], [65.47,-20.5], [65.35,-20.76], [65.34,-21.06], [65.17,-21.06], [65.0,-21.07], [64.85,-21.22], [64.76,-21.55], [64.62,-21.78], [64.49,-21.94], [64.35,-21.81], [64.22,-21.81]];

// Guardias abiertas las 24 horas según island.is (26/12/2026)
ISL.er = [
  { n: 'Landspítali Fossvogur, Reykjavík', lat: 64.12207, lon: -21.8887, ph: '+354 543 1000', at: 'Áland 6' },
  { n: 'Hospital de Keflavík (HSS)', lat: 64.00109, lon: -22.55517, ph: '+354 422 0500', at: 'Skólavegur 6, Reykjanesbær' },
  { n: 'Hospital de Selfoss (HSU)', lat: 63.93919, lon: -20.98701, ph: '+354 432 2000', at: 'Médico y enfermería las 24 horas' },
  { n: 'Hospital de Akureyri (SAk)', lat: 65.67331, lon: -18.09364, ph: '+354 463 0800', at: 'Entrada C' },
  { n: 'Hospital de Neskaupstaður (HSA)', lat: 65.14841, lon: -13.67603, ph: '+354 470 1450', at: 'El hospital del este. Llamá antes de ir' }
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

// Tramos de la Ring Road (ruta 1) en el servicio de Vegagerðin, por su IdButur. Revisado el 24/12/2026.
ISL.ringRoad = [252090037, 253020037, 770040037, 801040037, 801100037, 804020037, 810040037, 812050037, 812090037, 814700037, 901010037, 901020037, 901030037, 901040037, 901050037, 901130037, 901210037, 901220037, 901230037, 902010037, 902020037, 902030037, 902040037, 902340037, 903010037, 903020037, 903030037, 904000037, 904010037, 904040037, 904050037, 904060037, 904690037, 907150037, 907160037, 907210037, 908010037, 908020037, 908030037, 908040037, 909000037, 909010037, 909020037, 909030037, 909060037, 909350037, 909360037, 910010037, 910020037, 910030037, 910040037, 910460037, 911000037, 911010037, 911020037, 911030037, 911040037, 911080037, 911210037, 911260037, 911270037, 911400037, 911430037, 911440037, 912010037, 912020037, 912030037, 912040037, 912060037, 912070037, 912080037, 912090037, 914020037, 1410010037];

// Altura en metros de los lugares del viaje, campings y pueblos, por "lat,lon" con dos decimales (modelo de terreno de Copernicus y Terrain Tiles).
// Sirve para elegir una estación de Veður a una altura parecida. Los lugares que no están acá la reciben junto con las ráfagas.
ISL.elev = {"63.98,-22.63":37,"63.88,-22.05":153,"63.89,-22.05":164,"63.84,-21.71":0,"63.89,-21.50":65,"64.02,-21.40":320,"64.00,-21.18":37,"64.00,-21.19":42,"64.05,-21.22":271,"64.04,-20.89":83,"63.92,-20.67":16,"63.72,-19.89":142,"63.62,-19.99":54,"63.58,-19.83":39,"63.53,-19.51":97,"63.53,-19.48":113,"63.53,-19.36":105,"63.42,-19.00":39,"63.75,-18.16":64,"63.77,-18.17":58,"63.80,-18.06":49,"63.85,-17.87":52,"63.96,-17.48":51,"64.02,-16.97":87,"64.02,-16.98":160,"64.03,-16.98":251,"64.00,-16.89":89,"63.99,-16.46":153,"64.04,-16.18":0,"64.26,-15.20":3,"64.25,-14.99":12,"64.32,-14.94":14,"64.34,-14.95":51,"64.40,-14.54":13,"64.64,-14.54":83,"64.80,-14.56":76,"64.79,-14.01":20,"64.93,-13.92":113,"65.27,-14.32":271,"65.26,-14.41":32,"65.33,-15.08":394,"65.18,-15.26":262,"65.80,-16.38":317,"65.81,-16.40":335,"65.83,-16.40":273,"65.72,-16.75":568,"65.72,-16.79":573,"65.64,-16.81":360,"65.64,-16.85":323,"65.61,-16.87":395,"65.62,-16.92":282,"65.68,-17.55":116,"65.69,-18.06":0,"65.67,-18.04":4,"65.63,-18.58":247,"65.97,-18.53":7,"65.90,-18.63":168,"65.86,-18.73":117,"65.86,-18.76":139,"65.44,-19.04":307,"65.61,-19.50":24,"65.75,-19.56":0,"65.49,-20.36":4,"65.33,-20.57":98,"65.47,-20.60":156,"65.61,-20.64":6,"65.61,-20.88":5,"65.01,-21.89":55,"64.99,-22.61":31,"64.94,-22.91":85,"64.95,-23.12":0,"64.91,-23.22":68,"64.92,-23.31":0,"64.93,-23.31":12,"64.89,-23.80":52,"64.90,-23.81":43,"64.77,-23.62":0,"64.80,-23.65":254,"64.85,-23.40":202,"64.80,-23.08":4,"64.86,-22.37":53,"64.83,-22.32":22,"64.78,-21.56":258,"64.66,-21.41":28,"64.70,-20.98":82,"64.35,-21.45":4,"64.26,-21.37":173,"64.27,-21.12":135,"64.26,-20.52":124,"64.31,-20.30":107,"64.33,-20.12":181,"64.23,-20.34":80,"64.04,-22.70":7,"64.15,-21.88":11,"64.08,-22.69":3,"63.93,-20.99":19,"64.28,-21.09":118,"64.31,-20.23":120,"63.72,-20.04":47,"63.72,-20.01":55,"63.52,-19.51":26,"64.66,-14.28":0,"64.76,-14.50":67,"65.71,-14.92":60,"65.65,-16.92":293,"65.70,-17.35":79,"65.71,-17.89":125,"65.65,-18.08":48,"65.47,-19.36":54,"64.65,-21.41":29,"64.59,-21.58":42,"64.77,-22.31":11,"65.07,-22.73":11,"64.92,-23.26":16,"64.15,-21.94":5,"63.98,-22.61":25,"63.93,-21.00":5,"63.42,-19.01":10,"63.79,-18.06":81,"64.25,-15.21":4,"65.27,-14.39":27,"65.64,-16.91":281,"66.05,-17.34":11,"65.68,-18.09":6,"65.66,-20.28":4,"64.54,-21.92":1,"65.08,-22.73":12,"66.08,-23.14":53};

// La Ring Road en partes, en el sentido del viaje: [desde, hasta, km, tramos en orden]. Þrengslavegur (ruta 39) figura en la lista de arriba, pero es una alternativa a Hellisheiði: va aparte.
ISL.ringAlt = 902340037;
ISL.ringParts = [
  ['Reykjavík', 'Vík', 233, [914020037, 1410010037, 903010037, 253020037, 902010037, 902020037, 252090037, 902030037, 902040037, 901130037, 901230037, 901220037, 901210037, 901050037, 901040037]],
  ['Vík', 'Höfn', 258, [801100037, 901030037, 801040037, 901020037, 901010037, 912090037, 812090037, 912080037, 912070037, 912060037, 812050037]],
  ['Höfn', 'Egilsstaðir', 255, [912040037, 912030037, 912020037, 912010037, 911080037, 911400037, 911270037, 911440037, 911260037, 911430037, 911210037]],
  ['Egilsstaðir', 'Mývatn', 168, [911040037, 911030037, 911020037, 911010037, 911000037, 910460037, 910040037, 810040037]],
  ['Mývatn', 'Akureyri', 81, [910030037, 910020037, 910010037, 909060037, 909000037, 909350037]],
  ['Akureyri', 'Blönduós', 146, [909360037, 909030037, 909020037, 909010037, 908040037, 908030037, 908020037, 908010037]],
  ['Blönduós', 'Borgarnes', 172, [907210037, 770040037, 907160037, 907150037, 904060037, 904050037, 904040037]],
  ['Borgarnes', 'Reykjavík', 89, [804020037, 904010037, 904000037, 904690037, 814700037, 903030037, 903020037]]
];
