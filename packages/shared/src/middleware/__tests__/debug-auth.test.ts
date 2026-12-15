/**
 * Debug Auth Middleware Tests
 * Tests for debug authentication bypass in non-production environments
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import {
  debugAuth,
  isDebugMode,
  isTestSwitchEnvironment,
  DEBUG_TOKEN_HEADER,
  TEST_SWITCH_ENVIRONMENTS,
} from '../debug-auth.js';
import type { DebugAuthEnv, DebugAuthVariables } from '../debug-auth.js';

const TEST_DEBUG_TOKEN = 'test-debug-token-secret';

type TestEnv = DebugAuthEnv;

function createApp() {
  const app = new Hono<{ Bindings: TestEnv; Variables: DebugAuthVariables }>();
  app.use('*', debugAuth());
  app.get('/test', (c) => {
    return c.json({ isDebugMode: c.get('isDebugMode') });
  });
  return app;
}

describe('Debug Auth Middleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('debugAuth', () => {
    it('should set isDebugMode=false in production regardless of valid token', async () => {
      const app = createApp();
      const env: TestEnv = {
        ENVIRONMENT: 'production',
        DEBUG_AUTH_TOKEN: TEST_DEBUG_TOKEN,
      };

      const res = await app.request(
        '/test',
        { headers: { [DEBUG_TOKEN_HEADER]: TEST_DEBUG_TOKEN } },
        env
      );

      expect(res.status).toBe(200);
      const data = await res.json<{ isDebugMode: boolean }>();
      expect(data.isDebugMode).toBe(false);
    });

    it('should set isDebugMode=false when DEBUG_AUTH_TOKEN is not configured', async () => {
      const app = createApp();
      const env: TestEnv = {
        ENVIRONMENT: 'staging',
      };

      const res = await app.request(
        '/test',
        { headers: { [DEBUG_TOKEN_HEADER]: 'any-token' } },
        env
      );

      expect(res.status).toBe(200);
      const data = await res.json<{ isDebugMode: boolean }>();
      expect(data.isDebugMode).toBe(false);
    });

    it('should set isDebugMode=true with valid token in staging', async () => {
      const app = createApp();
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const env: TestEnv = {
        ENVIRONMENT: 'staging',
        DEBUG_AUTH_TOKEN: TEST_DEBUG_TOKEN,
      };

      const res = await app.request(
        '/test',
        { headers: { [DEBUG_TOKEN_HEADER]: TEST_DEBUG_TOKEN } },
        env
      );

      expect(res.status).toBe(200);
      const data = await res.json<{ isDebugMode: boolean }>();
      expect(data.isDebugMode).toBe(true);
      // Should log an audit warning
      expect(warnSpy).toHaveBeenCalledOnce();
      const logOutput = JSON.parse(warnSpy.mock.calls[0][0]);
      expect(logOutput.event).toBe('debug_auth_used');
      expect(logOutput.environment).toBe('staging');
    });

    it('should set isDebugMode=false with invalid token in staging', async () => {
      const app = createApp();
      const env: TestEnv = {
        ENVIRONMENT: 'staging',
        DEBUG_AUTH_TOKEN: TEST_DEBUG_TOKEN,
      };

      const res = await app.request(
        '/test',
        { headers: { [DEBUG_TOKEN_HEADER]: 'wrong-token' } },
        env
      );

      expect(res.status).toBe(200);
      const data = await res.json<{ isDebugMode: boolean }>();
      expect(data.isDebugMode).toBe(false);
    });

    it('should set isDebugMode=false when X-Debug-Token header is missing', async () => {
      const app = createApp();
      const env: TestEnv = {
        ENVIRONMENT: 'staging',
        DEBUG_AUTH_TOKEN: TEST_DEBUG_TOKEN,
      };

      const res = await app.request('/test', {}, env);

      expect(res.status).toBe(200);
      const data = await res.json<{ isDebugMode: boolean }>();
      expect(data.isDebugMode).toBe(false);
    });

    it('should set isDebugMode=true with valid token in local environment', async () => {
      const app = createApp();
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const env: TestEnv = {
        ENVIRONMENT: 'local',
        DEBUG_AUTH_TOKEN: TEST_DEBUG_TOKEN,
      };

      const res = await app.request(
        '/test',
        { headers: { [DEBUG_TOKEN_HEADER]: TEST_DEBUG_TOKEN } },
        env
      );

      expect(res.status).toBe(200);
      const data = await res.json<{ isDebugMode: boolean }>();
      expect(data.isDebugMode).toBe(true);
    });

    it('should always call next() even when debug mode is disabled', async () => {
      const app = createApp();
      const env: TestEnv = {
        ENVIRONMENT: 'production',
        DEBUG_AUTH_TOKEN: TEST_DEBUG_TOKEN,
      };

      const res = await app.request('/test', {}, env);

      // Route handler should still execute
      expect(res.status).toBe(200);
      const data = await res.json<{ isDebugMode: boolean }>();
      expect(data).toHaveProperty('isDebugMode');
    });

    it('should include path and method in audit log', async () => {
      const app = new Hono<{ Bindings: TestEnv; Variables: DebugAuthVariables }>();
      app.use('*', debugAuth());
      app.post('/api/admin', (c) => c.json({ ok: true }));

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const env: TestEnv = {
        ENVIRONMENT: 'staging',
        DEBUG_AUTH_TOKEN: TEST_DEBUG_TOKEN,
      };

      await app.request(
        '/api/admin',
        {
          method: 'POST',
          headers: { [DEBUG_TOKEN_HEADER]: TEST_DEBUG_TOKEN },
        },
        env
      );

      expect(warnSpy).toHaveBeenCalledOnce();
      const logOutput = JSON.parse(warnSpy.mock.calls[0][0]);
      expect(logOutput.path).toBe('/api/admin');
      expect(logOutput.method).toBe('POST');
    });

    it('should not log when debug mode is not activated', async () => {
      const app = createApp();
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const env: TestEnv = {
        ENVIRONMENT: 'staging',
        DEBUG_AUTH_TOKEN: TEST_DEBUG_TOKEN,
      };

      await app.request('/test', { headers: { [DEBUG_TOKEN_HEADER]: 'wrong-token' } }, env);

      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  describe('environment allow-list (fails closed)', () => {
    // Anything that is not exactly `staging` or `local` — unset, a typo, a
    // different casing — must leave debug mode off, even with a valid token.
    it.each([
      ['unset', undefined],
      ['empty', ''],
      ['"prod"', 'prod'],
      ['"Production"', 'Production'],
      ['"production"', 'production'],
      ['"Staging"', 'Staging'],
      ['" local"', ' local'],
    ])('keeps debug mode off when ENVIRONMENT is %s', async (_label, environment) => {
      const app = createApp();
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const env: TestEnv = { ENVIRONMENT: environment, DEBUG_AUTH_TOKEN: TEST_DEBUG_TOKEN };

      const res = await app.request(
        '/test',
        { headers: { [DEBUG_TOKEN_HEADER]: TEST_DEBUG_TOKEN } },
        env
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ isDebugMode: false });
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it.each(['staging', 'local'])(
      'arms debug mode with a valid token in %s',
      async (environment) => {
        const app = createApp();
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const env: TestEnv = { ENVIRONMENT: environment, DEBUG_AUTH_TOKEN: TEST_DEBUG_TOKEN };

        const res = await app.request(
          '/test',
          { headers: { [DEBUG_TOKEN_HEADER]: TEST_DEBUG_TOKEN } },
          env
        );

        expect(await res.json()).toEqual({ isDebugMode: true });
      }
    );
  });

  describe('isTestSwitchEnvironment', () => {
    it('admits exactly staging and local', () => {
      expect([...TEST_SWITCH_ENVIRONMENTS]).toEqual(['staging', 'local']);
      expect(isTestSwitchEnvironment('staging')).toBe(true);
      expect(isTestSwitchEnvironment('local')).toBe(true);
    });

    it.each([undefined, '', 'production', 'Production', 'prod', 'STAGING', 'local '])(
      'refuses %j',
      (environment) => {
        expect(isTestSwitchEnvironment(environment)).toBe(false);
      }
    );
  });

  describe('isDebugMode helper', () => {
    it('should return true when isDebugMode variable is true', async () => {
      const app = new Hono<{ Variables: Partial<DebugAuthVariables> }>();
      app.use('*', async (c, next) => {
        c.set('isDebugMode', true);
        await next();
      });
      app.get('/test', (c) => {
        return c.json({ result: isDebugMode(c) });
      });

      const res = await app.request('/test');
      const data = await res.json<{ result: boolean }>();
      expect(data.result).toBe(true);
    });

    it('should return false when isDebugMode variable is false', async () => {
      const app = new Hono<{ Variables: Partial<DebugAuthVariables> }>();
      app.use('*', async (c, next) => {
        c.set('isDebugMode', false);
        await next();
      });
      app.get('/test', (c) => {
        return c.json({ result: isDebugMode(c) });
      });

      const res = await app.request('/test');
      const data = await res.json<{ result: boolean }>();
      expect(data.result).toBe(false);
    });

    it('should return false when isDebugMode variable is not set', async () => {
      const app = new Hono<{ Variables: Partial<DebugAuthVariables> }>();
      app.get('/test', (c) => {
        return c.json({ result: isDebugMode(c) });
      });

      const res = await app.request('/test');
      const data = await res.json<{ result: boolean }>();
      expect(data.result).toBe(false);
    });
  });

  describe('DEBUG_TOKEN_HEADER constant', () => {
    it('should be X-Debug-Token', () => {
      expect(DEBUG_TOKEN_HEADER).toBe('X-Debug-Token');
    });
  });
});
