/**
 * Service Auth Middleware Tests
 * Tests for gateway-token-based service-to-service authentication middleware
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import { serviceAuthServer, blockDirectHTTP, requireServiceAuth } from '../service-auth.js';
import type { ServiceAuthVariables } from '../service-auth.js';
import { IDENTITY_SIGNATURE_HEADER } from '../../utils/identity-signing.js';

interface TestEnv {
  GATEWAY_SECRET: string;
  WORKER_ID: string;
}

const TEST_SECRET = 'test-gateway-secret';

describe('Service Auth Middleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('serviceAuthServer', () => {
    it('should return 500 if GATEWAY_SECRET is not configured', async () => {
      const app = new Hono<{ Bindings: TestEnv }>();
      app.use('/api/*', serviceAuthServer());
      app.get('/api/data', (c) => c.json({ data: 'test' }));

      const envWithoutSecret = {
        WORKER_ID: 'test-worker',
      } as unknown as TestEnv;

      const res = await app.request('/api/data', {}, envWithoutSecret);

      expect(res.status).toBe(500);
      const data = await res.json<{ error: string; message: string }>();
      expect(data.error).toBe('Internal Server Error');
      expect(data.message).toBe('Authentication not configured');
    });

    it('should return 500 if WORKER_ID is not configured', async () => {
      const app = new Hono<{ Bindings: TestEnv }>();
      app.use('/api/*', serviceAuthServer());
      app.get('/api/data', (c) => c.json({ data: 'test' }));

      const envWithoutWorkerId = {
        GATEWAY_SECRET: TEST_SECRET,
      } as unknown as TestEnv;

      const res = await app.request('/api/data', {}, envWithoutWorkerId);

      expect(res.status).toBe(500);
      const data = await res.json<{ error: string; message: string }>();
      expect(data.error).toBe('Internal Server Error');
      expect(data.message).toBe('Worker not configured');
    });

    it('should return 401 when X-Gateway-Secret header is missing', async () => {
      const app = new Hono<{ Bindings: TestEnv }>();
      app.use('/api/*', serviceAuthServer());
      app.get('/api/data', (c) => c.json({ data: 'test' }));

      const env: TestEnv = {
        GATEWAY_SECRET: TEST_SECRET,
        WORKER_ID: 'test-worker',
      };

      const res = await app.request('/api/data', {}, env);

      expect(res.status).toBe(401);
      const data = await res.json<{ error: string }>();
      expect(data.error).toBe('Unauthorized');
    });

    it('should return 401 for invalid gateway secret', async () => {
      const app = new Hono<{ Bindings: TestEnv }>();
      app.use('/api/*', serviceAuthServer());
      app.get('/api/data', (c) => c.json({ data: 'test' }));

      const env: TestEnv = {
        GATEWAY_SECRET: TEST_SECRET,
        WORKER_ID: 'test-worker',
      };

      const res = await app.request(
        '/api/data',
        {
          headers: {
            'X-Gateway-Secret': 'wrong-secret',
          },
        },
        env
      );

      expect(res.status).toBe(401);
      const data = await res.json<{ error: string }>();
      expect(data.error).toBe('Unauthorized');
    });

    it('should set authInfo and userContext on valid request', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: ServiceAuthVariables }>();
      app.use('/api/*', serviceAuthServer());
      app.get('/api/data', (c) => {
        const authInfo = c.get('authInfo');
        const userContext = c.get('userContext');
        return c.json({ authInfo, userContext });
      });

      const env: TestEnv = {
        GATEWAY_SECRET: TEST_SECRET,
        WORKER_ID: 'test-worker',
      };

      const mockUserContext = {
        userId: 'user-123',
        email: 'user@example.com',
        permissions: ['zoning:read'],
        authenticatedAt: new Date().toISOString(),
      };

      const res = await app.request(
        '/api/data',
        {
          headers: {
            'X-Gateway-Secret': TEST_SECRET,
            'X-Gateway-Worker-Id': 'caller-worker',
            'X-User-Context': btoa(JSON.stringify(mockUserContext)),
          },
        },
        env
      );

      expect(res.status).toBe(200);
      const data = await res.json<{ authInfo: { workerId: string }; userContext: unknown }>();
      expect(data.authInfo.workerId).toBe('caller-worker');
      expect(data.userContext).toEqual(mockUserContext);
    });

    it('should set authInfo without userContext when not provided', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: ServiceAuthVariables }>();
      app.use('/api/*', serviceAuthServer());
      app.get('/api/data', (c) => {
        const authInfo = c.get('authInfo');
        const userContext = c.get('userContext');
        return c.json({ authInfo, hasUserContext: !!userContext });
      });

      const env: TestEnv = {
        GATEWAY_SECRET: TEST_SECRET,
        WORKER_ID: 'test-worker',
      };

      const res = await app.request(
        '/api/data',
        {
          headers: {
            'X-Gateway-Secret': TEST_SECRET,
            'X-Gateway-Worker-Id': 'caller-worker',
          },
        },
        env
      );

      expect(res.status).toBe(200);
      const data = await res.json<{ authInfo: { workerId: string }; hasUserContext: boolean }>();
      expect(data.authInfo.workerId).toBe('caller-worker');
      expect(data.hasUserContext).toBe(false);
    });
  });

  describe('blockDirectHTTP', () => {
    it('should return 403 when X-Gateway-Secret header is missing', async () => {
      const app = new Hono();
      app.use('/api/*', blockDirectHTTP());
      app.get('/api/data', (c) => c.json({ data: 'test' }));

      const res = await app.request('/api/data');

      expect(res.status).toBe(403);
      const data = await res.json<{ error: string; message: string; hint: string }>();
      expect(data.error).toBe('Forbidden');
      expect(data.message).toBe('This endpoint is only accessible via service bindings');
      expect(data.hint).toBe('Use the gateway API instead');
    });

    it('should allow requests with X-Gateway-Secret header', async () => {
      const app = new Hono();
      app.use('/api/*', blockDirectHTTP());
      app.get('/api/data', (c) => c.json({ data: 'test' }));

      const res = await app.request('/api/data', {
        headers: { 'X-Gateway-Secret': 'any-value' },
      });

      expect(res.status).toBe(200);
      const data = await res.json<{ data: string }>();
      expect(data.data).toBe('test');
    });

    it('should block requests with unrelated headers', async () => {
      const app = new Hono();
      app.use('/api/*', blockDirectHTTP());
      app.get('/api/data', (c) => c.json({ data: 'test' }));

      const res = await app.request('/api/data', {
        headers: { 'X-Some-Other-Header': 'value' },
      });

      expect(res.status).toBe(403);
    });
  });

  describe('requireServiceAuth', () => {
    it('should return 403 when no auth headers present (blocks direct HTTP)', async () => {
      const app = new Hono<{ Bindings: TestEnv }>();
      app.use('/api/*', requireServiceAuth());
      app.get('/api/data', (c) => c.json({ data: 'test' }));

      const env: TestEnv = {
        GATEWAY_SECRET: TEST_SECRET,
        WORKER_ID: 'test-worker',
      };

      const res = await app.request('/api/data', {}, env);

      expect(res.status).toBe(403);
      const data = await res.json<{ error: string; message: string }>();
      expect(data.error).toBe('Forbidden');
      expect(data.message).toBe('This endpoint is only accessible via service bindings');
    });

    it('should return 401 for invalid gateway secret after passing direct HTTP check', async () => {
      const app = new Hono<{ Bindings: TestEnv }>();
      app.use('/api/*', requireServiceAuth());
      app.get('/api/data', (c) => c.json({ data: 'test' }));

      const env: TestEnv = {
        GATEWAY_SECRET: TEST_SECRET,
        WORKER_ID: 'test-worker',
      };

      const res = await app.request(
        '/api/data',
        {
          headers: {
            'X-Gateway-Secret': 'invalid-secret',
          },
        },
        env
      );

      expect(res.status).toBe(401);
      const data = await res.json<{ error: string }>();
      expect(data.error).toBe('Unauthorized');
    });

    it('should allow valid authenticated requests', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: ServiceAuthVariables }>();
      app.use('/api/*', requireServiceAuth());
      app.get('/api/data', (c) => {
        const authInfo = c.get('authInfo');
        return c.json({ success: true, from: authInfo.workerId });
      });

      const env: TestEnv = {
        GATEWAY_SECRET: TEST_SECRET,
        WORKER_ID: 'test-worker',
      };

      const res = await app.request(
        '/api/data',
        {
          headers: {
            'X-Gateway-Secret': TEST_SECRET,
            'X-Gateway-Worker-Id': 'client-worker',
          },
        },
        env
      );

      expect(res.status).toBe(200);
      const data = await res.json<{ success: boolean; from: string }>();
      expect(data.success).toBe(true);
      expect(data.from).toBe('client-worker');
    });
  });
});

describe('the identity signature, which is optional but verified when sent', () => {
  const env = { GATEWAY_SECRET: TEST_SECRET, WORKER_ID: 'notes-worker' };
  const OWNER = {
    userId: 'u1',
    email: 'owner@example.test',
    permissions: [],
    authenticatedAt: '2026-11-19T12:00:00.000Z',
  };

  const app = () => {
    const a = new Hono<{ Bindings: typeof env & { IDENTITY_PUBLIC_KEYS?: string } }>();
    a.use('/api/*', serviceAuthServer());
    a.get('/api/data', (c) => c.json({ ok: true }));
    return a;
  };

  const call = (headers: Record<string, string>, over: Record<string, string> = {}) =>
    app().request('/api/data', { headers }, { ...env, ...over });

  const signed = {
    'X-Gateway-Secret': TEST_SECRET,
    'X-Gateway-Worker-Id': 'api-gateway-worker',
    'X-User-Context': btoa(JSON.stringify(OWNER)),
  };

  // Deliberate, not an oversight: no worker holds a key until one is deployed, and the deploy
  // order upgrades every callee before the gateway that signs. Requiring it is a follow-up.
  it('accepts a call carrying no signature at all', async () => {
    expect((await call(signed)).status).toBe(200);
  });

  it('accepts one with no signature even where keys are deployed', async () => {
    const res = await call(signed, { IDENTITY_PUBLIC_KEYS: '{"api-gateway-worker":"AAAA"}' });
    expect(res.status).toBe(200);
  });

  // A signature that IS presented has to hold, so the day a key exists this enforces for it.
  it('refuses one whose signature does not verify', async () => {
    const res = await call(
      { ...signed, [IDENTITY_SIGNATURE_HEADER]: `v1.${Date.now()}.AAAA` },
      { IDENTITY_PUBLIC_KEYS: '{"api-gateway-worker":"AAAA"}' }
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({
      message: 'identity key for api-gateway-worker is unreadable',
    });
  });

  it('refuses one signed by a caller whose key is not deployed', async () => {
    const res = await call({ ...signed, [IDENTITY_SIGNATURE_HEADER]: `v1.${Date.now()}.AAAA` });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({
      message: 'no identity key for api-gateway-worker',
    });
  });

  it('refuses one whose signature is stale', async () => {
    const res = await call({
      ...signed,
      [IDENTITY_SIGNATURE_HEADER]: `v1.${Date.now() - 10 * 60_000}.AAAA`,
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({
      message: 'identity signature is outside the allowed skew',
    });
  });
});
