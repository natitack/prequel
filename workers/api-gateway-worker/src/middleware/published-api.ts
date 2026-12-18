/**
 * A product's published API: public CORS, up through maintenance, and a rate limit on its prefix.
 * CORS is `*` with no credentials, so only an explicit `Authorization` header reaches it. Keep
 * `Access-Control-Allow-Credentials` absent: with it, `*` is a credentialed cross-origin read.
 * The limit is a dampener, not a quota: it fails open.
 */
import { cors } from 'hono/cors';
import type { Context, MiddlewareHandler, Next } from 'hono';
import { fnv1a32Hex } from '@workers/shared';
import { createRateLimiter, type RateLimitNamespace } from './rate-limiter.js';
import type { ProductManifest } from '@workers/product-manifest';

export function publishedApisOf(products: readonly ProductManifest[]) {
  return products.flatMap((p) => (p.publishedApi ? [{ product: p.id, ...p.publishedApi }] : []));
}

export type DeclaredApi = ReturnType<typeof publishedApisOf>[number];

const under = (prefix: string, path: string) => path === prefix || path.startsWith(`${prefix}/`);

export const publishedApiOf = (apis: readonly DeclaredApi[], path: string) =>
  apis.find((api) => under(api.prefix, path));

export const maintenanceExemptPrefixes = (apis: readonly DeclaredApi[]) =>
  apis.filter((api) => api.maintenanceExempt).map((api) => api.prefix);

/** A non-reversible bucketing key for a bearer token. */
export function bearerFingerprint(product: string, header: string | undefined): string | null {
  const match = /^bearer\s+(\S+)$/i.exec((header ?? '').trim());
  return match ? `${product}:${fnv1a32Hex(match[1])}` : null;
}

export function publicApiCors(apis: readonly DeclaredApi[]): MiddlewareHandler {
  const open = cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    // Explicitly false: the `Access-Control-Allow-Credentials` header is never sent.
    credentials: false,
    maxAge: 600,
  });
  return (c, next) =>
    publishedApiOf(apis, new URL(c.req.url).pathname)?.publicCors ? open(c, next) : next();
}

export const isPublicCorsPath = (apis: readonly DeclaredApi[], path: string) =>
  publishedApiOf(apis, path)?.publicCors === true;

export function publishedApiLimiter<E extends { RATE_LIMITER: RateLimitNamespace }>(
  apis: readonly DeclaredApi[]
): MiddlewareHandler<{ Bindings: E }> {
  const limiters = new Map(
    apis.map((api) => [
      api.prefix,
      createRateLimiter((env: E) => env.RATE_LIMITER, {
        name: `api:${api.product}`,
        limit: (c) =>
          bearerFingerprint(api.product, c.req.header('Authorization')) === null
            ? api.rateLimit.anonymous
            : api.rateLimit.perToken,
        keyGenerator: (c) =>
          bearerFingerprint(api.product, c.req.header('Authorization')) ??
          `ip:${c.req.header('cf-connecting-ip') ?? 'anonymous'}`,
      }),
    ])
  );
  return (c: Context<{ Bindings: E }>, next: Next) => {
    const api = publishedApiOf(apis, new URL(c.req.url).pathname);
    const limiter = api && limiters.get(api.prefix);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return limiter ? limiter(c as any, next) : next();
  };
}
