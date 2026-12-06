/**
 * Free-tier Cloudflare Worker: api.lavkare.in → Mumbai Cloud Run.
 * Does not modify Cloud Run; pure reverse proxy.
 */
const ORIGIN_HOST = 'lavkare-api-lmni3crp5a-el.a.run.app';
const ORIGIN = `https://${ORIGIN_HOST}`;

export default {
  async fetch(request) {
    const incoming = new URL(request.url);
    const target = new URL(incoming.pathname + incoming.search, ORIGIN);

    const headers = new Headers(request.headers);
    headers.set('Host', ORIGIN_HOST);

    const clientIp = request.headers.get('CF-Connecting-IP') || '';
    const priorXff = request.headers.get('X-Forwarded-For') || '';
    if (clientIp) {
      headers.set('X-Forwarded-For', priorXff ? `${priorXff}, ${clientIp}` : clientIp);
      headers.set('X-Real-IP', clientIp);
    }
    headers.set('X-Forwarded-Proto', 'https');
    headers.set('X-Forwarded-Host', incoming.host);

    // Avoid leaking Cloudflare Worker edge Host confusion
    headers.delete('cf-connecting-ip');

    const init = {
      method: request.method,
      headers,
      redirect: 'manual',
    };

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      init.body = request.body;
      // Required for streaming request bodies in Workers runtime
      init.duplex = 'half';
    }

    const upstream = await fetch(target.toString(), init);

    // Pass through status + headers + body unchanged (CORS/auth already handled by Cloud Run)
    const outHeaders = new Headers(upstream.headers);
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: outHeaders,
    });
  },
};
