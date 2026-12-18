/** The public, no-auth routes, in one file, since each file pays the Workers startup. */

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import worker from '../../src/index.js';
import type { Env } from '../../src/env.js';
import { warmUpBudget } from '../../src/test-helpers/fs-scaled-budget';
import type { AggregateHealthResponse } from '@workers/shared';
import { fetchAs, productHost } from '../helpers.js';

const notesFetch = fetchAs('notes');

// The first request pays the miniflare init, which can exceed the per-test timeout.
beforeAll(async () => {
  await notesFetch('http://localhost/');
}, warmUpBudget(env));

describe('Root & Config', () => {
  it('GET / returns service info', async () => {
    const response = await notesFetch('http://localhost/');
    expect(response.status).toBe(200);

    const data = await response.json<{ service: string; version: string; endpoints: unknown }>();
    expect(data.service).toBe('api-gateway-worker');
    expect(data.version).toBe('1.0.0');
    expect(data.endpoints).toBeDefined();
  });

  it('GET /config returns client config with client-safe feature flags', async () => {
    const response = await notesFetch('http://localhost/config');
    expect(response.status).toBe(200);

    const data = await response.json<{ flags: Record<string, unknown> }>();
    // Only `exposeToClient` flags are surfaced, so the internal debug flag never leaks.
    expect(data).toEqual({ flags: {} });
  });

  it('OPTIONS returns CORS headers', async () => {
    const response = await notesFetch('http://localhost/', {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://example.com',
        'Access-Control-Request-Method': 'GET',
      },
    });
    expect(response.status).toBe(204);
  });
});

describe('Health Routes', () => {
  describe('GET /health', () => {
    it('returns aggregate health status', async () => {
      const response = await notesFetch('http://localhost/health');
      expect(response.status).toBe(200);

      const data = await response.json<AggregateHealthResponse>();
      expect(data.status).toBeDefined();
      expect(data.timestamp).toBeDefined();
      expect(data.services).toBeDefined();
      expect(data.summary).toBeDefined();
    });

    it('returns detailed health with depth=deep', async () => {
      const response = await notesFetch('http://localhost/health?depth=deep');
      expect(response.status).toBe(200);

      const data = await response.json<AggregateHealthResponse>();
      expect(data.status).toBeDefined();
      expect(data.services).toBeDefined();
      expect(Object.keys(data.services).length).toBeGreaterThan(0);
    });

    it('includes summary counts', async () => {
      const response = await notesFetch('http://localhost/health');
      expect(response.status).toBe(200);

      const data = await response.json<AggregateHealthResponse>();
      expect(data.summary.total).toBeDefined();
      expect(data.summary.healthy).toBeDefined();
      expect(data.summary.degraded).toBeDefined();
      expect(data.summary.unhealthy).toBeDefined();
    });

    it('includes api-gateway-worker in services', async () => {
      const response = await notesFetch('http://localhost/health');
      expect(response.status).toBe(200);

      const data = await response.json<AggregateHealthResponse>();
      expect(data.services['api-gateway-worker']).toBeDefined();
      expect(data.services['api-gateway-worker'].status).toBe('healthy');
    });

    it('summary total includes api-gateway-worker', async () => {
      const response = await notesFetch('http://localhost/health');
      expect(response.status).toBe(200);

      const data = await response.json<AggregateHealthResponse>();
      expect(data.summary.total).toBeGreaterThanOrEqual(2);
      expect(data.summary.healthy).toBeGreaterThanOrEqual(1);
    });

    it('reports the per-realm auth D1 bindings', async () => {
      // The realm-binding check runs here, since a missing store would otherwise deploy green.
      const response = await notesFetch('http://localhost/health');
      expect(response.status).toBe(200);

      const data = await response.json<AggregateHealthResponse>();
      expect(data.services['auth-realms']).toBeDefined();
      expect(data.services['auth-realms'].status).toBe('healthy');
      // The predicate the CI health checks assert.
      expect(data.summary.unhealthy).toBe(0);
    });

    it('accepts includeExternal query parameter', async () => {
      const response = await notesFetch('http://localhost/health?includeExternal=true');
      expect(response.status).toBe(200);

      const data = await response.json<AggregateHealthResponse>();
      expect(data.status).toBeDefined();
    });

    it('returns response time measurement', async () => {
      const response = await notesFetch('http://localhost/health');
      expect(response.status).toBe(200);

      const data = await response.json<AggregateHealthResponse>();
      expect(typeof data.totalResponseTimeMs).toBe('number');
      expect(data.totalResponseTimeMs).toBeGreaterThanOrEqual(0);
    });
  });
});

describe('Debug Routes', () => {
  describe('GET /debug/ping', () => {
    it('returns 403 without debug mode enabled', async () => {
      const response = await notesFetch('http://localhost/debug/ping');
      expect(response.status).toBe(403);

      const data = await response.json<{ error: string }>();
      expect(data.error).toBe('Debug mode not enabled');
    });
  });

  describe('GET /debug/echo', () => {
    it('returns 403 without debug mode enabled', async () => {
      const response = await notesFetch('http://localhost/debug/echo');
      expect(response.status).toBe(403);

      const data = await response.json<{ error: string }>();
      expect(data.error).toBe('Debug mode not enabled');
    });
  });
});

describe('Debug Routes with a debug token', () => {
  const debug = { 'X-Debug-Token': 'test-debug-token' };

  it('GET /debug/ping answers with the worker identity', async () => {
    const response = await notesFetch('http://localhost/debug/ping', { headers: debug });
    expect(response.status).toBe(200);
    const data = await response.json<{ workerId: string; status: string }>();
    expect(data).toMatchObject({ workerId: 'api-gateway-worker', status: 'ok' });
  });

  it('GET /debug/echo echoes the request, redacting anything secret-shaped', async () => {
    const response = await notesFetch('http://localhost/debug/echo?probe=1', {
      headers: { ...debug, Authorization: 'Bearer abc', 'X-Probe': 'visible' },
    });
    expect(response.status).toBe(200);
    const data = await response.json<{
      request: {
        method: string;
        path: string;
        query: Record<string, string>;
        headers: Record<string, string>;
      };
    }>();
    expect(data.request).toMatchObject({
      method: 'GET',
      path: '/debug/echo',
      query: { probe: '1' },
    });
    expect(data.request.headers['x-probe']).toBe('visible');
    expect(data.request.headers['x-debug-token']).toBe('[REDACTED]');
    expect(data.request.headers.authorization).toBe('[REDACTED]');
  });
});

// A segment no route group classifies is denied: the gate fails closed.

describe('unmounted subtrees', () => {
  it.each([
    ['POST', '/ai/chat'],
    ['GET', '/admin/pages'],
    ['GET', '/billing/status'],
    ['POST', '/billing/webhook'],
  ])('%s %s returns 404', async (method, path) => {
    const response = await notesFetch(`http://localhost${path}`, {
      method,
      ...(method === 'POST'
        ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) }
        : {}),
    });
    expect(response.status).toBe(404);
    expect(response.headers.get('Content-Type')).not.toBe('text/event-stream');
  });
});

// Unauthenticated by design; the schema and caps are the security boundary.

describe('POST /client-errors', () => {
  const valid = {
    message: 'Cannot read properties of undefined',
    app: 'notes',
    path: '/notes/abc',
  };

  function post(body: unknown): Promise<Response> {
    return notesFetch('http://localhost/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify(body),
    });
  }

  it('logs the report as a warning, with any address in it redacted', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ctx = createExecutionContext();
    const response = await worker.fetch(
      new Request('http://localhost/client-errors', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Host': productHost('notes'),
        },
        body: JSON.stringify({ ...valid, message: 'failed for someone@example.com' }),
      }),
      env as unknown as Env,
      ctx
    );
    await waitOnExecutionContext(ctx);
    expect(response.status).toBe(204);
    const lines = warn.mock.calls
      .map(([line]) => String(line))
      .filter((line) => line.includes('client_error'));
    warn.mockRestore();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"app":"notes"');
    expect(lines[0]).not.toContain('someone@example.com');
  });

  it('has a budget of its own, so crash reports never use up sign-in attempts', async () => {
    const from = { 'cf-connecting-ip': '203.0.113.7', 'Content-Type': 'application/json' };
    const send = (path: string, body: unknown) =>
      notesFetch(`http://localhost${path}`, {
        method: 'POST',
        headers: from,
        body: JSON.stringify(body),
      });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const reports = await Promise.all(
      Array.from({ length: 31 }, () => send('/client-errors', valid))
    );
    vi.restoreAllMocks();
    expect(reports.filter((r) => r.status === 429)).toHaveLength(1);
    const signIn = await send('/auth/sign-in/magic-link', { email: 'nobody@example.com' });
    expect(signIn.status).not.toBe(429);
  });

  it('accepts a well-formed report with no session at all', async () => {
    const response = await post(valid);
    // 204 with no body: a client learns nothing about whether its report was stored.
    expect(response.status).toBe(204);
  });

  it('is reachable without being classified into a route group', async () => {
    // Route-group gating is fail-closed; this checks `UNGATED_SEGMENTS` is in effect.
    const response = await post(valid);
    expect(response.status).not.toBe(404);
  });

  it('rejects an oversized message rather than storing it', async () => {
    const response = await post({ ...valid, message: 'x'.repeat(501) });
    expect(response.status).toBe(400);
  });

  it('rejects an unknown key — the schema is strict', async () => {
    const response = await post({ ...valid, cookie: 'session=abc' });
    expect(response.status).toBe(400);
  });

  it('rejects a missing app, so every row is attributable', async () => {
    const { app: _app, ...withoutApp } = valid;
    const response = await post(withoutApp);
    expect(response.status).toBe(400);
  });
});
