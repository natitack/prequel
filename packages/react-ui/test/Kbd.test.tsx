/**
 * Tests for Kbd component
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ownClasses } from './own-classes';
import { Kbd, type KbdVariant, type KbdSize } from '../src/components/Kbd';

describe('Kbd', () => {
  describe('rendering', () => {
    it('renders children text', () => {
      render(<Kbd>Ctrl+S</Kbd>);
      expect(screen.getByText('Ctrl+S')).toBeInTheDocument();
    });

    it('renders as a kbd element', () => {
      render(<Kbd>Esc</Kbd>);
      expect(screen.getByText('Esc').tagName).toBe('KBD');
    });
  });

  describe('variants', () => {
    it('applies light variant styles by default', () => {
      render(<Kbd>Cmd+K</Kbd>);
      const kbd = screen.getByText('Cmd+K');
      expect(kbd).toHaveClass('bg-surface-control');
      expect(kbd).toHaveClass('border');
      expect(kbd).toHaveClass('border-border-structural');
      expect(kbd).toHaveClass('text-xs');
      expect(kbd).toHaveClass('font-mono');
    });
  });

  describe('className', () => {
    it('applies custom className', () => {
      render(<Kbd className="ml-2">Tab</Kbd>);
      expect(screen.getByText('Tab')).toHaveClass('ml-2');
    });
  });

  describe('CVA variants', () => {
    const variants: KbdVariant[] = ['light', 'dark'];
    const sizes: KbdSize[] = ['sm', 'md'];

    for (const variant of variants) {
      for (const size of sizes) {
        it(`asserts the mono face and the variant's surface: variant=${variant} size=${size}`, () => {
          const { container } = render(
            <Kbd variant={variant} size={size}>
              Ctrl+S
            </Kbd>
          );
          const kbd = container.firstChild as HTMLElement;
          expect(kbd.tagName).toBe('KBD');
          expect(kbd).toHaveTextContent('Ctrl+S');
          const classes = ownClasses(kbd).join(' ');
          expect(classes).toContain('font-mono');
          expect(classes).toContain(variant === 'light' ? 'bg-surface-control' : 'bg-neutral-11');
        });
      }
    }
  });
});
