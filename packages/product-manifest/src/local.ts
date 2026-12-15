/**
 * The local environment under a dev slot: `localDomainSet` moves a domain set to a slot, so no
 * consumer builds a local origin of its own.
 */

import { withLocalSlot, withPublicBase } from './local-host.js';
import type { DomainSet, EnvName, ProductManifest } from './schema.js';

/** A copy of `domainSet` moved to `slot`; slot 0 is the identity. */
export function localDomainSet<T extends DomainSet>(domainSet: T, slot: number): T {
  return {
    ...domainSet,
    apex: withLocalSlot(domainSet.apex, slot),
    extraTrustedOrigins: domainSet.extraTrustedOrigins.map((url) => withLocalSlot(url, slot)),
  };
}

export function publicDomainSet<T extends DomainSet>(domainSet: T, base: string): T {
  return { ...domainSet, apex: withPublicBase(domainSet.apex, base), extraTrustedOrigins: [] };
}

export function productDomainSet(
  product: ProductManifest,
  environment: EnvName,
  localSlot = 0,
  localBase: string | null = null
): DomainSet {
  const domainSet = product.domains[environment];
  if (environment !== 'local') return domainSet;
  if (localBase === null) return localDomainSet(domainSet, localSlot);
  if (localSlot !== 0) {
    throw new RangeError(
      `a stack with a public base runs on slot 0, got DEV_SLOT ${localSlot} with ${localBase}`
    );
  }
  return publicDomainSet(domainSet, localBase);
}
