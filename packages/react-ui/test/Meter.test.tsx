import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Meter } from '../src/components/Meter';

describe('Meter', () => {
  it('is a named meter carrying its value and range', () => {
    render(<Meter label="Context used" value={40} />);
    const meter = screen.getByRole('meter', { name: 'Context used' });
    expect(meter).toHaveAttribute('aria-valuenow', '40');
    expect(meter).toHaveAttribute('aria-valuemin', '0');
    expect(meter).toHaveAttribute('aria-valuemax', '100');
  });

  it('follows min and max', () => {
    render(<Meter label="Credits" value={120} min={0} max={500} />);
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuemax', '500');
  });

  it('shows and reads valueText in place of the number', () => {
    render(
      <Meter label="Credits" value={12} max={500} valueText="12 of 500 left — low" tone="warning" />
    );
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuetext', '12 of 500 left — low');
    expect(screen.getByText('12 of 500 left — low')).toHaveClass('tabular-nums');
  });

  it('shows the formatted value when there are no words', () => {
    render(<Meter label="Context used" value={0.4} max={1} format={{ style: 'percent' }} />);
    expect(screen.getByText('40%')).toBeInTheDocument();
  });

  it('keeps a hidden label as the accessible name', () => {
    render(<Meter label="Context used" hideLabel value={40} />);
    expect(screen.getByRole('meter', { name: 'Context used' })).toBeInTheDocument();
    expect(screen.getByText('Context used')).toHaveClass('sr-only');
  });

  it.each([
    ['neutral', 'bg-primary-9'],
    ['warning', 'bg-warning-9'],
    ['destructive', 'bg-destructive-9'],
  ] as const)('paints the %s tone on the fill only', (tone, fill) => {
    const { container } = render(<Meter label="Credits" value={10} tone={tone} />);
    expect(container.querySelector(`.${fill}`)).not.toBeNull();
    expect(screen.getByText('Credits')).toHaveClass('text-neutral-12');
  });

  it('sizes the fill to the value', () => {
    const { container } = render(<Meter label="Credits" value={25} />);
    expect(container.querySelector('.bg-primary-9')).toHaveStyle({ width: '25%' });
  });
});

describe('Meter hideText', () => {
  it('keeps the label and value for screen readers only', () => {
    render(<Meter label="Context used" value={84} valueText="84% used" hideText />);
    const meter = screen.getByRole('meter', { name: 'Context used' });
    expect(meter).toHaveAttribute('aria-valuetext', '84% used');
    expect(screen.getByText('84% used').parentElement).toHaveClass('sr-only');
  });
});
