// Convierte la respuesta de OpenStreetMap (Overpass) a la lista de servicios de la app. Lo usan la app y scripts/fetch-services.mjs.
export const readOsm = els => els.map(e => {
  const t = e.tags || {}, c = e.center || e; if (t.access === 'private') return null;
  const k = t.amenity === 'fuel' ? 'fuel' : t.amenity === 'toilets' ? 'toilets' : t.shop ? 'supermarket' : t.tourism === 'camp_site' ? 'camp' : /hospital|clinic|pharmacy/.test(t.amenity || '') ? 'health' : 'pool';
  return { k, n: t.name || t.brand || t.operator || '', lat: +(+c.lat).toFixed(5), lon: +(+c.lon).toFixed(5), h: t.opening_hours || '', ph: t.phone || t['contact:phone'] || '', w: t.website || '', x: t.shop === 'convenience' ? 'Almacén' : t.amenity === 'pharmacy' ? 'Farmacia' : t.amenity === 'hospital' ? 'Hospital' : t.amenity === 'clinic' ? 'Centro de salud' : '', fee: t.fee || '' };
}).filter(x => x && x.lat && x.lon);
export const OSMQ = `[out:json][timeout:60];area["ISO3166-1"="IS"][admin_level=2]->.a;(nwr[amenity~"^(fuel|toilets|hospital|clinic|pharmacy)$"](area.a);nwr[shop~"^(supermarket|convenience)$"](area.a);nwr[tourism=camp_site](area.a);nwr[leisure=sports_centre][sport=swimming](area.a);nwr[amenity=public_bath](area.a););out tags center qt;`;

/* horarios de OpenStreetMap ("Mo-Fr 08:00-16:00; Sa off"): en castellano, y si ahora está abierto */
const WD = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'], ES = { Mo: 'lun', Tu: 'mar', We: 'mié', Th: 'jue', Fr: 'vie', Sa: 'sáb', Su: 'dom', PH: 'feriados' };
const DAY = '(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)', HRS = '\\d\\d:\\d\\d-\\d\\d:\\d\\d', RULE = new RegExp(`^(?:(${DAY}(?:-${DAY})?(?:,\\s?${DAY}(?:-${DAY})?)*):? )?(off|closed|${HRS}(?:,\\s?${HRS})*)$`);
const FIXED = ['01-01', '05-01', '06-17', '12-24', '12-25', '12-26', '12-31'];
export const hoursText = h => !h ? '' : h.trim() === '24/7' ? 'las 24 horas' : h.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, d => ES[d]).replace(/\b(off|closed)\b/g, 'cerrado').replace(/;\s*/g, '; ').replace(/,(?=\S)/g, ', ');
// true, false, o null si el horario falta o tiene una forma que no se entiende con seguridad
export function openAt(h, t) {
  if (!h) return null; if (h.trim() === '24/7') return true;
  const d = new Date(t), day = WD[d.getUTCDay()], m = d.getUTCHours() * 60 + d.getUTCMinutes(), hol = FIXED.includes(d.toISOString().slice(5, 10)); let out = false, ph = null;
  for (const r of h.replace(/;\s*$/, '').split(';')) {
    const x = r.trim().match(RULE); if (!x) return null;
    const on = /off|closed/.test(x[2]) ? false : x[2].split(',').some(z => { const [a, b] = z.trim().split('-').map(y => y.slice(0, 2) * 60 + +y.slice(3)); return b > a ? m >= a && m < b : m >= a || m < b; });
    const days = x[1] ? x[1].split(',').flatMap(z => { const [a, b] = z.trim().split('-'); if (!b || a === 'PH') return [a]; const i = WD.indexOf(a), n = (WD.indexOf(b) - i + 7) % 7; return Array.from({ length: n + 1 }, (_, k) => WD[(i + k) % 7]); }) : WD;
    if (days.includes(day)) out = on; if (days.includes('PH')) ph = on;
  }
  return hol ? ph : out;
}
export const openLabel = (h, t = Date.now()) => ({ true: 'abierto ahora', false: 'cerrado ahora' })[openAt(h, t)] || '';
