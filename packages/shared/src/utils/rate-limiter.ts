/**
 * KV store for `hono-rate-limiter`, with a relative `expirationTtl` since KV refuses an absolute
 * expiration under 60 seconds away. The window comes from the clock, never from KV: a stored
 * `resetTime` re-armed on every write would stop the counter ever resetting.
 * Windows align to the epoch, so a burst of up to 2x the limit can cross a boundary.
 */
import type { Store, ClientRateLimitInfo } from 'hono-rate-limiter';

export interface WorkersKVStoreOptions {
  namespace: KVNamespace;
  prefix?: string;
}

const MIN_KV_TTL_SECONDS = 60;

/** Used when `init()` was never called; mirrors the middleware's own default. */
const FALLBACK_WINDOW_MS = 60_000;

/** What actually goes into KV. `windowStart` is what makes a stale record detectable. */
interface StoredRateLimitData {
  windowStart: number;
  hits: number;
}

function isStored(value: unknown): value is StoredRateLimitData {
  const v = value as StoredRateLimitData | null;
  return typeof v?.windowStart === 'number' && typeof v?.hits === 'number';
}

export class FixedWorkersKVStore implements Store {
  private namespace: KVNamespace;
  prefix: string; // Public to match Store interface
  private windowMs: number = FALLBACK_WINDOW_MS;

  constructor(options: WorkersKVStoreOptions) {
    this.namespace = options.namespace;
    this.prefix = options.prefix ?? 'hrl:';
  }

  private prefixKey(key: string): string {
    return `${this.prefix}${key}`;
  }

  init(options: { windowMs: number }): void {
    this.windowMs = options.windowMs > 0 ? options.windowMs : FALLBACK_WINDOW_MS;
  }

  private windowStart(now: number): number {
    return Math.floor(now / this.windowMs) * this.windowMs;
  }

  private info(windowStart: number, hits: number): ClientRateLimitInfo {
    return { totalHits: hits, resetTime: new Date(windowStart + this.windowMs) };
  }

  private async readCurrent(key: string, now: number): Promise<StoredRateLimitData | undefined> {
    let raw: unknown;
    try {
      raw = await this.namespace.get(this.prefixKey(key), 'json');
    } catch (error) {
      // Fail open in both directions: `hono-rate-limiter` calls the store unguarded, so a throw
      // would become a 5xx. A dead namespace must mean no rate limit, not no service.
      console.warn('[RateLimiter] KV read failed (allowing request):', {
        key: this.prefixKey(key),
        error: error instanceof Error ? error.message : String(error),
      });
      return undefined;
    }
    if (!isStored(raw)) return undefined;
    return raw.windowStart === this.windowStart(now) ? raw : undefined;
  }

  private async write(key: string, data: StoredRateLimitData, now: number): Promise<void> {
    const msLeft = data.windowStart + this.windowMs - now;
    const ttlSeconds = Math.max(MIN_KV_TTL_SECONDS, Math.ceil(msLeft / 1000));
    try {
      await this.namespace.put(this.prefixKey(key), JSON.stringify(data), {
        expirationTtl: ttlSeconds,
      });
    } catch (error) {
      console.warn('[RateLimiter] KV write failed (continuing):', {
        key: this.prefixKey(key),
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    const now = Date.now();
    const current = await this.readCurrent(key, now);
    if (!current) return undefined;
    return this.info(current.windowStart, current.hits);
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const now = Date.now();
    const windowStart = this.windowStart(now);
    const current = await this.readCurrent(key, now);

    const next: StoredRateLimitData = {
      windowStart,
      hits: (current?.hits ?? 0) + 1,
    };

    await this.write(key, next, now);
    return this.info(next.windowStart, next.hits);
  }

  async decrement(key: string): Promise<void> {
    const now = Date.now();
    const current = await this.readCurrent(key, now);
    if (!current) return;

    await this.write(
      key,
      { windowStart: current.windowStart, hits: Math.max(0, current.hits - 1) },
      now
    );
  }

  async resetKey(key: string): Promise<void> {
    await this.namespace.delete(this.prefixKey(key));
  }
}
