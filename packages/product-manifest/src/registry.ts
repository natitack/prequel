/** The product registry and its per-request resolver. A host naming no product gets a 421. */

import {
  ProductManifestSchema,
  ENV_NAMES,
  type ProductManifest,
  type EnvName,
  type AuthAudience,
  type SignInPolicy,
} from './schema.js';
import { ALL_PRODUCTS } from './products/index.js';
import { parseLocalHost, parsePublicHost } from './local-host.js';

/** All products, validated at module load. Order carries no meaning: apex hosts are unique. */
export const PRODUCTS: readonly ProductManifest[] = ALL_PRODUCTS.map((p) =>
  ProductManifestSchema.parse(p)
);

const ID_LIST = PRODUCTS.map((p) => p.id);
if (new Set(ID_LIST).size !== ID_LIST.length) {
  throw new Error(`product-manifest: duplicate product id in [${ID_LIST.join(', ')}]`);
}

function apexHost(product: ProductManifest, environment: EnvName): string {
  return new URL(product.domains[environment].apex).host.toLowerCase();
}

/** Asserts no two products share an apex host in any environment, or `matchProduct` guesses. */
export function assertDistinctApexHosts(products: readonly ProductManifest[]): void {
  for (const environment of ENV_NAMES) {
    const owner = new Map<string, string>();
    for (const product of products) {
      const host = apexHost(product, environment);
      const other = owner.get(host);
      if (other) {
        throw new Error(
          `product-manifest: products "${other}" and "${product.id}" share the ${environment} ` +
            `apex host "${host}"; a forwarded host must name exactly one product`
        );
      }
      owner.set(host, product.id);
    }
  }
}

assertDistinctApexHosts(PRODUCTS);

// Products grouped by realm: the auth isolation boundary, with one D1, cookie prefix and policy.
const PRODUCTS_BY_REALM = new Map<string, ProductManifest[]>();
for (const product of PRODUCTS) {
  const group = PRODUCTS_BY_REALM.get(product.auth.realm) ?? [];
  group.push(product);
  PRODUCTS_BY_REALM.set(product.auth.realm, group);
}

function realmBinding(realm: string): string {
  return `AUTH_DB_${realm.toUpperCase().replace(/-/g, '_')}`;
}

function sameSignIn(a: SignInPolicy, b: SignInPolicy): boolean {
  // Same realm with different owner vars would make who-may-sign-in ambiguous for one store.
  return a.mode === b.mode && a.ownerEmailEnvVar === b.ownerEmailEnvVar;
}

function sameStringSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((value, index) => value === sortedB[index]);
}

function sameAuthPolicy(a: AuthAudience, b: AuthAudience): boolean {
  return (
    a.cookieStrategy === b.cookieStrategy &&
    a.rpIdRule === b.rpIdRule &&
    sameSignIn(a.signIn, b.signIn) &&
    sameStringSet(a.plugins, b.plugins)
  );
}

/** Asserts each realm's products declare one coherent auth policy; throws on the first conflict. */
export function assertCoherentRealms(products: readonly ProductManifest[]): void {
  const byRealm = new Map<string, ProductManifest[]>();
  for (const product of products) {
    const group = byRealm.get(product.auth.realm) ?? [];
    group.push(product);
    byRealm.set(product.auth.realm, group);
  }
  for (const [realm, group] of byRealm) {
    if (group.length < 2) continue;
    const [first, ...rest] = group;
    for (const other of rest) {
      if (!sameAuthPolicy(first.auth, other.auth)) {
        throw new Error(
          `product-manifest: products "${first.id}" and "${other.id}" share realm "${realm}" ` +
            `but declare divergent auth policy; coupled products must agree on plugins, ` +
            `signIn, cookieStrategy, and rpIdRule`
        );
      }
    }
  }
}

assertCoherentRealms(PRODUCTS);

export const PRODUCT_IDS: readonly string[] = ID_LIST;

export function realmsInUse(): readonly string[] {
  return [...PRODUCTS_BY_REALM.keys()];
}

export function productsByRealm(): ReadonlyMap<string, readonly ProductManifest[]> {
  return PRODUCTS_BY_REALM;
}

/** A realm's D1 binding name, `AUTH_DB_<REALM>`. */
export function authDbBindingName(realm: string): string {
  return realmBinding(realm);
}

/** A product's Better Auth cookie prefix: its realm, so no realm reads another's session cookie. */
export function authCookiePrefix(product: ProductManifest): string {
  return product.auth.realm;
}

/** Look up a product by id. Throws on an unknown id (fail fast). */
export function getProduct(id: string): ProductManifest {
  const product = PRODUCTS.find((p) => p.id === id);
  if (!product) {
    throw new Error(`product-manifest: unknown product id "${id}"`);
  }
  return product;
}

/** Options for {@link matchProduct}. */
export interface MatchProductOptions {
  /** Dev slot: local hosts on other slots match nothing, since they belong to other worktrees. */
  localSlot?: number;
  /** The stack's public base; `<id><base>` names the product that `<id>.localhost` does. */
  localBase?: string | null;
}

function slotZeroHostOf(host: string, options: MatchProductOptions): string | null {
  const onBase = options.localBase ? parsePublicHost(host, options.localBase) : null;
  if (onBase) return onBase.slotZeroHost;
  const local = parseLocalHost(host);
  if (!local) return null;
  if (options.localSlot !== undefined && local.slot !== options.localSlot) return null;
  return local.slotZeroHost;
}

/** The product whose apex is exactly `forwardedHost`, or null. Only apex hosts ever match. */
export function matchProduct(
  forwardedHost: string | null | undefined,
  environment: EnvName,
  options: MatchProductOptions = {}
): ProductManifest | null {
  const host = forwardedHost?.trim().toLowerCase();
  if (!host) return null;
  const wanted = environment === 'local' ? slotZeroHostOf(host, options) : host;
  if (wanted === null) return null;
  return PRODUCTS.find((product) => apexHost(product, environment) === wanted) ?? null;
}
