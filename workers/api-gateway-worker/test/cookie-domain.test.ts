/**
 * CORS origin matching and the Better Auth cookie Domain. The gateway reflects only a loopback
 * dev origin (local) or an `ALLOWED_ORIGINS` entry, with no subdomain suffix match. Every
 * product's session cookie is host-only in every environment.
 */

import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import {
  LOCAL_FRONT_DOOR_PORT,
  getProduct,
  PRODUCTS,
  type ProductManifest,
} from '@workers/product-manifest';
import { createAuth } from '../src/auth.js';
import type { Env } from '../src/env.js';
import { fetchAs } from './helpers.js';

const notesFetch = fetchAs('notes');

/** A CORS preflight to the gateway root, for asserting on `Access-Control-*` headers. */
async function preflight(options: { origin: string; requestHeaders?: string }): Promise<Response> {
  return notesFetch('http://localhost/', {
    method: 'OPTIONS',
    headers: {
      Origin: options.origin,
      'Access-Control-Request-Method': 'GET',
      ...(options.requestHeaders
        ? { 'Access-Control-Request-Headers': options.requestHeaders }
        : {}),
    },
  });
}

/**
 * The cookie `domain` Better Auth emits for a product in an environment. It is derived from the
 * manifest by env name, so this is not a literal domain.
 */
function cookieDomainForEnv(product: ProductManifest, environment: string): unknown {
  const overlaidEnv = {
    ...(env as unknown as Env),
    ENVIRONMENT: environment,
  } as Env;
  const auth = createAuth(overlaidEnv, product);
  const attrs = (auth.options?.advanced?.defaultCookieAttributes ?? {}) as Record<string, unknown>;
  return attrs.domain;
}

describe('CORS origin matching', () => {
  it("does not reflect a subdomain or sibling of a product's own apex", async () => {
    const apex = new URL(getProduct('notes').domains.production.apex);
    for (const origin of [`https://x.${apex.host}`, `http://${apex.host}`, 'https://workers.dev']) {
      const response = await preflight({ origin });
      expect(response.headers.get('access-control-allow-origin')).toBeNull();
    }
  });

  it('does not reflect any other subdomain-shaped origin', async () => {
    const response = await preflight({ origin: 'https://alice.app.example.com' });
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('rejects an unrelated origin (no allowlist entry)', async () => {
    const response = await preflight({ origin: 'https://evil.example.com' });
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('allows localhost origins via the local-dev bypass', async () => {
    // vitest runs as `ENVIRONMENT=local`, where a loopback dev server is trusted.
    const response = await preflight({ origin: `http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}` });
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe(
      `http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}`
    );
  });
});

describe('Better Auth cookie Domain attribute (manifest-derived by env)', () => {
  it('omits Domain for every product in every environment (host-only)', () => {
    for (const product of PRODUCTS) {
      for (const environment of ['local', 'staging', 'production']) {
        expect(cookieDomainForEnv(product, environment)).toBeUndefined();
      }
    }
  });
});

describe('CORS Access-Control-Allow-Headers', () => {
  it('advertises the baseline headers (Content-Type, Authorization, X-Requested-With)', async () => {
    const response = await preflight({ origin: `http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}` });
    expect(response.status).toBe(204);
    const allowHeaders = (response.headers.get('access-control-allow-headers') ?? '').toLowerCase();
    expect(allowHeaders).toContain('content-type');
    expect(allowHeaders).toContain('authorization');
    expect(allowHeaders).toContain('x-requested-with');
  });

  it('does not advertise a header outside the baseline because a preflight asked for it', async () => {
    const response = await preflight({
      origin: `http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}`,
      requestHeaders: 'X-Custom-Override, X-User-Context',
    });
    const allowHeaders = (response.headers.get('access-control-allow-headers') ?? '').toLowerCase();
    expect(allowHeaders).not.toContain('x-custom-override');
    expect(allowHeaders).not.toContain('x-user-context');
  });
});
