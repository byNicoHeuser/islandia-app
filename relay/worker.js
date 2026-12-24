// Relevo de la app: corre gratis en Cloudflare Workers y devuelve la respuesta oficial tal cual. No guarda datos de nadie.
// Rutas: Vegagerðin no acepta pedidos desde el navegador. Veður: hay redes donde su dirección no se encuentra.
const ROADS = 'https://gagnaveita.vegagerdin.is/api/';
const PATHS = { '/segs': 'faerd2017_1', '/pts': 'faerdpunktar2017_1', '/stations': 'vedur2014_1' };
const VEDUR = /^\/vedur\/((cap\/v1\/capbroker|weather)\/[\w.,:+%@~\/-]+)$/;
const FOREC = 'https://xmlweather.vedur.is/?op_w=xml&type=forec&lang=en&view=xml&params=F;D;T;W;R;N&ids='; // pronóstico por estación, en XML
const APPS = ['https://bynicoheuser.github.io', 'https://raw.githack.com'];
const FRESH = 60; // segundos: aunque la abran muchos teléfonos, a cada servicio le llega un pedido por minuto

export default {
  async fetch(req) {
    const origin = req.headers.get('Origin'), h = { Vary: 'Origin' }, url = new URL(req.url), path = url.pathname, v = path.match(VEDUR), ids = path === '/forec' && (url.searchParams.get('ids') || '').match(/^(\d+(;\d+){0,59})$/);
    if (APPS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin || '')) h['Access-Control-Allow-Origin'] = origin;
    const to = PATHS[path] ? ROADS + PATHS[path] : ids ? FOREC + ids[1] : v ? 'https://api.vedur.is/' + v[1] + url.search : null;
    if (!to) return new Response('Relevo de la app: funciona.', { status: path === '/' ? 200 : 404, headers: h });
    if (req.method !== 'GET') return new Response(null, { status: 405, headers: h });
    try {
      const r = await fetch(to, { headers: { Accept: ids ? 'text/xml' : 'application/json' }, signal: AbortSignal.timeout(15000), cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': FRESH, '300-599': 0 } } });
      if (r.status === 204) return new Response(null, { status: 204, headers: h });
      return new Response(r.ok ? r.body : null, { status: r.ok ? 200 : 502, headers: { ...h, 'Content-Type': ids ? r.headers.get('Content-Type') || 'text/xml' : 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' } });
    } catch { return new Response(null, { status: 504, headers: h }); }
  }
};
