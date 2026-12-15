import { redirect } from '@tanstack/react-router';

/** The router context every session-gated app declares on its root route. */
export interface AuthRouterContext {
  auth: { session: unknown; isPending: boolean };
}

export const pendingAuthContext: AuthRouterContext = { auth: { session: null, isPending: true } };

/** The context of a session that has resolved, signed in or not. */
export function settledAuthContext(session: unknown): AuthRouterContext {
  return { auth: { session: session ?? null, isPending: false } };
}

export interface AuthGuardPaths {
  signedOutTo?: string;
  signedInTo?: string;
}

interface GuardArgs {
  context: AuthRouterContext;
}

export interface AuthGuards {
  redirectSignedIn: (args: GuardArgs) => void;
  requireSession: (args: GuardArgs) => void;
}

// `redirect` accepts only the paths of the app's registered router, which this package cannot name.
const redirectTo = redirect as unknown as (options: { to: string }) => Error;

/** The two `beforeLoad` guards of a session-gated route tree, as functions so inference holds. */
export function createAuthGuards({
  signedOutTo = '/login',
  signedInTo = '/',
}: AuthGuardPaths = {}): AuthGuards {
  return {
    redirectSignedIn: ({ context }) => {
      if (context.auth.session) throw redirectTo({ to: signedInTo });
    },
    requireSession: ({ context }) => {
      if (context.auth.isPending) return;
      if (!context.auth.session) throw redirectTo({ to: signedOutTo });
    },
  };
}
