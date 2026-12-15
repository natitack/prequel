/**
 * The owner gate, driven by the manifest. The `product:` pin matters: without it the owner list
 * would follow the request's product, so one product's owner could reach another's routes.
 */

import { describe, it, expect } from 'vitest';
import { Hono } from 'hono';
import { getProduct, type ProductManifest } from '@workers/product-manifest';
import { requireProductOwner } from '../../src/middleware/owner-gate.js';
import { productContext } from '../../src/middleware/product.js';
import type { Env, AppVariables } from '../../src/env.js';
import { productFixture } from '../fixtures.js';

/**
 * A gateway-shaped app with a preset userContext, so only the gate is under test. The product
 * comes from the forwarded host through `productContext()`, or is set directly when given.
 */
function appWith(
  email: string | null,
  mount: ReturnType<typeof requireProductOwner>,
  product?: ProductManifest
) {
  const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();
  app.use(
    '*',
    product
      ? async (c, next) => {
          c.set('product', product);
          await next();
        }
      : productContext()
  );
  app.use('*', async (c, next) => {
    if (email) {
      c.set('userContext', {
        userId: 'u1',
        email,
        permissions: [],
        authenticatedAt: '2026-01-01T00:00:00.000Z',
      });
    }
    await next();
  });
  app.use('*', mount);
  app.get('/', (c) => c.json({ ok: true }));
  return app;
}

const envWith = (vars: Record<string, string | undefined>) =>
  ({ ENVIRONMENT: 'production', ...vars }) as unknown as Env;

/** A request from the notes production apex. */
const NOTES = {
  headers: { 'X-Forwarded-Host': new URL(getProduct('notes').domains.production.apex).host },
};

/** Another product, with an owner list of its own, set on the context directly. */
const OTHER = productFixture('other', {
  auth: { signIn: { mode: 'allowlist', ownerEmailEnvVar: 'OTHER_OWNER_EMAILS' } },
});

describe('requireProductOwner — pinned product', () => {
  const gate = requireProductOwner({ product: 'notes' });

  it('admits an owner from the product’s own manifest-declared env var', async () => {
    const res = await appWith('owner@example.com', gate).request(
      '/',
      NOTES,
      envWith({ NOTES_OWNER_EMAILS: 'owner@example.com' })
    );
    expect(res.status).toBe(200);
  });

  it('is case- and whitespace-insensitive, and handles a CSV list', async () => {
    const res = await appWith('Second@Example.com', gate).request(
      '/',
      NOTES,
      envWith({ NOTES_OWNER_EMAILS: ' first@example.com , second@example.com ' })
    );
    expect(res.status).toBe(200);
  });

  it('403s a signed-in non-owner without disclosing the allow-list', async () => {
    const res = await appWith('someone@example.com', gate).request(
      '/',
      NOTES,
      envWith({ NOTES_OWNER_EMAILS: 'owner@example.com' })
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Forbidden' });
  });

  it('503s when the declared var is unset — fails closed, not open', async () => {
    const res = await appWith('owner@example.com', gate).request('/', NOTES, envWith({}));
    expect(res.status).toBe(503);
  });

  it('uses a product-derived error code unless one is given', async () => {
    const derived = await appWith('o@example.com', gate).request('/', NOTES, envWith({}));
    expect(await derived.json()).toEqual({ error: 'notes_unavailable' });

    const custom = await appWith(
      'o@example.com',
      requireProductOwner({ product: 'notes', unavailableError: 'custom_code' })
    ).request('/', NOTES, envWith({}));
    expect(await custom.json()).toEqual({ error: 'custom_code' });
  });

  it("IGNORES the request's product — the privilege-escalation pin", async () => {
    // Another product's owner must not reach a notes-pinned subtree; without the pin this is a 200.
    const res = await appWith('other-owner@example.com', gate, OTHER).request(
      '/',
      {},
      envWith({
        NOTES_OWNER_EMAILS: 'notes-owner@example.com',
        OTHER_OWNER_EMAILS: 'other-owner@example.com',
      })
    );
    expect(res.status).toBe(403);
  });

  it('crashes at mount time on an unknown product id, not at request time', () => {
    // A typo fails at module load rather than as a 500 in production.
    expect(() => requireProductOwner({ product: 'nope' })).toThrow(/unknown product id/);
  });
});

describe('requireProductOwner — request-derived (no pin)', () => {
  const gate = requireProductOwner();

  it('resolves the product from the forwarded host', async () => {
    const res = await appWith('owner@example.com', gate).request(
      '/',
      NOTES,
      envWith({ NOTES_OWNER_EMAILS: 'owner@example.com' })
    );
    expect(res.status).toBe(200);
  });

  it("reads the request's own product's owner list", async () => {
    const res = await appWith('other-owner@example.com', gate, OTHER).request(
      '/',
      {},
      envWith({ OTHER_OWNER_EMAILS: 'other-owner@example.com' })
    );
    expect(res.status).toBe(200);
  });

  it('fails closed on the request’s product when its owner var is unset', async () => {
    const res = await appWith('anyone@example.com', gate).request('/', NOTES, envWith({}));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'notes_unavailable' });
  });

  it('503s for the request’s product even with owners set for another product', async () => {
    const res = await appWith('owner@example.com', gate).request(
      '/',
      NOTES,
      envWith({ OTHER_OWNER_EMAILS: 'owner@example.com' })
    );
    expect(res.status).toBe(503);
  });
});

describe('anonymous callers', () => {
  it('403s when there is no session at all', async () => {
    // The gate never treats a missing email as a match; requireAuth 401s first in the real stack.
    const res = await appWith(null, requireProductOwner({ product: 'notes' })).request(
      '/',
      NOTES,
      envWith({ NOTES_OWNER_EMAILS: 'owner@example.com' })
    );
    expect(res.status).toBe(403);
  });

  it('never matches an empty allow-list entry', async () => {
    const res = await appWith('', requireProductOwner({ product: 'notes' })).request(
      '/',
      NOTES,
      envWith({ NOTES_OWNER_EMAILS: ' , , ' })
    );
    // All entries were blank → treated as unconfigured.
    expect(res.status).toBe(503);
  });
});
