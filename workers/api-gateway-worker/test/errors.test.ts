/**
/**
 * `RealmUnconfiguredError`, the wire contract for a missing realm auth store. The end-to-end
 * behaviour lives in realm-unconfigured.test.ts.
 */

import { describe, it, expect, vi } from 'vitest';
import { Hono } from 'hono';
import { RealmUnconfiguredError, gatewayErrorHandler } from '../src/errors.js';
import type { Env, AppVariables } from '../src/env.js';

describe('RealmUnconfiguredError', () => {
  const err = new RealmUnconfiguredError('notes', 'AUTH_DB_NOTES');

  it('carries the realm and binding as fields, not just prose', () => {
    expect(err.realm).toBe('notes');
    expect(err.binding).toBe('AUTH_DB_NOTES');
    expect(err.name).toBe('RealmUnconfiguredError');
    expect(err).toBeInstanceOf(Error);
  });

  it('names the binding, the file to edit, and the command that prints the fix', () => {
    expect(err.message).toContain('AUTH_DB_NOTES');
    expect(err.message).toContain('wrangler.toml');
    expect(err.message).toContain('--only C2');
  });

  it('renders a 503 with a machine-readable body', async () => {
    const res = err.getResponse();
    expect(res.status).toBe(503);
    expect(res.headers.get('content-type')).toMatch(/^application\/json/);
    expect(await res.json()).toEqual({
      error: 'realm_unconfigured',
      realm: 'notes',
      binding: 'AUTH_DB_NOTES',
    });
  });

  it('exposes getResponse as an own-name property — the fallback Hono keys on', () => {
    // Hono's error handler keys on a `getResponse` method, not `instanceof`, so an escaped
    // instance still renders the 503 rather than a bare 500. Pinned here for that reason.
    expect(typeof (err as unknown as { getResponse?: unknown }).getResponse).toBe('function');
  });
});

describe('gatewayErrorHandler', () => {
  async function boom(environment: string | undefined): Promise<unknown> {
    const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();
    app.onError(gatewayErrorHandler);
    app.get('/boom', () => {
      throw new Error('kaboom');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bindings = { WORKER_ID: 'api-gateway-worker', ENVIRONMENT: environment } as Env;
    const res = await app.request('/boom', {}, bindings);
    expect(res.status).toBe(500);
    expect(error.mock.calls.flat().join()).toContain('kaboom');
    error.mockRestore();
    return res.json();
  }

  const generic = {
    error: 'Internal Server Error',
    path: '/boom',
    workerId: 'api-gateway-worker',
  };

  it.each(['local', 'staging'])('names the cause of any other error in %s', async (environment) => {
    expect(await boom(environment)).toEqual({ ...generic, details: 'kaboom' });
  });

  it.each(['production', undefined])(
    'keeps the cause in the log when ENVIRONMENT is %s',
    async (environment) => {
      expect(await boom(environment)).toEqual(generic);
    }
  );

  it('renders a missing realm as its 503, logging the binding once per isolate', async () => {
    const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();
    app.onError(gatewayErrorHandler);
    app.get('/realm', () => {
      throw new RealmUnconfiguredError('once', 'AUTH_DB_ONCE');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (let i = 0; i < 3; i++) {
      expect((await app.request('/realm', {}, {} as Env)).status).toBe(503);
    }
    const lines = error.mock.calls.filter(([line]) => String(line).includes('AUTH_DB_ONCE'));
    expect(lines).toHaveLength(1);
    error.mockRestore();
  });
});
