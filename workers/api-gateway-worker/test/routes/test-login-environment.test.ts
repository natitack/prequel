/**
 * Test-login is armed by an allow-list of `ENVIRONMENT` values, never by `!== 'production'`:
 * an unset or misspelt value resolves as production, so the route stays unmounted there.
 */

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { getProduct } from '@workers/product-manifest';
import worker from '../../src/index.js';
import { createAuthRoutes, isTestLoginEnabled } from '../../src/routes/auth.js';
import type { Env } from '../../src/env.js';
import { warmUpBudget } from '../../src/test-helpers/fs-scaled-budget';
import { cleanupTestData, fetchAs } from '../helpers.js';

const SECRET = 'test-e2e-secret';

/** Every value that must not arm test-login, labelled for the test name. */
const CLOSED: ReadonlyArray<[string, string | undefined]> = [
  ['unset', undefined],
  ['"prod"', 'prod'],
  ['"Production"', 'Production'],
  ['"production"', 'production'],
];

/** The test env with `ENVIRONMENT` replaced (or removed, for `undefined`). */
function envWith(environment: string | undefined, extra: Record<string, string> = {}): Env {
  return new Proxy(env, {
    get(target, prop) {
      if (prop === 'ENVIRONMENT') return environment;
      if (typeof prop === 'string' && prop in extra) return extra[prop];
      return (target as never)[prop];
    },
    has(target, prop) {
      if (prop === 'ENVIRONMENT') return environment !== undefined;
      return prop in extra || prop in target;
    },
  }) as unknown as Env;
}

/** Everything but `local` and `staging` resolves notes on its production host. */
function notesHost(environment: string | undefined): string {
  const domains = getProduct('notes').domains;
  const apex =
    environment === 'local'
      ? domains.local.apex
      : environment === 'staging'
        ? domains.staging.apex
        : domains.production.apex;
  return new URL(apex).host;
}

async function userCount(): Promise<number> {
  const row = await env
    .AUTH_DB_NOTES!.prepare('SELECT COUNT(*) AS count FROM "user"')
    .first<{ count: number }>();
  return row?.count ?? 0;
}

beforeAll(async () => {
  // The first fetch pays the worker module-graph import cost.
  await fetchAs('notes')('http://localhost/health');
}, warmUpBudget(env));

beforeEach(async () => {
  await cleanupTestData();
});

describe('isTestLoginEnabled', () => {
  it.each(CLOSED)('is off when ENVIRONMENT is %s, even with the secret', (_label, environment) => {
    expect(isTestLoginEnabled(envWith(environment))).toBe(false);
  });

  it.each(['staging', 'local'])('is on in %s with E2E_TEST_SECRET', (environment) => {
    expect(isTestLoginEnabled(envWith(environment))).toBe(true);
  });

  it('is off in an allowed environment without E2E_TEST_SECRET', () => {
    expect(isTestLoginEnabled(envWith('staging', { E2E_TEST_SECRET: '' }))).toBe(false);
  });
});

describe('the test-login routes', () => {
  it.each(CLOSED)('are not mounted when ENVIRONMENT is %s', async (_label, environment) => {
    const variant = envWith(environment);
    const app = createAuthRoutes(variant);
    const headers = {
      'Content-Type': 'application/json',
      'X-Test-Secret': SECRET,
      'X-Forwarded-Host': notesHost(environment),
    };

    for (const [method, path] of [
      ['POST', '/auth/test-login'],
      ['DELETE', '/auth/test-login'],
    ] as const) {
      const ctx = createExecutionContext();
      const res = await app.request(
        `http://localhost${path}`,
        { method, headers, body: JSON.stringify({ email: 'minted@example.com' }) },
        variant,
        ctx
      );
      await waitOnExecutionContext(ctx);
      expect({ method, path, status: res.status }).toEqual({ method, path, status: 404 });
      expect(res.headers.get('Set-Cookie')).toBeFalsy();
    }
    expect(await userCount()).toBe(0);
  });

  it.each(['staging', 'local'])('mint a session in %s', async (environment) => {
    const variant = envWith(environment);
    const ctx = createExecutionContext();
    const res = await createAuthRoutes(variant).request(
      'http://localhost/auth/test-login',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Test-Secret': SECRET,
          'X-Forwarded-Host': notesHost(environment),
        },
        body: JSON.stringify({ email: 'minted@example.com' }),
      },
      variant,
      ctx
    );
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(200);
    expect(await userCount()).toBe(1);
  });
});

describe('the auth rate limiter', () => {
  it('does not exempt /auth/test-login where test-login is off', async () => {
    const production = envWith('production', { BETTER_AUTH_SECRET: 'test-better-auth-secret' });
    const statuses: number[] = [];
    for (let i = 0; i < 22; i++) {
      const ctx = createExecutionContext();
      const res = await worker.fetch(
        new Request('http://localhost/auth/test-login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Test-Secret': SECRET,
            'X-Forwarded-Host': notesHost('production'),
            'CF-Connecting-IP': '203.0.113.77',
          },
          body: '{}',
        }),
        production,
        ctx
      );
      await waitOnExecutionContext(ctx);
      statuses.push(res.status);
    }
    expect(statuses).toContain(429);
  });
});
