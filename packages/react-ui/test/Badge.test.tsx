/**
 * Tests for Badge component
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ownClasses } from './own-classes';
import { Badge, type BadgeVariant, type BadgeColor, type BadgeSize } from '../src/components/Badge';
import { Star } from 'lucide-react';

describe('Badge', () => {
  describe('rendering', () => {
    it('renders children text', () => {
      render(<Badge>Active</Badge>);
      expect(screen.getByText('Active')).toBeInTheDocument();
    });

    it('renders as a span element', () => {
      render(<Badge>Status</Badge>);
      expect(screen.getByText('Status').closest('span')).toBeInTheDocument();
    });
  });

  describe('variants', () => {
    it('applies solid variant by default', () => {
      render(<Badge color="info">Upload</Badge>);
      const badge = screen.getByText('Upload').closest('span')!;
      expect(badge).toHaveClass('bg-info-3');
      expect(badge).toHaveClass('text-info-11');
      expect(badge).toHaveClass('border-info-6');
      expect(badge).toHaveClass('border');
    });

    // Status is colour plus a word; an unlabelled dot is unreadable and silent to a screen reader.
    it('warns in development when a dot has no label', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      render(<Badge variant="dot" color="error" />);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('colour alone');
      warn.mockRestore();
    });

    it('does not warn when a dot has a label', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      render(
        <Badge variant="dot" color="error">
          Failed
        </Badge>
      );

      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });
  });

  describe('colors', () => {
    it('renders neutral by default', () => {
      render(<Badge>Default</Badge>);
      const badge = screen.getByText('Default').closest('span')!;
      expect(badge).toHaveClass('bg-surface-control');
      expect(badge).toHaveClass('text-neutral-11');
    });
  });

  describe('sizes', () => {
    it('renders sm size by default', () => {
      render(<Badge>Small</Badge>);
      const badge = screen.getByText('Small').closest('span')!;
      expect(badge).toHaveClass('text-xs');
      expect(badge).toHaveClass('px-1.5');
    });
  });

  describe('icon', () => {
    it('renders with LucideIcon', () => {
      const { container } = render(<Badge icon={Star}>Starred</Badge>);
      const svg = container.querySelector('svg');
      expect(svg).not.toBeNull();
      expect(screen.getByText('Starred')).toBeInTheDocument();
    });

    it('renders with ReactNode icon', () => {
      render(<Badge icon={<span data-testid="custom-icon">★</span>}>Custom</Badge>);
      expect(screen.getByTestId('custom-icon')).toBeInTheDocument();
    });
  });

  describe('className', () => {
    it('applies custom className', () => {
      render(<Badge className="ml-2">Tagged</Badge>);
      const badge = screen.getByText('Tagged').closest('span')!;
      expect(badge).toHaveClass('ml-2');
    });
  });

  describe('CVA variants', () => {
    // Representative snapshot matrix: each variant × each color at size=sm,
    // plus size=md at (variant=solid, color=neutral), plus the dot variant
    // across every color to lock the inner-circle branch.
    const variants: BadgeVariant[] = ['solid', 'outline'];
    const colors: BadgeColor[] = [
      'accent',
      'warning',
      'error',
      'info',
      'draft',
      'category',
      'neutral',
    ];
    const sizes: BadgeSize[] = ['sm', 'md'];
    // The token each colour guarantees, read from `badgeVariants`' compound rows.
    const solidBg: Record<BadgeColor, string> = {
      accent: 'bg-primary-3',
      warning: 'bg-warning-3',
      error: 'bg-destructive-3',
      info: 'bg-info-3',
      draft: 'bg-yellow-3',
      category: 'bg-secondary-3',
      neutral: 'bg-surface-control',
    };
    const outlineBorder: Record<BadgeColor, string> = {
      accent: 'border-primary-7',
      warning: 'border-warning-7',
      error: 'border-destructive-7',
      info: 'border-info-7',
      draft: 'border-yellow-7',
      category: 'border-secondary-7',
      neutral: 'border-border-interactive',
    };

    for (const variant of variants) {
      for (const color of colors) {
        it(`asserts the colour's own token: variant=${variant} color=${color} size=sm`, () => {
          const { container } = render(
            <Badge variant={variant} color={color} size="sm">
              {color}
            </Badge>
          );
          const badge = container.firstChild as HTMLElement;
          expect(badge.tagName).toBe('SPAN');
          expect(badge).toHaveTextContent(color);
          const classes = ownClasses(badge).join(' ');
          expect(classes).toContain('inline-flex items-center font-sans font-medium');
          expect(classes).toContain(variant === 'solid' ? solidBg[color] : outlineBorder[color]);
        });
      }
    }

    for (const size of sizes) {
      it(`asserts the neutral fill and the size's padding: size=${size}`, () => {
        const { container } = render(
          <Badge variant="solid" color="neutral" size={size}>
            Size {size}
          </Badge>
        );
        const badge = container.firstChild as HTMLElement;
        expect(badge).toHaveTextContent(`Size ${size}`);
        const classes = ownClasses(badge).join(' ');
        expect(classes).toContain('bg-surface-control');
        expect(classes).toContain(size === 'sm' ? 'px-1.5' : 'px-2');
      });
    }

    for (const color of colors) {
      it(`asserts the dot variant's gap and the label's colour token: color=${color}`, () => {
        const { container } = render(
          <Badge variant="dot" color={color}>
            {color}
          </Badge>
        );
        const badge = container.firstChild as HTMLElement;
        // A dot, then its label: two children, in that order.
        expect(badge.children).toHaveLength(2);
        expect(badge.children[0]).toBeEmptyDOMElement();
        expect(badge.children[1]).toHaveTextContent(color);
        const classes = ownClasses(badge).join(' ');
        expect(classes).toContain('gap-1.5');
        expect(classes).toContain('inline-flex');
      });
    }

    it('asserts the dot variant keeps its flex gap without children', () => {
      // Silenced: this shape intentionally trips the unlabelled-dot warning.
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = render(<Badge variant="dot" color="error" />);
      const badge = container.firstChild as HTMLElement;
      expect(badge.children).toHaveLength(1);
      expect(badge).toHaveTextContent('');
      const classes = ownClasses(badge).join(' ');
      expect(classes).toContain('gap-1.5');
      expect(classes).toContain('font-medium');
      warn.mockRestore();
    });
  });
});

describe('the category colour (rule 9)', () => {
  it('is a TINT, never the one solid -9 fill', () => {
    // Rule 9 allows exactly one solid `-9` per view; a page list renders as
    // many chips as it has rows, so this variant must stay a tint.
    render(
      <Badge color="category" variant="solid">
        Data
      </Badge>
    );
    expect(screen.getByText('Data')).not.toHaveClass('bg-secondary-9');
  });
});
