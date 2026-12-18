/**
 * Multi-origin auth: one Better Auth instance per product, derived from the product manifest.
 * Forged or unknown forwarded hosts are refused with 421 and mint nothing.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { Hono } from 'hono';
import { env, exports } from 'cloudflare:workers';
import {
  LOCAL_FRONT_DOOR_PORT,
  getProduct,
  PRODUCTS,
  ProductManifestSchema,
} from '@workers/product-manifest';
import { createAuth, buildAuthOptions, cookieNaming, resolveAuthInstance } from '../src/auth.js';
import { productContext } from '../src/middleware/product.js';
import { isSignInAuthorized, resetSignInVerdictCache } from '../src/invitations/policy.js';
import { createInvitation, revokeInvitation } from '../src/invitations/store.js';
import type { Env, AppVariables } from '../src/env.js';
import { productFixture } from './fixtures.js';

// Production apex (host-only cookies) for unit cases; local apex for the full-gateway suite.
const NOTES = getProduct('notes');
const NOTES_PROD_ORIGIN = new URL(NOTES.domains.production.apex).origin;
const NOTES_PROD_HOST = new URL(NOTES.domains.production.apex).host;
const NOTES_LOCAL_ORIGIN = `http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}`;
const NOTES_LOCAL_HOST = `notes.localhost:${LOCAL_FRONT_DOOR_PORT}`;
// The `NOTES_OWNER_EMAILS` vitest.config.ts binds.
const OWNER_EMAIL = 'owner@example.com';
/** What a request whose forwarded host names no product gets instead of a realm. */
const REFUSED = JSON.stringify({ error: 'unknown_product' });

const baseEnv = env as unknown as Env;

// The `send_email` binding is not interceptable: unit cases inject a fake through `overlaid()`,
// and the full-gateway cases assert the status the gateway answers instead.

interface CapturedEmail {
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
}

const sentEmails: CapturedEmail[] = [];

const captureBinding = {
  send: (message: CapturedEmail) => {
    sentEmails.push(message);
    return Promise.resolve({ messageId: 'mock-email-id' });
  },
} as unknown as SendEmail;

function overlaid(overrides: Partial<Env>): Env {
  return { ...baseEnv, EMAIL: captureBinding, ...overrides } as Env;
}
const prodEnv = overlaid({ ENVIRONMENT: 'production' });

/** The baseURL of the auth instance a request with this forwarded host gets. */
async function authBaseUrlFor(requestEnv: Env, host?: string): Promise<string> {
  const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();
  app.use('*', productContext());
  app.all('*', (c) => c.text(resolveAuthInstance(c.env, c.var.product).baseURL));
  const res = await app.request(
    '/auth/sign-in/magic-link',
    { method: 'POST', headers: host ? { 'X-Forwarded-Host': host } : {} },
    requestEnv
  );
  return res.text();
}

// No outbound network: email leaves through the `send_email` binding, not `fetch`.

beforeAll(() => {
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input);
    throw new Error(`Unexpected outbound fetch in multi-origin-auth tests: ${url}`);
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  sentEmails.length = 0;
  // An invite-only verdict is cached per realm and address; each case starts from none.
  resetSignInVerdictCache();
});

describe('request → auth realm', () => {
  it('refuses a request with no X-Forwarded-Host: there is no default realm', async () => {
    expect(await authBaseUrlFor(baseEnv)).toBe(REFUSED);
  });

  it('refuses an unlisted host', async () => {
    expect(await authBaseUrlFor(prodEnv, 'evil.com')).toBe(REFUSED);
  });

  it('refuses a lookalike host that merely embeds a product apex host', async () => {
    expect(await authBaseUrlFor(prodEnv, `${NOTES_PROD_HOST}.evil.com`)).toBe(REFUSED);
    expect(await authBaseUrlFor(prodEnv, `evil-${NOTES_PROD_HOST}`)).toBe(REFUSED);
  });

  it('refuses a bare loopback host, which names no product', async () => {
    expect(await authBaseUrlFor(baseEnv, 'localhost:8797')).toBe(REFUSED);
    expect(await authBaseUrlFor(baseEnv, `localhost:${LOCAL_FRONT_DOOR_PORT}`)).toBe(REFUSED);
  });

  it('matches a manifest product apex host exactly, case-insensitively (production)', async () => {
    expect(await authBaseUrlFor(prodEnv, NOTES_PROD_HOST)).toBe(NOTES_PROD_ORIGIN);
    expect(await authBaseUrlFor(prodEnv, NOTES_PROD_HOST.toUpperCase())).toBe(NOTES_PROD_ORIGIN);
  });

  it('matches the local product apex host:port (local dev shape)', async () => {
    expect(await authBaseUrlFor(baseEnv, NOTES_LOCAL_HOST)).toBe(NOTES_LOCAL_ORIGIN);
  });
});

// A custom-domain product, as `gen:product` scaffolds it once it trusts its subdomains.

const ATLAS = ProductManifestSchema.parse({
  ...NOTES,
  id: 'atlas',
  domains: {
    local: { port: 8815, vitePort: 5183 },
    staging: {
      apex: 'https://atlas-staging.dev',
      wildcard: '*.atlas-staging.dev',
      trustSubdomainOrigins: true,
      extraTrustedOrigins: [],
    },
    production: {
      apex: 'https://atlas.dev',
      wildcard: '*.atlas.dev',
      trustSubdomainOrigins: true,
      extraTrustedOrigins: [],
    },
  },
  auth: {
    ...NOTES.auth,
    realm: 'atlas',
    signIn: { mode: 'allowlist', ownerEmailEnvVar: 'ATLAS_OWNER_EMAILS' },
    cookieStrategy: 'shared-domain',
    rpIdRule: 'base-domain',
  },
});
const ATLAS_USER = 'subdomain-user@example.com';
const atlasEnv = overlaid({
  ENVIRONMENT: 'production',
  AUTH_DB_ATLAS: baseEnv.AUTH_DB_NOTES,
  ATLAS_OWNER_EMAILS: ATLAS_USER,
} as Partial<Env>);

describe('buildAuthOptions — a custom-domain product', () => {
  it('derives the realm from the manifest (production)', () => {
    const opts = buildAuthOptions(atlasEnv, ATLAS);
    expect(opts.baseURL).toBe('https://atlas.dev');
    expect(opts.basePath).toBe('/api/auth');
    // Origin form, so the wildcard covers subdomains: `https://*.atlas.dev`.
    expect(opts.trustedOrigins).toEqual(['https://atlas.dev', 'https://*.atlas.dev']);
    const attrs = opts.advanced.defaultCookieAttributes as Record<string, unknown>;
    expect(attrs.domain).toBe('.atlas.dev');
    expect(attrs.sameSite).toBe('lax');
    expect(attrs.httpOnly).toBe(true);
  });

  it('installs the sign-in guard and no redeem hook (allowlist: nothing to redeem)', () => {
    const opts = buildAuthOptions(atlasEnv, ATLAS);
    expect((opts.hooks as Record<string, unknown>).before).toBeDefined();
    expect((opts.hooks as Record<string, unknown>).after).toBeUndefined();
  });
});

// Only Better Auth's own matcher can say whether the origin list admits a subdomain host.
// The `Cookie:` header matters: `validateOrigin` skips cookieless requests on most endpoints.
// The magic-link send also checks a cookieless request that carries an `Origin` header.

async function atlasMagicLinkSend(origin: string | null, withCookie: boolean): Promise<Response> {
  const auth = createAuth(atlasEnv, ATLAS);
  return auth.handler(
    new Request('https://atlas.dev/api/auth/sign-in/magic-link', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(origin ? { Origin: origin } : {}),
        ...(withCookie ? { Cookie: 'probe=1' } : {}),
      },
      body: JSON.stringify({ email: ATLAS_USER, callbackURL: '/' }),
    })
  );
}

describe('trusted subdomain origins', () => {
  it('accepts a subdomain as a trusted origin', async () => {
    const res = await atlasMagicLinkSend('https://acme.atlas.dev', true);
    expect(res.status).not.toBe(403);
    expect(await res.clone().text()).not.toContain('INVALID_ORIGIN');
  });

  it('accepts the apex, unchanged by the wildcard', async () => {
    const res = await atlasMagicLinkSend('https://atlas.dev', true);
    expect(res.status).not.toBe(403);
  });

  it('still REJECTS a foreign origin — the wildcard did not open the door', async () => {
    const res = await atlasMagicLinkSend('https://not-atlas.example.com', true);
    expect(res.status).toBe(403);
    expect(await res.text()).toContain('INVALID_ORIGIN');
  });

  it('still REJECTS the http:// form of a subdomain (origin-form pattern pins the scheme)', async () => {
    const res = await atlasMagicLinkSend('http://acme.atlas.dev', true);
    expect(res.status).toBe(403);
    expect(await res.text()).toContain('INVALID_ORIGIN');
  });

  it('REJECTS a foreign origin on the magic-link send even without a cookie', async () => {
    // Better Auth's `formCsrfMiddleware` checks any cookieless request that names an origin.
    const res = await atlasMagicLinkSend('https://not-atlas.example.com', false);
    expect(res.status).toBe(403);
    expect(await res.text()).toContain('INVALID_ORIGIN');
  });

  it('skips the origin check when the request carries neither a cookie nor an origin', async () => {
    // A header-less client has no origin to check; this is what a bare curl exercises.
    const res = await atlasMagicLinkSend(null, false);
    expect(res.status).not.toBe(403);
  });
});

// ---------------------------------------------------------------------------
// buildAuthOptions — matched manifest product (host-only realm) shape
// ---------------------------------------------------------------------------

describe('buildAuthOptions — matched manifest product (notes, host-only)', () => {
  it('uses the product apex for baseURL and its own trusted origins', () => {
    const opts = buildAuthOptions(prodEnv, NOTES);
    expect(opts.baseURL).toBe(NOTES_PROD_ORIGIN);
    // Production notes trusts only its apex.
    expect(opts.trustedOrigins).toEqual([NOTES_PROD_ORIGIN]);
  });

  it('omits the cookie Domain attribute on a host-only realm', () => {
    // A `Domain=` cookie would reach every sibling subdomain; the host-only strategy prevents that.
    const opts = buildAuthOptions(prodEnv, NOTES);
    const attrs = opts.advanced.defaultCookieAttributes as Record<string, unknown>;
    expect(attrs.domain).toBeUndefined();
    expect(attrs.sameSite).toBe('lax');
    expect(attrs.httpOnly).toBe(true);
    expect(attrs.path).toBe('/');
  });
});

describe('buildAuthOptions — no product signs up openly', () => {
  it.each(PRODUCTS.map((product) => [product.id, product] as const))(
    '%s gets the sign-in guard',
    (_id, product) => {
      const opts = buildAuthOptions(prodEnv, product);
      expect((opts.hooks as Record<string, unknown>).before).toBeDefined();
    }
  );
});

async function magicLinkSend(
  auth: ReturnType<typeof createAuth>,
  email: string,
  origin = NOTES_PROD_ORIGIN
): Promise<Response> {
  return auth.handler(
    new Request(`${origin}/api/auth/sign-in/magic-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ email, callbackURL: '/' }),
    })
  );
}

// An allowlist product refuses a non-owner outright; invite-only answers everyone alike.
const GUARDED = productFixture('guarded', {
  auth: { signIn: { mode: 'allowlist', ownerEmailEnvVar: 'GUARDED_OWNER_EMAILS' } },
});
const GUARDED_ORIGIN = new URL(GUARDED.domains.production.apex).origin;
const guardedEnv = (owners: string | undefined) =>
  overlaid({
    ENVIRONMENT: 'production',
    AUTH_DB_GUARDED: baseEnv.AUTH_DB_NOTES,
    GUARDED_OWNER_EMAILS: owners,
  } as Partial<Env>);

describe('allowlist sign-in guard', () => {
  it('rejects a non-owner email with 403 and sends nothing', async () => {
    const auth = createAuth(guardedEnv(OWNER_EMAIL), GUARDED);
    const res = await magicLinkSend(auth, 'intruder@example.com', GUARDED_ORIGIN);
    expect(res.status).toBe(403);
    expect(sentEmails).toHaveLength(0);
  });

  it('lets the owner email through', async () => {
    const auth = createAuth(guardedEnv(OWNER_EMAIL), GUARDED);
    const res = await magicLinkSend(auth, OWNER_EMAIL, GUARDED_ORIGIN);
    expect(res.status).toBe(200);
    expect(sentEmails).toHaveLength(1);
  });

  it('fails closed when the owner var is unset — nobody signs in on the origin', async () => {
    const auth = createAuth(guardedEnv(undefined), GUARDED);
    const res = await magicLinkSend(auth, OWNER_EMAIL, GUARDED_ORIGIN);
    expect(res.status).toBe(403);
    expect(sentEmails).toHaveLength(0);
  });
});

describe('invite-only sign-in (notes)', () => {
  it('answers a non-owner exactly like the owner, and sends the non-owner nothing', async () => {
    const auth = createAuth(prodEnv, NOTES);
    const res = await magicLinkSend(auth, 'intruder@example.com');
    // A 403 here would tell a prober who is a member.
    expect(res.status).toBe(200);
    expect(sentEmails).toHaveLength(0);
  });

  it('lets the owner email through (magic link sent on the product origin)', async () => {
    const auth = createAuth(prodEnv, NOTES);
    const res = await magicLinkSend(auth, OWNER_EMAIL);
    expect(res.status).toBe(200);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toBe(OWNER_EMAIL);
    // The emailed link must live on the product origin (per-instance baseURL).
    expect(sentEmails[0].html).toContain(`${NOTES_PROD_ORIGIN}/api/auth/magic-link/verify`);
  });

  it('is case-insensitive on the owner email', async () => {
    const auth = createAuth(prodEnv, NOTES);
    const res = await magicLinkSend(auth, 'Owner@Example.COM');
    expect(res.status).toBe(200);
    expect(sentEmails).toHaveLength(1);
  });

  it('fails closed when the owner var is unset — nothing is sent, even to the owner', async () => {
    const auth = createAuth(
      overlaid({ ENVIRONMENT: 'production', NOTES_OWNER_EMAILS: undefined }),
      NOTES
    );
    const res = await magicLinkSend(auth, OWNER_EMAIL);
    expect(res.status).toBe(200);
    expect(sentEmails).toHaveLength(0);
  });

  it('passes email-less requests through (session reads still work)', async () => {
    const auth = createAuth(prodEnv, NOTES);
    const res = await auth.handler(
      new Request(`${NOTES_PROD_ORIGIN}/api/auth/get-session`, {
        headers: { Origin: NOTES_PROD_ORIGIN },
      })
    );
    // No session cookie gives a null session, and not the guard's 403.
    expect(res.status).not.toBe(403);
  });
});

describe('a magic-link reply never depends on who asked', () => {
  const STRANGER = 'intruder@example.com';

  async function replies(requestEnv: Env) {
    const out = [];
    for (const email of [OWNER_EMAIL, STRANGER]) {
      const res = await magicLinkSend(createAuth(requestEnv, NOTES), email);
      out.push({ status: res.status, body: await res.text() });
    }
    return out;
  }

  it.each([
    ['no binding', { EMAIL: undefined }],
    ['no sender address', { EMAIL_FROM: undefined }],
  ])('refuses everyone alike with %s', async (_label, missing) => {
    const [owner, stranger] = await replies(overlaid({ ENVIRONMENT: 'production', ...missing }));
    expect(owner.status).toBe(503);
    expect(owner).toEqual(stranger);
  });

  it('answers alike when the send fails, and logs the failure without the address', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = {
      send: () => Promise.reject(new Error(`cannot deliver to ${OWNER_EMAIL}`)),
    } as unknown as SendEmail;
    const [owner, stranger] = await replies(
      overlaid({ ENVIRONMENT: 'production', EMAIL: failing })
    );
    expect(owner.status).toBe(200);
    expect(owner).toEqual(stranger);
    await vi.waitFor(() =>
      expect(error.mock.calls.flat().join()).toContain('auth_email_send_failed')
    );
    expect(error.mock.calls.flat().join()).not.toContain(OWNER_EMAIL);
    error.mockRestore();
  });

  it('answers without waiting for the send', async () => {
    // Settled at the end: a send left pending keeps the test worker from shutting down.
    let finish = () => {};
    const sending = new Promise<void>((resolve) => (finish = resolve));
    const pending = { send: () => sending } as unknown as SendEmail;
    const auth = createAuth(overlaid({ ENVIRONMENT: 'production', EMAIL: pending }), NOTES);
    expect((await magicLinkSend(auth, OWNER_EMAIL)).status).toBe(200);
    finish();
  });
});

describe('a revoked invitee cannot open a new session', () => {
  const GUEST = 'revoked-guest@example.com';
  const db = baseEnv.AUTH_DB_NOTES!;
  const policy = {
    realm: 'notes',
    database: db,
    owners: [OWNER_EMAIL],
    mode: 'invite-only' as const,
  };

  async function inviteGuest(): Promise<string> {
    const { row } = await createInvitation(db, {
      email: GUEST,
      invitedBy: OWNER_EMAIL,
      ttlHours: 1,
      now: new Date(),
      id: crypto.randomUUID(),
    });
    return row.id;
  }

  async function verifySentLink(auth: ReturnType<typeof createAuth>): Promise<Response> {
    const link = /href="([^"]*)"/.exec(sentEmails[0].html);
    const url = new URL(link![1].replaceAll('&amp;', '&'));
    url.searchParams.delete('callbackURL');
    return auth.handler(new Request(url));
  }

  beforeEach(async () => {
    await db.prepare('DELETE FROM sign_in_invitation').run();
    await db.prepare('DELETE FROM session').run();
    await db.prepare('DELETE FROM "user" WHERE email = ?').bind(GUEST).run();
  });

  it('refuses a magic link mailed before the revocation', async () => {
    const id = await inviteGuest();
    const auth = createAuth(prodEnv, NOTES);
    await magicLinkSend(auth, GUEST);
    await revokeInvitation(db, id, new Date());

    const res = await verifySentLink(auth);
    expect(res.status).toBe(403);
    expect(res.headers.getSetCookie().join()).not.toContain('session_token=');
    expect(await db.prepare('SELECT id FROM session').first()).toBeNull();
  });

  it('refuses the session a passkey asks for, even while another isolate caches the yes', async () => {
    const id = await inviteGuest();
    const auth = createAuth(prodEnv, NOTES);
    await magicLinkSend(auth, GUEST);
    expect((await verifySentLink(auth)).status).toBe(200);
    const user = await db
      .prepare('SELECT id FROM "user" WHERE email = ?')
      .bind(GUEST)
      .first<{ id: string }>();
    await db.prepare('DELETE FROM session').run();

    // The call `/passkey/verify-authentication` makes once the assertion verifies.
    const { internalAdapter } = await auth.$context;
    expect(await internalAdapter.createSession(user!.id)).toBeTruthy();

    expect(await isSignInAuthorized(policy, GUEST)).toBe(true);
    await revokeInvitation(db, id, new Date());
    await db.prepare('DELETE FROM session').run();
    expect(await isSignInAuthorized(policy, GUEST)).toBe(true);

    await expect(internalAdapter.createSession(user!.id)).rejects.toThrow(/not available/);
    expect(await db.prepare('SELECT id FROM session').first()).toBeNull();
  });
});

// Host-only cookies are `__Host-` prefixed, which a sibling subdomain cannot set.

describe('cookieNaming — one rule for Better Auth and the test-login setter', () => {
  it('prefixes a host-only realm with __Host- in production only', () => {
    expect(cookieNaming('notes', 'production', null)).toEqual({
      cookiePrefix: '__Host-notes',
      useSecureCookies: false,
      secure: true,
      sessionCookieName: '__Host-notes.session_token',
    });
    expect(cookieNaming('notes', 'staging', null)).toEqual({
      cookiePrefix: 'notes',
      useSecureCookies: true,
      secure: true,
      sessionCookieName: '__Secure-notes.session_token',
    });
    expect(cookieNaming('notes', 'local', null)).toEqual({
      cookiePrefix: 'notes',
      useSecureCookies: false,
      secure: false,
      sessionCookieName: 'notes.session_token',
    });
  });

  it('keeps __Secure- for a realm whose cookie carries a Domain: __Host- forbids one', () => {
    expect(cookieNaming('atlas', 'production', '.atlas.dev')).toEqual({
      cookiePrefix: 'atlas',
      useSecureCookies: true,
      secure: true,
      sessionCookieName: '__Secure-atlas.session_token',
    });
  });

  it('treats an unknown ENVIRONMENT as production, the strictest mapping', () => {
    expect(cookieNaming('notes', undefined, null).sessionCookieName).toBe(
      '__Host-notes.session_token'
    );
  });
});

describe('a production magic-link sign-in sets __Host- cookies the instance reads back', () => {
  async function signIn(): Promise<{ setCookies: string[]; auth: ReturnType<typeof createAuth> }> {
    const auth = createAuth(prodEnv, NOTES);
    expect((await magicLinkSend(auth, OWNER_EMAIL)).status).toBe(200);
    const link = /href="([^"]*\/api\/auth\/magic-link\/verify[^"]*)"/.exec(sentEmails[0].html);
    expect(link).not.toBeNull();
    // Without a `callbackURL` the verify endpoint answers JSON, not a redirect.
    const url = new URL(link![1].replaceAll('&amp;', '&'));
    url.searchParams.delete('callbackURL');
    const verify = await auth.handler(new Request(url));
    expect(verify.status).toBe(200);
    return { setCookies: verify.headers.getSetCookie(), auth };
  }

  it('names every cookie __Host-notes.*, Secure, Path=/, with no Domain', async () => {
    const { setCookies } = await signIn();
    expect(setCookies.length).toBeGreaterThan(0);
    expect(setCookies.some((c) => c.startsWith('__Host-notes.session_token='))).toBe(true);
    for (const cookie of setCookies) {
      expect(cookie).toMatch(/^__Host-notes\./);
      expect(cookie).toMatch(/;\s*Secure/i);
      expect(cookie).toMatch(/;\s*Path=\/(;|$)/i);
      expect(cookie).not.toMatch(/;\s*Domain=/i);
    }
  });

  it('reads the session back by the new name', async () => {
    const { setCookies, auth } = await signIn();
    const res = await auth.handler(
      new Request(`${NOTES_PROD_ORIGIN}/api/auth/get-session`, {
        headers: {
          Origin: NOTES_PROD_ORIGIN,
          Cookie: setCookies.map((c) => c.split(';')[0]).join('; '),
        },
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user?: { email?: string } } | null;
    expect(body?.user?.email).toBe(OWNER_EMAIL);
  });

  it('does not read a session offered under the __Secure- name', async () => {
    const { setCookies, auth } = await signIn();
    const renamed = setCookies
      .map((c) => c.split(';')[0].replace(/^__Host-/, '__Secure-'))
      .join('; ');
    const res = await auth.handler(
      new Request(`${NOTES_PROD_ORIGIN}/api/auth/get-session`, {
        headers: { Origin: NOTES_PROD_ORIGIN, Cookie: renamed },
      })
    );
    expect(await res.json()).toBeNull();
  });
});

// Full-gateway cases use the local apex, since the global env is `ENVIRONMENT='local'`.

async function gatewayMagicLinkSend(email: string, forwardedHost?: string): Promise<Response> {
  return exports.default.fetch('http://localhost/auth/sign-in/magic-link', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(forwardedHost ? { 'X-Forwarded-Host': forwardedHost } : {}),
    },
    body: JSON.stringify({ email, callbackURL: '/' }),
  });
}

describe('gateway integration — per-origin magic-link minting', () => {
  // These drive the real worker, so its own `send_email` binding is out of reach here.
  beforeAll(async () => {
    // The first fetch pays the full module-graph import; warm it so the timeout is not hit.
    await exports.default.fetch('http://localhost/health');
  }, 120_000);

  it("sends the owner's link when X-Forwarded-Host is a manifest host", async () => {
    const res = await gatewayMagicLinkSend(OWNER_EMAIL, NOTES_LOCAL_HOST);
    expect(res.status).toBe(200);
  });

  it('answers a non-owner on the invite-only origin as it answers the owner', async () => {
    const res = await gatewayMagicLinkSend('intruder@example.com', NOTES_LOCAL_HOST);
    expect(res.status).toBe(200);
  });

  it('refuses a forged or absent X-Forwarded-Host', async () => {
    for (const host of ['evil.com', undefined, 'localhost:8797']) {
      const res = await gatewayMagicLinkSend('anyone@example.com', host);
      expect(res.status).toBe(421);
      expect(await res.json()).toEqual({ error: 'unknown_product' });
    }
  });
});
