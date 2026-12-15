/**
 * Database-per-realm auth isolation. A realm is one auth database, one cookie namespace and one
 * sign-in policy; a session minted for one realm's origin must not authenticate on another's,
 * because each reads a different database under a different cookie name.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { env, exports } from 'cloudflare:workers';
import {
  resolveAuthInstance,
  buildAuthOptions,
  realmDatabase,
  realmBindingReport,
} from '../src/auth.js';
import { RealmUnconfiguredError } from '../src/errors.js';
import { getProduct, realmsInUse } from '@workers/product-manifest';
import type { Env } from '../src/env.js';
import { productHost } from './helpers.js';
import { productFixture } from './fixtures.js';

const baseEnv = env as unknown as Env;
function overlaid(overrides: Partial<Env>): Env {
  return { ...baseEnv, ...overrides } as Env;
}
const prodEnv = overlaid({ ENVIRONMENT: 'production' });

const NOTES = getProduct('notes');
// A second realm, bound to a database of its own for these cases only.
const OTHER = productFixture('other', {
  auth: { signIn: { mode: 'allowlist', ownerEmailEnvVar: 'OTHER_OWNER_EMAILS' } },
});
const NOTES_LOCAL_HOST = productHost('notes');
const E2E_SECRET = 'test-e2e-secret';

describe('resolveAuthInstance — realm identity fields', () => {
  it('the notes realm resolves to AUTH_DB_NOTES + the notes cookie prefix', () => {
    const r = resolveAuthInstance(prodEnv, NOTES);
    expect(r.realm).toBe('notes');
    expect(r.cookiePrefix).toBe('__Host-notes');
    expect(r.database).toBe(baseEnv.AUTH_DB_NOTES);
  });

  it('another realm resolves to its own binding and prefix, never to AUTH_DB_NOTES', () => {
    const otherDb = { name: 'other-db' } as unknown as D1Database;
    const r = resolveAuthInstance({ ...prodEnv, AUTH_DB_OTHER: otherDb } as unknown as Env, OTHER);
    expect(r.realm).toBe('other');
    expect(r.cookiePrefix).toBe('__Host-other');
    expect(r.database).toBe(otherDb);
    expect(r.database).not.toBe(baseEnv.AUTH_DB_NOTES);
  });
});

describe('buildAuthOptions — Better Auth database + cookiePrefix are per realm', () => {
  it('notes instance: database = AUTH_DB_NOTES, its own cookiePrefix', () => {
    const opts = buildAuthOptions(prodEnv, NOTES);
    expect(opts.database).toBe(baseEnv.AUTH_DB_NOTES);
    expect(opts.advanced.cookiePrefix).toBe('__Host-notes');
  });

  it('installs the redeem after-hook on an invite-only realm', () => {
    const opts = buildAuthOptions(prodEnv, NOTES);
    expect(typeof (opts.hooks as Record<string, unknown>).after).toBe('function');
  });

  it('installs no after-hook on an allowlist realm', () => {
    const opts = buildAuthOptions(
      { ...prodEnv, AUTH_DB_OTHER: baseEnv.AUTH_DB_NOTES } as unknown as Env,
      OTHER
    );
    expect((opts.hooks as Record<string, unknown>).after).toBeUndefined();
  });
});

// `realmDatabase` throws a typed error scoped to the realm that needs its store; the report
// is read-only and surfaced on `/health`.

describe('realmDatabase / realmBindingReport', () => {
  it('resolves the realm to its own binding', () => {
    expect(realmDatabase(baseEnv, 'notes')).toBe(baseEnv.AUTH_DB_NOTES);
  });

  it('throws a typed, structured error when a realm binding is missing', () => {
    const missing = overlaid({ AUTH_DB_NOTES: undefined });
    expect(() => realmDatabase(missing, 'notes')).toThrow(RealmUnconfiguredError);

    // The handler builds the 503 body from these fields, so they are the contract.
    try {
      realmDatabase(missing, 'notes');
      expect.unreachable('realmDatabase should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(RealmUnconfiguredError);
      expect((err as RealmUnconfiguredError).realm).toBe('notes');
      expect((err as RealmUnconfiguredError).binding).toBe('AUTH_DB_NOTES');
    }
  });

  it('never falls back to another realm’s store', () => {
    expect(() => realmDatabase(baseEnv, 'other')).toThrow(RealmUnconfiguredError);
  });

  it('reports every realm as bound for the fully-bound test env', () => {
    const report = realmBindingReport(baseEnv);
    expect(report.missing).toEqual([]);
    expect(report.realms).toHaveLength(realmsInUse().length);
    expect(report.realms.every((r) => r.bound)).toBe(true);
  });

  it('names exactly the missing binding', () => {
    const report = realmBindingReport(overlaid({ AUTH_DB_NOTES: undefined }));
    expect(report.missing).toEqual([{ realm: 'notes', binding: 'AUTH_DB_NOTES', bound: false }]);
  });
});

// End to end: a session minted through test-login authenticates only where its realm resolves.

/** First `name=value` pair of a Set-Cookie header (drops the attributes). */
function sessionCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') ?? '';
  return setCookie.split(';')[0];
}

async function testLogin(email: string): Promise<Response> {
  return exports.default.fetch('http://localhost/auth/test-login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      'X-Test-Secret': E2E_SECRET,
      'X-Forwarded-Host': NOTES_LOCAL_HOST,
    },
    body: JSON.stringify({ email }),
  });
}

async function authMe(cookie: string, forwardedHost: string | null = NOTES_LOCAL_HOST) {
  return exports.default.fetch('http://localhost/auth/me', {
    headers: { Cookie: cookie, ...(forwardedHost ? { 'X-Forwarded-Host': forwardedHost } : {}) },
  });
}

describe('session isolation (gateway integration)', () => {
  beforeAll(async () => {
    // The first fetch pays the module-graph import cost; warm it so assertions time the logic.
    await exports.default.fetch('http://localhost/health');
  }, 120_000);

  it('a notes session authenticates on notes, as the user and nothing more', async () => {
    const login = await testLogin('isolation-notes@example.com');
    expect(login.status).toBe(200);
    const cookie = sessionCookie(login);
    expect(cookie.startsWith('notes.session_token=')).toBe(true);

    const me = await authMe(cookie);
    expect(me.status).toBe(200);
    const ctx = (await me.json()) as { email: string; permissions: string[] };
    expect(ctx.email).toBe('isolation-notes@example.com');
    expect(ctx.permissions).toEqual([]);
  });

  it('the same session resolves no realm on an unknown host or without a forwarded host', async () => {
    const cookie = sessionCookie(await testLogin('isolation-hosts@example.com'));
    expect((await authMe(cookie, 'evil.example.com')).status).toBe(421);
    expect((await authMe(cookie, null)).status).toBe(421);
  });

  it('the token under another realm’s cookie name does not authenticate on notes', async () => {
    const cookie = sessionCookie(await testLogin('isolation-rename@example.com'));
    const foreign = cookie.replace(/^notes\./, 'other.');
    expect((await authMe(foreign)).status).toBe(401);
  });

  it('the user lives in AUTH_DB_NOTES', async () => {
    await testLogin('isolation-notes2@example.com');
    const row = await baseEnv
      .AUTH_DB_NOTES!.prepare('SELECT id FROM "user" WHERE email = ?')
      .bind('isolation-notes2@example.com')
      .first<{ id: string }>();
    expect(row).not.toBeNull();
  });
});
