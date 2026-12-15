import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PageHeader } from '../src/components/PageHeader';

describe('PageHeader', () => {
  it('is the page’s h1 with its summary and actions', () => {
    render(
      <PageHeader
        title="CI"
        summary="Is CI keeping up?"
        actions={<button type="button">Range</button>}
      />
    );
    expect(screen.getByRole('heading', { level: 1, name: 'CI' })).toBeInTheDocument();
    expect(screen.getByText('Is CI keeping up?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Range' })).toBeInTheDocument();
  });

  it('takes title classes, e.g. mono for an identifier', () => {
    render(<PageHeader title="api-gateway-worker" titleClassName="font-mono" />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass('font-mono');
  });
});
