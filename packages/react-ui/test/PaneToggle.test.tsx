/**
 * Tests for PaneToggle — the one control that hides and shows a pane.
 *
 * What is pinned here is the vocabulary: one name per state, `aria-expanded`
 * to match, and a glyph that points at the pane's own edge in both writing
 * directions. A product that spells any of it itself is what this prevents.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  PaneToggle,
  paneCollapseIcon,
  paneExpandIcon,
  type PaneToggleProps,
} from '../src/components/PaneToggle';

function renderToggle(props: Partial<PaneToggleProps> = {}) {
  const onExpandedChange = vi.fn();
  const result = render(
    <PaneToggle
      side="start"
      expanded
      onExpandedChange={onExpandedChange}
      paneLabel="Conversations"
      {...props}
    />
  );
  return { ...result, onExpandedChange };
}

const glyph = (container: HTMLElement) => container.querySelector('svg') as SVGElement;

describe('PaneToggle', () => {
  describe('the name and the state', () => {
    it('offers to hide the pane while it is shown', () => {
      renderToggle();
      const button = screen.getByRole('button', { name: 'Hide conversations' });
      expect(button).toHaveAttribute('aria-expanded', 'true');
    });

    it('offers to show it while it is not', () => {
      renderToggle({ expanded: false });
      const button = screen.getByRole('button', { name: 'Show conversations' });
      expect(button).toHaveAttribute('aria-expanded', 'false');
    });

    it('reports the opposite of what it was given', async () => {
      const user = userEvent.setup();
      const { onExpandedChange } = renderToggle();
      await user.click(screen.getByRole('button', { name: 'Hide conversations' }));
      expect(onExpandedChange).toHaveBeenCalledExactlyOnceWith(false);
    });

    it('reports an expand from the collapsed state', async () => {
      const user = userEvent.setup();
      const { onExpandedChange } = renderToggle({ expanded: false });
      await user.click(screen.getByRole('button', { name: 'Show conversations' }));
      expect(onExpandedChange).toHaveBeenCalledExactlyOnceWith(true);
    });

    it('does nothing while disabled', async () => {
      const user = userEvent.setup();
      const { onExpandedChange } = renderToggle({ disabled: true });
      await user.click(screen.getByRole('button', { name: 'Hide conversations' }));
      expect(onExpandedChange).not.toHaveBeenCalled();
    });
  });

  // A pane hands focus to a toggle by this mark when the one that was pressed unmounts.
  it.each(['start', 'end'] as const)('marks itself with its side, %s', (side) => {
    renderToggle({ side });
    expect(screen.getByRole('button', { name: 'Hide conversations' })).toHaveAttribute(
      'data-pane-toggle',
      side
    );
  });

  describe('aria-controls', () => {
    // A pane that is not in the page has no element to point at, and a dangling
    // id is worse than none: a screen reader follows it nowhere.
    it('names the pane only while one is given', () => {
      const { unmount } = renderToggle({ controls: 'details-pane' });
      expect(screen.getByRole('button', { name: /conversations/ })).toHaveAttribute(
        'aria-controls',
        'details-pane'
      );
      unmount();

      renderToggle();
      expect(screen.getByRole('button', { name: /conversations/ })).not.toHaveAttribute(
        'aria-controls'
      );
    });
  });

  describe('the glyph', () => {
    it('points at the inline-start edge for a pane docked there', () => {
      const { container } = renderToggle({ side: 'start' });
      expect(glyph(container).getAttribute('class')).toContain('lucide-panel-left-close');
    });

    it('points at the inline-end edge for a pane docked there', () => {
      const { container } = renderToggle({ side: 'end' });
      expect(glyph(container).getAttribute('class')).toContain('lucide-panel-right-close');
    });

    it('opens rather than closes while the pane is hidden', () => {
      const { container: start } = renderToggle({ side: 'start', expanded: false });
      expect(glyph(start).getAttribute('class')).toContain('lucide-panel-left-open');
      const { container: end } = renderToggle({ side: 'end', expanded: false });
      expect(glyph(end).getAttribute('class')).toContain('lucide-panel-right-open');
    });

    // One class, not a second icon table: the drawn panel mirrors with the
    // document, so the same glyph still points at the inline start.
    it('mirrors in a right-to-left document', () => {
      const { container } = renderToggle();
      expect(glyph(container)).toHaveClass('rtl:-scale-x-100');
      expect(glyph(container)).toHaveAttribute('aria-hidden', 'true');
    });
  });

  describe('touch target', () => {
    // `sm` is 44px below `md` and 32px above it; lab/ui/audit.mjs holds every
    // [aria-expanded] element to a 52px ceiling at 390px.
    it('keeps the 44px floor at the default size', () => {
      renderToggle();
      const button = screen.getByRole('button', { name: 'Hide conversations' });
      expect(button).toHaveClass('min-h-11', 'min-w-11', 'md:min-h-8', 'md:min-w-8');
    });

    it('merges className onto the control', () => {
      renderToggle({ className: 'ms-auto' });
      expect(screen.getByRole('button', { name: 'Hide conversations' })).toHaveClass('ms-auto');
    });
  });

  it('maps each side to its own pair of glyphs', () => {
    expect(paneCollapseIcon('start')).not.toBe(paneCollapseIcon('end'));
    expect(paneExpandIcon('start')).not.toBe(paneExpandIcon('end'));
    expect(paneCollapseIcon('start')).not.toBe(paneExpandIcon('start'));
  });
});
