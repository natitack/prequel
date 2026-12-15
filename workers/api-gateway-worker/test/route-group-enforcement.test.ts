/**
 * `requireRouteGroup` end to end: which product may reach which subtree.
 * Without this gate, `product.routeGroups` is documentation, not enforcement.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { exports } from 'cloudflare:workers';
import { Hono } from 'hono';
import { ROUTE_GROUPS, type ProductManifest } from '@workers/product-manifest';
import { warmUpBudget } from '../src/test-helpers/fs-scaled-budget';
import { requireRouteGroup } from '../src/middleware/route-group.js';
import type { Env, AppVariables } from '../src/env.js';
import { productFetch, productHost } from './helpers.js';
import { productFixture } from './fixtures.js';

const FORGED = 'alice.example.com'; // matches no product apex
const NOTES = productHost('notes');

beforeAll(async () => {
  // First exports.default.fetch pays the worker module-graph import cost.
  await exports.default.fetch('http://localhost/health');
}, warmUpBudget(env));

describe('an unmatched or absent forwarded host is refused, whatever the subtree', () => {
  // No default product: a host naming none reaches no route group and is refused with 421.
  it.each(['/preferences', '/notes', '/notes/abc', '/invitations'])('421s %s', async (path) => {
    for (const host of [FORGED, null]) {
      expect((await productFetch(host, path)).status).toBe(421);
    }
  });
});

describe('the notes origin reaches every group it declares', () => {
  // 401 is auth, not topology: the gate let the request through to `requireAuth`.
  it.each(['/preferences', '/notes', '/notes/abc', '/invitations'])('401s %s', async (path) => {
    expect((await productFetch(NOTES, path)).status).toBe(401);
  });
});

describe('a product reaches only the groups it declares', () => {
  /** The gate alone, behind a product set on the context, as `productContext()` sets it. */
  function gatedAs(product: ProductManifest) {
    const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();
    app.use('*', async (c, next) => {
      c.set('product', product);
      await next();
    });
    app.use('*', requireRouteGroup());
    app.all('*', (c) => c.text('reached'));
    return app;
  }

  const withoutNotes = productFixture('plain', {
    routeGroups: ['preferences'],
    auth: { signIn: { mode: 'allowlist', ownerEmailEnvVar: 'PLAIN_OWNER_EMAILS' } },
  });

  it.each(['/notes', '/notes/abc', '/invitations'])(
    '404s %s for a product whose routeGroups omit it',
    async (path) => {
      expect((await gatedAs(withoutNotes).request(path)).status).toBe(404);
    }
  );

  it('lets the same product through to a group it declares, and to ungated surfaces', async () => {
    for (const path of ['/preferences', '/health', '/auth/config', '/config', '/']) {
      expect((await gatedAs(withoutNotes).request(path)).status).toBe(200);
    }
  });

  it('every route group is reachable by a product that declares it', async () => {
    for (const group of ROUTE_GROUPS) {
      const product = productFixture(`only-${group}`, {
        routeGroups: [group],
        auth: { signIn: { mode: 'allowlist', ownerEmailEnvVar: 'ONLY_OWNER_EMAILS' } },
      });
      expect((await gatedAs(product).request(`/${group}`)).status).toBe(200);
    }
  });
});

describe('ungated surfaces stay reachable from the product origin', () => {
  it('the notes origin reaches /, /config, /auth/config and /health', async () => {
    expect((await productFetch(NOTES, '/')).status).toBe(200);
    expect((await productFetch(NOTES, '/config')).status).toBe(200);
    expect((await productFetch(NOTES, '/auth/config')).status).toBe(200);
    // /health must never be gated: deploy polls it on every product origin.
    expect((await productFetch(NOTES, '/health')).status).not.toBe(404);
  });

  it('an unmatched host reaches /health alone', async () => {
    expect((await productFetch(FORGED, '/health')).status).toBe(200);
    for (const path of ['/', '/config', '/auth/config']) {
      expect((await productFetch(FORGED, path)).status).toBe(421);
    }
  });
});

describe('an unmounted path is a plain 404', () => {
  it('agrees on status, body and content-type with the not-found of any other segment', async () => {
    const shape = async (res: Response) => ({
      status: res.status,
      body: await res.text(),
      type: res.headers.get('content-type'),
    });

    const a = await shape(await productFetch(NOTES, '/definitely-not-mounted/x'));
    expect(a.status).toBe(404);
    expect(await shape(await productFetch(NOTES, '/billing/status'))).toEqual(a);
    expect(await shape(await productFetch(NOTES, '/Notes/abc'))).toEqual(a);
  });
});
