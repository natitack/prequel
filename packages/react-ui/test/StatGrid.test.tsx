/**
 * Tests for StatGrid.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatGrid, statGridVariants } from '../src/components/StatGrid';
import { itForwardsHostProps } from './conformance';

describe('StatGrid', () => {
  it('is two across on a phone and four at md — one story, capped at four', () => {
    render(<StatGrid data-testid="g">x</StatGrid>);
    const el = screen.getByTestId('g');
    expect(el).toHaveClass('grid');
    expect(el).toHaveClass('grid-cols-2');
    expect(el).toHaveClass('md:grid-cols-4');
    // No intermediate step: the sm:grid-cols-3 spelling this replaces is
    // exactly the divergence the component exists to delete.
    expect(el.className).not.toContain('sm:grid-cols');
  });

  it('carries tabular-nums on the grid so every descendant figure inherits it', () => {
    render(<StatGrid data-testid="g">x</StatGrid>);
    expect(screen.getByTestId('g')).toHaveClass('tabular-nums');
  });

  it('grows its gap at sm', () => {
    render(<StatGrid data-testid="g">x</StatGrid>);
    const el = screen.getByTestId('g');
    expect(el).toHaveClass('gap-3');
    expect(el).toHaveClass('sm:gap-4');
  });

  it('renders a div by default', () => {
    render(<StatGrid data-testid="g">x</StatGrid>);
    expect(screen.getByTestId('g').tagName).toBe('DIV');
  });

  it('as="dl" renders a description list — two of the grids it replaces are dt/dd pairs', () => {
    render(
      <StatGrid as="dl" data-testid="g">
        <div>
          <dt>Distance</dt>
          <dd>28.4 km</dd>
        </div>
      </StatGrid>
    );
    const el = screen.getByTestId('g');
    expect(el.tagName).toBe('DL');
    expect(screen.getByText('Distance').tagName).toBe('DT');
  });

  it('renders its children', () => {
    render(
      <StatGrid>
        <span>Sessions</span>
        <span>Active</span>
      </StatGrid>
    );
    expect(screen.getByText('Sessions')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
  });

  itForwardsHostProps({ render: (props) => <StatGrid {...props}>x</StatGrid> });

  it('exports a callable CVA', () => {
    expect(statGridVariants()).toContain('md:grid-cols-4');
  });
});
