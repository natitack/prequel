/**
 * Tests for Switch. What it shares with Checkbox is in `toggle-controls.test.tsx`.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ownClasses } from './own-classes';
import {
  Switch,
  switchTrackVariants,
  switchThumbVariants,
  type SwitchSize,
} from '../src/components/Switch';

describe('Switch', () => {
  describe('size', () => {
    it('supports the lg size (track + thumb) to match the Button/Input ladder', () => {
      expect(switchTrackVariants({ size: 'lg' })).toContain('w-12');
      expect(switchThumbVariants({ size: 'lg' })).toContain('w-6');
      render(<Switch size="lg" />);
      expect(screen.getByRole('switch').firstElementChild).toHaveClass('w-12', 'h-7');
    });
  });

  // A thumb nearer one end than the other reads as half on.
  describe('thumb travel', () => {
    const px = (classes: string, pattern: RegExp) => {
      const found = pattern.exec(classes);
      if (!found) throw new Error(`no ${pattern} in ${classes}`);
      return Number(found[1]) * 4;
    };

    it.each(['sm', 'md', 'lg'] as SwitchSize[])('leaves one gap all round: %s', (size) => {
      const track = switchTrackVariants({ size });
      const thumb = switchThumbVariants({ size });
      const trackWidth = px(track, /(?:^|\s)w-([\d.]+)/);
      const trackHeight = px(track, /(?:^|\s)h-([\d.]+)/);
      const thumbWidth = px(thumb, /(?:^|\s)w-([\d.]+)/);
      const off = px(thumb, /(?:^|\s)translate-x-([\d.]+)/);
      const on = px(thumb, /data-\[checked\]:translate-x-([\d.]+)/);

      const inset = (trackHeight - thumbWidth) / 2;
      expect(off).toBe(inset);
      expect(trackWidth - thumbWidth - on).toBe(inset);
    });
  });

  // The floor sits on the hit target, not the track, so a phone never draws a 44px-tall pill.
  describe('touch target', () => {
    const sizes: SwitchSize[] = ['sm', 'md', 'lg'];

    it.each(sizes)('puts the 44px floor on the hit target, not the track: %s', (size) => {
      render(<Switch size={size} />);
      const root = screen.getByRole('switch');
      expect(root).toHaveClass('min-h-11', 'md:min-h-0');
      expect(root.firstElementChild!.className).not.toMatch(/min-h-/);
      expect(switchTrackVariants({ size })).not.toMatch(/min-h-/);
    });

    it('draws the track, not the hit target', () => {
      render(<Switch />);
      const root = screen.getByRole('switch');
      expect(root.className).not.toMatch(/(^|\s)(data-\[\w+\]:)?bg-/);
      expect(root.firstElementChild).toHaveClass('rounded-full', 'w-10', 'h-6');
    });
  });

  describe('CVA variants', () => {
    const sizes: SwitchSize[] = ['sm', 'md', 'lg'];
    const checkedStates = [false, true] as const;
    const disabledStates = [false, true] as const;

    describe('size × checked × disabled matrix', () => {
      for (const size of sizes) {
        for (const checked of checkedStates) {
          for (const disabled of disabledStates) {
            const slug = `size=${size} checked=${String(checked)} disabled=${String(disabled)}`;
            it(`asserts the hit target's floor and disabled token: ${slug}`, () => {
              const { container } = render(
                <Switch size={size} checked={checked} disabled={disabled} />
              );
              const switchEl = container.firstChild as HTMLElement;
              expect(switchEl).toHaveAttribute('role', 'switch');
              expect(switchEl).toHaveAttribute('aria-checked', String(checked));
              expect(switchEl.hasAttribute('data-checked')).toBe(checked);
              expect(switchEl.hasAttribute('data-unchecked')).toBe(!checked);
              expect(switchEl.hasAttribute('data-disabled')).toBe(disabled);
              expect(switchEl.getAttribute('aria-disabled')).toBe(disabled ? 'true' : null);
              expect(switchEl).toHaveAttribute('tabindex', disabled ? '-1' : '0');
              // One track holding one thumb, which carries the same state.
              expect(switchEl.children).toHaveLength(1);
              const track = switchEl.children[0]!;
              expect(track.children).toHaveLength(1);
              expect(track.children[0]!.hasAttribute('data-checked')).toBe(checked);
              const classes = ownClasses(switchEl).join(' ');
              expect(classes).toContain('min-h-11');
              expect(classes).toContain(
                disabled ? 'data-[disabled]:opacity-50' : 'focus-visible:outline-none'
              );
            });
          }
        }
      }
    });
  });
});
