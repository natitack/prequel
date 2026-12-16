/**
 * A preview stack answers on its public base.
 *
 * `server:preview -- up` hands the stack `STACK_PUBLIC_BASE` (`--<stack>.<zone>`)
 * and the tunnel delivers `Host: <id>--<stack>.<zone>`. In `local` the gateway
 * resolves the product from that host and derives everything auth binds to an
 * origin from `https://<id><base>`; it trusts that origin and no other public
 * one. A gateway with no base is the plain local stack, and a deployed gateway
 * ignores the variable. docs/preview-stacks.md
 */

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { LOCAL_FRONT_DOOR_PORT, PRODUCTS, getProduct } from '@workers/product-manifest';
import { warmUpBudget } from '../src/test-helpers/fs-scaled-budget';
import worker from '../src/index.js';
import {
  cookieNaming,
  createAuth,
  localBaseOf,
  resolveAuthInstance,
  resolveInstanceForProduct,
} from '../src/auth.js';
import type { Env } from '../src/env.js';

const BASE = '--pr-12.example.dev';
const PREVIEW = { ENVIRONMENT: 'local', STACK_PUBLIC_BASE: BASE };
const NOTES = getProduct('notes');
const NOTES_HOST = `notes${BASE}`;
const NOTES_ORIGIN = `https://${NOTES_HOST}`;
const OWNER_EMAIL = 'owner@example.com';

interface CapturedEmail {
  to: string;
  html: string;
}
const sentEmails: CapturedEmail[] = [];
const captureBinding = {
  send: (message: CapturedEmail) => {
    sentEmails.push(message);
    return Promise.resolve({ messageId: 'mock-email-id' });
  },
} as unknown as SendEmail;

function envWith(vars: Record<string, string | undefined>): Env {
  return { ...(env as unknown as Env), EMAIL: captureBinding, ...vars } as Env;
}

async function gateway(
  path: string,
  init: RequestInit,
  vars: Record<string, string | undefined>
): Promise<Response> {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(`http://gateway${path}`, init), envWith(vars), ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

async function authConfig(host: string, vars: Record<string, string | undefined>) {
  const res = await gateway('/auth/config', { headers: { 'X-Forwarded-Host': host } }, vars);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

const REFUSED = { status: 421, body: { error: 'unknown_product' } };

/** Public hosts a preview on `BASE` must not answer for. */
const OTHER_PUBLIC_HOSTS = [
  'notes--pr-13.example.dev',
  'example.dev',
  'notes.example.dev',
  'notes--pr-12.example.dev.evil.com',
  'notes--pr-12.evil.com',
  new URL(NOTES.domains.staging.apex).host,
  new URL(NOTES.domains.production.apex).host,
];

beforeEach(() => {
  sentEmails.length = 0;
});

describe('localBaseOf', () => {
  it('reads the base in local, and nothing anywhere else', () => {
    expect(localBaseOf(envWith(PREVIEW))).toBe(BASE);
    expect(localBaseOf(envWith({ ENVIRONMENT: 'local', STACK_PUBLIC_BASE: undefined }))).toBeNull();
    expect(localBaseOf(envWith({ ENVIRONMENT: 'local', STACK_PUBLIC_BASE: '' }))).toBeNull();
    for (const ENVIRONMENT of ['staging', 'production', 'preview']) {
      expect(localBaseOf(envWith({ ENVIRONMENT, STACK_PUBLIC_BASE: BASE }))).toBeNull();
    }
  });

  it('refuses a value that is not a base: it would become a trust root', () => {
    for (const bad of ['.example.dev', 'example.dev', '--pr-12.example.dev.', 'https://x.dev']) {
      expect(() => localBaseOf(envWith({ ENVIRONMENT: 'local', STACK_PUBLIC_BASE: bad }))).toThrow(
        /STACK_PUBLIC_BASE/
      );
    }
  });

  it('refuses a base on a dev slot above 0', () => {
    expect(() => localBaseOf(envWith({ ...PREVIEW, DEV_SLOT: '1' }))).toThrow(/slot 0/);
    expect(localBaseOf(envWith({ ...PREVIEW, DEV_SLOT: '0' }))).toBe(BASE);
  });
});

describe('the auth instance of a stack with a public base', () => {
  it('binds every product to https://<id><base> and trusts that origin alone', () => {
    for (const product of PRODUCTS) {
      const origin = `https://${product.id}${BASE}`;
      const instance = resolveAuthInstance(envWith(PREVIEW), product);
      expect(instance.baseURL).toBe(origin);
      expect(instance.passkeyOrigin).toBe(origin);
      expect(instance.passkeyRpID).toBe(`${product.id}${BASE}`);
      expect(instance.trustedOrigins).toEqual([origin]);
      expect(instance.cookieDomain).toBeNull();
    }
  });

  it('names its cookies as production names a host-only realm: __Host-, Secure', () => {
    const instance = resolveInstanceForProduct(envWith(PREVIEW), 'notes');
    expect(instance.cookiePrefix).toBe('__Host-notes');
    expect(instance.useSecureCookies).toBe(false);
    expect(instance.cookieSecure).toBe(true);
    expect(instance.sessionCookieName).toBe('__Host-notes.session_token');
    expect(cookieNaming('notes', 'local', null, BASE)).toEqual(
      cookieNaming('notes', 'production', null)
    );
  });

  it('is the plain local instance with no base', () => {
    const instance = resolveInstanceForProduct(envWith({ ENVIRONMENT: 'local' }), 'notes');
    expect(instance.baseURL).toBe(`http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}`);
    expect(instance.passkeyRpID).toBe('notes.localhost');
    expect(instance.trustedOrigins).toEqual([
      `http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}`,
      `http://notes-vite.localhost:${LOCAL_FRONT_DOOR_PORT}`,
    ]);
    expect(instance.cookiePrefix).toBe('notes');
    expect(instance.cookieSecure).toBe(false);
    expect(instance.sessionCookieName).toBe('notes.session_token');
    expect(cookieNaming('notes', 'local', null, null)).toEqual(
      cookieNaming('notes', 'local', null)
    );
  });

  it('is ignored by a deployed gateway', () => {
    for (const ENVIRONMENT of ['staging', 'production']) {
      expect(resolveInstanceForProduct(envWith({ ...PREVIEW, ENVIRONMENT }), 'notes')).toEqual(
        resolveInstanceForProduct(envWith({ ENVIRONMENT }), 'notes')
      );
    }
  });
});

describe('a preview request, through the whole gateway', () => {
  beforeAll(async () => {
    // The first fetch pays the worker's module-graph import.
    await authConfig(NOTES_HOST, PREVIEW);
  }, warmUpBudget(env));

  it('resolves every product from <id><base>', async () => {
    for (const product of PRODUCTS) {
      const res = await authConfig(`${product.id}${BASE}`, PREVIEW);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ realm: product.auth.realm, productName: product.name });
    }
  });

  it(`still resolves <id>.localhost:${LOCAL_FRONT_DOOR_PORT}, which the stack checks itself by`, async () => {
    expect((await authConfig(`notes.localhost:${LOCAL_FRONT_DOOR_PORT}`, PREVIEW)).status).toBe(
      200
    );
  });

  it.each(OTHER_PUBLIC_HOSTS)('refuses the public host %s', async (host) => {
    expect(await authConfig(host, PREVIEW)).toEqual(REFUSED);
  });

  it('refuses a preview host when the stack has no base', async () => {
    expect(await authConfig(NOTES_HOST, { ENVIRONMENT: 'local' })).toEqual(REFUSED);
  });

  it('refuses a preview host on a deployed gateway, whatever the variable says', async () => {
    expect(await authConfig(NOTES_HOST, { ...PREVIEW, ENVIRONMENT: 'staging' })).toEqual(REFUSED);
  });
});

// `validateOrigin` runs when the request carries a cookie; the magic-link send
// also checks a cookieless request that names an origin (multi-origin-auth.test.ts).
describe('Better Auth on a preview origin', () => {
  const previewEnv = envWith({ ...PREVIEW, NOTES_OWNER_EMAILS: OWNER_EMAIL });

  function magicLinkSend(origin: string): Promise<Response> {
    return createAuth(previewEnv, NOTES).handler(
      new Request(`${NOTES_ORIGIN}/api/auth/sign-in/magic-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: 'probe=1' },
        body: JSON.stringify({ email: OWNER_EMAIL }),
      })
    );
  }

  it('accepts the preview origin and mints the link on it', async () => {
    const res = await magicLinkSend(NOTES_ORIGIN);
    expect(res.status).toBe(200);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].html).toContain(`${NOTES_ORIGIN}/api/auth/magic-link/verify`);
  });

  it.each([
    ...OTHER_PUBLIC_HOSTS.map((host) => `https://${host}`),
    `http://${NOTES_HOST}`,
    `https://other${BASE}`,
    `http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}`,
    `http://notes-vite.localhost:${LOCAL_FRONT_DOOR_PORT}`,
  ])('rejects the origin %s', async (origin) => {
    const res = await magicLinkSend(origin);
    expect(res.status).toBe(403);
    expect(await res.text()).toContain('INVALID_ORIGIN');
    expect(sentEmails).toHaveLength(0);
  });

  it('sets __Host- cookies, Secure, Path=/, with no Domain, and reads the session back', async () => {
    const auth = createAuth(previewEnv, NOTES);
    expect((await magicLinkSend(NOTES_ORIGIN)).status).toBe(200);
    const link = /href="([^"]*\/api\/auth\/magic-link\/verify[^"]*)"/.exec(sentEmails[0].html);
    const url = new URL(link![1].replaceAll('&amp;', '&'));
    url.searchParams.delete('callbackURL');
    const verify = await auth.handler(new Request(url));
    expect(verify.status).toBe(200);
    const setCookies = verify.headers.getSetCookie();
    expect(setCookies.some((c) => c.startsWith('__Host-notes.session_token='))).toBe(true);
    for (const cookie of setCookies) {
      expect(cookie).toMatch(/^__Host-notes\./);
      expect(cookie).toMatch(/;\s*Secure/i);
      expect(cookie).toMatch(/;\s*Path=\/(;|$)/i);
      expect(cookie).not.toMatch(/;\s*Domain=/i);
    }
    const session = await auth.handler(
      new Request(`${NOTES_ORIGIN}/api/auth/get-session`, {
        headers: {
          Origin: NOTES_ORIGIN,
          Cookie: setCookies.map((c) => c.split(';')[0]).join('; '),
        },
      })
    );
    expect(((await session.json()) as { user?: { email?: string } } | null)?.user?.email).toBe(
      OWNER_EMAIL
    );
  });
});
