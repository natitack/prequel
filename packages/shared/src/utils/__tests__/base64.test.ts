/** Regression tests for a size-dependent crash: the naive spread throws past about 125k bytes. */

import { describe, it, expect } from 'vitest';
import { arrayBufferToBase64, base64ToUint8Array } from '../base64.js';

/** Deterministic, poorly-compressible bytes — a stand-in for real PNG data. */
function bytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) out[i] = (i * 7 + (i >> 8) * 13) % 256;
  return out;
}

describe('arrayBufferToBase64', () => {
  it('encodes an empty buffer', () => {
    expect(arrayBufferToBase64(new Uint8Array(0))).toBe('');
  });

  it('matches btoa for a small payload', () => {
    const data = bytes(64);
    const naive = btoa(String.fromCharCode(...data));
    expect(arrayBufferToBase64(data)).toBe(naive);
  });

  it('accepts an ArrayBuffer as well as a Uint8Array', () => {
    const data = bytes(1000);
    expect(arrayBufferToBase64(data.buffer as ArrayBuffer)).toBe(arrayBufferToBase64(data));
  });

  it.each([1, 2, 3, 0x7fff, 0x8000, 0x8001, 0x10000])(
    'round-trips exactly at length %i',
    (length) => {
      const data = bytes(length);
      expect(base64ToUint8Array(arrayBufferToBase64(data))).toEqual(data);
    }
  );

  // 30s, not the 10s default: coverage instrumentation makes this 638 KB round trip slow.
  it('encodes 638 KB — the worst-case chart PNG — without throwing', () => {
    const data = bytes(638_106);
    const encoded = arrayBufferToBase64(data);
    expect(encoded.length).toBeGreaterThan(850_000);
    expect(base64ToUint8Array(encoded)).toEqual(data);
  }, 30_000);

  it('is not the naive implementation — which throws at this size', () => {
    // Pins the failure being fixed, so a return to the spread fails here.
    const data = bytes(200_000);
    expect(() => btoa(String.fromCharCode(...data))).toThrow(RangeError);
    expect(() => arrayBufferToBase64(data)).not.toThrow();
  });
});

describe('base64ToUint8Array', () => {
  it('decodes an empty string', () => {
    expect(base64ToUint8Array('')).toEqual(new Uint8Array(0));
  });

  it('preserves high bytes', () => {
    const data = new Uint8Array([0, 1, 127, 128, 254, 255]);
    expect(base64ToUint8Array(arrayBufferToBase64(data))).toEqual(data);
  });
});
