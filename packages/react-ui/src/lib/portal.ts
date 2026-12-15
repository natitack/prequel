/** Portal container for react-ui overlays: `#app-portal-root`, a sibling of the React `#root`. */
import type { RefObject } from 'react';

/** `null` under SSR, or before `#app-portal-root` is attached. */
export function getPortalContainer(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.getElementById('app-portal-root');
}

// Read on each mount, so async insertion and test-document resets stay correct.
const portalContainerRef: RefObject<HTMLElement | null> = {
  get current(): HTMLElement | null {
    return getPortalContainer();
  },
  set current(_value: HTMLElement | null) {},
};

export function getPortalContainerRef(): RefObject<HTMLElement | null> {
  return portalContainerRef;
}
