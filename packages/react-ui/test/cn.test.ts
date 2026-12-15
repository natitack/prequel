// @vitest-environment node

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { cn } from '../src/lib/cn';

// Read from disk, not imported: vitest's `css: false` yields an empty module for `?raw`.
// Derived from tokens.css, so a new `--radius-*` token that `cn.ts` lacks fails here.
const RADIUS_TIERS_FROM_CSS = [
  ...readFileSync(path.join(process.cwd(), 'src/styles/tokens.css'), 'utf8').matchAll(
    /^\s*--radius-([a-z]+):/gm
  ),
].map((m) => m[1]);

describe('cn()', () => {
  it('returns a single class unchanged', () => {
    expect(cn('p-4')).toBe('p-4');
  });

  it('drops falsy/conditional classes', () => {
    const hidden = false as boolean;
    expect(cn('a', hidden && 'b', 'c')).toBe('a c');
  });

  it('coalesces conflicting Tailwind core classes (last wins)', () => {
    expect(cn('bg-red-500', 'bg-blue-500')).toBe('bg-blue-500');
  });

  describe('custom OKLCH scale awareness (extendTailwindMerge)', () => {
    // Custom scales are registered per group, so conflicts resolve within one scale.

    // Without `divide-color`, both classes survive a merge and CSS source order decides.
    it('coalesces conflicting custom-scale divide utilities (last wins)', () => {
      expect(cn('divide-border-structural', 'divide-border-interactive')).toBe(
        'divide-border-interactive'
      );
      expect(cn('divide-neutral-6', 'divide-border-structural')).toBe('divide-border-structural');
    });

    it('coalesces conflicting custom-scale bg utilities (last wins)', () => {
      expect(cn('bg-primary-9', 'bg-primary-10')).toBe('bg-primary-10');
    });

    it('coalesces conflicting custom-scale text utilities', () => {
      expect(cn('text-destructive-11', 'text-destructive-12')).toBe('text-destructive-12');
    });

    it('coalesces conflicting custom-scale border utilities', () => {
      expect(cn('border-warning-6', 'border-warning-7')).toBe('border-warning-7');
    });

    it('coalesces conflicting custom-scale ring color utilities', () => {
      expect(cn('ring-primary-7', 'ring-primary-8')).toBe('ring-primary-8');
    });

    it('coexists: scalar ring width with custom-scale ring color', () => {
      // Scalar ring width and ring color are different groups, so both survive.
      const merged = cn('ring-2', 'ring-primary-8');
      expect(merged).toContain('ring-2');
      expect(merged).toContain('ring-primary-8');
    });

    it('coexists: scalar ring offset width with custom-scale ring offset color', () => {
      const merged = cn('ring-offset-2', 'ring-offset-primary-8');
      expect(merged).toContain('ring-offset-2');
      expect(merged).toContain('ring-offset-primary-8');
    });

    it('recognises -foreground and -contrast color variants', () => {
      expect(cn('text-primary-foreground', 'text-destructive-foreground')).toBe(
        'text-destructive-foreground'
      );
      expect(cn('text-warning-contrast', 'text-info-contrast')).toBe('text-info-contrast');
    });

    it('allows consumer className to override component bg-color', () => {
      expect(cn('bg-primary-9', 'bg-neutral-3')).toBe('bg-neutral-3');
    });
  });

  describe('radius hierarchy awareness (rule 1)', () => {
    // Unregistered, tailwind-merge keeps both `rounded` classes, so CSS source order decides.

    it('registers every tier tokens.css declares, not a hand-picked subset', () => {
      expect(
        RADIUS_TIERS_FROM_CSS.length,
        'tokens.css declares no --radius-* tiers'
      ).toBeGreaterThan(0);
      for (const tier of RADIUS_TIERS_FROM_CSS) {
        expect(cn('rounded-lg', `rounded-${tier}`), `rounded-${tier} is not registered`).toBe(
          `rounded-${tier}`
        );
      }
    });

    it('coalesces two tiers (last wins)', () => {
      expect(cn('rounded-surface', 'rounded-control')).toBe('rounded-control');
    });

    it('coalesces a tier against a stock radius, in both orders', () => {
      expect(cn('rounded-lg', 'rounded-control')).toBe('rounded-control');
      expect(cn('rounded-control', 'rounded-lg')).toBe('rounded-lg');
    });

    it('lets a consumer override a component tier — the case that was broken', () => {
      expect(cn('rounded-window', 'rounded-surface')).toBe('rounded-surface');
    });

    it('coalesces rounded-full against a tier', () => {
      // A circle and a tier are the same property; whichever comes last wins.
      expect(cn('rounded-control', 'rounded-full')).toBe('rounded-full');
    });

    it('keeps a side-specific tier independent of the all-corners one', () => {
      // Side variants stay a separate group: folding them into `rounded` would let a later
      // class erase an earlier one, which this test guards.
      const merged = cn('rounded-surface', 'rounded-t-window');
      expect(merged).toContain('rounded-surface');
      expect(merged).toContain('rounded-t-window');
    });
  });
});
