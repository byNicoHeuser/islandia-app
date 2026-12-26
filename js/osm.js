// Convierte la respuesta de OpenStreetMap (Overpass) a la lista de servicios de la app. Lo usan la app y scripts/fetch-services.mjs.
export const readOsm = els => els.map(e => {
  const t = e.tags || {}, c = e.center || e; if (t.access === 'private') return null;
  const k = t.amenity === 'fuel' ? 'fuel' : t.amenity === 'toilets' ? 'toilets' : t.shop ? 'supermarket' : t.tourism === 'camp_site' ? 'camp' : /hospital|clinic|pharmacy/.test(t.amenity || '') ? 'health' : 'pool';
  return { k, n: t.name || t.brand || t.operator || '', lat: +(+c.lat).toFixed(5), lon: +(+c.lon).toFixed(5), h: t.opening_hours || '', ph: t.phone || t['contact:phone'] || '', w: t.website || '', x: t.shop === 'convenience' ? 'Almacén' : t.amenity === 'pharmacy' ? 'Farmacia' : t.amenity === 'hospital' ? 'Hospital' : t.amenity === 'clinic' ? 'Centro de salud' : '', fee: t.fee || '' };
}).filter(x => x && x.lat && x.lon);
export const OSMQ = `[out:json][timeout:60];area["ISO3166-1"="IS"][admin_level=2]->.a;(nwr[amenity~"^(fuel|toilets|hospital|clinic|pharmacy)$"](area.a);nwr[shop~"^(supermarket|convenience)$"](area.a);nwr[tourism=camp_site](area.a);nwr[leisure=sports_centre][sport=swimming](area.a);nwr[amenity=public_bath](area.a););out tags center qt;`;
