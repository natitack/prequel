import { describe, it, expect } from 'vitest';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  applyStandardWorkerMiddleware,
  baseServiceEnvSchema,
  type StandardWorkerMiddlewareOptions,
} from '../../src/factories/apply-standard-worker-middleware.js';

const env = { GATEWAY_SECRET: 'test-secret', WORKER_ID: 'test-worker' };

function makeApp(overrides: Partial<StandardWorkerMiddlewareOptions> = {}): Hono {
  const app = new Hono();
  applyStandardWorkerMiddleware(app, {
    workerId: 'test-worker',
    envSchema: baseServiceEnvSchema,
    publicPaths: ['/', '/health', '/debug/*'],
    corsMethods: ['GET', 'POST', 'OPTIONS'],
    ...overrides,
  });
  app.get('/', (c) => c.text('root'));
  return app;
}

describe('baseServiceEnvSchema', () => {
  it('requires GATEWAY_SECRET and WORKER_ID', () => {
    expect(baseServiceEnvSchema.safeParse({ GATEWAY_SECRET: 'a', WORKER_ID: 'b' }).success).toBe(
      true
    );
    expect(baseServiceEnvSchema.safeParse({ GATEWAY_SECRET: 'a' }).success).toBe(false);
  });

  it('is extensible with worker-specific keys', () => {
    const extended = baseServiceEnvSchema.extend({ OPENROUTER_API_KEY: z.string().min(1) });
    expect(extended.safeParse({ ...env, OPENROUTER_API_KEY: 'k' }).success).toBe(true);
    expect(extended.safeParse(env).success).toBe(false);
  });
});

describe('applyStandardWorkerMiddleware', () => {
  it('serves a public route through the middleware stack', async () => {
    const res = await makeApp().request('/', {}, env);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('root');
  });

  it('registers the standard JSON 404 handler by default', async () => {
    // A public but undefined path clears gateway auth, then hits notFound.
    const res = await makeApp().request('/debug/unknown', {}, env);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: 'not_found' });
  });

  it('skips the JSON 404 handler when notFound is false', async () => {
    const res = await makeApp({ notFound: false }).request('/debug/unknown', {}, env);
    expect(res.status).toBe(404);
    // Hono's built-in 404 is plain text, not our JSON envelope.
    expect(res.headers.get('content-type') ?? '').not.toContain('application/json');
  });
});
