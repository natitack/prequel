/**
 * Product resolution: the forwarded host names the request's product, decided once.
 * Only the SPA hosts write `X-Forwarded-Host`, so a forged value selects at worst another product.
 * A host naming no product gets a 421, `unknown_product`; `/health` is exempt.
 */

import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { matchProduct, type ProductManifest } from '@workers/product-manifest';
import { localBaseOf, localSlotOf, parseEnvName } from '../auth.js';
import { logger } from '../logger.js';
import type { Env, AppVariables } from '../env.js';

type GatewayContext = Context<{ Bindings: Env; Variables: AppVariables }>;

const HOST_AGNOSTIC_PATH = '/health';

/** An `ENVIRONMENT` that names no manifest environment resolves as production. */
function resolveRequestProduct(request: Request, env: Env): ProductManifest | null {
  return matchProduct(
    request.headers.get('X-Forwarded-Host'),
    parseEnvName(env.ENVIRONMENT) ?? 'production',
    { localSlot: localSlotOf(env), localBase: localBaseOf(env) }
  );
}

export function productContext() {
  return createMiddleware<{ Bindings: Env; Variables: AppVariables }>(async (c, next) => {
    const product = resolveRequestProduct(c.req.raw, c.env);
    if (product) {
      c.set('product', product);
      return next();
    }
    if (c.req.path === HOST_AGNOSTIC_PATH) return next();
    const trace = c.get('traceContext');
    (trace ? logger.withTrace(trace.traceId, trace.spanId) : logger).warn(
      'unknown-product',
      'No product matched the forwarded host; refusing with 421',
      { host: c.req.header('X-Forwarded-Host')?.slice(0, 256) ?? null, path: c.req.path }
    );
    return c.json({ error: 'unknown_product' }, 421);
  });
}

export function productOf(c: Context): ProductManifest {
  return (c as unknown as GatewayContext).var.product;
}
