/**
 * Better Auth's AsyncLocalStorage slots are seeded at module scope
 * (better-auth#10315): a request must never be the first to await core's lazy
 * `node:async_hooks` import, or an aborted request hangs the isolate.
 *
 * The integration case is the load-bearing one: it proves core still reads the
 * slot names we fill. If an upgrade renames or adds a slot, it fails.
 */

import { describe, it, expect } from 'vitest';
import { AsyncLocalStorage } from 'node:async_hooks';
import { env } from 'cloudflare:workers';
import { getProduct } from '@workers/product-manifest';
import { createAuth } from '../src/auth.js';
import {
  BETTER_AUTH_STORAGE_KEYS,
  seedBetterAuthAsyncStorage,
} from '../src/better-auth-storage.js';
import type { Env } from '../src/env.js';

const BETTER_AUTH_GLOBAL = Symbol.for('better-auth:global');

function liveContext(): Record<string, unknown> {
  const global = (globalThis as unknown as Record<symbol, { context: Record<string, unknown> }>)[
    BETTER_AUTH_GLOBAL
  ];
  return global.context;
}

function storageSlots(context: Record<string, unknown>): string[] {
  return Object.keys(context)
    .filter((key) => key.endsWith('AsyncStorage'))
    .sort();
}

describe('seedBetterAuthAsyncStorage', () => {
  it('creates the global in core shape and fills every slot on an empty scope', () => {
    const scope: Record<symbol, unknown> = {};
    const global = seedBetterAuthAsyncStorage(scope);

    expect(scope[BETTER_AUTH_GLOBAL]).toBe(global);
    expect(global.epoch).toBe(1);
    expect(storageSlots(global.context)).toEqual([...BETTER_AUTH_STORAGE_KEYS].sort());
    for (const key of BETTER_AUTH_STORAGE_KEYS) {
      expect(global.context[key]).toBeInstanceOf(AsyncLocalStorage);
    }
  });

  it('keeps an existing global and never replaces a slot core already set', () => {
    const coreOwned = new AsyncLocalStorage();
    const existing = {
      version: '1.6.33',
      epoch: 3,
      context: { requestStateAsyncStorage: coreOwned } as Record<string, unknown>,
    };
    const scope: Record<symbol, unknown> = { [BETTER_AUTH_GLOBAL]: existing };

    const global = seedBetterAuthAsyncStorage(scope);

    expect(global).toBe(existing);
    expect(global.version).toBe('1.6.33');
    expect(global.context.requestStateAsyncStorage).toBe(coreOwned);
    expect(global.context.endpointContextAsyncStorage).toBeInstanceOf(AsyncLocalStorage);
    expect(global.context.adapterAsyncStorage).toBeInstanceOf(AsyncLocalStorage);
  });
});

describe('the gateway seeds the real global when auth.ts loads', () => {
  it('every slot is filled before any auth call runs', () => {
    const context = liveContext();
    for (const key of BETTER_AUTH_STORAGE_KEYS) {
      expect(context[key]).toBeInstanceOf(AsyncLocalStorage);
    }
  });

  it('an auth call uses the seeded slots and creates no slot of its own', async () => {
    const before = Object.fromEntries(
      BETTER_AUTH_STORAGE_KEYS.map((key) => [key, liveContext()[key]])
    );

    const auth = createAuth(env as unknown as Env, getProduct('notes'));
    const session = await auth.api.getSession({ headers: new Headers() });

    expect(session).toBeNull();
    const after = liveContext();
    expect(storageSlots(after)).toEqual([...BETTER_AUTH_STORAGE_KEYS].sort());
    for (const key of BETTER_AUTH_STORAGE_KEYS) {
      expect(after[key]).toBe(before[key]);
    }
  });
});
