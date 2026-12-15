import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HistoryStrip } from '../src/components/HistoryStrip';

const CELLS = [
  { key: 'd1', label: 'Oct 25 · 100%', tone: 'ok' as const },
  { key: 'd2', label: 'Oct 26 · not probed', tone: null },
  { key: 'd3', label: 'Oct 27 · 97.1%', tone: 'bad' as const },
];

describe('HistoryStrip', () => {
  it('is one image named by its summary', () => {
    render(<HistoryStrip cells={CELLS} label="3 days, 1 with downtime" />);
    expect(screen.getByRole('img', { name: '3 days, 1 with downtime' })).toBeInTheDocument();
  });

  it('draws a cell per entry, oldest first, each titled', () => {
    render(<HistoryStrip cells={CELLS} label="x" />);
    const cells = [...screen.getByRole('img').children];
    expect(cells.map((cell) => cell.getAttribute('title'))).toEqual(CELLS.map((c) => c.label));
  });

  it('draws an unmeasured cell hollow, never as a quiet ok', () => {
    render(<HistoryStrip cells={CELLS} label="x" />);
    const [ok, none, bad] = [...screen.getByRole('img').children];
    expect(ok).toHaveClass('bg-neutral-6');
    expect(none).toHaveAttribute('data-tone', 'none');
    expect(none).not.toHaveClass('bg-neutral-6');
    expect(bad).toHaveClass('bg-destructive-9');
  });
});
