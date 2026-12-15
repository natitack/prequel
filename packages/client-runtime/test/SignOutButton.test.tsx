import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SignOutButton, type SignOutClient } from '../src/auth-ui/index.js';
import type { AppAuthClient } from '../src/auth/index.js';

/** Compile-time: the real client is a `SignOutClient`, so apps pass `authClient` with no cast. */
type Assignable<T extends SignOutClient> = T;
export type RealClientFits = Assignable<AppAuthClient>;

const button = () => screen.getByRole('button', { name: /sign out/i });

describe('SignOutButton', () => {
  it('signs out through the client and reports it once the session has ended', async () => {
    let finish: (value: { error?: unknown }) => void = () => {};
    const auth: SignOutClient = {
      signOut: vi.fn(() => new Promise<{ error?: unknown }>((resolve) => (finish = resolve))),
    };
    const onSignedOut = vi.fn();
    render(<SignOutButton auth={auth} onSignedOut={onSignedOut} size="sm" className="mt-2" />);

    expect(button()).toHaveClass('mt-2');
    fireEvent.click(button());
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    // Busy while the call is in flight, so a second tap cannot start another.
    await waitFor(() => expect(button()).toBeDisabled());
    expect(onSignedOut).not.toHaveBeenCalled();

    finish({});
    await waitFor(() => expect(onSignedOut).toHaveBeenCalledTimes(1));
    expect(button()).toBeEnabled();
  });

  it('works with no callback', async () => {
    const auth: SignOutClient = { signOut: vi.fn().mockResolvedValue(undefined) };
    render(<SignOutButton auth={auth} />);
    fireEvent.click(button());
    await waitFor(() => expect(button()).toBeEnabled());
    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['answers with an error', () => Promise.resolve({ error: { message: 'no' } })],
    ['throws', () => Promise.reject(new Error('offline'))],
  ])('stays usable and reports nothing when the call %s', async (_name, signOut) => {
    const onSignedOut = vi.fn();
    render(<SignOutButton auth={{ signOut: vi.fn(signOut) }} onSignedOut={onSignedOut} />);
    fireEvent.click(button());
    await waitFor(() => expect(button()).toBeEnabled());
    expect(onSignedOut).not.toHaveBeenCalled();
  });
});
