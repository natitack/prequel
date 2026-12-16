/**
 * A dev slot above 0 reaches its own stack through its hostname: `<id>.s<n>.localhost`, with
 * `DEV_SLOT` handed to each worker. In `local` the gateway refuses a host from another slot.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { warmUpBudget } from '../src/test-helpers/fs-scaled-budget';
import worker from '../src/index.js';
import { LOCAL_FRONT_DOOR_PORT, getProduct } from '@workers/product-manifest';
import { resolveInstanceForProduct } from '../src/auth.js';
import type { Env } from '../src/env.js';

const SLOT_1 = { ENVIRONMENT: 'local', DEV_SLOT: '1' };

function envWith(vars: Record<string, string>): Env {
  return { ...(env as unknown as Env), ...vars };
}

async function authConfig(host: string, vars: Record<string, string>) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new Request('http://gateway/auth/config', { headers: { 'X-Forwarded-Host': host } }),
    envWith(vars),
    ctx
  );
  await waitOnExecutionContext(ctx);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

describe('the auth instance under a dev slot', () => {
  it("gives slot 1's notes its own origin, and trusts its Vite server", () => {
    const instance = resolveInstanceForProduct(envWith(SLOT_1), 'notes');
    expect(instance.baseURL).toBe(`http://notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`);
    expect(instance.passkeyOrigin).toBe(`http://notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`);
    // The full host: a passkey registered on one slot is not offered on another.
    expect(instance.passkeyRpID).toBe('notes.s1.localhost');
    expect(instance.trustedOrigins).toEqual([
      `http://notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`,
      `http://notes-vite.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`,
    ]);
  });

  it('moves nothing under staging, whatever the slot', () => {
    const instance = resolveInstanceForProduct(
      envWith({ ENVIRONMENT: 'staging', DEV_SLOT: '1' }),
      'notes'
    );
    const stagingApex = getProduct('notes').domains.staging.apex;
    expect(instance.baseURL).toBe(stagingApex);
    expect(instance.trustedOrigins).toEqual([new URL(stagingApex).origin]);
  });
});

describe('a slot-1 request, through the whole gateway', () => {
  beforeAll(async () => {
    // The first fetch pays the worker's module-graph import.
    await authConfig(`notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`, SLOT_1);
  }, warmUpBudget(env));

  it(`reaches notes from notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`, async () => {
    const res = await authConfig(`notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`, SLOT_1);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ realm: 'notes', productName: 'Notes' });
  });

  it("is refused on slot 0's host, which belongs to another stack", async () => {
    expect(await authConfig(`notes.localhost:${LOCAL_FRONT_DOOR_PORT}`, SLOT_1)).toEqual({
      status: 421,
      body: { error: 'unknown_product' },
    });
  });
});
