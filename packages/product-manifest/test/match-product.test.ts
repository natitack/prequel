import { describe, it, expect } from 'vitest';
import {
  LOCAL_FRONT_DOOR_PORT,
  PRODUCTS,
  ENV_NAMES,
  localOrigin,
  matchProduct,
  assertDistinctApexHosts,
  workersDevApex,
  ProductManifestSchema,
} from '../src/index.js';
import { LEDGER, atlas, probe } from './fixtures.js';

const NOTES_PRODUCTION_HOST = new URL(workersDevApex('notes-app')).host;

describe('matchProduct — the forwarded host names exactly one product, or none', () => {
  it('matches every product by its own apex host in every environment', () => {
    for (const product of PRODUCTS) {
      for (const environment of ENV_NAMES) {
        const host = new URL(product.domains[environment].apex).host;
        expect(matchProduct(host, environment)?.id).toBe(product.id);
      }
    }
  });

  it('is case-insensitive and trims the forwarded host', () => {
    expect(matchProduct(`  ${NOTES_PRODUCTION_HOST.toUpperCase()} `, 'production')?.id).toBe(
      'notes'
    );
  });

  it('returns null for an absent, unlisted, lookalike, tenant or wrong-environment host', () => {
    for (const host of [null, undefined, '', '   ']) {
      expect(matchProduct(host, 'production')).toBeNull();
    }
    expect(matchProduct('evil.example.com', 'production')).toBeNull();
    expect(matchProduct(`${NOTES_PRODUCTION_HOST}.evil.com`, 'production')).toBeNull();
    expect(matchProduct(`acme.${NOTES_PRODUCTION_HOST}`, 'production')).toBeNull();
    expect(matchProduct(NOTES_PRODUCTION_HOST, 'staging')).toBeNull();
    expect(matchProduct('localhost:8807', 'local')).toBeNull();
    expect(matchProduct('notes.localhost:8807', 'local')).toBeNull();
    expect(matchProduct(`notes-vite.localhost:${LOCAL_FRONT_DOOR_PORT}`, 'local')).toBeNull();
  });

  it('matches no product that is not registered', () => {
    for (const fixture of [LEDGER, atlas(), probe()]) {
      for (const environment of ENV_NAMES) {
        const host = new URL(fixture.domains[environment].apex).host;
        expect(matchProduct(host, environment)).toBeNull();
      }
    }
  });
});

describe('matchProduct — the dev slot is a label in the local hostname', () => {
  it('matches every product by its derived local host on every slot', () => {
    for (const slot of [0, 1, 2]) {
      for (const product of PRODUCTS) {
        const host = new URL(localOrigin(product.id, slot)).host;
        expect(matchProduct(host, 'local')?.id).toBe(product.id);
        expect(matchProduct(host, 'local', { localSlot: slot })?.id).toBe(product.id);
      }
    }
  });

  it("resolves slot 1's notes host, and leaves slot 0's to its own stack", () => {
    expect(
      matchProduct(`notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`, 'local', { localSlot: 1 })?.id
    ).toBe('notes');
    expect(
      matchProduct(`notes.localhost:${LOCAL_FRONT_DOOR_PORT}`, 'local', { localSlot: 1 })
    ).toBeNull();
    expect(
      matchProduct(`notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`, 'local', { localSlot: 0 })
    ).toBeNull();
  });

  it('does not read a slot label outside local', () => {
    for (const environment of ['staging', 'production'] as const) {
      for (const product of PRODUCTS) {
        const host = new URL(product.domains[environment].apex).host;
        expect(matchProduct(host, environment, { localSlot: 1 })?.id).toBe(product.id);
      }
      expect(matchProduct(`notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`, environment)).toBeNull();
    }
  });
});

describe('assertDistinctApexHosts — a host can name only one product', () => {
  it('passes for the real registry', () => {
    expect(() => assertDistinctApexHosts(PRODUCTS)).not.toThrow();
  });

  it('passes for products with distinct hosts in every environment', () => {
    expect(() => assertDistinctApexHosts([...PRODUCTS, LEDGER, atlas(), probe()])).not.toThrow();
  });

  it('rejects two products sharing an apex host in one environment', () => {
    const base = atlas();
    const twin = ProductManifestSchema.parse({
      ...base,
      id: 'atlas-twin',
      domains: {
        ...base.domains,
        staging: { ...base.domains.staging, apex: LEDGER.domains.staging.apex },
      },
    });
    expect(() => assertDistinctApexHosts([LEDGER, twin])).toThrow(
      /"ledger" and "atlas-twin" share the staging apex host/
    );
  });

  it('compares hosts case-insensitively', () => {
    const shouting = ProductManifestSchema.parse({
      ...atlas(),
      domains: {
        ...atlas().domains,
        production: {
          ...atlas().domains.production,
          apex: LEDGER.domains.production.apex.toUpperCase().replace('HTTPS', 'https'),
        },
      },
    });
    expect(() => assertDistinctApexHosts([LEDGER, shouting])).toThrow(/production apex host/);
  });
});
