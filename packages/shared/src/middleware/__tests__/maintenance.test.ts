/**
 * Maintenance-gate middleware tests.
 *
 * Exercises the gate with a fake KVNamespace so we can control the flag value,
 * simulate a KV outage (fail-open), and count reads (in-isolate cache).
 */

import { describe, it, expect, vi } from 'vitest';
import { Hono } from 'hono';
import { maintenanceGate, MAINTENANCE_FLAG_KEY, MAINTENANCE_HEADER } from '../maintenance.js';
import type { MaintenanceEnv } from '../maintenance.js';

interface TestEnv extends MaintenanceEnv {
  MAINTENANCE_KV?: KVNamespace;
}

/** Fake KV with a vi.fn `get` so we can assert call counts / simulate errors. */
function fakeKv(opts: { value?: string | null; throwOnGet?: boolean } = {}) {
  const get = vi.fn(async (_key: string): Promise<string | null> => {
    if (opts.throwOnGet) throw new Error('kv unavailable');
    return opts.value ?? null;
  });
  return { kv: { get } as unknown as KVNamespace, get };
}

interface BuildOpts {
  kv?: KVNamespace;
  cacheTtlMs?: number;
  allowExactPaths?: readonly string[];
}

function buildApp({
  kv,
  cacheTtlMs,
  allowExactPaths = ['/health', '/api/health'],
}: BuildOpts = {}) {
  const app = new Hono<{ Bindings: TestEnv }>();
  app.use(
    '*',
    maintenanceGate<TestEnv>({
      allowExactPaths,
      getKv: (env) => env.MAINTENANCE_KV,
      respond: (c) => c.json({ error: 'maintenance' }, 503, { 'Retry-After': '3600' }),
      cacheTtlMs,
    })
  );
  app.get('/health', (c) => c.text('ok-health'));
  app.get('/api/health', (c) => c.text('ok-api-health'));
  app.get('/healthcheck', (c) => c.text('ok-healthcheck'));
  app.get('/preferences', (c) => c.text('ok-prefs'));
  return { app, env: { MAINTENANCE_KV: kv } as TestEnv };
}

describe('maintenanceGate', () => {
  it('short-circuits a gated path with 503 + Retry-After when ON', async () => {
    const { kv } = fakeKv({ value: 'true' });
    const { app, env } = buildApp({ kv });

    const res = await app.request('/preferences', {}, env);

    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBe('3600');
    expect(res.headers.get(MAINTENANCE_HEADER)).toBe('true');
    expect(await res.json()).toEqual({ error: 'maintenance' });
  });

  it('stamps X-Maintenance:true on gated responses, but NOT on OFF or carve-out responses', async () => {
    // ON → gated path carries the marker (body-agnostic: works for JSON or HTML respond)
    const onKv = fakeKv({ value: 'true' });
    const onApp = buildApp({ kv: onKv.kv });
    const gated = await onApp.app.request('/preferences', {}, onApp.env);
    expect(gated.status).toBe(503);
    expect(gated.headers.get(MAINTENANCE_HEADER)).toBe('true');

    // ON → allow-listed health path is never gated, so no marker
    const carveOut = await onApp.app.request('/api/health', {}, onApp.env);
    expect(carveOut.status).toBe(200);
    expect(carveOut.headers.get(MAINTENANCE_HEADER)).toBeNull();

    // off → normal response, no marker
    const offApp = buildApp({ kv: fakeKv({ value: null }).kv });
    const open = await offApp.app.request('/preferences', {}, offApp.env);
    expect(open.status).toBe(200);
    expect(open.headers.get(MAINTENANCE_HEADER)).toBeNull();
  });

  it('treats "1" as ON', async () => {
    const { kv } = fakeKv({ value: '1' });
    const { app, env } = buildApp({ kv });
    const res = await app.request('/preferences', {}, env);
    expect(res.status).toBe(503);
  });

  it('tolerates case + surrounding whitespace (e.g. a hand-typed "TRUE\\n")', async () => {
    for (const value of ['TRUE', 'True', ' true\n', '  1  ']) {
      const { kv } = fakeKv({ value });
      const { app, env } = buildApp({ kv });
      const res = await app.request('/preferences', {}, env);
      expect(res.status, `value=${JSON.stringify(value)}`).toBe(503);
    }
  });

  it('passes through when OFF (key absent)', async () => {
    const { kv } = fakeKv({ value: null });
    const { app, env } = buildApp({ kv });
    const res = await app.request('/preferences', {}, env);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('ok-prefs');
  });

  it('treats any non-true/1 value as OFF', async () => {
    const { kv } = fakeKv({ value: 'false' });
    const { app, env } = buildApp({ kv });
    const res = await app.request('/preferences', {}, env);
    expect(res.status).toBe(200);
  });

  it('NEVER gates an allow-listed exact path, even when ON', async () => {
    const { kv, get } = fakeKv({ value: 'true' });
    const { app, env } = buildApp({ kv });

    const res = await app.request('/health', {}, env);

    expect(res.status).toBe(200);
    expect(await res.text()).toBe('ok-health');
    // allow-listed paths short-circuit before the flag is ever read
    expect(get).not.toHaveBeenCalled();
  });

  it('matches allow-list by exact path, ignoring the query string', async () => {
    const { kv } = fakeKv({ value: 'true' });
    const { app, env } = buildApp({ kv });
    // c.req.path strips the query, so this still matches '/api/health'
    const res = await app.request('/api/health?depth=deep', {}, env);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('ok-api-health');
  });

  it('does NOT treat a prefix as a match (/healthcheck is still gated)', async () => {
    const { kv } = fakeKv({ value: 'true' });
    const { app, env } = buildApp({ kv });
    const res = await app.request('/healthcheck', {}, env);
    expect(res.status).toBe(503);
  });

  it('fails open when the KV read throws (outage must not take the site down)', async () => {
    const { kv } = fakeKv({ throwOnGet: true });
    const { app, env } = buildApp({ kv });
    const res = await app.request('/preferences', {}, env);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('ok-prefs');
  });

  it('fails open when the KV binding is missing entirely', async () => {
    const { app, env } = buildApp({ kv: undefined });
    const res = await app.request('/preferences', {}, env);
    expect(res.status).toBe(200);
  });

  it('caches the flag in-isolate: one KV read across many rapid requests', async () => {
    const { kv, get } = fakeKv({ value: 'true' });
    const { app, env } = buildApp({ kv }); // default 10s cache

    for (let i = 0; i < 5; i++) {
      const res = await app.request('/preferences', {}, env);
      expect(res.status).toBe(503);
    }
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('re-reads every request when caching is disabled (cacheTtlMs: 0)', async () => {
    let value: string | null = 'true';
    const get = vi.fn(async () => value);
    const kv = { get } as unknown as KVNamespace;
    const { app, env } = buildApp({ kv, cacheTtlMs: 0 });

    const on = await app.request('/preferences', {}, env);
    expect(on.status).toBe(503);

    value = null; // flip off — with no cache the next request reflects it
    const off = await app.request('/preferences', {}, env);
    expect(off.status).toBe(200);
    expect(get.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('reads the default flag key', async () => {
    const { kv, get } = fakeKv({ value: 'true' });
    const { app, env } = buildApp({ kv });
    await app.request('/preferences', {}, env);
    expect(get).toHaveBeenCalledWith(MAINTENANCE_FLAG_KEY);
  });

  describe('per-request key selection (kvKeyFor)', () => {
    /**
     * Two-surface app: requests carrying X-Surface: notes read the notes
     * flag, everything else reads the default flag — mirroring how the
     * api-gateway scopes the kill-switch per origin.
     */
    function buildSplitApp(flags: Record<string, string>) {
      const get = vi.fn(async (key: string): Promise<string | null> => flags[key] ?? null);
      const kv = { get } as unknown as KVNamespace;
      const app = new Hono<{ Bindings: TestEnv }>();
      app.use(
        '*',
        maintenanceGate<TestEnv>({
          allowExactPaths: ['/health'],
          getKv: (env) => env.MAINTENANCE_KV,
          kvKeyFor: (c) =>
            c.req.header('X-Surface') === 'notes'
              ? 'maintenance:notes:enabled'
              : MAINTENANCE_FLAG_KEY,
          respond: (c) => c.json({ error: 'maintenance' }, 503),
        })
      );
      app.get('/preferences', (c) => c.text('ok-prefs'));
      return { app, env: { MAINTENANCE_KV: kv } as TestEnv, get };
    }

    it('gates only the surface whose flag is ON (default ON, notes OFF)', async () => {
      const { app, env } = buildSplitApp({ [MAINTENANCE_FLAG_KEY]: 'true' });

      const gated = await app.request('/preferences', {}, env);
      expect(gated.status).toBe(503);

      const open = await app.request('/preferences', { headers: { 'X-Surface': 'notes' } }, env);
      expect(open.status).toBe(200);
      expect(await open.text()).toBe('ok-prefs');
    });

    it('gates only the surface whose flag is ON (notes ON, default OFF)', async () => {
      const { app, env } = buildSplitApp({ 'maintenance:notes:enabled': 'true' });

      const open = await app.request('/preferences', {}, env);
      expect(open.status).toBe(200);

      const gated = await app.request('/preferences', { headers: { 'X-Surface': 'notes' } }, env);
      expect(gated.status).toBe(503);
    });

    it('caches each key independently (one KV read per key across rapid requests)', async () => {
      const { app, env, get } = buildSplitApp({ [MAINTENANCE_FLAG_KEY]: 'true' });

      for (let i = 0; i < 3; i++) {
        await app.request('/preferences', {}, env);
        await app.request('/preferences', { headers: { 'X-Surface': 'notes' } }, env);
      }

      expect(get).toHaveBeenCalledTimes(2);
      expect(get).toHaveBeenCalledWith(MAINTENANCE_FLAG_KEY);
      expect(get).toHaveBeenCalledWith('maintenance:notes:enabled');
    });
  });
});
