import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InfoTip } from '../src/components/InfoTip';
import { SectionCard } from '../src/components/SectionCard';

describe('InfoTip', () => {
  it('is a named button that opens its content', async () => {
    render(<InfoTip label="About queue wait">Longest wait per bucket.</InfoTip>);
    const trigger = screen.getByRole('button', { name: 'About queue wait' });
    expect(screen.queryByText('Longest wait per bucket.')).not.toBeInTheDocument();
    await userEvent.click(trigger);
    expect(await screen.findByText('Longest wait per bucket.')).toBeInTheDocument();
  });

  it('keeps the 44px floor below md', () => {
    render(<InfoTip label="About">x</InfoTip>);
    expect(screen.getByRole('button', { name: 'About' })).toHaveClass('min-h-11', 'min-w-11');
  });
});

describe('SectionCard info', () => {
  it('puts the caveat behind an ⓘ named for the section', async () => {
    render(
      <SectionCard title="Queue wait" info="Fifteen-minute buckets.">
        Body
      </SectionCard>
    );
    expect(screen.queryByText('Fifteen-minute buckets.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'About Queue wait' }));
    expect(await screen.findByText('Fifteen-minute buckets.')).toBeInTheDocument();
  });

  it('draws no ⓘ without info', () => {
    render(<SectionCard title="Queue wait">Body</SectionCard>);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
