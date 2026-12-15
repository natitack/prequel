import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { PaneSide } from '../components/PaneHeader';

/** Whether focus was on an element that has just left the page. */
function focusFell(): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || !active.isConnected;
}

/**
 * Moves focus between a docked pane and its opener when the toggle that was pressed unmounted
 * under it: to the pane's own toggle as it shows, and to a closed toggle for its side as it hides.
 * Focus anywhere else stays where it is.
 */
export function usePaneFocusHandoff(
  shown: boolean,
  side: PaneSide,
  pane: RefObject<HTMLElement | null>
): void {
  const was = useRef(shown);
  useLayoutEffect(() => {
    if (was.current === shown) return;
    was.current = shown;
    if (!focusFell()) return;
    const target = shown
      ? pane.current?.querySelector<HTMLElement>('[data-pane-toggle]')
      : document.querySelector<HTMLElement>(
          `[data-pane-toggle="${side}"][aria-expanded="false"]:not(:disabled)`
        );
    target?.focus();
  }, [shown, side, pane]);
}
