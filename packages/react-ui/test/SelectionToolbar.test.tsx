import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SelectionToolbar } from '../src/components/SelectionToolbar';

const noop = () => {};

describe('SelectionToolbar', () => {
  it('counts one thing in the singular and several in the plural', () => {
    const { rerender } = render(<SelectionToolbar count={1} onCancel={noop} />);
    expect(screen.getByText('1 item selected')).toBeInTheDocument();

    rerender(<SelectionToolbar count={3} onCancel={noop} />);
    expect(screen.getByText('3 items selected')).toBeInTheDocument();
  });

  it('takes both words from `noun`', () => {
    const { rerender } = render(
      <SelectionToolbar count={1} noun={['exercise', 'exercises']} onCancel={noop} />
    );
    expect(screen.getByText('1 exercise selected')).toBeInTheDocument();

    rerender(<SelectionToolbar count={2} noun={['exercise', 'exercises']} onCancel={noop} />);
    expect(screen.getByText('2 exercises selected')).toBeInTheDocument();
  });

  it('announces the count POLITELY, never assertively', () => {
    render(<SelectionToolbar count={2} onCancel={noop} />);

    const count = screen.getByText('2 items selected');
    // Entering selection is worth announcing; it is not worth interrupting
    // whatever is already being read.
    expect(count).toHaveAttribute('aria-live', 'polite');
    expect(count.getAttribute('aria-live')).not.toBe('assertive');
  });

  it('names the region, and the name is overridable', () => {
    const { rerender } = render(<SelectionToolbar count={2} onCancel={noop} />);
    expect(screen.getByRole('group', { name: 'Selection' })).toBeInTheDocument();

    rerender(<SelectionToolbar count={2} label="Selected conversations" onCancel={noop} />);
    expect(screen.getByRole('group', { name: 'Selected conversations' })).toBeInTheDocument();
  });

  it('replaces the count entirely with `status`', () => {
    render(<SelectionToolbar count={4} status="Reordering" onCancel={noop} />);

    expect(screen.getByText('Reordering')).toHaveAttribute('aria-live', 'polite');
    expect(screen.queryByText('4 items selected')).not.toBeInTheDocument();
  });

  it('renders the hint beside the count', () => {
    render(<SelectionToolbar count={1} hint="Tap another to group them" onCancel={noop} />);
    expect(screen.getByText('Tap another to group them')).toBeInTheDocument();
  });

  it('renders NOTHING for an empty selection with no status', () => {
    // An empty set means "not in selection mode" — the view holds that rule as
    // well as the reducer behind it, so a caller cannot leave an empty bar up.
    const { container } = render(<SelectionToolbar count={0} onCancel={noop} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('still renders for an empty selection that has a status', () => {
    render(<SelectionToolbar count={0} status="Reordering" onCancel={noop} />);
    expect(screen.getByRole('group', { name: 'Selection' })).toBeInTheDocument();
  });

  it('cancels from a control named "Cancel selection"', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(<SelectionToolbar count={2} onCancel={onCancel} />);

    await user.click(screen.getByRole('button', { name: 'Cancel selection' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('takes a different cancel label', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(<SelectionToolbar count={2} cancelLabel="Finish reordering" onCancel={onCancel} />);

    await user.click(screen.getByRole('button', { name: 'Finish reordering' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Cancel selection' })).not.toBeInTheDocument();
  });

  it('puts cancel FIRST in the row and keeps the 44px floor on it', () => {
    render(
      <SelectionToolbar count={2} onCancel={noop} actions={<button type="button">Group</button>} />
    );

    const cancel = screen.getByRole('button', { name: 'Cancel selection' });
    // Where a thumb expects the way out of a mode, and never under WCAG 2.5.5's
    // 44px target.
    expect(cancel.parentElement?.firstElementChild).toBe(cancel);
    expect(cancel.className).toMatch(/min-h-11/);
    expect(cancel.className).toMatch(/min-w-11/);
  });

  it('renders the actions in order, in a row that wraps', () => {
    const { container } = render(
      <SelectionToolbar
        count={6}
        onCancel={noop}
        actions={
          <>
            <button type="button">Group</button>
            <button type="button">Routine</button>
            <button type="button">Remove</button>
          </>
        }
      />
    );

    const row = container.querySelector('[data-selection-actions]');
    expect(row).not.toBeNull();
    // Wrapping rather than overflowing is the whole reason the row is its own
    // element: six actions at phone width must stack, not scroll the page.
    expect(row?.className).toContain('flex-wrap');
    expect([...(row?.children ?? [])].map((child) => child.textContent)).toEqual([
      'Group',
      'Routine',
      'Remove',
    ]);
  });

  it('is one row that wraps: the status grows, and the actions sit at its end', () => {
    const { container } = render(
      <SelectionToolbar
        count={2}
        hint="Tap to add or remove"
        onCancel={noop}
        actions={<button type="button">Group</button>}
      />
    );

    const surface = container.firstElementChild!;
    expect(surface).toHaveClass('flex', 'flex-wrap', 'items-center');
    expect(surface).not.toHaveClass('flex-col');
    const status = surface.querySelector('[data-selection-status]')!;
    const actions = surface.querySelector('[data-selection-actions]')!;
    expect([...surface.children]).toEqual([status, actions]);
    // A content basis: the status takes the line's slack only when the actions fit beside it.
    expect(status).toHaveClass('min-w-0', 'grow');
    expect(status).not.toHaveClass('flex-1', 'basis-0');
    expect(actions).toHaveClass('ms-auto', 'justify-end');
  });

  it('draws no actions row when there are no actions', () => {
    const { container } = render(<SelectionToolbar count={2} onCancel={noop} />);
    expect(container.querySelector('[data-selection-actions]')).toBeNull();
  });

  it('lets the hint wrap rather than drawing it over the count', () => {
    const { container } = render(
      <SelectionToolbar count={2} hint="Tap another to group them" onCancel={noop} />
    );

    const row = container.querySelector('[data-selection-status]');
    // A content basis, not a zero one, is what sends a hint that will not fit to its own line.
    expect(row?.className).toContain('flex-wrap');
    const count = row?.querySelector('[aria-live]');
    expect(count?.className).toContain('grow');
    expect(count?.className).not.toContain('flex-1');
    expect(count?.className).not.toContain('min-w-0');
  });

  it('merges className onto the surface', () => {
    const { container } = render(<SelectionToolbar count={2} className="mb-3" onCancel={noop} />);
    expect(container.firstElementChild).toHaveClass('mb-3', 'rounded-surface');
  });
});
