/**
 * Tests for Skeleton, the loading placeholder.
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { Skeleton, skeletonVariants } from '../src/components/Skeleton';
import { itForwardsHostProps } from './conformance';

describe('Skeleton', () => {
  it('renders a pulsing block at the control tier by default', () => {
    const { container } = render(<Skeleton />);
    const el = container.firstElementChild;
    expect(el).toBeInTheDocument();
    expect(el).toHaveClass('animate-pulse', 'bg-neutral-4', 'rounded-control');
  });

  // A stock `rounded-md` fails `tokens:check`, so the variant makes the right tier the default.
  it.each([
    ['control', 'rounded-control'],
    ['surface', 'rounded-surface'],
    ['full', 'rounded-full'],
  ] as const)('maps radius=%s to %s', (radius, expected) => {
    const { container } = render(<Skeleton radius={radius} />);
    expect(container.firstElementChild).toHaveClass(expected);
  });

  // Decoration, hidden from assistive tech. The loading state belongs on the region.
  it('is hidden from the accessibility tree', () => {
    const { container } = render(<Skeleton />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  // `cn()` merges classes, so an override wins rather than leaving two radius classes.
  it('lets a caller override the radius through className', () => {
    const { container } = render(<Skeleton radius="control" className="rounded-full" />);
    const el = container.firstElementChild;
    expect(el).toHaveClass('rounded-full');
    expect(el).not.toHaveClass('rounded-control');
  });

  itForwardsHostProps({ render: (props) => <Skeleton {...props} /> });

  it('exports a composable CVA function', () => {
    expect(skeletonVariants()).toContain('animate-pulse');
    expect(skeletonVariants({ radius: 'surface' })).toContain('rounded-surface');
  });
});
