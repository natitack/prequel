/**
 * Pure byte handling for the raster icons: read a PNG header, and write an ICO container.
 * No Node imports, so `--check` verifies PNGs without loading the native rasterizer.
 */

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export interface PngHeader {
  width: number;
  height: number;
  /** PNG colour type 2 is truecolour with no alpha. iOS composites alpha onto black. */
  colorType: number;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    // `>>> 0` because a leading bit set would otherwise make this negative.
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

/** Parse the IHDR chunk, which the spec requires first; its data is always 13 bytes. */
export function readPngHeader(bytes: Uint8Array): PngHeader {
  if (bytes.length < 33) {
    throw new Error(`readPngHeader: file is ${bytes.length} bytes — too short to hold an IHDR`);
  }
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) {
      throw new Error('readPngHeader: not a PNG (bad signature)');
    }
  }
  const type = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (type !== 'IHDR') {
    throw new Error(`readPngHeader: first chunk is "${type}", expected IHDR`);
  }
  return {
    width: readUint32BE(bytes, 16),
    height: readUint32BE(bytes, 20),
    colorType: bytes[25],
  };
}

export interface IcoEntry {
  /** Edge in px. 256 is encoded as 0 in the directory; larger is unrepresentable. */
  size: number;
  png: Uint8Array;
}

const ICONDIR_BYTES = 6;
const ICONDIRENTRY_BYTES = 16;

export function encodeIco(entries: readonly IcoEntry[]): Uint8Array {
  if (entries.length === 0) {
    throw new Error('encodeIco: no entries — an empty .ico is not a valid file');
  }
  for (const entry of entries) {
    if (entry.size < 1 || entry.size > 256) {
      throw new Error(`encodeIco: size ${entry.size} is outside the representable range 1-256`);
    }
  }

  const headerBytes = ICONDIR_BYTES + entries.length * ICONDIRENTRY_BYTES;
  const total = headerBytes + entries.reduce((sum, e) => sum + e.png.length, 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);

  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true);
  view.setUint16(4, entries.length, true);

  let dir = ICONDIR_BYTES;
  let payload = headerBytes;
  for (const entry of entries) {
    const dim = entry.size === 256 ? 0 : entry.size;
    out[dir] = dim;
    out[dir + 1] = dim;
    out[dir + 2] = 0;
    out[dir + 3] = 0;
    view.setUint16(dir + 4, 1, true);
    view.setUint16(dir + 6, 32, true);
    view.setUint32(dir + 8, entry.png.length, true);
    view.setUint32(dir + 12, payload, true);

    out.set(entry.png, payload);
    dir += ICONDIRENTRY_BYTES;
    payload += entry.png.length;
  }

  return out;
}
