import { describe, expect, it } from 'vitest';
import {
  LOCAL_FRONT_DOOR_PORT,
  PRODUCTS,
  deriveAuthConfig,
  localDomainSet,
  matchProduct,
  parsePublicBase,
  parsePublicHost,
  productDomainSet,
  publicDomainSet,
  publicOrigin,
  withPublicBase,
} from '../src/index.js';
import { atlas } from './fixtures.js';

/**
 * A preview stack answers on a public base: `<id>--<stack>.<zone>` over https,
 * where the base `--<stack>.<zone>` is the suffix every product shares. The
 * base is an auth trust root, so its shape is strict and a host matches it
 * exactly or not at all.
 */

const BASE = '--pr-12.example.com';

describe('parsePublicBase', () => {
  it('reads an absent or empty value as no base', () => {
    expect(parsePublicBase(undefined)).toBeNull();
    expect(parsePublicBase('')).toBeNull();
  });

  it.each(['--pr-12.example.com', '--demo.example.com', '--a1.preview.example-zone.dev'])(
    'accepts %j',
    (raw) => {
      expect(parsePublicBase(raw)).toBe(raw);
    }
  );

  it.each([
    'example.com',
    '.example.com',
    '-pr-12.example.com',
    '---pr-12.example.com',
    '--pr--12.example.com',
    '--pr-12-.example.com',
    '--pr-12',
    '--pr-12.com',
    '--pr-12.example.com.',
    '--pr-12..com',
    '--pr-12.example.com:443',
    '--pr-12.example.com/',
    'https://--pr-12.example.com',
    '--PR-12.example.com',
    ' --pr-12.example.com',
    '--pr-12.example.com ',
    '--pr_12.example.com',
    '--pr-12.*.com',
    '--pr-12.s1.localhost',
    '--pr-12.example.localhost',
    'notes--pr-12.example.com',
  ])('throws on %j, naming the variable', (raw) => {
    expect(() => parsePublicBase(raw)).toThrow(/STACK_PUBLIC_BASE/);
  });
});

describe('publicOrigin / withPublicBase / publicDomainSet', () => {
  it('names a product https, on the base, with no port', () => {
    expect(publicOrigin('notes', BASE)).toBe('https://notes--pr-12.example.com');
  });

  it('moves a slot-0 <label>.localhost origin to the base and keeps the rest of the URL', () => {
    expect(withPublicBase(`http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}`, BASE)).toBe(
      'https://notes--pr-12.example.com'
    );
    expect(withPublicBase(`http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}/app?x=1`, BASE)).toBe(
      'https://notes--pr-12.example.com/app?x=1'
    );
  });

  it('leaves every other URL untouched', () => {
    for (const url of [
      `http://localhost:${LOCAL_FRONT_DOOR_PORT}/api/notes/oauth/callback`,
      'https://notes.example.com',
      `http://notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`,
      `http://notes.localhost.example.com:${LOCAL_FRONT_DOOR_PORT}`,
    ]) {
      expect(withPublicBase(url, BASE)).toBe(url);
    }
  });

  it('gives every product the apex https://<id><base> and no other trusted origin', () => {
    for (const product of PRODUCTS) {
      expect(publicDomainSet(product.domains.local, BASE)).toEqual({
        ...product.domains.local,
        apex: `https://${product.id}${BASE}`,
        // A preview serves built SPAs: no Vite origin exists to trust.
        extraTrustedOrigins: [],
      });
    }
  });

  it('refuses a base that is not one', () => {
    expect(() => publicDomainSet(PRODUCTS[0].domains.local, '.example.com')).toThrow(
      /STACK_PUBLIC_BASE/
    );
  });
});

describe('productDomainSet with a base', () => {
  it('is the public domain set in local', () => {
    for (const product of PRODUCTS) {
      expect(productDomainSet(product, 'local', 0, BASE)).toEqual(
        publicDomainSet(product.domains.local, BASE)
      );
    }
  });

  it('is unchanged with no base, on every slot', () => {
    for (const product of PRODUCTS) {
      expect(productDomainSet(product, 'local')).toEqual(product.domains.local);
      expect(productDomainSet(product, 'local', 0, null)).toEqual(product.domains.local);
      expect(productDomainSet(product, 'local', 1, null)).toEqual(
        localDomainSet(product.domains.local, 1)
      );
    }
  });

  it('returns staging and production as declared, whatever the base', () => {
    for (const product of PRODUCTS) {
      for (const environment of ['staging', 'production'] as const) {
        expect(productDomainSet(product, environment, 0, BASE)).toBe(product.domains[environment]);
      }
    }
  });

  it('refuses a base together with a slot above 0', () => {
    expect(() => productDomainSet(PRODUCTS[0], 'local', 1, BASE)).toThrow(/slot 0/);
  });
});

describe('parsePublicHost', () => {
  it('reads <label><base> as that label on slot 0', () => {
    expect(parsePublicHost('notes--pr-12.example.com', BASE)).toEqual({
      slotZeroHost: `notes.localhost:${LOCAL_FRONT_DOOR_PORT}`,
    });
    expect(parsePublicHost(' Notes--PR-12.example.com ', BASE)).toEqual({
      slotZeroHost: `notes.localhost:${LOCAL_FRONT_DOOR_PORT}`,
    });
  });

  it.each([
    '--pr-12.example.com',
    'example.com',
    'pr-12.example.com',
    'notes--pr-13.example.com',
    `notes--pr-12.example.com:${LOCAL_FRONT_DOOR_PORT}`,
    'notes--pr-12.example.com.evil.com',
    'evil.com/notes--pr-12.example.com',
    'a.notes--pr-12.example.com',
    'notes--x--pr-12.example.com',
    'notes---pr-12.example.com',
    '',
  ])('is null for %j', (host) => {
    expect(parsePublicHost(host, BASE)).toBeNull();
  });
});

describe('matchProduct — a preview host names its product only on the configured base', () => {
  it('matches every product at <id><base>', () => {
    for (const product of PRODUCTS) {
      expect(matchProduct(`${product.id}${BASE}`, 'local', { localBase: BASE })?.id).toBe(
        product.id
      );
      expect(
        matchProduct(`${product.id}${BASE}`, 'local', { localSlot: 0, localBase: BASE })?.id
      ).toBe(product.id);
    }
  });

  it(`still matches <id>.localhost:${LOCAL_FRONT_DOOR_PORT}, which the stack reaches itself by`, () => {
    for (const product of PRODUCTS) {
      expect(
        matchProduct(`${product.id}.localhost:${LOCAL_FRONT_DOOR_PORT}`, 'local', {
          localSlot: 0,
          localBase: BASE,
        })?.id
      ).toBe(product.id);
    }
  });

  it('matches no public host when no base is configured', () => {
    for (const options of [{}, { localSlot: 0 }, { localBase: null }]) {
      expect(matchProduct('notes--pr-12.example.com', 'local', options)).toBeNull();
    }
  });

  it.each([
    'notes--pr-13.example.com',
    'notes--pr-12.example.com.evil.com',
    'notes--pr-12.evil.com',
    'example.com',
    'notes.example.com',
    'notes.example.dev',
    'notes-vite--pr-12.example.com',
    'unknown--pr-12.example.com',
    '--pr-12.example.com',
  ])('matches nothing for %j', (host) => {
    expect(matchProduct(host, 'local', { localBase: BASE })).toBeNull();
  });

  it('does not read a base outside local', () => {
    for (const environment of ['staging', 'production'] as const) {
      expect(matchProduct('notes--pr-12.example.com', environment, { localBase: BASE })).toBe(null);
      for (const product of PRODUCTS) {
        const host = new URL(product.domains[environment].apex).host;
        expect(matchProduct(host, environment, { localBase: BASE })?.id).toBe(product.id);
      }
    }
  });
});

describe('deriveAuthConfig with a base', () => {
  it('derives every origin-bound value from https://<id><base>, and trusts that origin alone', () => {
    for (const product of PRODUCTS) {
      const origin = `https://${product.id}${BASE}`;
      const cfg = deriveAuthConfig(product, 'local', {}, { localBase: BASE });
      expect(cfg.baseURL).toBe(origin);
      expect(cfg.origin).toBe(origin);
      expect(cfg.authOrigin).toBe(origin);
      expect(cfg.rpID).toBe(`${product.id}${BASE}`);
      expect(cfg.cookieDomain).toBeNull();
      expect(cfg.trustedOrigins).toEqual([origin]);
    }
  });

  it('is host-only with a full-host rpID whatever the product declares', () => {
    const shared = {
      ...atlas(),
      auth: { ...atlas().auth, rpIdOverride: 'example.com' },
    };
    expect(shared.auth.cookieStrategy).toBe('shared-domain');
    expect(shared.auth.rpIdRule).toBe('base-domain');
    const cfg = deriveAuthConfig(shared, 'local', {}, { localBase: BASE });
    // A registrable-domain rpID or cookie would reach the private apps on the zone.
    expect(cfg.rpID).toBe('atlas--pr-12.example.com');
    expect(cfg.cookieDomain).toBeNull();
  });

  it('is unchanged with no base', () => {
    for (const product of PRODUCTS) {
      expect(deriveAuthConfig(product, 'local', {}, { localBase: null })).toEqual(
        deriveAuthConfig(product, 'local')
      );
      expect(deriveAuthConfig(product, 'local').trustedOrigins).toEqual([
        `http://${product.id}.localhost:${LOCAL_FRONT_DOOR_PORT}`,
        `http://${product.id}-vite.localhost:${LOCAL_FRONT_DOOR_PORT}`,
      ]);
    }
  });

  it('ignores the base in staging and production', () => {
    for (const product of PRODUCTS) {
      for (const environment of ['staging', 'production'] as const) {
        expect(deriveAuthConfig(product, environment, {}, { localBase: BASE })).toEqual(
          deriveAuthConfig(product, environment)
        );
      }
    }
  });
});
