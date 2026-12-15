/**
 * Tests for ToggleGroup component
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ownClasses } from './own-classes';
import {
  ToggleGroup,
  toggleGroupVariants,
  toggleGroupItemVariants,
} from '../src/components/ToggleGroup';

function Range(props: Partial<React.ComponentProps<typeof ToggleGroup>> = {}) {
  return (
    <ToggleGroup aria-label="Range" {...props}>
      <ToggleGroup.Item value="week">Week</ToggleGroup.Item>
      <ToggleGroup.Item value="month">Month</ToggleGroup.Item>
      <ToggleGroup.Item value="year">Year</ToggleGroup.Item>
    </ToggleGroup>
  );
}

const item = (name: string) => screen.getByRole('button', { name });

describe('ToggleGroup', () => {
  it('is a named group of buttons, each saying whether it is pressed', () => {
    render(<Range value={['month']} />);
    expect(screen.getByRole('group', { name: 'Range' })).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(3);
    expect(item('Month')).toHaveAttribute('aria-pressed', 'true');
    expect(item('Week')).toHaveAttribute('aria-pressed', 'false');
    expect(item('Year')).toHaveAttribute('aria-pressed', 'false');
  });

  it('reports the pressed value on click, one at a time', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Range defaultValue={['week']} onValueChange={onValueChange} />);
    await user.click(item('Year'));
    expect(onValueChange.mock.calls.at(-1)?.[0]).toEqual(['year']);
    expect(item('Year')).toHaveAttribute('aria-pressed', 'true');
    expect(item('Week')).toHaveAttribute('aria-pressed', 'false');
  });

  it('reports an empty value when the pressed item is clicked again', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Range defaultValue={['week']} onValueChange={onValueChange} />);
    await user.click(item('Week'));
    expect(onValueChange.mock.calls.at(-1)?.[0]).toEqual([]);
  });

  it('keeps several pressed with `multiple`', async () => {
    const user = userEvent.setup();
    render(<Range multiple defaultValue={['week']} />);
    await user.click(item('Year'));
    expect(item('Week')).toHaveAttribute('aria-pressed', 'true');
    expect(item('Year')).toHaveAttribute('aria-pressed', 'true');
  });

  it('is one Tab stop, on the pressed item, and the arrow keys move within it', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button>before</button>
        <Range value={['month']} />
        <button>after</button>
      </>
    );
    await user.tab();
    expect(item('before')).toHaveFocus();
    await user.tab();
    expect(item('Month')).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(item('Year')).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(item('Week')).toHaveFocus();
    await user.tab();
    expect(item('after')).toHaveFocus();
  });

  it('disables every item when the group is disabled', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Range disabled defaultValue={['week']} onValueChange={onValueChange} />);
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
    await user.click(item('Year'));
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('disables one item alone', () => {
    render(
      <ToggleGroup aria-label="Range">
        <ToggleGroup.Item value="week">Week</ToggleGroup.Item>
        <ToggleGroup.Item value="month" disabled>
          Month
        </ToggleGroup.Item>
      </ToggleGroup>
    );
    expect(item('Month')).toBeDisabled();
    expect(item('Week')).not.toBeDisabled();
  });

  it('passes button attributes through and merges class names', () => {
    render(
      <ToggleGroup aria-label="Range" className="w-full">
        <ToggleGroup.Item
          value="week"
          aria-label="Past week"
          title="Seven days"
          data-testid="range-week"
          className="flex-1"
          size="sm"
        >
          W
        </ToggleGroup.Item>
      </ToggleGroup>
    );
    expect(screen.getByRole('group')).toHaveClass('w-full');
    const week = screen.getByTestId('range-week');
    expect(week).toHaveAccessibleName('Past week');
    expect(week).toHaveAttribute('title', 'Seven days');
    expect(week).toHaveAttribute('type', 'button');
    expect(week).toHaveClass('flex-1', 'px-2.5');
  });

  it('draws the pressed item as a page-surface thumb, with a focus ring on every item', () => {
    const { container } = render(<Range value={['month']} />);
    expect(item('Month')).toHaveClass('bg-surface-page', 'text-neutral-12');
    expect(item('Week')).toHaveClass('text-neutral-11');
    expect(item('Week')).not.toHaveClass('bg-surface-page');
    for (const button of screen.getAllByRole('button')) {
      expect(button).toHaveClass('focus-visible:ring-2', 'focus-visible:ring-primary-8');
    }
    const root = ownClasses(container.firstElementChild as Element).join(' ');
    expect(root).toContain('inline-flex flex-wrap gap-1');
    expect(root).toContain('rounded-control bg-surface-control p-1');
  });

  it('exports its variants', () => {
    expect(toggleGroupVariants()).toContain('bg-surface-control');
    expect(toggleGroupItemVariants({ size: 'sm', pressed: true })).toContain('bg-surface-page');
    expect(toggleGroupItemVariants()).toContain('min-h-11');
  });
});
