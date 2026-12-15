/** FNV-1a, 32-bit: a synchronous, non-cryptographic digest for stable bucketing keys. */
// Synchronous on purpose: callers key requests with it on the request path, and
// `crypto.subtle` would make each key an await.
export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    // Math.imul, not `*`: a 32-bit product past 2^53 loses its low bits.
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

export function fnv1a32Hex(input: string): string {
  return fnv1a32(input).toString(16);
}
