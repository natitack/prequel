import { describe, it, expect } from 'vitest';
import {
  LOCAL_FRONT_DOOR_PORT,
  PRODUCTS,
  PRODUCT_IDS,
  getProduct,
  realmsInUse,
  productsByRealm,
  authDbBindingName,
  assertCoherentRealms,
  matchProduct,
  deriveAuthConfig,
  authDescriptor,
  registrableDomain,
  workersDevApex,
  ProductManifestSchema,
  SignInPolicySchema,
} from '../src/index.js';
import { LEDGER, LEDGER_INPUT, atlas, probe, withAuth } from './fixtures.js';

/**
 * These assertions pin what the manifest derives for each auth shape. The gateway builds every
 * auth instance from these derivations. The registry's own product is `notes`; every other
 * shape is a fixture from `./fixtures.ts`.
 */

const NOTES_PRODUCTION_HOST = new URL(workersDevApex('notes-app')).host;
const NOTES_STAGING_HOST = new URL(workersDevApex('notes-app-staging')).host;

describe('registry invariants', () => {
  it('validates every product against the schema', () => {
    for (const product of PRODUCTS) {
      expect(() => ProductManifestSchema.parse(product)).not.toThrow();
    }
  });

  it('has no default product: the schema drops an isDefault field', () => {
    for (const product of PRODUCTS) {
      expect(product).not.toHaveProperty('isDefault');
      expect(ProductManifestSchema.parse({ ...product, isDefault: true })).not.toHaveProperty(
        'isDefault'
      );
    }
  });

  // Invariants, not a census: a `toEqual([...])` on the product list would make every new
  // product a red build, while the load-time invariants in registry.ts already reject a bad
  // registration.
  it('exposes one unique id per product', () => {
    expect(PRODUCT_IDS).toHaveLength(PRODUCTS.length);
    expect(new Set(PRODUCT_IDS).size).toBe(PRODUCT_IDS.length);
    expect(PRODUCT_IDS).toEqual(PRODUCTS.map((p) => p.id));
    expect(PRODUCT_IDS).toContain('notes');
  });

  it('getProduct returns a known product and throws on an unknown id', () => {
    expect(getProduct('notes').name).toBe('Notes');
    expect(getProduct('notes').frontendWorker).toBe('notes-app-worker');
    expect(() => getProduct('nope')).toThrow(/unknown product id/);
  });
});

describe('realms — the identity-isolation boundary', () => {
  it('exposes every realm in use, each once, in first-seen order', () => {
    const declared = [...new Set(PRODUCTS.map((p) => p.auth.realm))];
    expect(realmsInUse()).toEqual(declared);
    expect(realmsInUse()).toContain('notes');
  });

  it('groups products by realm, losing none', () => {
    const byRealm = productsByRealm();
    expect([...byRealm.keys()]).toEqual(realmsInUse());
    expect(
      [...byRealm.values()]
        .flat()
        .map((p) => p.id)
        .sort()
    ).toEqual(PRODUCTS.map((p) => p.id).sort());
    for (const [realm, group] of byRealm) {
      for (const product of group) expect(product.auth.realm).toBe(realm);
    }
    expect(byRealm.get('notes')?.map((p) => p.id)).toEqual(['notes']);
  });

  it('authDbBindingName slugs every realm into AUTH_DB_<REALM>', () => {
    expect(authDbBindingName('notes')).toBe('AUTH_DB_NOTES');
    expect(authDbBindingName('ledger')).toBe('AUTH_DB_LEDGER');
    // Hyphens normalize to underscores so the binding name is env-key-safe.
    expect(authDbBindingName('multi-word')).toBe('AUTH_DB_MULTI_WORD');
  });
});

describe('assertCoherentRealms — coupling must be coherent', () => {
  it('passes for the real registry', () => {
    expect(() => assertCoherentRealms(PRODUCTS)).not.toThrow();
  });

  it('passes for products in distinct realms, whatever their policies', () => {
    expect(() => assertCoherentRealms([LEDGER, atlas(), probe()])).not.toThrow();
  });

  it('passes when two products share a realm with an identical auth policy', () => {
    const twin = withAuth(LEDGER, {}, 'ledger-twin');
    expect(() => assertCoherentRealms([LEDGER, twin])).not.toThrow();
  });

  it('passes when coupled products list the same plugins in another order', () => {
    const reordered = withAuth(
      LEDGER,
      { plugins: ['emailOTP', 'magicLink', 'passkey'] },
      'ledger-twin'
    );
    expect(() => assertCoherentRealms([LEDGER, reordered])).not.toThrow();
  });

  it('throws when two products share a realm but diverge on cookie strategy', () => {
    const drifted = withAuth(LEDGER, { cookieStrategy: 'shared-domain' }, 'ledger-drift');
    expect(() => assertCoherentRealms([LEDGER, drifted])).toThrow(/share realm "ledger"/);
  });

  it('throws when two products share a realm but diverge on rpID rule', () => {
    const drifted = withAuth(LEDGER, { rpIdRule: 'base-domain' }, 'ledger-drift');
    expect(() => assertCoherentRealms([LEDGER, drifted])).toThrow(/divergent auth policy/);
  });

  it('throws when coupled products declare different owner env vars', () => {
    const a = withAuth(
      LEDGER,
      { signIn: { mode: 'allowlist', ownerEmailEnvVar: 'OWNER_A' } },
      'ledger-a'
    );
    const b = withAuth(
      LEDGER,
      { signIn: { mode: 'allowlist', ownerEmailEnvVar: 'OWNER_B' } },
      'ledger-b'
    );
    expect(() => assertCoherentRealms([a, b])).toThrow(/divergent auth policy/);
  });

  it('throws when coupled products declare different plugin sets', () => {
    const a = withAuth(LEDGER, { plugins: ['passkey', 'magicLink'] }, 'ledger-a');
    const b = withAuth(LEDGER, { plugins: ['passkey'] }, 'ledger-b');
    expect(() => assertCoherentRealms([a, b])).toThrow(/divergent auth policy/);
  });
});

describe('realm schema — binding-safe slug', () => {
  it('accepts a lowercase hyphenated slug', () => {
    expect(withAuth(LEDGER, { realm: 'ledger-two' }).auth.realm).toBe('ledger-two');
  });

  it('rejects uppercase, underscores, or a leading non-letter', () => {
    for (const bad of ['Ledger', 'ledger_app', '2fa', '-ledger']) {
      expect(() => withAuth(LEDGER, { realm: bad })).toThrow();
    }
  });
});

describe('matchProduct — no host, no product', () => {
  it('names the product by its apex host per environment', () => {
    expect(matchProduct(NOTES_PRODUCTION_HOST, 'production')?.id).toBe('notes');
    expect(matchProduct(NOTES_STAGING_HOST, 'staging')?.id).toBe('notes');
    expect(matchProduct(`notes.localhost:${LOCAL_FRONT_DOOR_PORT}`, 'local')?.id).toBe('notes');
    expect(matchProduct(`notes.s2.localhost:${LOCAL_FRONT_DOOR_PORT}`, 'local')?.id).toBe('notes');
  });

  it('returns null, never a fallback, for an absent, unlisted or wrong-environment host', () => {
    for (const host of [null, undefined, '', '   ', 'evil.example.com']) {
      expect(matchProduct(host, 'production')).toBeNull();
    }
    expect(matchProduct(NOTES_PRODUCTION_HOST, 'staging')).toBeNull();
    expect(matchProduct(NOTES_STAGING_HOST, 'production')).toBeNull();
  });
});

describe('deriveAuthConfig — a custom-domain product (shared-domain realm)', () => {
  it('production derives the apex, a base-domain rpID and a leading-dot cookie Domain', () => {
    const cfg = deriveAuthConfig(atlas(), 'production');
    expect(cfg.baseURL).toBe('https://app.example.com');
    expect(cfg.authOrigin).toBe('https://app.example.com');
    expect(cfg.origin).toBe('https://app.example.com');
    expect(cfg.rpID).toBe('example.com');
    expect(cfg.cookieDomain).toBe('.example.com');
    expect(cfg.owners).toEqual([]);
    expect(cfg.trustedOrigins).toEqual(['https://app.example.com', 'https://*.example.com']);
  });

  it('staging derives the same shape on the staging zone', () => {
    const cfg = deriveAuthConfig(atlas(), 'staging');
    expect(cfg.baseURL).toBe('https://app.example.net');
    expect(cfg.rpID).toBe('example.net');
    expect(cfg.cookieDomain).toBe('.example.net');
    expect(cfg.trustedOrigins).toEqual(['https://app.example.net', 'https://*.example.net']);
  });

  // Wildcard hosts are the sign-in origins. The origin form matters: a pattern without `://`
  // would trust `http://` too.
  it('trusts the wildcard in ORIGIN form, so the scheme is pinned', () => {
    for (const env of ['staging', 'production'] as const) {
      const trusted = deriveAuthConfig(atlas(), env).trustedOrigins;
      expect(trusted.filter((o) => o.includes('*'))).toHaveLength(1);
      expect(trusted.filter((o) => o.includes('*') && !o.includes('://'))).toEqual([]);
    }
  });

  it('routes a wildcard without trusting it when trustSubdomainOrigins is false', () => {
    for (const env of ['staging', 'production'] as const) {
      const cfg = deriveAuthConfig(atlas(false), env);
      expect(cfg.trustedOrigins).toEqual([atlas(false).domains[env].apex]);
    }
  });

  it('local uses host-only cookies, a <id>.localhost rpID, and no wildcard', () => {
    const cfg = deriveAuthConfig(atlas(), 'local');
    expect(cfg.baseURL).toBe(`http://atlas.localhost:${LOCAL_FRONT_DOOR_PORT}`);
    // base-domain rpID: `localhost` is a public suffix, so the registrable
    // domain of `atlas.localhost` is the host itself.
    expect(cfg.rpID).toBe('atlas.localhost');
    expect(cfg.cookieDomain).toBeNull();
    expect(cfg.trustedOrigins).toEqual([
      `http://atlas.localhost:${LOCAL_FRONT_DOOR_PORT}`,
      `http://atlas-vite.localhost:${LOCAL_FRONT_DOOR_PORT}`,
    ]);
  });
});

// Feeding the wildcard into `trustedOrigins` needs a per-domain flag and a wildcard domain.
// No registered product sets either, and this pins that: a wider rule would show here.
describe('deriveAuthConfig — trustedOrigins across every product and env', () => {
  const ALL = ['local', 'staging', 'production'] as const;

  it('gives every product exactly its apex plus its declared extras', () => {
    for (const product of [...PRODUCTS, LEDGER, probe()]) {
      for (const env of ALL) {
        const domain = product.domains[env];
        expect(domain.wildcard).toBeUndefined();
        expect(deriveAuthConfig(product, env).trustedOrigins).toEqual([
          domain.apex,
          ...domain.extraTrustedOrigins,
        ]);
      }
    }
  });
});

describe('deriveAuthConfig — a dev slot moves the local origins, and only those', () => {
  const SLOT_1 = { localSlot: 1 };

  it("gives slot 1's notes its own apex, rpID and Vite origin", () => {
    const cfg = deriveAuthConfig(getProduct('notes'), 'local', {}, SLOT_1);
    expect(cfg.baseURL).toBe(`http://notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`);
    expect(cfg.authOrigin).toBe(`http://notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`);
    expect(cfg.origin).toBe(`http://notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`);
    // full-host rpID: a passkey registered on one slot is not offered on another.
    expect(cfg.rpID).toBe('notes.s1.localhost');
    expect(cfg.cookieDomain).toBeNull();
    expect(cfg.trustedOrigins).toEqual([
      `http://notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`,
      `http://notes-vite.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`,
    ]);
  });

  it('is the identity on slot 0, and outside local on any slot', () => {
    for (const product of [...PRODUCTS, LEDGER, atlas()]) {
      expect(deriveAuthConfig(product, 'local', {}, { localSlot: 0 })).toEqual(
        deriveAuthConfig(product, 'local')
      );
      for (const env of ['staging', 'production'] as const) {
        expect(deriveAuthConfig(product, env, {}, SLOT_1)).toEqual(deriveAuthConfig(product, env));
      }
    }
  });
});

describe('deriveAuthConfig — notes (invite-only, host-only, on workers.dev)', () => {
  it('production scopes the passkey and the cookie to the full workers.dev host', () => {
    const cfg = deriveAuthConfig(getProduct('notes'), 'production', {
      NOTES_OWNER_EMAILS: 'owner@example.com',
    });
    expect(cfg.baseURL).toBe(workersDevApex('notes-app'));
    // workers.dev is on the Public Suffix List: a base-domain rpID or a shared cookie would
    // reach every other account's workers.
    expect(cfg.rpID).toBe(NOTES_PRODUCTION_HOST);
    expect(cfg.cookieDomain).toBeNull();
    expect(cfg.owners).toEqual(['owner@example.com']);
  });

  it('staging does the same on its own host', () => {
    const cfg = deriveAuthConfig(getProduct('notes'), 'staging');
    expect(cfg.baseURL).toBe(workersDevApex('notes-app-staging'));
    expect(cfg.rpID).toBe(NOTES_STAGING_HOST);
    expect(cfg.cookieDomain).toBeNull();
  });
});

describe('deriveAuthConfig — an allowlist product on a custom subdomain (host-only)', () => {
  it('production scopes the rpID to the full host and sets no cookie Domain', () => {
    const cfg = deriveAuthConfig(LEDGER, 'production', {
      LEDGER_OWNER_EMAILS: 'owner@example.com',
    });
    expect(cfg.baseURL).toBe('https://ledger.example.com');
    // full-host rpID: example.com would share passkey scope with every sibling subdomain.
    expect(cfg.rpID).toBe('ledger.example.com');
    expect(cfg.cookieDomain).toBeNull();
    expect(cfg.owners).toEqual(['owner@example.com']);
  });

  it('parses a CSV of owners, lower-casing and trimming, and tolerates an unset var', () => {
    const withOwners = deriveAuthConfig(LEDGER, 'staging', {
      LEDGER_OWNER_EMAILS: '  Owner@Example.com , Second@Example.com ',
    });
    expect(withOwners.owners).toEqual(['owner@example.com', 'second@example.com']);

    // Fails closed: an unset var is an empty owner list.
    expect(deriveAuthConfig(LEDGER, 'staging').owners).toEqual([]);
  });

  it('reads only its own owner var', () => {
    const cfg = deriveAuthConfig(LEDGER, 'production', { NOTES_OWNER_EMAILS: 'o@example.com' });
    expect(cfg.owners).toEqual([]);
  });
});

describe('deriveAuthConfig — override escape hatches and edge cases', () => {
  it('rpIdOverride wins over the derivation rule', () => {
    const cfg = deriveAuthConfig(
      withAuth(LEDGER, { rpIdOverride: 'custom.example.com' }),
      'production',
      {
        LEDGER_OWNER_EMAILS: 'o@e.com',
      }
    );
    expect(cfg.rpID).toBe('custom.example.com');
  });

  it('cookieDomainOverride wins for shared-domain cookies', () => {
    const cfg = deriveAuthConfig(
      withAuth(LEDGER, {
        cookieStrategy: 'shared-domain',
        cookieDomainOverride: '.override.example.com',
      }),
      'production',
      { LEDGER_OWNER_EMAILS: 'o@e.com' }
    );
    expect(cfg.cookieDomain).toBe('.override.example.com');
  });

  it('cookieDomainOverride is ignored for host-only cookies', () => {
    const cfg = deriveAuthConfig(
      withAuth(LEDGER, { cookieDomainOverride: '.override.example.com' }),
      'production'
    );
    expect(cfg.cookieDomain).toBeNull();
  });
});

describe('deriveAuthConfig — per-product email', () => {
  it('falls back to the global EMAIL_FROM when no auth.email is declared', () => {
    for (const product of [getProduct('notes'), LEDGER]) {
      const cfg = deriveAuthConfig(product, 'production', { EMAIL_FROM: 'noreply@example.dev' });
      expect(cfg.email).toEqual({ from: 'noreply@example.dev', replyTo: undefined });
    }
  });

  it('resolves a product-specific From / Reply-To from the named env vars', () => {
    const product = withAuth(LEDGER, {
      email: { fromEnvVar: 'LEDGER_EMAIL_FROM', replyToEnvVar: 'LEDGER_EMAIL_REPLY_TO' },
    });
    const cfg = deriveAuthConfig(product, 'production', {
      LEDGER_EMAIL_FROM: 'ledger@my-other-domain.com',
      LEDGER_EMAIL_REPLY_TO: 'support@my-other-domain.com',
      // The global value must lose when the product var is set.
      EMAIL_FROM: 'noreply@example.dev',
    });
    expect(cfg.email).toEqual({
      from: 'ledger@my-other-domain.com',
      replyTo: 'support@my-other-domain.com',
    });
  });

  it('falls back to EMAIL_FROM when the product From var is declared but unset', () => {
    const product = withAuth(LEDGER, { email: { fromEnvVar: 'LEDGER_EMAIL_FROM' } });
    const cfg = deriveAuthConfig(product, 'production', { EMAIL_FROM: 'noreply@example.dev' });
    expect(cfg.email.from).toBe('noreply@example.dev');
  });

  it('carries no provider key — delivery is the account-level send_email binding', () => {
    // Cloudflare Email Sending has no per-product key, so the config exposes only addresses.
    const product = withAuth(LEDGER, { email: { fromEnvVar: 'LEDGER_EMAIL_FROM' } });
    const cfg = deriveAuthConfig(product, 'production', {
      LEDGER_EMAIL_FROM: 'ledger@my-other-domain.com',
    });
    expect(cfg.email.from).toBe('ledger@my-other-domain.com');
    expect(Object.keys(cfg.email).sort()).toEqual(['from', 'replyTo']);
  });
});

describe('SignInPolicy — owner-only is a deprecated alias for allowlist', () => {
  it('normalizes the legacy owner-only literal to allowlist on parse', () => {
    const parsed = SignInPolicySchema.parse({
      mode: 'owner-only',
      ownerEmailEnvVar: 'SOME_OWNER_VAR',
    });
    expect(parsed).toEqual({ mode: 'allowlist', ownerEmailEnvVar: 'SOME_OWNER_VAR' });
  });

  it('normalizes it inside a whole product manifest too', () => {
    const product = ProductManifestSchema.parse({
      ...LEDGER_INPUT,
      auth: {
        ...LEDGER_INPUT.auth,
        signIn: { mode: 'owner-only', ownerEmailEnvVar: 'LEDGER_OWNER_EMAILS' },
      },
    });
    expect(product.auth.signIn).toEqual({
      mode: 'allowlist',
      ownerEmailEnvVar: 'LEDGER_OWNER_EMAILS',
    });
  });

  it('parses the notes product file to its declared invite-only mode', () => {
    expect(getProduct('notes').auth.signIn).toEqual({
      mode: 'invite-only',
      ownerEmailEnvVar: 'NOTES_OWNER_EMAILS',
    });
  });

  it('still requires ownerEmailEnvVar for the aliased owner-only form', () => {
    expect(() => SignInPolicySchema.parse({ mode: 'owner-only' })).toThrow();
  });
});

describe('SignInPolicy — no product may sign up openly', () => {
  it('rejects open-signup, with or without an owner var', () => {
    expect(() => SignInPolicySchema.parse({ mode: 'open-signup' })).toThrow();
    expect(() =>
      SignInPolicySchema.parse({ mode: 'open-signup', ownerEmailEnvVar: 'ANY_OWNER_EMAILS' })
    ).toThrow();
  });

  it('rejects a product manifest that declares it', () => {
    expect(() =>
      ProductManifestSchema.parse({
        ...LEDGER_INPUT,
        auth: { ...LEDGER_INPUT.auth, signIn: { mode: 'open-signup' } },
      })
    ).toThrow(/signIn/);
  });

  it('gives every registered product an owner allow-list var', () => {
    for (const product of PRODUCTS) {
      expect(['allowlist', 'invite-only']).toContain(product.auth.signIn.mode);
      expect(product.auth.signIn.ownerEmailEnvVar).toMatch(/^[A-Z][A-Z0-9_]*$/);
    }
  });
});

describe('authDescriptor — client-safe sign-in descriptor', () => {
  it('maps plugins to sign-in methods for a custom-domain realm', () => {
    expect(authDescriptor(atlas())).toEqual({
      realm: 'atlas',
      productName: 'Atlas',
      methods: ['passkey', 'magic-link', 'email-otp'],
      allowRegistration: false,
      ownerRestricted: true,
      signInMode: 'allowlist',
    });
  });

  it('describes notes as invite-only, by passkey or magic link', () => {
    expect(authDescriptor(getProduct('notes'))).toEqual({
      realm: 'notes',
      productName: 'Notes',
      methods: ['passkey', 'magic-link'],
      allowRegistration: false,
      ownerRestricted: true,
      signInMode: 'invite-only',
    });
  });

  it('keeps registration off and sign-in restricted in every mode', () => {
    for (const product of [LEDGER, probe()]) {
      expect(authDescriptor(product)).toMatchObject({
        allowRegistration: false,
        ownerRestricted: true,
        signInMode: product.auth.signIn.mode,
      });
    }
    expect(authDescriptor(LEDGER).signInMode).toBe('allowlist');
    expect(authDescriptor(probe()).signInMode).toBe('invite-only');
  });

  it('reveals the POLICY but never the allow-list', () => {
    // This payload is served unauthenticated by GET /auth/config, so it must
    // distinguish invite-only from allowlist (the SPA renders different copy)
    // without disclosing a single address.
    for (const product of [...PRODUCTS, LEDGER, probe()]) {
      const descriptor = authDescriptor(product);
      expect(descriptor.signInMode).toBe(product.auth.signIn.mode);
      expect(JSON.stringify(descriptor)).not.toContain('@');
      expect(JSON.stringify(descriptor)).not.toContain(product.auth.signIn.ownerEmailEnvVar);
    }
  });

  it('lists methods in the declared plugin order', () => {
    expect(authDescriptor(withAuth(LEDGER, { plugins: ['emailOTP', 'passkey'] })).methods).toEqual([
      'email-otp',
      'passkey',
    ]);
  });

  it('rejects a plugin that is not a sign-in method', () => {
    expect(() =>
      ProductManifestSchema.parse({
        ...LEDGER_INPUT,
        auth: { ...LEDGER_INPUT.auth, plugins: ['organization', 'passkey'] },
      })
    ).toThrow();
  });
});

describe('registrableDomain heuristic', () => {
  it('returns the input for one- or two-label hosts', () => {
    expect(registrableDomain('localhost')).toBe('localhost');
    expect(registrableDomain('example.dev')).toBe('example.dev');
  });

  it('returns the last two labels for deeper hosts', () => {
    expect(registrableDomain('acme.example.dev')).toBe('example.dev');
    expect(registrableDomain('a.b.c.example.com')).toBe('example.com');
  });
});

describe('schema rejects malformed manifests', () => {
  it('rejects a non-URL apex', () => {
    expect(() =>
      ProductManifestSchema.parse({
        ...LEDGER_INPUT,
        domains: {
          ...LEDGER_INPUT.domains,
          production: { apex: 'not-a-url', extraTrustedOrigins: [] },
        },
      })
    ).toThrow();
  });

  it('rejects an owner-only policy missing ownerEmailEnvVar', () => {
    expect(() =>
      ProductManifestSchema.parse({
        ...LEDGER_INPUT,
        auth: { ...LEDGER_INPUT.auth, signIn: { mode: 'owner-only' } },
      })
    ).toThrow();
  });

  it('rejects a tenancy or route group no product can declare', () => {
    expect(() =>
      ProductManifestSchema.parse({ ...LEDGER_INPUT, tenancy: 'multi-tenant-subdomain' })
    ).toThrow();
    for (const group of ['cms', 'feed', 'billing', 'ai', 'export']) {
      expect(() =>
        ProductManifestSchema.parse({ ...LEDGER_INPUT, routeGroups: [group] })
      ).toThrow();
    }
  });

  it('rejects an empty routeGroups list', () => {
    expect(() => ProductManifestSchema.parse({ ...LEDGER_INPUT, routeGroups: [] })).toThrow();
  });
});
