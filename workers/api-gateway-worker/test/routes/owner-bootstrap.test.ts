/**
 * The owner bootstrap: `pnpm run deploy` stores the hash of a single-use token as the
 * `OWNER_BOOTSTRAP` secret, and the link it prints signs the product's owner in once, so a
 * deployment with no email can register its first passkey.
 */

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { createAuthRoutes } from '../../src/routes/auth.js';
import { OWNER_BOOTSTRAP_USED_PREFIX } from '../../src/routes/owner-bootstrap.js';
import type { Env } from '../../src/env.js';
import { warmUpBudget } from '../../src/test-helpers/fs-scaled-budget';
import { cleanupTestData, fetchAs, productHost } from '../helpers.js';

const TOKEN = 'a-single-use-bootstrap-token';
const OWNER = 'owner@example.com';

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The `OWNER_BOOTSTRAP` value `deploy.mjs` writes: `<sha256 hex>.<expiry epoch ms>`. */
async function armed(token = TOKEN, expiresAt = Date.now() + 15 * 60_000): Promise<string> {
  return `${await sha256Hex(token)}.${expiresAt}`;
}

function envWith(extra: Record<string, unknown>): Env {
  return new Proxy(env, {
    get(target, prop) {
      if (typeof prop === 'string' && prop in extra) return extra[prop];
      return (target as never)[prop];
    },
  }) as unknown as Env;
}

async function visit(variant: Env, query: string): Promise<Response> {
  const ctx = createExecutionContext();
  const res = await createAuthRoutes(variant).request(
    `http://localhost/auth/owner-bootstrap${query}`,
    { headers: { 'X-Forwarded-Host': productHost('notes') }, redirect: 'manual' },
    variant,
    ctx
  );
  await waitOnExecutionContext(ctx);
  return res;
}

async function users(): Promise<string[]> {
  const { results } = await env.AUTH_DB_NOTES!.prepare('SELECT email FROM "user"').all<{
    email: string;
  }>();
  return results.map((r) => r.email);
}

beforeAll(async () => {
  // The first fetch pays the worker module-graph import cost.
  await fetchAs('notes')('http://localhost/health');
}, warmUpBudget(env));

beforeEach(async () => {
  await cleanupTestData();
  const { keys } = await env.CONTROL_KV!.list({ prefix: OWNER_BOOTSTRAP_USED_PREFIX });
  await Promise.all(keys.map((k) => env.CONTROL_KV!.delete(k.name)));
});

describe('GET /auth/owner-bootstrap', () => {
  it('signs the owner in and sends them home', async () => {
    const res = await visit(envWith({ OWNER_BOOTSTRAP: await armed() }), `?token=${TOKEN}`);

    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('/');
    expect(res.headers.get('Set-Cookie')).toMatch(/HttpOnly/i);
    expect(await users()).toEqual([OWNER]);
  });

  it('works once', async () => {
    const variant = envWith({ OWNER_BOOTSTRAP: await armed() });
    expect((await visit(variant, `?token=${TOKEN}`)).status).toBe(302);

    const again = await visit(variant, `?token=${TOKEN}`);
    expect(again.status).toBe(410);
    expect(again.headers.get('Set-Cookie')).toBeFalsy();
  });

  it('is not there when no bootstrap is armed', async () => {
    const res = await visit(envWith({ OWNER_BOOTSTRAP: undefined }), `?token=${TOKEN}`);
    expect(res.status).toBe(404);
    expect(await users()).toEqual([]);
  });

  it('is not there when the armed value is malformed', async () => {
    const res = await visit(envWith({ OWNER_BOOTSTRAP: 'not-a-hash' }), `?token=${TOKEN}`);
    expect(res.status).toBe(404);
  });

  it.each([
    ['a wrong token', '?token=guess'],
    ['no token', ''],
  ])('refuses %s', async (_label, query) => {
    const res = await visit(envWith({ OWNER_BOOTSTRAP: await armed() }), query);
    expect(res.status).toBe(403);
    expect(res.headers.get('Set-Cookie')).toBeFalsy();
    expect(await users()).toEqual([]);
  });

  it('refuses an expired token, and says how to get another', async () => {
    const res = await visit(
      envWith({ OWNER_BOOTSTRAP: await armed(TOKEN, Date.now() - 1) }),
      `?token=${TOKEN}`
    );
    expect(res.status).toBe(410);
    expect(await res.text()).toContain('pnpm run deploy -- --bootstrap');
    expect(await users()).toEqual([]);
  });

  it('refuses when no owner is configured', async () => {
    const res = await visit(
      envWith({ OWNER_BOOTSTRAP: await armed(), NOTES_OWNER_EMAILS: '' }),
      `?token=${TOKEN}`
    );
    expect(res.status).toBe(404);
    expect(await users()).toEqual([]);
  });

  it('signs in the first owner when several are configured', async () => {
    const res = await visit(
      envWith({
        OWNER_BOOTSTRAP: await armed(),
        NOTES_OWNER_EMAILS: ' first@example.com , second@example.com',
      }),
      `?token=${TOKEN}`
    );
    expect(res.status).toBe(302);
    expect(await users()).toEqual(['first@example.com']);
  });

  it('refuses rather than allow reuse when it cannot record the use', async () => {
    const res = await visit(
      envWith({ OWNER_BOOTSTRAP: await armed(), CONTROL_KV: undefined }),
      `?token=${TOKEN}`
    );
    expect(res.status).toBe(503);
    expect(await users()).toEqual([]);
  });
});
