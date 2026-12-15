/**
 * AlertDialog: CVA class snapshot, portal and `Z_DIALOG` styles, no close on backdrop click.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AlertDialog } from '../src/components/AlertDialog';
import { Button } from '../src/components/Button';
import { Z_DIALOG } from '../src/lib/z-index';
import { installPortalRoot } from '../src/test-setup';
import { describeOverlay } from './overlay';

installPortalRoot();

describe('AlertDialog', () => {
  it('renders title and description when open', () => {
    render(
      <AlertDialog open onOpenChange={vi.fn()}>
        <AlertDialog.Title>Delete item?</AlertDialog.Title>
        <AlertDialog.Description>This cannot be undone.</AlertDialog.Description>
      </AlertDialog>
    );
    expect(screen.getByText('Delete item?')).toBeInTheDocument();
    expect(screen.getByText('This cannot be undone.')).toBeInTheDocument();
  });

  it('does not render content when closed', () => {
    render(
      <AlertDialog open={false} onOpenChange={vi.fn()}>
        <AlertDialog.Title>Delete item?</AlertDialog.Title>
      </AlertDialog>
    );
    expect(screen.queryByText('Delete item?')).not.toBeInTheDocument();
  });

  it('renders action buttons', () => {
    render(
      <AlertDialog open onOpenChange={vi.fn()}>
        <AlertDialog.Title>Confirm</AlertDialog.Title>
        <AlertDialog.Actions>
          <AlertDialog.Close render={<Button variant="ghost">Cancel</Button>} />
          <AlertDialog.Close render={<Button color="danger">Delete</Button>} />
        </AlertDialog.Actions>
      </AlertDialog>
    );
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  describeOverlay({
    render: (onClose) => (
      <AlertDialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <AlertDialog.Title>Confirm</AlertDialog.Title>
        <AlertDialog.Actions>
          <AlertDialog.Close render={<Button variant="ghost">Cancel</Button>} />
        </AlertDialog.Actions>
      </AlertDialog>
    ),
    popup: () => screen.queryByRole('alertdialog'),
    zIndex: Z_DIALOG,
    closeButton: 'Cancel',
    backdrop: { element: () => document.body.querySelector('.bg-black\\/50'), closes: false },
    dimsAParent: true,
  });

  describe('CVA variants', () => {
    it('paints the default tone with the window surface', () => {
      render(
        <AlertDialog open onOpenChange={vi.fn()}>
          <AlertDialog.Title>Default</AlertDialog.Title>
          <AlertDialog.Description>Body</AlertDialog.Description>
          <AlertDialog.Actions>
            <AlertDialog.Close render={<Button>OK</Button>} />
          </AlertDialog.Actions>
        </AlertDialog>
      );
      expect(screen.getByRole('alertdialog')).toHaveClass(
        'bg-surface-page',
        'rounded-window',
        'shadow-window'
      );
    });

    it('flags the danger tone with its destructive border', () => {
      render(
        <AlertDialog open onOpenChange={vi.fn()} tone="danger">
          <AlertDialog.Title>Danger</AlertDialog.Title>
          <AlertDialog.Description>Body</AlertDialog.Description>
        </AlertDialog>
      );
      expect(screen.getByRole('alertdialog')).toHaveClass('border-destructive-7');
    });
  });

  describe('Cancel / Action subcomponents', () => {
    it('Cancel renders a button that closes the dialog', async () => {
      const user = userEvent.setup();
      const onOpenChange = vi.fn();
      render(
        <AlertDialog open onOpenChange={onOpenChange}>
          <AlertDialog.Title>Confirm</AlertDialog.Title>
          <AlertDialog.Actions>
            <AlertDialog.Cancel>Dismiss</AlertDialog.Cancel>
          </AlertDialog.Actions>
        </AlertDialog>
      );
      await user.click(screen.getByRole('button', { name: 'Dismiss' }));
      await waitFor(() => {
        expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything());
      });
    });

    it('Action fires its onClick and closes the dialog', async () => {
      const user = userEvent.setup();
      const onOpenChange = vi.fn();
      const onAct = vi.fn();
      render(
        <AlertDialog open onOpenChange={onOpenChange}>
          <AlertDialog.Title>Confirm</AlertDialog.Title>
          <AlertDialog.Actions>
            <AlertDialog.Action onClick={onAct} color="danger">
              Delete now
            </AlertDialog.Action>
          </AlertDialog.Actions>
        </AlertDialog>
      );
      await user.click(screen.getByRole('button', { name: 'Delete now' }));
      expect(onAct).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything());
      });
    });
  });
});
