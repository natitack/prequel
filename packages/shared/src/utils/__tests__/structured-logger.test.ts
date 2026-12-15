import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  createLogger,
  StructuredLogger,
  logSafeFields,
  LOG_FIELD_MAX_CHARS,
  LOG_FIELD_MAX_KEYS,
  LOG_FIELDS_DROPPED_KEY,
  UNSAFE_LOG_FIELD,
} from '../structured-logger.js';

describe('StructuredLogger', () => {
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;
  let consoleWarnSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('createLogger', () => {
    it('should create a logger with workerId', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      expect(logger).toBeInstanceOf(StructuredLogger);
    });
  });

  describe('basic logging', () => {
    it('should log info messages as JSON', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      logger.info('test_event', 'Test message');

      expect(consoleLogSpy).toHaveBeenCalledTimes(1);
      const logEntry = JSON.parse(consoleLogSpy.mock.calls[0][0]);
      expect(logEntry.level).toBe('info');
      expect(logEntry.event).toBe('test_event');
      expect(logEntry.message).toBe('Test message');
      expect(logEntry.workerId).toBe('test-worker');
      expect(logEntry.timestamp).toBeDefined();
    });

    it('should log warn messages to console.warn', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      logger.warn('warning_event', 'Warning message');

      expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
      const logEntry = JSON.parse(consoleWarnSpy.mock.calls[0][0]);
      expect(logEntry.level).toBe('warn');
    });

    it('should log error messages to console.error', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      logger.error('error_event', 'Error message');

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.level).toBe('error');
    });

    it('should not log debug messages by default', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      logger.debug('debug_event', 'Debug message');

      expect(consoleLogSpy).not.toHaveBeenCalled();
    });

    it('should log debug messages when enabled', () => {
      const logger = createLogger({ workerId: 'test-worker', enableDebug: true });
      logger.debug('debug_event', 'Debug message');

      expect(consoleLogSpy).toHaveBeenCalledTimes(1);
      const logEntry = JSON.parse(consoleLogSpy.mock.calls[0][0]);
      expect(logEntry.level).toBe('debug');
    });
  });

  describe('withTrace', () => {
    it('should include trace context in logs', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      const tracedLogger = logger.withTrace('trace-123', 'span-456');

      tracedLogger.info('test_event', 'Test message');

      const logEntry = JSON.parse(consoleLogSpy.mock.calls[0][0]);
      expect(logEntry.traceId).toBe('trace-123');
      expect(logEntry.spanId).toBe('span-456');
    });

    it('should not modify the original logger', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      logger.withTrace('trace-123', 'span-456');

      logger.info('test_event', 'Test message');

      const logEntry = JSON.parse(consoleLogSpy.mock.calls[0][0]);
      expect(logEntry.traceId).toBeUndefined();
      expect(logEntry.spanId).toBeUndefined();
    });
  });

  describe('error logging', () => {
    it('should include error details in error logs', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      const error = new Error('Something went wrong');
      error.name = 'TestError';

      logger.error('error_event', 'An error occurred', error);

      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.metadata.errorName).toBe('TestError');
      expect(logEntry.metadata.errorMessage).toBe('Something went wrong');
      expect(logEntry.metadata.errorStack).toBeDefined();
    });

    it('should limit stack trace to 5 lines', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      const error = new Error('Test error');

      logger.error('error_event', 'An error occurred', error);

      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      const stackLines = logEntry.metadata.errorStack.split('\n');
      expect(stackLines.length).toBeLessThanOrEqual(5);
    });
  });

  describe('request logging', () => {
    it('should log request start with method and path', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      logger.requestStart('GET', '/api/test');

      const logEntry = JSON.parse(consoleLogSpy.mock.calls[0][0]);
      expect(logEntry.event).toBe('request_start');
      expect(logEntry.method).toBe('GET');
      expect(logEntry.path).toBe('/api/test');
      expect(logEntry.message).toBe('GET /api/test');
    });

    it('should log request complete with status and duration', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      logger.requestComplete('GET', '/api/test', 200, 150);

      const logEntry = JSON.parse(consoleLogSpy.mock.calls[0][0]);
      expect(logEntry.event).toBe('request_complete');
      expect(logEntry.statusCode).toBe(200);
      expect(logEntry.durationMs).toBe(150);
      expect(logEntry.message).toBe('GET /api/test -> 200');
    });
  });

  describe('service call logging', () => {
    it('should log service call start', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      logger.serviceCallStart('geocoding-worker', 'GET', '/geocode');

      const logEntry = JSON.parse(consoleLogSpy.mock.calls[0][0]);
      expect(logEntry.event).toBe('service_call_start');
      expect(logEntry.metadata.targetWorker).toBe('geocoding-worker');
      expect(logEntry.metadata.method).toBe('GET');
      expect(logEntry.metadata.path).toBe('/geocode');
    });

    it('should log service call complete', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      logger.serviceCallComplete('geocoding-worker', 200, 50);

      const logEntry = JSON.parse(consoleLogSpy.mock.calls[0][0]);
      expect(logEntry.event).toBe('service_call_complete');
      expect(logEntry.statusCode).toBe(200);
      expect(logEntry.durationMs).toBe(50);
      expect(logEntry.metadata.targetWorker).toBe('geocoding-worker');
    });

    it('should log service call error', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      const error = new Error('Connection timeout');

      logger.serviceCallError('geocoding-worker', error, 5000);

      const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
      expect(logEntry.event).toBe('service_call_error');
      expect(logEntry.metadata.targetWorker).toBe('geocoding-worker');
      expect(logEntry.metadata.errorMessage).toBe('Connection timeout');
      expect(logEntry.durationMs).toBe(5000);
    });
  });

  describe('metadata handling', () => {
    it('should include additional metadata', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      logger.info('test_event', 'Test message', { key: 'value', count: 42 });

      const logEntry = JSON.parse(consoleLogSpy.mock.calls[0][0]);
      expect(logEntry.metadata).toEqual({ key: 'value', count: 42 });
    });

    it('should remove undefined values from log output', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      logger.info('test_event', 'Test message');

      const logEntry = JSON.parse(consoleLogSpy.mock.calls[0][0]);
      // traceId should not be present (not just undefined)
      expect('traceId' in logEntry).toBe(false);
    });
  });
  // Bound fields reach the log through shared middleware, so these assertions check each value.
  describe('logSafeFields — the content rule, enforced rather than documented', () => {
    it('passes through the shapes an identifier is made of', () => {
      expect(
        logSafeFields({
          stage: 'scope-audit',
          session: 'sess-32795403935-scope',
          model: 'deepseek/deepseek-v4-flash-0731',
          template: '/api/v1/users/:id',
          count: 0,
          escaped: true,
          absent: null,
        })
      ).toEqual({
        stage: 'scope-audit',
        session: 'sess-32795403935-scope',
        model: 'deepseek/deepseek-v4-flash-0731',
        template: '/api/v1/users/:id',
        count: 0,
        escaped: true,
        absent: null,
      });
    });

    // A prompt fragment has prose shape: spaces, punctuation, a clause. The bound refuses it,
    // and each refusal below is one way a caller could smuggle one in.
    it.each([
      ['a sentence', 'summarise the following patient record'],
      ['an email address', 'alice@example.com'],
      ['a quoted fragment', 'he said "hello"'],
      ['a newline', 'line one\nline two'],
      ['a tab', 'a\tb'],
      ['non-ascii', 'café'],
      ['an over-long token', 'a'.repeat(LOG_FIELD_MAX_CHARS + 1)],
      ['the empty string', ''],
    ])('refuses %s', (_name, value) => {
      expect(logSafeFields({ field: value })).toEqual({ field: UNSAFE_LOG_FIELD });
    });

    it('refuses a non-finite number rather than letting it serialise to null', () => {
      // `null` reads as a measured absence rather than a broken measurement.
      expect(logSafeFields({ a: Number.NaN, b: Number.POSITIVE_INFINITY })).toEqual({
        a: UNSAFE_LOG_FIELD,
        b: UNSAFE_LOG_FIELD,
      });
    });

    it('refuses a value that is not a scalar at all', () => {
      const fields = { nested: { prompt: 'secret' } } as unknown as Parameters<
        typeof logSafeFields
      >[0];
      expect(logSafeFields(fields)).toEqual({ nested: UNSAFE_LOG_FIELD });
    });

    it('drops an unsafe KEY, because a name has nowhere to put a sentinel', () => {
      const fields = { 'the user asked': 1, ok: 2 } as unknown as Parameters<
        typeof logSafeFields
      >[0];
      expect(logSafeFields(fields)).toEqual({ ok: 2, [LOG_FIELDS_DROPPED_KEY]: 1 });
    });

    it('caps the number of fields, and says how many it dropped', () => {
      const many: Record<string, number> = {};
      for (let i = 0; i < LOG_FIELD_MAX_KEYS + 5; i += 1) many[`k${i}`] = i;
      const safe = logSafeFields(many);
      expect(Object.keys(safe)).toHaveLength(LOG_FIELD_MAX_KEYS + 1);
      expect(safe[LOG_FIELDS_DROPPED_KEY]).toBe(5);
    });

    it('treats no fields and undefined alike, and adds no drop count', () => {
      expect(logSafeFields(undefined)).toEqual({});
      expect(logSafeFields({})).toEqual({});
    });
  });

  describe('request_complete carries what a route bound', () => {
    it('puts bound fields under metadata, where they cannot shadow the envelope', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      logger.requestComplete('POST', '/api/v1/notes/import', 400, 94, {
        stage: 'import-validate',
        session: 'sess-32775714842-import-validate',
      });

      const entry = JSON.parse(consoleLogSpy.mock.calls[0][0]);
      expect(entry.event).toBe('request_complete');
      // The envelope keeps `statusCode` at the top level, where a log reader looks for it.
      expect(entry.statusCode).toBe(400);
      expect(entry.durationMs).toBe(94);
      expect(entry.metadata).toEqual({
        stage: 'import-validate',
        session: 'sess-32775714842-import-validate',
      });
    });

    it('omits metadata entirely when nothing was bound', () => {
      const logger = createLogger({ workerId: 'test-worker' });
      logger.requestComplete('GET', '/api/test', 200, 150);
      const entry = JSON.parse(consoleLogSpy.mock.calls[0][0]);
      // Absent, not `{}`: an empty object would claim no stage was bound.
      expect('metadata' in entry).toBe(false);
    });

    it('cannot be made to write a prompt fragment, however it is handed one', () => {
      // Each path is a way a caller could smuggle a fragment in: as value, interpolated, or key.
      const SECRET = 'the patient reported chest pain at 0400';
      const logger = createLogger({ workerId: 'test-worker' });
      logger.requestComplete('POST', '/ai', 200, 1, {
        direct: SECRET,
        interpolated: `stage:${SECRET}`,
        [SECRET]: 'as-a-key',
      });

      const line = consoleLogSpy.mock.calls[0][0];
      expect(line).not.toContain('chest pain');
      expect(line).not.toContain(SECRET);
      const entry = JSON.parse(line);
      expect(entry.metadata.direct).toBe(UNSAFE_LOG_FIELD);
      expect(entry.metadata.interpolated).toBe(UNSAFE_LOG_FIELD);
      expect(entry.metadata[LOG_FIELDS_DROPPED_KEY]).toBe(1);
    });

    // The bound is a shape check, so an identifier-shaped secret (a UUID, a token) passes.
    // The test asserts that, so narrowing the pattern is a visible change to the contract.
    it('does not, and cannot, catch a secret already shaped like an identifier', () => {
      const TOKEN = 'sk-live-9f3a2b1c4d5e6f70';
      const logger = createLogger({ workerId: 'test-worker' });
      logger.requestComplete('POST', '/ai', 200, 1, { session: TOKEN });

      expect(JSON.parse(consoleLogSpy.mock.calls[0][0]).metadata.session).toBe(TOKEN);
    });
  });
});
