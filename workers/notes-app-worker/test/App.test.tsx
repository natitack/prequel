import type { ReactNode } from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from '../src/App';
// The auth-client mock lives in setup-react.ts because the client is created at
// module scope — it must be mocked before App imports it.
import { mockFetch, mockUseSession } from './setup-react';

function renderApp() {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(<App />, { wrapper: Wrapper });
}

describe('Notes App shell', () => {
  beforeEach(() => mockFetch.mockReset());

  it('shows a loading spinner while the session resolves', () => {
    mockUseSession.mockReturnValue({ data: null, isPending: true, error: null });
    renderApp();
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('shows the LoginForm when signed out, with no sign-out control', () => {
    mockUseSession.mockReturnValue({ data: null, isPending: false, error: null });
    renderApp();
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sign out/i })).not.toBeInTheDocument();
  });

  it('shows the app and a sign-out control when signed in', () => {
    mockUseSession.mockReturnValue({
      data: { user: { id: 'u1', email: 'owner@example.com' } },
      isPending: false,
      error: null,
    });
    renderApp();
    expect(screen.getByRole('button', { name: /sign out/i })).toBeInTheDocument();
  });
});
