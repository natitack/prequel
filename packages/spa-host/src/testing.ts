/**
 * The proxy suite every SPA worker runs in workerd. The gateway picks a product's auth realm from
 * the forwarded host the proxy stamps, so a wrong one answers 421 or serves another realm.
 */
import { describe, expect, it } from 'vitest';

export interface SpaProxySuite {
  product: string;
  /** The worker's own `fetch`: `exports.default.fetch` from `cloudflare:workers`. */
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** The worker's dev port, which the stamped host must name. */
  port: number;
  cookie: string;
  /** Text in the index.html the test config's `ASSETS` binding serves. */
  spaMarker: string;
  /** Client routes a reload or a shared link asks the Worker for; each must get index.html. */
  deepLinks?: readonly string[];
}

/** Needs the gateway and `ASSETS` mocks the scaffolded vitest.config.ts declares. */
export function describeSpaProxy({
  product,
  fetch,
  port,
  cookie,
  spaMarker,
  deepLinks = ['/some/client/route'],
}: SpaProxySuite): void {
  const base = `http://localhost:${port}`;

  async function echoHeaders(init?: RequestInit): Promise<Record<string, string>> {
    const res = await fetch(`${base}/api/test-echo-headers`, init);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { headers: Record<string, string> };
    return data.headers;
  }

  describe(`${product} proxy — multi-origin auth headers`, () => {
    it('stamps X-Forwarded-Host and X-Forwarded-Proto from the request URL', async () => {
      const headers = await echoHeaders();
      expect(headers['x-forwarded-host']).toBe(`localhost:${port}`);
      expect(headers['x-forwarded-proto']).toBe('http');
    });

    it('overrides client-supplied X-Forwarded-Host/-Proto (sole-writer rule)', async () => {
      const headers = await echoHeaders({
        headers: { 'X-Forwarded-Host': 'evil.example.com', 'X-Forwarded-Proto': 'https' },
      });
      expect(headers['x-forwarded-host']).toBe(`localhost:${port}`);
      expect(headers['x-forwarded-proto']).toBe('http');
    });

    it('strips tenant headers — this app has no tenant concept', async () => {
      const headers = await echoHeaders({
        headers: { 'X-Tenant-Slug': 'someone', 'X-Tenant-Override': 'someone-else' },
      });
      expect(headers['x-tenant-slug']).toBeUndefined();
      expect(headers['x-tenant-override']).toBeUndefined();
    });

    it('forwards Cookie and X-Requested-With for auth flows', async () => {
      const headers = await echoHeaders({
        headers: { Cookie: `${cookie}=abc123`, 'X-Requested-With': 'XMLHttpRequest' },
      });
      expect(headers['cookie']).toBe(`${cookie}=abc123`);
      expect(headers['x-requested-with']).toBe('XMLHttpRequest');
    });
  });

  describe(`${product} proxy — routing`, () => {
    it('strips the /api prefix (gateway routes mount at root)', async () => {
      const res = await fetch(`${base}/api/health`);
      expect(res.status).toBe(200);
      const data = (await res.json()) as { status: string };
      expect(data.status).toBe('healthy');
    });

    it('proxies /api (exact) to the gateway root', async () => {
      const res = await fetch(`${base}/api`);
      expect(res.status).toBe(200);
      const data = (await res.json()) as { service: string };
      expect(data.service).toBe('api-gateway-worker');
    });

    it('passes gateway 302s through to the browser (auth redirects)', async () => {
      const res = await fetch(`${base}/api/test-redirect`, { redirect: 'manual' });
      expect(res.status).toBe(302);
      expect(res.headers.get('Location')).toBe('https://accounts.google.com/consent');
    });
  });

  describe(`${product} SPA serving`, () => {
    it('serves index.html at the root', async () => {
      const res = await fetch(`${base}/`);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain(spaMarker);
    });

    it.each(deepLinks)('falls back to index.html for the deep link %s', async (path) => {
      const res = await fetch(`${base}${path}`);
      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toContain('text/html');
      expect(await res.text()).toContain(spaMarker);
    });
  });
}
