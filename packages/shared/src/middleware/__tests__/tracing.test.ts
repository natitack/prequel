/**
 * Tracing Middleware Tests
 *
 * Tests for the tracing middleware and its helper functions
 * (getTraceContext, getTraceId).
 */

import { describe, it, expect } from 'vitest';
import { Hono } from 'hono';
import { tracingMiddleware, getTraceContext, getTraceId } from '../tracing.js';
import type { TracingVariables } from '../tracing.js';
import { TRACE_ID_HEADER } from '../../utils/tracing.js';

describe('tracing middleware', () => {
  describe('getTraceContext', () => {
    it('should return trace context when middleware is applied', async () => {
      const app = new Hono<{ Variables: TracingVariables }>();
      app.use('*', tracingMiddleware());

      let captured: ReturnType<typeof getTraceContext> | undefined;
      app.get('/test', (c) => {
        // Cast: `getTraceContext` takes `Partial<TracingVariables>`, and Hono's `Context` is
        // invariant in its Variables; erased at runtime.
        captured = getTraceContext(c as Parameters<typeof getTraceContext>[0]);
        return c.json({ ok: true });
      });

      await app.request('/test');
      expect(captured).toBeDefined();
      expect(captured!.traceId).toBeDefined();
      expect(captured!.spanId).toBeDefined();
    });

    it('should return undefined when middleware is not applied', async () => {
      const app = new Hono<{ Variables: Partial<TracingVariables> }>();

      let captured: ReturnType<typeof getTraceContext> | undefined = {
        traceId: 'placeholder',
        spanId: 'x',
        isOrigin: true,
      } as ReturnType<typeof getTraceContext>;
      app.get('/test', (c) => {
        captured = getTraceContext(c as any);
        return c.json({ ok: true });
      });

      await app.request('/test');
      expect(captured).toBeUndefined();
    });
  });

  describe('getTraceId', () => {
    it('should return trace ID when middleware is applied', async () => {
      const app = new Hono<{ Variables: TracingVariables }>();
      app.use('*', tracingMiddleware());

      let traceId: string | undefined;
      app.get('/test', (c) => {
        traceId = getTraceId(c as Parameters<typeof getTraceId>[0]);
        return c.json({ ok: true });
      });

      await app.request('/test');
      expect(traceId).toBeDefined();
      expect(traceId).not.toBe('unknown');
    });

    it('should return "unknown" when middleware is not applied', async () => {
      const app = new Hono<{ Variables: Partial<TracingVariables> }>();

      let traceId: string | undefined;
      app.get('/test', (c) => {
        traceId = getTraceId(c as any);
        return c.json({ ok: true });
      });

      await app.request('/test');
      expect(traceId).toBe('unknown');
    });
  });

  describe('tracingMiddleware', () => {
    it('should add trace ID to response headers', async () => {
      const app = new Hono<{ Variables: TracingVariables }>();
      app.use('*', tracingMiddleware());
      app.get('/test', (c) => c.json({ ok: true }));

      const res = await app.request('/test');
      expect(res.headers.get(TRACE_ID_HEADER)).toBeDefined();
    });

    it('should propagate incoming trace ID from request headers', async () => {
      const app = new Hono<{ Variables: TracingVariables }>();
      app.use('*', tracingMiddleware());
      app.get('/test', (c) => {
        const ctx = getTraceContext(c as Parameters<typeof getTraceContext>[0]);
        return c.json({ traceId: ctx?.traceId });
      });

      const existingTraceId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
      const res = await app.request('/test', {
        headers: { [TRACE_ID_HEADER]: existingTraceId },
      });

      const data = await res.json<{ traceId?: string }>();
      expect(data.traceId).toBe(existingTraceId);
    });
  });
});
