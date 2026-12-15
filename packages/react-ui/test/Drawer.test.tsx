/**
 * Tests for `Drawer`, the modal side sheet on Base UI Drawer: rendering, the accessible name,
 * close affordances, the portal and z-index contract and geometry classes. The swipe gesture is not
 * covered: react-ui has no E2E harness.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  Drawer,
  drawerContentVariants,
  drawerBodyVariants,
  type DrawerSide,
  type DrawerWidth,
} from '../src/components/Drawer';
import { paneHeaderVariants } from '../src/components/PaneHeader';
import { Z_DIALOG } from '../src/lib/z-index';
import { installPortalRoot } from '../src/test-setup';
import { describeOverlay } from './overlay';

const defaultProps = {
  isOpen: true,
  onClose: vi.fn(),
  title: 'Conversations',
  children: <div>Drawer content</div>,
};
/** The props, for a test that gives its own children. */
const { children: _children, ...withoutChildren } = defaultProps;

const popup = () => document.querySelector('[data-drawer]') as HTMLElement;

installPortalRoot();

describe('Drawer', () => {
  describe('rendering', () => {
    it('renders a modal dialog named by title', () => {
      render(<Drawer {...defaultProps} />);
      expect(screen.getByRole('dialog', { name: 'Conversations' })).toBeInTheDocument();
      expect(screen.getByText('Drawer content')).toBeInTheDocument();
    });

    it('does not render its content while closed', () => {
      render(<Drawer {...defaultProps} isOpen={false} />);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.queryByText('Drawer content')).not.toBeInTheDocument();
    });

    it('keeps the accessible name when the title is visually hidden', () => {
      render(<Drawer {...defaultProps} hideTitle />);
      expect(screen.getByRole('dialog', { name: 'Conversations' })).toBeInTheDocument();
      expect(screen.getByText('Conversations')).toHaveClass('sr-only');
    });

    it('shows the title by default', () => {
      render(<Drawer {...defaultProps} />);
      expect(screen.getByText('Conversations')).not.toHaveClass('sr-only');
    });
  });

  describe('closing', () => {
    it('renders a labelled close button with a 44px target at every width', () => {
      render(<Drawer {...defaultProps} />);
      const close = screen.getByRole('button', { name: 'Close' });
      expect(close.tagName).toBe('BUTTON');
      expect(close).toHaveClass('min-h-11', 'min-w-11', 'md:min-h-11', 'md:min-w-11');
    });

    it('renames the control from closeLabel', () => {
      render(<Drawer {...defaultProps} closeLabel="Hide conversations" />);
      expect(screen.getByRole('button', { name: 'Hide conversations' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    });

    // Every drawer here is a pane collapsing to the edge it is anchored to, so
    // the glyph follows `side` rather than being a prop one of them can differ on.
    it.each([
      ['start', 'lucide-panel-left-close'],
      ['end', 'lucide-panel-right-close'],
    ] as const)('closes with the collapse glyph for side=%s', (side, glyphClass) => {
      render(<Drawer {...defaultProps} side={side} />);
      const icon = screen.getByRole('button', { name: 'Close' }).querySelector('svg') as SVGElement;
      expect(icon.getAttribute('class')).toContain(glyphClass);
      // One class, not a second icon table: it points at the pane's edge in
      // both writing directions.
      expect(icon).toHaveClass('rtl:-scale-x-100');
    });

    it('moves focus inside the drawer when it opens', async () => {
      render(
        <>
          <button>Outside</button>
          <Drawer {...defaultProps} />
        </>
      );
      await waitFor(() => expect(popup().contains(document.activeElement)).toBe(true));
    });

    // A drawer opened to show one thing, such as a revealed file, names it with `data-autofocus`.
    it('focuses a [data-autofocus] descendant when it opens', async () => {
      render(
        <Drawer {...withoutChildren}>
          <button>Rename</button>
          <button data-autofocus="">Open plan.txt</button>
        </Drawer>
      );
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Open plan.txt' })).toHaveFocus()
      );
    });

    it('focuses the panel itself without one', async () => {
      render(
        <Drawer {...withoutChildren}>
          <button>Rename</button>
        </Drawer>
      );
      await waitFor(() => expect(popup()).toHaveFocus());
    });

    it('renders and drives interactive content', async () => {
      const user = userEvent.setup();
      const onAction = vi.fn();
      render(
        <Drawer {...withoutChildren}>
          <button onClick={onAction}>New chat</button>
        </Drawer>
      );
      await user.click(screen.getByRole('button', { name: 'New chat' }));
      expect(onAction).toHaveBeenCalledTimes(1);
    });
  });

  describeOverlay({
    render: (onClose) => <Drawer {...defaultProps} onClose={onClose} />,
    popup,
    zIndex: Z_DIALOG,
    closeButton: 'Close',
    closesOnEscape: true,
    backdrop: { element: () => document.querySelector('[data-drawer-backdrop]'), closes: true },
    dimsAParent: true,
  });

  describe('portal + z-index contract', () => {
    it('applies Z_DIALOG inline on the backdrop too', () => {
      render(<Drawer {...defaultProps} />);
      const backdrop = document.querySelector('[data-drawer-backdrop]') as HTMLElement;
      expect(backdrop.style.zIndex).toBe(String(Z_DIALOG));
    });

    it('merges a custom className onto the popup', () => {
      render(<Drawer {...defaultProps} className="shadow-overlay" />);
      expect(popup()).toHaveClass('shadow-overlay');
    });
  });

  describe('surface', () => {
    it('paints the page surface by default', () => {
      render(<Drawer {...defaultProps} />);
      expect(popup()).toHaveClass('bg-surface-page');
      expect(popup()).not.toHaveClass('bg-surface-chrome');
    });

    // A drawer standing in for a docked rail keeps the rail's tone.
    it('paints the chrome surface, panel and header both, with surface="chrome"', () => {
      render(<Drawer {...defaultProps} surface="chrome" />);
      expect(popup()).toHaveClass('bg-surface-chrome');
      expect(popup()).not.toHaveClass('bg-surface-page');
      const header = screen.getByText('Conversations').parentElement as HTMLElement;
      expect(header).toHaveClass('bg-surface-chrome');
      expect(header).not.toHaveClass('bg-surface-page');
    });
  });

  describe('header', () => {
    // The popup already pads `pt-[env(safe-area-inset-top)]`; a second inset
    // here pushes the row a status bar's height into the panel.
    it('comes from paneHeaderVariants and pays no top inset of its own', () => {
      render(<Drawer {...defaultProps} />);
      const header = screen.getByText('Conversations').parentElement as HTMLElement;
      expect(header.className).toBe(
        paneHeaderVariants({ topInset: 'none', end: 'control', divider: true, hideTitle: false })
      );
      expect(header.className).not.toContain('safe-area-inset-top');
      expect(drawerContentVariants()).toContain('pt-[env(safe-area-inset-top)]');
    });

    // One pane's name does not change size between its docked and its drawer
    // presentation, so the title is the shared one rather than `text-lg`.
    it('titles the panel at the pane title size, on one line', () => {
      render(<Drawer {...defaultProps} />);
      const title = screen.getByText('Conversations');
      expect(title).toHaveClass('text-base', 'truncate', 'font-semibold');
      expect(title).not.toHaveClass('text-lg');
    });

    it('drops the rule with the title, leaving the close control alone in the row', () => {
      render(<Drawer {...defaultProps} hideTitle />);
      const header = screen.getByText('Conversations').parentElement as HTMLElement;
      expect(header).toHaveClass('justify-end');
      expect(header).not.toHaveClass('border-b');
    });

    // A header such as a place switcher stands where the title was; the title still names the
    // dialog, so a screen reader hears what the panel is before what it holds.
    it('draws header in place of the visible title, which still names the dialog', () => {
      render(<Drawer {...defaultProps} header={<button type="button">Thesis</button>} />);
      const dialog = screen.getByRole('dialog', { name: 'Conversations' });
      expect(screen.getByText('Conversations')).toHaveClass('sr-only');
      const row = screen.getByText('Conversations').parentElement as HTMLElement;
      const control = screen.getByRole('button', { name: 'Thesis' });
      expect(row).toContainElement(control);
      expect(control.parentElement).toHaveClass('min-w-0', 'flex-1');
      expect(row).toHaveClass('border-b');
      expect(row).not.toHaveClass('justify-end');
      expect(dialog).toContainElement(row);
    });
  });

  describe('geometry', () => {
    it('anchors to the inline-start edge by default and rounds the free edge only', () => {
      render(<Drawer {...defaultProps} />);
      expect(popup()).toHaveAttribute('data-side', 'start');
      expect(popup()).toHaveClass('start-0', 'rounded-e-window');
      expect(popup().className).not.toMatch(/rounded-(s-)?window(\s|$)/);
    });

    it('anchors to the inline-end edge with side="end"', () => {
      render(<Drawer {...defaultProps} side="end" />);
      expect(popup()).toHaveAttribute('data-side', 'end');
      expect(popup()).toHaveClass('end-0', 'rounded-s-window');
      expect(popup()).not.toHaveClass('start-0');
    });

    // A shadow alone is lost on a dark page, so the edge facing the page is drawn.
    it.each([
      ['start', 'border-e', 'border-s'],
      ['end', 'border-s', 'border-e'],
    ] as const)('rules the edge facing the page for side=%s', (side, edge, other) => {
      render(<Drawer {...defaultProps} side={side} />);
      expect(popup()).toHaveClass(edge, 'border-border-structural');
      expect(popup()).not.toHaveClass(other);
    });

    it('is full height in dvh, with window elevation', () => {
      const classes = drawerContentVariants();
      expect(classes).toContain('h-dvh');
      expect(classes).not.toMatch(/\bh-screen\b|vh\]/);
      // Rule 3: dismissible chrome above the page.
      expect(classes).toContain('shadow-window');
    });

    it('pads for the safe area on the edges it touches', () => {
      const start = drawerContentVariants({ side: 'start' });
      expect(start).toContain('pt-[env(safe-area-inset-top)]');
      expect(start).toContain('pb-[env(safe-area-inset-bottom)]');
      expect(start).toContain('ps-[env(safe-area-inset-left)]');
      expect(drawerContentVariants({ side: 'end' })).toContain('pe-[env(safe-area-inset-right)]');
    });

    // `w-N max-w-full` still demands N and overflows a narrow page.
    const widths: DrawerWidth[] = ['sm', 'md', 'lg'];
    it.each(widths)('sizes as w-full max-w-*: %s', (width) => {
      const classes = drawerContentVariants({ width });
      expect(classes).toMatch(/(^|\s)w-full(\s|$)/);
      expect(classes).toMatch(/(^|\s)max-w-\d+(\s|$)/);
      expect(classes).not.toContain('max-w-full');
    });

    it('scrolls the body, not the panel', () => {
      expect(drawerBodyVariants()).toContain('overflow-y-auto');
      expect(drawerBodyVariants()).toContain('min-h-0');
    });
  });
});

// The class string IS the artifact under review in a design-language sweep.
describe('Drawer design-language class strings', () => {
  const sides: DrawerSide[] = ['start', 'end'];
  it.each(sides)('anchors the popup to its side: side=%s', (side) => {
    const classes = drawerContentVariants({ side });
    expect(classes).toContain(
      side === 'start' ? 'start-0 rounded-e-window' : 'end-0 rounded-s-window'
    );
    expect(classes).toContain('h-dvh');
  });
});
