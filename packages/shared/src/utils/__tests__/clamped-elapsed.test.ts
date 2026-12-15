import { afterEach, describe, expect, it, vi } from 'vitest';
import { clampedElapsed } from '../clamped-elapsed.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('clampedElapsed', () => {
  it('returns a positive number when the wall clock has advanced past startTimeMs', () => {
    const elapsed = clampedElapsed(Date.now() - 50);
    expect(elapsed).toBeGreaterThanOrEqual(50);
    expect(elapsed).toBeLessThanOrEqual(200);
  });

  it('returns zero when the wall clock is before startTimeMs (backwards step)', () => {
    const t = 1_700_000_000_000;
    vi.spyOn(Date, 'now')
      .mockReturnValueOnce(t)
      .mockReturnValue(t - 5000);
    expect(clampedElapsed(t)).toBe(0);
  });

  it('returns zero when the wall clock is exactly at startTimeMs', () => {
    const t = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(t);
    expect(clampedElapsed(t)).toBe(0);
  });
});
