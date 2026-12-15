import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AccountPanel, type SignOutClient } from '../src/auth-ui/index.js';

const signOut = () => screen.getByRole('button', { name: /sign out/i });

describe('AccountPanel', () => {
  it('says who is signed in, beside the way out', async () => {
    const auth: SignOutClient = { signOut: vi.fn().mockResolvedValue({}) };
    const onSignedOut = vi.fn();
    const { container } = render(
      <AccountPanel
        auth={auth}
        email="owner@example.com"
        onSignedOut={onSignedOut}
        className="mt-2"
      />
    );

    expect(screen.getByText(/signed in as/i)).toHaveTextContent('Signed in as owner@example.com');
    // A long address breaks rather than pushing the panel past a phone's width.
    expect(screen.getByText('owner@example.com')).toHaveClass('break-all');
    // A settings panel, with no heading: the layout's names the section.
    expect(container.firstElementChild).toHaveClass('bg-surface-chrome', 'mt-2');
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();

    fireEvent.click(signOut());
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(onSignedOut).toHaveBeenCalledTimes(1));
  });

  it.each([
    ['no email', undefined],
    ['a null email', null],
    ['an empty email', ''],
  ])('offers the way out alone with %s', (_name, email) => {
    render(<AccountPanel auth={{ signOut: vi.fn() }} email={email} />);
    expect(screen.queryByText(/signed in as/i)).not.toBeInTheDocument();
    expect(signOut()).toBeInTheDocument();
  });
});
