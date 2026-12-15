import { describe, it, expect } from 'vitest';
import {
  generateTraceId,
  generateSpanId,
  extractTraceContext,
  addTraceHeaders,
  createTraceHeaders,
  formatTraceForLog,
  TRACE_ID_HEADER,
  SPAN_ID_HEADER,
  PARENT_SPAN_ID_HEADER,
} from '../tracing.js';

describe('tracing utilities', () => {
  describe('generateTraceId', () => {
    it('should generate a valid UUID v4', () => {
      const traceId = generateTraceId();
      // UUID v4 format: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      expect(traceId).toMatch(uuidRegex);
    });

    it('should generate unique IDs on each call', () => {
      const ids = new Set<string>();
      for (let i = 0; i < 100; i++) {
        ids.add(generateTraceId());
      }
      expect(ids.size).toBe(100);
    });
  });

  describe('generateSpanId', () => {
    it('should generate a 16-character hex string', () => {
      const spanId = generateSpanId();
      expect(spanId).toHaveLength(16);
      expect(spanId).toMatch(/^[0-9a-f]{16}$/);
    });

    it('should generate unique IDs on each call', () => {
      const ids = new Set<string>();
      for (let i = 0; i < 100; i++) {
        ids.add(generateSpanId());
      }
      expect(ids.size).toBe(100);
    });
  });

  describe('extractTraceContext', () => {
    it('should extract existing trace context from headers', () => {
      const traceId = '550e8400-e29b-41d4-a716-446655440000';
      const spanId = 'a1b2c3d4e5f67890';
      const request = new Request('https://example.com', {
        headers: {
          [TRACE_ID_HEADER]: traceId,
          [SPAN_ID_HEADER]: spanId,
        },
      });

      const context = extractTraceContext(request);

      expect(context.traceId).toBe(traceId);
      expect(context.parentSpanId).toBe(spanId);
      // Should generate new span ID for this worker
      expect(context.spanId).toHaveLength(16);
      expect(context.spanId).not.toBe(spanId);
    });

    it('should generate new trace ID when not present', () => {
      const request = new Request('https://example.com');
      const context = extractTraceContext(request);

      expect(context.traceId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
      expect(context.spanId).toHaveLength(16);
      expect(context.parentSpanId).toBeUndefined();
    });

    it('should not have parentSpanId when X-Span-Id is not present', () => {
      const traceId = '550e8400-e29b-41d4-a716-446655440000';
      const request = new Request('https://example.com', {
        headers: {
          [TRACE_ID_HEADER]: traceId,
        },
      });

      const context = extractTraceContext(request);

      expect(context.traceId).toBe(traceId);
      expect(context.parentSpanId).toBeUndefined();
    });
  });

  describe('addTraceHeaders', () => {
    it('should add trace headers to existing Headers object', () => {
      const headers = new Headers();
      const context = {
        traceId: '550e8400-e29b-41d4-a716-446655440000',
        spanId: 'a1b2c3d4e5f67890',
      };

      addTraceHeaders(headers, context);

      expect(headers.get(TRACE_ID_HEADER)).toBe(context.traceId);
      expect(headers.get(SPAN_ID_HEADER)).toBe(context.spanId);
      expect(headers.get(PARENT_SPAN_ID_HEADER)).toBeNull();
    });

    it('should add parent span ID when present', () => {
      const headers = new Headers();
      const context = {
        traceId: '550e8400-e29b-41d4-a716-446655440000',
        spanId: 'a1b2c3d4e5f67890',
        parentSpanId: '0987654321fedcba',
      };

      addTraceHeaders(headers, context);

      expect(headers.get(PARENT_SPAN_ID_HEADER)).toBe(context.parentSpanId);
    });
  });

  describe('createTraceHeaders', () => {
    it('should create new Headers object with trace context', () => {
      const context = {
        traceId: '550e8400-e29b-41d4-a716-446655440000',
        spanId: 'a1b2c3d4e5f67890',
      };

      const headers = createTraceHeaders(context);

      expect(headers.get(TRACE_ID_HEADER)).toBe(context.traceId);
      expect(headers.get(SPAN_ID_HEADER)).toBe(context.spanId);
    });
  });

  describe('formatTraceForLog', () => {
    it('should return traceId and spanId only', () => {
      const context = {
        traceId: '550e8400-e29b-41d4-a716-446655440000',
        spanId: 'a1b2c3d4e5f67890',
        parentSpanId: '0987654321fedcba',
      };

      const formatted = formatTraceForLog(context);

      expect(formatted).toEqual({
        traceId: context.traceId,
        spanId: context.spanId,
      });
      expect(formatted).not.toHaveProperty('parentSpanId');
    });
  });

  describe('header constants', () => {
    it('should have correct header names', () => {
      expect(TRACE_ID_HEADER).toBe('X-Trace-Id');
      expect(SPAN_ID_HEADER).toBe('X-Span-Id');
      expect(PARENT_SPAN_ID_HEADER).toBe('X-Parent-Span-Id');
    });
  });
});
