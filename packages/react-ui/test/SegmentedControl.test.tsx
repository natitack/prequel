/**
 * Tests for SegmentedControl — the shared single-select segmented button group.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Sun } from 'lucide-react';
import {
  SegmentedControl,
  segmentedControlVariants,
  segmentedItemVariants,
  type SegmentedOption,
} from '../src/components/SegmentedControl';

type Preset = '7d' | '30d' | '90d';
const OPTIONS: SegmentedOption<Preset>[] = [
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
  { value: '90d', label: '90d' },
];

describe('SegmentedControl', () => {
  it('renders a labelled group with one button per option', () => {
    render(
      <SegmentedControl ariaLabel="Range" options={OPTIONS} value="30d" onChange={() => {}} />
    );
    expect(screen.getByRole('group', { name: 'Range' })).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  it('marks the selected option with aria-pressed and active styling', () => {
    render(
      <SegmentedControl ariaLabel="Range" options={OPTIONS} value="30d" onChange={() => {}} />
    );
    const active = screen.getByRole('button', { name: '30d' });
    expect(active).toHaveAttribute('aria-pressed', 'true');
    expect(active).toHaveClass('bg-surface-page');
    const inactive = screen.getByRole('button', { name: '7d' });
    expect(inactive).toHaveAttribute('aria-pressed', 'false');
    expect(inactive).toHaveClass('text-neutral-11');
    // The active segment separates tonally, not by shadow.
    expect(active.className).not.toMatch(/\bshadow-/);
  });

  // These buttons shipped with no focus ring; every other primitive asserts one.
  it('shows a focus ring on every segment', () => {
    render(
      <SegmentedControl ariaLabel="Range" options={OPTIONS} value="30d" onChange={() => {}} />
    );
    for (const button of screen.getAllByRole('button')) {
      expect(button).toHaveClass('focus-visible:ring-2', 'focus-visible:ring-primary-8');
      // `ring-inset` keeps it from being clipped by the track's own rounding.
      expect(button).toHaveClass('focus-visible:ring-inset');
    }
  });

  it('calls onChange with the option value when clicked', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <SegmentedControl ariaLabel="Range" options={OPTIONS} value="30d" onChange={onChange} />
    );
    await user.click(screen.getByRole('button', { name: '90d' }));
    expect(onChange).toHaveBeenCalledWith('90d');
  });

  it('disables every button and blocks clicks when disabled', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <SegmentedControl
        ariaLabel="Range"
        options={OPTIONS}
        value="7d"
        onChange={onChange}
        disabled
      />
    );
    for (const button of screen.getAllByRole('button')) {
      expect(button).toBeDisabled();
    }
    await user.click(screen.getByRole('button', { name: '90d' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('applies the sm size padding when size="sm"', () => {
    render(
      <SegmentedControl
        ariaLabel="Range"
        options={OPTIONS}
        value="7d"
        onChange={() => {}}
        size="sm"
      />
    );
    expect(screen.getByRole('button', { name: '7d' })).toHaveClass('px-2.5');
  });

  it('defaults to md size padding', () => {
    render(<SegmentedControl ariaLabel="Range" options={OPTIONS} value="7d" onChange={() => {}} />);
    expect(screen.getByRole('button', { name: '7d' })).toHaveClass('px-3');
  });

  // The touch floor, at both sizes. happy-dom has no layout engine, so the 44px was measured in a
  // real browser (`pnpm --filter @lab/ui run audit`); here the `min-h` pair is only pinned.
  it.each([
    ['sm', 'md:min-h-7'],
    ['md', 'md:min-h-8'],
  ] as const)('keeps a 44px touch floor below md at size=%s', (size, desktop) => {
    render(
      <SegmentedControl
        ariaLabel="Range"
        options={OPTIONS}
        value="7d"
        onChange={() => {}}
        size={size}
      />
    );
    const segment = screen.getByRole('button', { name: '7d' });
    expect(segment).toHaveClass('min-h-11');
    // The `md:` half keeps the desktop height unchanged, so the mobile fix resizes no consumer.
    expect(segment).toHaveClass(desktop);
  });

  it('renders an icon and honors an explicit ariaLabel', () => {
    const opts: SegmentedOption<'light'>[] = [
      { value: 'light', label: 'Light', icon: Sun, ariaLabel: 'Light mode' },
    ];
    const { container } = render(
      <SegmentedControl ariaLabel="Mode" options={opts} value="light" onChange={() => {}} />
    );
    expect(container.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Light mode' })).toBeInTheDocument();
  });

  it('merges a custom className onto the track', () => {
    render(
      <SegmentedControl
        ariaLabel="Range"
        options={OPTIONS}
        value="7d"
        onChange={() => {}}
        className="w-full"
      />
    );
    expect(screen.getByRole('group', { name: 'Range' })).toHaveClass('w-full');
  });

  it('stretches the track and equalises segments under fullWidth', () => {
    render(
      <SegmentedControl
        ariaLabel="Density"
        options={OPTIONS}
        value="7d"
        onChange={() => {}}
        fullWidth
      />
    );
    expect(screen.getByRole('group', { name: 'Density' })).toHaveClass('w-full');
    for (const button of screen.getAllByRole('button')) {
      expect(button).toHaveClass('flex-1');
    }
  });

  it('leaves sizing intrinsic by default, so existing consumers do not move', () => {
    render(<SegmentedControl ariaLabel="Range" options={OPTIONS} value="7d" onChange={() => {}} />);
    expect(screen.getByRole('group', { name: 'Range' })).not.toHaveClass('w-full');
    expect(screen.getAllByRole('button')[0]).not.toHaveClass('flex-1');
  });

  it('passes a per-option title through as a native tooltip', () => {
    const opts: SegmentedOption<'compact'>[] = [
      { value: 'compact', label: 'Compact', title: 'Tighter spacing' },
    ];
    render(
      <SegmentedControl ariaLabel="Density" options={opts} value="compact" onChange={() => {}} />
    );
    expect(screen.getByRole('button', { name: 'Compact' })).toHaveAttribute(
      'title',
      'Tighter spacing'
    );
  });

  it('passes a per-option testId through as data-testid', () => {
    const opts: SegmentedOption<'compact'>[] = [
      { value: 'compact', label: 'Compact', testId: 'density-option-compact' },
    ];
    render(
      <SegmentedControl ariaLabel="Density" options={opts} value="compact" onChange={() => {}} />
    );
    expect(screen.getByTestId('density-option-compact')).toBeInTheDocument();
  });

  it('omits data-testid entirely when no testId is given', () => {
    render(<SegmentedControl ariaLabel="Range" options={OPTIONS} value="7d" onChange={() => {}} />);
    expect(screen.getAllByRole('button')[0]).not.toHaveAttribute('data-testid');
  });

  it('exports composable CVA functions', () => {
    expect(segmentedControlVariants()).toContain('bg-surface-control');
    expect(segmentedItemVariants({ size: 'sm', active: true })).toContain('bg-surface-page');
    expect(segmentedItemVariants({ size: 'md', active: false })).toContain('text-neutral-11');
  });
});
