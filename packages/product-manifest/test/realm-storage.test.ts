import { describe, it, expect } from 'vitest';
import { PRODUCTS, realmsInUse, authDbBindingName, authCookiePrefix } from '../src/index.js';
import { LEDGER, atlas, withAuth } from './fixtures.js';

/**
 * Where each realm's identity lives: its D1 binding and cookie prefix. These
 * name a live database and a live cookie, so every value is a literal.
 */
describe('realm storage — D1 binding and cookie prefix', () => {
  it('derives both for every realm in use', () => {
    const byRealm = Object.fromEntries(
      realmsInUse().map((realm) => [
        realm,
        {
          binding: authDbBindingName(realm),
          prefixes: [
            ...new Set(
              PRODUCTS.filter((p) => p.auth.realm === realm).map((p) => authCookiePrefix(p))
            ),
          ],
        },
      ])
    );
    expect(byRealm).toEqual({
      notes: { binding: 'AUTH_DB_NOTES', prefixes: ['notes'] },
    });
  });

  it('gives a realm no product declares the conventional binding', () => {
    expect(authDbBindingName('multi-word')).toBe('AUTH_DB_MULTI_WORD');
  });

  it('never gives two realms in use the same binding or cookie prefix', () => {
    const realms = realmsInUse();
    expect(new Set(realms.map((realm) => authDbBindingName(realm))).size).toBe(realms.length);
    const prefixByRealm = new Map(PRODUCTS.map((p) => [p.auth.realm, authCookiePrefix(p)]));
    expect(new Set(prefixByRealm.values()).size).toBe(realms.length);
  });

  it('gives products sharing a realm one cookie prefix, and products in two realms two', () => {
    const twin = withAuth(LEDGER, {}, 'ledger-twin');
    expect(authCookiePrefix(twin)).toBe(authCookiePrefix(LEDGER));
    expect(authCookiePrefix(atlas())).not.toBe(authCookiePrefix(LEDGER));
  });
});
