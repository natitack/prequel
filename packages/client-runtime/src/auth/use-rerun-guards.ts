import { useEffect } from 'react';

/** The part of a TanStack router this needs. Structural, so no router dependency. */
export interface GuardedRouter {
  state: { resolvedLocation?: unknown };
  invalidate: () => Promise<unknown>;
}

/**
 * Re-runs `beforeLoad` guards when the session a router resolved under has changed.
 * A remount does not reload a resolved router, so a visitor who signed in stays on the login form.
 */
export function useRerunGuards(router: GuardedRouter, settled: boolean, signedIn: boolean): void {
  useEffect(() => {
    if (settled && router.state.resolvedLocation) void router.invalidate();
  }, [router, settled, signedIn]);
}
