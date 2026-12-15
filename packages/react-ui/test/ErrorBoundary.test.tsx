import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorBoundary } from '../src/components/ErrorBoundary';

/**
 * React logs each caught render error to `console.error`. The throws here are deliberate, so the
 * noise is silenced per test rather than globally.
 */
function silenceReactErrorLog(): void {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
}

function Boom({ message = 'kaboom' }: { message?: string }): never {
  throw new Error(message);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ErrorBoundary', () => {
  it('renders its children when nothing throws', () => {
    render(
      <ErrorBoundary>
        <p>all good</p>
      </ErrorBoundary>
    );

    expect(screen.getByText('all good')).toBeInTheDocument();
  });

  it('renders a fallback instead of unmounting the tree', () => {
    silenceReactErrorLog();

    render(
      <ErrorBoundary>
        <Boom message="the widget exploded" />
      </ErrorBoundary>
    );

    // Without a boundary React unmounts the whole tree, leaving a blank page.
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('the widget exploded')).toBeInTheDocument();
  });

  it('names the failing surface when given a label', () => {
    silenceReactErrorLog();

    render(
      <ErrorBoundary label="Health dashboard">
        <Boom />
      </ErrorBoundary>
    );

    expect(screen.getByText('Health dashboard could not be displayed.')).toBeInTheDocument();
  });

  it('reports the error once, with the component stack', () => {
    silenceReactErrorLog();
    const onError = vi.fn();

    render(
      <ErrorBoundary onError={onError}>
        <Boom message="reported once" />
      </ErrorBoundary>
    );

    expect(onError).toHaveBeenCalledTimes(1);
    expect((onError.mock.calls[0][0] as Error).message).toBe('reported once');
    expect(onError.mock.calls[0][1]).toHaveProperty('componentStack');
  });

  /**
   * `onError` runs during React's error handling, so a throw in it escapes the boundary.
   * A reporter that fails must degrade to no report, never to no UI.
   */
  it('still renders the fallback when the reporter itself throws', () => {
    silenceReactErrorLog();
    const onError = vi.fn(() => {
      throw new Error('the reporter is down');
    });

    expect(() =>
      render(
        <ErrorBoundary onError={onError}>
          <Boom message="original failure" />
        </ErrorBoundary>
      )
    ).not.toThrow();

    expect(screen.getByRole('alert')).toBeInTheDocument();
    // The original error is what the user sees, not the reporter's.
    expect(screen.getByText('original failure')).toBeInTheDocument();
  });

  it('renders a caller-supplied fallback, which receives the error and a working reset', async () => {
    silenceReactErrorLog();
    const user = userEvent.setup();

    render(
      <ErrorBoundary
        fallback={(error, reset) => (
          <button type="button" onClick={reset}>
            retry after {error.message}
          </button>
        )}
      >
        <Boom message="nope" />
      </ErrorBoundary>
    );

    const retry = screen.getByRole('button', { name: /retry after nope/ });
    expect(retry).toBeInTheDocument();

    await user.click(retry);
    expect(screen.getByRole('button', { name: /retry after nope/ })).toBeInTheDocument();
  });

  it('shows the message but never the stack', () => {
    silenceReactErrorLog();
    const err = new Error('safe message');
    err.stack = 'Error: safe message\n    at /home/someone/secret/path.tsx:1:1';

    function ThrowWithStack(): never {
      throw err;
    }

    render(
      <ErrorBoundary>
        <ThrowWithStack />
      </ErrorBoundary>
    );

    expect(screen.getByText('safe message')).toBeInTheDocument();
    expect(screen.queryByText(/secret\/path/)).not.toBeInTheDocument();
  });
});
