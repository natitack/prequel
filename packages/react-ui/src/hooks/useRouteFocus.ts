import { useEffect, useRef } from 'react';

/**
 * Moves focus to the main region when `key` changes, so a keyboard user is not left in the nav.
 * Pass the pathname: this reads no router. The region needs `tabIndex={-1}` to take focus.
 * Focus already inside the region stays put, so a route change cannot take the caret from a field.
 */
export function useRouteFocus(key: string, mainId = 'main'): void {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const main = document.getElementById(mainId);
    const focused = document.activeElement;
    if (!main || (focused !== main && main.contains(focused))) return;
    main.focus();
  }, [key, mainId]);
}
