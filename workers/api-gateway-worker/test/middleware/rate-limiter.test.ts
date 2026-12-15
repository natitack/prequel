import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import {
  createRateLimiter,
  defaultKeyGenerator,
  DEFAULT_RATE_LIMIT_WINDOW_MS,
  DEFAULT_RATE_LIMIT,
} from '../../src/middleware/rate-limiter.js';
import { FixedWorkersKVStore } from '@workers/shared';

/** Mock KV that honours `expirationTtl`: the window bug only shows once keys expire. */
function createMockKV(): KVNamespace {
  const store = new Map<string, { value: string; expiresAt: number }>();
  const live = (key: string): string | null => {
    const item = store.get(key);
    if (!item) return null;
    if (Date.now() >= item.expiresAt) {
      store.delete(key);
      return null;
    }
    return item.value;
  };
  return {
    get: vi.fn(async (key: string, type?: string) => {
      const value = live(key);
      if (value === null) return null;
      return type === 'json' ? JSON.parse(value) : value;
    }),
    put: vi.fn(async (key: string, value: string, options?: { expirationTtl?: number }) => {
      const ttl = options?.expirationTtl ?? 60;
      store.set(key, { value, expiresAt: Date.now() + ttl * 1000 });
    }),
    delete: vi.fn(async (key: string) => {
      store.delete(key);
    }),
    list: vi.fn(),
    getWithMetadata: vi.fn(),
  } as unknown as KVNamespace;
}

function createMockContext(headers: Record<string, string> = {}): any {
  return {
    req: {
      header: (name: string) => headers[name],
    },
  };
}

describe('Rate Limiter Middleware', () => {
  let mockKV: KVNamespace;

  beforeEach(() => {
    vi.clearAllMocks();
    mockKV = createMockKV();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Constants', () => {
    it('should export correct default rate limit window (60 seconds)', () => {
      expect(DEFAULT_RATE_LIMIT_WINDOW_MS).toBe(60 * 1000);
    });

    it('should export correct default rate limit (50 requests)', () => {
      expect(DEFAULT_RATE_LIMIT).toBe(50);
    });
  });

  describe('defaultKeyGenerator', () => {
    it('should return cf-connecting-ip header when present', () => {
      const ctx = createMockContext({ 'cf-connecting-ip': '192.168.1.100' });
      const result = defaultKeyGenerator(ctx);
      expect(result).toBe('192.168.1.100');
    });

    it('should return "anonymous" when cf-connecting-ip is missing', () => {
      const ctx = createMockContext({});
      const result = defaultKeyGenerator(ctx);
      expect(result).toBe('anonymous');
    });

    it('should handle IPv6 addresses', () => {
      const ctx = createMockContext({ 'cf-connecting-ip': '2001:0db8:85a3::8a2e:0370:7334' });
      const result = defaultKeyGenerator(ctx);
      expect(result).toBe('2001:0db8:85a3::8a2e:0370:7334');
    });
  });

  describe('FixedWorkersKVStore', () => {
    it('should initialize with default prefix', () => {
      const store = new FixedWorkersKVStore({ namespace: mockKV });
      expect(store.prefix).toBe('hrl:');
    });

    it('should use custom prefix when provided', () => {
      const store = new FixedWorkersKVStore({ namespace: mockKV, prefix: 'custom:' });
      expect(store.prefix).toBe('custom:');
    });

    it('should return undefined for non-existent key', async () => {
      const store = new FixedWorkersKVStore({ namespace: mockKV });
      store.init({ windowMs: 60000 });

      const result = await store.get('nonexistent');
      expect(result).toBeUndefined();
    });

    it('should increment and store rate limit info', async () => {
      const store = new FixedWorkersKVStore({ namespace: mockKV });
      store.init({ windowMs: 60000 });

      const result = await store.increment('test-key');

      expect(result.totalHits).toBe(1);
      expect(result.resetTime).toBeInstanceOf(Date);
      expect(mockKV.put).toHaveBeenCalledWith(
        'hrl:test-key',
        expect.any(String),
        expect.objectContaining({ expirationTtl: expect.any(Number) })
      );
    });

    it('should increment existing rate limit info', async () => {
      const store = new FixedWorkersKVStore({ namespace: mockKV });
      store.init({ windowMs: 60000 });

      const first = await store.increment('test-key');
      expect(first.totalHits).toBe(1);
      const result = await store.increment('test-key');

      expect(result.totalHits).toBe(2);
      expect(result.resetTime).toBeInstanceOf(Date);
    });

    it('should decrement rate limit info', async () => {
      const store = new FixedWorkersKVStore({ namespace: mockKV });
      store.init({ windowMs: 60000 });

      await store.increment('test-key');
      await store.increment('test-key');

      await store.decrement('test-key');

      const result = await store.get('test-key');
      expect(result?.totalHits).toBe(1);
      expect(result?.resetTime).toBeInstanceOf(Date);
    });

    it('should reset key by deleting from KV', async () => {
      const store = new FixedWorkersKVStore({ namespace: mockKV });
      store.init({ windowMs: 60000 });

      await store.increment('test-key');
      await store.resetKey('test-key');

      expect(mockKV.delete).toHaveBeenCalledWith('hrl:test-key');
      const result = await store.get('test-key');
      expect(result).toBeUndefined();
    });

    it('should use minimum TTL of 60 seconds', async () => {
      const store = new FixedWorkersKVStore({ namespace: mockKV });
      store.init({ windowMs: 1000 });

      await store.increment('test-key');

      // The TTL floor is 60s whatever the window.
      const putCall = (mockKV.put as any).mock.calls[0];
      expect(putCall[2].expirationTtl).toBeGreaterThanOrEqual(60);
    });
  });

  /**
   * The window comes from the current time, never from a stored `resetTime`: KV's 60s minimum TTL
   * re-arms a stale key on every write, so the counter would grow forever and never reset.
   */
  describe('FixedWorkersKVStore window expiry', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    // Sub-TTL steps on purpose: a jump past the 60s floor expires the key and hides the bug.
    it('starts a fresh window even when traffic keeps the KV key alive', async () => {
      const store = new FixedWorkersKVStore({ namespace: mockKV });
      store.init({ windowMs: 60_000 });

      expect((await store.increment('k')).totalHits).toBe(1); // t=0
      vi.advanceTimersByTime(30_000);
      expect((await store.increment('k')).totalHits).toBe(2); // t=30s, re-arms TTL to t=90s
      vi.advanceTimersByTime(31_000); // t=61s: window elapsed, key still alive

      expect((await store.increment('k')).totalHits).toBe(1);
    });

    it('moves resetTime forward into the future for the new window', async () => {
      const store = new FixedWorkersKVStore({ namespace: mockKV });
      store.init({ windowMs: 60_000 });

      await store.increment('k');
      vi.advanceTimersByTime(30_000);
      await store.increment('k');
      vi.advanceTimersByTime(31_000);
      const after = await store.increment('k');

      expect(after.resetTime!.getTime()).toBeGreaterThan(Date.now());
    });

    it('does not lock out a caller who stays under the limit across windows', async () => {
      // 2/min: a caller making one request every 30s must never be refused.
      const app = new Hono<{ Bindings: { RATE_LIMIT_KV: KVNamespace } }>();
      app.use(
        '/api/*',
        createRateLimiter<{ RATE_LIMIT_KV: KVNamespace }>((env) => env.RATE_LIMIT_KV, {
          limit: 2,
          windowMs: 60_000,
        })
      );
      app.get('/api/test', (c) => c.json({ ok: true }));

      const env = { RATE_LIMIT_KV: mockKV };
      const call = () =>
        app.request('/api/test', { headers: { 'cf-connecting-ip': '1.2.3.4' } }, env);

      const statuses: number[] = [];
      for (let i = 0; i < 6; i++) {
        statuses.push((await call()).status);
        vi.advanceTimersByTime(30_000);
      }

      expect(statuses).toEqual([200, 200, 200, 200, 200, 200]);
    });

    it('still refuses a genuine burst inside one window', async () => {
      const app = new Hono<{ Bindings: { RATE_LIMIT_KV: KVNamespace } }>();
      app.use(
        '/api/*',
        createRateLimiter<{ RATE_LIMIT_KV: KVNamespace }>((env) => env.RATE_LIMIT_KV, {
          limit: 2,
          windowMs: 60_000,
        })
      );
      app.get('/api/test', (c) => c.json({ ok: true }));

      const env = { RATE_LIMIT_KV: mockKV };
      const call = () =>
        app.request('/api/test', { headers: { 'cf-connecting-ip': '9.9.9.9' } }, env);

      expect((await call()).status).toBe(200);
      expect((await call()).status).toBe(200);
      expect((await call()).status).toBe(429);
    });
  });

  describe('FixedWorkersKVStore KV failure handling', () => {
    it('fails OPEN when the KV read throws, rather than 500ing the request', async () => {
      // A read failure must degrade to no rate limiting, not to a 5xx from app.onError.
      const throwingKV = {
        get: vi.fn(async () => {
          throw new Error('KV unavailable');
        }),
        put: vi.fn(async () => undefined),
        delete: vi.fn(async () => undefined),
        list: vi.fn(),
        getWithMetadata: vi.fn(),
      } as unknown as KVNamespace;

      const app = new Hono<{ Bindings: { RATE_LIMIT_KV: KVNamespace } }>();
      app.use(
        '/api/*',
        createRateLimiter<{ RATE_LIMIT_KV: KVNamespace }>((env) => env.RATE_LIMIT_KV, { limit: 2 })
      );
      app.get('/api/test', (c) => c.json({ ok: true }));

      const res = await app.request(
        '/api/test',
        { headers: { 'cf-connecting-ip': '1.2.3.4' } },
        { RATE_LIMIT_KV: throwingKV }
      );

      expect(res.status).toBe(200);
    });
  });

  describe('createRateLimiter', () => {
    interface TestEnv {
      RATE_LIMIT_KV: KVNamespace;
    }

    it('should create middleware with default options', async () => {
      const app = new Hono<{ Bindings: TestEnv }>();
      app.use(
        '/api/*',
        createRateLimiter<TestEnv>((env) => env.RATE_LIMIT_KV)
      );
      app.get('/api/test', (c) => c.json({ success: true }));

      const env: TestEnv = { RATE_LIMIT_KV: mockKV };
      const res = await app.request(
        '/api/test',
        { headers: { 'cf-connecting-ip': '1.2.3.4' } },
        env
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toEqual({ success: true });
    });

    it('should respect custom rate limit options', async () => {
      const app = new Hono<{ Bindings: TestEnv }>();
      app.use(
        '/api/*',
        createRateLimiter<TestEnv>((env) => env.RATE_LIMIT_KV, {
          limit: 2,
          windowMs: 60000,
        })
      );
      app.get('/api/test', (c) => c.json({ success: true }));

      const env: TestEnv = { RATE_LIMIT_KV: mockKV };

      const res1 = await app.request(
        '/api/test',
        { headers: { 'cf-connecting-ip': '1.2.3.4' } },
        env
      );
      expect(res1.status).toBe(200);
      await app.request('/api/test', { headers: { 'cf-connecting-ip': '1.2.3.4' } }, env);
      const res = await app.request(
        '/api/test',
        { headers: { 'cf-connecting-ip': '1.2.3.4' } },
        env
      );

      expect(res.status).toBe(429);
    });

    it('should use custom key generator', async () => {
      const customKeyGenerator = vi.fn((c) => c.req.header('X-Custom-Key') ?? 'unknown');

      const app = new Hono<{ Bindings: TestEnv }>();
      app.use(
        '/api/*',
        createRateLimiter<TestEnv>((env) => env.RATE_LIMIT_KV, {
          keyGenerator: customKeyGenerator,
          limit: 1,
        })
      );
      app.get('/api/test', (c) => c.json({ success: true }));

      const env: TestEnv = { RATE_LIMIT_KV: mockKV };

      await app.request('/api/test', { headers: { 'X-Custom-Key': 'user-123' } }, env);

      expect(customKeyGenerator).toHaveBeenCalled();
    });

    it('should include rate limit headers in response', async () => {
      const app = new Hono<{ Bindings: TestEnv }>();
      app.use(
        '/api/*',
        createRateLimiter<TestEnv>((env) => env.RATE_LIMIT_KV, {
          limit: 10,
          standardHeaders: 'draft-6',
        })
      );
      app.get('/api/test', (c) => c.json({ success: true }));

      const env: TestEnv = { RATE_LIMIT_KV: mockKV };
      const res = await app.request(
        '/api/test',
        { headers: { 'cf-connecting-ip': '5.6.7.8' } },
        env
      );

      // draft-6 headers
      expect(res.headers.get('RateLimit-Limit')).toBe('10');
      expect(res.headers.get('RateLimit-Remaining')).toBeDefined();
    });

    it('answers a refusal with the given JSON body and a Retry-After', async () => {
      const app = new Hono<{ Bindings: TestEnv }>();
      app.use(
        '/api/*',
        createRateLimiter<TestEnv>((env) => env.RATE_LIMIT_KV, {
          limit: 1,
          message: { error: 'rate_limited', message: 'slow down' },
        })
      );
      app.get('/api/test', (c) => c.json({ success: true }));

      const env: TestEnv = { RATE_LIMIT_KV: mockKV };
      const call = () =>
        app.request('/api/test', { headers: { 'cf-connecting-ip': '7.7.7.7' } }, env);
      await call();
      const res = await call();

      expect(res.status).toBe(429);
      expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0);
      expect(await res.json()).toEqual({ error: 'rate_limited', message: 'slow down' });
    });
  });
});
