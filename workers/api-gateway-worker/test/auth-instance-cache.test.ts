/**
 * The per-product Better Auth cache holds an instance only once its init has settled. On workerd a
 * promise settles only inside the request that created it, so an instance whose init a request
 * left pending would fail every later request in the isolate. A schema mismatch is settled for
 * good, so it is cached; any other failure may pass, so it is logged and tried again.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { getProduct, type ProductManifest } from '@workers/product-manifest';
import { getAuth } from '../src/auth.js';
import type { Env } from '../src/env.js';

const { betterAuth } = vi.hoisted(() => ({ betterAuth: vi.fn() }));

vi.mock('better-auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('better-auth')>()),
  betterAuth,
}));

const gatewayEnv = env as unknown as Env;

// The cache is keyed by product id, so each case gets an id no other case uses.
const productNamed = (id: string): ProductManifest => ({ ...getProduct('notes'), id });

const never = <T>() => new Promise<T>(() => {});

// Lets every reaction queued on an already-settled promise run.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// Better Auth's `SchemaMismatchError` carries this code; the gateway reads nothing else of it.
const schemaMismatch = () =>
  Object.assign(new Error('Database schema does not match'), { code: 'SCHEMA_MISMATCH' });

/** Captures the console from here on; the reader returns each warning line, parsed. */
const warnings = () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  return () => warn.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);
};

const initFailed = (product: string, error: string) =>
  expect.objectContaining({
    level: 'warn',
    workerId: 'api-gateway-worker',
    event: 'auth-init-failed',
    metadata: { product, error },
  });

afterEach(() => {
  betterAuth.mockReset();
  vi.restoreAllMocks();
});

describe('getAuth', () => {
  it('builds a fresh instance while the first one has not finished its init', async () => {
    const product = productNamed('cache-pending-context');
    betterAuth
      .mockReturnValueOnce({ $context: never() })
      .mockReturnValueOnce({ $context: Promise.resolve({}) });

    const first = getAuth(gatewayEnv, product);
    await settle();
    const second = getAuth(gatewayEnv, product);

    expect(second).not.toBe(first);
    expect(betterAuth).toHaveBeenCalledTimes(2);
  });

  it('reuses an instance once its context and its schema check have settled', async () => {
    const product = productNamed('cache-settled');
    betterAuth.mockReturnValue({
      $context: Promise.resolve({ checkSchema: () => Promise.resolve() }),
    });

    const first = getAuth(gatewayEnv, product);
    await settle();

    expect(getAuth(gatewayEnv, product)).toBe(first);
    expect(getAuth(gatewayEnv, product)).toBe(first);
    expect(betterAuth).toHaveBeenCalledTimes(1);
  });

  it('builds a fresh instance while the first one has not finished its schema check', async () => {
    const product = productNamed('cache-pending-schema');
    betterAuth.mockImplementation(() => ({
      $context: Promise.resolve({ checkSchema: () => never() }),
    }));

    const first = getAuth(gatewayEnv, product);
    await settle();

    expect(getAuth(gatewayEnv, product)).not.toBe(first);
    expect(betterAuth).toHaveBeenCalledTimes(2);
  });

  it('builds a fresh instance when the first one failed its init, and logs why', async () => {
    const logged = warnings();
    const product = productNamed('cache-failed-context');
    betterAuth
      .mockReturnValueOnce({ $context: Promise.reject(new Error('init failed')) })
      .mockReturnValueOnce({ $context: Promise.resolve({}) });

    const first = getAuth(gatewayEnv, product);
    await settle();
    const second = getAuth(gatewayEnv, product);
    await settle();

    expect(second).not.toBe(first);
    expect(getAuth(gatewayEnv, product)).toBe(second);
    expect(betterAuth).toHaveBeenCalledTimes(2);
    expect(logged()).toEqual([initFailed('cache-failed-context', 'init failed')]);
  });

  it('builds a fresh instance when the schema check failed to reach D1, and logs why', async () => {
    const logged = warnings();
    const product = productNamed('cache-schema-unreachable');
    betterAuth.mockImplementation(() => ({
      $context: Promise.resolve({
        checkSchema: () => Promise.reject(new Error('D1_ERROR: Network connection lost')),
      }),
    }));

    const first = getAuth(gatewayEnv, product);
    await settle();

    expect(getAuth(gatewayEnv, product)).not.toBe(first);
    expect(betterAuth).toHaveBeenCalledTimes(2);
    expect(logged()).toEqual([
      initFailed('cache-schema-unreachable', 'D1_ERROR: Network connection lost'),
    ]);
  });

  it('reuses an instance whose schema check found a mismatch, which Better Auth keeps', async () => {
    const logged = warnings();
    const product = productNamed('cache-schema-mismatch');
    betterAuth.mockImplementation(() => ({
      $context: Promise.resolve({ checkSchema: () => Promise.reject(schemaMismatch()) }),
    }));

    const first = getAuth(gatewayEnv, product);
    await settle();

    expect(getAuth(gatewayEnv, product)).toBe(first);
    expect(betterAuth).toHaveBeenCalledTimes(1);
    expect(logged()).toEqual([]);
  });
});
