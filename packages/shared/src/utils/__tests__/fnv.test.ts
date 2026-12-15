import { describe, expect, it } from 'vitest';
import { fnv1a32, fnv1a32Hex } from '../fnv.js';

describe('fnv1a32', () => {
  // Pins the values api-gateway-worker's inline loop produced, so its KV keys stay put.
  it('matches the published FNV-1a 32-bit vectors', () => {
    expect(fnv1a32('')).toBe(0x811c9dc5);
    expect(fnv1a32('a')).toBe(0xe40c292c);
    expect(fnv1a32('foobar')).toBe(0xbf9cf968);
  });

  it('returns an unsigned 32-bit integer', () => {
    for (const input of ['', 'a', 'foobar', 'x'.repeat(1000), '💥']) {
      const hash = fnv1a32(input);
      expect(Number.isInteger(hash)).toBe(true);
      expect(hash).toBeGreaterThanOrEqual(0);
      expect(hash).toBeLessThanOrEqual(0xffffffff);
    }
  });

  it('is deterministic and sensitive to order', () => {
    expect(fnv1a32('ab')).toBe(fnv1a32('ab'));
    expect(fnv1a32('ab')).not.toBe(fnv1a32('ba'));
  });

  it('spreads sequential inputs across sampling buckets', () => {
    // Trace ids are near-sequential, and the tap samples on `fnv1a32(traceId) % 10`.
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) seen.add(fnv1a32(`trace-${i}`) % 10);
    expect(seen.size).toBe(10);
  });

  it('renders as hex without a sign or 0x prefix', () => {
    expect(fnv1a32Hex('foobar')).toBe('bf9cf968');
    expect(fnv1a32Hex('')).toMatch(/^[0-9a-f]+$/);
  });
});
