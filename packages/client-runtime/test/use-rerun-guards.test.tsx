import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useRerunGuards, type GuardedRouter } from '../src/auth/use-rerun-guards';

const routerAt = (resolvedLocation?: unknown) =>
  ({
    state: { resolvedLocation },
    invalidate: vi.fn(() => Promise.resolve()),
  }) satisfies GuardedRouter;

describe('useRerunGuards', () => {
  it('leaves the first load to the router', () => {
    const router = routerAt();
    renderHook(() => useRerunGuards(router, true, false));
    expect(router.invalidate).not.toHaveBeenCalled();
  });

  it('re-runs the guards of a router that resolved before this mount', () => {
    const router = routerAt({ href: '/login' });
    renderHook(() => useRerunGuards(router, true, true));
    expect(router.invalidate).toHaveBeenCalledTimes(1);
  });

  it('waits for the session to settle, then re-runs them once per change', () => {
    const router = routerAt({ href: '/login' });
    const { rerender } = renderHook(
      ({ settled, signedIn }) => useRerunGuards(router, settled, signedIn),
      { initialProps: { settled: false, signedIn: false } }
    );
    expect(router.invalidate).not.toHaveBeenCalled();

    rerender({ settled: true, signedIn: true });
    expect(router.invalidate).toHaveBeenCalledTimes(1);

    rerender({ settled: true, signedIn: true });
    expect(router.invalidate).toHaveBeenCalledTimes(1);

    rerender({ settled: true, signedIn: false });
    expect(router.invalidate).toHaveBeenCalledTimes(2);
  });
});
