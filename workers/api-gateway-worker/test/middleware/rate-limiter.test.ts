import { describe, it, expect, vi, afterEach } from 'vitest';
import { env } from 'cloudflare:workers';
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { Hono } from 'hono';
import {
  createRateLimiter,
  type RateLimiterOptions,
  type RateLimitNamespace,
} from '../../src/middleware/rate-limiter.js';

interface TestEnv {
  RATE_LIMITER: RateLimitNamespace;
}

let seq = 0;
/** A limiter no other test counts in. */
const freshName = () => `test-${++seq}`;

function appWith(options: Partial<RateLimiterOptions> = {}, bindings: TestEnv = env) {
  const app = new Hono<{ Bindings: TestEnv }>();
  const name = options.name ?? freshName();
  app.use(
    '*',
    createRateLimiter<TestEnv>((e) => e.RATE_LIMITER, { ...options, name })
  );
  app.get('/', (c) => c.json({ ok: true }));
  const call = async (ip?: string, headers: Record<string, string> = {}) =>
    app.request(
      '/',
      { headers: { ...(ip === undefined ? {} : { 'cf-connecting-ip': ip }), ...headers } },
      bindings
    );
  const counter = (key: string) =>
    env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName(`${name}:${key}`));
  return { call, counter };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createRateLimiter', () => {
  it('lets exactly the limit through when requests arrive in parallel', async () => {
    const { call } = appWith({ limit: 20 });
    const answers = await Promise.all(Array.from({ length: 50 }, () => call('1.2.3.4')));
    expect(answers.filter((r) => r.status === 200)).toHaveLength(20);
    expect(answers.filter((r) => r.status === 429)).toHaveLength(30);
  });

  it('counts each caller apart, and callers with no address together', async () => {
    const { call } = appWith({ limit: 1 });
    expect((await call('1.1.1.1')).status).toBe(200);
    expect((await call('2001:db8::1')).status).toBe(200);
    expect((await call('1.1.1.1')).status).toBe(429);
    expect((await call()).status).toBe(200);
    expect((await call()).status).toBe(429);
  });

  it('counts two limiters apart for one caller', async () => {
    const first = appWith({ limit: 1 });
    const second = appWith({ limit: 1 });
    expect((await first.call('1.2.3.4')).status).toBe(200);
    expect((await first.call('1.2.3.4')).status).toBe(429);
    expect((await second.call('1.2.3.4')).status).toBe(200);
  });

  it('keys and budgets by the request when told to', async () => {
    const { call } = appWith({
      keyGenerator: (c) => c.req.header('X-Key') ?? 'none',
      limit: (c) => (c.req.header('X-Key') === 'big' ? 2 : 1),
    });
    const as = async (key: string) => (await call('1.2.3.4', { 'X-Key': key })).status;
    expect([await as('big'), await as('big'), await as('big')]).toEqual([200, 200, 429]);
    expect([await as('small'), await as('small')]).toEqual([200, 429]);
  });

  it('reports the budget, and refuses with the given body and a Retry-After', async () => {
    const { call } = appWith({ limit: 1, message: { error: 'rate_limited' } });
    const allowed = await call('7.7.7.7');
    expect(allowed.headers.get('RateLimit-Limit')).toBe('1');
    expect(allowed.headers.get('RateLimit-Remaining')).toBe('0');
    const refused = await call('7.7.7.7');
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(Number(refused.headers.get('Retry-After'))).toBeLessThanOrEqual(60);
    expect(await refused.json()).toEqual({ error: 'rate_limited' });
  });

  it('starts again once the window ends, however many requests it refused', async () => {
    const { call } = appWith({ limit: 1, windowMs: 1000 });
    expect((await call('1.2.3.4')).status).toBe(200);
    expect((await call('1.2.3.4')).status).toBe(429);
    await vi.waitFor(async () => expect((await call('1.2.3.4')).status).toBe(200), {
      timeout: 5000,
      interval: 200,
    });
  });

  it('lets the request through, and says so, when the counter fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = {
      idFromName: () => {
        throw new Error('namespace unavailable');
      },
    } as unknown as RateLimitNamespace;
    const { call } = appWith({ limit: 1 }, { RATE_LIMITER: broken });
    expect((await call('1.2.3.4')).status).toBe(200);
    expect((await call('1.2.3.4')).status).toBe(200);
    expect(JSON.stringify(warn.mock.calls)).toContain('rate_limit_unavailable');
  });
});

describe('RateLimitCounter', () => {
  const stored = (key: ReturnType<typeof env.RATE_LIMITER.get>) =>
    runInDurableObject(key, (_, state) => [...state.storage.kv.list()]);

  it('keeps nothing once its window has ended', async () => {
    const { counter } = appWith();
    const ended = counter('ended');
    await ended.hit(1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await runDurableObjectAlarm(ended);
    expect(await stored(ended)).toEqual([]);
  });

  it('keeps a window that is still open when an alarm fires', async () => {
    const { counter } = appWith();
    const open = counter('open');
    await open.hit(60_000);
    await runDurableObjectAlarm(open);
    expect((await open.hit(60_000)).hits).toBe(2);
  });

  it('gives back one hit, never below zero, and forgets a cleared caller', async () => {
    const { counter } = appWith();
    const one = counter('one');
    await one.undo();
    await one.hit(60_000);
    await one.undo();
    await one.undo();
    expect((await one.hit(60_000)).hits).toBe(1);
    await one.clear();
    expect(await stored(one)).toEqual([]);
  });
});
