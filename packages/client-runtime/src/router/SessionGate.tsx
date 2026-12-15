import { useEffect, type ReactNode } from 'react';
import { RouterProvider, type AnyRouter } from '@tanstack/react-router';
import { Button, Spinner } from '@workers/react-ui';
import { reportClientError } from '../errors/index.js';
import { useRerunGuards } from '../auth/use-rerun-guards.js';
import { settledAuthContext } from './auth-guards.js';

export interface SessionGateProps {
  session: {
    data: unknown;
    isPending: boolean;
    error?: { status?: number; message?: string } | null;
    refetch?: () => unknown;
  };
  router: AnyRouter;
  /** Shown to a signed-out visitor in place of the router, so the guards never run for them. */
  signedOut?: ReactNode;
  /** The app's name for `reportClientError`. Without it an unreachable session is not reported. */
  app?: string;
}

/** A failed session request is not "signed out": a 401 is an answer, anything else is not. */
function isUnreachable(session: SessionGateProps['session']): boolean {
  return (
    !session.data &&
    session.error !== undefined &&
    session.error !== null &&
    session.error.status !== 401
  );
}

/** Refetch the session whenever the page comes back or the network does. */
function useRefetchOnReturn(active: boolean, refetch: (() => unknown) | undefined) {
  useEffect(() => {
    if (!active || refetch === undefined) return;
    const retry = () => {
      if (document.visibilityState === 'visible') void refetch();
    };
    window.addEventListener('online', retry);
    window.addEventListener('pageshow', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      window.removeEventListener('online', retry);
      window.removeEventListener('pageshow', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [active, refetch]);
}

function Unreachable({ onRetry }: { onRetry?: () => unknown }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-base text-neutral-12">Couldn&apos;t reach the server.</p>
      {onRetry && (
        <Button variant="outline" onClick={() => void onRetry()}>
          Try again
        </Button>
      )}
    </div>
  );
}

/**
 * Holds a spinner until the session resolves, then mounts the router with the session in context,
 * so a `beforeLoad` guard never reads a pending session. A failed request is retried on return.
 */
export function SessionGate({ session, router, signedOut, app }: SessionGateProps) {
  const { data, isPending, refetch } = session;
  const unreachable = !isPending && isUnreachable(session);
  useRefetchOnReturn(unreachable, refetch);
  const errorMessage = unreachable ? (session.error?.message ?? 'unknown') : null;
  useEffect(() => {
    if (errorMessage === null || app === undefined) return;
    reportClientError({ error: new Error(`session unreachable: ${errorMessage}`), app });
  }, [errorMessage, app]);

  const signedIn = Boolean(data);
  const mountsRouter = signedIn || signedOut === undefined;
  useRerunGuards(router, !isPending && !unreachable && mountsRouter, signedIn);

  if (isPending) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Spinner size="lg" className="text-neutral-11" aria-label="Loading" />
      </div>
    );
  }
  if (unreachable) return <Unreachable onRetry={refetch} />;
  if (!mountsRouter) return <>{signedOut}</>;
  return <RouterProvider router={router} context={settledAuthContext(data)} />;
}
