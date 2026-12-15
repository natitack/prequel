/**
 * Debug Endpoints Tests
 *
 * Tests for the debug endpoint handlers used in staging/local environments.
 */

import { describe, it, expect } from 'vitest';
import { Hono } from 'hono';
import { createDebugEndpoints } from '../debug-endpoints.js';

/** Response shapes, as far as these tests assert on them. */
type EchoBody = {
  workerId: string;
  timestamp: string;
  request: {
    method: string;
    url: string;
    path: string;
    query: Record<string, string>;
    headers: Record<string, string>;
    body: string | null;
  };
};
type ConfigBody = { workerId: string; timestamp: string; config: Record<string, unknown> };
type PingBody = { workerId: string; status: string; timestamp: string };

interface TestEnv {
  APP_NAME: string;
  ENVIRONMENT: string;
  GATEWAY_SECRET: string;
  API_KEY: string;
  KV_BINDING: object;
  SOME_FUNCTION: () => void;
}

describe('createDebugEndpoints', () => {
  const testEnv: TestEnv = {
    APP_NAME: 'test-app',
    ENVIRONMENT: 'staging',
    GATEWAY_SECRET: 'super-secret',
    API_KEY: 'my-api-key',
    KV_BINDING: { get: () => null },
    SOME_FUNCTION: () => {},
  };

  function createApp() {
    const app = new Hono<{ Bindings: TestEnv }>();
    const debug = createDebugEndpoints<TestEnv>('test-worker');

    app.get('/debug/echo', async (c) => debug.echo(c));
    app.get('/debug/config', (c) => debug.config(c));
    app.get('/debug/ping', (c) => debug.ping(c));
    app.post('/debug/echo', async (c) => debug.echo(c));

    return app;
  }

  describe('echo endpoint', () => {
    it('should return request details for GET requests', async () => {
      const app = createApp();
      const res = await app.request('/debug/echo?foo=bar&baz=qux', {}, testEnv);

      expect(res.status).toBe(200);
      const data = await res.json<EchoBody>();

      expect(data.workerId).toBe('test-worker');
      expect(data.timestamp).toBeDefined();
      expect(data.request.method).toBe('GET');
      expect(data.request.path).toBe('/debug/echo');
      expect(data.request.query).toEqual({ foo: 'bar', baz: 'qux' });
      expect(data.request.body).toBeNull();
    });

    it('should redact sensitive headers', async () => {
      const app = createApp();
      const res = await app.request(
        '/debug/echo',
        {
          headers: {
            'X-Gateway-Secret': 'should-be-hidden',
            Authorization: 'Bearer token-value',
            'Content-Type': 'application/json',
            'X-Api-Key': 'hidden-key',
            'X-Custom-Password': 'hidden-pass',
            'X-Credential-Id': 'hidden-cred',
            'X-Token-Value': 'hidden-token',
          },
        },
        testEnv
      );

      expect(res.status).toBe(200);
      const data = await res.json<EchoBody>();
      const headers = data.request.headers;

      // Sensitive headers should be redacted
      expect(headers['x-gateway-secret']).toBe('[REDACTED]');
      expect(headers['authorization']).toBe('[REDACTED]');
      expect(headers['x-api-key']).toBe('[REDACTED]');
      expect(headers['x-custom-password']).toBe('[REDACTED]');
      expect(headers['x-credential-id']).toBe('[REDACTED]');
      expect(headers['x-token-value']).toBe('[REDACTED]');

      // Non-sensitive headers should be visible
      expect(headers['content-type']).toBe('application/json');
    });

    it('should include body for POST requests', async () => {
      const app = createApp();
      const body = JSON.stringify({ message: 'hello' });
      const res = await app.request(
        '/debug/echo',
        {
          method: 'POST',
          body,
          headers: { 'Content-Type': 'application/json' },
        },
        testEnv
      );

      expect(res.status).toBe(200);
      const data = await res.json<EchoBody>();
      expect(data.request.body).toBe(body);
    });

    it('should truncate large request bodies', async () => {
      const app = createApp();
      const largeBody = 'x'.repeat(2000);
      const res = await app.request(
        '/debug/echo',
        {
          method: 'POST',
          body: largeBody,
          headers: { 'Content-Type': 'text/plain' },
        },
        testEnv
      );

      expect(res.status).toBe(200);
      const data = await res.json<EchoBody>();
      expect(data.request.body).toHaveLength(1000 + '...[truncated]'.length);
      expect(data.request.body).toContain('...[truncated]');
    });
  });

  describe('config endpoint', () => {
    it('should return non-sensitive string/number/boolean config values', async () => {
      const app = createApp();
      const res = await app.request('/debug/config', {}, testEnv);

      expect(res.status).toBe(200);
      const data = await res.json<ConfigBody>();

      expect(data.workerId).toBe('test-worker');
      expect(data.timestamp).toBeDefined();

      // Non-sensitive primitive values should be visible
      expect(data.config.APP_NAME).toBe('test-app');
      expect(data.config.ENVIRONMENT).toBe('staging');
    });

    it('should hide sensitive environment variables', async () => {
      const app = createApp();
      const res = await app.request('/debug/config', {}, testEnv);

      const data = await res.json<ConfigBody>();

      // Sensitive keys should not appear
      expect(data.config.GATEWAY_SECRET).toBeUndefined();
      expect(data.config.API_KEY).toBeUndefined();
    });

    it('should exclude object bindings (KV, DO, etc.)', async () => {
      const app = createApp();
      const res = await app.request('/debug/config', {}, testEnv);

      const data = await res.json<ConfigBody>();
      expect(data.config.KV_BINDING).toBeUndefined();
    });

    it('should exclude function values', async () => {
      const app = createApp();
      const res = await app.request('/debug/config', {}, testEnv);

      const data = await res.json<ConfigBody>();
      expect(data.config.SOME_FUNCTION).toBeUndefined();
    });
  });

  describe('ping endpoint', () => {
    it('should return ok status with worker ID', async () => {
      const app = createApp();
      const res = await app.request('/debug/ping', {}, testEnv);

      expect(res.status).toBe(200);
      const data = await res.json<PingBody>();

      expect(data.workerId).toBe('test-worker');
      expect(data.status).toBe('ok');
      expect(data.timestamp).toBeDefined();
    });
  });
});
