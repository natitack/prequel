/** Base64 for binary data of any size. */
// Spreading a buffer into `fromCharCode` throws past about 125k bytes, so this encodes in chunks.

const CHUNK_SIZE = 0x8000;

export function arrayBufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
    // `subarray`, not `slice`: a view rather than a copy of every chunk.
    binary += String.fromCharCode.apply(
      null,
      bytes.subarray(offset, offset + CHUNK_SIZE) as unknown as number[]
    );
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
