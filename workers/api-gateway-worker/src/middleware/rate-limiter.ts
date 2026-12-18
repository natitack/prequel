import type { Context, MiddlewareHandler } from 'hono';
import { rateLimiter, type ClientRateLimitInfo, type Store } from 'hono-rate-limiter';
import { logger } from '../logger.js';
import type { RateLimitCounter } from '../rate-limit-counter.js';

export type RateLimitNamespace = DurableObjectNamespace<RateLimitCounter>;

export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const DEFAULT_RATE_LIMIT = 50;

export interface RateLimiterOptions {
  /** Keeps this limiter's counts apart from every other's: two with one name share a budget. */
  name: string;
  windowMs?: number;
  /**
   * A function is resolved per request, so one mount can budget callers differently.
   * Two `app.use()` calls would instead let their order decide which limit applied.
   */
  limit?: number | ((c: Context) => number | Promise<number>);
  keyGenerator?: (c: Context) => string;
  standardHeaders?: 'draft-6' | 'draft-7' | false;
  message?: string | Record<string, unknown>;
}

/** Keys by the `cf-connecting-ip` header. */
export function defaultKeyGenerator(c: Context): string {
  return c.req.header('cf-connecting-ip') ?? 'anonymous';
}

/** Fails open: with no counter to ask, a request is let through rather than answered with a 5xx. */
class CounterStore implements Store {
  constructor(
    private readonly namespace: RateLimitNamespace,
    private readonly name: string,
    private readonly windowMs: number
  ) {}

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const counted = await this.ask('hit', (counter) => counter.hit(this.windowMs), key);
    return counted
      ? { totalHits: counted.hits, resetTime: new Date(counted.resetAt) }
      : { totalHits: 0, resetTime: new Date(Date.now() + this.windowMs) };
  }

  async decrement(key: string): Promise<void> {
    await this.ask('undo', (counter) => counter.undo(), key);
  }

  async resetKey(key: string): Promise<void> {
    await this.ask('clear', (counter) => counter.clear(), key);
  }

  private async ask<T>(
    operation: string,
    call: (counter: DurableObjectStub<RateLimitCounter>) => Promise<T>,
    key: string
  ): Promise<T | undefined> {
    try {
      const id = this.namespace.idFromName(`${this.name}:${key}`);
      return await call(this.namespace.get(id));
    } catch (error) {
      logger.warn('rate_limit_unavailable', 'The rate-limit counter failed; request allowed', {
        limiter: this.name,
        operation,
        error: error instanceof Error ? error.message : String(error),
      });
      return undefined;
    }
  }
}

/** Rate-limit middleware counting in the Durable Object namespace that `env` yields. */
export function createRateLimiter<E extends object>(
  getNamespace: (env: E) => RateLimitNamespace,
  options: RateLimiterOptions
): MiddlewareHandler<{ Bindings: E }> {
  const {
    name,
    windowMs = DEFAULT_RATE_LIMIT_WINDOW_MS,
    limit = DEFAULT_RATE_LIMIT,
    keyGenerator = defaultKeyGenerator,
    standardHeaders = 'draft-6',
    message,
  } = options;

  // One limiter per namespace, reused per isolate; every count lives in a Durable Object.
  const byNamespace = new WeakMap<RateLimitNamespace, MiddlewareHandler<{ Bindings: E }>>();

  return async (c, next) => {
    const namespace = getNamespace(c.env);
    let limiter = byNamespace.get(namespace);
    if (!limiter) {
      limiter = rateLimiter<{ Bindings: E }>({
        windowMs,
        limit,
        standardHeaders,
        keyGenerator,
        ...(message === undefined ? {} : { message }),
        store: new CounterStore(namespace, name, windowMs),
      });
      byNamespace.set(namespace, limiter);
    }

    return limiter(c, next);
  };
}
