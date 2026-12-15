/**
 * API Wrapper Middleware Tests
 * Tests for the standard middleware stack used by API wrapper workers
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import {
  applyApiWrapperMiddleware,
  applyApiWrapperMiddlewareWithPatterns,
  createPathMatcher,
  AUTH_HEADERS,
} from '../api-wrapper-middleware.js';
import { IDENTITY_SIGNATURE_HEADER } from '../../utils/identity-signing.js';
import { signGatewayRequest } from '../../utils/internal-auth.js';
import type { ServiceAuthVariables } from '../service-auth.js';
import { debugAuth, type DebugAuthVariables, type DebugAuthEnv } from '../debug-auth.js';

interface TestEnv {
  GATEWAY_SECRET: string;
  WORKER_ID: string;
}

describe('API Wrapper Middleware', () => {
  const testEnv: TestEnv = {
    GATEWAY_SECRET: 'test-secret',
    WORKER_ID: 'test-worker',
  };

  /** A call as the gateway's service binding makes it, carrying the shared secret. */
  const fromGateway = (path: string, secret = testEnv.GATEWAY_SECRET) =>
    signGatewayRequest(new Request(`http://localhost${path}`), secret, 'api-gateway-worker');

  beforeEach(() => {
    // The real service auth logs every refusal and every admitted call.
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('AUTH_HEADERS', () => {
    it('should include all required authentication headers', () => {
      expect(AUTH_HEADERS).toContain('Content-Type');
      expect(AUTH_HEADERS).toContain('X-Gateway-Secret');
      expect(AUTH_HEADERS).toContain('X-Gateway-Worker-Id');
      expect(AUTH_HEADERS).toContain('X-User-Context');
      expect(AUTH_HEADERS).toContain(IDENTITY_SIGNATURE_HEADER);
    });

    // A header the allow-list omits is one CORS strips, so the signature would never arrive.
    it('should have exactly 5 headers', () => {
      expect(AUTH_HEADERS).toHaveLength(5);
    });
  });

  describe('createPathMatcher', () => {
    it('should match exact paths', () => {
      const isPublic = createPathMatcher(['/', '/status', '/health']);

      expect(isPublic('/')).toBe(true);
      expect(isPublic('/status')).toBe(true);
      expect(isPublic('/health')).toBe(true);
      expect(isPublic('/other')).toBe(false);
    });

    it('should match wildcard paths (/* pattern)', () => {
      const isPublic = createPathMatcher(['/health/*', '/docs/*']);

      expect(isPublic('/health/live')).toBe(true);
      expect(isPublic('/health/ready')).toBe(true);
      expect(isPublic('/health')).toBe(true);
      expect(isPublic('/docs/api')).toBe(true);
      expect(isPublic('/docs/api/v1')).toBe(true);
      expect(isPublic('/other')).toBe(false);
    });

    it('should match combination of exact and wildcard paths', () => {
      const isPublic = createPathMatcher(['/', '/status', '/health/*']);

      expect(isPublic('/')).toBe(true);
      expect(isPublic('/status')).toBe(true);
      expect(isPublic('/health')).toBe(true);
      expect(isPublic('/health/live')).toBe(true);
      expect(isPublic('/api/data')).toBe(false);
    });

    it('should return false for empty patterns', () => {
      const isPublic = createPathMatcher([]);

      expect(isPublic('/')).toBe(false);
      expect(isPublic('/any')).toBe(false);
    });
  });

  describe('applyApiWrapperMiddleware', () => {
    it('should allow access to default public paths without auth', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: ServiceAuthVariables }>();
      applyApiWrapperMiddleware(app);
      app.get('/', (c) => c.json({ message: 'root' }));
      app.get('/status', (c) => c.json({ status: 'ok' }));

      // Root path - no auth required
      const rootRes = await app.request('/', {}, testEnv);
      expect(rootRes.status).toBe(200);
      const rootData = await rootRes.json();
      expect(rootData).toEqual({ message: 'root' });

      // Status path - no auth required
      const statusRes = await app.request('/status', {}, testEnv);
      expect(statusRes.status).toBe(200);
      const statusData = await statusRes.json();
      expect(statusData).toEqual({ status: 'ok' });
    });

    it('admits a non-public path only on a call that carries the gateway secret', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: ServiceAuthVariables }>();
      applyApiWrapperMiddleware(app);
      app.get('/api/data', (c) => c.json({ data: 'secret' }));

      const direct = await app.request('/api/data', {}, testEnv);
      expect(direct.status).toBe(403);

      const forged = await app.request(fromGateway('/api/data', 'guessed-secret'), {}, testEnv);
      expect(forged.status).toBe(401);

      const authRes = await app.request(fromGateway('/api/data'), {}, testEnv);
      expect(authRes.status).toBe(200);
      const data = await authRes.json();
      expect(data).toEqual({ data: 'secret' });
    });

    it('should allow custom public paths', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: ServiceAuthVariables }>();
      applyApiWrapperMiddleware(app, {
        publicPaths: ['/', '/health', '/metrics'],
      });
      app.get('/health', (c) => c.json({ healthy: true }));
      app.get('/metrics', (c) => c.json({ requests: 100 }));

      // Custom public path - no auth required
      const healthRes = await app.request('/health', {}, testEnv);
      expect(healthRes.status).toBe(200);

      const metricsRes = await app.request('/metrics', {}, testEnv);
      expect(metricsRes.status).toBe(200);
    });

    it('should add CORS headers to responses', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: ServiceAuthVariables }>();
      applyApiWrapperMiddleware(app);
      app.get('/', (c) => c.json({ ok: true }));

      const res = await app.request('/', {}, testEnv);

      // CORS headers should be present
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    });

    it('should handle OPTIONS preflight requests', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: ServiceAuthVariables }>();
      applyApiWrapperMiddleware(app);
      app.get('/api/data', (c) => c.json({ data: 'test' }));

      const res = await app.request('/api/data', { method: 'OPTIONS' }, testEnv);

      // OPTIONS should be handled by CORS middleware
      expect(res.status).toBe(204);
    });

    it('should include auth headers in CORS allowed headers', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: ServiceAuthVariables }>();
      applyApiWrapperMiddleware(app);
      app.get('/', (c) => c.json({ ok: true }));

      const res = await app.request(
        '/',
        {
          method: 'OPTIONS',
          headers: {
            'Access-Control-Request-Method': 'GET',
            'Access-Control-Request-Headers': 'X-Gateway-Secret',
          },
        },
        testEnv
      );

      const allowedHeaders = res.headers.get('Access-Control-Allow-Headers');
      expect(allowedHeaders).toContain('X-Gateway-Secret');
    });

    it('should include additional headers in CORS', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: ServiceAuthVariables }>();
      applyApiWrapperMiddleware(app, {
        additionalHeaders: ['X-Custom-Header', 'X-Another-Header'],
      });
      app.get('/', (c) => c.json({ ok: true }));

      const res = await app.request(
        '/',
        {
          method: 'OPTIONS',
          headers: {
            'Access-Control-Request-Method': 'GET',
            'Access-Control-Request-Headers': 'X-Custom-Header',
          },
        },
        testEnv
      );

      const allowedHeaders = res.headers.get('Access-Control-Allow-Headers');
      expect(allowedHeaders).toContain('X-Custom-Header');
    });

    it('should allow /docs path without auth in non-production environment', async () => {
      const app = new Hono<{
        Bindings: TestEnv & { ENVIRONMENT: string };
        Variables: ServiceAuthVariables;
      }>();
      applyApiWrapperMiddleware(app as any);
      app.get('/docs', (c) => c.json({ docs: 'api' }));

      // In non-production, /docs should be accessible without auth
      const res = await app.request('/docs', {}, { ...testEnv, ENVIRONMENT: 'staging' });
      expect(res.status).toBe(200);
    });

    it('should require auth for /docs in production environment', async () => {
      const app = new Hono<{
        Bindings: TestEnv & { ENVIRONMENT: string };
        Variables: ServiceAuthVariables;
      }>();
      applyApiWrapperMiddleware(app as any);
      app.get('/docs', (c) => c.json({ docs: 'api' }));

      // In production, /docs should require auth
      const res = await app.request('/docs', {}, { ...testEnv, ENVIRONMENT: 'production' });
      expect(res.status).toBe(403);
    });

    it('should not expose docs when exposeDocsInNonProduction is false', async () => {
      const app = new Hono<{
        Bindings: TestEnv & { ENVIRONMENT: string };
        Variables: ServiceAuthVariables;
      }>();
      applyApiWrapperMiddleware(app as any, {
        exposeDocsInNonProduction: false,
      });
      app.get('/docs', (c) => c.json({ docs: 'api' }));

      const res = await app.request('/docs', {}, { ...testEnv, ENVIRONMENT: 'staging' });
      expect(res.status).toBe(403);
    });

    it('should bypass auth when isDebugMode is true', async () => {
      interface DebugTestEnv extends TestEnv, DebugAuthEnv {}
      type DebugTestVariables = ServiceAuthVariables & DebugAuthVariables;

      const debugEnv: DebugTestEnv = {
        ...testEnv,
        DEBUG_AUTH_TOKEN: 'test-debug-token',
        ENVIRONMENT: 'staging',
      };

      const app = new Hono<{ Bindings: DebugTestEnv; Variables: DebugTestVariables }>();
      app.use('*', debugAuth<DebugTestEnv>());
      applyApiWrapperMiddleware(app as unknown as Parameters<typeof applyApiWrapperMiddleware>[0]);
      app.get('/api/data', (c) => c.json({ data: 'secret' }));

      // With debug token - should bypass auth
      const res = await app.request(
        '/api/data',
        { headers: { 'X-Debug-Token': 'test-debug-token' } },
        debugEnv
      );
      expect(res.status).toBe(200);
    });
  });

  describe('applyApiWrapperMiddlewareWithPatterns', () => {
    it('should support wildcard patterns in public paths', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: ServiceAuthVariables }>();
      applyApiWrapperMiddlewareWithPatterns(app, {
        publicPaths: ['/', '/health/*', '/docs/*'],
      });
      app.get('/health/live', (c) => c.json({ live: true }));
      app.get('/health/ready', (c) => c.json({ ready: true }));
      app.get('/docs/api', (c) => c.json({ docs: 'api' }));

      // Wildcard public paths - no auth required
      const liveRes = await app.request('/health/live', {}, testEnv);
      expect(liveRes.status).toBe(200);

      const readyRes = await app.request('/health/ready', {}, testEnv);
      expect(readyRes.status).toBe(200);

      const docsRes = await app.request('/docs/api', {}, testEnv);
      expect(docsRes.status).toBe(200);
    });

    it('admits a path no pattern matches only on a call that carries the gateway secret', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: ServiceAuthVariables }>();
      applyApiWrapperMiddlewareWithPatterns(app, {
        publicPaths: ['/', '/health/*'],
      });
      app.get('/api/data', (c) => c.json({ data: 'secret' }));

      const res = await app.request('/api/data', {}, testEnv);
      expect(res.status).toBe(403);

      const forged = await app.request(fromGateway('/api/data', 'guessed-secret'), {}, testEnv);
      expect(forged.status).toBe(401);

      const admitted = await app.request(fromGateway('/api/data'), {}, testEnv);
      expect(admitted.status).toBe(200);
      expect(await admitted.json()).toEqual({ data: 'secret' });
    });

    it('should match base path with wildcard (e.g., /health matches /health/*)', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: ServiceAuthVariables }>();
      applyApiWrapperMiddlewareWithPatterns(app, {
        publicPaths: ['/health/*'],
      });
      app.get('/health', (c) => c.json({ ok: true }));

      const res = await app.request('/health', {}, testEnv);
      expect(res.status).toBe(200);
    });

    it('should apply CORS with pattern-based middleware', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: ServiceAuthVariables }>();
      applyApiWrapperMiddlewareWithPatterns(app, {
        corsOrigin: 'https://example.com',
        corsMethods: ['GET', 'POST', 'OPTIONS'],
      });
      app.get('/', (c) => c.json({ ok: true }));

      // CORS headers are returned on preflight OPTIONS requests
      const res = await app.request(
        '/',
        {
          method: 'OPTIONS',
          headers: {
            Origin: 'https://example.com',
            'Access-Control-Request-Method': 'GET',
          },
        },
        testEnv
      );
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://example.com');
    });

    it('should bypass auth when isDebugMode is true', async () => {
      // Extended env and variables for debug mode
      interface DebugTestEnv extends TestEnv, DebugAuthEnv {}
      type DebugTestVariables = ServiceAuthVariables & DebugAuthVariables;

      const debugEnv: DebugTestEnv = {
        ...testEnv,
        DEBUG_AUTH_TOKEN: 'test-debug-token',
        ENVIRONMENT: 'staging',
      };

      const app = new Hono<{ Bindings: DebugTestEnv; Variables: DebugTestVariables }>();

      // Apply debug auth first (like workers do)
      app.use('*', debugAuth<DebugTestEnv>());

      // Apply api wrapper middleware
      applyApiWrapperMiddlewareWithPatterns(
        app as unknown as Parameters<typeof applyApiWrapperMiddlewareWithPatterns>[0],
        { publicPaths: ['/'] }
      );

      app.get('/api/data', (c) => c.json({ data: 'secret' }));

      // Without debug token - should require auth (403)
      const noTokenRes = await app.request('/api/data', {}, debugEnv);
      expect(noTokenRes.status).toBe(403);

      // With debug token - should bypass auth (200)
      const withTokenRes = await app.request(
        '/api/data',
        { headers: { 'X-Debug-Token': 'test-debug-token' } },
        debugEnv
      );
      expect(withTokenRes.status).toBe(200);
      const data = await withTokenRes.json();
      expect(data).toEqual({ data: 'secret' });
    });
  });
});
