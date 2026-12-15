/**
 * Pointer events mapped to the four things a press can mean. The arithmetic is in `lib/press.ts`;
 * this file is the DOM: which pointer owns the gesture, the hold timer, and `touch-action`.
 * Handlers are returned as props and nothing binds to `window`: happy-dom does not retarget events.
 * `onTap` also fires from `onClick`, so a keyboard activation (Enter or Space) is reachable.
 */

import { useCallback, useEffect, useRef, type CSSProperties, type PointerEvent } from 'react';
import {
  HOLD_MS,
  beginPress,
  exceedsTolerance,
  releaseOutcome,
  type PressState,
} from '../lib/press';

export interface PressDelta {
  dx: number;
  dy: number;
}

export interface PressOptions {
  onHold?: () => void;
  onTap?: () => void;
  onDrag?: (delta: PressDelta) => void;
  onDragEnd?: (delta: PressDelta) => void;
  holdMs?: number;
  /**
   * `'x'` leaves vertical scrolling to the browser; `'y'` claims both axes. `'none'` is no drag.
   */
  axis?: 'x' | 'y' | 'none';
  disabled?: boolean;
}

export interface PressHandlers {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  onLostPointerCapture: (event: PointerEvent<HTMLElement>) => void;
  onClick: () => void;
  style: CSSProperties;
}

const TOUCH_ACTION: Record<'x' | 'y' | 'none', string> = {
  x: 'pan-y',
  y: 'none',
  none: 'manipulation',
};

export function usePress(options: PressOptions): PressHandlers {
  const { onHold, onTap, onDrag, onDragEnd, holdMs = HOLD_MS, axis = 'none', disabled } = options;

  const press = useRef<PressState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragged = useRef(false);
  // Set by a pointer press, consumed by its click; a click without one is a keyboard tap.
  const sawPointer = useRef(false);

  // Read through a ref so returned handlers stay stable across renders; written in an effect.
  // A pointer event cannot arrive before the commit that follows its render, so the ref is current.
  const latest = useRef({ onHold, onTap, onDrag, onDragEnd });
  useEffect(() => {
    latest.current = { onHold, onTap, onDrag, onDragEnd };
  });

  const clearTimer = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const finish = useCallback(
    (event: PointerEvent<HTMLElement>, cancelled: boolean) => {
      const current = press.current;
      if (current === null || current.pointerId !== event.pointerId) return;
      clearTimer();
      press.current = null;

      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Not captured, or already released: capture is absent under happy-dom, so not a failure.
      }

      if (dragged.current) {
        dragged.current = false;
        latest.current.onDragEnd?.({
          dx: event.clientX - current.startX,
          dy: event.clientY - current.startY,
        });
        return;
      }
      if (!cancelled && releaseOutcome(current) === 'tap') latest.current.onTap?.();
    },
    [clearTimer]
  );

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (disabled === true) return;
      // A second finger is ignored rather than restarting the gesture, so a pinch does nothing.
      if (press.current !== null) return;

      press.current = beginPress(event.pointerId, event.clientX, event.clientY);
      dragged.current = false;
      sawPointer.current = true;

      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Capture is absent under happy-dom and older browsers; correctness does not depend on it.
      }

      if (latest.current.onHold === undefined) return;
      clearTimer();
      timer.current = setTimeout(() => {
        const current = press.current;
        if (current === null || current.moved) return;
        current.held = true;
        latest.current.onHold?.();
      }, holdMs);
    },
    [clearTimer, disabled, holdMs]
  );

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const current = press.current;
      if (current === null || current.pointerId !== event.pointerId) return;

      const dx = event.clientX - current.startX;
      const dy = event.clientY - current.startY;

      if (!current.moved && exceedsTolerance(current, event.clientX, event.clientY)) {
        current.moved = true;
        // Leaving the circle cancels a pending hold, but not one that has already fired.
        if (!current.held) clearTimer();
      }
      if (!current.moved) return;

      if (latest.current.onDrag !== undefined) {
        dragged.current = true;
        latest.current.onDrag({ dx, dy });
      }
    },
    [clearTimer]
  );

  const onPointerUp = useCallback(
    (event: PointerEvent<HTMLElement>) => finish(event, false),
    [finish]
  );
  const onPointerCancel = useCallback(
    (event: PointerEvent<HTMLElement>) => finish(event, true),
    [finish]
  );

  /**
   * A reorder drops capture on the moved element: re-take it, or end the drag if it is gone.
   * `finish` releases capture too, which lands here as a no-op: the press is already null.
   */
  const onLostPointerCapture = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const current = press.current;
      if (current === null || current.pointerId !== event.pointerId) return;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        finish(event, false);
      }
    },
    [finish]
  );

  const onClick = useCallback(() => {
    // A click after a pointer press is the browser's synthesis of it; a keyboard click is new.
    if (sawPointer.current) {
      sawPointer.current = false;
      return;
    }
    if (disabled !== true) latest.current.onTap?.();
  }, [disabled]);

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onLostPointerCapture,
    onClick,
    style: { touchAction: TOUCH_ACTION[axis] },
  };
}
