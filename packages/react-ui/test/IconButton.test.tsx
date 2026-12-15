/**
 * Tests for IconButton.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { X } from 'lucide-react';
import { IconButton, iconButtonVariants, type IconButtonSize } from '../src/components/IconButton';
import { itForwardsHostProps } from './conformance';

describe('IconButton', () => {
  describe('accessible name', () => {
    it('uses label as the aria-label — an icon has no text to announce', () => {
      render(<IconButton label="Dismiss insight" icon={X} />);
      expect(screen.getByRole('button', { name: 'Dismiss insight' })).toBeInTheDocument();
    });

    it('hides the glyph itself from assistive tech', () => {
      const { container } = render(<IconButton label="Close" icon={X} />);
      expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    });

    it('accepts an arbitrary node as the icon', () => {
      render(<IconButton label="Close" icon={<span data-testid="glyph">x</span>} />);
      expect(screen.getByTestId('glyph')).toBeInTheDocument();
    });

    it('warns in development when label is blank — the failure is otherwise silent', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      render(<IconButton label="   " icon={X} />);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('[IconButton]'));
      warn.mockRestore();
    });

    it('does not warn when a real label is given', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      render(<IconButton label="Close" icon={X} />);
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });
  });

  describe('text', () => {
    it('draws its words from md up and keeps label as the name', () => {
      render(<IconButton label="Send message" icon={X} text="Send" />);
      const button = screen.getByRole('button', { name: 'Send message' });
      const words = screen.getByText('Send');
      expect(words).toHaveClass('hidden', 'md:inline');
      expect(button).toContainElement(words);
    });

    it('takes text padding back only from md, so a phone keeps the square', () => {
      render(<IconButton label="Send message" icon={X} text="Send" />);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('p-0', 'min-w-11', 'md:px-[var(--density-pad-button-x)]');
    });

    it('is the bare square without it', () => {
      render(<IconButton label="Close" icon={X} />);
      const button = screen.getByRole('button');
      expect(button.querySelector('span')).toBeNull();
      expect(button.className).not.toContain('md:px-');
    });
  });

  describe('touch targets', () => {
    it.each(['sm', 'md', 'lg'] as IconButtonSize[])(
      'size=%s keeps the 44px mobile floor',
      (size) => {
        render(<IconButton label="Close" icon={X} size={size} />);
        const button = screen.getByRole('button');
        // `lg` is 48px, which clears the floor too.
        expect(button.className).toMatch(size === 'lg' ? /min-h-12/ : /min-h-11/);
        expect(button.className).toMatch(size === 'lg' ? /min-w-12/ : /min-w-11/);
      }
    );

    // The one non-obvious mechanic in the component: `size="icon"` on Button
    // emits `md:min-h-10`, and iconButtonVariants arrives via className, so
    // tailwind-merge must resolve the `md:` modifier group in our favour.
    it('size="sm" beats Button size="icon" at md through tailwind-merge', () => {
      render(<IconButton label="Close" icon={X} size="sm" />);
      const button = screen.getByRole('button');
      expect(button).toHaveClass('md:min-h-8');
      expect(button).toHaveClass('md:min-w-8');
      expect(button).not.toHaveClass('md:min-h-10');
      expect(button).not.toHaveClass('md:min-w-10');
      expect(button).toHaveClass('pointer-coarse:min-h-11', 'pointer-coarse:min-w-11');
    });

    it('defaults to md, staying dimensionally identical to Button size="icon"', () => {
      render(<IconButton label="Close" icon={X} />);
      expect(screen.getByRole('button')).toHaveClass('md:min-h-10');
    });
  });

  describe('inherited Button behaviour', () => {
    it('carries the one focus ring', () => {
      render(<IconButton label="Close" icon={X} />);
      expect(screen.getByRole('button').className).toContain('focus-visible:ring-primary-8');
    });

    it('forwards onClick', () => {
      const onClick = vi.fn();
      render(<IconButton label="Close" icon={X} onClick={onClick} />);
      fireEvent.click(screen.getByRole('button'));
      expect(onClick).toHaveBeenCalledOnce();
    });

    it('forwards disabled', () => {
      render(<IconButton label="Close" icon={X} disabled />);
      expect(screen.getByRole('button')).toBeDisabled();
    });

    it('forwards loading', () => {
      render(<IconButton label="Close" icon={X} loading />);
      expect(screen.getByRole('button')).toBeDisabled();
    });

    it.each(['solid', 'outline', 'ghost'] as const)('accepts variant=%s', (variant) => {
      render(<IconButton label="Close" icon={X} variant={variant} />);
      expect(screen.getByRole('button')).toBeInTheDocument();
    });

    it('accepts a semantic color', () => {
      // `danger`, not `error` — Button and ConfirmButton spell the destructive
      // intent that way; Badge and Alert use `error`.
      render(<IconButton label="Delete" icon={X} color="danger" />);
      expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    });
  });

  itForwardsHostProps({
    render: (props) => <IconButton label="Close" icon={X} {...props} />,
    ref: HTMLButtonElement,
  });

  it('renders as a link with its label, href and square floor', () => {
    render(
      <IconButton
        label="Settings"
        icon={X}
        variant="ghost"
        color="neutral"
        render={<a href="/settings" aria-current="page" />}
      />
    );
    const link = screen.getByRole('link', { name: 'Settings' });
    expect(link).toHaveAttribute('href', '/settings');
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(link).toHaveClass(
      'min-h-11',
      'min-w-11',
      'md:min-h-10',
      'aria-[current=page]:bg-surface-control'
    );
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('exports a callable CVA', () => {
    expect(iconButtonVariants({ size: 'sm' })).toContain('md:min-h-8');
    expect(iconButtonVariants({ size: 'lg' })).toContain('min-h-12');
  });
});
