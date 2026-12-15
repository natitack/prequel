/** `GET /health` reports the deployed worker identity and every downstream worker it binds. */

import { describe, it, expect } from 'vitest';
import { exports, env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import worker from '../../src/index.js';
import type { Env } from '../../src/env.js';

interface AggregateHealth {
  status: string;
  services: Record<string, { workerId: string; status: string; error?: string }>;
  summary: { healthy: number; unhealthy: number; total: number };
}

describe('GET /health — worker identity', () => {
  it('reports env.WORKER_ID as the gateway’s workerId', async () => {
    const res = await exports.default.fetch('http://localhost/health');
    expect(res.status).toBe(200);

    const body = (await res.json()) as AggregateHealth;
    expect(body.services['api-gateway-worker']?.workerId).toBe(env.WORKER_ID);
  });

  it('keys the gateway as `api-gateway-worker`, beside notes-worker and the realm report', async () => {
    // The deploy health-wait asserts this key; the value varies per deployment.
    const res = await exports.default.fetch('http://localhost/health');
    const body = (await res.json()) as AggregateHealth;

    expect(Object.keys(body.services).sort()).toEqual([
      'api-gateway-worker',
      'auth-realms',
      'notes-worker',
    ]);
    expect(body.services['notes-worker'].status).toBe('healthy');
    // Counts every entry, the gateway's own included; derived, so it cannot go vacuous.
    expect(body.summary.total).toBe(Object.keys(body.services).length);
  });
});

describe('GET /health — a downstream binding this deploy lacks', () => {
  it('reports the worker unhealthy and 503s, rather than dropping it from the list', async () => {
    const ctx = createExecutionContext();
    const res = await worker.fetch(
      new Request('http://localhost/health'),
      { ...(env as unknown as Env), NOTES_WORKER: undefined } as unknown as Env,
      ctx
    );
    await waitOnExecutionContext(ctx);

    expect(res.status).toBe(503);
    const body = (await res.json()) as AggregateHealth;
    expect(body.services['notes-worker']).toMatchObject({
      status: 'unhealthy',
      error: expect.stringContaining('not configured'),
    });
    expect(body.summary.unhealthy).toBe(1);
  });
});
