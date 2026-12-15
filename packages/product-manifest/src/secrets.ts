/**
 * The auth secrets each environment must have set on the api-gateway, derived from the manifest.
 * Only `wrangler secret put` values are listed; `[vars]` are not secrets and are not checked.
 */

import { PRODUCTS } from './registry.js';
import type { EnvName, ProductManifest } from './schema.js';

export interface RequiredSecret {
  name: string;
  source: 'base' | 'product';
  product?: string;
  note: string;
}

interface BaseSecret {
  name: string;
  note: string;
  /** Environments the secret is required in. Omitted ⇒ all three. */
  envs?: readonly EnvName[];
}

/** Base secrets every deployed gateway needs, whichever products exist. */
const BASE_SECRETS: readonly BaseSecret[] = [
  { name: 'GATEWAY_SECRET', note: 'service-to-service auth' },
  { name: 'EMAIL_FROM', note: 'default auth From address' },
  { name: 'BETTER_AUTH_SECRET', note: 'session cookie signing', envs: ['staging', 'production'] },
  { name: 'E2E_TEST_SECRET', note: 'gates /auth/test-login', envs: ['staging'] },
];

/** `products` defaults to the registry; tests pass crafted ones. */
export function requiredSecretsForEnv(
  environment: EnvName,
  products: readonly ProductManifest[] = PRODUCTS
): RequiredSecret[] {
  const out: RequiredSecret[] = [];

  for (const base of BASE_SECRETS) {
    if (base.envs && !base.envs.includes(environment)) continue;
    out.push({ name: base.name, source: 'base', note: base.note });
  }

  for (const product of products) {
    const { signIn, email } = product.auth;
    // Every mode needs its owner var set: without it, no account can sign in or invite.
    out.push({
      name: signIn.ownerEmailEnvVar,
      source: 'product',
      product: product.id,
      note:
        signIn.mode === 'invite-only'
          ? `${product.id} bootstrap owners / invite issuers (else nobody can sign in or invite)`
          : `${product.id} sign-in allow-list (else owner-only auth fails closed / 503)`,
    });
    if (email?.fromEnvVar) {
      out.push({
        name: email.fromEnvVar,
        source: 'product',
        product: product.id,
        note: `${product.id} email From address`,
      });
    }
  }

  const seen = new Set<string>();
  return out.filter((secret) => {
    if (seen.has(secret.name)) return false;
    seen.add(secret.name);
    return true;
  });
}
