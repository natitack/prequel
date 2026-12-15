/**
 * Tests for Alert component
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Alert, alertVariants, type AlertVariant } from '../src/components/Alert';
import { badgeVariants } from '../src/components/Badge';

describe('Alert', () => {
  describe('rendering', () => {
    it('renders children', () => {
      render(<Alert>Alert message</Alert>);
      expect(screen.getByText('Alert message')).toBeInTheDocument();
    });

    it('has alert role for accessibility', () => {
      render(<Alert>Message</Alert>);
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    it('applies custom className', () => {
      render(<Alert className="custom-class">Message</Alert>);
      expect(screen.getByRole('alert')).toHaveClass('custom-class');
    });
  });

  describe('variants', () => {
    it('renders info variant by default', () => {
      render(<Alert>Info message</Alert>);
      expect(screen.getByRole('alert')).toHaveClass('bg-info-3');
    });

    it('renders info variant explicitly', () => {
      render(<Alert variant="info">Info message</Alert>);
      expect(screen.getByRole('alert')).toHaveClass('bg-info-3', 'text-info-11');
    });

    // Rule 7: `success` resolved to the primary scale, so it was pixel-identical
    // to a brand-accent alert and had zero production call sites. Removed, not
    // aliased — the compile error below is the assertion.
    it('no longer accepts a success variant', () => {
      // @ts-expect-error 'success' is no longer part of the AlertVariant union
      const removed: AlertVariant = 'success';
      expect(removed).toBe('success');
    });

    it('renders warning variant on the WARNING scale', () => {
      // This painted from the yellow scale while Badge and Button painted
      // theirs from `warning`, so the same word rendered as two different
      // colours depending on which component you reached for.
      render(<Alert variant="warning">Warning message</Alert>);
      expect(screen.getByRole('alert')).toHaveClass('bg-warning-3', 'text-warning-11');
    });

    it('renders draft variant on the yellow scale', () => {
      render(<Alert variant="draft">Unsaved</Alert>);
      expect(screen.getByRole('alert')).toHaveClass('bg-yellow-3', 'text-yellow-11');
    });

    it('agrees with Badge on every shared intent', () => {
      // Rule 7 is only worth anything if the same intent is the same colour
      // everywhere. This is the check that would have caught warning/yellow.
      for (const [intent, scale] of [
        ['info', 'info'],
        ['warning', 'warning'],
        ['error', 'destructive'],
        ['draft', 'yellow'],
      ] as const) {
        const alertClasses = alertVariants({ variant: intent });
        const badgeClasses = badgeVariants({ variant: 'solid', color: intent });
        expect(alertClasses, intent).toContain(`bg-${scale}-3`);
        expect(badgeClasses, intent).toContain(`bg-${scale}-3`);
      }
    });

    it('renders error variant', () => {
      render(<Alert variant="error">Error message</Alert>);
      expect(screen.getByRole('alert')).toHaveClass('bg-destructive-3', 'text-destructive-11');
    });
  });

  describe('icons', () => {
    it('shows icon by default', () => {
      render(<Alert>Message</Alert>);
      const svg = screen.getByRole('alert').querySelector('svg');
      expect(svg).toBeInTheDocument();
    });

    it('hides icon when icon prop is false', () => {
      render(<Alert icon={false}>Message</Alert>);
      const svg = screen.getByRole('alert').querySelector('svg');
      expect(svg).not.toBeInTheDocument();
    });

    it('shows different icon for each variant', () => {
      const { rerender } = render(<Alert variant="info">Info</Alert>);
      const alert = screen.getByRole('alert');
      expect(alert.querySelector('svg')).toBeInTheDocument();

      rerender(<Alert variant="draft">Draft</Alert>);
      expect(screen.getByRole('alert').querySelector('svg')).toBeInTheDocument();

      rerender(<Alert variant="warning">Warning</Alert>);
      expect(screen.getByRole('alert').querySelector('svg')).toBeInTheDocument();

      rerender(<Alert variant="error">Error</Alert>);
      expect(screen.getByRole('alert').querySelector('svg')).toBeInTheDocument();
    });
  });

  describe('dismissal', () => {
    it('has no dismiss button unless onDismiss is given', () => {
      render(<Alert>Message</Alert>);
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('calls onDismiss from a named button', async () => {
      const user = userEvent.setup();
      const onDismiss = vi.fn();
      render(<Alert onDismiss={onDismiss}>Message</Alert>);
      await user.click(screen.getByRole('button', { name: 'Dismiss' }));
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it('names the dismiss button from dismissLabel', () => {
      render(
        <Alert onDismiss={() => {}} dismissLabel="Hide the notice">
          Message
        </Alert>
      );
      expect(screen.getByRole('button', { name: 'Hide the notice' })).toBeInTheDocument();
    });
  });

  describe('role', () => {
    it('is a polite status when asked', () => {
      render(<Alert role="status">Message</Alert>);
      expect(screen.getByRole('status')).toHaveTextContent('Message');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('content', () => {
    it('renders complex children', () => {
      render(
        <Alert>
          <strong>Bold text</strong> and <em>italic text</em>
        </Alert>
      );
      expect(screen.getByText('Bold text')).toBeInTheDocument();
      expect(screen.getByText('italic text')).toBeInTheDocument();
    });

    it('renders JSX elements', () => {
      render(
        <Alert>
          <div data-testid="custom-content">Custom content</div>
        </Alert>
      );
      expect(screen.getByTestId('custom-content')).toBeInTheDocument();
    });
  });
});
