/** Session and product helpers for the authenticated route tests. */

import { expect } from 'vitest';
import { exports, env } from 'cloudflare:workers';
import { authDbBindingName, getProduct, realmsInUse } from '@workers/product-manifest';

export async function cleanupTestData(): Promise<void> {
  const bindings = env as unknown as Record<string, D1Database | undefined>;
  for (const realm of realmsInUse()) {
    await bindings[authDbBindingName(realm)]?.exec(`
    DELETE FROM session;
    DELETE FROM account;
    DELETE FROM "user";
  `);
  }
}

/** The `X-Forwarded-Host` a product's SPA stamps in tests, from the manifest, port included. */
export function productHost(productId: string): string {
  return new URL(getProduct(productId).domains.local.apex).host;
}

/** `exports.default.fetch` with that product's forwarded host, unless the request names one. */
export function fetchAs(productId: string) {
  const host = productHost(productId);
  return async (input: string | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    if (!request.headers.has('X-Forwarded-Host')) request.headers.set('X-Forwarded-Host', host);
    return exports.default.fetch(request);
  };
}

/** Options for {@link productFetch}; `cookie` also stamps the CSRF header. */
export type ProductFetchOptions = RequestInit & { cookie?: string };

/** A gateway request as a product origin; a null `forwardedHost` omits it and gets a 421. */
export async function productFetch(
  forwardedHost: string | null,
  path: string,
  options: ProductFetchOptions = {}
): Promise<Response> {
  const { cookie, ...init } = options;
  return exports.default.fetch(`http://localhost${path}`, {
    ...init,
    headers: {
      ...((init.headers as Record<string, string>) ?? {}),
      ...(forwardedHost ? { 'X-Forwarded-Host': forwardedHost } : {}),
      ...(cookie ? { Cookie: cookie, 'X-Requested-With': 'vitest' } : {}),
    },
  });
}

/** Mint a session in a product's own realm; its cookie authenticates only with that host. */
export async function createProductSession(
  productId: string,
  options: { email?: string; name?: string } = {}
): Promise<string> {
  const response = await productFetch(productHost(productId), '/auth/test-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Test-Secret': 'test-e2e-secret' },
    body: JSON.stringify({
      email: options.email ?? 'test@example.com',
      name: options.name ?? 'Test User',
    }),
  });

  expect(response.status).toBe(200);
  const setCookie = response.headers.get('Set-Cookie');
  expect(setCookie).toBeTruthy();
  return setCookie!.split(';')[0];
}
