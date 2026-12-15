/**
 * Tests for Tooltip component
 *
 * Tests the Base UI tooltip wrapper with hover behavior, keyboard shortcuts
 * display, disabled state, and content rendering.
 */
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tooltip, tooltipVariants, tooltipArrowVariants } from '../src/components/Tooltip';
import { Z_TOOLTIP } from '../src/lib/z-index';
import { installPortalRoot } from '../src/test-setup';
import { describeOverlay } from './overlay';

installPortalRoot();

describe('Tooltip', () => {
  describe('rendering', () => {
    it('renders children without tooltip initially', () => {
      render(
        <Tooltip content="Helpful tip">
          <button>Hover me</button>
        </Tooltip>
      );
      expect(screen.getByText('Hover me')).toBeInTheDocument();
      expect(screen.queryByText('Helpful tip')).not.toBeInTheDocument();
    });

    it('wraps children in an inline-flex container', () => {
      render(
        <Tooltip content="Tip">
          <button>Target</button>
        </Tooltip>
      );
      const wrapper = screen.getByText('Target').parentElement;
      expect(wrapper).toHaveClass('inline-flex');
    });
  });

  describe('hover behavior', () => {
    it('shows tooltip on hover', async () => {
      const user = userEvent.setup();
      render(
        <Tooltip content="Helpful tip" delay={0}>
          <button>Hover me</button>
        </Tooltip>
      );

      await user.hover(screen.getByText('Hover me'));

      await waitFor(() => {
        expect(screen.getByText('Helpful tip')).toBeInTheDocument();
      });
    });

    it('hides tooltip on unhover', async () => {
      const user = userEvent.setup();
      render(
        <Tooltip content="Helpful tip" delay={0}>
          <button>Hover me</button>
        </Tooltip>
      );

      await user.hover(screen.getByText('Hover me'));
      await waitFor(() => {
        expect(screen.getByText('Helpful tip')).toBeInTheDocument();
      });

      await user.unhover(screen.getByText('Hover me'));
      await waitFor(() => {
        expect(screen.queryByText('Helpful tip')).not.toBeInTheDocument();
      });
    });
  });

  describe('keyboard shortcut display', () => {
    it('displays keyboard shortcut when provided', async () => {
      const user = userEvent.setup();
      render(
        <Tooltip content="Save document" shortcut="Cmd+S" delay={0}>
          <button>Save</button>
        </Tooltip>
      );

      await user.hover(screen.getByText('Save'));
      await waitFor(() => {
        expect(screen.getByText('Cmd+S')).toBeInTheDocument();
        expect(screen.getByText('Cmd+S').tagName).toBe('KBD');
      });
    });

    it('does not show kbd element when no shortcut provided', async () => {
      const user = userEvent.setup();
      render(
        <Tooltip content="Just a tip" delay={0}>
          <button>Hover</button>
        </Tooltip>
      );

      await user.hover(screen.getByText('Hover'));
      await waitFor(() => {
        expect(screen.getByText('Just a tip')).toBeInTheDocument();
      });

      expect(document.querySelector('kbd')).not.toBeInTheDocument();
    });
  });

  describe('disabled state', () => {
    it('does not show tooltip when disabled', async () => {
      const user = userEvent.setup();
      render(
        <Tooltip content="Hidden tip" disabled delay={0}>
          <button>Hover me</button>
        </Tooltip>
      );

      await user.hover(screen.getByText('Hover me'));

      // Give time for tooltip to potentially appear
      await new Promise((r) => setTimeout(r, 100));
      expect(screen.queryByText('Hidden tip')).not.toBeInTheDocument();
    });
  });

  describe('content types', () => {
    it('renders string content', async () => {
      const user = userEvent.setup();
      render(
        <Tooltip content="String content" delay={0}>
          <button>Target</button>
        </Tooltip>
      );

      await user.hover(screen.getByText('Target'));
      await waitFor(() => {
        expect(screen.getByText('String content')).toBeInTheDocument();
      });
    });

    it('renders ReactNode content', async () => {
      const user = userEvent.setup();
      render(
        <Tooltip content={<span data-testid="custom-content">Custom element</span>} delay={0}>
          <button>Target</button>
        </Tooltip>
      );

      await user.hover(screen.getByText('Target'));
      await waitFor(() => {
        expect(screen.getByTestId('custom-content')).toBeInTheDocument();
      });
    });
  });

  describe('cleanup', () => {
    it('cleans up on unmount without errors', () => {
      const { unmount } = render(
        <Tooltip content="Tip" delay={1000}>
          <button>Target</button>
        </Tooltip>
      );

      unmount();
      // If we get here without errors, cleanup worked
      expect(true).toBe(true);
    });
  });

  // The popup has no `role="tooltip"`; it is the `data-open` ancestor of the content.
  describeOverlay({
    render: () => (
      <Tooltip content="Portal tip" delay={0}>
        <button>Hover me</button>
      </Tooltip>
    ),
    open: async (user) => {
      await user.hover(screen.getByText('Hover me'));
    },
    popup: () => screen.queryByText('Portal tip')?.closest<HTMLElement>('[data-open]') ?? null,
    zIndex: Z_TOOLTIP,
  });

  describe('arrow', () => {
    it('renders an arrow when showArrow is set', async () => {
      const user = userEvent.setup();
      render(
        <Tooltip content="Arrow tip" delay={0} showArrow>
          <button>Hover</button>
        </Tooltip>
      );
      await user.hover(screen.getByText('Hover'));
      await waitFor(() => expect(screen.getByText('Arrow tip')).toBeInTheDocument());
      const popup = screen.getByText('Arrow tip').closest('[data-open]') as HTMLElement | null;
      expect(popup?.querySelector('.rotate-45')).toBeInTheDocument();
    });

    it('renders no arrow by default', async () => {
      const user = userEvent.setup();
      render(
        <Tooltip content="No arrow" delay={0}>
          <button>Trigger</button>
        </Tooltip>
      );
      await user.hover(screen.getByText('Trigger'));
      await waitFor(() => expect(screen.getByText('No arrow')).toBeInTheDocument());
      const popup = screen.getByText('No arrow').closest('[data-open]') as HTMLElement | null;
      expect(popup?.querySelector('.rotate-45')).not.toBeInTheDocument();
    });
  });

  describe('CVA variants', () => {
    it('matches snapshot: default tooltip', async () => {
      const user = userEvent.setup();
      render(
        <Tooltip content="Snapshot tip" delay={0}>
          <button>Target</button>
        </Tooltip>
      );
      await user.hover(screen.getByText('Target'));
      await waitFor(() => {
        expect(screen.getByText('Snapshot tip')).toBeInTheDocument();
      });
      const popup = screen.getByText('Snapshot tip').closest('[data-open]') as HTMLElement | null;
      expect(popup).toHaveClass('bg-neutral-12', 'rounded-control');
    });
  });
});

// The class string IS the artifact under review when the design-language sweep
// swaps a literal neutral step for its role token — so these assert the tokens
// the cva guarantees, without pinning the ordered string.
describe('Tooltip design-language class strings', () => {
  it('paints the popup with the inverted surface', () => {
    const classes = tooltipVariants();
    expect(classes).toContain('bg-neutral-12');
    expect(classes).toContain('text-surface-page');
  });

  // The arrow must stay visually welded to the popup surface, so its own token
  // is worth asserting independently of the popup's.
  it('draws the arrow as a rotated square', () => {
    const classes = tooltipArrowVariants();
    expect(classes).toContain('rotate-45');
    expect(classes).toContain('bg-neutral-12');
  });
});
