/** How many same-size marks fit a row beside a "+N" of the rest, measured as the row resizes. */

import { useLayoutEffect, useRef, useState } from 'react';

export interface FitCountOptions {
  markPx: number;
  gapPx: number;
  /** Shown before the row is measured, or where it cannot be. */
  unmeasured?: number;
}

/** A "+N": 16px of padding and `text-xs` digits after the plus, then its gap. */
const countPx = (hidden: number, gapPx: number) =>
  Math.ceil(16 + 7.25 * (1 + String(hidden).length)) + gapPx;

/** The most of `total` marks that fit in `room` px with the count of the rest; at least one. */
export function fitCount(
  room: number,
  total: number,
  { markPx, gapPx, unmeasured = 8 }: FitCountOptions
): number {
  if (room <= 0) return Math.min(total, unmeasured);
  for (let shown = total; shown > 1; shown--) {
    const hidden = total - shown;
    const width = markPx + (markPx + gapPx) * (shown - 1);
    if (width + (hidden > 0 ? countPx(hidden, gapPx) : 0) <= room) return shown;
  }
  return Math.min(total, 1);
}

export function useFitCount<T extends HTMLElement>(total: number, options: FitCountOptions) {
  const ref = useRef<T>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setRoom(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, shown: fitCount(room, total, options) };
}
