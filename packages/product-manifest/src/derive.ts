/** Derives a product's concrete auth config from its manifest, purely, and never from `[vars]`. */

import { productDomainSet } from './local.js';
import type { ProductManifest, EnvName, AuthPlugin, SignInPolicy } from './schema.js';

export function resolveOwners(
  product: ProductManifest,
  secrets: Record<string, string | undefined>
): string[] {
  return (secrets[product.auth.signIn.ownerEmailEnvVar] ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** Naive registrable domain: the last two labels. Multi-part TLDs need `full-host`, never this. */
export function registrableDomain(hostname: string): string {
  const labels = hostname.split('.').filter(Boolean);
  if (labels.length <= 2) return hostname;
  return labels.slice(-2).join('.');
}

export interface DerivedAuthConfig {
  origin: string;
  baseURL: string;
  authOrigin: string;
  rpID: string;
  cookieDomain: string | null;
  /** Owner emails from `ownerEmailEnvVar`; `[]` when unset, so the sign-in guard fails closed. */
  owners: string[];
  /** The complete `trustedOrigins` for Better Auth; no env base list, no cross-product union. */
  trustedOrigins: string[];
  email: { from: string; replyTo?: string };
}

function resolveEmailConfig(
  product: ProductManifest,
  secrets: Record<string, string | undefined>
): { from: string; replyTo?: string } {
  const cfg = product.auth.email;
  const fromVar = cfg ? secrets[cfg.fromEnvVar] : undefined;
  return {
    from: fromVar ?? secrets.EMAIL_FROM ?? '',
    replyTo: cfg?.replyToEnvVar ? secrets[cfg.replyToEnvVar] : undefined,
  };
}

function hostScope(
  product: ProductManifest,
  host: string
): { rpID: string; cookieDomain: string | null } {
  const isLocalhost = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost');

  const rpID =
    product.auth.rpIdOverride ??
    (product.auth.rpIdRule === 'full-host' ? host : registrableDomain(host));

  const baseDomain =
    product.auth.cookieStrategy === 'shared-domain' && !isLocalhost ? registrableDomain(host) : '';

  const cookieDomain =
    product.auth.cookieStrategy === 'host-only'
      ? null
      : (product.auth.cookieDomainOverride ?? (isLocalhost ? null : `.${baseDomain}`));
  return { rpID, cookieDomain };
}

export interface DeriveAuthConfigOptions {
  /** The dev slot: in `local` it moves the apex to `<id>.s<n>.localhost`; staging ignores it. */
  localSlot?: number;
  /** The stack's public base: in `local` it replaces the apex and forces host-only cookies. */
  localBase?: string | null;
}

export function deriveAuthConfig(
  product: ProductManifest,
  environment: EnvName,
  secrets: Record<string, string | undefined> = {},
  options: DeriveAuthConfigOptions = {}
): DerivedAuthConfig {
  const localBase = environment === 'local' ? (options.localBase ?? null) : null;
  const domain = productDomainSet(product, environment, options.localSlot, localBase);
  const url = new URL(domain.apex);
  const host = url.hostname;
  const scope = localBase === null ? hostScope(product, host) : { rpID: host, cookieDomain: null };

  // Origin form keeps the scheme of the apex: Better Auth pins a scheme only on `://` patterns.
  // Opt-in per domain: `DomainSetSchema.trustSubdomainOrigins`.
  const subdomainOrigins =
    domain.wildcard && domain.trustSubdomainOrigins ? [`${url.protocol}//${domain.wildcard}`] : [];

  return {
    origin: url.origin,
    baseURL: domain.apex,
    authOrigin: url.origin,
    rpID: scope.rpID,
    cookieDomain: scope.cookieDomain,
    owners: resolveOwners(product, secrets),
    trustedOrigins: [url.origin, ...subdomainOrigins, ...domain.extraTrustedOrigins],
    email: resolveEmailConfig(product, secrets),
  };
}

export type SignInMethod = 'passkey' | 'magic-link' | 'email-otp';

/** The client-safe auth descriptor for the frontend; returned by `GET /auth/config`. */
export interface AuthDescriptor {
  realm: string;
  productName: string;
  methods: SignInMethod[];
  /** Constants kept on the wire, because installed SPA bundles read them for their layout. */
  allowRegistration: false;
  ownerRestricted: true;
  /** The sign-in policy, never the allow-list: `invite-only` must not look like `allowlist`. */
  signInMode: SignInPolicy['mode'];
}

const PLUGIN_METHOD: Partial<Record<AuthPlugin, SignInMethod>> = {
  passkey: 'passkey',
  magicLink: 'magic-link',
  emailOTP: 'email-otp',
};

export function authDescriptor(product: ProductManifest): AuthDescriptor {
  const auth = product.auth;
  const methods = auth.plugins
    .map((plugin) => PLUGIN_METHOD[plugin])
    .filter((method): method is SignInMethod => method !== undefined);
  return {
    realm: auth.realm,
    productName: product.name,
    methods,
    allowRegistration: false,
    ownerRestricted: true,
    signInMode: auth.signIn.mode,
  };
}
