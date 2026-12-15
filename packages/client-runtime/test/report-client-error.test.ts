/**
 * `reportClientError` is the transport an error boundary calls while the page is already broken.
 * It must not throw, retry forever, or store anything the user did not intend to send.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { reportClientError, __resetClientErrorReporting } from '../src/errors/report.js';

function okFetch(): ReturnType<typeof vi.fn> {
  return vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
}

function bodyOf(fetchMock: ReturnType<typeof vi.fn>, call = 0): Record<string, unknown> {
  const init = fetchMock.mock.calls[call][1] as RequestInit;
  return JSON.parse(init.body as string) as Record<string, unknown>;
}

beforeEach(() => {
  __resetClientErrorReporting();
});

describe('reportClientError', () => {
  it('posts a report same-origin, so no ad blocker or CSP entry is involved', () => {
    const fetchImpl = okFetch();

    const sent = reportClientError({
      error: new Error('boom'),
      app: 'notes-app',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      path: '/reports',
    });

    expect(sent).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/client-errors');

    const init = fetchImpl.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('POST');
    // The CSRF middleware needs this on a cookie-bearing write; stamping it keeps it protected.
    expect((init.headers as Record<string, string>)['X-Requested-With']).toBe('XMLHttpRequest');
    // Survive the navigation a fatal error often triggers.
    expect(init.keepalive).toBe(true);

    expect(bodyOf(fetchImpl)).toMatchObject({
      message: 'boom',
      app: 'notes-app',
      path: '/reports',
    });
  });

  it('stops after the per-page cap, so a crash loop is not a write loop', () => {
    const fetchImpl = okFetch();
    const results: boolean[] = [];

    for (let i = 0; i < 8; i++) {
      results.push(
        reportClientError({
          // Distinct messages, so the cap is what stops this rather than dedupe.
          error: new Error(`boom ${i}`),
          app: 'notes-app',
          fetchImpl: fetchImpl as unknown as typeof fetch,
          path: '/',
        })
      );
    }

    expect(results.filter(Boolean)).toHaveLength(5);
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });

  it('reports one failure once, however many times it re-renders', () => {
    const fetchImpl = okFetch();

    reportClientError({
      error: new Error('same failure'),
      app: 'notes-app',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      path: '/',
    });
    const second = reportClientError({
      error: new Error('same failure'),
      app: 'notes-app',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      path: '/',
    });

    // A component that throws on every render would otherwise emit one report
    // per attempt, and they are all the same failure.
    expect(second).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('never throws or rejects when the transport is down', async () => {
    const fetchImpl = vi.fn(() => Promise.reject(new Error('offline')));

    expect(() =>
      reportClientError({
        error: new Error('boom'),
        app: 'notes-app',
        fetchImpl: fetchImpl as unknown as typeof fetch,
        path: '/',
      })
    ).not.toThrow();

    // The rejection is swallowed: unhandled, it would surface as a second failure in the boundary.
    await Promise.resolve();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('truncates an oversized message rather than posting it', () => {
    const fetchImpl = okFetch();

    reportClientError({
      error: new Error('x'.repeat(900)),
      app: 'notes-app',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      path: '/',
    });

    const message = bodyOf(fetchImpl).message as string;
    // The server caps this too — that is the bound that actually holds. This
    // just saves the round-trip.
    expect(message.length).toBeLessThanOrEqual(501);
    expect(message.endsWith('…')).toBe(true);
  });

  it('sends only the head of the stack', () => {
    const fetchImpl = okFetch();
    const error = new Error('boom');
    error.stack = ['Error: boom', ...Array.from({ length: 40 }, (_, i) => `    at frame${i}`)].join(
      '\n'
    );

    reportClientError({
      error,
      app: 'notes-app',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      path: '/',
    });

    const stack = bodyOf(fetchImpl).stack as string;
    expect(stack.split('\n')).toHaveLength(5);
  });

  it('carries the component stack when an error boundary supplies one', () => {
    const fetchImpl = okFetch();

    reportClientError({
      error: new Error('boom'),
      app: 'notes-app',
      componentStack: '\n    in Broken\n    in App',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      path: '/',
    });

    expect(bodyOf(fetchImpl).componentStack).toContain('in Broken');
  });
});
