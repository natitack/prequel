/**
 * A missing realm auth D1 binding 503s only what needs the realm's store: the root descriptor and
 * a cookie-less request still answer, and `/health` names the binding.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { warmUpBudget } from '../src/test-helpers/fs-scaled-budget';
import worker from '../src/index.js';
import type { Env } from '../src/env.js';
import { productHost } from './helpers.js';

const NOTES = { headers: { 'X-Forwarded-Host': productHost('notes') } };
const UNCONFIGURED = { error: 'realm_unconfigured', realm: 'notes', binding: 'AUTH_DB_NOTES' };

/** Exactly the env a wrangler.toml missing an AUTH_DB_NOTES block produces. */
const brokenEnv = { ...(env as unknown as Env), AUTH_DB_NOTES: undefined } as unknown as Env;

async function fetchBroken(path: string, init: RequestInit = {}): Promise<Response> {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(`http://localhost${path}`, init), brokenEnv, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

beforeAll(async () => {
  // First fetch pays the worker module-graph import cost.
  await fetchBroken('/');
}, warmUpBudget(env));

describe('what does not need the store still answers', () => {
  it('serves the root descriptor unaffected (no cookie)', async () => {
    const res = await fetchBroken('/', NOTES);
    expect(res.status).toBe(200);
  });

  it('still 401s a cookie-less request to a gated route rather than 500ing it', async () => {
    for (const path of ['/preferences', '/notes']) {
      expect((await fetchBroken(path, NOTES)).status).toBe(401);
    }
  });
});

describe('what needs the store gets a legible 503', () => {
  // The /auth/* sub-app is mounted with app.use(...).fetch(), so it is its own error boundary.
  it('503s /auth/* on the affected origin, naming the realm and binding', async () => {
    const res = await fetchBroken('/auth/me', NOTES);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual(UNCONFIGURED);
  });

  it('503s a .route()-mounted subtree the same way, via the ROOT handler', async () => {
    // The Cookie header makes requireAuth check the session, which needs the store.
    for (const path of ['/notes/abc', '/preferences']) {
      const res = await fetchBroken(path, {
        headers: { ...NOTES.headers, Cookie: 'notes.session_token=nope' },
      });
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual(UNCONFIGURED);
    }
  });
});

describe('/health answers instead of stack-tracing', () => {
  it('reports the missing binding as an unhealthy service, and 503s the endpoint', async () => {
    const res = await fetchBroken('/health');
    // Counted before the aggregate, so the deploy log names the binding.
    expect(res.status).toBe(503);

    const body = (await res.json()) as {
      status: string;
      services: Record<string, { status: string; error?: string }>;
      summary: { unhealthy: number };
    };
    expect(body.status).toBe('unhealthy');
    expect(body.services['auth-realms'].status).toBe('unhealthy');
    expect(body.services['auth-realms'].error).toContain('AUTH_DB_NOTES');
    expect(body.services['api-gateway-worker'].status).toBe('healthy');
    expect(body.summary.unhealthy).toBe(1);
  });
});
