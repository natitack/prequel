/**
 * Tests for Checkbox. What it shares with Switch is in `toggle-controls.test.tsx`.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ownClasses } from './own-classes';
import { Checkbox, checkboxBoxVariants, type CheckboxSize } from '../src/components/Checkbox';

describe('Checkbox', () => {
  it('renders the indeterminate state', () => {
    render(<Checkbox indeterminate />);
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
  });

  // The floor sits on the hit target, not the box, so a phone never draws a 44px square.
  describe('touch target', () => {
    const drawn = { sm: ['w-4', 'h-4'], md: ['w-5', 'h-5'], lg: ['w-6', 'h-6'] } as const;

    it.each(['sm', 'md', 'lg'] as const)(
      'puts the floor on the hit target and keeps the box at its size: %s',
      (size) => {
        render(<Checkbox size={size} />);
        const root = screen.getByRole('checkbox');
        const floor = size === 'lg' ? 'min-h-12' : 'min-h-11';
        expect(root).toHaveClass(floor, 'md:min-h-0');
        expect(root.firstElementChild).toHaveClass(...drawn[size]);
        expect(checkboxBoxVariants({ size })).not.toMatch(/min-[hw]-/);
      }
    );

    it('draws the box, not the hit target', () => {
      render(<Checkbox checked />);
      const root = screen.getByRole('checkbox');
      expect(root.className).not.toMatch(/(^|\s)(data-\[\w+\]:)?(bg|border)-/);
      expect(root.firstElementChild).toHaveClass('rounded-control', 'border');
    });
  });

  describe('CVA variants', () => {
    const sizes: CheckboxSize[] = ['sm', 'md', 'lg'];
    const checkedStates = [false, true] as const;
    const disabledStates = [false, true] as const;

    describe('size × checked × disabled matrix', () => {
      for (const size of sizes) {
        for (const checked of checkedStates) {
          for (const disabled of disabledStates) {
            const slug = `size=${size} checked=${String(checked)} disabled=${String(disabled)}`;
            it(`asserts the touch floor and the disabled token: ${slug}`, () => {
              const { container } = render(
                <Checkbox size={size} checked={checked} disabled={disabled} />
              );
              const checkbox = container.firstChild as HTMLElement;
              expect(checkbox).toHaveAttribute('role', 'checkbox');
              expect(checkbox).toHaveAttribute('aria-checked', String(checked));
              expect(checkbox.hasAttribute('data-checked')).toBe(checked);
              expect(checkbox.hasAttribute('data-unchecked')).toBe(!checked);
              expect(checkbox.hasAttribute('data-disabled')).toBe(disabled);
              expect(checkbox.getAttribute('aria-disabled')).toBe(disabled ? 'true' : null);
              expect(checkbox).toHaveAttribute('tabindex', disabled ? '-1' : '0');
              // The tick is drawn only when checked.
              expect(checkbox.querySelectorAll('svg')).toHaveLength(checked ? 1 : 0);
              const classes = ownClasses(checkbox).join(' ');
              expect(classes).toContain(size === 'lg' ? 'min-h-12' : 'min-h-11');
              expect(classes).toContain(disabled ? 'data-[disabled]:opacity-50' : 'shrink-0');
            });
          }
        }
      }
    });
  });
});
