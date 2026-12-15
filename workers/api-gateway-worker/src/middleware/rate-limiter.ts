import type { Context, MiddlewareHandler } from 'hono';
import { rateLimiter } from 'hono-rate-limiter';
import { FixedWorkersKVStore } from '@workers/shared';

export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const DEFAULT_RATE_LIMIT = 50;

export interface RateLimiterOptions {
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

/** Rate-limit middleware for the KV namespace that `env` yields. */
export function createRateLimiter<E extends object>(
  getKv: (env: E) => KVNamespace,
  options?: RateLimiterOptions
): MiddlewareHandler<{ Bindings: E }> {
  const {
    windowMs = DEFAULT_RATE_LIMIT_WINDOW_MS,
    limit = DEFAULT_RATE_LIMIT,
    keyGenerator = defaultKeyGenerator,
    standardHeaders = 'draft-6',
    message,
  } = options ?? {};

  // One limiter per KV namespace, reused per isolate; all rate-limit state lives in KV.
  const byNamespace = new WeakMap<KVNamespace, MiddlewareHandler<{ Bindings: E }>>();

  return async (c, next) => {
    const kv = getKv(c.env);
    let limiter = byNamespace.get(kv);
    if (!limiter) {
      limiter = rateLimiter<{ Bindings: E }>({
        windowMs,
        limit,
        standardHeaders,
        keyGenerator,
        ...(message === undefined ? {} : { message }),
        store: new FixedWorkersKVStore({ namespace: kv }),
      });
      byNamespace.set(kv, limiter);
    }

    return limiter(c, next);
  };
}
