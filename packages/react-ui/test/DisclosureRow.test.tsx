import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DisclosureRow } from '../src';

describe('DisclosureRow', () => {
  it('is a named section of one line, whose contents wait to be asked for', async () => {
    const user = userEvent.setup();
    render(
      <DisclosureRow title="Usage" summary="34% context">
        <p>The figures</p>
      </DisclosureRow>
    );
    expect(screen.getByRole('region', { name: 'Usage' })).toBeTruthy();
    const toggle = screen.getByRole('button', { name: /^Usage/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle.textContent).toContain('34% context');
    expect(screen.getByRole('heading', { level: 3 })).toBeTruthy();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByText('The figures')).toBeTruthy();
  });

  it('opens at once when told to, and takes the heading level it is given', () => {
    render(
      <DisclosureRow title="Tools" defaultOpen heading="h4">
        <p>The tools</p>
      </DisclosureRow>
    );
    expect(screen.getByText('The tools')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 4 })).toBeTruthy();
  });

  it('says a summary that needs attention in its tone', () => {
    render(
      <DisclosureRow title="Usage" summary="85% context" tone="warning">
        <p>The figures</p>
      </DisclosureRow>
    );
    expect(screen.getByText('85% context').className).toContain('text-warning-11');
  });
});
