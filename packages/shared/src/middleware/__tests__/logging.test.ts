/**
 * Logging Middleware Tests
 * Tests for structured logging middleware with trace context integration
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { MockInstance } from 'vitest';
import { Hono } from 'hono';
import { loggingMiddleware, bindLogFields, getLogger } from '../logging.js';
import { UNSAFE_LOG_FIELD } from '../../utils/structured-logger.js';
import { tracingMiddleware } from '../tracing.js';
import type { LoggingVariables } from '../logging.js';
import type { TracingVariables } from '../tracing.js';

type TestVariables = TracingVariables & LoggingVariables;

describe('Logging Middleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('loggingMiddleware', () => {
    it('should set logger on context', async () => {
      const app = new Hono<{ Variables: TestVariables }>();
      app.use('*', loggingMiddleware({ workerId: 'test-worker' }));
      app.get('/test', (c) => {
        const logger = c.get('logger');
        return c.json({ hasLogger: !!logger });
      });

      const res = await app.request('/test');
      const data = await res.json<{ hasLogger: boolean; hasInfo?: boolean }>();
      expect(data.hasLogger).toBe(true);
    });

    it('should include trace context when tracing middleware is applied', async () => {
      const app = new Hono<{ Variables: TestVariables }>();
      app.use('*', tracingMiddleware());
      app.use('*', loggingMiddleware({ workerId: 'test-worker' }));
      app.get('/test', (c) => {
        const logger = c.get('logger');
        // Logger should have trace context attached
        return c.json({ hasLogger: !!logger });
      });

      const res = await app.request('/test');
      expect(res.status).toBe(200);
      const data = await res.json<{ hasLogger: boolean; hasInfo?: boolean }>();
      expect(data.hasLogger).toBe(true);
    });

    it('should work without tracing middleware', async () => {
      const app = new Hono<{ Variables: TestVariables }>();
      app.use('*', loggingMiddleware({ workerId: 'test-worker' }));
      app.get('/test', (c) => {
        const logger = c.get('logger');
        return c.json({ hasLogger: !!logger });
      });

      const res = await app.request('/test');
      expect(res.status).toBe(200);
      const data = await res.json<{ hasLogger: boolean; hasInfo?: boolean }>();
      expect(data.hasLogger).toBe(true);
    });

    it('should log request start and completion for normal paths', async () => {
      const app = new Hono<{ Variables: TestVariables }>();
      app.use('*', loggingMiddleware({ workerId: 'test-worker' }));
      app.get('/api/data', (c) => c.json({ ok: true }));

      // Structured logger uses console.log for info-level logs
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      const res = await app.request('/api/data');
      expect(res.status).toBe(200);

      // Should have logged at least request start and completion
      expect(logSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
    });

    it('should skip logging for paths in skipPaths', async () => {
      const app = new Hono<{ Variables: TestVariables }>();
      app.use(
        '*',
        loggingMiddleware({
          workerId: 'test-worker',
          skipPaths: ['/health'],
        })
      );
      app.get('/health', (c) => c.json({ status: 'ok' }));
      app.get('/api/data', (c) => c.json({ ok: true }));

      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      // Request to skipped path
      await app.request('/health');
      const callsAfterHealth = logSpy.mock.calls.length;

      // Request to normal path
      await app.request('/api/data');
      const callsAfterData = logSpy.mock.calls.length;

      // The /api/data request should have produced more log calls than /health
      expect(callsAfterData).toBeGreaterThan(callsAfterHealth);
    });

    it('should log response status code', async () => {
      const app = new Hono<{ Variables: TestVariables }>();
      app.use('*', loggingMiddleware({ workerId: 'test-worker' }));
      app.get('/not-found', (c) => c.json({ error: 'not found' }, 404));

      // Structured logger uses console.log for info/default, console.warn for warn
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      await app.request('/not-found');

      // Check all log calls for status code (logger uses 'statusCode' field)
      const allCalls = [...logSpy.mock.calls, ...warnSpy.mock.calls];
      const hasStatusLog = allCalls.some((call) => {
        try {
          const parsed = JSON.parse(call[0]);
          return parsed.statusCode === 404;
        } catch {
          return false;
        }
      });
      expect(hasStatusLog).toBe(true);
    });

    it('should still set logger on context for skipped paths', async () => {
      const app = new Hono<{ Variables: TestVariables }>();
      app.use(
        '*',
        loggingMiddleware({
          workerId: 'test-worker',
          skipPaths: ['/health'],
        })
      );
      app.get('/health', (c) => {
        const logger = c.get('logger');
        return c.json({ hasLogger: !!logger });
      });

      const res = await app.request('/health');
      const data = await res.json<{ hasLogger: boolean; hasInfo?: boolean }>();
      expect(data.hasLogger).toBe(true);
    });
  });

  describe('getLogger', () => {
    it('should return existing logger from context', async () => {
      const app = new Hono<{ Variables: TestVariables }>();
      app.use('*', loggingMiddleware({ workerId: 'test-worker' }));
      app.get('/test', (c) => {
        const logger = getLogger(c as Parameters<typeof getLogger>[0]);
        return c.json({ hasLogger: !!logger, hasInfo: typeof logger.info === 'function' });
      });

      const res = await app.request('/test');
      const data = await res.json<{ hasLogger: boolean; hasInfo?: boolean }>();
      expect(data.hasLogger).toBe(true);
      expect(data.hasInfo).toBe(true);
    });

    it('should create fallback logger when none set on context', async () => {
      const app = new Hono<{ Variables: Partial<LoggingVariables & TracingVariables> }>();
      app.get('/test', (c) => {
        const logger = getLogger(c, 'fallback-worker');
        return c.json({ hasLogger: !!logger, hasInfo: typeof logger.info === 'function' });
      });

      const res = await app.request('/test');
      const data = await res.json<{ hasLogger: boolean; hasInfo?: boolean }>();
      expect(data.hasLogger).toBe(true);
      expect(data.hasInfo).toBe(true);
    });

    it('should attach trace context to fallback logger when available', async () => {
      const app = new Hono<{ Variables: Partial<LoggingVariables & TracingVariables> }>();
      app.use('*', tracingMiddleware());
      app.get('/test', (c) => {
        // Logging middleware is not applied here, only tracing.
        const logger = getLogger(c, 'fallback-worker');
        return c.json({ hasLogger: !!logger });
      });

      const res = await app.request('/test');
      const data = await res.json<{ hasLogger: boolean; hasInfo?: boolean }>();
      expect(data.hasLogger).toBe(true);
    });

    it('should use default fallback worker ID when not specified', async () => {
      const app = new Hono<{ Variables: Partial<LoggingVariables & TracingVariables> }>();
      app.get('/test', (c) => {
        const logger = getLogger(c);
        return c.json({ hasLogger: !!logger });
      });

      const res = await app.request('/test');
      const data = await res.json<{ hasLogger: boolean; hasInfo?: boolean }>();
      expect(data.hasLogger).toBe(true);
    });
  });
  /**
   * The end the middleware owns: a field a route bound reaching the line shared
   * middleware emits. `structured-logger.test.ts` proves the sanitiser; this
   * proves the plumbing, which is the half that can silently do nothing.
   */
  describe('bindLogFields', () => {
    let logSpy: MockInstance<typeof console.log>;

    beforeEach(() => {
      logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    });

    function completionLine(): Record<string, unknown> {
      const lines = logSpy.mock.calls
        .map((call) => JSON.parse(String(call[0])) as Record<string, unknown>)
        .filter((entry) => entry.event === 'request_complete');
      expect(lines, 'no request_complete line was emitted').toHaveLength(1);
      return lines[0];
    }

    it('carries a field the route bound onto request_complete', async () => {
      const app = new Hono<{ Variables: TestVariables }>();
      app.use('*', loggingMiddleware({ workerId: 'notes-worker' }));
      app.post('/api/v1/notes/import', (c) => {
        bindLogFields(c, { stage: 'import-validate' });
        return c.json({ ok: true }, 400);
      });

      await app.request('/api/v1/notes/import', { method: 'POST' });

      const entry = completionLine();
      expect(entry.statusCode).toBe(400);
      expect(entry.metadata).toMatchObject({ stage: 'import-validate' });
    });

    it('merges two binds rather than letting the second replace the first', async () => {
      // Two middlewares each binding their own is the case this has to survive;
      // neither knows the other exists.
      const app = new Hono<{ Variables: TestVariables }>();
      app.use('*', loggingMiddleware({ workerId: 'notes-worker' }));
      app.use('*', async (c, next) => {
        bindLogFields(c, { session: 'sess-32795403935-scope' });
        await next();
      });
      app.get('/x', (c) => {
        bindLogFields(c, { stage: 'scope' });
        return c.json({ ok: true });
      });

      await app.request('/x');

      expect(completionLine().metadata).toMatchObject({
        session: 'sess-32795403935-scope',
        stage: 'scope',
      });
    });

    it('sanitises on the way out, not at the call site', async () => {
      // The route is free to hand over anything; the door is what decides.
      const app = new Hono<{ Variables: TestVariables }>();
      app.use('*', loggingMiddleware({ workerId: 'notes-worker' }));
      app.get('/x', (c) => {
        bindLogFields(c, { stage: 'the user asked about their test results' });
        return c.json({ ok: true });
      });

      await app.request('/x');

      expect(completionLine().metadata).toEqual({ stage: UNSAFE_LOG_FIELD });
    });

    it('leaves the line untouched when a route binds nothing', async () => {
      const app = new Hono<{ Variables: TestVariables }>();
      app.use('*', loggingMiddleware({ workerId: 'notes-worker' }));
      app.get('/x', (c) => c.json({ ok: true }));

      await app.request('/x');

      expect('metadata' in completionLine()).toBe(false);
    });

    it('binds nothing onto request_start, which is emitted before the route runs', async () => {
      const app = new Hono<{ Variables: TestVariables }>();
      app.use('*', loggingMiddleware({ workerId: 'notes-worker' }));
      app.get('/x', (c) => {
        bindLogFields(c, { stage: 'scope' });
        return c.json({ ok: true });
      });

      await app.request('/x');

      const start = logSpy.mock.calls
        .map((call) => JSON.parse(String(call[0])) as Record<string, unknown>)
        .find((entry) => entry.event === 'request_start');
      expect(start, 'no request_start line was emitted').toBeDefined();
      // Not a limitation to route around later: at request_start the handler has
      // not run, so there is nothing yet to bind.
      expect(start?.metadata).toBeUndefined();
    });

    /**
     * Hono's `Context` is invariant in its env parameter, so a worker's wider `Context` is not
     * assignable to the narrow signature. This test fails here, where the signature is owned.
     */
    it('records durationMs as zero when the wall clock stepped backwards during request handling', async () => {
      const t = 1700000000000;
      const spy = vi
        .spyOn(Date, 'now')
        .mockReturnValueOnce(t)
        .mockReturnValue(t - 6000);

      const app = new Hono<{ Variables: TestVariables }>();
      app.use('*', loggingMiddleware({ workerId: 'notes-worker' }));
      app.get('/x', (c) => c.json({ ok: true }));

      try {
        await app.request('/x');

        const lines = logSpy.mock.calls
          .map((call) => JSON.parse(String(call[0])) as Record<string, unknown>)
          .filter((entry) => entry.event === 'request_complete');
        expect(lines, 'no request_complete line was emitted').toHaveLength(1);
        expect(lines[0].durationMs).toBe(0);
      } finally {
        spy.mockRestore();
      }
    });

    it('accepts a worker context that also carries Bindings', async () => {
      interface FakeBindings {
        SOME_SECRET: string;
      }
      interface FakeVariables extends LoggingVariables {
        somethingElse?: number;
      }
      const app = new Hono<{ Bindings: FakeBindings; Variables: FakeVariables }>();
      app.use('*', loggingMiddleware({ workerId: 'notes-worker' }));
      app.get('/x', (c) => {
        bindLogFields(c, { stage: 'mend' });
        return c.json({ ok: true });
      });

      await app.request('/x');

      expect(completionLine().metadata).toMatchObject({ stage: 'mend' });
    });

    it('does not emit a completion line for a skipped path', async () => {
      const app = new Hono<{ Variables: TestVariables }>();
      app.use('*', loggingMiddleware({ workerId: 'notes-worker', skipPaths: ['/health'] }));
      app.get('/health', (c) => {
        bindLogFields(c, { stage: 'scope' });
        return c.json({ ok: true });
      });

      await app.request('/health');

      expect(
        logSpy.mock.calls.filter((call) => String(call[0]).includes('request_complete'))
      ).toHaveLength(0);
    });
  });
});
