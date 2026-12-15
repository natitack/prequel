import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ToneBadge, type StatusTone } from '../src/components/ToneBadge';

describe('ToneBadge', () => {
  it('renders the word verbatim', () => {
    render(<ToneBadge tone="warn">starting or finishing</ToneBadge>);
    expect(screen.getByText('starting or finishing')).toBeInTheDocument();
  });

  it.each<[StatusTone, string]>([
    ['warn', 'bg-warning-9'],
    ['bad', 'bg-destructive-9'],
    ['active', 'bg-info-9'],
  ])('gives %s a dot, so colour is not the only signal', (tone, dot) => {
    const { container } = render(<ToneBadge tone={tone}>word</ToneBadge>);
    expect(container.querySelector(`.${dot}`)).not.toBeNull();
  });

  it('keeps ok quiet and draws unknown as an outline', () => {
    const { container: ok } = render(<ToneBadge tone="ok">healthy</ToneBadge>);
    expect(ok.firstElementChild?.className).not.toMatch(/warning|destructive|info/);
    const { container: unknown } = render(<ToneBadge tone="unknown">not read</ToneBadge>);
    expect(unknown.firstElementChild).toHaveClass('bg-transparent');
  });
});
