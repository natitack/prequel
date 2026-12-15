/**
 * GET /auth/config — the client-safe auth descriptor the SPA self-configures
 * from. Resolved from X-Forwarded-Host against the product manifest, mirroring
 * the trust model of the Better Auth catch-all (a host naming no product → 421).
 */

import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { getProduct } from '@workers/product-manifest';
import { createAuthRoutes } from '../src/routes/auth.js';
import type { Env } from '../src/env.js';

interface Descriptor {
  realm: string;
  productName: string;
  methods: string[];
  allowRegistration: boolean;
  ownerRestricted: boolean;
  signInMode: string;
}

const NOTES_HOST = new URL(getProduct('notes').domains.production.apex).host;

async function getConfig(
  forwardedHost: string | undefined,
  environment = 'production'
): Promise<{ status: number; body: Descriptor }> {
  const app = createAuthRoutes(env as unknown as Env);
  const res = await app.request(
    '/auth/config',
    forwardedHost ? { headers: { 'X-Forwarded-Host': forwardedHost } } : {},
    { ...(env as object), ENVIRONMENT: environment } as unknown as Env
  );
  return { status: res.status, body: (await res.json()) as Descriptor };
}

describe('GET /auth/config', () => {
  it('returns the invite-only notes descriptor for the notes host', async () => {
    const { status, body } = await getConfig(NOTES_HOST);
    expect(status).toBe(200);
    expect(body).toEqual({
      realm: 'notes',
      productName: 'Notes',
      methods: ['passkey', 'magic-link'],
      allowRegistration: false,
      ownerRestricted: true,
      // The policy, never the allow-list: lets the SPA tell invite-only from allowlist
      // without disclosing an address.
      signInMode: 'invite-only',
    });
  });

  it('never leaks an address on this unauthenticated endpoint', async () => {
    const { body } = await getConfig(NOTES_HOST);
    expect(JSON.stringify(body)).not.toContain('@');
  });

  it("resolves the staging host only in staging, and production's only in production", async () => {
    const stagingHost = new URL(getProduct('notes').domains.staging.apex).host;
    expect((await getConfig(stagingHost, 'staging')).status).toBe(200);
    expect((await getConfig(stagingHost, 'production')).status).toBe(421);
    expect((await getConfig(NOTES_HOST, 'staging')).status).toBe(421);
  });

  it('refuses a forged, unknown or absent host with 421 rather than naming a realm', async () => {
    for (const host of ['evil.example.com', `sub.${NOTES_HOST}`, undefined]) {
      expect(await getConfig(host)).toEqual({ status: 421, body: { error: 'unknown_product' } });
    }
  });
});
