/**
 * Feature-flag reader: each flag resolves from its source; a live `flag:<key>` KV override wins.
 * Fail-open: a KV outage never flips a flag. Reads are cached per isolate for `cacheTtlMs`.
 */

import { parseFlag } from './parse-flag.js';
import { FLAGS, type FlagDefinition, type FlagKey } from './registry.js';
import { envRecord } from '../utils/records.js';

export interface FlagEnv {
  ENVIRONMENT?: string;
}

const DEFAULT_CACHE_TTL_MS = 10_000;
export const FLAG_KV_PREFIX = 'flag:';

export interface FlagReader {
  isEnabled(key: FlagKey): Promise<boolean>;
  getClientFlags(): Promise<Record<string, boolean>>;
  getAll(): Promise<Record<FlagKey, boolean>>;
}

export interface CreateFlagReaderOptions<E extends FlagEnv> {
  env: E;
  registry?: readonly FlagDefinition[];
  getKv?: (env: E) => KVNamespace | undefined;
  cacheTtlMs?: number;
}

function resolveSourceBase<E extends FlagEnv>(def: FlagDefinition, env: E): boolean {
  const source = def.source;
  if (source.kind === 'static') return source.value;
  if (source.kind === 'kv') return source.default ?? false;
  const raw = envRecord<string>(env)[source.key];
  return source.predicate ? source.predicate(raw) : Boolean(raw && raw.length > 0);
}

/**
 * Resolves a flag synchronously from its source, ignoring live KV overrides, for hot-path guards.
 * The registry alone defines which env var (and predicate) a flag reads; call sites delegate here.
 */
export function resolveFlagSource<E extends FlagEnv>(
  env: E,
  key: FlagKey,
  registry: readonly FlagDefinition[] = FLAGS
): boolean {
  const def = registry.find((f) => f.key === key);
  if (!def) throw new Error(`flags: unknown flag key "${key}"`);
  return resolveSourceBase(def, env);
}

export function createFlagReader<E extends FlagEnv>(opts: CreateFlagReaderOptions<E>): FlagReader {
  const registry = opts.registry ?? FLAGS;
  const ttlMs = opts.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
  const cache = new Map<string, { value: string | null; expiresAt: number }>();

  async function kvOverride(key: FlagKey): Promise<string | null> {
    const kv = opts.getKv?.(opts.env);
    if (!kv) return null;
    const cacheKey = FLAG_KV_PREFIX + key;
    const now = Date.now();
    const cached = cache.get(cacheKey);
    if (cached && now < cached.expiresAt) return cached.value;
    let value: string | null;
    try {
      value = await kv.get(cacheKey);
    } catch {
      // Fail-open: a KV outage must never flip a flag. Treat as no override.
      value = null;
    }
    cache.set(cacheKey, { value, expiresAt: now + ttlMs });
    return value;
  }

  async function resolve(key: FlagKey): Promise<boolean> {
    // Resolve against this reader's registry, which may be custom, not the global one.
    const def = registry.find((f) => f.key === key);
    if (!def) throw new Error(`flags: unknown flag key "${key}"`);
    const base = resolveSourceBase(def, opts.env);
    const override = await kvOverride(key);
    return override !== null ? parseFlag(override) : base;
  }

  return {
    isEnabled: (key) => resolve(key),
    async getClientFlags() {
      const out: Record<string, boolean> = {};
      for (const def of registry) {
        if (def.exposeToClient) out[def.key] = await resolve(def.key as FlagKey);
      }
      return out;
    },
    async getAll() {
      const out = {} as Record<FlagKey, boolean>;
      for (const def of registry) {
        out[def.key as FlagKey] = await resolve(def.key as FlagKey);
      }
      return out;
    },
  };
}
