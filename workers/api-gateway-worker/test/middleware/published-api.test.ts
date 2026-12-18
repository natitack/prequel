import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import { Hono } from 'hono';
import type { RateLimitNamespace } from '../../src/middleware/rate-limiter.js';
import { maintenanceGate } from '@workers/shared';
import { PRODUCTS, type ProductManifest } from '@workers/product-manifest';
import {
  maintenanceExemptPrefixes,
  publicApiCors,
  publishedApiLimiter,
  publishedApisOf,
} from '../../src/middleware/published-api.js';

/**
 * A fixture product with an API at a prefix no real product uses. Its prefix gets public CORS,
 * stays up through maintenance and is rate-limited; its other routes get none of that.
 */
const notes = PRODUCTS.find((p) => p.id === 'notes')!;
const ACME = {
  ...notes,
  id: 'acme',
  publishedApi: {
    prefix: '/acme/v2',
    publicCors: true,
    maintenanceExempt: true,
    rateLimit: { anonymous: 2, perToken: 1 },
  },
} as ProductManifest;
const APIS = publishedApisOf([ACME]);

/** A KV namespace in a Map: enough for the maintenance flag. */
function kv(entries: Record<string, string> = {}) {
  const data = new Map(Object.entries(entries));
  return {
    get: (key: string, type?: string) => {
      const raw = data.get(key) ?? null;
      return Promise.resolve(type === 'json' && raw !== null ? JSON.parse(raw) : raw);
    },
    put: (key: string, value: string) => {
      data.set(key, value);
      return Promise.resolve();
    },
    delete: (key: string) => {
      data.delete(key);
      return Promise.resolve();
    },
  } as unknown as KVNamespace;
}

type Env = { RATE_LIMITER: RateLimitNamespace; CONTROL_KV: KVNamespace; ENVIRONMENT?: string };

function app() {
  const a = new Hono<{ Bindings: Env }>();
  a.use(
    '*',
    maintenanceGate<Env>({
      allowPrefixes: maintenanceExemptPrefixes(APIS),
      getKv: (env) => env.CONTROL_KV,
      kvKeyFor: () => 'maintenance:acme:enabled',
      respond: (c) => c.json({ error: 'maintenance' }, 503),
    })
  );
  a.use('*', publicApiCors(APIS));
  a.use('*', publishedApiLimiter<Env>(APIS));
  a.all('*', (c) => c.json({ ok: true }));
  return a;
}

const call = (a: Hono<{ Bindings: Env }>, env: Env, path: string, init: RequestInit = {}) =>
  a.request(`https://gateway.test${path}`, init, env);

describe('a published API, from the manifest', () => {
  it('finds a declaration only where one is declared', () => {
    expect(publishedApisOf(PRODUCTS)).toEqual([]);
    expect(publishedApisOf([...PRODUCTS, ACME]).map((api) => [api.product, api.prefix])).toEqual([
      ['acme', '/acme/v2'],
    ]);
  });

  it('answers any origin without credentials under the prefix, and not beside it', async () => {
    const bindings = { RATE_LIMITER: env.RATE_LIMITER, CONTROL_KV: kv() };
    const a = app();
    const inside = await call(a, bindings, '/acme/v2/things', {
      headers: { Origin: 'https://third-party.example' },
    });
    expect(inside.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(inside.headers.get('Access-Control-Allow-Credentials')).toBeNull();
    const beside = await call(a, bindings, '/acme/settings', {
      headers: { Origin: 'https://third-party.example' },
    });
    expect(beside.headers.get('Access-Control-Allow-Origin')).toBeNull();
    // A prefix is a path segment, not a string prefix.
    const lookalike = await call(a, bindings, '/acme/v2x', {
      headers: { Origin: 'https://third-party.example' },
    });
    expect(lookalike.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('stays up through maintenance while the product’s other routes are down', async () => {
    const bindings = {
      RATE_LIMITER: env.RATE_LIMITER,
      CONTROL_KV: kv({ 'maintenance:acme:enabled': 'true' }),
    };
    const a = app();
    expect((await call(a, bindings, '/acme/v2/things')).status).toBe(200);
    expect((await call(a, bindings, '/acme/settings')).status).toBe(503);
  });

  it('limits the prefix, per token apart from per IP, and leaves other routes alone', async () => {
    const bindings = { RATE_LIMITER: env.RATE_LIMITER, CONTROL_KV: kv() };
    const a = app();
    const anon = () =>
      call(a, bindings, '/acme/v2/things', { headers: { 'cf-connecting-ip': '1.2.3.4' } });
    expect((await anon()).status).toBe(200);
    expect((await anon()).status).toBe(200);
    expect((await anon()).status).toBe(429);
    const token = () =>
      call(a, bindings, '/acme/v2/things', { headers: { Authorization: 'Bearer tok_1' } });
    expect((await token()).status).toBe(200);
    expect((await token()).status).toBe(429);
    for (let i = 0; i < 5; i += 1) {
      expect((await call(a, bindings, '/acme/settings')).status).toBe(200);
    }
  });
});
