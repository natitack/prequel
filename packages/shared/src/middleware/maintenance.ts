/**
 * Maintenance kill-switch: a KV-flipped gate that answers public traffic, fail-open on KV errors.
 */

import type { Context, MiddlewareHandler } from 'hono';

export const MAINTENANCE_FLAG_KEY = 'maintenance:enabled';

/**
 * Stamped on every maintenance response; `scripts/ci/health-check.sh` reads it, so keep the name.
 */
export const MAINTENANCE_HEADER = 'X-Maintenance';

const DEFAULT_CACHE_TTL_MS = 10_000;

export interface MaintenanceEnv {
  ENVIRONMENT?: string;
}

export interface MaintenanceOptions<E extends MaintenanceEnv> {
  /** Returns `undefined` for a missing binding, which makes the gate fail open. */
  getKv: (env: E) => KVNamespace | undefined;
  respond: (c: Context<{ Bindings: E }>) => Response | Promise<Response>;
  allowExactPaths?: readonly string[];
  /** Prefixes match whole path segments only: a published third-party API subtree stays up. */
  allowPrefixes?: readonly string[];
  kvKey?: string;
  /** One kill-switch per surface: flipping one product must not take another down. */
  kvKeyFor?: (c: Context<{ Bindings: E }>) => string;
  cacheTtlMs?: number;
}

function parseFlag(raw: string | null): boolean {
  const v = (raw ?? '').trim().toLowerCase();
  return v === 'true' || v === '1';
}

export function maintenanceGate<E extends MaintenanceEnv>(
  opts: MaintenanceOptions<E>
): MiddlewareHandler<{ Bindings: E }> {
  const defaultKey = opts.kvKey ?? MAINTENANCE_FLAG_KEY;
  const ttlMs = opts.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
  const allow = new Set(opts.allowExactPaths ?? []);
  const allowPrefixes = opts.allowPrefixes ?? [];

  const isAllowed = (path: string): boolean =>
    allow.has(path) ||
    allowPrefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

  const cache = new Map<string, { value: boolean; expiresAt: number }>();

  async function isEnabled(env: E, kvKey: string): Promise<boolean> {
    const now = Date.now();
    const cached = cache.get(kvKey);
    if (cached && now < cached.expiresAt) return cached.value;

    let value = false;
    try {
      const kv = opts.getKv(env);
      if (kv) {
        value = parseFlag(await kv.get(kvKey));
      }
    } catch {
      value = false;
    }
    cache.set(kvKey, { value, expiresAt: now + ttlMs });
    return value;
  }

  return async (c, next) => {
    if (isAllowed(c.req.path)) {
      return next();
    }
    if (await isEnabled(c.env, opts.kvKeyFor ? opts.kvKeyFor(c) : defaultKey)) {
      // Copies the response: an asset fetch can return immutable headers the marker cannot set.
      const res = await opts.respond(c);
      const marked = new Response(res.body, res);
      marked.headers.set(MAINTENANCE_HEADER, 'true');
      return marked;
    }
    return next();
  };
}
