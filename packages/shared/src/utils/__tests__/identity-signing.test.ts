import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  claimFor,
  fromBase64Url,
  IDENTITY_SKEW_MS,
  identityKeysOf,
  signIdentity,
  toBase64Url,
  verifyIdentity,
} from '../identity-signing.js';
import type { UserContext } from '../../types/auth.js';

const NOW = Date.UTC(2026, 10, 19, 12);
const AT = '2026-11-19T12:00:00.000Z';
const OWNER: UserContext = {
  userId: 'u1',
  email: 'owner@example.test',
  permissions: [],
  authenticatedAt: AT,
};
const INTRUDER: UserContext = { ...OWNER, userId: 'u2', email: 'someone@example.test' };

/** One key pair per signer, as a deploy would hand them out. */
async function pair() {
  const generated = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  return {
    privateKey: toBase64Url(
      (await crypto.subtle.exportKey('pkcs8', generated.privateKey)) as ArrayBuffer
    ),
    publicKey: toBase64Url(
      (await crypto.subtle.exportKey('raw', generated.publicKey)) as ArrayBuffer
    ),
  };
}

let gateway: Awaited<ReturnType<typeof pair>>;
let sibling: Awaited<ReturnType<typeof pair>>;
let keys: Record<string, string>;

beforeAll(async () => {
  gateway = await pair();
  sibling = await pair();
  keys = { 'api-gateway-worker': gateway.publicKey, 'sibling-worker': sibling.publicKey };
});

const request = (url = 'https://notes-worker/api/v1/notes', method = 'POST') =>
  new Request(url, { method });

const claim = (over: Partial<Parameters<typeof verifyIdentity>[2]> = {}) => ({
  method: 'POST',
  url: 'https://notes-worker/api/v1/notes',
  workerId: 'api-gateway-worker',
  userContext: btoa(JSON.stringify(OWNER)),
  ...over,
});

describe('a signed identity claim', () => {
  it('verifies for the request it was signed for', async () => {
    const header = await signIdentity(
      gateway.privateKey,
      claimFor(request(), 'api-gateway-worker', OWNER, NOW)
    );
    expect(header).toMatch(/^v1\.\d+\.[A-Za-z0-9_-]+$/);
    expect(await verifyIdentity(keys, header!, claim(), NOW)).toEqual({ valid: true });
  });

  // Each of these is a field the signature covers; altering one must not verify.
  it.each([
    ['the user context', { userContext: btoa(JSON.stringify(INTRUDER)) }],
    ['the method', { method: 'DELETE' }],
    ['the path', { url: 'https://notes-worker/api/v1/admin' }],
    ['the query', { url: 'https://notes-worker/api/v1/notes?all=1' }],
  ])('does not verify when %s changed in flight', async (_what, over) => {
    const header = await signIdentity(
      gateway.privateKey,
      claimFor(request(), 'api-gateway-worker', OWNER, NOW)
    );
    expect(await verifyIdentity(keys, header!, claim(over), NOW)).toEqual({
      valid: false,
      error: 'identity signature does not cover this request',
    });
  });

  // The point of the whole exercise: a compromised sibling cannot mint an identity for another.
  it('does not verify a signature from one worker presented as another', async () => {
    const header = await signIdentity(
      sibling.privateKey,
      claimFor(request(), 'api-gateway-worker', OWNER, NOW)
    );
    expect(await verifyIdentity(keys, header!, claim(), NOW)).toEqual({
      valid: false,
      error: 'identity signature does not cover this request',
    });
  });

  it("verifies under the signer's own name, so a worker may still assert for itself", async () => {
    const header = await signIdentity(
      sibling.privateKey,
      claimFor(request(), 'sibling-worker', OWNER, NOW)
    );
    expect(await verifyIdentity(keys, header!, claim({ workerId: 'sibling-worker' }), NOW)).toEqual(
      {
        valid: true,
      }
    );
  });

  it('refuses a caller whose key is not deployed', async () => {
    const header = await signIdentity(
      gateway.privateKey,
      claimFor(request(), 'rogue-worker', OWNER, NOW)
    );
    expect(await verifyIdentity(keys, header!, claim({ workerId: 'rogue-worker' }), NOW)).toEqual({
      valid: false,
      error: 'no identity key for rogue-worker',
    });
  });
});

describe('the skew bound', () => {
  const header = () =>
    signIdentity(gateway.privateKey, claimFor(request(), 'api-gateway-worker', OWNER, NOW));

  it.each([
    ['at the bound, late', IDENTITY_SKEW_MS],
    ['at the bound, early', -IDENTITY_SKEW_MS],
  ])('accepts %s', async (_what, drift) => {
    expect(await verifyIdentity(keys, (await header())!, claim(), NOW + drift)).toEqual({
      valid: true,
    });
  });

  it.each([
    ['past the bound, late', IDENTITY_SKEW_MS + 1],
    ['past the bound, early', -(IDENTITY_SKEW_MS + 1)],
  ])('refuses %s', async (_what, drift) => {
    expect(await verifyIdentity(keys, (await header())!, claim(), NOW + drift)).toEqual({
      valid: false,
      error: 'identity signature is outside the allowed skew',
    });
  });
});

describe('a header that is not a signature', () => {
  it.each([
    ['empty', '', 'identity signature is not v1'],
    ['another version', 'v2.1.abc', 'identity signature is not v1'],
    ['too few parts', 'v1.abc', 'identity signature is not v1'],
    ['no time', 'v1.soon.abc', 'identity signature has no time'],
  ])('refuses one that is %s', async (_what, header, error) => {
    expect(await verifyIdentity(keys, header, claim(), NOW)).toEqual({ valid: false, error });
  });

  it('refuses one whose signature is not base64url', async () => {
    expect(await verifyIdentity(keys, `v1.${NOW}.not base64!`, claim(), NOW)).toEqual({
      valid: false,
      error: 'identity signature is not base64url',
    });
  });
});

describe('key material', () => {
  it('signs nothing when the private key is unreadable', async () => {
    expect(await signIdentity('not a key', claimFor(request(), 'w', OWNER, NOW))).toBeNull();
  });

  it('refuses when the public key is unreadable', async () => {
    const header = await signIdentity(
      gateway.privateKey,
      claimFor(request(), 'api-gateway-worker', OWNER, NOW)
    );
    expect(
      await verifyIdentity({ 'api-gateway-worker': 'rubbish' }, header!, claim(), NOW)
    ).toEqual({ valid: false, error: 'identity key for api-gateway-worker is unreadable' });
  });

  it('round-trips base64url, and reads nothing else', () => {
    const bytes = new Uint8Array([0, 1, 250, 255]);
    expect(fromBase64Url(toBase64Url(bytes.buffer))).toEqual(bytes);
    expect(fromBase64Url('has spaces')).toBeNull();
  });
});

// A worker serves many requests from one isolate, and a promise settles only in the request that
// made it, so a key import a request abandons must not stall the next one.
describe('the imported key cache', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const BOUND_MS = 1_000;
  const within = async <T>(work: Promise<T>) => {
    let bound: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        work,
        new Promise<'still pending'>((resolve) => {
          bound = setTimeout(() => resolve('still pending'), BOUND_MS);
        }),
      ]);
    } finally {
      clearTimeout(bound);
    }
  };
  const stallFirstImport = () =>
    vi
      .spyOn(crypto.subtle, 'importKey')
      .mockImplementationOnce(() => new Promise<CryptoKey>(() => {}));

  it('signs when an earlier import never settled', async () => {
    const signer = await pair();
    const importKey = stallFirstImport();
    const sign = () =>
      signIdentity(signer.privateKey, claimFor(request(), 'api-gateway-worker', OWNER, NOW));

    void sign();

    expect(await within(sign())).toMatch(/^v1\.\d+\.[A-Za-z0-9_-]+$/);
    expect(importKey).toHaveBeenCalledTimes(2);
  });

  it('verifies when an earlier import never settled', async () => {
    const signer = await pair();
    const header = await signIdentity(
      signer.privateKey,
      claimFor(request(), 'api-gateway-worker', OWNER, NOW)
    );
    const importKey = stallFirstImport();
    const verify = () =>
      verifyIdentity({ 'api-gateway-worker': signer.publicKey }, header!, claim(), NOW);

    void verify();

    expect(await within(verify())).toEqual({ valid: true });
    expect(importKey).toHaveBeenCalledTimes(2);
  });

  it('imports each key once, then reuses it', async () => {
    const signer = await pair();
    const importKey = vi.spyOn(crypto.subtle, 'importKey');
    const deployed = { 'api-gateway-worker': signer.publicKey };

    for (let call = 0; call < 3; call++) {
      const header = await signIdentity(
        signer.privateKey,
        claimFor(request(), 'api-gateway-worker', OWNER, NOW)
      );
      expect(await verifyIdentity(deployed, header!, claim(), NOW)).toEqual({ valid: true });
    }

    expect(importKey).toHaveBeenCalledTimes(2);
  });
});

describe('identityKeysOf', () => {
  it('reads a map of deployed keys', () => {
    expect(identityKeysOf('{"a":"AAA","b":"BBB"}')).toEqual({ a: 'AAA', b: 'BBB' });
  });

  // No keys yet is the state this lands in, and it must read as "none", never as a crash.
  it.each([
    ['undefined', undefined],
    ['empty', ''],
    ['not json', '{'],
    ['an array', '[]'],
    ['null', 'null'],
  ])('is empty for %s', (_what, raw) => {
    expect(identityKeysOf(raw)).toEqual({});
  });

  it('drops an entry that is not a string', () => {
    expect(identityKeysOf('{"a":"AAA","b":7,"c":""}')).toEqual({ a: 'AAA' });
  });
});
