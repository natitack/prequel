/**
 * Tests for Button component
 *
 * Tests the core UI button with variants, colors, sizes, loading states, and icons.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ownClasses } from './own-classes';
import { itForwardsHostProps } from './conformance';
import userEvent from '@testing-library/user-event';
import {
  Button,
  buttonVariants,
  type ButtonVariant,
  type ButtonColor,
  type ButtonSize,
} from '../src/components/Button';

describe('Button', () => {
  describe('rendering', () => {
    it('renders with children', () => {
      render(<Button>Click me</Button>);
      expect(screen.getByRole('button', { name: 'Click me' })).toBeInTheDocument();
    });

    it('renders solid, accent and md by default', () => {
      render(<Button>Click me</Button>);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('bg-primary-9');
      expect(button).toHaveClass('text-base');
    });
  });

  itForwardsHostProps({
    render: (props) => <Button {...props}>Test</Button>,
    ref: HTMLButtonElement,
  });

  describe('colors', () => {
    // `success` is not in the union: its rows matched `accent`, so the word said nothing.
    it('no longer accepts a success color', () => {
      // @ts-expect-error 'success' is no longer part of the ButtonColor union.
      // The compile error is the assertion; re-adding the key fails typecheck.
      const removed: ButtonColor = 'success';
      expect(removed).toBe('success');
    });

    it('gives every remaining color a distinct solid fill', () => {
      // The survivors must differ: `success` emitted `bg-primary-9`, the same as `accent`.
      const colors: ButtonColor[] = ['accent', 'danger', 'warning', 'info', 'neutral'];
      const fills = colors.map(
        (color) => /\bbg-\S+-9\b/.exec(buttonVariants({ variant: 'solid', color }))?.[0]
      );

      expect(fills.every(Boolean)).toBe(true);
      expect(new Set(fills).size).toBe(colors.length);
    });

    it('applies color to outline variant', () => {
      render(
        <Button variant="outline" color="danger">
          Delete
        </Button>
      );
      const button = screen.getByRole('button');
      expect(button).toHaveClass('border-destructive-7');
      expect(button).toHaveClass('text-destructive-11');
    });

    it('applies color to ghost variant', () => {
      render(
        <Button variant="ghost" color="info">
          Info
        </Button>
      );
      const button = screen.getByRole('button');
      expect(button).toHaveClass('text-info-11');
    });
  });

  describe('loading state', () => {
    it('shows loading spinner when loading', () => {
      render(<Button loading>Submit</Button>);
      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('aria-busy', 'true');
    });

    it('shows screen reader text for loading', () => {
      render(<Button loading>Submit</Button>);
      expect(screen.getByText('Loading')).toHaveClass('sr-only');
    });

    it('shows loading text when provided', () => {
      render(
        <Button loading loadingText="Submitting...">
          Submit
        </Button>
      );
      expect(screen.getByText('Submitting...')).toBeInTheDocument();
    });

    it('shows children when no loadingText provided', () => {
      render(<Button loading>Submit</Button>);
      // Children are shown alongside spinner
      expect(screen.getByText('Submit')).toBeInTheDocument();
    });

    it('is disabled when loading', () => {
      render(<Button loading>Submit</Button>);
      expect(screen.getByRole('button')).toBeDisabled();
    });

    it('has cursor-wait class when loading', () => {
      render(<Button loading>Submit</Button>);
      expect(screen.getByRole('button')).toHaveClass('cursor-wait');
    });

    it('has aria-disabled when loading', () => {
      render(<Button loading>Submit</Button>);
      expect(screen.getByRole('button')).toHaveAttribute('aria-disabled', 'true');
    });
  });

  describe('icons', () => {
    it('renders left icon as ReactNode', () => {
      const LeftIcon = <span data-testid="left-icon">←</span>;
      render(<Button leftIcon={LeftIcon}>Location</Button>);
      expect(screen.getByTestId('left-icon')).toBeInTheDocument();
    });

    it('renders right icon as ReactNode', () => {
      const RightIcon = <span data-testid="right-icon">→</span>;
      render(<Button rightIcon={RightIcon}>Next</Button>);
      expect(screen.getByTestId('right-icon')).toBeInTheDocument();
    });

    it('renders both left and right icons', () => {
      const LeftIcon = <span data-testid="left-icon">✓</span>;
      const RightIcon = <span data-testid="right-icon">→</span>;
      render(
        <Button leftIcon={LeftIcon} rightIcon={RightIcon}>
          Confirm
        </Button>
      );
      expect(screen.getByTestId('left-icon')).toBeInTheDocument();
      expect(screen.getByTestId('right-icon')).toBeInTheDocument();
    });

    it('renders custom ReactNode as icon', () => {
      const CustomIcon = <span data-testid="custom-icon">★</span>;
      render(<Button leftIcon={CustomIcon}>Star</Button>);
      expect(screen.getByTestId('custom-icon')).toBeInTheDocument();
    });
  });

  describe('disabled state', () => {
    it('is disabled when disabled prop is true', () => {
      render(<Button disabled>Disabled</Button>);
      expect(screen.getByRole('button')).toBeDisabled();
    });

    it('has aria-disabled when disabled', () => {
      render(<Button disabled>Disabled</Button>);
      expect(screen.getByRole('button')).toHaveAttribute('aria-disabled', 'true');
    });

    it('has disabled opacity class', () => {
      render(<Button disabled>Disabled</Button>);
      expect(screen.getByRole('button')).toHaveClass('disabled:opacity-50');
    });
  });

  describe('fullWidth', () => {
    it('applies w-full class when fullWidth is true', () => {
      render(<Button fullWidth>Full Width</Button>);
      expect(screen.getByRole('button')).toHaveClass('w-full');
    });

    it('does not apply w-full by default', () => {
      render(<Button>Normal</Button>);
      expect(screen.getByRole('button')).not.toHaveClass('w-full');
    });
  });

  describe('interactions', () => {
    it('calls onClick when clicked', async () => {
      const user = userEvent.setup();
      const handleClick = vi.fn();
      render(<Button onClick={handleClick}>Click me</Button>);

      await user.click(screen.getByRole('button'));
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('does not call onClick when disabled', async () => {
      const user = userEvent.setup();
      const handleClick = vi.fn();
      render(
        <Button onClick={handleClick} disabled>
          Disabled
        </Button>
      );

      await user.click(screen.getByRole('button'));
      expect(handleClick).not.toHaveBeenCalled();
    });

    it('does not call onClick when loading', async () => {
      const user = userEvent.setup();
      const handleClick = vi.fn();
      render(
        <Button onClick={handleClick} loading>
          Loading
        </Button>
      );

      await user.click(screen.getByRole('button'));
      expect(handleClick).not.toHaveBeenCalled();
    });
  });

  describe('HTML attributes', () => {
    it('passes through type attribute', () => {
      render(<Button type="submit">Submit</Button>);
      expect(screen.getByRole('button')).toHaveAttribute('type', 'submit');
    });
  });

  describe('ref forwarding', () => {
    it('calls a callback ref with the element', () => {
      const ref = vi.fn();
      render(<Button ref={ref}>Send</Button>);
      expect(ref).toHaveBeenCalledWith(screen.getByRole('button', { name: 'Send' }));
    });
  });

  describe('link variant specifics', () => {
    it('does not apply size padding for link variant', () => {
      render(<Button variant="link">Link</Button>);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('p-0');
      // `link` disables the size key, so no size preset density padding reaches it.
      expect(button.className).not.toMatch(/px-\[var\(--density-pad-button-x\)\]/);
    });

    // `link` keeps the 44px touch floor, so an inline link opts out of both of its classes.
    it('lets a caller opt out of the floor for genuinely inline use', () => {
      render(
        <Button variant="link" className="min-h-0 pointer-coarse:min-h-0">
          Terms
        </Button>
      );
      const button = screen.getByRole('button');
      expect(button).toHaveClass('min-h-0', 'pointer-coarse:min-h-0');
      expect(button).not.toHaveClass('min-h-11');
      expect(button).not.toHaveClass('pointer-coarse:min-h-11');
    });

    it('keeps the floor on a coarse pointer when a caller overrides only min-h', () => {
      render(
        <Button variant="link" className="min-h-0">
          Terms
        </Button>
      );
      expect(screen.getByRole('button')).toHaveClass('min-h-0', 'pointer-coarse:min-h-11');
    });

    // Interaction changes colour, never size: no variant scales on hover.
    it.each(['solid', 'outline', 'ghost', 'link'] as const)(
      'never moves geometry on hover or press: %s',
      (variant) => {
        render(<Button variant={variant}>Press</Button>);
        const { className } = screen.getByRole('button');

        expect(className).not.toMatch(/(hover|active|focus):(scale|translate|rotate)/);
        expect(className).not.toContain('transition-transform');
        // `transform` also leaves the transition property list.
        expect(className).not.toMatch(/transition-\[[^\]]*transform/);
      }
    );
  });

  describe('CVA variants', () => {
    // Covers each variant, colour and size along one cross-section, not all 72 combinations.
    const variants: ButtonVariant[] = ['solid', 'outline', 'ghost', 'link'];
    const colors: ButtonColor[] = ['accent', 'danger', 'warning', 'info', 'neutral'];
    const sizes: ButtonSize[] = ['sm', 'md', 'lg'];
    // The token each axis guarantees, read from `buttonVariants`' rows.
    const variantToken: Record<ButtonVariant, string> = {
      solid: 'bg-primary-9',
      outline: 'border',
      ghost: 'bg-transparent',
      link: 'hover:underline',
    };
    const solidFill: Record<ButtonColor, string> = {
      accent: 'bg-primary-9',
      danger: 'bg-destructive-9',
      warning: 'bg-warning-9',
      info: 'bg-info-9',
      neutral: 'bg-neutral-9',
    };
    const sizeToken: Record<ButtonSize, string> = {
      sm: 'md:min-h-8',
      md: 'md:min-h-10',
      lg: 'min-h-12',
      icon: 'min-w-11',
    };

    describe('variant × color × size matrix', () => {
      for (const variant of variants) {
        it(`asserts the variant's role token: variant=${variant} color=accent size=md`, () => {
          const { container } = render(
            <Button variant={variant} color="accent" size="md">
              {variant}
            </Button>
          );
          const button = container.firstChild as HTMLElement;
          expect(button.tagName).toBe('BUTTON');
          expect(button).toHaveAttribute('type', 'button');
          expect(button).toBeEnabled();
          expect(button).toHaveTextContent(variant);
          const classes = ownClasses(button).join(' ');
          expect(classes).toContain('inline-flex items-center justify-center');
          expect(classes).toContain(variantToken[variant]);
        });
      }

      for (const color of colors) {
        it(`asserts the solid fill steps with the colour: color=${color} size=md`, () => {
          const { container } = render(
            <Button variant="solid" color={color} size="md">
              {color}
            </Button>
          );
          const button = container.firstChild as HTMLElement;
          expect(button.tagName).toBe('BUTTON');
          expect(button).toHaveAttribute('type', 'button');
          expect(button).toBeEnabled();
          expect(button).toHaveTextContent(color);
          const classes = ownClasses(button).join(' ');
          expect(classes).toContain('font-sans');
          expect(classes).toContain(solidFill[color]);
        });
      }

      for (const size of sizes) {
        it(`asserts the size's min-height floor: size=${size}`, () => {
          const { container } = render(
            <Button variant="solid" color="accent" size={size}>
              {size}
            </Button>
          );
          const button = container.firstChild as HTMLElement;
          expect(button.tagName).toBe('BUTTON');
          expect(button).toHaveAttribute('type', 'button');
          expect(button).toBeEnabled();
          expect(button).toHaveTextContent(size);
          const classes = ownClasses(button).join(' ');
          expect(classes).toContain(sizeToken[size]);
          expect(classes).toContain('rounded-control');
        });
      }

      // Cross-cuts: compound-variant (outline × danger), link suppresses size.
      it('paints the outline danger button with its destructive border and text', () => {
        const { container } = render(
          <Button variant="outline" color="danger" size="lg">
            Delete
          </Button>
        );
        const button = container.firstChild as HTMLElement;
        expect(button).toBeEnabled();
        expect(button).toHaveTextContent('Delete');
        const classes = ownClasses(button).join(' ');
        expect(classes).toContain('border-destructive-7');
        expect(classes).toContain('text-destructive-11');
      });

      it('keeps the underline and the transparent fill while suppressing the size', () => {
        const { container } = render(
          <Button variant="link" color="info" size="sm">
            Learn more
          </Button>
        );
        const button = container.firstChild as HTMLElement;
        expect(button).toBeEnabled();
        expect(button).toHaveTextContent('Learn more');
        const classes = ownClasses(button).join(' ');
        expect(classes).toContain('hover:underline');
        expect(classes).toContain('bg-transparent');
      });

      it('spreads to the full width and marks loading with a waiting cursor', () => {
        const { container } = render(
          <Button fullWidth loading>
            Saving…
          </Button>
        );
        const button = container.firstChild as HTMLElement;
        expect(button).toBeDisabled();
        expect(button).toHaveAttribute('aria-busy', 'true');
        expect(button).toHaveAttribute('aria-disabled', 'true');
        expect(button).toHaveTextContent('Saving…');
        // The spinner is decoration; "Loading" is what a screen reader hears.
        const spinner = button.querySelector('svg');
        expect(spinner).toHaveClass('animate-spin', 'w-4', 'h-4');
        expect(spinner).toHaveAttribute('aria-hidden', 'true');
        expect(button.querySelector('.sr-only')).toHaveTextContent('Loading');
        const classes = ownClasses(button).join(' ');
        expect(classes).toContain('w-full');
        expect(classes).toContain('cursor-wait');
      });
    });
  });
});

// The class string is the artifact under review, so the snapshot is a pure string compare.
// A role swap then shows as a diff with nothing else in it.
describe('Button design-language class strings', () => {
  // Only the neutral compounds name a raw neutral step; chromatic peers use their own scale.
  for (const variant of ['ghost', 'outline'] as const) {
    it(`asserts the neutral ${variant} button's own compound token`, () => {
      const classes = buttonVariants({ variant, color: 'neutral' });
      expect(classes).toContain('text-neutral-12');
      expect(classes).toContain('hover:bg-surface-control');
    });
  }

  // `link` needs its own call: `buttonVariants` applies `defaultVariants`, so a bare call
  // also emits size-`md` padding, which no `<Button variant="link">` renders.
  // This string holds the floor decided for `link`.
  it('builds the neutral link without any size class, as the component does', () => {
    const classes = buttonVariants({ variant: 'link', color: 'neutral', size: null });
    expect(classes).toContain('hover:underline');
    expect(classes).not.toContain('md:min-h-10');
  });
});

describe('Button render', () => {
  it('renders the given link, with every class and its own href', () => {
    render(
      <Button
        variant="ghost"
        color="neutral"
        leftIcon={<svg data-testid="glyph" />}
        render={<a href="/settings" />}
      >
        Settings
      </Button>
    );
    const link = screen.getByRole('link', { name: 'Settings' });
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', '/settings');
    expect(link).toHaveClass('min-h-11', 'focus-visible:ring-2', 'rounded-control');
    expect(link).not.toHaveAttribute('role');
    expect(link).not.toHaveAttribute('type');
    expect(screen.getByTestId('glyph')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('keeps the link reachable and clickable while enabled', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn((event: React.MouseEvent) => event.preventDefault());
    render(
      <Button render={<a href="/next" />} onClick={onClick}>
        Next
      </Button>
    );
    await user.tab();
    expect(screen.getByRole('link', { name: 'Next' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('draws a ghost link to the current page as selected', () => {
    render(
      <Button variant="ghost" color="neutral" render={<a href="/settings" aria-current="page" />}>
        Settings
      </Button>
    );
    const link = screen.getByRole('link', { name: 'Settings' });
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(link).toHaveClass('aria-[current=page]:bg-surface-control');
  });

  it.each([
    ['disabled', { disabled: true }],
    ['loading', { loading: true }],
  ] as const)('swallows the click of a %s link and takes it out of the tab order', (_, state) => {
    const onClick = vi.fn();
    const onOwnClick = vi.fn();
    render(
      <Button {...state} onClick={onClick} render={<a href="/away" onClick={onOwnClick} />}>
        Away
      </Button>
    );
    const link = screen.getByRole('link', { name: /away/i });
    expect(link).toHaveAttribute('aria-disabled', 'true');
    expect(link).toHaveAttribute('tabindex', '-1');
    expect(link).toHaveClass('pointer-events-none', 'opacity-50');
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
    expect(onOwnClick).not.toHaveBeenCalled();
  });

  it('forwards ref to the rendered element', () => {
    const ref = { current: null } as React.RefObject<HTMLButtonElement | null>;
    render(
      <Button ref={ref} render={<a href="/x" />}>
        X
      </Button>
    );
    expect(ref.current).toBe(screen.getByRole('link', { name: 'X' }));
  });
});
