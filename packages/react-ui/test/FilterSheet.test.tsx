/**
 * Tests for `FilterSheet`. `matchMedia` reports `false`, so the default is the sheet branch.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { Button } from '../src/components/Button';
import { FilterSheet, filterSheetPanelVariants } from '../src/components/FilterSheet';
import { installMatchMedia } from '../src/test-setup';

const panel = <p>Last 30 days</p>;
const trigger = <Button>Jul 2 – Aug 1</Button>;

/**
 * The real `<button>` in either presentation: the popover forwards its child to `render`.
 * The `tagName` filter still states which node the assertion means.
 */
function clickTrigger() {
  const control = screen
    .getAllByRole('button', { name: 'Jul 2 – Aug 1' })
    .find((el) => el.tagName === 'BUTTON');
  fireEvent.click(control as HTMLElement);
}

describe('FilterSheet', () => {
  describe('below the breakpoint — the sheet presentation', () => {
    it('renders the trigger', () => {
      render(
        <FilterSheet title="Date range" content={panel}>
          {trigger}
        </FilterSheet>
      );
      expect(screen.getByRole('button', { name: 'Jul 2 – Aug 1' })).toBeInTheDocument();
    });

    it('opens a modal dialog named by title', async () => {
      render(
        <FilterSheet title="Date range" content={panel}>
          {trigger}
        </FilterSheet>
      );
      clickTrigger();
      await waitFor(() => {
        expect(screen.getByRole('dialog', { name: 'Date range' })).toBeInTheDocument();
      });
      expect(screen.getByText('Last 30 days')).toBeInTheDocument();
    });

    it('is closed until the trigger is clicked', () => {
      render(
        <FilterSheet title="Date range" content={panel}>
          {trigger}
        </FilterSheet>
      );
      expect(screen.queryByText('Last 30 days')).not.toBeInTheDocument();
    });

    it('closes again from the sheet, and reports it', async () => {
      const onOpenChange = vi.fn();
      render(
        <FilterSheet title="Date range" content={panel} onOpenChange={onOpenChange}>
          {trigger}
        </FilterSheet>
      );
      clickTrigger();
      const dialog = await screen.findByRole('dialog', { name: 'Date range' });

      fireEvent.click(within(dialog).getByRole('button', { name: /close/i }));
      await waitFor(() => expect(onOpenChange).toHaveBeenLastCalledWith(false));
    });
  });

  describe('at the breakpoint — the popover presentation', () => {
    it('mounts a popover instead of a sheet', async () => {
      installMatchMedia(true);
      render(
        <FilterSheet title="Date range" content={panel}>
          {trigger}
        </FilterSheet>
      );
      clickTrigger();
      await waitFor(() => {
        expect(screen.getByText('Last 30 days')).toBeInTheDocument();
      });
      // A popover is not a modal dialog — that difference is the whole point.
      expect(screen.queryByRole('dialog', { name: 'Date range' })).not.toBeInTheDocument();
    });

    it('serves the same content in both presentations', async () => {
      installMatchMedia(true);
      render(
        <FilterSheet title="Date range" content={panel} open>
          {trigger}
        </FilterSheet>
      );
      await waitFor(() => expect(screen.getByText('Last 30 days')).toBeInTheDocument());
    });
  });

  // The popover branch resolves to one control, not Base UI's wrapper plus the caller's button.
  describe('popover trigger is one control', () => {
    it('yields a single <button> for a <Button> child at desktop width', () => {
      installMatchMedia(true);
      const { container } = render(
        <FilterSheet title="Date range" content={panel}>
          {trigger}
        </FilterSheet>
      );
      const matches = screen.getAllByRole('button', { name: 'Jul 2 – Aug 1' });
      expect(matches).toHaveLength(1);
      expect(matches[0].tagName).toBe('BUTTON');
      // The tabindex sits on the one control: Base UI sets it on the element it renders.
      expect(container.querySelectorAll('[tabindex]')).toHaveLength(1);
      expect(container.querySelector('[tabindex]')).toBe(matches[0]);
    });

    // The `tagName === 'BUTTON'` filter finds exactly one match, a real `<button>`.
    it('leaves the clickTrigger picker resolving to exactly one control', () => {
      installMatchMedia(true);
      render(
        <FilterSheet title="Date range" content={panel}>
          {trigger}
        </FilterSheet>
      );
      const candidates = screen
        .getAllByRole('button', { name: 'Jul 2 – Aug 1' })
        .filter((el) => el.tagName === 'BUTTON');
      expect(candidates).toHaveLength(1);
      expect(candidates[0]).toBeVisible();
    });
  });

  describe('open state', () => {
    it('is uncontrolled by default and toggles itself', async () => {
      render(
        <FilterSheet title="Date range" content={panel}>
          {trigger}
        </FilterSheet>
      );
      clickTrigger();
      await waitFor(() => expect(screen.getByText('Last 30 days')).toBeInTheDocument());
    });

    it('respects a controlled open prop', async () => {
      render(
        <FilterSheet title="Date range" content={panel} open>
          {trigger}
        </FilterSheet>
      );
      await waitFor(() => expect(screen.getByText('Last 30 days')).toBeInTheDocument());
    });

    it('stays closed when controlled open is false, whatever the trigger does', () => {
      const onOpenChange = vi.fn();
      render(
        <FilterSheet title="Date range" content={panel} open={false} onOpenChange={onOpenChange}>
          {trigger}
        </FilterSheet>
      );
      clickTrigger();
      expect(screen.queryByText('Last 30 days')).not.toBeInTheDocument();
      expect(onOpenChange).toHaveBeenCalledWith(true);
    });

    it('reports changes in the popover presentation too', async () => {
      installMatchMedia(true);
      const onOpenChange = vi.fn();
      render(
        <FilterSheet title="Date range" content={panel} onOpenChange={onOpenChange}>
          {trigger}
        </FilterSheet>
      );
      clickTrigger();
      await waitFor(() => expect(onOpenChange).toHaveBeenCalled());
    });
  });

  it('exports a callable CVA', () => {
    expect(filterSheetPanelVariants()).toContain('w-64');
  });
});
