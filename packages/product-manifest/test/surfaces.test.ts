import { describe, it, expect } from 'vitest';
import {
  LOCAL_FRONT_DOOR_PORT,
  APP_HEALTH_PATH,
  ENV_NAMES,
  PRODUCTS,
  PROJECT_PREFIX,
  WORKERS_DEV_SUBDOMAIN,
  assertDistinctSurfaces,
  ownedZones,
  prefixedResourceName,
  publicSurfaces,
  workersDevApex,
  type ProductManifest,
} from '../src/index.js';

const withApex = (base: ProductManifest, id: string, host: string): ProductManifest => ({
  ...base,
  id,
  frontendWorker: `${id}-worker`,
  domains: {
    ...base.domains,
    local: { ...base.domains.local, apex: `http://${id}.localhost:${LOCAL_FRONT_DOOR_PORT}` },
    staging: { ...base.domains.staging, apex: `https://${id}-staging.example.workers.dev` },
    production: { ...base.domains.production, apex: `https://${host}` },
  },
});

describe('publicSurfaces', () => {
  it('lists every product once, in registry order, with its maintenance key and health path', () => {
    const surfaces = publicSurfaces();
    expect(surfaces.map((s) => s.id)).toEqual(PRODUCTS.map((p) => p.id));
    for (const [index, surface] of surfaces.entries()) {
      const product = PRODUCTS[index]!;
      expect(surface.worker).toBe(product.frontendWorker);
      expect(surface.maintenanceKey).toBe(product.maintenanceFlagKey);
      expect(surface.healthPath).toBe(APP_HEALTH_PATH);
      for (const env of ENV_NAMES) expect(surface.apex[env]).toBe(product.domains[env].apex);
    }
  });
});

describe('assertDistinctSurfaces', () => {
  const base = PRODUCTS[0]!;

  it('accepts products with distinct ids, workers and hosts', () => {
    expect(() =>
      assertDistinctSurfaces([
        withApex(base, 'one', 'one.example.com'),
        withApex(base, 'two', 'two.example.com'),
      ])
    ).not.toThrow();
  });

  it('refuses two products with one id', () => {
    const one = withApex(base, 'one', 'one.example.com');
    expect(() => assertDistinctSurfaces([one, { ...one, frontendWorker: 'other-worker' }])).toThrow(
      /share the id "one"/
    );
  });

  it('refuses two products on one host', () => {
    expect(() =>
      assertDistinctSurfaces([
        withApex(base, 'one', 'same.example.com'),
        withApex(base, 'two', 'same.example.com'),
      ])
    ).toThrow(/share the production host "same.example.com"/);
  });

  it('refuses two products behind one worker', () => {
    const one = withApex(base, 'one', 'one.example.com');
    const two = { ...withApex(base, 'two', 'two.example.com'), frontendWorker: one.frontendWorker };
    expect(() => assertDistinctSurfaces([one, two])).toThrow(/share the worker/);
  });
});

describe('prefixedResourceName', () => {
  it('returns the bare name when the prefix is empty, and prefixes with a single hyphen otherwise', () => {
    expect(PROJECT_PREFIX).toBe('');
    expect(prefixedResourceName('notes-app', '')).toBe('notes-app');
    expect(prefixedResourceName('notes-app', 'acme')).toBe('acme-notes-app');
    expect(prefixedResourceName('notes-app', 'acme-')).toBe('acme-notes-app');
  });

  it('drops every trailing hyphen, in linear time', () => {
    expect(prefixedResourceName('notes-app', 'acme---')).toBe('acme-notes-app');
    const start = performance.now();
    expect(prefixedResourceName('x', `a${'-'.repeat(100_000)}b`)).toMatch(/b-x$/);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('rejects a prefix that is not a lowercase slug', () => {
    expect(() => prefixedResourceName('notes-app', '---')).toThrow(/lowercase slug/);
    expect(() => prefixedResourceName('notes-app', 'Acme')).toThrow(/lowercase slug/);
    expect(() => prefixedResourceName('notes-app', '123')).toThrow(/lowercase slug/);
    expect(() => prefixedResourceName('notes-app', 'bad_slug')).toThrow(/lowercase slug/);
  });
});

describe('workersDevApex', () => {
  it("builds a worker's origin on the account's workers.dev subdomain", () => {
    expect(workersDevApex('notes-app')).toBe(
      `https://notes-app.${WORKERS_DEV_SUBDOMAIN}.workers.dev`
    );
    expect(workersDevApex('notes-app', 'acme')).toBe(
      `https://acme-notes-app.${WORKERS_DEV_SUBDOMAIN}.workers.dev`
    );
  });
});

describe('ownedZones', () => {
  it("names the account's workers.dev subdomain once, and each production zone", () => {
    const [surface] = publicSurfaces();
    const zones = ownedZones([surface!, { ...surface!, id: 'custom', zoneName: 'example.com' }]);
    expect(zones).toEqual(['example.com', `${WORKERS_DEV_SUBDOMAIN}.workers.dev`].sort());
  });
});
