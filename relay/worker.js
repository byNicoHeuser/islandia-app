// Relevo de rutas: corre gratis en Cloudflare Workers. Vegagerðin no acepta pedidos desde el navegador;
// esto los pide por la app y le devuelve la respuesta tal cual. Solo abre estas tres direcciones, no guarda datos de nadie.
const API = 'https://gagnaveita.vegagerdin.is/api/';
const PATHS = { '/segs': 'faerd2017_1', '/pts': 'faerdpunktar2017_1', '/stations': 'vedur2014_1' };
const APPS = ['https://bynicoheuser.github.io', 'https://raw.githack.com'];
const FRESH = 60; // segundos: aunque la abran muchos teléfonos, a Vegagerðin le llega un pedido por minuto

export default {
  async fetch(req) {
    const origin = req.headers.get('Origin'), h = { Vary: 'Origin' };
    if (APPS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin || '')) h['Access-Control-Allow-Origin'] = origin;
    const name = PATHS[new URL(req.url).pathname];
    if (!name) return new Response('Relevo de rutas de la app Ísland: funciona.\n', { status: new URL(req.url).pathname === '/' ? 200 : 404, headers: { ...h, 'Content-Type': 'text/plain; charset=utf-8' } });
    if (req.method !== 'GET') return new Response(null, { status: 405, headers: h });
    try {
      const r = await fetch(API + name, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000), cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': FRESH, '300-599': 0 } } });
      return new Response(r.ok ? r.body : null, { status: r.ok ? 200 : 502, headers: { ...h, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' } });
    } catch { return new Response(null, { status: 504, headers: h }); }
  }
};
