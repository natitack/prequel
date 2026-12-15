/**
 * Tests for Separator component
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ownClasses } from './own-classes';
import {
  Separator,
  type SeparatorOrientation,
  type SeparatorColor,
} from '../src/components/Separator';

describe('Separator', () => {
  it('renders with separator role', () => {
    render(<Separator />);
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });

  it('defaults to horizontal orientation', () => {
    render(<Separator />);
    expect(screen.getByRole('separator')).toHaveAttribute('aria-orientation', 'horizontal');
  });

  it('supports vertical orientation', () => {
    render(<Separator orientation="vertical" />);
    expect(screen.getByRole('separator')).toHaveAttribute('aria-orientation', 'vertical');
  });

  it('applies custom className', () => {
    render(<Separator className="my-4" />);
    expect(screen.getByRole('separator')).toHaveClass('my-4');
  });

  describe('CVA variants', () => {
    const orientations: SeparatorOrientation[] = ['horizontal', 'vertical'];
    const colors: SeparatorColor[] = ['neutral', 'accent', 'muted'];
    // The token each colour guarantees, read from `separatorVariants`.
    const colorToken: Record<SeparatorColor, string> = {
      neutral: 'border-border-structural',
      accent: 'border-primary-6',
      muted: 'border-neutral-4',
    };

    for (const orientation of orientations) {
      for (const color of colors) {
        it(`asserts the orientation's own token: orientation=${orientation} color=${color}`, () => {
          const { container } = render(<Separator orientation={orientation} color={color} />);
          const separator = container.firstChild as HTMLElement;
          expect(separator).toHaveAttribute('role', 'separator');
          expect(separator).toHaveAttribute('aria-orientation', orientation);
          expect(separator).toHaveAttribute('data-orientation', orientation);
          expect(separator).toBeEmptyDOMElement();
          const classes = ownClasses(separator).join(' ');
          expect(classes).toContain(
            orientation === 'horizontal' ? 'w-full border-t' : 'h-full border-l'
          );
          expect(classes).toContain(colorToken[color]);
        });
      }
    }
  });

  describe('decorative', () => {
    it('renders role="none" and leaves the a11y tree when decorative', () => {
      const { container } = render(<Separator decorative />);
      expect(screen.queryByRole('separator')).not.toBeInTheDocument();
      const el = container.querySelector('[role="none"]');
      expect(el).toBeInTheDocument();
      expect(el).toHaveClass('border-t');
    });

    it('still applies orientation + color styling and data-orientation when decorative', () => {
      const { container } = render(<Separator decorative orientation="vertical" color="accent" />);
      const el = container.querySelector('[role="none"]');
      expect(el).toHaveClass('border-l', 'border-primary-6');
      expect(el).toHaveAttribute('data-orientation', 'vertical');
    });
  });
});
