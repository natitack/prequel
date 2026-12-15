/**
 * The route tree here is the one each product SPA builds: a root with the auth
 * context, `/login` outside the shell, and an `_app` layout guarding everything
 * else.
 */
import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  Outlet,
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import {
  SessionGate,
  createAuthGuards,
  createSettingsLink,
  pendingAuthContext,
  settledAuthContext,
  type AuthRouterContext,
} from '../src/router/index.js';

const YouLink = createSettingsLink('/you');

function makeRouter(path: string, guards = createAuthGuards()) {
  const rootRoute = createRootRouteWithContext<AuthRouterContext>()({ component: Outlet });
  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/login',
    component: () => <h1>Sign in</h1>,
    beforeLoad: guards.redirectSignedIn,
  });
  const appRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_app',
    component: Outlet,
    beforeLoad: guards.requireSession,
  });
  const homeRoute = createRoute({
    getParentRoute: () => appRoute,
    path: '/',
    component: () => <h1>Home</h1>,
  });
  const youRoute = createRoute({
    getParentRoute: () => appRoute,
    path: '/you',
    component: () => (
      <>
        <h1>You</h1>
        <YouLink section={null} className="index">
          All settings
        </YouLink>
        <YouLink section="account" className="row" aria-current="page">
          Account
        </YouLink>
      </>
    ),
  });
  const youSectionRoute = createRoute({
    getParentRoute: () => appRoute,
    path: '/you/$section',
    component: function Section() {
      // Typed inference survives the shared guards: `section` is a string here.
      const { section }: { section: string } = youSectionRoute.useParams();
      return <h1>Section {section}</h1>;
    },
  });
  return createRouter({
    routeTree: rootRoute.addChildren([
      loginRoute,
      appRoute.addChildren([homeRoute, youRoute, youSectionRoute]),
    ]),
    context: pendingAuthContext,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
}

const signedIn = { data: { user: { email: 'owner@example.com' } }, isPending: false };
const signedOut = { data: null, isPending: false };
const pending = { data: null, isPending: true };

describe('auth context', () => {
  it('starts pending and settles with the session, or null', () => {
    expect(pendingAuthContext).toEqual({ auth: { session: null, isPending: true } });
    expect(settledAuthContext(undefined)).toEqual({ auth: { session: null, isPending: false } });
    expect(settledAuthContext(signedIn.data).auth.session).toBe(signedIn.data);
  });
});

describe('SessionGate with the auth guards', () => {
  it('holds a spinner while the session is pending and mounts nothing else', () => {
    render(<SessionGate session={pending} router={makeRouter('/')} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('sends a signed-out visitor to the login route', async () => {
    const router = makeRouter('/you');
    render(<SessionGate session={signedOut} router={router} />);
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('sends a signed-in visitor away from the login route', async () => {
    const router = makeRouter('/login');
    render(<SessionGate session={signedIn} router={router} />);
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('redirects to the paths an app names', async () => {
    const router = makeRouter('/login', createAuthGuards({ signedInTo: '/you' }));
    render(<SessionGate session={signedIn} router={router} />);
    expect(await screen.findByRole('heading', { name: 'You' })).toBeInTheDocument();
  });

  it('re-runs the guards when a visitor on the login route signs in', async () => {
    const router = makeRouter('/login');
    const view = render(<SessionGate session={signedOut} router={router} />);
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();

    view.rerender(<SessionGate session={pending} router={router} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    view.rerender(<SessionGate session={signedIn} router={router} />);
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument();
  });
});

describe('SessionGate with a signed-out fallback', () => {
  it('shows the fallback in place of the router, whatever the path', async () => {
    const router = makeRouter('/you');
    const view = render(
      <SessionGate session={signedOut} router={router} signedOut={<h1>Chat sign in</h1>} />
    );
    expect(screen.getByRole('heading', { name: 'Chat sign in' })).toBeInTheDocument();
    // Not mounted, so nothing under it loads without a session.
    expect(router.state.resolvedLocation).toBeUndefined();

    view.rerender(
      <SessionGate session={signedIn} router={router} signedOut={<h1>Chat sign in</h1>} />
    );
    expect(await screen.findByRole('heading', { name: 'You' })).toBeInTheDocument();
  });

  it('does not reload an unmounted router when the visitor signs out', async () => {
    const router = makeRouter('/');
    const view = render(<SessionGate session={signedIn} router={router} signedOut={<p>Out</p>} />);
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument();
    let loads = 0;
    const unsubscribe = router.subscribe('onBeforeLoad', () => {
      loads += 1;
    });

    await act(async () => {
      view.rerender(<SessionGate session={signedOut} router={router} signedOut={<p>Out</p>} />);
      await Promise.resolve();
    });
    expect(screen.getByText('Out')).toBeInTheDocument();
    expect(loads).toBe(0);
    unsubscribe();
  });
});

describe('SessionGate when the session request fails', () => {
  // A reopened home-screen app often asks before its network is back. That is
  // not "signed out": the login form would greet a signed-in owner.
  const failed = (refetch = vi.fn()) => ({
    data: null,
    isPending: false,
    error: { status: 0, message: 'The operation was aborted.' },
    refetch,
  });

  it('offers a retry instead of the sign-in fallback', () => {
    const refetch = vi.fn();
    const router = makeRouter('/');
    render(
      <SessionGate session={failed(refetch)} router={router} signedOut={<h1>Chat sign in</h1>} />
    );
    expect(screen.getByText("Couldn't reach the server.")).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Chat sign in' })).not.toBeInTheDocument();
    expect(router.state.resolvedLocation).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('asks again by itself when the page comes back or the network does', () => {
    const refetch = vi.fn();
    const view = render(<SessionGate session={failed(refetch)} router={makeRouter('/')} />);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('online'));
    });
    expect(refetch).toHaveBeenCalledTimes(2);

    view.rerender(<SessionGate session={{ ...signedIn, refetch }} router={makeRouter('/')} />);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(refetch).toHaveBeenCalledTimes(2);
  });

  it('treats a 401 as an answer: signed out', () => {
    render(
      <SessionGate
        session={{ data: null, isPending: false, error: { status: 401 } }}
        router={makeRouter('/')}
        signedOut={<h1>Chat sign in</h1>}
      />
    );
    expect(screen.getByRole('heading', { name: 'Chat sign in' })).toBeInTheDocument();
  });
});

describe('createSettingsLink', () => {
  it('links the index to the base path and a section to its sub-page', async () => {
    render(<SessionGate session={signedIn} router={makeRouter('/you')} />);
    const index = await screen.findByRole('link', { name: 'All settings' });
    expect(index).toHaveAttribute('href', '/you');
    expect(index).toHaveClass('index');

    const account = screen.getByRole('link', { name: 'Account' });
    expect(account).toHaveAttribute('href', '/you/account');
    expect(account).toHaveAttribute('aria-current', 'page');
  });

  it('navigates to the section when followed', async () => {
    const router = makeRouter('/you');
    render(<SessionGate session={signedIn} router={router} />);
    (await screen.findByRole('link', { name: 'Account' })).click();
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Section account' })).toBeInTheDocument()
    );
    expect(router.state.location.pathname).toBe('/you/account');
  });
});
