// @vitest-environment node
/** Pins the overlay z-index ladder: renumbering it shifts stacking order everywhere. */

import { describe, it, expect } from 'vitest';
import { Z_DIALOG, Z_POPOVER, Z_TOAST, Z_TOOLTIP } from '../src/lib/z-index';

describe('overlay z-index contract', () => {
  it('exports the documented values', () => {
    expect(Z_DIALOG).toBe(50);
    expect(Z_POPOVER).toBe(40);
    expect(Z_TOAST).toBe(55);
    expect(Z_TOOLTIP).toBe(60);
  });

  it('stacks popover below dialog below toast below tooltip', () => {
    // A toast clears a modal, but yields to the tooltip and listbox the user asked for.
    expect(Z_POPOVER).toBeLessThan(Z_DIALOG);
    expect(Z_DIALOG).toBeLessThan(Z_TOAST);
    expect(Z_TOAST).toBeLessThan(Z_TOOLTIP);
  });

  it('exposes numeric constants (safe for inline style.zIndex)', () => {
    for (const value of [Z_DIALOG, Z_POPOVER, Z_TOAST, Z_TOOLTIP]) {
      expect(typeof value).toBe('number');
      expect(Number.isFinite(value)).toBe(true);
    }
  });
});
