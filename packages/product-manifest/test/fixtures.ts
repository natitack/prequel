/**
 * Synthetic products for behaviour the registry's one product cannot show: a second auth shape,
 * several products side by side, two products in one realm. Each is parsed through
 * `ProductManifestSchema`, so a fixture is held to the same rules as a registered product, and
 * none is registered, so the load-time assertions never see one.
 */

import {
  ProductManifestSchema,
  type ProductManifest,
  type ProductManifestInput,
} from '../src/index.js';

/** Allowlist sign-in, host-only cookie, full-host rpID, every sign-in plugin. */
export const LEDGER_INPUT: ProductManifestInput = {
  id: 'ledger',
  name: 'Ledger',
  frontendWorker: 'ledger-app-worker',
  brand: { glyph: 'BookOpen', hue: 140, lightness: 55, chroma: 16, shortName: 'Ledger' },
  themeStorage: { storageKey: 'ledger:theme-mode', persist: 'mode-only' },
  domains: {
    local: { port: 8901, vitePort: 5201 },
    staging: { apex: 'https://ledger-app-staging.example.workers.dev', extraTrustedOrigins: [] },
    production: { apex: 'https://ledger.example.com', extraTrustedOrigins: [] },
  },
  auth: {
    realm: 'ledger',
    plugins: ['passkey', 'magicLink', 'emailOTP'],
    signIn: { mode: 'allowlist', ownerEmailEnvVar: 'LEDGER_OWNER_EMAILS' },
    cookieStrategy: 'host-only',
    rpIdRule: 'full-host',
  },
  tenancy: 'single-owner',
  routeGroups: ['preferences'],
  maintenanceFlagKey: 'maintenance:ledger:enabled',
  featureFlags: {},
};

export const LEDGER: ProductManifest = ProductManifestSchema.parse(LEDGER_INPUT);

/**
 * A product on its own zone: shared-domain cookie, base-domain rpID, and a routing wildcard
 * whose hosts it trusts when `trustSubdomainOrigins` says so. The apex is a subdomain, so the
 * base-domain rpID and cookie Domain differ from the apex host.
 */
export function atlas(trustSubdomainOrigins = true): ProductManifest {
  return ProductManifestSchema.parse({
    ...LEDGER_INPUT,
    id: 'atlas',
    name: 'Atlas',
    frontendWorker: 'atlas-app-worker',
    maintenanceFlagKey: 'maintenance:atlas:enabled',
    domains: {
      local: { port: 8905, vitePort: 5205 },
      staging: {
        apex: 'https://app.example.net',
        wildcard: '*.example.net',
        trustSubdomainOrigins,
        zoneName: 'example.net',
        extraTrustedOrigins: [],
      },
      production: {
        apex: 'https://app.example.com',
        wildcard: '*.example.com',
        trustSubdomainOrigins,
        zoneName: 'example.com',
        extraTrustedOrigins: [],
      },
    },
    auth: {
      ...LEDGER_INPUT.auth,
      realm: 'atlas',
      signIn: { mode: 'allowlist', ownerEmailEnvVar: 'ATLAS_OWNER_EMAILS' },
      cookieStrategy: 'shared-domain',
      rpIdRule: 'base-domain',
    },
  });
}

/** An invite-only product; `overrides` patches its sign-in policy. */
export function probe(
  overrides: Partial<Extract<ProductManifest['auth']['signIn'], { mode: 'invite-only' }>> = {}
): ProductManifest {
  return ProductManifestSchema.parse({
    ...LEDGER_INPUT,
    id: 'probe',
    name: 'Probe',
    frontendWorker: 'probe-app-worker',
    maintenanceFlagKey: 'maintenance:probe:enabled',
    domains: {
      local: { port: 8909, vitePort: 5209 },
      staging: { apex: 'https://probe-app-staging.example.workers.dev', extraTrustedOrigins: [] },
      production: { apex: 'https://probe.example.com', extraTrustedOrigins: [] },
    },
    auth: {
      realm: 'probe',
      plugins: ['passkey', 'magicLink'],
      signIn: { mode: 'invite-only', ownerEmailEnvVar: 'PROBE_OWNER_EMAILS', ...overrides },
      cookieStrategy: 'host-only',
      rpIdRule: 'full-host',
    },
    routeGroups: ['preferences', 'invitations'],
  });
}

/** `base` with its auth block patched, re-parsed, and renamed to `id` when one is given. */
export function withAuth(
  base: ProductManifest,
  auth: Partial<ProductManifest['auth']>,
  id: string = base.id
): ProductManifest {
  return ProductManifestSchema.parse({ ...base, id, auth: { ...base.auth, ...auth } });
}
