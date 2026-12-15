/**
 * `readPngHeader` and `encodeIco` do the byte arithmetic that lets `app-icons:check` verify rasters
 * without the native rasterizer, which keeps the oracle sub-second and platform-free.
 */
import { describe, it, expect } from 'vitest';
import { encodeIco, readPngHeader } from '../src/icons/index.js';

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** A minimal well-formed PNG prefix: signature + a complete IHDR chunk. */
function pngWithHeader(width: number, height: number, colorType: number): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set(SIGNATURE, 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  bytes[24] = 8;
  bytes[25] = colorType;
  return bytes;
}

describe('readPngHeader', () => {
  it('reads dimensions and colour type out of IHDR', () => {
    expect(readPngHeader(pngWithHeader(180, 180, 2))).toEqual({
      width: 180,
      height: 180,
      colorType: 2,
    });
    expect(readPngHeader(pngWithHeader(512, 512, 6)).colorType).toBe(6);
  });

  it('handles dimensions with the high bit set without going negative', () => {
    // A naive `<<` chain sign-extends; the `>>> 0` is what keeps this positive.
    expect(readPngHeader(pngWithHeader(0x80000001, 4, 2)).width).toBe(0x80000001);
  });

  it('rejects anything that is not a PNG with IHDR first', () => {
    expect(() => readPngHeader(new Uint8Array(10))).toThrow(/too short/);
    const badSig = pngWithHeader(1, 1, 2);
    badSig[0] = 0;
    expect(() => readPngHeader(badSig)).toThrow(/bad signature/);
    const badChunk = pngWithHeader(1, 1, 2);
    badChunk.set([0x49, 0x44, 0x41, 0x54], 12);
    expect(() => readPngHeader(badChunk)).toThrow(/expected IHDR/);
  });
});

describe('encodeIco', () => {
  const payload = pngWithHeader(32, 32, 6);

  it('lays out ICONDIR + ICONDIRENTRY + payload at the documented offsets', () => {
    const ico = encodeIco([{ size: 32, png: payload }]);
    const view = new DataView(ico.buffer, ico.byteOffset, ico.byteLength);
    expect(view.getUint16(0, true)).toBe(0);
    expect(view.getUint16(2, true)).toBe(1);
    expect(view.getUint16(4, true)).toBe(1);
    expect(ico[6]).toBe(32);
    expect(ico[7]).toBe(32);
    expect(view.getUint16(10, true)).toBe(1);
    expect(view.getUint16(12, true)).toBe(32);
    expect(view.getUint32(14, true)).toBe(payload.length);
    expect(view.getUint32(18, true)).toBe(22);

    // The payload lands intact at its declared offset, and nothing trails it.
    expect(ico.slice(22)).toEqual(payload);
    expect(ico.length).toBe(22 + payload.length);
  });

  it('encodes a 256px entry as 0, the only representation the byte has', () => {
    const ico = encodeIco([{ size: 256, png: payload }]);
    expect(ico[6]).toBe(0);
    expect(ico[7]).toBe(0);
  });

  it('places every payload correctly when there are several', () => {
    const second = pngWithHeader(48, 48, 6);
    const ico = encodeIco([
      { size: 32, png: payload },
      { size: 48, png: second },
    ]);
    const view = new DataView(ico.buffer, ico.byteOffset, ico.byteLength);
    const headerBytes = 6 + 2 * 16;
    expect(view.getUint16(4, true)).toBe(2);
    expect(view.getUint32(18, true)).toBe(headerBytes);
    expect(view.getUint32(18 + 16, true)).toBe(headerBytes + payload.length);
    expect(ico.slice(headerBytes, headerBytes + payload.length)).toEqual(payload);
    expect(ico.slice(headerBytes + payload.length)).toEqual(second);
  });

  it('is deterministic — no timestamps, no compression', () => {
    expect(encodeIco([{ size: 32, png: payload }])).toEqual(
      encodeIco([{ size: 32, png: payload }])
    );
  });

  it('refuses an empty container or an unrepresentable size', () => {
    expect(() => encodeIco([])).toThrow(/no entries/);
    expect(() => encodeIco([{ size: 257, png: payload }])).toThrow(/representable/);
    expect(() => encodeIco([{ size: 0, png: payload }])).toThrow(/representable/);
  });
});
