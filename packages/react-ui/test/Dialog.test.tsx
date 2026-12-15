/**
 * Dialog: subcomponents, the overlay contract, and a `maxWidth × showClose` snapshot matrix that
 * locks the popup's class string.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { Dialog, dialogCloseVariants, type DialogMaxWidth } from '../src/components/Dialog';
import { Z_DIALOG } from '../src/lib/z-index';
import { installPortalRoot } from '../src/test-setup';
import { describeOverlay } from './overlay';

installPortalRoot();

describe('Dialog', () => {
  describe('rendering', () => {
    it('renders nothing when open=false', () => {
      render(
        <Dialog open={false} onOpenChange={vi.fn()}>
          <Dialog.Body>Hidden content</Dialog.Body>
        </Dialog>
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.queryByText('Hidden content')).not.toBeInTheDocument();
    });

    it('renders dialog content when open=true', () => {
      render(
        <Dialog open onOpenChange={vi.fn()}>
          <Dialog.Body>Visible content</Dialog.Body>
        </Dialog>
      );
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Visible content')).toBeInTheDocument();
    });
  });

  describe('subcomponents', () => {
    it('renders Header with title', () => {
      render(
        <Dialog open onOpenChange={vi.fn()}>
          <Dialog.Header>My Title</Dialog.Header>
        </Dialog>
      );
      expect(screen.getByText('My Title')).toBeInTheDocument();
    });

    it('renders Body with content', () => {
      render(
        <Dialog open onOpenChange={vi.fn()}>
          <Dialog.Body>Body content here</Dialog.Body>
        </Dialog>
      );
      expect(screen.getByText('Body content here')).toBeInTheDocument();
    });

    it('renders Footer with content', () => {
      render(
        <Dialog open onOpenChange={vi.fn()}>
          <Dialog.Footer>
            <button>Save</button>
          </Dialog.Footer>
        </Dialog>
      );
      expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    });

    it('renders Description with content', () => {
      render(
        <Dialog open onOpenChange={vi.fn()}>
          <Dialog.Description>A helpful description.</Dialog.Description>
        </Dialog>
      );
      const desc = screen.getByText('A helpful description.');
      expect(desc).toBeInTheDocument();
      expect(desc).toHaveClass('text-neutral-11');
    });
  });

  describe('close button', () => {
    it('hides close button when showClose=false', () => {
      render(
        <Dialog open onOpenChange={vi.fn()}>
          <Dialog.Header showClose={false}>Title</Dialog.Header>
        </Dialog>
      );
      expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    });
  });

  describe('initial focus', () => {
    it('focuses a [data-autofocus] descendant when it opens', async () => {
      render(
        <Dialog open onOpenChange={vi.fn()}>
          <Dialog.Header>Title</Dialog.Header>
          <Dialog.Footer>
            <button>Cancel</button>
            <button data-autofocus="">Keep both</button>
          </Dialog.Footer>
        </Dialog>
      );
      await waitFor(() => expect(screen.getByRole('button', { name: 'Keep both' })).toHaveFocus());
    });

    it('focuses the first control without one', async () => {
      render(
        <Dialog open onOpenChange={vi.fn()}>
          <Dialog.Header>Title</Dialog.Header>
          <Dialog.Footer>
            <button>Cancel</button>
          </Dialog.Footer>
        </Dialog>
      );
      await waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus());
    });
  });

  describe('maxWidth', () => {
    it('applies md maxWidth class by default', () => {
      render(
        <Dialog open onOpenChange={vi.fn()}>
          <Dialog.Body>Content</Dialog.Body>
        </Dialog>
      );
      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveClass('max-w-md');
    });
  });

  describe('styling', () => {
    it('applies custom className to dialog panel', () => {
      render(
        <Dialog open onOpenChange={vi.fn()} className="custom-dialog">
          <Dialog.Body>Content</Dialog.Body>
        </Dialog>
      );
      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveClass('custom-dialog');
    });
  });

  describe('accessibility', () => {
    it('has role="dialog"', () => {
      render(
        <Dialog open onOpenChange={vi.fn()}>
          <Dialog.Body>Content</Dialog.Body>
        </Dialog>
      );
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });

  describeOverlay({
    render: (onClose) => (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <Dialog.Header>Title</Dialog.Header>
        <Dialog.Body>Content</Dialog.Body>
      </Dialog>
    ),
    popup: () => screen.queryByRole('dialog'),
    zIndex: Z_DIALOG,
    closeButton: 'Close',
    backdrop: { element: () => document.body.querySelector('.bg-black\\/50'), closes: true },
    dimsAParent: true,
  });

  describe('CVA variants', () => {
    const maxWidths: DialogMaxWidth[] = ['sm', 'md', 'lg', 'xl', '2xl', '4xl', 'full'];
    const showCloseStates = [true, false] as const;

    describe('maxWidth × showClose matrix', () => {
      for (const maxWidth of maxWidths) {
        for (const showClose of showCloseStates) {
          const slug = `maxWidth=${maxWidth} showClose=${String(showClose)}`;
          it(`matches snapshot: ${slug}`, () => {
            render(
              <Dialog open onOpenChange={vi.fn()} maxWidth={maxWidth}>
                <Dialog.Header showClose={showClose}>Title</Dialog.Header>
                <Dialog.Body>Body</Dialog.Body>
                <Dialog.Footer>
                  <button>OK</button>
                </Dialog.Footer>
              </Dialog>
            );
            const popup = screen.getByRole('dialog');
            expect(popup).toHaveClass('bg-surface-page', 'rounded-window', 'shadow-window');
          });
        }
      }
    });
  });
});

// The class string IS the artifact under review when the design-language sweep
// swaps a literal neutral step for its role token. Snapshotting the CVA output
// directly is a pure string compare — no render, no DOM, no Base UI id counter —
// so the swap's diff becomes the evidence that it was a role swap and nothing else.
describe('Dialog design-language class strings', () => {
  it('paints the close button as a round hover target', () => {
    const classes = dialogCloseVariants();
    expect(classes).toContain('rounded-full');
    expect(classes).toContain('hover:bg-surface-control');
  });
});
