import type { RefObject } from 'react';

/** The `[data-autofocus]` element inside a modal popup, which the popup focuses as it opens. */
export function autofocusIn(popup: RefObject<HTMLElement | null>): HTMLElement | null {
  return popup.current?.querySelector<HTMLElement>('[data-autofocus]') ?? null;
}
