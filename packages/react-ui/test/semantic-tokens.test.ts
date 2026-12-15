/**
 * Tests for the shadcn semantic single-token variables that alias the 12-step scales.
 * Assertions accept either jsdom's raw `var(...)` or happy-dom's resolved hex.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { applyTheme } from '../src/theme/index';

/**
 * Surface and border roles, read from the real `tokens.css` so a repoint cannot go stale.
 */
// Read from disk: `?raw` imports of CSS come back empty under vitest's `css: false`.
const tokensCss = readFileSync(path.join(process.cwd(), 'src/styles/tokens.css'), 'utf8');

const ROLE_TO_STEP: [string, string][] = [
  ...tokensCss.matchAll(/^\s*--(surface-[a-z]+|border-[a-z]+):\s*var\(--neutral-(\d+)\)/gm),
].map(([, role, step]) => [`--${role}`, `--neutral-${step}`]);

describe('shadcn semantic tokens', () => {
  let root: HTMLElement;

  beforeEach(() => {
    root = document.documentElement;
    root.style.cssText = '';
    root.classList.remove('dark');

    // jsdom does not load <link>ed stylesheets, so the alias layer is injected by hand.
    const existing = document.getElementById('shadcn-alias-layer');
    if (existing) existing.remove();
    const style = document.createElement('style');
    style.id = 'shadcn-alias-layer';
    style.textContent = `
      :root {
        --background: var(--neutral-1);
        --foreground: var(--neutral-12);
        --primary: var(--primary-9);
        --destructive: var(--destructive-9);
        --border: var(--neutral-6);
        --input: var(--neutral-7);
        --ring: var(--primary-8);
        --radius: 0.5rem;
        --r-control: calc(var(--radius) * 0.375);
        --r-surface: calc(var(--radius) * 0.75);
        --r-window: calc(var(--radius) * 1.25);
        --border-structural: var(--neutral-6);
        --border-interactive: var(--neutral-7);
        --surface-page: var(--neutral-1);
        --surface-chrome: var(--neutral-2);
        --surface-control: var(--neutral-3);
        --motion-fast: 120ms;
      }
    `;
    document.head.appendChild(style);
  });

  afterEach(() => {
    const style = document.getElementById('shadcn-alias-layer');
    if (style) style.remove();
  });

  it('resolves --background, --primary, --destructive, --border, --ring, --radius to non-empty values after applyTheme', () => {
    applyTheme('light', 140, 59, 19, 'triadic');

    const computed = getComputedStyle(root);
    const tokens = ['--background', '--primary', '--destructive', '--border', '--ring', '--radius'];

    for (const token of tokens) {
      const value = computed.getPropertyValue(token).trim();
      expect(value, `${token} should be non-empty`).not.toBe('');
    }
  });

  it('--primary (single token) is aliased to --primary-9 (declaration or cascade resolves to the scale)', () => {
    applyTheme('light', 140, 59, 19, 'triadic');
    const computed = getComputedStyle(root);
    const primary = computed.getPropertyValue('--primary').trim();
    const primary9 = computed.getPropertyValue('--primary-9').trim();
    // jsdom returns the raw `var(...)`; happy-dom resolves it. Both must agree on the value.
    expect(primary === 'var(--primary-9)' || primary === primary9).toBe(true);
    expect(primary9).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('--destructive (single token) is aliased to --destructive-9 (declaration or cascade resolves to the scale)', () => {
    applyTheme('light', 140, 59, 19, 'triadic');
    const computed = getComputedStyle(root);
    const destructive = computed.getPropertyValue('--destructive').trim();
    const destructive9 = computed.getPropertyValue('--destructive-9').trim();
    expect(destructive === 'var(--destructive-9)' || destructive === destructive9).toBe(true);
    expect(destructive9).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('--radius is the static shadcn default', () => {
    applyTheme('light', 140, 59, 19, 'triadic');
    const radius = getComputedStyle(root).getPropertyValue('--radius').trim();
    expect(radius).toBe('0.5rem');
  });

  describe('rule 1 — radius hierarchy', () => {
    // happy-dom leaves calc() unevaluated, so these assert the derivation.

    it('derives all three tiers from the --radius seed', () => {
      applyTheme('light', 140, 59, 19, 'triadic');
      const computed = getComputedStyle(root);

      expect(computed.getPropertyValue('--r-control').trim()).toBe('calc(0.5rem * 0.375)');
      expect(computed.getPropertyValue('--r-surface').trim()).toBe('calc(0.5rem * 0.75)');
      expect(computed.getPropertyValue('--r-window').trim()).toBe('calc(0.5rem * 1.25)');
    });

    it('follows the ShapeSection slider rather than being pinned to fixed px', () => {
      // Hard-coded px would let the radius slider move its preview but not the components.
      applyTheme('light', 140, 59, 19, 'triadic', { radius: 1 });
      const computed = getComputedStyle(root);

      expect(computed.getPropertyValue('--radius').trim()).toBe('1rem');
      expect(computed.getPropertyValue('--r-control').trim()).toBe('calc(1rem * 0.375)');
      expect(computed.getPropertyValue('--r-surface').trim()).toBe('calc(1rem * 0.75)');
      expect(computed.getPropertyValue('--r-window').trim()).toBe('calc(1rem * 1.25)');

      applyTheme('light', 140, 59, 19, 'triadic', { radius: 0 });
      expect(getComputedStyle(root).getPropertyValue('--r-control').trim()).toBe(
        'calc(0rem * 0.375)'
      );
    });

    it('lands on exactly 3px / 6px / 10px at the default seed', () => {
      // The multipliers hit the design-language 3/6/10 exactly at the 0.5rem default.
      const ROOT_FONT_PX = 16;
      const seedPx = 0.5 * ROOT_FONT_PX;

      expect(seedPx * 0.375).toBe(3);
      expect(seedPx * 0.75).toBe(6);
      expect(seedPx * 1.25).toBe(10);
    });
  });

  describe('rules 2 & 4 — border roles and the surface ladder', () => {
    it('maps the two border roles onto neutral 6 and 7', () => {
      applyTheme('light', 140, 59, 19, 'triadic');
      const computed = getComputedStyle(root);

      expect(computed.getPropertyValue('--border-structural').trim()).toBe(
        computed.getPropertyValue('--neutral-6').trim()
      );
      expect(computed.getPropertyValue('--border-interactive').trim()).toBe(
        computed.getPropertyValue('--neutral-7').trim()
      );
    });

    it('maps the surface ladder onto neutral 1, 2 and 3, in that order', () => {
      applyTheme('light', 140, 59, 19, 'triadic');
      const computed = getComputedStyle(root);
      const ladder = ['--surface-page', '--surface-chrome', '--surface-control'] as const;
      const scale = ['--neutral-1', '--neutral-2', '--neutral-3'] as const;

      ladder.forEach((role, i) => {
        const value = computed.getPropertyValue(role).trim();
        expect(value, `${role} should be non-empty`).not.toBe('');
        expect(value).toBe(computed.getPropertyValue(scale[i]).trim());
      });
    });

    it('resolves every role to its neutral step, in light AND dark, per tokens.css', () => {
      // Swapping `bg-neutral-3` for `bg-surface-control` changes no pixel: both are one value.
      // Asserted in both modes: applyTheme rewrites --neutral-* per mode.
      expect(ROLE_TO_STEP.length, 'tokens.css declares no surface/border roles').toBeGreaterThan(0);

      for (const mode of ['light', 'dark'] as const) {
        applyTheme(mode, 140, 59, 19, 'triadic');
        const computed = getComputedStyle(root);

        for (const [role, step] of ROLE_TO_STEP) {
          const roleValue = computed.getPropertyValue(role).trim();
          const stepValue = computed.getPropertyValue(step).trim();
          expect(roleValue, `${mode}: ${role} should be non-empty`).not.toBe('');
          expect(roleValue, `${mode}: ${role} should equal ${step}`).toBe(stepValue);
        }
      }
    });

    it('keeps the injected alias layer honest against the real tokens.css', () => {
      // The beforeEach hand-copies the :root aliases, so a repointed role would go unseen.
      const injected = document.getElementById('shadcn-alias-layer')?.textContent ?? '';
      for (const [role, step] of ROLE_TO_STEP) {
        expect(injected, `alias layer is missing or stale for ${role}: ${step}`).toContain(
          `${role}: var(${step});`
        );
      }
    });

    it('separates every rung of the surface ladder', () => {
      // Two rungs resolving to one value would silently break the tonal separation rule.
      for (const mode of ['light', 'dark'] as const) {
        applyTheme(mode, 140, 59, 19, 'triadic');
        const computed = getComputedStyle(root);
        const values = ['--surface-page', '--surface-chrome', '--surface-control'].map((t) =>
          computed.getPropertyValue(t).trim()
        );

        expect(new Set(values).size, `${mode}: ${values.join(' / ')}`).toBe(3);
      }
    });
  });
});
