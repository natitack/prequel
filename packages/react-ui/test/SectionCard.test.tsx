import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SectionCard } from '../src/components/SectionCard';

describe('SectionCard', () => {
  it('titles its content with an h2 by default', () => {
    render(<SectionCard title="Pace">Body</SectionCard>);
    expect(screen.getByRole('heading', { level: 2, name: 'Pace' })).toBeInTheDocument();
    expect(screen.getByText('Body')).toBeInTheDocument();
  });

  it('follows headingLevel', () => {
    render(
      <SectionCard title="Pace" headingLevel={4}>
        Body
      </SectionCard>
    );
    expect(screen.getByRole('heading', { level: 4, name: 'Pace' })).toBeInTheDocument();
  });

  it('renders the description and the action', () => {
    render(
      <SectionCard
        title="Errors"
        description="Last 24 hours."
        action={<button type="button">Refresh</button>}
      >
        Body
      </SectionCard>
    );
    expect(screen.getByText('Last 24 hours.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  });

  it('merges className onto the card', () => {
    const { container } = render(
      <SectionCard title="Pace" className="col-span-2">
        Body
      </SectionCard>
    );
    expect(container.firstElementChild).toHaveClass('col-span-2', 'rounded-surface');
  });
});
