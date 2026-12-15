/**
 * Tests for the Drawer-based sheet: rendering, close affordances, composition and the portal.
 * The drag-to-dismiss gesture is untested here, since react-ui has no E2E harness.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import {
  BottomSheet,
  bottomSheetBodyVariants,
  bottomSheetContentVariants,
} from '../src/components/BottomSheet';
import { getPortalContainer, getPortalContainerRef } from '../src/lib/portal';
import { Z_DIALOG } from '../src/lib/z-index';
import { installPortalRoot } from '../src/test-setup';
import { describeOverlay } from './overlay';

const defaultProps = {
  isOpen: true,
  onClose: vi.fn(),
  title: 'Test Sheet',
  children: <div>Sheet content</div>,
};
/** The props, for a test that gives its own children. */
const { children: _children, ...withoutChildren } = defaultProps;

const popup = () => document.querySelector('[data-bottomsheet]') as HTMLElement | null;

installPortalRoot();

describe('BottomSheet', () => {
  describe('rendering', () => {
    it('renders title and children when open', () => {
      render(<BottomSheet {...defaultProps} />);
      expect(screen.getByText('Test Sheet')).toBeInTheDocument();
      expect(screen.getByText('Sheet content')).toBeInTheDocument();
    });

    it('does not render its content while closed', () => {
      render(<BottomSheet {...defaultProps} isOpen={false} />);
      expect(screen.queryByText('Sheet content')).not.toBeInTheDocument();
    });
  });

  describe('interactions', () => {
    it('renders and drives interactive content', async () => {
      const user = userEvent.setup();
      const onAction = vi.fn();
      render(
        <BottomSheet {...withoutChildren}>
          <button onClick={onAction}>Action</button>
        </BottomSheet>
      );
      await user.click(screen.getByRole('button', { name: 'Action' }));
      expect(onAction).toHaveBeenCalledTimes(1);
    });
  });

  describe('close button', () => {
    it('is a labelled 44px target at every width', () => {
      render(<BottomSheet {...defaultProps} />);
      const close = screen.getByRole('button', { name: 'Close' });
      expect(close).toHaveClass('min-h-11', 'min-w-11', 'md:min-h-11', 'md:min-w-11');
    });

    it('renames the control from closeLabel', () => {
      render(<BottomSheet {...defaultProps} closeLabel="Done" />);
      expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    });
  });

  describe('initial focus', () => {
    it('keeps focus off the content by default, so no keyboard rises', async () => {
      render(
        <BottomSheet {...withoutChildren}>
          <input aria-label="Search" />
        </BottomSheet>
      );
      const dialog = await screen.findByRole('dialog');
      await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
      expect(screen.getByRole('textbox', { name: 'Search' })).not.toHaveFocus();
    });

    it('focuses the element initialFocus names', async () => {
      function Sheet() {
        const ref = useRef<HTMLInputElement>(null);
        return (
          <BottomSheet {...withoutChildren} initialFocus={ref}>
            <input ref={ref} aria-label="Search" />
          </BottomSheet>
        );
      }
      render(<Sheet />);
      await waitFor(() => expect(screen.getByRole('textbox', { name: 'Search' })).toHaveFocus());
    });
  });

  describeOverlay({
    render: (onClose) => <BottomSheet {...defaultProps} onClose={onClose} />,
    popup,
    zIndex: Z_DIALOG,
    closeButton: 'Close',
    closesOnEscape: true,
    dimsAParent: true,
  });

  describe('popup', () => {
    it('exposes the drag handle test id', () => {
      render(<BottomSheet {...defaultProps} />);
      expect(screen.getByTestId('bottomsheet-handle')).toBeInTheDocument();
    });

    it('honors a custom maxHeight', () => {
      render(<BottomSheet {...defaultProps} maxHeight={60} />);
      expect(popup()?.style.maxHeight).toBe('60dvh');
    });

    // `vh` ignores the phone toolbar and hides the top under it; `dvh` follows the toolbar.
    it('caps the sheet in dvh and gives the body what the header leaves', () => {
      render(<BottomSheet {...defaultProps} />);
      expect(popup()?.style.maxHeight).toBe('85dvh');
      expect(popup()).toHaveClass('flex', 'flex-col');
      const header = screen.getByText('Test Sheet').parentElement as HTMLElement;
      expect(header).toHaveClass('shrink-0');
      const body = screen.getByText('Sheet content').parentElement as HTMLElement;
      expect(body).toHaveClass('min-h-0', 'flex-1', 'overflow-y-auto');
      expect(body.style.maxHeight).toBe('');
    });

    it('pads the body clear of the home indicator', () => {
      render(<BottomSheet {...defaultProps} />);
      const body = screen.getByText('Sheet content').parentElement as HTMLElement;
      expect(body.className).toContain('pb-[max(1rem,env(safe-area-inset-bottom))]');
    });

    // A shadow alone is lost on a dark page, so the edge facing the page is drawn.
    it('rules its top edge', () => {
      render(<BottomSheet {...defaultProps} />);
      expect(popup()).toHaveClass('border-t', 'border-border-structural');
    });

    it('merges a custom className onto the popup', () => {
      render(<BottomSheet {...defaultProps} className="max-w-lg" />);
      expect(popup()?.className).toContain('max-w-lg');
    });
  });

  describe('portal helper + CVA', () => {
    it('getPortalContainer resolves the mount when present and null when absent', () => {
      expect(getPortalContainer()).not.toBeNull();
      expect(getPortalContainerRef().current).toBe(getPortalContainer());
      document.getElementById('app-portal-root')?.remove();
      expect(getPortalContainer()).toBeNull();
      expect(getPortalContainerRef().current).toBeNull();
    });

    it('exports bottomSheetContentVariants as a composable CVA function', () => {
      const classes = bottomSheetContentVariants({ position: 'bottom' });
      expect(classes).toContain('rounded-t-window');
      // A sheet is dismissible chrome above the page, so it takes window elevation.
      expect(classes).toContain('shadow-window');
    });
  });
});

// The class string is the artifact under review: a role swap shows up as a pure string diff.
// Snapshotting the CVA output needs no render, DOM or Base UI id counter.
describe('BottomSheet design-language class strings', () => {
  it('rules the top edge and paints the sheet with the page surface', () => {
    const classes = bottomSheetContentVariants();
    expect(classes).toContain('rounded-t-window');
    expect(classes).toContain('shadow-window');
  });

  it('lets the body scroll within its flex share', () => {
    const classes = bottomSheetBodyVariants();
    expect(classes).toContain('min-h-0 flex-1 overflow-y-auto');
  });
});
