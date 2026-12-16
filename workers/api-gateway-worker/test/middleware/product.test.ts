/**
 * productContext — the request's product, resolved once from X-Forwarded-Host.
 *
 * Every product-scoped layer reads `c.var.product`, so this is the one place a
 * host becomes a product. There is no default product: a host that names none
 * is refused with 421 `unknown_product`, except on `/health`.
 */

import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { Hono } from 'hono';
import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { LOCAL_FRONT_DOOR_PORT, ENV_NAMES, PRODUCTS, getProduct } from '@workers/product-manifest';
import { warmUpBudget } from '../../src/test-helpers/fs-scaled-budget';
import worker from '../../src/index.js';
import { createAuthRoutes } from '../../src/routes/auth.js';
import { productContext } from '../../src/middleware/product.js';
import type { Env, AppVariables } from '../../src/env.js';

const UNKNOWN_PRODUCT = { status: 421, body: { error: 'unknown_product' } };

const NOTES = getProduct('notes');
const NOTES_PROD_HOST = new URL(NOTES.domains.production.apex).host;
const NOTES_STAGING_HOST = new URL(NOTES.domains.staging.apex).host;

function probe() {
  const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();
  app.onError((err, c) => c.json({ error: err.message }, 500));
  app.use('*', productContext());
  app.all('*', (c) => c.json({ product: (c.get('product') as { id: string } | undefined)?.id }));
  return app;
}

async function productFor(
  host: string | null,
  vars: Record<string, string>,
  path = '/preferences'
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await probe().request(
    path,
    host === null ? {} : { headers: { 'X-Forwarded-Host': host } },
    vars as unknown as Env
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

/** The `unknown-product` lines logged while `run` executes. */
async function refusalLogs(run: () => Promise<unknown>): Promise<Record<string, unknown>[]> {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  try {
    await run();
    return warn.mock.calls
      .map(([line]) => (typeof line === 'string' ? line : ''))
      .filter((line) => line.includes('"unknown-product"'))
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  } finally {
    warn.mockRestore();
  }
}

afterEach(() => vi.restoreAllMocks());

describe('productContext — which product a request belongs to', () => {
  it('sets every product for its own apex host, in every environment', async () => {
    for (const product of PRODUCTS) {
      for (const environment of ENV_NAMES) {
        const host = new URL(product.domains[environment].apex).host;
        expect(await productFor(host, { ENVIRONMENT: environment })).toEqual({
          status: 200,
          body: { product: product.id },
        });
      }
    }
  });

  it('refuses an absent, unknown or wrong-environment host with 421', async () => {
    const production = { ENVIRONMENT: 'production' };
    expect(await productFor(null, production)).toEqual(UNKNOWN_PRODUCT);
    expect(await productFor('evil.example.com', production)).toEqual(UNKNOWN_PRODUCT);
    expect(await productFor(NOTES_PROD_HOST, { ENVIRONMENT: 'staging' })).toEqual(UNKNOWN_PRODUCT);
  });

  it('resolves an ENVIRONMENT that names no manifest environment as production', async () => {
    const weird = { ENVIRONMENT: 'weird' };
    expect((await productFor(NOTES_PROD_HOST, weird)).body).toEqual({ product: 'notes' });
    expect(await productFor(`notes.localhost:${LOCAL_FRONT_DOOR_PORT}`, weird)).toEqual(
      UNKNOWN_PRODUCT
    );
  });

  it('lets /health through with no product rather than refusing it', async () => {
    expect(await productFor(null, { ENVIRONMENT: 'production' }, '/health')).toEqual({
      status: 200,
      body: {},
    });
    expect(
      await productFor(
        `notes.localhost:${LOCAL_FRONT_DOOR_PORT}`,
        { ENVIRONMENT: 'local' },
        '/health'
      )
    ).toEqual({
      status: 200,
      body: { product: 'notes' },
    });
  });

  it('logs a refused host and path as unknown-product, and nothing else', async () => {
    const logs = await refusalLogs(async () => {
      await productFor('evil.example.com', { ENVIRONMENT: 'production' }, '/pages/x');
      await productFor(NOTES_PROD_HOST, { ENVIRONMENT: 'production' });
      await productFor(null, { ENVIRONMENT: 'production' }, '/health');
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      level: 'warn',
      event: 'unknown-product',
      metadata: { host: 'evil.example.com', path: '/pages/x' },
    });
  });
});

describe('productContext — a dev slot resolves through DEV_SLOT', () => {
  const SLOT_1 = { ENVIRONMENT: 'local', DEV_SLOT: '1' };

  it("matches slot 1's hosts, and not slot 0's", async () => {
    expect((await productFor(`notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`, SLOT_1)).body).toEqual({
      product: 'notes',
    });
    expect(await productFor(`notes.localhost:${LOCAL_FRONT_DOOR_PORT}`, SLOT_1)).toEqual(
      UNKNOWN_PRODUCT
    );
  });

  it('reads no slot outside local', async () => {
    const staging = { ENVIRONMENT: 'staging', DEV_SLOT: '1' };
    expect((await productFor(NOTES_STAGING_HOST, staging)).body).toEqual({ product: 'notes' });
    expect(await productFor(`notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`, staging)).toEqual(
      UNKNOWN_PRODUCT
    );
  });

  it('fails loudly on a slot that is not a number, rather than reading it as 0', async () => {
    const res = await productFor(`notes.localhost:${LOCAL_FRONT_DOOR_PORT}`, {
      ENVIRONMENT: 'local',
      DEV_SLOT: '1k',
    });
    expect(res.status).toBe(500);
    expect(res.body.error).toMatch(/DEV_SLOT/);
    const staging = { ENVIRONMENT: 'staging', DEV_SLOT: '1k' };
    expect((await productFor(NOTES_STAGING_HOST, staging)).status).toBe(200);
  });
});

describe('productContext — mounted on the whole gateway', () => {
  async function gatewayFetch(path: string, host: string | null) {
    const ctx = createExecutionContext();
    const res = await worker.fetch(
      new Request(`http://gateway${path}`, {
        headers: host === null ? {} : { 'X-Forwarded-Host': host },
      }),
      env as unknown as Env,
      ctx
    );
    await waitOnExecutionContext(ctx);
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  }

  beforeAll(async () => {
    // The first fetch pays the worker's module-graph import.
    await gatewayFetch('/health', `notes.localhost:${LOCAL_FRONT_DOOR_PORT}`);
  }, warmUpBudget(env));

  it('refuses an unknown or absent host on /auth/*, /preferences and /notes', async () => {
    for (const path of ['/auth/session', '/auth/config', '/preferences', '/notes/abc']) {
      expect(await gatewayFetch(path, 'unknown.example.com')).toEqual(UNKNOWN_PRODUCT);
      expect(await gatewayFetch(path, null)).toEqual(UNKNOWN_PRODUCT);
    }
  });

  it('refuses it in the /auth/* sub-app too, which is its own Hono app', async () => {
    const res = await createAuthRoutes(env as unknown as Env).request(
      '/auth/config',
      { headers: { 'X-Forwarded-Host': 'unknown.example.com' } },
      env as unknown as Env
    );
    expect({ status: res.status, body: await res.json() }).toEqual(UNKNOWN_PRODUCT);
  });

  it('answers /health with no host, or an unknown one', async () => {
    expect((await gatewayFetch('/health', null)).status).toBe(200);
    expect((await gatewayFetch('/health', 'unknown.example.com')).status).toBe(200);
  });
});
