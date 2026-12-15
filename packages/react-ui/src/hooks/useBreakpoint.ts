/**
 * The SSR-safe `matchMedia` subscription behind the few responsive decisions CSS cannot make.
 * Anything a class can express belongs in a class: a hook re-renders the tree, a last resort.
 */

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Tailwind v4's default scale, as a constant: a `@theme` token would only restate the defaults.
 */
export const BREAKPOINTS = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  '2xl': 1536,
} as const;

export type Breakpoint = keyof typeof BREAKPOINTS;

const queryFor = (breakpoint: Breakpoint): string => `(min-width: ${BREAKPOINTS[breakpoint]}px)`;

/**
 * The no-DOM-safe read, exported for a direct unit test in a node environment.
 */
export function matchesBreakpoint(breakpoint: Breakpoint): boolean {
  return matchesQuery(queryFor(breakpoint));
}

function matchesQuery(query: string): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(query).matches;
}

const getServerSnapshot = (): boolean => false;

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return () => {};
      }
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onStoreChange);
      return () => mql.removeEventListener('change', onStoreChange);
    },
    [query]
  );

  const getSnapshot = useCallback(() => matchesQuery(query), [query]);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export const HARDWARE_KEYBOARD_QUERY = '(hover: hover) and (pointer: fine)';

export function useHardwareKeyboard(): boolean {
  return useMediaQuery(HARDWARE_KEYBOARD_QUERY);
}

export function useBreakpoint(breakpoint: Breakpoint): boolean {
  return useMediaQuery(queryFor(breakpoint));
}
