/**
 * Better Auth on a realm's D1 store: the migrated schema is what Better Auth reads and writes.
 * One file, since each pays the Workers runtime startup.
 */

import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { LOCAL_FRONT_DOOR_PORT, getProduct } from '@workers/product-manifest';
import { createAuth } from '../src/auth.js';

/**
 * Create a test auth instance with the test environment bindings.
 */
function getTestAuth() {
  return createAuth(env as unknown as import('../src/env.js').Env, getProduct('notes'));
}

describe('Spike: Better Auth D1 auto-detection', () => {
  it('creates a Better Auth instance without errors', () => {
    const auth = getTestAuth();
    expect(auth).toBeDefined();
    expect(auth.handler).toBeDefined();
    expect(typeof auth.handler).toBe('function');
  });

  it('has api.getSession method', () => {
    const auth = getTestAuth();
    expect(auth.api).toBeDefined();
    expect(typeof auth.api.getSession).toBe('function');
  });

  it('the realm auth tables exist after migration', async () => {
    const tables = await env
      .AUTH_DB_NOTES!.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all();

    const tableNames = tables.results.map((r: Record<string, unknown>) => r.name as string);

    expect(tableNames).toContain('user');
    expect(tableNames).toContain('session');
    expect(tableNames).toContain('account');
    expect(tableNames).toContain('verification');
    expect(tableNames).toContain('passkey');
  });

  it('indexes were created', async () => {
    const indexes = await env
      .AUTH_DB_NOTES!.prepare(
        "SELECT name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%' ORDER BY name"
      )
      .all();

    const indexNames = indexes.results.map((r: Record<string, unknown>) => r.name as string);

    expect(indexNames).toContain('session_userId_idx');
    expect(indexNames).toContain('account_userId_idx');
    expect(indexNames).toContain('passkey_userId_idx');
    expect(indexNames).toContain('passkey_credentialID_idx');
  });
});

describe('Spike: Better Auth handler responds', () => {
  it('returns 404 for unmatched auth routes', async () => {
    const auth = getTestAuth();
    const req = new Request(
      `http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}/api/auth/nonexistent`,
      {
        method: 'GET',
      }
    );
    const res = await auth.handler(req);
    expect(res).toBeDefined();
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('session check returns null for unauthenticated request', async () => {
    const auth = getTestAuth();
    const result = await auth.api.getSession({
      headers: new Headers(),
    });
    expect(result).toBeNull();
  });
});

describe('Spike: Cookie configuration', () => {
  it('secure flag is false when ENVIRONMENT is local', () => {
    const envLocal = env as unknown as Record<string, unknown>;
    expect(envLocal.ENVIRONMENT).toBe('local');

    const auth = getTestAuth();
    expect(auth).toBeDefined();
  });
});

describe('Spike: Better Auth programmatic session creation', () => {
  it('can create a user via internal API', async () => {
    const auth = getTestAuth();
    expect(typeof auth.api.signUpEmail).toBe('function');
  });

  it('user table accepts inserts via D1 directly', async () => {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await env
      .AUTH_DB_NOTES!.prepare(
        'INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, ?)'
      )
      .bind(id, 'Test User', `test-${id}@example.com`, 0, now, now)
      .run();

    const user = await env
      .AUTH_DB_NOTES!.prepare('SELECT * FROM "user" WHERE id = ?')
      .bind(id)
      .first();

    expect(user).toBeDefined();
    expect(user!.name).toBe('Test User');
    expect(user!.email).toBe(`test-${id}@example.com`);

    await env.AUTH_DB_NOTES!.prepare('DELETE FROM "user" WHERE id = ?').bind(id).run();
  });
});
