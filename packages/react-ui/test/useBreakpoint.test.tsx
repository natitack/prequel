/**
 * Tests for useBreakpoint.
 *
 * The global `test/setup.ts` matchMedia mock always reports `matches: false`
 * and never invokes a listener, so under the default setup this hook is
 * permanently `false`. The shared `installMatchMedia` reaches the wide branches.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import {
  BREAKPOINTS,
  matchesBreakpoint,
  useBreakpoint,
  useHardwareKeyboard,
  useMediaQuery,
} from '../src/hooks/useBreakpoint';
import { installMatchMedia } from '../src/test-setup';

/** Records the event types passed to `removeEventListener` on every list asked for so far. */
function spyOnRemovals(): () => string[] {
  const spies = vi
    .mocked(window.matchMedia)
    .mock.results.map((result) => vi.spyOn(result.value as MediaQueryList, 'removeEventListener'));
  return () => spies.flatMap((spy) => spy.mock.calls.map(([type]) => type));
}

function Probe({ breakpoint = 'md' as const }: { breakpoint?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const matched = useBreakpoint(breakpoint);
  return <span data-testid="probe">{String(matched)}</span>;
}

// Two tests take matchMedia away entirely, which the shared mock cannot do.
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('BREAKPOINTS', () => {
  it('mirrors Tailwind v4 defaults exactly — docs/RESPONSIVE.md promises the stock scale', () => {
    expect(BREAKPOINTS).toEqual({ sm: 640, md: 768, lg: 1024, xl: 1280, '2xl': 1536 });
  });
});

describe('useBreakpoint', () => {
  it('is false under the default test matchMedia mock (mobile-first)', () => {
    render(<Probe />);
    expect(screen.getByTestId('probe')).toHaveTextContent('false');
  });

  it('is true when the media query matches', () => {
    installMatchMedia(true);
    render(<Probe />);
    expect(screen.getByTestId('probe')).toHaveTextContent('true');
  });

  it('builds a min-width query from the breakpoint name', () => {
    installMatchMedia(false);
    render(<Probe breakpoint="lg" />);
    expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 1024px)');
  });

  it('re-renders when the media query changes', () => {
    const media = installMatchMedia(false);
    render(<Probe />);
    expect(screen.getByTestId('probe')).toHaveTextContent('false');

    media.fireChange(true);
    expect(screen.getByTestId('probe')).toHaveTextContent('true');

    media.fireChange(false);
    expect(screen.getByTestId('probe')).toHaveTextContent('false');
  });

  it('removes its change listener on unmount', () => {
    const media = installMatchMedia(false);
    const { unmount } = render(<Probe />);
    const removed = spyOnRemovals();

    unmount();
    expect(removed()).toEqual(['change']);
    // Nothing is left listening, so a change makes nothing read its query again.
    vi.mocked(window.matchMedia).mockClear();
    media.fireChange(true);
    expect(window.matchMedia).not.toHaveBeenCalled();
  });

  it('resubscribes when the breakpoint prop changes', () => {
    const media = installMatchMedia(false);
    const { rerender } = render(<Probe breakpoint="sm" />);
    expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 640px)');
    const removed = spyOnRemovals();

    rerender(<Probe breakpoint="xl" />);
    expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 1280px)');
    // Old subscription torn down, new one in place: it follows the new query's changes.
    expect(removed()).toEqual(['change']);
    media.fireChange((query) => query === '(min-width: 1280px)');
    expect(screen.getByTestId('probe')).toHaveTextContent('true');
  });

  it('returns false and subscribes to nothing when matchMedia is unavailable', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { unmount } = render(<Probe />);
    expect(screen.getByTestId('probe')).toHaveTextContent('false');
    // The no-op unsubscribe must not throw.
    expect(() => unmount()).not.toThrow();
  });

  it('renders false on the server (getServerSnapshot)', () => {
    // renderToString never calls subscribe/getSnapshot, only getServerSnapshot.
    expect(renderToString(<Probe />)).toContain('false');
  });
});

describe('useMediaQuery', () => {
  function QueryProbe({ query }: { query: string }) {
    return <span data-testid="query">{String(useMediaQuery(query))}</span>;
  }

  it('asks the query it is given, and follows its changes', () => {
    const media = installMatchMedia(true);
    render(<QueryProbe query="(hover: hover) and (pointer: fine)" />);
    expect(window.matchMedia).toHaveBeenCalledWith('(hover: hover) and (pointer: fine)');
    expect(screen.getByTestId('query')).toHaveTextContent('true');

    media.fireChange(false);
    expect(screen.getByTestId('query')).toHaveTextContent('false');
  });
});

describe('useHardwareKeyboard', () => {
  function KeyboardProbe() {
    return <span data-testid="keyboard">{String(useHardwareKeyboard())}</span>;
  }

  it('asks whether a mouse or trackpad drives the page', () => {
    installMatchMedia(true);
    render(<KeyboardProbe />);
    expect(window.matchMedia).toHaveBeenCalledWith('(hover: hover) and (pointer: fine)');
    expect(screen.getByTestId('keyboard')).toHaveTextContent('true');
  });
});

describe('matchesBreakpoint', () => {
  it('reads matchMedia directly', () => {
    installMatchMedia(true);
    expect(matchesBreakpoint('md')).toBe(true);
  });

  it('is false when matchMedia is not a function', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(matchesBreakpoint('md')).toBe(false);
  });
});
