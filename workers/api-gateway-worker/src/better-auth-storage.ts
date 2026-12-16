/**
 * Fills Better Auth's AsyncLocalStorage slots at module scope, so no request awaits core's import.
 * An aborted first request would hang the isolate on an upstream bug. The seed can go once fixed.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

const BETTER_AUTH_GLOBAL = Symbol.for('better-auth:global');

/** Every slot core fills lazily via `ensureAsyncStorage` (1.7.30). */
export const BETTER_AUTH_STORAGE_KEYS = [
  'requestStateAsyncStorage',
  'endpointContextAsyncStorage',
  'adapterAsyncStorage',
] as const;

interface BetterAuthGlobal {
  version: string;
  epoch: number;
  context: Record<string, unknown>;
}

/** A slot already set is kept: core may have stored into it. */
export function seedBetterAuthAsyncStorage(
  scope: Record<symbol, unknown> = globalThis as unknown as Record<symbol, unknown>
): BetterAuthGlobal {
  const existing = scope[BETTER_AUTH_GLOBAL] as BetterAuthGlobal | undefined;
  const global = existing ?? { version: '', epoch: 1, context: {} };
  scope[BETTER_AUTH_GLOBAL] = global;
  for (const key of BETTER_AUTH_STORAGE_KEYS) {
    global.context[key] ??= new AsyncLocalStorage();
  }
  return global;
}
