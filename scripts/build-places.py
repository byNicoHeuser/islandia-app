#!/usr/bin/env python3
"""Arma assets/places.txt: todos los lugares con nombre de Islandia, para buscar sin señal.

Se corre a mano (los nombres casi no cambian) y el resultado se sube al repositorio:
    pip install iceaddr pyarrow shapely requests
    python3 scripts/build-places.py

Fuentes:
- Nombres oficiales: IS 50V Örnefni, Landmælingar Íslands (hoy Náttúrufræðistofnun), CC BY 4.0. Vienen en el paquete iceaddr.
- Calles, granjas y casas con nombre: Staðfangaskrá, registro oficial de direcciones. También en iceaddr.
- Naturaleza, pueblos, senderos, edificios y servicios: OpenStreetMap (ODbL), leído de Overture Maps.
- Alojamientos, comida y museos: Overture Maps Places (CDLA Permissive 2.0 y Apache 2.0), si su dirección coincide con el registro oficial.

Formato (lo lee js/places.js):
  línea 1: JSON con la fecha, los pueblos, los tipos {letra: nombre} y cuántas líneas tiene cada nivel de importancia
  resto:   nombre <tab> puntos. Cada punto es la letra del tipo y la posición en base 94: 5 letras (unos 5 m) si el tipo está
           en mayúscula, 4 letras (unos 60 m) si está en minúscula. Ordenado por nivel y, adentro, por nombre: así comprime mejor.
"""
import io, json, re, sqlite3, sys, unicodedata
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from importlib.resources import files
from math import cos, hypot, radians
from pathlib import Path

import pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq, requests
from shapely import wkb

OUT = Path(__file__).resolve().parent.parent / 'assets' / 'places.txt'
BUCKET = 'https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/'
S, N, W, E = 63.1, 67.3, -25.0, -13.0  # igual que en js/places.js

# ---------- tipos: la letra mayúscula es posición precisa; la minúscula, la aproximada de los nombres oficiales ----------
KINDS = {
    'A': 'Ciudad', 'B': 'Pueblo', 'C': 'Caserío', 'D': 'Barrio', 'E': 'Municipio o región', 'F': 'Granja o casa', 'G': 'Calle', 'H': 'Edificio',
    'I': 'Monte', 'J': 'Volcán', 'K': 'Valle o cañón', 'L': 'Isla', 'M': 'Glaciar', 'N': 'Acantilado', 'O': 'Cueva', 'P': 'Península o cabo', 'Q': 'Playa',
    'R': 'Paso de montaña', 'S': 'Bosque', 'T': 'Paraje', 'U': 'Cráter', 'V': 'Cascada', 'W': 'Lago', 'X': 'Bahía o fiordo', 'Y': 'Termas', 'Z': 'Río',
    '0': 'Mirador', '1': 'Camping', '2': 'Aeropuerto o pista', '3': 'Ferry', '4': 'Puente', '5': 'Parking', '6': 'Parque o reserva', '7': 'Golf', '8': 'Esquí',
    '9': 'Sendero o camino', '!': 'Alojamiento', '"': 'Comida', '#': 'Museo o cultura', '$': 'Atracción', '%': 'Iglesia', '&': 'Pileta o spa',
    '(': 'Central de energía', '*': 'Géiser',
    'a': 'Pueblo', 'b': 'Municipio o región', 'c': 'Monte', 'd': 'Valle o cañón', 'e': 'Glaciar', 'f': 'Cueva', 'g': 'Playa o arenal', 'h': 'Campo de lava',
    'i': 'Paraje', 'j': 'Cascada', 'k': 'Lago', 'l': 'Termas', 'm': 'Río o arroyo', 'n': 'Río o lago', 'o': 'Bahía o fiordo', 'p': 'Costa', 'q': 'Túnel', 'r': 'Aeropuerto o pista',
}
LAND = dict(peak='I', hill='I', ridge='I', mountain_range='I', volcano='J', valley='K', islet='L', island='L', archipelago='L', glacier='M', cliff='N', cave_entrance='O',
            peninsula='P', beach='Q', saddle='R', wood='S', forest='S', bare_rock='T', grassland='T', wetland='T', scree='T', scrub='T', heath='T', rock='T', stone='T',
            sand='T', shingle='T', fell='T', volcanic_caldera_rim='U')
WATER = dict(waterfall='V', lake='W', pond='W', water='W', lagoon='W', reservoir='W', bay='X', cape='P', hot_spring='Y', geyser='*', spring='Y', river='Z', swimming_pool='&')
INFRA = dict(viewpoint='0', camp_site='1', airport='2', airstrip='2', regional_airport='2', international_airport='2', ferry_terminal='3', bridge='4', parking='5', plant='(')
USE = dict(farmyard='F', camp_site='1', residential='D', park='6', natural_monument='6', nature_reserve='6', national_park='6', protected_landscape_seascape='6',
           species_management_area='6', wilderness_area='6', golf_course='7', downhill='8', nordic='8', plaza='T')
BUILDING = dict(church='%', chapel='%', monastery='%', hotel='!', residential='H', commercial='H', civic='H', entertainment='H', education='H', religious='H', medical='H', transportation='H')
DIV = dict(city='A', town='B', village='B', hamlet='C', neighborhood='D', macrohood='D', microhood='D', county='E', region='E')
POI = {'!': 'hotel lodging private_lodging bed_and_breakfast resort hostel inn', '"': 'restaurant casual_eatery cafe coffee_shop fast_food_restaurant bar brewery food_truck_stand bakery',
       '#': 'museum art_gallery cultural_center theatre_venue library', '&': 'swimming_pool hot_springs', '$': 'historic_site amusement_attraction tourist_attraction zoo aquarium'}
POI = {c: k for k, l in POI.items() for c in l.split()}
# lugares muy buscados que Overture no trae o trae solo como nombre suelto, puestos a mano con la posición de OpenStreetMap (dic 2026)
FAMOUS = [
    ('Sky Lagoon', '&', 64.11647, -21.94644), ('Secret Lagoon|Laguna Secreta|Gamla laugin', '&', 64.13719, -20.30902), ('Laugarvatn Fontana', '&', 64.21481, -20.73022),
    ('Jarðböðin við Mývatn|Mývatn Nature Baths|Earth Lagoon', '&', 65.63046, -16.8476), ('Forest Lagoon|Skógarböðin', '&', 65.66992, -18.0418), ('Vök Baths', '&', 65.30307, -14.44748),
    ('Brú milli heimsálfa|Bridge Between Continents|Puente entre Continentes', '$', 63.8683, -22.67554), ('Reykjanesviti', 'H', 63.81561, -22.70437),
    ('Sólfar|Sun Voyager', '$', 64.14761, -21.92226), ('The Lava Tunnel|Túnel de lava', 'O', 63.93992, -21.39633), ('Eggin í Gleðivík', '$', 64.66191, -14.29513), ('Kolugljúfur', 'K', 65.33338, -20.5713),
    ('Garðar BA 64', '$', 65.51675, -23.83679), ('FlyOver Iceland', '$', 64.15658, -21.94879), ('Icelandic Lava Show', '$', 63.41841, -19.01024), ('Heimskautsgerðið|Arctic Henge', '$', 66.4622, -15.96233),
    ('Sólheimasandur Plane Wreck|Avión de Sólheimasandur', '$', 63.459, -19.365), ('Fjaðrárgljúfur', 'K', 63.7726, -18.17372), ('Hverir', 'Y', 65.64114, -16.80918), ('Lóndrangar', 'N', 64.73241, -23.7839),
    ('Þórsmörk|Thorsmork', 'K', 63.696, -19.46), ('Blue Lagoon|Bláa lónið|Laguna Azul', '&', 63.88005, -22.44935), ('Laugavegur', 'G', 64.14319, -21.90969),
]
# otros nombres, en castellano o en inglés, de lugares que ya están
ALIAS = {'Playa Negra': 'Reynisfjara', 'Black Sand Beach': 'Reynisfjara', 'Playa de los Diamantes': 'Diamond Beach', 'Laguna de los Glaciares': 'Jökulsárlón'}
# los nombres oficiales no dicen si es un monte o un valle: se deduce de la terminación, y si no es clara queda el tipo general
ENDS = {'land': [('c', 'fjall fjöll fell tindur tindar hnúkur hnúkar hnjúkur hnjúkar hyrna'), ('d', 'dalur dalir gljúfur gil'), ('h', 'hraun'), ('f', 'hellir'), ('g', 'sandur sandar fjara')],
        'water': [('j', 'foss fossar'), ('k', 'vatn vötn tjörn tjarnir lón'), ('l', 'hver hverir laug laugar'), ('m', 'á ár fljót kvísl kvíslar lækur lækir')],
        'sea': [('o', 'fjörður firðir vík vogur flói')]}


def key(s):
    """La misma simplificación que `key` en js/core.js."""
    s = ''.join(c for c in unicodedata.normalize('NFD', s) if not '\u0300' <= c <= '\u036f').lower()
    s = s.replace('ð', 'd').replace('þ', 'th').replace('æ', 'ae')
    return re.sub(r'([a-z])\1+', r'\1', re.sub(r'[^a-z0-9]+', ' ', s).strip())


# ---------- Overture: solo se bajan los pedazos de cada archivo que tocan Islandia ----------
http = requests.Session()
http.mount('https://', requests.adapters.HTTPAdapter(pool_maxsize=32, max_retries=4))


def listing(**q):
    r = http.get(BUCKET, params={'list-type': '2', **q}, timeout=60)
    r.raise_for_status()
    return r.text


class Remote(io.RawIOBase):
    """Archivo remoto que se lee por partes. El final, donde está el índice, se baja de una vez."""
    TAIL = 2_000_000

    def __init__(self, name, size):
        self.name, self.size, self.pos, self.end = name, size, 0, None

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos

    def seek(self, to, whence=0):
        self.pos = to + (0, self.pos, self.size)[whence]
        return self.pos

    def part(self, a, b):
        r = http.get(BUCKET + self.name, headers={'Range': f'bytes={a}-{b - 1}'}, timeout=120)
        r.raise_for_status()
        return r.content

    def read(self, n=-1):
        a, b = self.pos, self.size if n < 0 else min(self.size, self.pos + n)
        if b <= a: return b''
        self.pos, t0 = b, max(0, self.size - self.TAIL)
        if a < t0: return self.part(a, b)
        self.end = self.end or self.part(t0, self.size)
        return self.end[a - t0:b - t0]

    def readinto(self, buf):
        d = self.read(len(buf))
        buf[:len(d)] = d
        return len(d)


COLS = ['names', 'bbox', 'geometry', 'subtype', 'class', 'source_tags', 'wikidata', 'country', 'confidence', 'operating_status', 'basic_category', 'addresses']


def iceland(name, size):
    f = pq.ParquetFile(Remote(name, size), pre_buffer=True)
    m = f.metadata
    at = {m.row_group(0).column(i).path_in_schema: i for i in range(m.num_columns)}

    def touches(g):
        s = lambda c: m.row_group(g).column(at['bbox.' + c]).statistics
        return s('xmin').min <= E and s('xmax').max >= W and s('ymin').min <= N and s('ymax').max >= S
    groups = [g for g in range(m.num_row_groups) if touches(g)]
    if not groups: return []
    t = f.read_row_groups(groups, columns=[c for c in COLS if c in f.schema_arrow.names], use_threads=False)
    b = t['bbox'].combine_chunks()
    v = lambda c: pc.struct_field(b, c)
    inside = pc.and_(pc.and_(pc.greater_equal(v('xmin'), W), pc.less_equal(v('xmax'), E)), pc.and_(pc.greater_equal(v('ymin'), S), pc.less_equal(v('ymax'), N)))
    return t.filter(pc.and_(inside, pc.is_valid(pc.struct_field(t['names'].combine_chunks(), 'primary')))).drop_columns(['bbox']).to_pylist()


def overture(release, kind):
    x = listing(prefix=f'{release}theme={kind}/')
    fs = [(k, int(z)) for k, z in zip(re.findall(r'<Key>([^<]+)', x), re.findall(r'<Size>(\d+)', x)) if k.endswith('.parquet')]
    with ThreadPoolExecutor(8) as ex: rows = [r for l in ex.map(lambda a: iceland(*a), fs) for r in l]
    print(f'{kind}: {len(rows)} con nombre', file=sys.stderr)
    return rows


def point(raw):
    g = wkb.loads(raw)
    p = g.interpolate(.5, normalized=True) if g.geom_type == 'LineString' else g.representative_point()
    return p.y, p.x


# ---------- juntar todo, de lo más confiable a lo menos ----------
found = []  # (nivel, nombre, tipo, lat, lon)


def add(level, name, kind, lat, lon):
    name = re.sub(r'\s+', ' ', name or '').strip()
    if 1 < len(name) <= 60 and key(name) and S < lat < N and W < lon < E: found.append((level, name, kind, lat, lon))


def names_of(r):
    """El nombre local y los que un turista puede conocer: inglés, español y nombres alternativos."""
    n = r['names']
    out = [n['primary']] + [v for l, v in n.get('common') or [] if l in ('en', 'es', 'is')] + [x['value'] for x in n.get('rules') or [] if x.get('variant') in ('alternate', 'common') and x.get('language') in (None, 'en', 'es', 'is')]
    for k, v in r.get('source_tags') or []:
        if k in ('alt_name', 'alt_name:en', 'loc_name', 'name:en', 'name:es'): out += v.split(';')
    seen = set()
    return [x for x in out if not (key(x) in seen or seen.add(key(x)))]


def osm(rows, kinds, level):
    for r in rows:
        k = kinds.get(r['class']) or kinds.get(r['subtype'])
        if not k or r.get('country') not in (None, 'IS'): continue
        big = r.get('wikidata') or any(t in ('wikipedia', 'wikidata') for t, _ in r.get('source_tags') or [])
        for n in names_of(r): add(0 if big and k != 'E' else level, n, k, *point(r['geometry']))


def main():
    release = sorted(re.findall(r'<Prefix>(release/[^<]+/)</Prefix>', listing(prefix='release/', delimiter='/')))[-1]
    print(release, file=sys.stderr)
    for ns, *at in FAMOUS:
        for n in ns.split('|'): add(0, n, *at)
    div = overture(release, 'divisions/type=division')
    osm([r for r in div if r['subtype'] == 'locality'], DIV, 0)
    osm(overture(release, 'base/type=water'), {k: v for k, v in WATER.items() if k != 'river'}, 1)
    osm(overture(release, 'base/type=land'), LAND, 1)
    use, infra = overture(release, 'base/type=land_use'), overture(release, 'base/type=infrastructure')
    osm(use, {k: v for k, v in USE.items() if k != 'farmyard'}, 1)
    osm(infra, {k: v for k, v in INFRA.items() if k not in ('bridge', 'parking') and v != '2'}, 1)
    built = [r for r in overture(release, 'buildings/type=building') if r['class'] not in ('storage_tank', 'shed', 'garage', 'service', 'stable', 'barn', 'farm_auxiliary', 'greenhouse')]
    osm([r for r in built if r['subtype'] not in (None, 'residential')], BUILDING, 1)
    osm([r for r in div if r['subtype'] != 'locality'], DIV, 2)
    db = sqlite3.connect(f"file:{files('iceaddr') / 'iceaddr.db'}?mode=ro", uri=True)
    names = db.execute('SELECT nafn, flokkur, lat_wgs84, long_wgs84 FROM ornefni WHERE lat_wgs84 IS NOT NULL').fetchall()
    general = {'Land': ('land', 'i'), 'Vatn': ('water', 'n'), 'Sjáv': ('sea', 'p'), 'Jökl': ('ice', 'e'), 'Þétt': ('', 'a'), 'Svei': ('', 'b'), 'Hrep': ('', 'b'), 'Sýsl': ('', 'b'), 'Jarð': ('', 'q'), 'Flug': ('', 'r')}

    def official(sizes, level):
        for n, f, lat, lon in names:
            size = 'Lítið' if f.endswith('Lítið') else 'Mið' if f.endswith('Mið') else 'Stórt'
            if size not in sizes or f[:4] not in general: continue
            fam, k = general[f[:4]]
            low = n.lower()
            k = next((c for c, ends in ENDS.get(fam, []) if any(low.endswith(e) and len(low) > len(e) for e in ends.split())), k)
            add(level, n, k, lat, lon)
    official(('Stórt',), 1)
    official(('Mið',), 1)

    streets, homes, registry = defaultdict(list), [], defaultdict(list)
    for n, dative, no, letter, special, extra, post, lat, lon in db.execute('SELECT heiti_nf, heiti_tgf, husnr, bokst, serheiti, vidsk, postnr, lat_wgs84, long_wgs84 FROM stadfong WHERE lat_wgs84 IS NOT NULL'):
        for x in {n, dative}: registry[key(x or ''), no or 0].append((lat, lon))
        if special: add(2, special, 'H', lat, lon)
        if no: streets[n, post].append((lat, lon))
        elif not extra and not letter and not re.search(r'\d|\b(lóð|land|spennistöð|mastur|bílg|sbl|dæla|dælustöð|vatnst|fjarsk)', n or '', re.I): homes.append((n, lat, lon))

    # muchos comercios de Overture Places están mal ubicados (el camping de Flúðir, a 309 km): entran solo los que quedan
    # a menos de 300 m de donde el registro oficial pone su propia dirección, y se usa la posición del registro
    for r in overture(release, 'places/type=place'):
        k, a = POI.get(r['basic_category']), re.match(r'\s*([^\d,]+?)\s*(?:(\d+).*)?$', ((r['addresses'] or [{}])[0].get('freeform') or '').split(',')[0])
        if not k or not a or r['confidence'] < .7 or 'closed' in (r['operating_status'] or ''): continue
        lat, lon = point(r['geometry'])
        d, at = min(((hypot(lat - y, (lon - x) * cos(radians(lat))) * 111.2, (y, x)) for y, x in registry.get((key(a[1]), int(a[2] or 0)), [])), default=(9, None))
        if d < .3:
            for n in names_of(r): add(1, n, k, *at)

    osm(use, {'farmyard': 'F'}, 2)
    for n, lat, lon in homes: add(2, n, 'F', lat, lon)
    for (n, _), l in streets.items():  # la dirección que queda más al medio de la calle
        lat, lon = (sorted(x)[len(l) // 2] for x in zip(*l))
        add(2, n, 'G', *min(l, key=lambda p: hypot(p[0] - lat, (p[1] - lon) * .42)))
    ways = [r for r in overture(release, 'transportation/type=segment') if r['subtype'] == 'road' and r['class'] not in ('residential', 'service', 'living_street')]
    osm(ways, defaultdict(lambda: '9'), 2)
    osm([r for r in infra if r['class'] != 'bridge' or re.search(r'(brú|brýr|bridge)$', r['names']['primary'], re.I)], {**{k: v for k, v in INFRA.items() if v == '2'}, 'bridge': '4', 'parking': '5'}, 2)  # los demás llevan el nombre de la calle o del río
    osm([r for r in built if r['subtype'] in (None, 'residential')], {**BUILDING, None: 'H'}, 2)
    official(('Lítið',), 3)

    for alias, name in ALIAS.items():
        real = min((x for x in found if x[1] == name), key=lambda x: x[0], default=None)
        if not real: print('sin lugar para el nombre', alias, file=sys.stderr); continue
        add(0, alias, *real[2:])

    # un mismo nombre cerca de otro igual es el mismo lugar: queda el primero, con el nivel más importante de los dos
    near, keep = defaultdict(list), []
    for level, name, kind, lat, lon in found:
        l = near[key(name)]
        r = 8 if kind in 'mZ9' else 3
        same = next((x for x in l if hypot(x[3] - lat, (x[4] - lon) * cos(radians(lat))) * 111.2 < r), None)
        if same: same[0] = min(same[0], level); continue
        l.append([level, name, kind, lat, lon])
        keep.append(l[-1])

    def pack(kind, lat, lon):
        size, a, o = (5, 62000, 117000) if kind in KINDS and not kind.islower() else (4, 8836, 8836)
        v, s = int((lat - S) / (N - S) * a) * o + int((lon - W) / (E - W) * o), ''
        for _ in range(size): v, d = divmod(v, 94); s = chr(33 + d) + s
        return kind + s
    lines = [defaultdict(list) for _ in range(4)]
    for level, name, kind, lat, lon in keep: lines[level][name].append(pack(kind, lat, lon))
    body = [n + '\t' + ''.join(sorted(p)) for l in lines for n, p in sorted(l.items(), key=lambda x: (key(x[0]), x[0]))]
    used = Counter(k for _, _, k, _, _ in keep)
    # pueblos para decir "a 8 km de": los de OpenStreetMap, con el nombre oficial si es otro (Vestmannaeyjar y no Vestmannaeyjabær)
    towns = {}
    for r in div:
        if r['class'] not in ('city', 'town', 'village') or r['country'] != 'IS': continue
        (lat, lon), alike, name = point(r['geometry']), {key(x) for x in names_of(r)}, r['names']['primary']
        close = sorted((hypot(a - lat, (o - lon) * cos(radians(lat))) * 111.2, n) for n, f, a, o in names if f == 'Þéttbýli')
        if not any(d < 10 and key(n) in alike for d, n in close) and close[0][0] < 1: name = close[0][1]
        towns.setdefault(name, [round(lat, 4), round(lon, 4)])
    head = {'t': date.today().isoformat(), 'n': len(keep), 'levels': [len(l) for l in lines], 'towns': [[n, *p] for n, p in sorted(towns.items())], 'kinds': {k: v for k, v in KINDS.items() if used[k]}}
    OUT.write_text(json.dumps(head, ensure_ascii=False, separators=(',', ':')) + '\n' + '\n'.join(body), encoding='utf-8')
    print(f"{len(keep)} lugares, {len(body)} nombres, niveles {head['levels']}, {OUT.stat().st_size // 1000} KB", *(f'{KINDS[k]} {n}' for k, n in used.most_common()), sep='\n  ')


if __name__ == '__main__':
    main()
