/**
 * Owner gate: restricts a route subtree to a product's owner(s). Mount after requireAuth().
 * Fails closed: no owners configured is a 503, and a non-owner gets a generic 403.
 */
import { createMiddleware } from 'hono/factory';
import { envRecord, timingSafeEqual } from '@workers/shared';
import { getProduct, resolveOwners } from '@workers/product-manifest';
import type { ProductManifest } from '@workers/product-manifest';
import type { Env, AppVariables } from '../env.js';

export interface ProductOwnerGateOptions {
  /** Pin the gate to a manifest product id, so the forwarded host never picks the owner list. */
  product?: string;
  unavailableError?: string;
}

export function requireProductOwner(options: ProductOwnerGateOptions = {}) {
  // Resolved once at mount: an unknown id throws here, not as a 500 at request time.
  const pinned: ProductManifest | null = options.product ? getProduct(options.product) : null;

  return createMiddleware<{ Bindings: Env; Variables: AppVariables }>(async (c, next) => {
    const product = pinned ?? c.var.product;

    const owners = resolveOwners(product, envRecord<string>(c.env));
    if (owners.length === 0) {
      return c.json({ error: options.unavailableError ?? `${product.id}_unavailable` }, 503);
    }

    const email = c.get('userContext')?.email?.trim().toLowerCase() ?? '';
    let match = false;
    for (const owner of owners) {
      if (timingSafeEqual(email, owner)) match = true;
    }
    if (!match) {
      return c.json({ error: 'Forbidden' }, 403);
    }
    await next();
  });
}
