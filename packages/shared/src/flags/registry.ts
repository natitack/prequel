/**
 * The typed registry of feature flags. Each flag resolves from `static`, `env` or a live `kv` key.
 * `exposeToClient` flags ship to the SPA via `GET /config`; secrets-derived ones stay server-only.
 */

export type FlagSource =
  | { readonly kind: 'static'; readonly value: boolean }
  | {
      readonly kind: 'env';
      readonly key: string;
      readonly predicate?: (raw: string | undefined) => boolean;
    }
  | {
      readonly kind: 'kv';
      readonly default?: boolean;
    };

export interface FlagDefinition {
  readonly key: string;
  readonly description: string;
  readonly source: FlagSource;
  readonly exposeToClient: boolean;
}

/** Adding a flag is one entry here; the reader, middleware and client payload pick it up. */
export const FLAGS = [
  {
    key: 'platform.debugEndpoints',
    description: 'Debug endpoints are armed (staging/local)',
    source: { kind: 'env', key: 'DEBUG_AUTH_TOKEN' },
    exposeToClient: false,
  },
] as const satisfies readonly FlagDefinition[];

export type FlagKey = (typeof FLAGS)[number]['key'];

export function getFlagDefinition(key: FlagKey): FlagDefinition {
  const def = FLAGS.find((f) => f.key === key);
  if (!def) throw new Error(`flags: unknown flag key "${key}"`);
  return def;
}
