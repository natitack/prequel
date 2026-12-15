/**
 * A button that repeats, faster, while held. The ramp is in `lib/press.ts`, which has no DOM.
 * A pointer press steps from `onPointerDown`; `onClick` steps only for a keyboard activation.
 * Without that split, Enter steps zero times, or a mouse press steps twice.
 */

import { useCallback, useEffect, useRef, type CSSProperties } from 'react';
import { REPEAT_START_MS, nextRepeatDelay } from '../lib/press';

export interface HoldRepeatHandlers {
  onPointerDown: () => void;
  onPointerUp: () => void;
  onPointerLeave: () => void;
  onPointerCancel: () => void;
  onClick: () => void;
  style: CSSProperties;
}

export function useHoldRepeat(step: () => void, disabled = false): HoldRepeatHandlers {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sawPointer = useRef(false);
  // Stored in an effect, not during render, which React forbids.
  const latest = useRef(step);
  useEffect(() => {
    latest.current = step;
  });

  const stop = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => stop, [stop]);

  const start = useCallback(() => {
    if (disabled) return;
    sawPointer.current = true;
    stop();
    latest.current();

    let delay = REPEAT_START_MS;
    const run = () => {
      latest.current();
      delay = nextRepeatDelay(delay);
      timer.current = setTimeout(run, delay);
    };
    timer.current = setTimeout(run, delay);
  }, [disabled, stop]);

  const onClick = useCallback(() => {
    // Only a click with no pointer behind it, which is a keyboard activation.
    if (sawPointer.current) {
      sawPointer.current = false;
      return;
    }
    if (!disabled) latest.current();
  }, [disabled]);

  return {
    onPointerDown: start,
    onPointerUp: stop,
    // `pointerleave` ends a hold too: a finger that slides off never fires `pointerup`.
    onPointerLeave: stop,
    onPointerCancel: stop,
    onClick,
    style: { touchAction: 'manipulation' },
  };
}
