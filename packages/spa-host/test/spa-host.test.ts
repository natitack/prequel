import { describe, it, expect } from 'vitest';
import {
  createSpaHost,
  forwardedHostStrategy,
  stripAllProxyHeaders,
  renderMaintenanceHtml,
  type SpaHostEnv,
} from '../src/index.js';

// A mock ExecutionContext for Hono (loggingMiddleware may call waitUntil).
const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

interface EnvOpts {
  gateway?: (req: Request) => Response | Promise<Response>;
  assets?: (req: Request) => Response | Promise<Response>;
  kv?: Record<string, string>;
}

function makeEnv(opts: EnvOpts = {}): SpaHostEnv & { MAINTENANCE_KV?: KVNamespace } {
  const gateway = opts.gateway ?? (() => new Response('gateway-ok', { status: 200 }));
  const assets =
    opts.assets ??
    ((req: Request) => {
      const p = new URL(req.url).pathname;
      return p === '/'
        ? new Response('<html>index</html>', { status: 200 })
        : new Response('asset-body', { status: 200 });
    });
  return {
    API_GATEWAY: { fetch: (req: Request) => Promise.resolve(gateway(req)) },
    ASSETS: { fetch: (req: Request) => Promise.resolve(assets(req)) },
    ENVIRONMENT: 'production',
    MAINTENANCE_KV: opts.kv
      ? ({ get: (k: string) => Promise.resolve(opts.kv?.[k] ?? null) } as unknown as KVNamespace)
      : undefined,
  } as SpaHostEnv & { MAINTENANCE_KV?: KVNamespace };
}

describe('header strategies', () => {
  it('stripAllProxyHeaders removes every trust header', () => {
    const headers = new Headers({
      'X-Forwarded-Host': 'evil',
      'X-Forwarded-Proto': 'http',
      'X-Tenant-Slug': 'acme',
      'X-Tenant-Override': 'x',
      'Content-Type': 'application/json',
    });
    stripAllProxyHeaders({
      url: new URL('https://a.test/'),
      env: {} as SpaHostEnv,
      headers,
      request: new Request('https://a.test/'),
    });
    expect(headers.get('X-Forwarded-Host')).toBeNull();
    expect(headers.get('X-Forwarded-Proto')).toBeNull();
    expect(headers.get('X-Tenant-Slug')).toBeNull();
    expect(headers.get('X-Tenant-Override')).toBeNull();
    expect(headers.get('Content-Type')).toBe('application/json'); // non-trust headers preserved
  });

  it('forwardedHostStrategy strips client values then stamps this host', () => {
    const headers = new Headers({ 'X-Forwarded-Host': 'spoofed', 'X-Tenant-Slug': 'acme' });
    forwardedHostStrategy()({
      url: new URL('https://health.example.dev/api/x'),
      env: {} as SpaHostEnv,
      headers,
      request: new Request('https://health.example.dev/api/x'),
    });
    expect(headers.get('X-Forwarded-Host')).toBe('health.example.dev');
    expect(headers.get('X-Forwarded-Proto')).toBe('https');
    expect(headers.get('X-Tenant-Slug')).toBeNull();
  });
});

describe('renderMaintenanceHtml', () => {
  it('renders default and custom copy', () => {
    expect(renderMaintenanceHtml()).toContain('Down for maintenance');
    const custom = renderMaintenanceHtml({ title: 'Nope', message: 'Later.' });
    expect(custom).toContain('Nope');
    expect(custom).toContain('Later.');
  });
});

describe('createSpaHost — /api proxy', () => {
  it('strips /api, forwards to the gateway host, and clones the response', async () => {
    let seen: Request | undefined;
    const app = createSpaHost<SpaHostEnv>({
      workerId: 'test',
      headerStrategy: forwardedHostStrategy(),
    });
    const env = makeEnv({
      gateway: (req) => {
        seen = req;
        return new Response('proxied', { status: 201, headers: { 'X-Custom': '1' } });
      },
    });
    const res = await app.fetch(new Request('https://health.example.dev/api/health'), env, ctx);
    expect(res.status).toBe(201);
    expect(res.headers.get('X-Custom')).toBe('1');
    expect(new URL(seen!.url).host).toBe('api-gateway');
    expect(new URL(seen!.url).pathname).toBe('/health'); // /api stripped
    expect(seen!.headers.get('X-Forwarded-Host')).toBe('health.example.dev');
  });

  it('buffers the request body for POST and preserves the query string', async () => {
    let seenBody = '';
    let seenUrl = '';
    const app = createSpaHost<SpaHostEnv>({ workerId: 'test' });
    const env = makeEnv({
      gateway: async (req) => {
        seenUrl = req.url;
        seenBody = await req.text();
        return new Response('ok', { status: 200 });
      },
    });
    await app.fetch(
      new Request('https://a.test/api/items?q=1', {
        method: 'POST',
        body: JSON.stringify({ a: 1 }),
      }),
      env,
      ctx
    );
    expect(seenBody).toBe('{"a":1}');
    expect(new URL(seenUrl).search).toBe('?q=1');
  });

  it('proxies the exact /api path too', async () => {
    let seenPath = '';
    const app = createSpaHost<SpaHostEnv>({ workerId: 'test' });
    const env = makeEnv({
      gateway: (req) => {
        seenPath = new URL(req.url).pathname;
        return new Response('ok');
      },
    });
    await app.fetch(new Request('https://a.test/api'), env, ctx);
    expect(seenPath).toBe('/'); // '/api' -> '' -> '/'
  });

  it('default strategy strips client-supplied trust headers', async () => {
    let fwd: string | null = 'unset';
    const app = createSpaHost<SpaHostEnv>({ workerId: 'test' });
    const env = makeEnv({
      gateway: (req) => {
        fwd = req.headers.get('X-Forwarded-Host');
        return new Response('ok');
      },
    });
    await app.fetch(
      new Request('https://a.test/api/x', { headers: { 'X-Forwarded-Host': 'spoofed' } }),
      env,
      ctx
    );
    expect(fwd).toBeNull();
  });

  it("keeps a proxied response's own policy beside the SPA's, so the browser enforces both", async () => {
    const sandbox = "default-src 'none'; sandbox";
    const app = createSpaHost<SpaHostEnv>({ workerId: 'test', securityHeaders: { enforce: true } });
    const env = makeEnv({
      gateway: () =>
        new Response('<script>model()</script>', {
          headers: { 'Content-Type': 'text/plain', 'Content-Security-Policy': sandbox },
        }),
    });
    const res = await app.fetch(new Request('https://a.test/api/notes/x'), env, ctx);
    const policies = res.headers.get('Content-Security-Policy')?.split(', ') ?? [];
    expect(policies).toHaveLength(2);
    expect(policies).toContain(sandbox);
    expect(policies.some((p) => p.startsWith("default-src 'self'"))).toBe(true);
  });

  it('gives a proxied response with no policy of its own the SPA policy alone', async () => {
    const app = createSpaHost<SpaHostEnv>({ workerId: 'test', securityHeaders: { enforce: true } });
    const res = await app.fetch(new Request('https://a.test/api/x'), makeEnv(), ctx);
    expect(res.headers.get('Content-Security-Policy')).toMatch(/^default-src 'self';[^,]*$/);
  });
});

describe('createSpaHost — SPA fallback', () => {
  it('serves a matched asset', async () => {
    const app = createSpaHost<SpaHostEnv>({ workerId: 'test' });
    const res = await app.fetch(new Request('https://a.test/logo.png'), makeEnv(), ctx);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('asset-body');
  });

  it('falls back to index.html on a 404 (client-side route)', async () => {
    const app = createSpaHost<SpaHostEnv>({ workerId: 'test' });
    const env = makeEnv({
      assets: (req) => {
        const p = new URL(req.url).pathname;
        return p === '/'
          ? new Response('<html>index</html>', { status: 200 })
          : new Response('nope', { status: 404 });
      },
    });
    const res = await app.fetch(new Request('https://a.test/some/deep/route'), env, ctx);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<html>index</html>');
  });
});

describe('createSpaHost — maintenance gate', () => {
  const maintenance = {
    getKv: (env: SpaHostEnv & { MAINTENANCE_KV?: KVNamespace }) => env.MAINTENANCE_KV,
  };

  it('returns a 503 HTML page when the flag is ON', async () => {
    const app = createSpaHost<SpaHostEnv & { MAINTENANCE_KV?: KVNamespace }>({
      workerId: 'test',
      maintenance,
    });
    const env = makeEnv({ kv: { 'maintenance:enabled': 'true' } });
    const res = await app.fetch(new Request('https://a.test/dashboard'), env, ctx);
    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBe('3600');
    expect(res.headers.get('Content-Type')).toContain('text/html');
  });

  it('never gates /api/health even when the flag is ON', async () => {
    const app = createSpaHost<SpaHostEnv & { MAINTENANCE_KV?: KVNamespace }>({
      workerId: 'test',
      maintenance,
    });
    const env = makeEnv({ kv: { 'maintenance:enabled': 'true' } });
    const res = await app.fetch(new Request('https://a.test/api/health'), env, ctx);
    expect(res.status).not.toBe(503);
  });

  it('fails open when the flag is absent', async () => {
    const app = createSpaHost<SpaHostEnv & { MAINTENANCE_KV?: KVNamespace }>({
      workerId: 'test',
      maintenance,
    });
    const res = await app.fetch(new Request('https://a.test/dashboard'), makeEnv({ kv: {} }), ctx);
    expect(res.status).toBe(200);
  });
});

describe('createSpaHost — CORS', () => {
  it('adds CORS headers when configured', async () => {
    const app = createSpaHost<SpaHostEnv>({
      workerId: 'test',
      cors: { origin: '*', allowMethods: ['GET', 'POST'] },
    });
    const res = await app.fetch(
      new Request('https://a.test/api/x', {
        method: 'OPTIONS',
        headers: { Origin: 'https://x.test' },
      }),
      makeEnv(),
      ctx
    );
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});
