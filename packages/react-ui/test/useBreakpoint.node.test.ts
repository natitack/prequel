// @vitest-environment node
/**
 * The no-`window` arm of `useBreakpoint`: `test/setup.ts` skips its DOM mocks here, so
 * the guard cannot run under happy-dom.
 */

import { describe, it, expect } from 'vitest';
import { matchesBreakpoint, BREAKPOINTS } from '../src/hooks/useBreakpoint';

describe('useBreakpoint in a non-browser environment', () => {
  it('has no window to read', () => {
    expect(typeof window).toBe('undefined');
  });

  it('matchesBreakpoint is false for every breakpoint rather than throwing', () => {
    for (const breakpoint of Object.keys(BREAKPOINTS) as (keyof typeof BREAKPOINTS)[]) {
      expect(matchesBreakpoint(breakpoint)).toBe(false);
    }
  });
});
