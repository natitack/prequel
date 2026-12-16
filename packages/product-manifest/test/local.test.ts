import { describe, expect, it } from 'vitest';
import {
  LOCAL_FRONT_DOOR_PORT,
  PRODUCTS,
  localDomainSet,
  localHostname,
  localOrigin,
  parseDevSlot,
  parseLocalHost,
  productDomainSet,
  viteLabel,
  withLocalSlot,
  type DomainSet,
} from '../src/index.js';

/**
 * The local stack is named by hostname: `<id>.localhost` behind the front
 * door, and a dev slot is a label in that hostname. Read through the barrel,
 * because the workers import it from there.
 */

const LOCAL: DomainSet = {
  apex: `http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}`,
  extraTrustedOrigins: [
    `http://notes-vite.localhost:${LOCAL_FRONT_DOOR_PORT}`,
    'http://127.0.0.1:5176',
  ],
};

describe("a product's local domain set is derived from its id", () => {
  it('puts every product at <id>.localhost on the front-door port, with its Vite origin trusted', () => {
    for (const product of PRODUCTS) {
      expect(product.domains.local.apex).toBe(
        `http://${product.id}.localhost:${LOCAL_FRONT_DOOR_PORT}`
      );
      expect(product.domains.local.extraTrustedOrigins).toEqual([
        `http://${product.id}-vite.localhost:${LOCAL_FRONT_DOOR_PORT}`,
      ]);
    }
  });

  it('keeps the allocated ports beside the origins, distinct across every product', () => {
    const ports = [...PRODUCTS.flatMap((p) => [p.domains.local.port, p.domains.local.vitePort])];
    expect(new Set(ports).size).toBe(ports.length);
    expect(ports).not.toContain(LOCAL_FRONT_DOOR_PORT);
  });
});

describe('localHostname / localOrigin', () => {
  it('names slot 0 bare and a later slot with its label', () => {
    expect(localHostname('notes')).toBe('notes.localhost');
    expect(localHostname('notes', 0)).toBe('notes.localhost');
    expect(localHostname('notes', 2)).toBe('notes.s2.localhost');
    expect(localOrigin(viteLabel('ledger'), 1)).toBe(
      `http://ledger-vite.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`
    );
  });

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY])('refuses slot %s', (slot) => {
    expect(() => localHostname('x', slot)).toThrow(/non-negative integer/);
  });
});

describe('parseLocalHost', () => {
  it('reads the slot and the slot-0 host, with or without a port', () => {
    expect(parseLocalHost(`notes.localhost:${LOCAL_FRONT_DOOR_PORT}`)).toEqual({
      slot: 0,
      slotZeroHost: `notes.localhost:${LOCAL_FRONT_DOOR_PORT}`,
    });
    expect(parseLocalHost(` Notes.S1.localhost:${LOCAL_FRONT_DOOR_PORT} `)).toEqual({
      slot: 1,
      slotZeroHost: `notes.localhost:${LOCAL_FRONT_DOOR_PORT}`,
    });
    expect(parseLocalHost('ledger.s12.localhost')).toEqual({
      slot: 12,
      slotZeroHost: 'ledger.localhost',
    });
  });

  it.each([
    'localhost:8807',
    `notes.s0.localhost:${LOCAL_FRONT_DOOR_PORT}`,
    `notes.s01.localhost:${LOCAL_FRONT_DOOR_PORT}`,
    `notes.sx.localhost:${LOCAL_FRONT_DOOR_PORT}`,
    `a.b.localhost:${LOCAL_FRONT_DOOR_PORT}`,
    'notes.localhost.evil.com',
    `notes.localhost:${LOCAL_FRONT_DOOR_PORT}.evil.com`,
    '',
  ])('is null for %j', (host) => {
    expect(parseLocalHost(host)).toBeNull();
  });
});

describe('withLocalSlot / localDomainSet', () => {
  it('is the identity on slot 0, for every product', () => {
    for (const product of PRODUCTS) {
      expect(localDomainSet(product.domains.local, 0)).toEqual(product.domains.local);
    }
  });

  it('moves the apex and every <label>.localhost trusted origin to the slot', () => {
    expect(localDomainSet(LOCAL, 1)).toEqual({
      apex: `http://notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`,
      extraTrustedOrigins: [
        `http://notes-vite.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`,
        'http://127.0.0.1:5176',
      ],
    });
  });

  it('returns a copy and leaves its input as it was', () => {
    const input: DomainSet = { ...LOCAL, extraTrustedOrigins: [...LOCAL.extraTrustedOrigins] };
    const output = localDomainSet(input, 1);
    expect(input).toEqual(LOCAL);
    expect(output).not.toBe(input);
    expect(output.extraTrustedOrigins).not.toBe(input.extraTrustedOrigins);
  });

  it('keeps the rest of the URL verbatim', () => {
    // No `new URL(...).toString()` round trip: that appends a `/`, and an apex
    // ending in one makes `${apex}/api` a double slash.
    expect(withLocalSlot(`http://notes.localhost:${LOCAL_FRONT_DOOR_PORT}/app?x=1`, 2)).toBe(
      `http://notes.s2.localhost:${LOCAL_FRONT_DOOR_PORT}/app?x=1`
    );
    expect(withLocalSlot('http://notes.localhost', 2)).toBe('http://notes.s2.localhost');
  });

  it('leaves every URL that is not a slot-0 <label>.localhost origin untouched', () => {
    for (const product of PRODUCTS) {
      expect(localDomainSet(product.domains.staging, 1)).toEqual(product.domains.staging);
      expect(localDomainSet(product.domains.production, 1)).toEqual(product.domains.production);
    }
    for (const url of [
      `http://localhost:${LOCAL_FRONT_DOOR_PORT}/api/notes/oauth/callback`,
      'https://example.dev',
      `http://notes.localhost.example.com:${LOCAL_FRONT_DOOR_PORT}`,
      `http://notes.s1.localhost:${LOCAL_FRONT_DOOR_PORT}`,
      'http://127.0.0.1:8791',
    ]) {
      expect(withLocalSlot(url, 2)).toBe(url);
    }
  });

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY])('refuses slot %s', (slot) => {
    expect(() => localDomainSet(LOCAL, slot)).toThrow(/non-negative integer/);
  });
});

describe('productDomainSet', () => {
  it('moves the local domain set to the slot', () => {
    for (const product of PRODUCTS) {
      expect(productDomainSet(product, 'local', 1)).toEqual(
        localDomainSet(product.domains.local, 1)
      );
    }
  });

  it('returns staging and production as declared, whatever the slot', () => {
    for (const product of PRODUCTS) {
      for (const environment of ['staging', 'production'] as const) {
        expect(productDomainSet(product, environment, 1)).toBe(product.domains[environment]);
      }
    }
  });
});

describe('parseDevSlot', () => {
  it('reads an absent or empty value as 0', () => {
    expect(parseDevSlot(undefined)).toBe(0);
    expect(parseDevSlot('')).toBe(0);
  });

  it.each([
    ['0', 0],
    ['1', 1],
    ['2', 2],
  ])('reads %j as %d', (raw, expected) => {
    expect(parseDevSlot(raw)).toBe(expected);
  });

  it.each(['-1', '1e3', ' 1', '1 ', '1.5', 'abc', '0x1', '99999999999999999999'])(
    'throws on %j, naming the variable',
    (raw) => {
      expect(() => parseDevSlot(raw)).toThrow(/DEV_SLOT/);
    }
  );
});
