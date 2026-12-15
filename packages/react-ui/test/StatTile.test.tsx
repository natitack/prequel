/**
 * Tests for StatTile.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatTile } from '../src/components/StatTile';

describe('StatTile', () => {
  it('renders the label, the figure and its context', () => {
    render(<StatTile label="Fastest pace" value="4:52 /km" sub="2026-07-01" />);
    expect(screen.getByText('Fastest pace')).toBeInTheDocument();
    expect(screen.getByText('4:52 /km')).toHaveClass('tabular-nums');
    expect(screen.getByText('2026-07-01')).toBeInTheDocument();
  });

  it('shows the caller’s em dash for an unmeasured figure, and no empty context line', () => {
    const { container } = render(<StatTile label="Longest run" value="—" sub="" />);
    expect(screen.getByText('—')).toBeInTheDocument();
    // Label and figure only.
    expect(container.querySelectorAll('.tabular-nums')).toHaveLength(1);
  });

  it('draws a child under the figure', () => {
    render(
      <StatTile label="Lanes busy" value="3 of 6">
        <svg role="img" aria-label="trend" />
      </StatTile>
    );
    expect(screen.getByRole('img', { name: 'trend' })).toBeInTheDocument();
  });
});
