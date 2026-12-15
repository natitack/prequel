/**
 * Tests for Spinner component
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { Spinner, spinnerVariants, type SpinnerSize } from '../src/components/Spinner';

describe('Spinner', () => {
  describe('rendering', () => {
    it('renders an SVG element', () => {
      const { container } = render(<Spinner />);
      expect(container.querySelector('svg')).toBeInTheDocument();
    });

    it('applies custom className', () => {
      const { container } = render(<Spinner className="custom-class" />);
      expect(container.querySelector('svg')).toHaveClass('custom-class');
    });
  });

  describe('sizes', () => {
    it('renders md size by default', () => {
      const { container } = render(<Spinner />);
      const svg = container.querySelector('svg');
      expect(svg).toHaveClass('w-6', 'h-6');
    });
  });

  describe('accessibility', () => {
    it('is decorative (aria-hidden, no role) by default', () => {
      const { container } = render(<Spinner />);
      const svg = container.querySelector('svg');
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      expect(svg).not.toHaveAttribute('role');
      expect(svg).not.toHaveAttribute('aria-label');
    });

    it('exposes role="status" + aria-label and un-hides when labelled', () => {
      const { container } = render(<Spinner aria-label="Loading" />);
      const svg = container.querySelector('svg');
      expect(svg).toHaveAttribute('role', 'status');
      expect(svg).toHaveAttribute('aria-label', 'Loading');
      expect(svg).toHaveAttribute('aria-hidden', 'false');
    });

    it('honors an explicit role over the labelled default', () => {
      const { container } = render(<Spinner aria-label="Loading" role="progressbar" />);
      expect(container.querySelector('svg')).toHaveAttribute('role', 'progressbar');
    });

    it('honors an explicit aria-hidden override', () => {
      const { container } = render(<Spinner aria-label="Loading" aria-hidden />);
      expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    });
  });

  describe('CVA variants', () => {
    const sizes: SpinnerSize[] = ['sm', 'md', 'lg'];
    const sizeToken: Record<SpinnerSize, string> = {
      sm: 'w-4 h-4',
      md: 'w-6 h-6',
      lg: 'w-8 h-8',
    };
    for (const size of sizes) {
      it(`draws the size's own square: size=${size}`, () => {
        const { container } = render(<Spinner size={size} />);
        const spinner = container.firstChild as SVGElement;
        expect(spinner.tagName.toLowerCase()).toBe('svg');
        expect(spinner).toHaveAttribute('aria-hidden', 'true');
        // Every class the component sets is on the icon, beside the icon's own.
        expect(spinner).toHaveClass(...spinnerVariants({ size }).split(' '));
        expect(spinnerVariants({ size })).toContain(sizeToken[size]);
        expect(spinnerVariants({ size })).toContain('animate-spin');
      });
    }
  });
});
