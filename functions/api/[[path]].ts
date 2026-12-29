interface PagesFunctionContext {
  request: Request;
  env?: {
    API_UPSTREAM?: string;
  };
}

const DEFAULT_UPSTREAM = 'https://watchindex-api.watchindex-api.workers.dev';
const FORWARDED_HEADERS = [
  'accept',
  'content-type',
  'x-guest-profile-id',
  'cf-access-jwt-assertion',
];

/**
 * Same-origin proxy for /api/* on Cloudflare Pages.
 * Eliminates browser CORS preflights and shields visitors from ISP/firewall blocks
 * on *.workers.dev subdomains.
 */
export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  const { request, env } = context;
  const upstreamBase = (env?.API_UPSTREAM || DEFAULT_UPSTREAM).replace(/\/$/, '');
  const incomingUrl = new URL(request.url);
  const targetUrl = `${upstreamBase}${incomingUrl.pathname}${incomingUrl.search}`;

  const headers = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const val = request.headers.get(name);
    if (val) headers.set(name, val);
  }

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  try {
    const upstreamRes = await fetch(targetUrl, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
    });

    if (upstreamRes.status >= 300 && upstreamRes.status < 400 && upstreamRes.status !== 304) {
      void upstreamRes.body?.cancel().catch(() => {});
      return Response.json({ error: 'Unexpected redirect from the catalog API.' }, { status: 502 });
    }
    const outHeaders = new Headers();
    for (const h of ['content-type', 'cache-control', 'etag', 'vary']) {
      const val = upstreamRes.headers.get(h);
      if (val) outHeaders.set(h, val);
    }

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: outHeaders,
    });
  } catch {
    return Response.json({ error: 'Could not reach the catalog API.' }, { status: 502 });
  }
}
