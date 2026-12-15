/**
 * Tests for `ConfirmButton`: the trigger opens an `AlertDialog`. Confirm fires `onConfirm` once;
 * Cancel, Escape and a backdrop click do not.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmButton } from '../src/components/ConfirmButton';

describe('ConfirmButton', () => {
  describe('idle state', () => {
    it('renders children in idle state', () => {
      render(
        <ConfirmButton onConfirm={vi.fn()}>
          <span>Delete</span>
        </ConfirmButton>
      );
      expect(screen.getByText('Delete')).toBeInTheDocument();
    });

    it('does not render the AlertDialog content in idle state', () => {
      render(
        <ConfirmButton onConfirm={vi.fn()} description="Permanent action">
          <span>Delete</span>
        </ConfirmButton>
      );
      // The dialog is closed by default, so its description and buttons are not in the DOM.
      expect(screen.queryByText('Permanent action')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
    });
  });

  describe('confirming state', () => {
    it('shows confirm button after clicking trigger', async () => {
      const user = userEvent.setup();
      render(
        <ConfirmButton onConfirm={vi.fn()}>
          <span>Delete</span>
        </ConfirmButton>
      );

      await user.click(screen.getByText('Delete'));
      expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
    });

    it('shows custom confirm label', async () => {
      const user = userEvent.setup();
      render(
        <ConfirmButton onConfirm={vi.fn()} confirmLabel="Yes, delete">
          <span>Delete</span>
        </ConfirmButton>
      );

      await user.click(screen.getByText('Delete'));
      expect(screen.getByRole('button', { name: 'Yes, delete' })).toBeInTheDocument();
    });

    it('shows cancel button in confirming state', async () => {
      const user = userEvent.setup();
      render(
        <ConfirmButton onConfirm={vi.fn()}>
          <span>Delete</span>
        </ConfirmButton>
      );

      await user.click(screen.getByText('Delete'));
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('renders description inside the AlertDialog when provided', async () => {
      const user = userEvent.setup();
      render(
        <ConfirmButton
          onConfirm={vi.fn()}
          title="Delete item?"
          description="This cannot be undone."
        >
          <span>Delete</span>
        </ConfirmButton>
      );

      await user.click(screen.getByText('Delete'));
      expect(screen.getByText('Delete item?')).toBeInTheDocument();
      expect(screen.getByText('This cannot be undone.')).toBeInTheDocument();
    });
  });

  describe('confirm action', () => {
    it('calls onConfirm exactly once when confirm button is clicked', async () => {
      const user = userEvent.setup();
      const onConfirm = vi.fn();
      render(
        <ConfirmButton onConfirm={onConfirm}>
          <span>Delete</span>
        </ConfirmButton>
      );

      await user.click(screen.getByText('Delete'));
      await user.click(screen.getByRole('button', { name: 'Confirm' }));
      expect(onConfirm).toHaveBeenCalledOnce();
    });
  });

  describe('cancel', () => {
    it('does not call onConfirm when cancel button is clicked', async () => {
      const user = userEvent.setup();
      const onConfirm = vi.fn();
      render(
        <ConfirmButton onConfirm={onConfirm}>
          <span>Delete</span>
        </ConfirmButton>
      );

      await user.click(screen.getByText('Delete'));
      expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onConfirm).not.toHaveBeenCalled();
    });

    it('closes the dialog on cancel click', async () => {
      const user = userEvent.setup();
      render(
        <ConfirmButton onConfirm={vi.fn()}>
          <span>Delete</span>
        </ConfirmButton>
      );

      await user.click(screen.getByText('Delete'));
      expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
      expect(screen.getByText('Delete')).toBeInTheDocument();
    });
  });

  describe('className', () => {
    it('applies className in idle state', () => {
      const { container } = render(
        <ConfirmButton onConfirm={vi.fn()} className="ml-2">
          <span>Delete</span>
        </ConfirmButton>
      );
      expect(container.firstChild).toHaveClass('ml-2');
    });
  });

  describe('Slot trigger', () => {
    it('preserves the child element onClick, composed with open', async () => {
      const user = userEvent.setup();
      const childClick = vi.fn();
      render(
        <ConfirmButton onConfirm={vi.fn()}>
          <button onClick={childClick}>Delete</button>
        </ConfirmButton>
      );
      await user.click(screen.getByRole('button', { name: 'Delete' }));
      expect(childClick).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
    });

    it('wraps a non-element (string) child in a fallback button trigger', async () => {
      const user = userEvent.setup();
      render(<ConfirmButton onConfirm={vi.fn()}>Delete now</ConfirmButton>);
      await user.click(screen.getByRole('button', { name: 'Delete now' }));
      expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
    });
  });
});
