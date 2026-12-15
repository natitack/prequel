import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SignIn, resetAuthConfigCache } from '../src/auth-ui/index.js';
import type { AuthConfigDescriptor, SignInClient } from '../src/auth-ui/index.js';

function makeAuth() {
  return {
    signIn: {
      passkey: vi.fn().mockResolvedValue(undefined),
      magicLink: vi.fn().mockResolvedValue({}),
    },
  };
}

const asClient = (a: ReturnType<typeof makeAuth>) => a as unknown as SignInClient;

const ownerOnly: AuthConfigDescriptor = {
  realm: 'notes',
  productName: 'Notes',
  methods: ['passkey', 'magic-link', 'email-otp'],
};

beforeEach(() => {
  vi.clearAllMocks();
  resetAuthConfigCache();
  // Self-fetch of /api/auth/config must fail soft — we always pass `config`.
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no network in tests')));
});
afterEach(() => vi.unstubAllGlobals());

describe('SignIn — owner-restricted', () => {
  it('shows magic-link primary, a passkey option, owner copy, and no registration toggle', () => {
    render(<SignIn auth={asClient(makeAuth())} config={ownerOnly} />);
    expect(screen.getByRole('button', { name: /email me a sign-in link/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /use a passkey/i })).toBeInTheDocument();
    expect(screen.getByText(/only its owner can sign in/i)).toBeInTheDocument();
    expect(screen.queryByText(/create an account/i)).not.toBeInTheDocument();
  });

  it('sends a magic link and shows the check-your-email state', async () => {
    const auth = makeAuth();
    render(<SignIn auth={asClient(auth)} config={ownerOnly} callbackURL="/next" />);
    fireEvent.change(screen.getByPlaceholderText(/you@example.com/i), {
      target: { value: 'owner@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /email me a sign-in link/i }));
    await waitFor(() =>
      expect(auth.signIn.magicLink).toHaveBeenCalledWith({
        email: 'owner@example.com',
        callbackURL: '/next',
      })
    );
    expect(await screen.findByText(/check your email/i)).toBeInTheDocument();
  });

  it('shows a generic owner-guard error when the send is rejected', async () => {
    const auth = makeAuth();
    auth.signIn.magicLink.mockResolvedValueOnce({ error: { code: 'FORBIDDEN' } });
    render(<SignIn auth={asClient(auth)} config={ownerOnly} />);
    fireEvent.change(screen.getByPlaceholderText(/you@example.com/i), {
      target: { value: 'intruder@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /email me a sign-in link/i }));
    expect(
      await screen.findByText(/sign-in is not available for this address/i)
    ).toBeInTheDocument();
  });
});

describe('SignIn — passkey', () => {
  it('signs in with a passkey when the passkey button is clicked', async () => {
    const auth = makeAuth();
    const onSignedIn = vi.fn();
    render(<SignIn auth={asClient(auth)} config={ownerOnly} onSignedIn={onSignedIn} />);
    fireEvent.click(screen.getByRole('button', { name: /use a passkey/i }));
    await waitFor(() => expect(auth.signIn.passkey).toHaveBeenCalled());
    await waitFor(() => expect(onSignedIn).toHaveBeenCalled());
  });

  it('surfaces a passkey failure', async () => {
    const auth = makeAuth();
    auth.signIn.passkey.mockResolvedValueOnce({ error: { message: 'no' } });
    render(<SignIn auth={asClient(auth)} config={ownerOnly} />);
    fireEvent.click(screen.getByRole('button', { name: /use a passkey/i }));
    expect(await screen.findByText(/passkey sign-in failed/i)).toBeInTheDocument();
  });
});

describe('SignIn — no product signs up openly', () => {
  it('offers no account creation, whatever the descriptor carries', () => {
    // The gateway still sends the wire-only `allowRegistration` field; a
    // descriptor claiming `true` must not bring a registration path back.
    const legacy = { ...ownerOnly, allowRegistration: true, ownerRestricted: false };
    render(<SignIn auth={asClient(makeAuth())} config={legacy} />);
    expect(screen.queryByText(/create an account/i)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/your name/i)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
  });

  it('shows invitation copy for an invite-only descriptor', () => {
    render(
      <SignIn auth={asClient(makeAuth())} config={{ ...ownerOnly, signInMode: 'invite-only' }} />
    );
    expect(screen.getByText(/notes is invitation-only/i)).toBeInTheDocument();
  });
});

describe('SignIn — external error', () => {
  it('renders an externally-provided error over the internal one', () => {
    render(
      <SignIn auth={asClient(makeAuth())} config={ownerOnly} error="Something broke upstream" />
    );
    expect(screen.getByText('Something broke upstream')).toBeInTheDocument();
  });
});

describe('SignIn — edge cases', () => {
  it('fires onMagicLinkSent with the trimmed email after a send', async () => {
    const auth = makeAuth();
    const onMagicLinkSent = vi.fn();
    render(<SignIn auth={asClient(auth)} config={ownerOnly} onMagicLinkSent={onMagicLinkSent} />);
    fireEvent.change(screen.getByPlaceholderText(/you@example.com/i), {
      target: { value: '  owner@example.com  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /email me a sign-in link/i }));
    await waitFor(() => expect(onMagicLinkSent).toHaveBeenCalledWith('owner@example.com'));
  });

  it('ignores a submit with a blank email (no magic link sent)', () => {
    const auth = makeAuth();
    render(<SignIn auth={asClient(auth)} config={ownerOnly} />);
    fireEvent.change(screen.getByPlaceholderText(/you@example.com/i), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /email me a sign-in link/i }));
    expect(auth.signIn.magicLink).not.toHaveBeenCalled();
  });

  it('maps a cancelled passkey ceremony to a friendly message', async () => {
    const auth = makeAuth();
    auth.signIn.passkey.mockRejectedValueOnce(
      Object.assign(new Error('user cancelled'), { name: 'NotAllowedError' })
    );
    render(<SignIn auth={asClient(auth)} config={ownerOnly} />);
    fireEvent.click(screen.getByRole('button', { name: /use a passkey/i }));
    expect(await screen.findByText(/passkey prompt was cancelled/i)).toBeInTheDocument();
  });

  it('maps a thrown passkey error to a generic failure message', async () => {
    const auth = makeAuth();
    auth.signIn.passkey.mockRejectedValueOnce(new Error('boom'));
    render(<SignIn auth={asClient(auth)} config={ownerOnly} />);
    fireEvent.click(screen.getByRole('button', { name: /use a passkey/i }));
    expect(await screen.findByText(/passkey sign-in failed/i)).toBeInTheDocument();
  });

  it('omits the passkey option when the descriptor lists no passkey method', () => {
    render(
      <SignIn auth={asClient(makeAuth())} config={{ ...ownerOnly, methods: ['magic-link'] }} />
    );
    expect(screen.queryByRole('button', { name: /use a passkey/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /email me a sign-in link/i })).toBeInTheDocument();
  });

  it('shows a spinner while self-fetching the descriptor (no config prop)', () => {
    // A never-resolving fetch keeps the hook in its loading state → spinner, no form.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => undefined))
    );
    render(<SignIn auth={asClient(makeAuth())} />);
    expect(screen.queryByPlaceholderText(/you@example.com/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /email me a sign-in link/i })
    ).not.toBeInTheDocument();
  });

  it('self-configures from a fetched descriptor when no config prop is given', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ ...ownerOnly, signInMode: 'invite-only' }),
      })
    );
    render(<SignIn auth={asClient(makeAuth())} />);
    // The fallback is allow-list copy, so invitation copy proves the fetch was read.
    expect(await screen.findByText(/is invitation-only/i)).toBeInTheDocument();
  });
});
